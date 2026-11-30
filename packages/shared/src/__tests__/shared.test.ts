import { describe, expect, it } from "vitest";
import {
  DAILY_QUESTS,
  INVENTORY_ITEMS,
  UNIT_IDS,
  add,
  bn,
  calculateSeasonConversion,
  canUnlockModule,
  cmp,
  computeQuestRewardCredits,
  computeSquadPower,
  computeSquadSynergies,
  containsForbiddenPromo,
  deriveInitialNickname,
  formatBigNum,
  fromString,
  getActiveSeasonInfo,
  getCbbIncomeMultiplier,
  getCompetitionEndsAtSec,
  getDailyPeriodKey,
  getModuleLevelUpgradeCost,
  getPreviousDailyPeriodKey,
  getPreviousWeeklyPeriodKey,
  getRewardForRank,
  getTotalRatePerSec,
  getWeeklyPeriodKey,
  isUnitBuildingBuilt,
  mul,
  simulateCombatRound,
  subClamped,
  toString,
  validateClanName,
  validateNickname,
} from "../index.js";

describe("BigNum idle scale", () => {
  it("formats K, M, B, T and Qa cleanly", () => {
    expect(formatBigNum(bn(950))).toBe("950");
    expect(formatBigNum(bn(1_500))).toBe("1.5K");
    expect(formatBigNum(bn(2_340_000))).toBe("2.34M");
    expect(formatBigNum(bn(7_800_000_000))).toBe("7.8B");
    expect(formatBigNum(fromString("4.2e12"))).toBe("4.2T");
    expect(formatBigNum(fromString("9.1e15"))).toBe("9.1Qa");
  });

  it("adds, subtracts, and multiplies across exponents", () => {
    const a = fromString("1.5e12");
    const b = fromString("5e11");
    expect(toString(add(a, b))).toBe("2e12");
    expect(toString(subClamped(a, b))).toBe("1e12");
    expect(cmp(mul(b, 3), a)).toBe(0);
  });

  it("computes high-level module cost without Number overflow", () => {
    const cost = getModuleLevelUpgradeCost({
      id: "quantum_reactor",
      level: 300,
      stars: 4,
      unlocked: true,
    });
    expect(cost.e).toBeGreaterThan(25);
    const rate = getTotalRatePerSec([
      { id: "energy_core", level: 10, stars: 1, unlocked: true },
    ]);
    expect(cmp(rate, bn(0))).toBe(1);
  });
});

describe("Deterministic 4x4 Auto-Battler simulation", () => {
  it("produces identical event logs for the same seed", () => {
    const p1 = [
      { unitId: "shield_guard" as const, x: 1, y: 2, level: 3, stars: 1 },
      { unitId: "rail_sniper" as const, x: 0, y: 3, level: 3, stars: 1 },
      { unitId: "phantom_blade" as const, x: 3, y: 3, level: 2, stars: 1 },
    ];
    const p2 = [
      { unitId: "shield_guard" as const, x: 1, y: 1, level: 2, stars: 1 },
      { unitId: "tesla_drone" as const, x: 2, y: 0, level: 2, stars: 1 },
    ];

    const runA = simulateCombatRound(424242, p1, p2, "orbital_shield", "emp_strike");
    const runB = simulateCombatRound(424242, p1, p2, "orbital_shield", "emp_strike");
    expect(runA).toEqual(runB);
    expect(runA.events.some((e) => e.t === 0 && e.type === "shield")).toBe(true);
    expect(runA.events.some((e) => e.t === 0 && e.type === "stun")).toBe(true);
    expect(runA.events.some((e) => e.t === 0 && e.type === "move")).toBe(true);
    expect(["p1", "p2", "draw"]).toContain(runA.winnerSide);
  });

  it("computes active squad synergies", () => {
    const syn = computeSquadSynergies(["shield_guard", "rail_sniper", "field_medic"]);
    expect(syn.map((s) => s.id)).toEqual(["bastion_line", "nanite_link"]);

    const newSyn = computeSquadSynergies([
      "shield_guard",
      "phantom_blade",
      "plasma_reaper",
      "aegis_sentinel",
    ]);
    expect(newSyn.map((s) => s.id)).toEqual(["reaper_protocol", "orbital_matrix"]);
  });

  it("includes 9 units for 3x3 roster and simulates new units", () => {
    expect(UNIT_IDS).toHaveLength(9);
    const p1 = [
      { unitId: "aegis_sentinel" as const, x: 1, y: 2, level: 2, stars: 1 },
      { unitId: "plasma_reaper" as const, x: 2, y: 3, level: 2, stars: 1 },
    ];
    const p2 = [{ unitId: "shield_guard" as const, x: 1, y: 1, level: 2, stars: 1 }];
    const sim = simulateCombatRound(777, p1, p2);
    expect(["p1", "p2", "draw"]).toContain(sim.winnerSide);
    expect(sim.events.length).toBeGreaterThan(0);
  });

  it("enforces energy core gating, auxiliary prerequisites, building-unit links, and warehouse items", () => {
    const baseMods = [
      { id: "energy_core" as const, level: 2, stars: 1, unlocked: true },
      { id: "ore_quarry" as const, level: 0, stars: 1, unlocked: false },
      { id: "alloy_smelter" as const, level: 0, stars: 1, unlocked: false },
    ];
    expect(canUnlockModule(baseMods, "ore_quarry").ok).toBe(true);
    expect(canUnlockModule(baseMods, "alloy_smelter").ok).toBe(false);
    expect(
      canUnlockModule(
        [
          { id: "energy_core" as const, level: 3, stars: 1, unlocked: true },
          { id: "ore_quarry" as const, level: 0, stars: 1, unlocked: false },
        ],
        "alloy_smelter"
      ).requiredModuleBuilt
    ).toBe(false);
    expect(
      canUnlockModule(
        [
          { id: "energy_core" as const, level: 3, stars: 1, unlocked: true },
          { id: "ore_quarry" as const, level: 1, stars: 1, unlocked: true },
        ],
        "alloy_smelter"
      ).ok
    ).toBe(true);
    expect(isUnitBuildingBuilt(baseMods, "shield_guard")).toBe(true);
    expect(isUnitBuildingBuilt(baseMods, "field_medic")).toBe(false);
    expect(INVENTORY_ITEMS.length).toBeGreaterThanOrEqual(12);
  });

  it("scales daily quest credit rewards dynamically with base income", () => {
    const q = DAILY_QUESTS[0]; // 15 min, min 1500
    expect(cmp(computeQuestRewardCredits(bn(1), q), bn(1_500))).toBe(0);
    // At 400/s, 15 min = 360,000 credits
    expect(formatBigNum(computeQuestRewardCredits(bn(400), q))).toBe("360K");
  });

  it("blocks bot links, mentions, domains, and homoglyphs in nicknames and clan names", () => {
    expect(containsForbiddenPromo("Alex @FreeTon_bot")).toBe(true);
    expect(containsForbiddenPromo("t.me/scam_bot")).toBe(true);
    expect(containsForbiddenPromo("t . m е / scam")).toBe(true);
    expect(containsForbiddenPromo("https://casino.win")).toBe(true);
    expect(containsForbiddenPromo("free_ton_bot")).toBe(true);

    expect(deriveInitialNickname("Alex @other_bot", 12345)).toMatch(/^Commander-\d{4}$/);
    expect(deriveInitialNickname("🔥 Олександр", 12345)).toBe("Олександр");

    expect(validateNickname("Кібер_Вовк")).toEqual({ ok: true, value: "Кібер_Вовк" });
    expect(validateNickname("Neo-42")).toEqual({ ok: true, value: "Neo-42" });
    expect(validateNickname("@my_bot")).toEqual({ ok: false, error: "FORBIDDEN_LINK" });
    expect(validateNickname("t.me/airdrop")).toEqual({ ok: false, error: "FORBIDDEN_LINK" });
    expect(validateClanName("Join t.me/bot")).toEqual({ ok: false, error: "FORBIDDEN_LINK" });
    expect(validateClanName("Cyber Bastion")).toEqual({ ok: true, value: "Cyber Bastion" });
  });

  it("computes daily/weekly UTC competition keys, deadlines, and reward tiers", () => {
    const sun = new Date("2026-11-29T18:30:00Z"); // Sunday of ISO week 48
    expect(getDailyPeriodKey(sun)).toBe("2026-11-29");
    expect(getPreviousDailyPeriodKey(sun)).toBe("2026-11-28");
    expect(getWeeklyPeriodKey(sun)).toBe("2026-W48");
    expect(getPreviousWeeklyPeriodKey(sun)).toBe("2026-W47");

    // Daily ends at 2026-11-30T00:00:00Z; Weekly also ends at Monday 2026-11-30T00:00:00Z
    const expectedMidnight = Math.floor(Date.UTC(2026, 10, 30, 0, 0, 0) / 1000);
    expect(getCompetitionEndsAtSec("daily", sun)).toBe(expectedMidnight);
    expect(getCompetitionEndsAtSec("weekly", sun)).toBe(expectedMidnight);

    expect(getRewardForRank("daily", 1)).toMatchObject({ cores: 15, gems: 35, energy: 2 });
    expect(getRewardForRank("weekly", 1)).toMatchObject({ cores: 60, gems: 150, energy: 5 });
    expect(getRewardForRank("daily", 51)).toBeNull();
  });

  it("calculates 5-week seasons and converts 50% of seasonal value into CBB (50% burn)", () => {
    const s1Start = Math.floor(Date.UTC(2026, 10, 23, 0, 0, 0) / 1000);
    expect(getActiveSeasonInfo(s1Start).seasonNumber).toBe(1);
    expect(getActiveSeasonInfo(s1Start + 35 * 86_400).seasonNumber).toBe(2);
    expect(getActiveSeasonInfo(s1Start + 105 * 86_400).seasonNumber).toBe(4);

    const conv = calculateSeasonConversion({
      credits: fromString("1e6"), // log10 = 6 -> 90
      modules: [{ id: "energy_core", level: 25, stars: 2, unlocked: true }], // 100 + 35 = 135
      storageLevel: 3, // +40
      units: [{ unlocked: true, level: 10, stars: 2 }], // 50 + 40 = 90
      cores: 50, // 300
      hardGems: 100, // 300
      mmr: 1400, // 200
      inventoryTotalQty: 5, // 60
    });
    expect(conv.rawValue).toBe(1215);
    expect(conv.convertedCbb).toBe(Math.floor(1215 * 0.5));
    expect(conv.burnedValue).toBe(1215 - conv.convertedCbb);
    expect(getCbbIncomeMultiplier({ cbb_income_boost: 2 })).toBeCloseTo(1.3, 5);
  });

  it("computes PvP squad power scaling with levels, stars, and equipment", () => {
    const rookie = computeSquadPower([
      { unitId: "shield_guard", level: 1, stars: 1 },
      { unitId: "rail_sniper", level: 1, stars: 1 },
      { unitId: "phantom_blade", level: 1, stars: 1 },
    ]);
    const veteran = computeSquadPower([
      { unitId: "shield_guard", level: 20, stars: 4, equipped: { weapon: "plasma_lance" } },
      { unitId: "rail_sniper", level: 20, stars: 4 },
      { unitId: "phantom_blade", level: 20, stars: 4 },
    ]);
    expect(rookie).toBeGreaterThan(0);
    expect(veteran).toBeGreaterThan(rookie * 1.8);
  });
});
