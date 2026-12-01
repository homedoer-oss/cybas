import {
  CompetitionPeriod,
  CompetitionRewardTier,
  getCompetitionEndsAtSec,
  getCompetitionPeriodKey,
  getCompetitionRewardTiers,
  getDailyPeriodKey,
  getPreviousCompetitionPeriodKey,
  getRewardForRank,
  getSafeDisplayName,
  getWeeklyPeriodKey,
} from "@cyber-bastion/shared";

export interface CompetitionLeaderboardEntry {
  rank: number;
  userId: string;
  nickname: string;
  score: number;
  wins: number;
  isMe: boolean;
}

export interface CompetitionPreviousReward {
  periodKey: string;
  rank: number;
  score: number;
  cores: number;
  gems: number;
  energy: number;
  claimed: boolean;
}

export interface CompetitionOverview {
  period: CompetitionPeriod;
  periodKey: string;
  endsAtSec: number;
  serverNowSec: number;
  myRank: number | null;
  myScore: number;
  myWins: number;
  entries: CompetitionLeaderboardEntry[];
  tiers: readonly CompetitionRewardTier[];
  previousReward: CompetitionPreviousReward | null;
}

export async function ensureCompetitionTables(db: D1Database): Promise<void> {
  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS competition_scores (
        period_type TEXT NOT NULL,
        period_key TEXT NOT NULL,
        user_id TEXT NOT NULL,
        score INTEGER NOT NULL DEFAULT 0,
        wins INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (period_type, period_key, user_id)
      )`
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_comp_scores_rank
       ON competition_scores(period_type, period_key, score DESC, updated_at ASC)`
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS competition_claims (
        period_type TEXT NOT NULL,
        period_key TEXT NOT NULL,
        user_id TEXT NOT NULL,
        rank INTEGER NOT NULL,
        cores_reward INTEGER NOT NULL,
        gems_reward INTEGER NOT NULL,
        energy_reward INTEGER NOT NULL,
        claimed_at INTEGER NOT NULL,
        PRIMARY KEY (period_type, period_key, user_id)
      )`
    ),
  ]);
}

export async function recordCompetitionPoints(
  db: D1Database,
  userId: string,
  pointsDelta: number,
  winsDelta = 0,
  now: Date = new Date()
): Promise<void> {
  const safePoints = Math.max(0, Math.floor(pointsDelta));
  const safeWins = Math.max(0, Math.floor(winsDelta));
  if (safePoints === 0 && safeWins === 0) return;

  await ensureCompetitionTables(db);
  const dailyKey = getDailyPeriodKey(now);
  const weeklyKey = getWeeklyPeriodKey(now);
  const nowSec = Math.floor(now.getTime() / 1000);

  const upsertSql = `
    INSERT INTO competition_scores (period_type, period_key, user_id, score, wins, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(period_type, period_key, user_id)
    DO UPDATE SET
      score = score + excluded.score,
      wins = wins + excluded.wins,
      updated_at = excluded.updated_at
  `;

  await db.batch([
    db.prepare(upsertSql).bind("daily", dailyKey, userId, safePoints, safeWins, nowSec),
    db.prepare(upsertSql).bind("weekly", weeklyKey, userId, safePoints, safeWins, nowSec),
  ]);
}

async function computeUserRank(
  db: D1Database,
  period: CompetitionPeriod,
  periodKey: string,
  score: number,
  updatedAt: number,
  includeBots = true
): Promise<number> {
  const row = await db
    .prepare(
      includeBots
        ? `SELECT COUNT(*) + 1 AS rank
           FROM competition_scores
           WHERE period_type = ?
             AND period_key = ?
             AND (score > ? OR (score = ? AND updated_at < ?))`
        : `SELECT COUNT(*) + 1 AS rank
           FROM competition_scores cs
           JOIN users u ON u.id = cs.user_id
           WHERE cs.period_type = ?
             AND cs.period_key = ?
             AND COALESCE(u.is_bot, 0) = 0
             AND (cs.score > ? OR (cs.score = ? AND cs.updated_at < ?))`
    )
    .bind(period, periodKey, score, score, updatedAt)
    .first<{ rank: number }>();
  return Number(row?.rank ?? 1);
}

export async function getCompetitionOverview(
  db: D1Database,
  userId: string,
  period: CompetitionPeriod,
  now: Date = new Date(),
  includeBots = true
): Promise<CompetitionOverview> {
  await ensureCompetitionTables(db);
  const periodKey = getCompetitionPeriodKey(period, now);
  const prevKey = getPreviousCompetitionPeriodKey(period, now);
  const serverNowSec = Math.floor(now.getTime() / 1000);
  const endsAtSec = getCompetitionEndsAtSec(period, now);

  const botFilter = includeBots ? "" : " AND COALESCE(u.is_bot, 0) = 0";

  const [topRes, myCur, myPrev, myPrevClaim] = await Promise.all([
    db
      .prepare(
        `SELECT cs.user_id, cs.score, cs.wins, u.telegram_id, u.nickname, u.first_name
         FROM competition_scores cs
         JOIN users u ON u.id = cs.user_id
         WHERE cs.period_type = ? AND cs.period_key = ? AND cs.score > 0${botFilter}
         ORDER BY cs.score DESC, cs.updated_at ASC
         LIMIT 50`
      )
      .bind(period, periodKey)
      .all<{
        user_id: string;
        score: number;
        wins: number;
        telegram_id: number;
        nickname: string | null;
        first_name: string;
      }>(),
    db
      .prepare(
        `SELECT score, wins, updated_at
         FROM competition_scores
         WHERE period_type = ? AND period_key = ? AND user_id = ?`
      )
      .bind(period, periodKey, userId)
      .first<{ score: number; wins: number; updated_at: number }>(),
    db
      .prepare(
        `SELECT score, updated_at
         FROM competition_scores
         WHERE period_type = ? AND period_key = ? AND user_id = ?`
      )
      .bind(period, prevKey, userId)
      .first<{ score: number; updated_at: number }>(),
    db
      .prepare(
        `SELECT rank, cores_reward, gems_reward, energy_reward
         FROM competition_claims
         WHERE period_type = ? AND period_key = ? AND user_id = ?`
      )
      .bind(period, prevKey, userId)
      .first<{ rank: number; cores_reward: number; gems_reward: number; energy_reward: number }>(),
  ]);

  const entries: CompetitionLeaderboardEntry[] = topRes.results.map((r, idx) => ({
    rank: idx + 1,
    userId: r.user_id,
    nickname: getSafeDisplayName(r.nickname, r.first_name, r.telegram_id),
    score: r.score,
    wins: r.wins,
    isMe: r.user_id === userId,
  }));

  let myRank: number | null = null;
  const myScore = myCur?.score ?? 0;
  const myWins = myCur?.wins ?? 0;
  if (myCur && myCur.score > 0) {
    const inTop = entries.find((e) => e.isMe);
    myRank = inTop
      ? inTop.rank
      : await computeUserRank(db, period, periodKey, myCur.score, myCur.updated_at, includeBots);
  }

  let previousReward: CompetitionPreviousReward | null = null;
  if (myPrevClaim) {
    previousReward = {
      periodKey: prevKey,
      rank: myPrevClaim.rank,
      score: myPrev?.score ?? 0,
      cores: myPrevClaim.cores_reward,
      gems: myPrevClaim.gems_reward,
      energy: myPrevClaim.energy_reward,
      claimed: true,
    };
  } else if (myPrev && myPrev.score > 0) {
    const prevRank = await computeUserRank(db, period, prevKey, myPrev.score, myPrev.updated_at, includeBots);
    const tier = getRewardForRank(period, prevRank);
    if (tier) {
      previousReward = {
        periodKey: prevKey,
        rank: prevRank,
        score: myPrev.score,
        cores: tier.cores,
        gems: tier.gems,
        energy: tier.energy,
        claimed: false,
      };
    }
  }

  return {
    period,
    periodKey,
    endsAtSec,
    serverNowSec,
    myRank,
    myScore,
    myWins,
    entries,
    tiers: getCompetitionRewardTiers(period),
    previousReward,
  };
}

export async function claimCompetitionReward(
  db: D1Database,
  userId: string,
  period: CompetitionPeriod,
  now: Date = new Date(),
  includeBots = true
): Promise<CompetitionOverview> {
  await ensureCompetitionTables(db);
  const prevKey = getPreviousCompetitionPeriodKey(period, now);
  const nowSec = Math.floor(now.getTime() / 1000);

  const myPrev = await db
    .prepare(
      `SELECT score, updated_at
       FROM competition_scores
       WHERE period_type = ? AND period_key = ? AND user_id = ?`
    )
    .bind(period, prevKey, userId)
    .first<{ score: number; updated_at: number }>();

  if (!myPrev || myPrev.score <= 0) {
    throw new Error("NO_COMPETITION_REWARD");
  }

  const prevRank = await computeUserRank(db, period, prevKey, myPrev.score, myPrev.updated_at, includeBots);
  const tier = getRewardForRank(period, prevRank);
  if (!tier) {
    throw new Error("NO_COMPETITION_REWARD");
  }

  const insertRes = await db
    .prepare(
      `INSERT OR IGNORE INTO competition_claims
       (period_type, period_key, user_id, rank, cores_reward, gems_reward, energy_reward, claimed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(period, prevKey, userId, prevRank, tier.cores, tier.gems, tier.energy, nowSec)
    .run();

  if ((insertRes.meta.changes ?? 0) === 0) {
    throw new Error("REWARD_ALREADY_CLAIMED");
  }

  await db
    .prepare(
      `UPDATE users
       SET cores = cores + ?,
           hard_gems = hard_gems + ?,
           energy = MIN(12, energy + ?),
           version = version + 1
       WHERE id = ?`
    )
    .bind(tier.cores, tier.gems, tier.energy, userId)
    .run();

  return getCompetitionOverview(db, userId, period, now);
}
