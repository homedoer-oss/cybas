import {
  DAILY_CHECKIN_REWARDS,
  ModuleState,
  REFERRAL_INVITER_CORES,
  REFERRAL_INVITER_GEMS,
  add,
  bn,
  computeDailyCheckinCredits,
  fromString,
  getCbbIncomeMultiplier,
  getSafeDisplayName,
  gte,
  toString,
} from "@cyber-bastion/shared";
import { parseCbbUpgrades } from "./seasons.js";
import {
  TycoonRow,
  UserRow,
  computeEnergySnapshot,
  computePendingIdle,
  normalizeModulesList,
} from "./tycoon.js";

export interface DailyCheckinDayView {
  day: number;
  creditsStr: string;
  cores: number;
  gems: number;
  energy: number;
}

export interface DailyCheckinOverview {
  today: string;
  streak: number;
  claimedToday: boolean;
  canClaim: boolean;
  nextDayIndex: number;
  days: DailyCheckinDayView[];
}

export interface BattleHistoryItem {
  matchId: string;
  mode: string;
  result: "win" | "loss" | "draw";
  myRounds: number;
  oppRounds: number;
  mmrDelta: number;
  coresReward: number;
  opponentName: string;
  opponentIsBot: boolean;
  endedAt: number;
}

interface DailyCheckinRow {
  user_id: string;
  streak: number;
  last_claim_date: string | null;
  total_claims: number;
  updated_at: number;
}

function toUtcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function getYesterdayDateKey(date: Date): string {
  const prev = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - 1));
  return prev.toISOString().slice(0, 10);
}

export async function ensureRetentionSchema(db: D1Database): Promise<void> {
  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS user_daily_checkin (
        user_id TEXT PRIMARY KEY REFERENCES users(id),
        streak INTEGER NOT NULL DEFAULT 0,
        last_claim_date TEXT,
        total_claims INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL DEFAULT 0
      )`
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS user_preferences (
        user_id TEXT PRIMARY KEY REFERENCES users(id),
        notify_offline INTEGER NOT NULL DEFAULT 1,
        last_offline_notified_at INTEGER NOT NULL DEFAULT 0
      )`
    ),
  ]);
}

async function computeUserRatePerSec(db: D1Database, userId: string, nowSec: number) {
  const [user, tycoon] = await Promise.all([
    db.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<UserRow>(),
    db.prepare("SELECT * FROM tycoon_state WHERE user_id = ?").bind(userId).first<TycoonRow>(),
  ]);
  if (!user || !tycoon) throw new Error("Player state not found");
  const { modules } = normalizeModulesList(JSON.parse(tycoon.modules_json) as ModuleState[]);
  const isVip = user.vip_until > nowSec;
  const cbbMult = getCbbIncomeMultiplier(parseCbbUpgrades(user.cbb_upgrades_json));
  const idle = computePendingIdle(tycoon, modules, isVip, Boolean(user.clan_id), nowSec, cbbMult);
  return { user, tycoon, ratePerSec: idle.ratePerSec };
}

export async function getDailyCheckinOverview(
  db: D1Database,
  userId: string,
  now = new Date()
): Promise<DailyCheckinOverview> {
  await ensureRetentionSchema(db);
  const nowSec = Math.floor(now.getTime() / 1000);
  const today = toUtcDateKey(now);
  const yesterday = getYesterdayDateKey(now);

  const [row, player] = await Promise.all([
    db
      .prepare("SELECT * FROM user_daily_checkin WHERE user_id = ?")
      .bind(userId)
      .first<DailyCheckinRow>(),
    computeUserRatePerSec(db, userId, nowSec),
  ]);

  const claimedToday = row?.last_claim_date === today;
  const effectiveStreak = claimedToday
    ? row?.streak ?? 0
    : row?.last_claim_date === yesterday
    ? row?.streak ?? 0
    : 0;
  const nextDayIndex = claimedToday
    ? ((Math.max(1, effectiveStreak) - 1) % 7) + 1
    : (effectiveStreak % 7) + 1;

  const days: DailyCheckinDayView[] = DAILY_CHECKIN_REWARDS.map((r) => ({
    day: r.day,
    creditsStr: toString(computeDailyCheckinCredits(player.ratePerSec, r)),
    cores: r.cores,
    gems: r.gems,
    energy: r.energy,
  }));

  return {
    today,
    streak: effectiveStreak,
    claimedToday,
    canClaim: !claimedToday,
    nextDayIndex,
    days,
  };
}

export async function claimDailyCheckin(
  db: D1Database,
  userId: string,
  now = new Date()
): Promise<DailyCheckinOverview> {
  await ensureRetentionSchema(db);
  const nowSec = Math.floor(now.getTime() / 1000);
  const today = toUtcDateKey(now);
  const yesterday = getYesterdayDateKey(now);

  await db
    .prepare(
      `INSERT OR IGNORE INTO user_daily_checkin (user_id, streak, last_claim_date, total_claims, updated_at)
       VALUES (?, 0, NULL, 0, ?)`
    )
    .bind(userId, nowSec)
    .run();

  const [row, player] = await Promise.all([
    db
      .prepare("SELECT * FROM user_daily_checkin WHERE user_id = ?")
      .bind(userId)
      .first<DailyCheckinRow>(),
    computeUserRatePerSec(db, userId, nowSec),
  ]);

  if (!row) throw new Error("CHECKIN_ROW_MISSING");
  if (row.last_claim_date === today) {
    throw new Error("ALREADY_CLAIMED_TODAY");
  }

  const nextStreak = row.last_claim_date === yesterday ? row.streak + 1 : 1;
  const rewardIndex = (nextStreak - 1) % DAILY_CHECKIN_REWARDS.length;
  const reward = DAILY_CHECKIN_REWARDS[rewardIndex];
  const creditsEarned = computeDailyCheckinCredits(player.ratePerSec, reward);

  const energySnap = computeEnergySnapshot(player.user, nowSec);
  const nextEnergy =
    reward.energy > 0
      ? Math.min(energySnap.maxEnergy + 5, energySnap.energy + reward.energy)
      : energySnap.energy;
  const nextEnergyUpdatedAt = nextEnergy >= energySnap.maxEnergy ? nowSec : energySnap.energyUpdatedAt;

  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE user_daily_checkin
         SET streak = ?, last_claim_date = ?, total_claims = total_claims + 1, updated_at = ?
         WHERE user_id = ? AND (last_claim_date IS NULL OR last_claim_date <> ?)`
      )
      .bind(nextStreak, today, nowSec, userId, today),
    db
      .prepare(
        `UPDATE users
         SET cores = cores + ?, hard_gems = hard_gems + ?, energy = ?, energy_updated_at = ?, version = version + 1
         WHERE id = ? AND version = ?`
      )
      .bind(
        reward.cores,
        reward.gems,
        nextEnergy,
        nextEnergyUpdatedAt,
        userId,
        player.user.version
      ),
  ];

  if (gte(creditsEarned, bn(1))) {
    const newCredits = add(fromString(player.tycoon.credits_str), creditsEarned);
    stmts.push(
      db
        .prepare("UPDATE tycoon_state SET credits_str = ?, version = version + 1 WHERE user_id = ? AND version = ?")
        .bind(toString(newCredits), userId, player.tycoon.version)
    );
  }

  const res = await db.batch(stmts);
  if ((res[0].meta.changes ?? 0) === 0) {
    throw new Error("ALREADY_CLAIMED_TODAY");
  }
  if ((res[1].meta.changes ?? 0) === 0 || (stmts.length > 2 && (res[2].meta.changes ?? 0) === 0)) {
    throw new Error("CONCURRENT_MODIFICATION");
  }

  return getDailyCheckinOverview(db, userId, now);
}

export async function getBattleHistory(
  db: D1Database,
  userId: string,
  limit = 15
): Promise<BattleHistoryItem[]> {
  const safeLimit = Math.max(1, Math.min(30, Math.floor(limit)));
  const rows = await db
    .prepare(
      `SELECT
         m.id AS match_id,
         m.mode AS mode,
         m.winner_id AS winner_id,
         m.ended_at AS ended_at,
         my.rounds_won AS my_rounds,
         my.mmr_delta AS mmr_delta,
         my.cores_reward AS cores_reward,
         opp.user_id AS opp_user_id,
         opp.rounds_won AS opp_rounds,
         opp.is_bot AS opp_is_bot,
         u.telegram_id AS opp_telegram_id,
         u.nickname AS opp_nickname,
         u.first_name AS opp_first_name
       FROM match_players my
       JOIN matches m ON m.id = my.match_id
       LEFT JOIN match_players opp ON opp.match_id = my.match_id AND opp.user_id <> my.user_id
       LEFT JOIN users u ON u.id = opp.user_id
       WHERE my.user_id = ?
       ORDER BY m.ended_at DESC
       LIMIT ?`
    )
    .bind(userId, safeLimit)
    .all<{
      match_id: string;
      mode: string;
      winner_id: string | null;
      ended_at: number;
      my_rounds: number;
      mmr_delta: number;
      cores_reward: number;
      opp_user_id: string | null;
      opp_rounds: number | null;
      opp_is_bot: number | null;
      opp_telegram_id: number | null;
      opp_nickname: string | null;
      opp_first_name: string | null;
    }>();

  return rows.results.map((r) => {
    const result: BattleHistoryItem["result"] =
      r.winner_id === userId ? "win" : r.winner_id ? "loss" : "draw";
    const opponentName = r.opp_telegram_id !== null
      ? getSafeDisplayName(r.opp_nickname, r.opp_first_name ?? "Commander", r.opp_telegram_id)
      : r.opp_is_bot === 1
      ? "AI Commander"
      : "Commander";

    return {
      matchId: r.match_id,
      mode: r.mode,
      result,
      myRounds: r.my_rounds,
      oppRounds: r.opp_rounds ?? 0,
      mmrDelta: r.mmr_delta,
      coresReward: r.cores_reward,
      opponentName,
      opponentIsBot: (r.opp_is_bot ?? 0) === 1,
      endedAt: r.ended_at,
    };
  });
}

export async function getNotifyOfflinePreference(db: D1Database, userId: string): Promise<boolean> {
  await ensureRetentionSchema(db);
  const row = await db
    .prepare("SELECT notify_offline FROM user_preferences WHERE user_id = ?")
    .bind(userId)
    .first<{ notify_offline: number }>();
  return (row?.notify_offline ?? 1) === 1;
}

export async function setNotifyOfflinePreference(
  db: D1Database,
  userId: string,
  notifyOffline: boolean
): Promise<boolean> {
  await ensureRetentionSchema(db);
  const val = notifyOffline ? 1 : 0;
  await db
    .prepare(
      `INSERT INTO user_preferences (user_id, notify_offline, last_offline_notified_at)
       VALUES (?, ?, 0)
       ON CONFLICT(user_id) DO UPDATE SET notify_offline = excluded.notify_offline`
    )
    .bind(userId, val)
    .run();
  return notifyOffline;
}

export async function runPlayerNotifications(
  env: { DB: D1Database; BOT_TOKEN?: string },
  webAppUrl: string,
  now = new Date()
): Promise<number> {
  if (!env.BOT_TOKEN) return 0;
  await ensureRetentionSchema(env.DB);
  const nowSec = Math.floor(now.getTime() / 1000);
  const cutoffInactiveSec = nowSec - 12 * 3600;
  const maxStaleSec = nowSec - 7 * 86400;

  const candidates = await env.DB.prepare(
    `SELECT u.id, u.telegram_id
     FROM users u
     LEFT JOIN user_preferences p ON p.user_id = u.id
     WHERE COALESCE(u.is_bot, 0) = 0
       AND u.telegram_id > 0
       AND COALESCE(p.notify_offline, 1) = 1
       AND u.last_seen_at <= ?
       AND u.last_seen_at >= ?
       AND COALESCE(p.last_offline_notified_at, 0) < u.last_seen_at
     ORDER BY u.last_seen_at DESC
     LIMIT 15`
  )
    .bind(cutoffInactiveSec, maxStaleSec)
    .all<{ id: string; telegram_id: number }>();

  let sentCount = 0;
  for (const c of candidates.results) {
    try {
      const resp = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: c.telegram_id,
          text:
            "⚡ <b>Cyber Bastion</b>\n\nСклад бази заповнено, а енергія арени відновлена! Заходь зібрати кредити та піднятися в рейтингу.",
          parse_mode: "HTML",
          reply_markup: {
            inline_keyboard: [[{ text: "🎮 Грати / Play", web_app: { url: webAppUrl } }]],
          },
        }),
      });
      if (resp.ok) {
        sentCount += 1;
        await env.DB.prepare(
          `INSERT INTO user_preferences (user_id, notify_offline, last_offline_notified_at)
           VALUES (?, 1, ?)
           ON CONFLICT(user_id) DO UPDATE SET last_offline_notified_at = excluded.last_offline_notified_at`
        )
          .bind(c.id, nowSec)
          .run();
      }
    } catch {
      // Skip transient Telegram delivery failure for single user
    }
  }
  return sentCount;
}

export interface ReferralFriendView {
  id: string;
  nickname: string;
  mmr: number;
  createdAt: number;
}

export interface ReferralsOverview {
  referralCount: number;
  totalEarnedCores: number;
  totalEarnedGems: number;
  referrals: ReferralFriendView[];
}

export async function getReferralsOverview(
  db: D1Database,
  userId: string
): Promise<ReferralsOverview> {
  const [countRow, listRes] = await Promise.all([
    db
      .prepare("SELECT COUNT(*) AS cnt FROM users WHERE referred_by = ?")
      .bind(userId)
      .first<{ cnt: number }>(),
    db
      .prepare(
        `SELECT id, telegram_id, nickname, first_name, mmr, created_at
         FROM users
         WHERE referred_by = ?
         ORDER BY created_at DESC
         LIMIT 30`
      )
      .bind(userId)
      .all<{
        id: string;
        telegram_id: number;
        nickname: string | null;
        first_name: string;
        mmr: number;
        created_at: number;
      }>(),
  ]);

  const referralCount = Number(countRow?.cnt ?? 0);
  return {
    referralCount,
    totalEarnedCores: referralCount * REFERRAL_INVITER_CORES,
    totalEarnedGems: referralCount * REFERRAL_INVITER_GEMS,
    referrals: listRes.results.map((r) => ({
      id: r.id,
      nickname: getSafeDisplayName(r.nickname, r.first_name, r.telegram_id),
      mmr: r.mmr,
      createdAt: r.created_at,
    })),
  };
}
