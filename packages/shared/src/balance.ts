import { BigNum, add, bn, floorWhole, gte, mul, powFactor } from "./bignum.js";

export type ModuleId =
  | "energy_core"
  | "ore_quarry"
  | "alloy_smelter"
  | "arsenal_workshop"
  | "assembly_line"
  | "silicon_mine"
  | "chip_lab"
  | "shield_foundry"
  | "drone_dock"
  | "quantum_reactor";

export type UnitId =
  | "shield_guard"
  | "rail_sniper"
  | "phantom_blade"
  | "field_medic"
  | "tesla_drone"
  | "rocket_trooper"
  | "cryo_titan"
  | "plasma_reaper"
  | "aegis_sentinel";

export interface ModuleConfig {
  id: ModuleId;
  nameUk: string;
  nameEn: string;
  baseRate: number;
  baseCost: number;
  growth: number;
  unlockCost: number;
  tier: number;
  requiredCoreLevel: number;
  requiredModuleId?: ModuleId;
  feedsModuleId?: ModuleId;
  isAuxiliary?: boolean;
}

export const TYCOON_MODULES: readonly ModuleConfig[] = [
  {
    id: "energy_core",
    nameUk: "Енергоядро",
    nameEn: "Energy Core",
    baseRate: 3,
    baseCost: 20,
    growth: 1.16,
    unlockCost: 0,
    tier: 1,
    requiredCoreLevel: 1,
  },
  {
    id: "ore_quarry",
    nameUk: "Рудний кар'єр",
    nameEn: "Ore Quarry",
    baseRate: 10,
    baseCost: 90,
    growth: 1.16,
    unlockCost: 120,
    tier: 2,
    requiredCoreLevel: 2,
    feedsModuleId: "alloy_smelter",
    isAuxiliary: true,
  },
  {
    id: "alloy_smelter",
    nameUk: "Плавильня сплавів",
    nameEn: "Alloy Smelter",
    baseRate: 22,
    baseCost: 280,
    growth: 1.17,
    unlockCost: 450,
    tier: 2,
    requiredCoreLevel: 3,
    requiredModuleId: "ore_quarry",
  },
  {
    id: "arsenal_workshop",
    nameUk: "Збройовий цех",
    nameEn: "Arsenal Workshop",
    baseRate: 70,
    baseCost: 1_400,
    growth: 1.17,
    unlockCost: 2_200,
    tier: 3,
    requiredCoreLevel: 5,
    feedsModuleId: "assembly_line",
    isAuxiliary: true,
  },
  {
    id: "assembly_line",
    nameUk: "Складальний конвеєр",
    nameEn: "Assembly Line",
    baseRate: 160,
    baseCost: 4_200,
    growth: 1.18,
    unlockCost: 7_500,
    tier: 3,
    requiredCoreLevel: 6,
    requiredModuleId: "arsenal_workshop",
  },
  {
    id: "silicon_mine",
    nameUk: "Шахта кремнію",
    nameEn: "Silicon Mine",
    baseRate: 520,
    baseCost: 18_000,
    growth: 1.18,
    unlockCost: 32_000,
    tier: 4,
    requiredCoreLevel: 8,
    feedsModuleId: "chip_lab",
    isAuxiliary: true,
  },
  {
    id: "chip_lab",
    nameUk: "Лабораторія чіпів",
    nameEn: "Chip Lab",
    baseRate: 1_250,
    baseCost: 58_000,
    growth: 1.19,
    unlockCost: 110_000,
    tier: 4,
    requiredCoreLevel: 10,
    requiredModuleId: "silicon_mine",
  },
  {
    id: "shield_foundry",
    nameUk: "Генератор щитів",
    nameEn: "Shield Foundry",
    baseRate: 4_800,
    baseCost: 210_000,
    growth: 1.19,
    unlockCost: 420_000,
    tier: 5,
    requiredCoreLevel: 12,
    feedsModuleId: "drone_dock",
    isAuxiliary: true,
  },
  {
    id: "drone_dock",
    nameUk: "Дрон-док",
    nameEn: "Drone Dock",
    baseRate: 12_000,
    baseCost: 950_000,
    growth: 1.2,
    unlockCost: 1_800_000,
    tier: 5,
    requiredCoreLevel: 15,
    requiredModuleId: "shield_foundry",
  },
  {
    id: "quantum_reactor",
    nameUk: "Квантовий реактор",
    nameEn: "Quantum Reactor",
    baseRate: 95_000,
    baseCost: 14_000_000,
    growth: 1.21,
    unlockCost: 25_000_000,
    tier: 6,
    requiredCoreLevel: 20,
  },
];

export const MODULE_IDS = TYCOON_MODULES.map((m) => m.id) as [ModuleId, ...ModuleId[]];

export interface ModuleState {
  id: ModuleId;
  level: number;
  stars: number;
  unlocked: boolean;
  equipped?: Record<string, string>;
  ownedMods?: string[];
}

export interface UnitConfig {
  id: UnitId;
  nameUk: string;
  nameEn: string;
  role: "Tank" | "Ranged" | "Assassin" | "Support" | "Control";
  requiredModuleId: ModuleId;
  baseHp: number;
  baseAtk: number;
  range: number;
  attackCooldownMs: number;
  maxMana: number;
  unlockCost: number;
  baseUpgradeCost: number;
  growth: number;
  defaultUnlocked: boolean;
}

export const UNIT_CONFIGS: Record<UnitId, UnitConfig> = {
  shield_guard: {
    id: "shield_guard",
    nameUk: "Щитоносець",
    nameEn: "Shield Guard",
    role: "Tank",
    requiredModuleId: "energy_core",
    baseHp: 460,
    baseAtk: 34,
    range: 1,
    attackCooldownMs: 1100,
    maxMana: 100,
    unlockCost: 0,
    baseUpgradeCost: 60,
    growth: 1.22,
    defaultUnlocked: true,
  },
  rail_sniper: {
    id: "rail_sniper",
    nameUk: "Снайпер",
    nameEn: "Rail Sniper",
    role: "Ranged",
    requiredModuleId: "energy_core",
    baseHp: 210,
    baseAtk: 68,
    range: 4,
    attackCooldownMs: 1300,
    maxMana: 100,
    unlockCost: 0,
    baseUpgradeCost: 75,
    growth: 1.22,
    defaultUnlocked: true,
  },
  phantom_blade: {
    id: "phantom_blade",
    nameUk: "Фантом",
    nameEn: "Phantom Blade",
    role: "Assassin",
    requiredModuleId: "energy_core",
    baseHp: 260,
    baseAtk: 56,
    range: 1,
    attackCooldownMs: 800,
    maxMana: 75,
    unlockCost: 0,
    baseUpgradeCost: 85,
    growth: 1.22,
    defaultUnlocked: true,
  },
  field_medic: {
    id: "field_medic",
    nameUk: "Інженер",
    nameEn: "Field Medic",
    role: "Support",
    requiredModuleId: "alloy_smelter",
    baseHp: 250,
    baseAtk: 38,
    range: 3,
    attackCooldownMs: 1200,
    maxMana: 100,
    unlockCost: 1_500,
    baseUpgradeCost: 110,
    growth: 1.24,
    defaultUnlocked: false,
  },
  tesla_drone: {
    id: "tesla_drone",
    nameUk: "Тесла-бот",
    nameEn: "Tesla Drone",
    role: "Control",
    requiredModuleId: "chip_lab",
    baseHp: 280,
    baseAtk: 46,
    range: 2,
    attackCooldownMs: 1150,
    maxMana: 100,
    unlockCost: 12_000,
    baseUpgradeCost: 160,
    growth: 1.24,
    defaultUnlocked: false,
  },
  rocket_trooper: {
    id: "rocket_trooper",
    nameUk: "Ракетник",
    nameEn: "Rocket Trooper",
    role: "Ranged",
    requiredModuleId: "assembly_line",
    baseHp: 245,
    baseAtk: 64,
    range: 3,
    attackCooldownMs: 1350,
    maxMana: 90,
    unlockCost: 28_000,
    baseUpgradeCost: 220,
    growth: 1.25,
    defaultUnlocked: false,
  },
  cryo_titan: {
    id: "cryo_titan",
    nameUk: "Криголам",
    nameEn: "Cryo Titan",
    role: "Tank",
    requiredModuleId: "drone_dock",
    baseHp: 440,
    baseAtk: 44,
    range: 1,
    attackCooldownMs: 1150,
    maxMana: 100,
    unlockCost: 65_000,
    baseUpgradeCost: 290,
    growth: 1.25,
    defaultUnlocked: false,
  },
  plasma_reaper: {
    id: "plasma_reaper",
    nameUk: "Жнець",
    nameEn: "Plasma Reaper",
    role: "Assassin",
    requiredModuleId: "drone_dock",
    baseHp: 295,
    baseAtk: 66,
    range: 1,
    attackCooldownMs: 760,
    maxMana: 80,
    unlockCost: 140_000,
    baseUpgradeCost: 380,
    growth: 1.25,
    defaultUnlocked: false,
  },
  aegis_sentinel: {
    id: "aegis_sentinel",
    nameUk: "Оберіг",
    nameEn: "Aegis Sentinel",
    role: "Support",
    requiredModuleId: "quantum_reactor",
    baseHp: 340,
    baseAtk: 44,
    range: 3,
    attackCooldownMs: 1150,
    maxMana: 90,
    unlockCost: 300_000,
    baseUpgradeCost: 500,
    growth: 1.26,
    defaultUnlocked: false,
  },
};

export const UNIT_IDS = Object.keys(UNIT_CONFIGS) as UnitId[];

export const ENERGY_MAX = 5;
export const ENERGY_MAX_VIP = 7;
export const ENERGY_REGEN_SECONDS = 20 * 60; // 20 min
export const MAX_STORAGE_LEVEL = 5; // 4h -> 6h -> 8h -> 10h -> 12h
export const MATCH_PREP_SECONDS = 15;
export const MATCH_ROUNDS_TO_WIN = 2; // Best of 3

export function getModuleConfig(id: ModuleId): ModuleConfig {
  const found = TYCOON_MODULES.find((m) => m.id === id);
  if (!found) throw new Error(`Unknown module: ${id}`);
  return found;
}

export function getEnergyCoreLevel(modules: readonly ModuleState[]): number {
  const core = modules.find((m) => m.id === "energy_core");
  return core?.unlocked ? Math.max(1, core.level) : 1;
}

export function canUnlockModule(
  modules: readonly ModuleState[],
  moduleId: ModuleId
): {
  ok: boolean;
  requiredCoreLevel: number;
  currentCoreLevel: number;
  requiredModuleId?: ModuleId;
  requiredModuleBuilt: boolean;
} {
  const cfg = getModuleConfig(moduleId);
  const currentCoreLevel = getEnergyCoreLevel(modules);
  const reqModOk = cfg.requiredModuleId
    ? Boolean(modules.find((m) => m.id === cfg.requiredModuleId)?.unlocked)
    : true;
  return {
    ok: currentCoreLevel >= cfg.requiredCoreLevel && reqModOk,
    requiredCoreLevel: cfg.requiredCoreLevel,
    currentCoreLevel,
    requiredModuleId: cfg.requiredModuleId,
    requiredModuleBuilt: reqModOk,
  };
}

export function isUnitBuildingBuilt(modules: readonly ModuleState[], unitId: UnitId): boolean {
  const cfg = UNIT_CONFIGS[unitId];
  const mod = modules.find((m) => m.id === cfg.requiredModuleId);
  return Boolean(mod?.unlocked);
}

export type InventoryCategory = "shield" | "weapon" | "armor" | "coils" | "ammo";

export interface InventoryItemDef {
  id: string;
  nameUk: string;
  category: InventoryCategory;
  icon: string;
  slot: "offhand" | "weapon" | "chassis";
  compatibleUnits: readonly UnitId[];
  sourceModuleId: ModuleId;
  craftCredits: number;
}

export const INVENTORY_ITEMS: readonly InventoryItemDef[] = [
  {
    id: "plasma_wall",
    nameUk: "Плазмобар'єр",
    category: "shield",
    icon: "shield",
    slot: "offhand",
    compatibleUnits: ["shield_guard"],
    sourceModuleId: "energy_core",
    craftCredits: 250,
  },
  {
    id: "plasma_lance",
    nameUk: "Плазмоспис",
    category: "weapon",
    icon: "weapon",
    slot: "weapon",
    compatibleUnits: ["shield_guard"],
    sourceModuleId: "energy_core",
    craftCredits: 320,
  },
  {
    id: "cryo_lance",
    nameUk: "Кріо-спис",
    category: "weapon",
    icon: "weapon",
    slot: "weapon",
    compatibleUnits: ["rail_sniper"],
    sourceModuleId: "energy_core",
    craftCredits: 380,
  },
  {
    id: "mantis_blades",
    nameUk: "Леза Мантіс",
    category: "weapon",
    icon: "weapon",
    slot: "weapon",
    compatibleUnits: ["phantom_blade"],
    sourceModuleId: "energy_core",
    craftCredits: 420,
  },
  {
    id: "obsidian_gold",
    nameUk: "Броня Обсидіан",
    category: "armor",
    icon: "armor",
    slot: "chassis",
    compatibleUnits: ["shield_guard", "phantom_blade", "tesla_drone", "rocket_trooper", "cryo_titan", "plasma_reaper"],
    sourceModuleId: "ore_quarry",
    craftCredits: 900,
  },
  {
    id: "arctic_white",
    nameUk: "Броня Арктика",
    category: "armor",
    icon: "armor",
    slot: "chassis",
    compatibleUnits: ["shield_guard", "rail_sniper", "field_medic", "cryo_titan", "aegis_sentinel"],
    sourceModuleId: "ore_quarry",
    craftCredits: 950,
  },
  {
    id: "crimson_oni",
    nameUk: "Штурм-броня Кримсон",
    category: "armor",
    icon: "armor",
    slot: "chassis",
    compatibleUnits: ["rail_sniper", "phantom_blade", "rocket_trooper", "plasma_reaper"],
    sourceModuleId: "alloy_smelter",
    craftCredits: 1_100,
  },
  {
    id: "bio_drone",
    nameUk: "Біо-дрон підтримки",
    category: "shield",
    icon: "shield",
    slot: "offhand",
    compatibleUnits: ["field_medic"],
    sourceModuleId: "alloy_smelter",
    craftCredits: 1_250,
  },
  {
    id: "ammo_pack",
    nameUk: "Броне-ракети",
    category: "ammo",
    icon: "ammo",
    slot: "offhand",
    compatibleUnits: ["rocket_trooper"],
    sourceModuleId: "arsenal_workshop",
    craftCredits: 6_500,
  },
  {
    id: "salvo_pod",
    nameUk: "Залповий блок",
    category: "weapon",
    icon: "weapon",
    slot: "weapon",
    compatibleUnits: ["rocket_trooper"],
    sourceModuleId: "arsenal_workshop",
    craftCredits: 8_200,
  },
  {
    id: "overcharge_ring",
    nameUk: "Кільце котушок",
    category: "coils",
    icon: "coil",
    slot: "weapon",
    compatibleUnits: ["tesla_drone"],
    sourceModuleId: "silicon_mine",
    craftCredits: 45_000,
  },
  {
    id: "emp_spire",
    nameUk: "ЕМІ-шпиль",
    category: "coils",
    icon: "coil",
    slot: "weapon",
    compatibleUnits: ["tesla_drone"],
    sourceModuleId: "chip_lab",
    craftCredits: 85_000,
  },
  {
    id: "frost_buckler",
    nameUk: "Льодовий бар'єр",
    category: "shield",
    icon: "shield",
    slot: "offhand",
    compatibleUnits: ["cryo_titan"],
    sourceModuleId: "shield_foundry",
    craftCredits: 320_000,
  },
  {
    id: "reaper_halberd",
    nameUk: "Плазмо-алебарда",
    category: "weapon",
    icon: "weapon",
    slot: "weapon",
    compatibleUnits: ["plasma_reaper"],
    sourceModuleId: "drone_dock",
    craftCredits: 420_000,
  },
  {
    id: "aegis_ring",
    nameUk: "Орбітальні котушки",
    category: "coils",
    icon: "coil",
    slot: "weapon",
    compatibleUnits: ["aegis_sentinel"],
    sourceModuleId: "quantum_reactor",
    craftCredits: 2_500_000,
  },
  {
    id: "reactor_halo",
    nameUk: "Квантовий щит",
    category: "shield",
    icon: "shield",
    slot: "offhand",
    compatibleUnits: ["aegis_sentinel"],
    sourceModuleId: "quantum_reactor",
    craftCredits: 4_500_000,
  },
];

export function getInventoryItemDef(itemId: string): InventoryItemDef | undefined {
  return INVENTORY_ITEMS.find((i) => i.id === itemId);
}

export interface ModStatBonus {
  costCores: number;
  costCredits: number;
  hpBonusPct?: number;
  atkBonusPct?: number;
  incomeBonusPct?: number;
}

/** Server-authoritative cost & stat bonuses for unit 3D equipment modifications. */
export const UNIT_MOD_BONUSES: Record<string, ModStatBonus> = {
  // Tier 2 mods (3 cores)
  plasma_wall: { costCores: 3, costCredits: 0, hpBonusPct: 0.12 },
  plasma_lance: { costCores: 3, costCredits: 0, atkBonusPct: 0.1 },
  cryo_lance: { costCores: 3, costCredits: 0, atkBonusPct: 0.1 },
  target_drone: { costCores: 3, costCredits: 0, atkBonusPct: 0.08, hpBonusPct: 0.05 },
  mantis_blades: { costCores: 3, costCredits: 0, atkBonusPct: 0.12 },
  holo_wings: { costCores: 3, costCredits: 0, hpBonusPct: 0.1 },
  cryo_repair: { costCores: 3, costCredits: 0, atkBonusPct: 0.1 },
  bio_drone: { costCores: 3, costCredits: 0, hpBonusPct: 0.12 },
  overcharge_ring: { costCores: 3, costCredits: 0, atkBonusPct: 0.1 },
  quantum_orb: { costCores: 3, costCredits: 0, hpBonusPct: 0.1, atkBonusPct: 0.05 },
  salvo_pod: { costCores: 3, costCredits: 0, atkBonusPct: 0.12 },
  ammo_pack: { costCores: 3, costCredits: 0, hpBonusPct: 0.1 },
  cryo_hammer: { costCores: 3, costCredits: 0, atkBonusPct: 0.1 },
  frost_buckler: { costCores: 3, costCredits: 0, hpBonusPct: 0.14 },
  reaper_halberd: { costCores: 3, costCredits: 0, atkBonusPct: 0.12 },
  stealth_shroud: { costCores: 3, costCredits: 0, hpBonusPct: 0.12 },
  aegis_ring: { costCores: 3, costCredits: 0, atkBonusPct: 0.1, hpBonusPct: 0.05 },
  nanite_matrix: { costCores: 3, costCredits: 0, hpBonusPct: 0.14 },

  // Tier 3 elite mods (7 cores)
  titan_tower: { costCores: 7, costCredits: 0, hpBonusPct: 0.22 },
  kinetic_hammer: { costCores: 7, costCredits: 0, atkBonusPct: 0.2 },
  plasma_cannon: { costCores: 7, costCredits: 0, atkBonusPct: 0.2 },
  stealth_fin: { costCores: 7, costCredits: 0, hpBonusPct: 0.18 },
  void_daggers: { costCores: 7, costCredits: 0, atkBonusPct: 0.22 },
  blink_thrusters: { costCores: 7, costCredits: 0, hpBonusPct: 0.14, atkBonusPct: 0.08 },
  pulse_staff: { costCores: 7, costCredits: 0, atkBonusPct: 0.18, hpBonusPct: 0.06 },
  shield_gen: { costCores: 7, costCredits: 0, hpBonusPct: 0.22 },
  emp_spire: { costCores: 7, costCredits: 0, atkBonusPct: 0.2 },
  cryo_core: { costCores: 7, costCredits: 0, hpBonusPct: 0.18, atkBonusPct: 0.08 },
  nuke_launcher: { costCores: 7, costCredits: 0, atkBonusPct: 0.22 },
  radar_pod: { costCores: 7, costCredits: 0, hpBonusPct: 0.14, atkBonusPct: 0.1 },
  glacier_maul: { costCores: 7, costCredits: 0, atkBonusPct: 0.2 },
  ice_aegis: { costCores: 7, costCredits: 0, hpBonusPct: 0.24 },
  crimson_glaive: { costCores: 7, costCredits: 0, atkBonusPct: 0.23 },
  vortex_thrusters: { costCores: 7, costCredits: 0, hpBonusPct: 0.15, atkBonusPct: 0.09 },
  orbital_beacon: { costCores: 7, costCredits: 0, atkBonusPct: 0.19, hpBonusPct: 0.08 },
  reactor_halo: { costCores: 7, costCredits: 0, hpBonusPct: 0.24 },

  // Chassis finishes (4 cores)
  obsidian_gold: { costCores: 4, costCredits: 0, hpBonusPct: 0.07, atkBonusPct: 0.07 },
  arctic_white: { costCores: 4, costCredits: 0, hpBonusPct: 0.1 },
  crimson_oni: { costCores: 4, costCredits: 0, atkBonusPct: 0.11 },
};

/** Server-authoritative cost & income bonuses for base module 3D modifications. */
export const MODULE_MOD_BONUSES: Record<string, ModStatBonus> = {
  // Tier 2 module mods (+15% module income)
  fusion_torus: { costCores: 2, costCredits: 250, incomeBonusPct: 0.15 },
  relay_spire: { costCores: 2, costCredits: 250, incomeBonusPct: 0.15 },
  arc_furnace: { costCores: 2, costCredits: 800, incomeBonusPct: 0.15 },
  gantry_crane: { costCores: 2, costCredits: 800, incomeBonusPct: 0.15 },
  laser_welder: { costCores: 2, costCredits: 4_000, incomeBonusPct: 0.15 },
  holo_screen: { costCores: 2, costCredits: 4_000, incomeBonusPct: 0.15 },
  nano_litho: { costCores: 3, costCredits: 25_000, incomeBonusPct: 0.15 },
  server_racks: { costCores: 3, costCredits: 25_000, incomeBonusPct: 0.15 },
  cargo_drone: { costCores: 3, costCredits: 200_000, incomeBonusPct: 0.15 },
  hangar_arch: { costCores: 3, costCredits: 200_000, incomeBonusPct: 0.15 },
  hyper_torus: { costCores: 4, costCredits: 2_000_000, incomeBonusPct: 0.15 },
  beam_spire: { costCores: 4, costCredits: 2_000_000, incomeBonusPct: 0.15 },

  // Tier 3 module mods (+30% module income)
  crystal_rod: { costCores: 5, costCredits: 1_200, incomeBonusPct: 0.3 },
  shield_dome: { costCores: 5, costCredits: 1_200, incomeBonusPct: 0.3 },
  plasma_hearth: { costCores: 5, costCredits: 3_500, incomeBonusPct: 0.3 },
  vent_dome: { costCores: 5, costCredits: 3_500, incomeBonusPct: 0.3 },
  mag_press: { costCores: 5, costCredits: 18_000, incomeBonusPct: 0.3 },
  cooling_fins: { costCores: 5, costCredits: 18_000, incomeBonusPct: 0.3 },
  quantum_matrix: { costCores: 6, costCredits: 90_000, incomeBonusPct: 0.3 },
  emp_dome: { costCores: 6, costCredits: 90_000, incomeBonusPct: 0.3 },
  combat_drone: { costCores: 6, costCredits: 800_000, incomeBonusPct: 0.3 },
  charge_pylons: { costCores: 6, costCredits: 800_000, incomeBonusPct: 0.3 },
  dark_crystal: { costCores: 8, costCredits: 8_000_000, incomeBonusPct: 0.3 },
  containment_dome: { costCores: 8, costCredits: 8_000_000, incomeBonusPct: 0.3 },

  // Hull finishes (+10% module income)
  industrial_amber: { costCores: 2, costCredits: 500, incomeBonusPct: 0.1 },
  emerald_tech: { costCores: 2, costCredits: 500, incomeBonusPct: 0.1 },
  quantum_violet: { costCores: 3, costCredits: 1_500, incomeBonusPct: 0.12 },
  titanium_white: { costCores: 3, costCredits: 1_500, incomeBonusPct: 0.12 },
};

export function getUnitModBonus(itemId: string): ModStatBonus {
  return UNIT_MOD_BONUSES[itemId] ?? { costCores: 0, costCredits: 0 };
}

export function getModuleModBonus(itemId: string): ModStatBonus {
  return MODULE_MOD_BONUSES[itemId] ?? { costCores: 0, costCredits: 0 };
}

export function getUnitEquipMultipliers(equipped?: Record<string, string>): {
  hpMult: number;
  atkMult: number;
} {
  if (!equipped) return { hpMult: 1, atkMult: 1 };
  let hpBonus = 0;
  let atkBonus = 0;
  for (const itemId of Object.values(equipped)) {
    const b = UNIT_MOD_BONUSES[itemId];
    if (!b) continue;
    hpBonus += b.hpBonusPct ?? 0;
    atkBonus += b.atkBonusPct ?? 0;
  }
  return { hpMult: 1 + hpBonus, atkMult: 1 + atkBonus };
}

export function getModuleEquipMultiplier(equipped?: Record<string, string>): number {
  if (!equipped) return 1;
  let bonus = 0;
  for (const itemId of Object.values(equipped)) {
    const b = MODULE_MOD_BONUSES[itemId];
    if (b?.incomeBonusPct) bonus += b.incomeBonusPct;
  }
  return 1 + bonus;
}

export function getModuleRatePerSec(mod: ModuleState): BigNum {
  if (!mod.unlocked || mod.level <= 0) return bn(0);
  const cfg = getModuleConfig(mod.id);
  const levelScale = mul(powFactor(1.06, mod.level - 1), mod.level);
  const starMult = 2 ** Math.max(0, mod.stars - 1);
  const equipMult = getModuleEquipMultiplier(mod.equipped);
  return mul(mul(mul(bn(cfg.baseRate), levelScale), starMult), equipMult);
}

export function getTotalRatePerSec(modules: readonly ModuleState[]): BigNum {
  let total = bn(0);
  for (const mod of modules) {
    total = add(total, getModuleRatePerSec(mod));
  }
  return total;
}

export function getModuleLevelUpgradeCost(mod: ModuleState): BigNum {
  const cfg = getModuleConfig(mod.id);
  if (!mod.unlocked) return bn(cfg.unlockCost);
  return floorWhole(mul(bn(cfg.baseCost), powFactor(cfg.growth, mod.level - 1)));
}

/** Computes total cost for upgrading a module by `count` levels (1..50). */
export function getModuleMultiUpgradeCost(mod: ModuleState, count: number): BigNum {
  const safeCount = Math.max(1, Math.min(50, Math.floor(count)));
  if (!mod.unlocked) return getModuleLevelUpgradeCost(mod);
  let total = bn(0);
  for (let i = 0; i < safeCount; i++) {
    total = add(total, getModuleLevelUpgradeCost({ ...mod, level: mod.level + i }));
  }
  return total;
}

/** Star breakthrough is allowed every 25 levels and costs Cores + Credits. */
export function getModuleStarBreakthroughCost(mod: ModuleState): {
  requiredLevel: number;
  cores: number;
  credits: BigNum;
} {
  const requiredLevel = mod.stars * 25;
  const cores = 5 * mod.stars;
  const credits = floorWhole(
    mul(getModuleLevelUpgradeCost({ ...mod, level: requiredLevel }), 3)
  );
  return { requiredLevel, cores, credits };
}

export function getStorageHours(storageLevel: number, isVip: boolean): number {
  const baseHours = 4 + Math.max(0, storageLevel - 1) * 2;
  return isVip ? Math.max(12, baseHours) : Math.min(12, baseHours);
}

export function getStorageUpgradeCost(currentLevel: number): BigNum {
  return floorWhole(mul(bn(500), powFactor(8, currentLevel - 1)));
}

export function getUnitLevelUpgradeCost(unitId: UnitId, level: number, unlocked: boolean): BigNum {
  const cfg = UNIT_CONFIGS[unitId];
  if (!unlocked) return bn(cfg.unlockCost);
  return floorWhole(mul(bn(cfg.baseUpgradeCost), powFactor(cfg.growth, level - 1)));
}

export function getUnitStarUpgradeCores(stars: number): number {
  return 4 * stars;
}

/** Computes normalized PvP stats with a soft progression cap to preserve tactical fairness. */
export function getNormalizedPvpUnitStats(
  unitId: UnitId,
  level: number,
  stars: number,
  equipped?: Record<string, string>
): {
  maxHp: number;
  atk: number;
  range: number;
  attackCooldownMs: number;
  maxMana: number;
} {
  const cfg = UNIT_CONFIGS[unitId];
  const effectiveLevel = Math.min(level, 30);
  const effectiveStars = Math.min(stars, 5);
  const mult = 1 + (effectiveLevel - 1) * 0.04 + (effectiveStars - 1) * 0.12;
  const equip = getUnitEquipMultipliers(equipped);
  return {
    maxHp: Math.round(cfg.baseHp * mult * equip.hpMult),
    atk: Math.round(cfg.baseAtk * mult * equip.atkMult),
    range: cfg.range,
    attackCooldownMs: cfg.attackCooldownMs,
    maxMana: cfg.maxMana,
  };
}

export interface SquadPowerUnitInput {
  unitId: UnitId;
  level: number;
  stars: number;
  equipped?: Record<string, string>;
}

/**
 * Computes effective PvP squad power from the top 4 units in a player's roster,
 * accounting for normalized level, stars, and equipped gear.
 */
export function computeSquadPower(roster: readonly SquadPowerUnitInput[]): number {
  if (roster.length === 0) return 0;
  const scores = roster.map((u) => {
    const s = getNormalizedPvpUnitStats(u.unitId, u.level, u.stars, u.equipped);
    const dps = (s.atk * 1000) / Math.max(200, s.attackCooldownMs);
    return Math.round(s.maxHp * 0.45 + dps * 7.5);
  });
  scores.sort((a, b) => b - a);
  return scores.slice(0, 4).reduce((sum, v) => sum + v, 0);
}

export interface ShopProduct {
  id: string;
  titleUk: string;
  titleEn: string;
  starsAmount: number;
  descriptionUk: string;
  descriptionEn: string;
}

export const STAR_SHOP_PRODUCTS: readonly ShopProduct[] = [
  {
    id: "vip_7d",
    titleUk: "VIP Перепустка (7 днів)",
    titleEn: "VIP Pass (7 days)",
    starsAmount: 75,
    descriptionUk: "Склад 12 год, +2 макс. енергії, +25% до доходу",
    descriptionEn: "12h storage cap, +2 max energy, +25% base income",
  },
  {
    id: "time_warp_4h",
    titleUk: "Стрибок часу (4 год)",
    titleEn: "Time Warp (4h)",
    starsAmount: 25,
    descriptionUk: "Миттєво видає 4 години пасивного доходу бази",
    descriptionEn: "Instantly grants 4 hours of passive base income",
  },
  {
    id: "energy_refill",
    titleUk: "Повний заряд енергії",
    titleEn: "Full Energy Refill",
    starsAmount: 15,
    descriptionUk: "Миттєво відновлює всю шкалу енергії для PvP",
    descriptionEn: "Instantly refills full PvP energy bar",
  },
  {
    id: "cores_pack_s",
    titleUk: "Скриня Ядер (20 шт.)",
    titleEn: "Core Chest (20x)",
    starsAmount: 50,
    descriptionUk: "20 Ядер для прориву зірковості модулів та юнітів",
    descriptionEn: "20 Cores for module and unit star breakthroughs",
  },
];

export type TacticalChipId = "orbital_shield" | "overclock_surge" | "emp_strike";

export interface TacticalChipConfig {
  id: TacticalChipId;
  nameUk: string;
  descUk: string;
}

export const TACTICAL_CHIPS: readonly TacticalChipConfig[] = [
  {
    id: "orbital_shield",
    nameUk: "Орбітальний щит",
    descUk: "+20% MaxHP щита всім союзникам на старті раунду",
  },
  {
    id: "overclock_surge",
    nameUk: "Розгін систем",
    descUk: "+20% швидкості атаки для всього загону",
  },
  {
    id: "emp_strike",
    nameUk: "ЕМІ-удар",
    descUk: "45 урону та 0.8с оглушення ворогам на старті",
  },
];

export const TACTICAL_CHIP_IDS = TACTICAL_CHIPS.map((c) => c.id) as [
  TacticalChipId,
  ...TacticalChipId[],
];

export interface SynergyBonus {
  id:
    | "bastion_line"
    | "high_voltage"
    | "nanite_link"
    | "heavy_firepower"
    | "frost_wall"
    | "reaper_protocol"
    | "orbital_matrix";
  nameUk: string;
  descUk: string;
}

export function computeSquadSynergies(unitIds: readonly UnitId[]): SynergyBonus[] {
  const set = new Set(unitIds);
  const active: SynergyBonus[] = [];
  if (set.has("shield_guard") && set.has("rail_sniper")) {
    active.push({
      id: "bastion_line",
      nameUk: "Лінія Бастіону",
      descUk: "+15% ATK загону",
    });
  }
  if (set.has("phantom_blade") && set.has("tesla_drone")) {
    active.push({
      id: "high_voltage",
      nameUk: "Висока напруга",
      descUk: "+25 стартової мани",
    });
  }
  if (set.has("field_medic") && set.size >= 3) {
    active.push({
      id: "nanite_link",
      nameUk: "Нанітний зв'язок",
      descUk: "+15% MaxHP загону",
    });
  }
  if (set.has("rocket_trooper") && set.has("rail_sniper")) {
    active.push({
      id: "heavy_firepower",
      nameUk: "Вогнева міць",
      descUk: "+18% ATK та +12% шанс криту",
    });
  }
  if (set.has("cryo_titan") && set.has("shield_guard")) {
    active.push({
      id: "frost_wall",
      nameUk: "Крижаний бастіон",
      descUk: "+25% стартового щита загону",
    });
  }
  if (set.has("plasma_reaper") && set.has("phantom_blade")) {
    active.push({
      id: "reaper_protocol",
      nameUk: "Протокол Жнеця",
      descUk: "+15% ATK та +15% шанс криту",
    });
  }
  if (set.has("aegis_sentinel") && (set.has("shield_guard") || set.has("cryo_titan"))) {
    active.push({
      id: "orbital_matrix",
      nameUk: "Орбітальна матриця",
      descUk: "+18% MaxHP та +15% щита загону",
    });
  }
  return active;
}

export type QuestId = "collect_3" | "upgrade_3" | "play_pvp_2" | "watch_ads_3";

export interface DailyQuestConfig {
  id: QuestId;
  titleUk: string;
  target: number;
  rewardCredits: number;
  rewardMinutes: number;
  rewardCores: number;
  rewardGems: number;
  rewardEnergy: number;
}

export const DAILY_QUESTS: readonly DailyQuestConfig[] = [
  {
    id: "collect_3",
    titleUk: "Зібрати ресурси з бази 3 рази",
    target: 3,
    rewardCredits: 1_500,
    rewardMinutes: 15,
    rewardCores: 2,
    rewardGems: 5,
    rewardEnergy: 0,
  },
  {
    id: "upgrade_3",
    titleUk: "Виконати 3 апгрейди модулів чи юнітів",
    target: 3,
    rewardCredits: 2_000,
    rewardMinutes: 20,
    rewardCores: 2,
    rewardGems: 8,
    rewardEnergy: 2,
  },
  {
    id: "play_pvp_2",
    titleUk: "Зіграти 2 бої на арені 4×4",
    target: 2,
    rewardCredits: 3_500,
    rewardMinutes: 30,
    rewardCores: 5,
    rewardGems: 12,
    rewardEnergy: 1,
  },
  {
    id: "watch_ads_3",
    titleUk: "Переглянути 3 рекламні ролики",
    target: 3,
    rewardCredits: 2_500,
    rewardMinutes: 25,
    rewardCores: 3,
    rewardGems: 10,
    rewardEnergy: 1,
  },
];

/**
 * AdsGram (https://partner.adsgram.ai) — platform "Cyber Bastion" (PlatformID 59223).
 * Both blocks are Reward-type with a server-to-server Reward URL pointing at
 * /api/adsgram/reward, so rewards are granted only after AdsGram confirms the view.
 */
export const ADSGRAM_BLOCK_ENERGY = "62982";
export const ADSGRAM_BLOCK_QUEST = "62983";
export type AdRewardKind = "energy" | "quest";
/** Max rewarded views per user per UTC day, per placement. */
export const AD_DAILY_LIMITS: Record<AdRewardKind, number> = {
  energy: 5,
  quest: 3,
};
/** Energy granted per rewarded view in the "energy" placement. */
export const AD_ENERGY_REWARD = 1;

export function computeQuestRewardCredits(ratePerSec: BigNum, quest: DailyQuestConfig): BigNum {
  const scaled = floorWhole(mul(ratePerSec, quest.rewardMinutes * 60));
  const floorBn = bn(quest.rewardCredits);
  return gte(scaled, floorBn) ? scaled : floorBn;
}

export const CLAN_QUEST_IDS = ["clan_collect_10", "clan_upgrades_10", "clan_pvp_6"] as const;
export type ClanQuestId = (typeof CLAN_QUEST_IDS)[number];

export interface ClanQuestConfig {
  id: ClanQuestId;
  target: number;
  rewardCredits: number;
  rewardMinutes: number;
  rewardCores: number;
  rewardGems: number;
  rewardEnergy: number;
}

export const CLAN_QUESTS: readonly ClanQuestConfig[] = [
  {
    id: "clan_collect_10",
    target: 10,
    rewardCredits: 4_000,
    rewardMinutes: 35,
    rewardCores: 3,
    rewardGems: 10,
    rewardEnergy: 0,
  },
  {
    id: "clan_upgrades_10",
    target: 10,
    rewardCredits: 4_500,
    rewardMinutes: 40,
    rewardCores: 4,
    rewardGems: 12,
    rewardEnergy: 1,
  },
  {
    id: "clan_pvp_6",
    target: 6,
    rewardCredits: 6_000,
    rewardMinutes: 50,
    rewardCores: 5,
    rewardGems: 15,
    rewardEnergy: 2,
  },
];

export function computeClanQuestRewardCredits(ratePerSec: BigNum, quest: ClanQuestConfig): BigNum {
  const scaled = floorWhole(mul(ratePerSec, quest.rewardMinutes * 60));
  const floorBn = bn(quest.rewardCredits);
  return gte(scaled, floorBn) ? scaled : floorBn;
}

export interface DailyCheckinReward {
  day: number;
  creditsFloor: number;
  creditsMinutes: number;
  cores: number;
  gems: number;
  energy: number;
}

export const DAILY_CHECKIN_REWARDS: readonly DailyCheckinReward[] = [
  { day: 1, creditsFloor: 500, creditsMinutes: 15, cores: 0, gems: 0, energy: 1 },
  { day: 2, creditsFloor: 1000, creditsMinutes: 20, cores: 0, gems: 5, energy: 0 },
  { day: 3, creditsFloor: 0, creditsMinutes: 0, cores: 2, gems: 0, energy: 0 },
  { day: 4, creditsFloor: 1500, creditsMinutes: 30, cores: 0, gems: 0, energy: 2 },
  { day: 5, creditsFloor: 0, creditsMinutes: 0, cores: 1, gems: 10, energy: 0 },
  { day: 6, creditsFloor: 3000, creditsMinutes: 45, cores: 3, gems: 0, energy: 0 },
  { day: 7, creditsFloor: 0, creditsMinutes: 0, cores: 5, gems: 20, energy: 2 },
];

export function computeDailyCheckinCredits(ratePerSec: BigNum, reward: DailyCheckinReward): BigNum {
  if (reward.creditsFloor <= 0 && reward.creditsMinutes <= 0) return bn(0);
  const scaled = reward.creditsMinutes > 0 ? floorWhole(mul(ratePerSec, reward.creditsMinutes * 60)) : bn(0);
  const floorBn = bn(reward.creditsFloor);
  return gte(scaled, floorBn) ? scaled : floorBn;
}

export const OVERDRIVE_GEM_COST = 5;
export const OVERDRIVE_DURATION_SEC = 30 * 60;
export const CLAN_INCOME_BONUS = 1.1; // +10% passive income while in a clan
export const NPC_BOT_COUNT = 50;
export const BOT_DISABLE_REAL_USER_THRESHOLD = 1000;
export const REFERRAL_INVITER_CORES = 3;
export const REFERRAL_INVITER_GEMS = 15;
export const REFERRAL_INVITEE_CORES = 2;
export const REFERRAL_INVITEE_GEMS = 10;
export const SALVAGE_ITEM_CORES = 1;
export const TIME_WARP_DURATION_SEC = 4 * 3600;


