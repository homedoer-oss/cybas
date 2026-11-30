import type {
  CbbUpgradeId,
  CbbUpgradesMap,
  CompetitionPeriod,
  CompetitionRewardTier,
  ModuleId,
  ModuleState,
  QuestId,
  SeasonConversionBreakdown,
  UnitId,
} from "@cyber-bastion/shared";

export interface HydratedPlayerState {
  user: {
    id: string;
    telegramId: number;
    username: string | null;
    firstName: string;
    nickname: string;
    mmr: number;
    cores: number;
    hardGems: number;
    energy: number;
    maxEnergy: number;
    nextEnergyInSec: number;
    clanId: string | null;
    isVip: boolean;
    vipUntil: number;
    currentSeason: number;
    completedSeasons: number;
    cbbBalance: number;
  };
  tycoon: {
    creditsStr: string;
    pendingStr: string;
    ratePerSecStr: string;
    storageCapStr: string;
    storageLevel: number;
    storageHours: number;
    boostMult: number;
    boostUntil: number;
    lastCollectedAt: number;
    serverNowSec: number;
    offlineElapsedSec: number;
    modules: ModuleState[];
  };
  units: Array<{
    unitId: UnitId;
    level: number;
    stars: number;
    unlocked: boolean;
    equipped: Record<string, string>;
    ownedMods: string[];
  }>;
  inventory: Array<{
    itemId: string;
    quantity: number;
  }>;
}

export function getUnitIconUrl(unitId: UnitId): string {
  return `/assets/units/${unitId}.webp`;
}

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

export interface ClanInfo {
  id: string;
  name: string;
  tag: string;
  owner_id: string;
  total_mmr: number;
  member_count: number;
}

export interface LeaderboardEntry {
  id: string;
  nickname: string;
  mmr: number;
}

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
  tiers: CompetitionRewardTier[];
  previousReward: CompetitionPreviousReward | null;
}

export interface SeasonHistoryItem {
  seasonNumber: number;
  rawValue: number;
  convertedCbb: number;
  finalMmr: number;
  settledAt: number;
}

export interface TonWithdrawalItem {
  id: string;
  tonAddress: string;
  cbbAmount: number;
  status: string;
  createdAt: number;
}

export interface SeasonOverview {
  seasonNumber: number;
  durationWeeks: number;
  startsAtSec: number;
  endsAtSec: number;
  serverNowSec: number;
  completedSeasons: number;
  cbbBalance: number;
  cbbShopUnlocked: boolean;
  cbbShopRequiredSeasons: number;
  tonWithdrawUnlocked: boolean;
  tonWithdrawRequiredSeasons: number;
  minTonWithdrawCbb: number;
  conversionRatio: number;
  cbbUpgrades: CbbUpgradesMap;
  estimatedConversion: SeasonConversionBreakdown;
  history: SeasonHistoryItem[];
  withdrawals: TonWithdrawalItem[];
}

async function requestJson<T>(url: string, token: string | null, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const resp = await fetch(url, { ...init, headers });
  const data = (await resp.json()) as T & { error?: string };
  if (!resp.ok) {
    throw new Error(data.error || `HTTP_${resp.status}`);
  }
  return data;
}

export async function authenticateTelegram(
  initData: string,
  startParam?: string
): Promise<{ token: string; startParam: string | null; state: HydratedPlayerState }> {
  const body = initData
    ? { initData }
    : {
        devUser: {
          id: Number(localStorage.getItem("cb_dev_uid") || 1001),
          firstName: "Commander",
          username: "dev_commander",
          startParam,
        },
      };
  return requestJson("/api/auth/telegram", null, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function updateNickname(
  token: string,
  nickname: string
): Promise<{ state: HydratedPlayerState }> {
  return requestJson("/api/profile/nickname", token, {
    method: "POST",
    body: JSON.stringify({ nickname }),
  });
}

export function collectCredits(token: string): Promise<{ state: HydratedPlayerState }> {
  return requestJson("/api/tycoon/collect", token, { method: "POST" });
}

export function upgradeModule(
  token: string,
  moduleId: ModuleId,
  action: "level" | "star",
  count = 1
): Promise<{ state: HydratedPlayerState }> {
  return requestJson("/api/tycoon/upgrade-module", token, {
    method: "POST",
    body: JSON.stringify({ moduleId, action, count }),
  });
}

export function tapReactor(
  token: string,
  taps: number
): Promise<{ state: HydratedPlayerState; earnedStr: string }> {
  return requestJson("/api/tycoon/tap", token, {
    method: "POST",
    body: JSON.stringify({ taps }),
  });
}

export function equipModuleMod(
  token: string,
  moduleId: ModuleId,
  slot: "core" | "addon" | "finish",
  itemId: string
): Promise<{ state: HydratedPlayerState }> {
  return requestJson("/api/tycoon/equip-module", token, {
    method: "POST",
    body: JSON.stringify({ moduleId, slot, itemId }),
  });
}

export function upgradeStorage(token: string): Promise<{ state: HydratedPlayerState }> {
  return requestJson("/api/tycoon/upgrade-storage", token, { method: "POST" });
}

export function activateOverdrive(token: string): Promise<{ state: HydratedPlayerState }> {
  return requestJson("/api/tycoon/overdrive", token, { method: "POST" });
}

export function fetchQuests(token: string): Promise<{ quests: QuestProgressView[] }> {
  return requestJson("/api/quests", token);
}

export function claimQuest(
  token: string,
  questId: QuestId
): Promise<{ quests: QuestProgressView[]; state: HydratedPlayerState }> {
  return requestJson("/api/quests/claim", token, {
    method: "POST",
    body: JSON.stringify({ questId }),
  });
}

export function fetchClans(token: string): Promise<{ myClan: ClanInfo | null; clans: ClanInfo[] }> {
  return requestJson("/api/clans", token);
}

export function createClan(
  token: string,
  name: string,
  tag: string
): Promise<{ clan: ClanInfo; state: HydratedPlayerState }> {
  return requestJson("/api/clans/create", token, {
    method: "POST",
    body: JSON.stringify({ name, tag }),
  });
}

export function joinClan(
  token: string,
  clanId: string
): Promise<{ clan: ClanInfo; state: HydratedPlayerState }> {
  return requestJson("/api/clans/join", token, {
    method: "POST",
    body: JSON.stringify({ clanId }),
  });
}

export function leaveClan(token: string): Promise<{ state: HydratedPlayerState }> {
  return requestJson("/api/clans/leave", token, { method: "POST" });
}

export function upgradeUnit(
  token: string,
  unitId: UnitId,
  action: "level" | "star"
): Promise<{ state: HydratedPlayerState }> {
  return requestJson("/api/units/upgrade", token, {
    method: "POST",
    body: JSON.stringify({ unitId, action }),
  });
}

export function equipUnitMod(
  token: string,
  unitId: UnitId,
  slot: "offhand" | "weapon" | "chassis",
  itemId: string
): Promise<{ state: HydratedPlayerState }> {
  return requestJson("/api/units/equip", token, {
    method: "POST",
    body: JSON.stringify({ unitId, slot, itemId }),
  });
}

export function equipInventoryItem(
  token: string,
  itemId: string,
  unitId: UnitId
): Promise<{ state: HydratedPlayerState }> {
  return requestJson("/api/inventory/equip", token, {
    method: "POST",
    body: JSON.stringify({ itemId, unitId }),
  });
}

export function joinMatchmaking(
  token: string,
  allowBotFallback: boolean
): Promise<{ status: "waiting" } | { status: "matched"; roomId: string; vsBot: boolean }> {
  return requestJson("/api/matchmaking/join", token, {
    method: "POST",
    body: JSON.stringify({ allowBotFallback }),
  });
}

export function leaveMatchmaking(token: string): Promise<{ ok: boolean }> {
  return requestJson("/api/matchmaking/leave", token, { method: "POST" });
}

export function createDuel(token: string): Promise<{ code: string }> {
  return requestJson("/api/matchmaking/duel", token, {
    method: "POST",
    body: JSON.stringify({ action: "create" }),
  });
}

export function joinDuel(token: string, code: string): Promise<{ status: "matched"; roomId: string }> {
  return requestJson("/api/matchmaking/duel", token, {
    method: "POST",
    body: JSON.stringify({ action: "join", code }),
  });
}

export function fetchLeaderboard(token: string): Promise<{ entries: LeaderboardEntry[] }> {
  return requestJson("/api/leaderboard", token);
}

export function fetchCompetition(
  token: string,
  period: CompetitionPeriod
): Promise<{ competition: CompetitionOverview }> {
  return requestJson(`/api/competitions?period=${encodeURIComponent(period)}`, token);
}

export function claimCompetition(
  token: string,
  period: CompetitionPeriod
): Promise<{ competition: CompetitionOverview; state: HydratedPlayerState }> {
  return requestJson("/api/competitions/claim", token, {
    method: "POST",
    body: JSON.stringify({ period }),
  });
}

export function fetchSeasonOverview(token: string): Promise<{ season: SeasonOverview }> {
  return requestJson("/api/season/overview", token);
}

export function buyCbbItem(
  token: string,
  itemId: CbbUpgradeId
): Promise<{ season: SeasonOverview; state: HydratedPlayerState }> {
  return requestJson("/api/season/shop/buy", token, {
    method: "POST",
    body: JSON.stringify({ itemId }),
  });
}

export function withdrawCbbToTon(
  token: string,
  tonAddress: string,
  amount: number
): Promise<{ season: SeasonOverview; state: HydratedPlayerState }> {
  return requestJson("/api/season/withdraw", token, {
    method: "POST",
    body: JSON.stringify({ tonAddress, amount }),
  });
}

export function createStarInvoice(token: string, productId: string): Promise<{ invoiceUrl: string }> {
  return requestJson("/api/shop/invoice", token, {
    method: "POST",
    body: JSON.stringify({ productId }),
  });
}

export function buildRoomWsUrl(roomId: string, token: string): string {
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}/ws/room/${encodeURIComponent(roomId)}?token=${encodeURIComponent(token)}`;
}
