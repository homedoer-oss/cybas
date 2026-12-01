import {
  BigNum,
  CLAN_INCOME_BONUS,
  DAILY_QUESTS,
  ModuleState,
  QuestId,
  add,
  bn,
  computeQuestRewardCredits,
  fromString,
  getTotalRatePerSec,
  mul,
  toApproxNumber,
  toString,
} from "@cyber-bastion/shared";
import { incrementClanQuestProgress } from "./clans.js";

export interface QuestProgressView {
  id: QuestId;
  titleUk: string;
  progress: number;
  target: number;
  claimed: boolean;
  rewardCredits: number;
  rewardCreditsStr: string;
  rewardMinutes: number;
  rewardCores: number;
  rewardGems: number;
  rewardEnergy: number;
}

interface QuestRow {
  quest_id: string;
  progress: number;
  claimed: number;
}

export function todayQuestDate(): string {
  return new Date().toISOString().slice(0, 10);
}

async function getSteadyBaseRatePerSec(db: D1Database, userId: string): Promise<BigNum> {
  const nowSec = Math.floor(Date.now() / 1000);
  const [user, tycoon] = await Promise.all([
    db.prepare("SELECT vip_until, clan_id FROM users WHERE id = ?").bind(userId).first<{ vip_until: number; clan_id: string | null }>(),
    db.prepare("SELECT modules_json FROM tycoon_state WHERE user_id = ?").bind(userId).first<{ modules_json: string }>(),
  ]);
  if (!user || !tycoon) return bn(0);
  const modules = JSON.parse(tycoon.modules_json) as ModuleState[];
  const baseRate = getTotalRatePerSec(modules);
  const mult = (user.vip_until > nowSec ? 1.25 : 1) * (user.clan_id ? CLAN_INCOME_BONUS : 1);
  return mul(baseRate, mult);
}

export async function getDailyQuests(db: D1Database, userId: string): Promise<QuestProgressView[]> {
  const dateStr = todayQuestDate();
  const [rows, ratePerSec] = await Promise.all([
    db
      .prepare("SELECT quest_id, progress, claimed FROM user_quests WHERE user_id = ? AND quest_date = ?")
      .bind(userId, dateStr)
      .all<QuestRow>(),
    getSteadyBaseRatePerSec(db, userId),
  ]);

  const byId = new Map(rows.results.map((r) => [r.quest_id, r]));
  return DAILY_QUESTS.map((cfg) => {
    const row = byId.get(cfg.id);
    const rewardBn = computeQuestRewardCredits(ratePerSec, cfg);
    return {
      id: cfg.id,
      titleUk: cfg.titleUk,
      progress: Math.min(cfg.target, row?.progress ?? 0),
      target: cfg.target,
      claimed: (row?.claimed ?? 0) === 1,
      rewardCredits: Math.round(toApproxNumber(rewardBn)),
      rewardCreditsStr: toString(rewardBn),
      rewardMinutes: cfg.rewardMinutes,
      rewardCores: cfg.rewardCores,
      rewardGems: cfg.rewardGems,
      rewardEnergy: cfg.rewardEnergy,
    };
  });
}

export async function incrementQuestProgress(
  db: D1Database,
  userId: string,
  questId: QuestId,
  delta = 1
): Promise<void> {
  const cfg = DAILY_QUESTS.find((q) => q.id === questId);
  if (!cfg) return;
  const dateStr = todayQuestDate();
  await db
    .prepare(
      `INSERT INTO user_quests (user_id, quest_date, quest_id, progress, claimed)
       VALUES (?, ?, ?, ?, 0)
       ON CONFLICT(user_id, quest_date, quest_id)
       DO UPDATE SET progress = MIN(?, progress + ?)`
    )
    .bind(userId, dateStr, questId, Math.min(cfg.target, delta), cfg.target, delta)
    .run();

  const clanQuestMap: Partial<Record<QuestId, "clan_collect_10" | "clan_upgrades_10" | "clan_pvp_6">> = {
    collect_3: "clan_collect_10",
    upgrade_3: "clan_upgrades_10",
    play_pvp_2: "clan_pvp_6",
  };
  const clanQuestId = clanQuestMap[questId];
  if (clanQuestId) {
    const userRow = await db
      .prepare("SELECT clan_id FROM users WHERE id = ?")
      .bind(userId)
      .first<{ clan_id: string | null }>();
    if (userRow?.clan_id) {
      await incrementClanQuestProgress(db, userRow.clan_id, clanQuestId, delta);
    }
  }
}

export async function claimQuestReward(
  db: D1Database,
  userId: string,
  questId: QuestId
): Promise<QuestProgressView[]> {
  const cfg = DAILY_QUESTS.find((q) => q.id === questId);
  if (!cfg) throw new Error("UNKNOWN_QUEST");
  const dateStr = todayQuestDate();

  const row = await db
    .prepare("SELECT progress, claimed FROM user_quests WHERE user_id = ? AND quest_date = ? AND quest_id = ?")
    .bind(userId, dateStr, questId)
    .first<{ progress: number; claimed: number }>();

  if (!row || row.progress < cfg.target) throw new Error("QUEST_NOT_COMPLETED");
  if (row.claimed === 1) throw new Error("QUEST_ALREADY_CLAIMED");

  const claimRes = await db
    .prepare(
      `UPDATE user_quests SET claimed = 1 WHERE user_id = ? AND quest_date = ? AND quest_id = ? AND claimed = 0`
    )
    .bind(userId, dateStr, questId)
    .run();

  if ((claimRes.meta.changes ?? 0) === 0) throw new Error("QUEST_ALREADY_CLAIMED");

  const [tycoon, ratePerSec] = await Promise.all([
    db.prepare("SELECT credits_str FROM tycoon_state WHERE user_id = ?").bind(userId).first<{ credits_str: string }>(),
    getSteadyBaseRatePerSec(db, userId),
  ]);
  if (tycoon) {
    const rewardBn = computeQuestRewardCredits(ratePerSec, cfg);
    const updated = add(fromString(tycoon.credits_str), rewardBn);
    await db.batch([
      db
        .prepare("UPDATE tycoon_state SET credits_str = ?, version = version + 1 WHERE user_id = ?")
        .bind(toString(updated), userId),
      db
        .prepare(
          `UPDATE users
           SET cores = cores + ?, hard_gems = hard_gems + ?, energy = MIN(7, energy + ?), version = version + 1
           WHERE id = ?`
        )
        .bind(cfg.rewardCores, cfg.rewardGems, cfg.rewardEnergy, userId),
    ]);
  }

  return getDailyQuests(db, userId);
}
