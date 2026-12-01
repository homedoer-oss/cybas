import {
  CLAN_INCOME_BONUS,
  CLAN_QUESTS,
  ClanQuestConfig,
  ClanQuestId,
  ModuleState,
  add,
  bn,
  computeClanQuestRewardCredits,
  fromString,
  getCbbIncomeMultiplier,
  getSafeDisplayName,
  getTotalRatePerSec,
  mul,
  toString,
  validateClanName,
  validateClanTag,
} from "@cyber-bastion/shared";
import { parseCbbUpgrades } from "./seasons.js";
import { UserRow, computeEnergySnapshot } from "./tycoon.js";

export interface ClanInfo {
  id: string;
  name: string;
  tag: string;
  owner_id: string;
  total_mmr: number;
  member_count: number;
}

export interface ClanMemberInfo {
  id: string;
  nickname: string;
  mmr: number;
  isOwner: boolean;
}

export interface ClanQuestProgressView {
  id: ClanQuestId;
  progress: number;
  target: number;
  claimed: boolean;
  rewardCreditsStr: string;
  rewardMinutes: number;
  rewardCores: number;
  rewardGems: number;
  rewardEnergy: number;
}

function todayUtcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function ensureClanQuestsTables(db: D1Database): Promise<void> {
  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS clan_daily_quests (
        clan_id TEXT NOT NULL,
        quest_date TEXT NOT NULL,
        quest_id TEXT NOT NULL,
        progress INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (clan_id, quest_date, quest_id)
      )`
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS clan_quest_claims (
        user_id TEXT NOT NULL,
        quest_date TEXT NOT NULL,
        quest_id TEXT NOT NULL,
        clan_id TEXT NOT NULL,
        claimed_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, quest_date, quest_id)
      )`
    ),
  ]);
}

async function getUserSteadyRate(db: D1Database, userId: string) {
  const nowSec = Math.floor(Date.now() / 1000);
  const [user, tycoon] = await Promise.all([
    db.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<UserRow>(),
    db.prepare("SELECT credits_str, modules_json, version FROM tycoon_state WHERE user_id = ?").bind(userId).first<{
      credits_str: string;
      modules_json: string;
      version: number;
    }>(),
  ]);
  if (!user || !tycoon) return { user: null, tycoon: null, ratePerSec: bn(0) };
  const modules = JSON.parse(tycoon.modules_json) as ModuleState[];
  const baseRate = getTotalRatePerSec(modules);
  const cbbMult = getCbbIncomeMultiplier(parseCbbUpgrades(user.cbb_upgrades_json));
  const mult = (user.vip_until > nowSec ? 1.25 : 1) * (user.clan_id ? CLAN_INCOME_BONUS : 1) * cbbMult;
  return { user, tycoon, ratePerSec: mul(baseRate, mult) };
}

export async function incrementClanQuestProgress(
  db: D1Database,
  clanId: string,
  questId: ClanQuestId,
  delta = 1
): Promise<void> {
  const cfg = CLAN_QUESTS.find((q) => q.id === questId);
  if (!cfg || !clanId) return;
  await ensureClanQuestsTables(db);
  const dateStr = todayUtcDate();
  await db
    .prepare(
      `INSERT INTO clan_daily_quests (clan_id, quest_date, quest_id, progress)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(clan_id, quest_date, quest_id)
       DO UPDATE SET progress = MIN(?, progress + ?)`
    )
    .bind(clanId, dateStr, questId, Math.min(cfg.target, delta), cfg.target, delta)
    .run();
}

export async function getClanQuestsOverview(
  db: D1Database,
  userId: string,
  clanId: string | null
): Promise<ClanQuestProgressView[]> {
  await ensureClanQuestsTables(db);
  const dateStr = todayUtcDate();
  const [progressRes, claimsRes, rateInfo] = await Promise.all([
    clanId
      ? db
          .prepare("SELECT quest_id, progress FROM clan_daily_quests WHERE clan_id = ? AND quest_date = ?")
          .bind(clanId, dateStr)
          .all<{ quest_id: string; progress: number }>()
      : Promise.resolve({ results: [] as Array<{ quest_id: string; progress: number }> }),
    db
      .prepare("SELECT quest_id FROM clan_quest_claims WHERE user_id = ? AND quest_date = ?")
      .bind(userId, dateStr)
      .all<{ quest_id: string }>(),
    getUserSteadyRate(db, userId),
  ]);

  const progressMap = new Map(progressRes.results.map((r) => [r.quest_id, r.progress]));
  const claimedSet = new Set(claimsRes.results.map((r) => r.quest_id));

  return CLAN_QUESTS.map((cfg: ClanQuestConfig) => {
    const rewardBn = computeClanQuestRewardCredits(rateInfo.ratePerSec, cfg);
    return {
      id: cfg.id,
      progress: clanId ? Math.min(cfg.target, progressMap.get(cfg.id) ?? 0) : 0,
      target: cfg.target,
      claimed: claimedSet.has(cfg.id),
      rewardCreditsStr: toString(rewardBn),
      rewardMinutes: cfg.rewardMinutes,
      rewardCores: cfg.rewardCores,
      rewardGems: cfg.rewardGems,
      rewardEnergy: cfg.rewardEnergy,
    };
  });
}

export async function claimClanQuestReward(
  db: D1Database,
  userId: string,
  questId: ClanQuestId
): Promise<ClanQuestProgressView[]> {
  const cfg = CLAN_QUESTS.find((q) => q.id === questId);
  if (!cfg) throw new Error("UNKNOWN_QUEST");
  await ensureClanQuestsTables(db);

  const dateStr = todayUtcDate();
  const nowSec = Math.floor(Date.now() / 1000);
  const rateInfo = await getUserSteadyRate(db, userId);
  const user = rateInfo.user;
  if (!user) throw new Error("USER_NOT_FOUND");
  if (!user.clan_id) throw new Error("NOT_IN_CLAN");

  const progressRow = await db
    .prepare("SELECT progress FROM clan_daily_quests WHERE clan_id = ? AND quest_date = ? AND quest_id = ?")
    .bind(user.clan_id, dateStr, questId)
    .first<{ progress: number }>();

  if (!progressRow || progressRow.progress < cfg.target) {
    throw new Error("QUEST_NOT_COMPLETED");
  }

  const claimInsert = await db
    .prepare(
      `INSERT OR IGNORE INTO clan_quest_claims (user_id, quest_date, quest_id, clan_id, claimed_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .bind(userId, dateStr, questId, user.clan_id, nowSec)
    .run();

  if ((claimInsert.meta.changes ?? 0) === 0) {
    throw new Error("QUEST_ALREADY_CLAIMED");
  }

  if (rateInfo.tycoon) {
    const rewardBn = computeClanQuestRewardCredits(rateInfo.ratePerSec, cfg);
    const updatedCredits = add(fromString(rateInfo.tycoon.credits_str), rewardBn);
    const energySnap = computeEnergySnapshot(user, nowSec);
    const nextEnergy =
      cfg.rewardEnergy > 0
        ? Math.min(energySnap.maxEnergy + 5, energySnap.energy + cfg.rewardEnergy)
        : energySnap.energy;
    const nextEnergyUpdatedAt = nextEnergy >= energySnap.maxEnergy ? nowSec : energySnap.energyUpdatedAt;

    await db.batch([
      db
        .prepare("UPDATE tycoon_state SET credits_str = ?, version = version + 1 WHERE user_id = ?")
        .bind(toString(updatedCredits), userId),
      db
        .prepare(
          `UPDATE users
           SET cores = cores + ?, hard_gems = hard_gems + ?, energy = ?, energy_updated_at = ?, version = version + 1
           WHERE id = ?`
        )
        .bind(cfg.rewardCores, cfg.rewardGems, nextEnergy, nextEnergyUpdatedAt, userId),
    ]);
  }

  return getClanQuestsOverview(db, userId, user.clan_id);
}

export async function getClansOverview(
  db: D1Database,
  userId: string,
  includeBots = true
): Promise<{
  myClan: ClanInfo | null;
  myClanMembers: ClanMemberInfo[];
  clanQuests: ClanQuestProgressView[];
  clans: ClanInfo[];
}> {
  const clansSql = includeBots
    ? "SELECT id, name, tag, owner_id, total_mmr, member_count FROM clans ORDER BY total_mmr DESC LIMIT 20"
    : "SELECT id, name, tag, owner_id, total_mmr, member_count FROM clans WHERE COALESCE(is_bot, 0) = 0 ORDER BY total_mmr DESC LIMIT 20";
  const [user, listRes] = await Promise.all([
    db.prepare("SELECT clan_id FROM users WHERE id = ?").bind(userId).first<{ clan_id: string | null }>(),
    db.prepare(clansSql).all<ClanInfo>(),
  ]);

  let myClan: ClanInfo | null = null;
  if (user?.clan_id) {
    myClan =
      listRes.results.find((c) => c.id === user.clan_id) ??
      (await db
        .prepare("SELECT id, name, tag, owner_id, total_mmr, member_count FROM clans WHERE id = ?")
        .bind(user.clan_id)
        .first<ClanInfo>());
  }

  let myClanMembers: ClanMemberInfo[] = [];
  if (myClan) {
    const membersRes = await db
      .prepare("SELECT id, telegram_id, nickname, first_name, mmr FROM users WHERE clan_id = ? ORDER BY mmr DESC LIMIT 50")
      .bind(myClan.id)
      .all<{
        id: string;
        telegram_id: number;
        nickname: string | null;
        first_name: string;
        mmr: number;
      }>();
    myClanMembers = membersRes.results.map((m) => ({
      id: m.id,
      nickname: getSafeDisplayName(m.nickname, m.first_name, m.telegram_id),
      mmr: m.mmr,
      isOwner: m.id === myClan!.owner_id,
    }));
  }

  const clanQuests = await getClanQuestsOverview(db, userId, myClan?.id ?? null);
  return { myClan, myClanMembers, clanQuests, clans: listRes.results };
}

export async function createClan(
  db: D1Database,
  userId: string,
  name: string,
  tag: string
): Promise<ClanInfo> {
  const user = await db
    .prepare("SELECT mmr, clan_id FROM users WHERE id = ?")
    .bind(userId)
    .first<{ mmr: number; clan_id: string | null }>();
  if (!user) throw new Error("USER_NOT_FOUND");
  if (user.clan_id) throw new Error("ALREADY_IN_CLAN");

  const nameCheck = validateClanName(name);
  if (!nameCheck.ok) {
    throw new Error(nameCheck.error === "FORBIDDEN_LINK" ? "CLAN_NAME_FORBIDDEN_LINK" : "INVALID_CLAN_NAME");
  }
  const tagCheck = validateClanTag(tag);
  if (!tagCheck.ok) {
    throw new Error(tagCheck.error === "FORBIDDEN_LINK" ? "CLAN_TAG_FORBIDDEN_LINK" : "INVALID_CLAN_TAG");
  }

  const cleanName = nameCheck.value;
  const cleanTag = tagCheck.value;

  const id = crypto.randomUUID();
  const nowSec = Math.floor(Date.now() / 1000);

  await db.batch([
    db
      .prepare(
        `INSERT INTO clans (id, name, tag, owner_id, total_mmr, member_count, created_at)
         VALUES (?, ?, ?, ?, ?, 1, ?)`
      )
      .bind(id, cleanName, cleanTag, userId, user.mmr, nowSec),
    db.prepare("UPDATE users SET clan_id = ?, version = version + 1 WHERE id = ?").bind(id, userId),
  ]);

  return {
    id,
    name: cleanName,
    tag: cleanTag,
    owner_id: userId,
    total_mmr: user.mmr,
    member_count: 1,
  };
}

export async function joinClan(db: D1Database, userId: string, clanId: string): Promise<ClanInfo> {
  const [user, clan] = await Promise.all([
    db.prepare("SELECT mmr, clan_id FROM users WHERE id = ?").bind(userId).first<{ mmr: number; clan_id: string | null }>(),
    db
      .prepare("SELECT id, name, tag, owner_id, total_mmr, member_count FROM clans WHERE id = ?")
      .bind(clanId)
      .first<ClanInfo>(),
  ]);
  if (!user) throw new Error("USER_NOT_FOUND");
  if (!clan) throw new Error("CLAN_NOT_FOUND");
  if (user.clan_id) throw new Error("ALREADY_IN_CLAN");
  if (clan.member_count >= 50) throw new Error("CLAN_FULL");

  await db.batch([
    db.prepare("UPDATE users SET clan_id = ?, version = version + 1 WHERE id = ?").bind(clan.id, userId),
    db
      .prepare("UPDATE clans SET member_count = member_count + 1, total_mmr = total_mmr + ? WHERE id = ?")
      .bind(user.mmr, clan.id),
  ]);

  return {
    ...clan,
    member_count: clan.member_count + 1,
    total_mmr: clan.total_mmr + user.mmr,
  };
}

export async function leaveClan(db: D1Database, userId: string): Promise<void> {
  const user = await db
    .prepare("SELECT mmr, clan_id FROM users WHERE id = ?")
    .bind(userId)
    .first<{ mmr: number; clan_id: string | null }>();
  if (!user?.clan_id) throw new Error("NOT_IN_CLAN");

  const clan = await db
    .prepare("SELECT id, member_count FROM clans WHERE id = ?")
    .bind(user.clan_id)
    .first<{ id: string; member_count: number }>();

  const stmts: D1PreparedStatement[] = [
    db.prepare("UPDATE users SET clan_id = NULL, version = version + 1 WHERE id = ?").bind(userId),
  ];

  if (clan) {
    if (clan.member_count <= 1) {
      stmts.push(db.prepare("DELETE FROM clans WHERE id = ?").bind(clan.id));
    } else {
      stmts.push(
        db
          .prepare("UPDATE clans SET member_count = member_count - 1, total_mmr = MAX(0, total_mmr - ?) WHERE id = ?")
          .bind(user.mmr, clan.id)
      );
    }
  }
  await db.batch(stmts);
}
