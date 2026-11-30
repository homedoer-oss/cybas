import { BigNum, toApproxNumber } from "./bignum.js";
import type { ModuleState } from "./balance.js";

/**
 * Economy calculation for max seasonal progression (active F2P player):
 * - 10 modules to 5★ (Lv.100): 10 * (5 + 10 + 15 + 20) = 500 Cores
 * - 9 units to 5★ (Lv.30): 9 * (4 + 8 + 12 + 16) = 360 Cores
 * - Total Cores required: 860 Cores
 * - Active F2P income (~9 quests + ~20 PvP + ~4 competitions) ≈ 30–35 Cores/day => ~26–29 days
 * - Moderate player (~20–25 Cores/day) => ~35–42 days
 * => Optimal season length: 5 weeks (35 days).
 */
export const SEASON_DURATION_WEEKS = 5;
export const SEASON_DURATION_DAYS = SEASON_DURATION_WEEKS * 7; // 35 days
export const SEASON_DURATION_SEC = SEASON_DURATION_DAYS * 86_400;

/** Season 1 start anchor (UTC). */
export const SEASON_1_START_SEC = Math.floor(Date.UTC(2026, 10, 23, 0, 0, 0) / 1000);

/** 50% of accumulated seasonal value converts into CBB tokens; 50% is burned. */
export const SEASON_CONVERSION_RATIO = 0.5;

/** Milestones unlocked after completing N seasons. */
export const CBB_SHOP_MIN_COMPLETED_SEASONS = 1;
export const TON_WITHDRAW_MIN_COMPLETED_SEASONS = 3;
export const MIN_TON_WITHDRAW_CBB = 500;

export type CbbUpgradeId =
  | "cbb_income_boost"
  | "cbb_start_capital"
  | "cbb_energy_cap"
  | "cbb_pvp_cores"
  | "cbb_overdrive_pack";

export interface CbbShopItemConfig {
  id: CbbUpgradeId;
  titleUk: string;
  descUk: string;
  permanent: boolean;
  maxLevel: number; // 0 for repeatable consumables
  baseCostCbb: number;
  costMultiplier: number;
}

export const CBB_SHOP_ITEMS: readonly CbbShopItemConfig[] = [
  {
    id: "cbb_income_boost",
    titleUk: "Квантовий підсилювач",
    descUk: "+15% до пасивного доходу бази назавжди (за рівень)",
    permanent: true,
    maxLevel: 5,
    baseCostCbb: 250,
    costMultiplier: 1.85,
  },
  {
    id: "cbb_start_capital",
    titleUk: "Стартовий фонд сезону",
    descUk: "+2 500 кредитів та +5 Ядер на старті кожного нового сезону",
    permanent: true,
    maxLevel: 3,
    baseCostCbb: 300,
    costMultiplier: 2.1,
  },
  {
    id: "cbb_energy_cap",
    titleUk: "Енергокомірка +1⚡",
    descUk: "+1 до максимального запасу енергії назавжди",
    permanent: true,
    maxLevel: 3,
    baseCostCbb: 400,
    costMultiplier: 2.1,
  },
  {
    id: "cbb_pvp_cores",
    titleUk: "Трофейний екстрактор",
    descUk: "+1 додаткове Ядро за кожну перемогу в PvP назавжди",
    permanent: true,
    maxLevel: 2,
    baseCostCbb: 600,
    costMultiplier: 2.5,
  },
  {
    id: "cbb_overdrive_pack",
    titleUk: "Імпульс Овердрайву (x2)",
    descUk: "Миттєво активує x2 дохід бази на 30 хв у поточному сезоні",
    permanent: false,
    maxLevel: 0,
    baseCostCbb: 80,
    costMultiplier: 1,
  },
];

export const CBB_SHOP_ITEM_IDS = CBB_SHOP_ITEMS.map((i) => i.id) as [
  CbbUpgradeId,
  ...CbbUpgradeId[],
];

export type CbbUpgradesMap = Partial<Record<CbbUpgradeId, number>>;

export function getCbbShopItemConfig(id: CbbUpgradeId): CbbShopItemConfig {
  const found = CBB_SHOP_ITEMS.find((i) => i.id === id);
  if (!found) throw new Error(`Unknown CBB shop item: ${id}`);
  return found;
}

export function getCbbItemCost(id: CbbUpgradeId, currentLevel: number): number {
  const cfg = getCbbShopItemConfig(id);
  if (!cfg.permanent) return cfg.baseCostCbb;
  return Math.round(cfg.baseCostCbb * cfg.costMultiplier ** Math.max(0, currentLevel));
}

export function getCbbIncomeMultiplier(upgrades: CbbUpgradesMap): number {
  const lvl = Math.max(0, Math.min(5, upgrades.cbb_income_boost ?? 0));
  return 1 + lvl * 0.15;
}

export function getCbbBonusMaxEnergy(upgrades: CbbUpgradesMap): number {
  return Math.max(0, Math.min(3, upgrades.cbb_energy_cap ?? 0));
}

export function getCbbBonusPvpWinCores(upgrades: CbbUpgradesMap): number {
  return Math.max(0, Math.min(2, upgrades.cbb_pvp_cores ?? 0));
}

export function getCbbSeasonStartBonus(upgrades: CbbUpgradesMap): {
  credits: number;
  cores: number;
} {
  const lvl = Math.max(0, Math.min(3, upgrades.cbb_start_capital ?? 0));
  return {
    credits: 100 + lvl * 2_500,
    cores: 5 + lvl * 5,
  };
}

export function getActiveSeasonInfo(nowSec: number = Math.floor(Date.now() / 1000)): {
  seasonNumber: number;
  startsAtSec: number;
  endsAtSec: number;
  remainingSec: number;
} {
  const elapsed = Math.max(0, nowSec - SEASON_1_START_SEC);
  const seasonIndex = Math.floor(elapsed / SEASON_DURATION_SEC);
  const seasonNumber = seasonIndex + 1;
  const startsAtSec = SEASON_1_START_SEC + seasonIndex * SEASON_DURATION_SEC;
  const endsAtSec = startsAtSec + SEASON_DURATION_SEC;
  return {
    seasonNumber,
    startsAtSec,
    endsAtSec,
    remainingSec: Math.max(0, endsAtSec - nowSec),
  };
}

export interface SeasonConversionInput {
  credits: BigNum;
  modules: readonly ModuleState[];
  storageLevel: number;
  units: ReadonlyArray<{ unlocked: boolean; level: number; stars: number }>;
  cores: number;
  hardGems: number;
  mmr: number;
  inventoryTotalQty: number;
}

export interface SeasonConversionBreakdown {
  creditsValue: number;
  baseValue: number;
  unitsValue: number;
  resourcesValue: number;
  mmrValue: number;
  rawValue: number;
  convertedCbb: number;
  burnedValue: number;
  conversionRatio: number;
}

/**
 * Computes seasonal accumulated value and converts 50% into CBB tokens (50% burn).
 * Uses logarithmic scaling for BigNum credits so idle exponential growth stays balanced.
 */
export function calculateSeasonConversion(input: SeasonConversionInput): SeasonConversionBreakdown {
  // Credits value: smooth log10 curve (e.g. 1K -> 45, 1M -> 90, 1B -> 135, 1T -> 180)
  let creditsValue = 0;
  if (input.credits.m > 0) {
    const log10Val = Math.max(0, input.credits.e + Math.log10(input.credits.m));
    creditsValue = Math.floor(log10Val * 15);
  } else {
    const approx = toApproxNumber(input.credits);
    if (approx > 1) creditsValue = Math.floor(Math.log10(approx) * 15);
  }

  let baseValue = Math.max(0, input.storageLevel - 1) * 20;
  for (const m of input.modules) {
    if (!m.unlocked) continue;
    baseValue += m.level * 4 + Math.max(0, m.stars - 1) * 35;
  }

  let unitsValue = 0;
  for (const u of input.units) {
    if (!u.unlocked) continue;
    unitsValue += u.level * 5 + Math.max(0, u.stars - 1) * 40;
  }

  const resourcesValue =
    Math.max(0, input.cores) * 6 +
    Math.max(0, input.hardGems) * 3 +
    Math.max(0, input.inventoryTotalQty) * 12;

  const mmrValue = Math.floor(Math.max(0, input.mmr - 1000) * 0.5);

  const rawValue = creditsValue + baseValue + unitsValue + resourcesValue + mmrValue;
  const convertedCbb = Math.floor(rawValue * SEASON_CONVERSION_RATIO);
  const burnedValue = Math.max(0, rawValue - convertedCbb);

  return {
    creditsValue,
    baseValue,
    unitsValue,
    resourcesValue,
    mmrValue,
    rawValue,
    convertedCbb,
    burnedValue,
    conversionRatio: SEASON_CONVERSION_RATIO,
  };
}
