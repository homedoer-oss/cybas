export type CompetitionPeriod = "daily" | "weekly";

export interface CompetitionRewardTier {
  minRank: number;
  maxRank: number;
  labelUk: string;
  cores: number;
  gems: number;
  energy: number;
}

export const COMPETITION_POINTS = {
  pvpWin: 25,
  pvpMatch: 8,
  upgrade: 3,
  collect: 5,
} as const;

export const DAILY_REWARD_TIERS: readonly CompetitionRewardTier[] = [
  { minRank: 1, maxRank: 1, labelUk: "1 місце", cores: 15, gems: 35, energy: 2 },
  { minRank: 2, maxRank: 2, labelUk: "2 місце", cores: 10, gems: 20, energy: 1 },
  { minRank: 3, maxRank: 3, labelUk: "3 місце", cores: 7, gems: 12, energy: 1 },
  { minRank: 4, maxRank: 10, labelUk: "Топ-10", cores: 4, gems: 6, energy: 0 },
  { minRank: 11, maxRank: 50, labelUk: "Топ-50", cores: 2, gems: 3, energy: 0 },
];

export const WEEKLY_REWARD_TIERS: readonly CompetitionRewardTier[] = [
  { minRank: 1, maxRank: 1, labelUk: "1 місце", cores: 60, gems: 150, energy: 5 },
  { minRank: 2, maxRank: 2, labelUk: "2 місце", cores: 40, gems: 100, energy: 3 },
  { minRank: 3, maxRank: 3, labelUk: "3 місце", cores: 25, gems: 60, energy: 2 },
  { minRank: 4, maxRank: 10, labelUk: "Топ-10", cores: 15, gems: 35, energy: 1 },
  { minRank: 11, maxRank: 50, labelUk: "Топ-50", cores: 8, gems: 15, energy: 0 },
];

export function getCompetitionRewardTiers(period: CompetitionPeriod): readonly CompetitionRewardTier[] {
  return period === "daily" ? DAILY_REWARD_TIERS : WEEKLY_REWARD_TIERS;
}

export function getRewardForRank(
  period: CompetitionPeriod,
  rank: number | null
): CompetitionRewardTier | null {
  if (!rank || rank < 1) return null;
  const tiers = getCompetitionRewardTiers(period);
  return tiers.find((t) => rank >= t.minRank && rank <= t.maxRank) ?? null;
}

export function getDailyPeriodKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function getPreviousDailyPeriodKey(now: Date = new Date()): string {
  const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
  return prev.toISOString().slice(0, 10);
}

/** ISO-8601 UTC week key, e.g. "2026-W48" (Monday 00:00 UTC to Sunday 23:59:59 UTC). */
export function getWeeklyPeriodKey(now: Date = new Date()): string {
  const utc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7; // Mon=1 .. Sun=7
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum); // nearest Thursday
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((utc.getTime() - yearStart.getTime()) / 86_400_000) + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

export function getPreviousWeeklyPeriodKey(now: Date = new Date()): string {
  const prev = new Date(now.getTime() - 7 * 86_400_000);
  return getWeeklyPeriodKey(prev);
}

export function getCompetitionPeriodKey(period: CompetitionPeriod, now: Date = new Date()): string {
  return period === "daily" ? getDailyPeriodKey(now) : getWeeklyPeriodKey(now);
}

export function getPreviousCompetitionPeriodKey(
  period: CompetitionPeriod,
  now: Date = new Date()
): string {
  return period === "daily" ? getPreviousDailyPeriodKey(now) : getPreviousWeeklyPeriodKey(now);
}

export function getCompetitionEndsAtSec(period: CompetitionPeriod, now: Date = new Date()): number {
  if (period === "daily") {
    const nextMidnight = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + 1,
      0,
      0,
      0
    );
    return Math.floor(nextMidnight / 1000);
  }
  const dayNum = now.getUTCDay() || 7; // Mon=1 .. Sun=7
  const daysUntilNextMonday = 8 - dayNum;
  const nextMonday = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + daysUntilNextMonday,
    0,
    0,
    0
  );
  return Math.floor(nextMonday / 1000);
}
