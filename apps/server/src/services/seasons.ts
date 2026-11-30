import {
  CBB_SHOP_MIN_COMPLETED_SEASONS,
  CbbUpgradeId,
  CbbUpgradesMap,
  ENERGY_MAX,
  ENERGY_MAX_VIP,
  MIN_TON_WITHDRAW_CBB,
  ModuleState,
  OVERDRIVE_DURATION_SEC,
  SEASON_CONVERSION_RATIO,
  SEASON_DURATION_WEEKS,
  SeasonConversionBreakdown,
  TON_WITHDRAW_MIN_COMPLETED_SEASONS,
  TYCOON_MODULES,
  UNIT_CONFIGS,
  UNIT_IDS,
  calculateSeasonConversion,
  fromString,
  getActiveSeasonInfo,
  getCbbBonusMaxEnergy,
  getCbbItemCost,
  getCbbSeasonStartBonus,
  getCbbShopItemConfig,
} from "@cyber-bastion/shared";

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

function defaultSeasonalModules(): ModuleState[] {
  return TYCOON_MODULES.map((m) => ({
    id: m.id,
    level: m.id === "energy_core" ? 1 : 0,
    stars: 1,
    unlocked: m.id === "energy_core",
    equipped: {},
    ownedMods: [],
  }));
}

export function parseCbbUpgrades(raw: string | null | undefined): CbbUpgradesMap {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return {};
    const out: CbbUpgradesMap = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "number" && Number.isFinite(v) && v > 0) {
        out[k as CbbUpgradeId] = Math.floor(v);
      }
    }
    return out;
  } catch {
    return {};
  }
}

async function safeAddColumn(db: D1Database, sql: string): Promise<void> {
  try {
    await db.prepare(sql).run();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!/duplicate column/i.test(msg)) {
      throw err;
    }
  }
}

export async function ensureSeasonSchema(db: D1Database): Promise<void> {
  await Promise.all([
    safeAddColumn(db, "ALTER TABLE users ADD COLUMN current_season INTEGER NOT NULL DEFAULT 1"),
    safeAddColumn(db, "ALTER TABLE users ADD COLUMN completed_seasons INTEGER NOT NULL DEFAULT 0"),
    safeAddColumn(db, "ALTER TABLE users ADD COLUMN cbb_balance INTEGER NOT NULL DEFAULT 0"),
    safeAddColumn(db, "ALTER TABLE users ADD COLUMN cbb_upgrades_json TEXT NOT NULL DEFAULT '{}'"),
  ]);
  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS season_history (
        season_number INTEGER NOT NULL,
        user_id TEXT NOT NULL,
        raw_value INTEGER NOT NULL,
        converted_cbb INTEGER NOT NULL,
        final_mmr INTEGER NOT NULL,
        settled_at INTEGER NOT NULL,
        PRIMARY KEY (season_number, user_id)
      )`
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS ton_withdrawals (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        ton_address TEXT NOT NULL,
        cbb_amount INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at INTEGER NOT NULL
      )`
    ),
  ]);
}

async function computeCurrentConversion(
  db: D1Database,
  userId: string
): Promise<{
  conversion: SeasonConversionBreakdown;
  user: {
    id: string;
    current_season: number;
    completed_seasons: number;
    cbb_balance: number;
    cbb_upgrades_json: string;
    mmr: number;
    cores: number;
    hard_gems: number;
    vip_until: number;
  };
}> {
  const [user, tycoon, unitsRes, invRow] = await Promise.all([
    db
      .prepare(
        `SELECT id, current_season, completed_seasons, cbb_balance, cbb_upgrades_json, mmr, cores, hard_gems, vip_until
         FROM users WHERE id = ?`
      )
      .bind(userId)
      .first<{
        id: string;
        current_season: number;
        completed_seasons: number;
        cbb_balance: number;
        cbb_upgrades_json: string;
        mmr: number;
        cores: number;
        hard_gems: number;
        vip_until: number;
      }>(),
    db
      .prepare("SELECT credits_str, storage_level, modules_json FROM tycoon_state WHERE user_id = ?")
      .bind(userId)
      .first<{ credits_str: string; storage_level: number; modules_json: string }>(),
    db
      .prepare("SELECT level, stars, unlocked FROM user_units WHERE user_id = ?")
      .bind(userId)
      .all<{ level: number; stars: number; unlocked: number }>(),
    db
      .prepare("SELECT COALESCE(SUM(quantity), 0) AS qty FROM user_inventory WHERE user_id = ?")
      .bind(userId)
      .first<{ qty: number }>()
      .catch(() => ({ qty: 0 })),
  ]);

  if (!user || !tycoon) throw new Error("USER_NOT_FOUND");
  const modules = JSON.parse(tycoon.modules_json) as ModuleState[];
  const conversion = calculateSeasonConversion({
    credits: fromString(tycoon.credits_str),
    modules,
    storageLevel: tycoon.storage_level,
    units: unitsRes.results.map((u) => ({
      unlocked: u.unlocked === 1,
      level: u.level,
      stars: u.stars,
    })),
    cores: user.cores,
    hardGems: user.hard_gems,
    mmr: user.mmr,
    inventoryTotalQty: Number(invRow?.qty ?? 0),
  });

  return { conversion, user };
}

/**
 * Settles a finished season for a player: converts 50% of accumulated value into CBB (50% burn),
 * increments completed_seasons, records season_history, and resets seasonal progress.
 */
export async function settlePlayerSeason(
  db: D1Database,
  userId: string,
  targetSeasonNumber: number,
  nowSec: number = Math.floor(Date.now() / 1000)
): Promise<{ settledSeason: number; convertedCbb: number; rawValue: number } | null> {
  await ensureSeasonSchema(db);
  const { conversion, user } = await computeCurrentConversion(db, userId);
  if (user.current_season >= targetSeasonNumber) return null;

  const finishedSeason = user.current_season;
  const upgrades = parseCbbUpgrades(user.cbb_upgrades_json);
  const startBonus = getCbbSeasonStartBonus(upgrades);
  const isVip = user.vip_until > nowSec;
  const maxEnergy = (isVip ? ENERGY_MAX_VIP : ENERGY_MAX) + getCbbBonusMaxEnergy(upgrades);
  const freshModulesJson = JSON.stringify(defaultSeasonalModules());

  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT OR IGNORE INTO season_history (season_number, user_id, raw_value, converted_cbb, final_mmr, settled_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .bind(finishedSeason, userId, conversion.rawValue, conversion.convertedCbb, user.mmr, nowSec),
    db
      .prepare(
        `UPDATE users
         SET current_season = ?,
             completed_seasons = completed_seasons + 1,
             cbb_balance = cbb_balance + ?,
             mmr = 1000,
             cores = ?,
             hard_gems = 25,
             energy = ?,
             energy_updated_at = ?,
             version = version + 1
         WHERE id = ? AND current_season = ?`
      )
      .bind(
        targetSeasonNumber,
        conversion.convertedCbb,
        startBonus.cores,
        maxEnergy,
        nowSec,
        userId,
        finishedSeason
      ),
    db
      .prepare(
        `UPDATE tycoon_state
         SET credits_str = ?,
             last_collected_at = ?,
             storage_level = 1,
             boost_mult = 1.0,
             boost_until = 0,
             modules_json = ?,
             version = version + 1
         WHERE user_id = ?`
      )
      .bind(String(startBonus.credits), nowSec, freshModulesJson, userId),
  ];

  for (const unitId of UNIT_IDS) {
    const cfg = UNIT_CONFIGS[unitId];
    stmts.push(
      db
        .prepare(
          `UPDATE user_units SET level = 1, stars = 1, unlocked = ? WHERE user_id = ? AND unit_id = ?`
        )
        .bind(cfg.defaultUnlocked ? 1 : 0, userId, unitId)
    );
  }

  await db.batch(stmts);

  // Clear seasonal unit mods & inventory if those tables exist
  await Promise.all([
    db.prepare("DELETE FROM user_unit_mods WHERE user_id = ?").bind(userId).run().catch(() => {}),
    db.prepare("DELETE FROM user_inventory WHERE user_id = ?").bind(userId).run().catch(() => {}),
    db.prepare("DELETE FROM user_inventory_meta WHERE user_id = ?").bind(userId).run().catch(() => {}),
  ]);

  return {
    settledSeason: finishedSeason,
    convertedCbb: conversion.convertedCbb,
    rawValue: conversion.rawValue,
  };
}

export async function checkAndSettleSeasonIfNeeded(
  db: D1Database,
  userId: string,
  nowSec: number = Math.floor(Date.now() / 1000)
): Promise<void> {
  await ensureSeasonSchema(db);
  const info = getActiveSeasonInfo(nowSec);
  const row = await db
    .prepare("SELECT current_season FROM users WHERE id = ?")
    .bind(userId)
    .first<{ current_season: number }>();
  if (row && row.current_season < info.seasonNumber) {
    await settlePlayerSeason(db, userId, info.seasonNumber, nowSec);
  }
}

export async function getSeasonOverview(
  db: D1Database,
  userId: string,
  nowSec: number = Math.floor(Date.now() / 1000)
): Promise<SeasonOverview> {
  await checkAndSettleSeasonIfNeeded(db, userId, nowSec);
  const info = getActiveSeasonInfo(nowSec);
  const [{ conversion, user }, histRes, wdRes] = await Promise.all([
    computeCurrentConversion(db, userId),
    db
      .prepare(
        `SELECT season_number, raw_value, converted_cbb, final_mmr, settled_at
         FROM season_history
         WHERE user_id = ?
         ORDER BY season_number DESC
         LIMIT 5`
      )
      .bind(userId)
      .all<{
        season_number: number;
        raw_value: number;
        converted_cbb: number;
        final_mmr: number;
        settled_at: number;
      }>(),
    db
      .prepare(
        `SELECT id, ton_address, cbb_amount, status, created_at
         FROM ton_withdrawals
         WHERE user_id = ?
         ORDER BY created_at DESC
         LIMIT 10`
      )
      .bind(userId)
      .all<{
        id: string;
        ton_address: string;
        cbb_amount: number;
        status: string;
        created_at: number;
      }>(),
  ]);

  const completedSeasons = user.completed_seasons;

  return {
    seasonNumber: info.seasonNumber,
    durationWeeks: SEASON_DURATION_WEEKS,
    startsAtSec: info.startsAtSec,
    endsAtSec: info.endsAtSec,
    serverNowSec: nowSec,
    completedSeasons,
    cbbBalance: user.cbb_balance,
    cbbShopUnlocked: completedSeasons >= CBB_SHOP_MIN_COMPLETED_SEASONS,
    cbbShopRequiredSeasons: CBB_SHOP_MIN_COMPLETED_SEASONS,
    tonWithdrawUnlocked: completedSeasons >= TON_WITHDRAW_MIN_COMPLETED_SEASONS,
    tonWithdrawRequiredSeasons: TON_WITHDRAW_MIN_COMPLETED_SEASONS,
    minTonWithdrawCbb: MIN_TON_WITHDRAW_CBB,
    conversionRatio: SEASON_CONVERSION_RATIO,
    cbbUpgrades: parseCbbUpgrades(user.cbb_upgrades_json),
    estimatedConversion: conversion,
    history: histRes.results.map((h) => ({
      seasonNumber: h.season_number,
      rawValue: h.raw_value,
      convertedCbb: h.converted_cbb,
      finalMmr: h.final_mmr,
      settledAt: h.settled_at,
    })),
    withdrawals: wdRes.results.map((w) => ({
      id: w.id,
      tonAddress: w.ton_address,
      cbbAmount: w.cbb_amount,
      status: w.status,
      createdAt: w.created_at,
    })),
  };
}

export async function buyCbbShopItem(
  db: D1Database,
  userId: string,
  itemId: CbbUpgradeId,
  nowSec: number = Math.floor(Date.now() / 1000)
): Promise<SeasonOverview> {
  await checkAndSettleSeasonIfNeeded(db, userId, nowSec);
  const cfg = getCbbShopItemConfig(itemId);
  const user = await db
    .prepare("SELECT completed_seasons, cbb_balance, cbb_upgrades_json FROM users WHERE id = ?")
    .bind(userId)
    .first<{ completed_seasons: number; cbb_balance: number; cbb_upgrades_json: string }>();

  if (!user) throw new Error("USER_NOT_FOUND");
  if (user.completed_seasons < CBB_SHOP_MIN_COMPLETED_SEASONS) {
    throw new Error("CBB_SHOP_LOCKED");
  }

  const upgrades = parseCbbUpgrades(user.cbb_upgrades_json);
  const curLvl = upgrades[itemId] ?? 0;
  if (cfg.permanent && curLvl >= cfg.maxLevel) {
    throw new Error("MAX_LEVEL_REACHED");
  }

  const cost = getCbbItemCost(itemId, curLvl);
  if (user.cbb_balance < cost) {
    throw new Error("NOT_ENOUGH_CBB");
  }

  if (cfg.permanent) {
    const nextUpgrades: CbbUpgradesMap = { ...upgrades, [itemId]: curLvl + 1 };
    const res = await db
      .prepare(
        `UPDATE users
         SET cbb_balance = cbb_balance - ?,
             cbb_upgrades_json = ?,
             version = version + 1
         WHERE id = ? AND cbb_balance >= ?`
      )
      .bind(cost, JSON.stringify(nextUpgrades), userId, cost)
      .run();
    if ((res.meta.changes ?? 0) === 0) throw new Error("NOT_ENOUGH_CBB");
  } else if (itemId === "cbb_overdrive_pack") {
    const tycoon = await db
      .prepare("SELECT boost_until FROM tycoon_state WHERE user_id = ?")
      .bind(userId)
      .first<{ boost_until: number }>();
    const nextBoostUntil = Math.max(nowSec, tycoon?.boost_until ?? 0) + OVERDRIVE_DURATION_SEC;

    const batchRes = await db.batch([
      db
        .prepare(
          `UPDATE users SET cbb_balance = cbb_balance - ?, version = version + 1
           WHERE id = ? AND cbb_balance >= ?`
        )
        .bind(cost, userId, cost),
      db
        .prepare(
          `UPDATE tycoon_state SET boost_mult = 2.0, boost_until = ?, version = version + 1
           WHERE user_id = ?`
        )
        .bind(nextBoostUntil, userId),
    ]);
    if ((batchRes[0].meta.changes ?? 0) === 0) throw new Error("NOT_ENOUGH_CBB");
  }

  return getSeasonOverview(db, userId, nowSec);
}

const TON_ADDR_RE = /^(UQ|EQ|kQ|0Q)[A-Za-z0-9_-]{20,64}$/;

export async function requestTonWithdrawal(
  db: D1Database,
  userId: string,
  tonAddress: string,
  amount: number,
  nowSec: number = Math.floor(Date.now() / 1000)
): Promise<SeasonOverview> {
  await checkAndSettleSeasonIfNeeded(db, userId, nowSec);
  const cleanAddr = tonAddress.trim();
  const safeAmount = Math.floor(amount);

  if (!TON_ADDR_RE.test(cleanAddr)) {
    throw new Error("INVALID_TON_ADDRESS");
  }
  if (!Number.isFinite(safeAmount) || safeAmount < MIN_TON_WITHDRAW_CBB) {
    throw new Error("MIN_WITHDRAW_NOT_MET");
  }

  const user = await db
    .prepare("SELECT completed_seasons, cbb_balance FROM users WHERE id = ?")
    .bind(userId)
    .first<{ completed_seasons: number; cbb_balance: number }>();

  if (!user) throw new Error("USER_NOT_FOUND");
  if (user.completed_seasons < TON_WITHDRAW_MIN_COMPLETED_SEASONS) {
    throw new Error("TON_WITHDRAW_LOCKED");
  }
  if (user.cbb_balance < safeAmount) {
    throw new Error("NOT_ENOUGH_CBB");
  }

  const withdrawalId = crypto.randomUUID();
  const deductRes = await db
    .prepare(
      `UPDATE users SET cbb_balance = cbb_balance - ?, version = version + 1
       WHERE id = ? AND cbb_balance >= ?`
    )
    .bind(safeAmount, userId, safeAmount)
    .run();

  if ((deductRes.meta.changes ?? 0) === 0) {
    throw new Error("NOT_ENOUGH_CBB");
  }

  await db
    .prepare(
      `INSERT INTO ton_withdrawals (id, user_id, ton_address, cbb_amount, status, created_at)
       VALUES (?, ?, ?, ?, 'pending', ?)`
    )
    .bind(withdrawalId, userId, cleanAddr, safeAmount, nowSec)
    .run();

  return getSeasonOverview(db, userId, nowSec);
}
