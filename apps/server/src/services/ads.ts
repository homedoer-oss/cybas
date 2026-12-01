import { AD_DAILY_LIMITS, AD_ENERGY_REWARD, AdRewardKind } from "@cyber-bastion/shared";
import { incrementQuestProgress, todayQuestDate } from "./quests.js";
import { UserRow, computeEnergySnapshot } from "./tycoon.js";

export async function ensureAdTables(db: D1Database): Promise<void> {
  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS ad_views (
        user_id TEXT NOT NULL,
        view_date TEXT NOT NULL,
        kind TEXT NOT NULL,
        count INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, view_date, kind)
      )`
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS ad_client_claims (
        user_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        claimed_at INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, kind)
      )`
    ),
  ]);
}

export interface AdViewsStatus {
  energy: { used: number; limit: number };
  quest: { used: number; limit: number };
}

export async function getAdViewsStatus(db: D1Database, userId: string): Promise<AdViewsStatus> {
  await ensureAdTables(db);
  const rows = await db
    .prepare("SELECT kind, count FROM ad_views WHERE user_id = ? AND view_date = ?")
    .bind(userId, todayQuestDate())
    .all<{ kind: string; count: number }>();
  const used = (k: AdRewardKind) => rows.results.find((r) => r.kind === k)?.count ?? 0;
  return {
    energy: { used: used("energy"), limit: AD_DAILY_LIMITS.energy },
    quest: { used: used("quest"), limit: AD_DAILY_LIMITS.quest },
  };
}

export type AdRewardResult =
  | { ok: true; kind: AdRewardKind; used: number; deduplicated?: boolean }
  | { ok: false; reason: "USER_NOT_FOUND" | "DAILY_LIMIT" | "COOLDOWN" };

/**
 * Called by AdsGram's server-to-server Reward URL after a user finished a rewarded ad,
 * or via authenticated client fallback when S2S postback is delayed/unconfigured.
 */
export async function grantAdReward(
  db: D1Database,
  telegramId: number,
  kind: AdRewardKind,
  opts?: { fromWebhook?: boolean }
): Promise<AdRewardResult> {
  await ensureAdTables(db);
  const user = await db
    .prepare("SELECT * FROM users WHERE telegram_id = ?")
    .bind(telegramId)
    .first<UserRow>();
  if (!user) return { ok: false, reason: "USER_NOT_FOUND" };

  const nowSec = Math.floor(Date.now() / 1000);
  const dateStr = todayQuestDate();

  if (opts?.fromWebhook) {
    const recentClient = await db
      .prepare("SELECT claimed_at FROM ad_client_claims WHERE user_id = ? AND kind = ?")
      .bind(user.id, kind)
      .first<{ claimed_at: number }>();
    if (recentClient && recentClient.claimed_at > 0 && nowSec - recentClient.claimed_at < 25) {
      await db
        .prepare("UPDATE ad_client_claims SET claimed_at = 0 WHERE user_id = ? AND kind = ?")
        .bind(user.id, kind)
        .run();
      const row = await db
        .prepare("SELECT count FROM ad_views WHERE user_id = ? AND view_date = ? AND kind = ?")
        .bind(user.id, dateStr, kind)
        .first<{ count: number }>();
      return { ok: true, kind, used: row?.count ?? 1, deduplicated: true };
    }
  }

  const limit = AD_DAILY_LIMITS[kind];
  // Atomically bump the counter only while under the daily cap.
  const bumped = await db
    .prepare(
      `INSERT INTO ad_views (user_id, view_date, kind, count) VALUES (?, ?, ?, 1)
       ON CONFLICT(user_id, view_date, kind) DO UPDATE SET count = count + 1 WHERE count < ?
       RETURNING count`
    )
    .bind(user.id, dateStr, kind, limit)
    .first<{ count: number }>();
  if (!bumped) return { ok: false, reason: "DAILY_LIMIT" };

  // Every rewarded view (either placement) counts toward the "watch ads" daily mission.
  await incrementQuestProgress(db, user.id, "watch_ads_3", 1);

  if (kind === "energy") {
    // Retry a few times on optimistic-lock conflicts with concurrent writes.
    for (let attempt = 0; attempt < 3; attempt++) {
      const fresh =
        attempt === 0
          ? user
          : await db.prepare("SELECT * FROM users WHERE id = ?").bind(user.id).first<UserRow>();
      if (!fresh) break;
      const snap = computeEnergySnapshot(fresh, nowSec);
      const newEnergy = Math.min(snap.maxEnergy, snap.energy + AD_ENERGY_REWARD);
      const updatedAt = newEnergy >= snap.maxEnergy ? nowSec : snap.energyUpdatedAt;
      const res = await db
        .prepare(
          `UPDATE users SET energy = ?, energy_updated_at = ?, version = version + 1 WHERE id = ? AND version = ?`
        )
        .bind(newEnergy, updatedAt, fresh.id, fresh.version)
        .run();
      if ((res.meta.changes ?? 0) > 0) break;
    }
  }

  return { ok: true, kind, used: bumped.count };
}

/**
 * Authenticated fallback called by the Mini App client after AdsGram SDK reports `done: true`,
 * in case S2S Reward URL postback has not yet arrived. Enforces a 12s per-kind cooldown and
 * writes a 25s dedupe marker so a late-arriving S2S callback will not double-credit.
 */
export async function claimClientAdReward(
  db: D1Database,
  userId: string,
  kind: AdRewardKind
): Promise<{ result: AdRewardResult; ads: AdViewsStatus }> {
  await ensureAdTables(db);
  const nowSec = Math.floor(Date.now() / 1000);
  const [user, prev] = await Promise.all([
    db.prepare("SELECT telegram_id FROM users WHERE id = ?").bind(userId).first<{ telegram_id: number }>(),
    db
      .prepare("SELECT claimed_at FROM ad_client_claims WHERE user_id = ? AND kind = ?")
      .bind(userId, kind)
      .first<{ claimed_at: number }>(),
  ]);
  if (!user) {
    return { result: { ok: false, reason: "USER_NOT_FOUND" }, ads: await getAdViewsStatus(db, userId) };
  }
  if (prev && prev.claimed_at > 0 && nowSec - prev.claimed_at < 12) {
    return { result: { ok: false, reason: "COOLDOWN" }, ads: await getAdViewsStatus(db, userId) };
  }

  const result = await grantAdReward(db, user.telegram_id, kind, { fromWebhook: false });
  if (result.ok) {
    await db
      .prepare(
        `INSERT INTO ad_client_claims (user_id, kind, claimed_at) VALUES (?, ?, ?)
         ON CONFLICT(user_id, kind) DO UPDATE SET claimed_at = excluded.claimed_at`
      )
      .bind(userId, kind, nowSec)
      .run();
  }
  const ads = await getAdViewsStatus(db, userId);
  return { result, ads };
}
