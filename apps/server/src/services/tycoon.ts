import {
  BigNum,
  CLAN_INCOME_BONUS,
  COMPETITION_POINTS,
  ENERGY_MAX,
  ENERGY_MAX_VIP,
  ENERGY_REGEN_SECONDS,
  INVENTORY_ITEMS,
  MAX_STORAGE_LEVEL,
  ModuleId,
  ModuleState,
  OVERDRIVE_DURATION_SEC,
  OVERDRIVE_GEM_COST,
  REFERRAL_INVITEE_CORES,
  REFERRAL_INVITEE_GEMS,
  REFERRAL_INVITER_CORES,
  REFERRAL_INVITER_GEMS,
  SALVAGE_ITEM_CORES,
  TIME_WARP_DURATION_SEC,
  TYCOON_MODULES,
  TutorialState,
  UNIT_CONFIGS,
  UNIT_IDS,
  UnitId,
  add,
  bn,
  canUnlockModule,
  deriveInitialNickname,
  floorWhole,
  fromString,
  getActiveSeasonInfo,
  getCbbBonusMaxEnergy,
  getCbbBonusPvpWinCores,
  getCbbIncomeMultiplier,
  getInventoryItemDef,
  getModuleLevelUpgradeCost,
  getModuleModBonus,
  getModuleMultiUpgradeCost,
  getModuleStarBreakthroughCost,
  getSafeDisplayName,
  getStorageHours,
  getStorageUpgradeCost,
  getTotalRatePerSec,
  getUnitLevelUpgradeCost,
  getUnitModBonus,
  getUnitStarUpgradeCores,
  gte,
  isUnitBuildingBuilt,
  minBn,
  mul,
  subClamped,
  toString,
  validateNickname,
} from "@cyber-bastion/shared";
import { incrementQuestProgress } from "./quests.js";
import { recordCompetitionPoints } from "./competitions.js";
import { checkAndSettleSeasonIfNeeded, ensureSeasonSchema, parseCbbUpgrades } from "./seasons.js";
import { buildTutorialState, loadTutorialMeta } from "./tutorial.js";
import { ensureBotSchema } from "./bots.js";
import { getNotifyOfflinePreference } from "./retention.js";

export interface UserRow {
  id: string;
  telegram_id: number;
  username: string | null;
  first_name: string;
  nickname: string | null;
  mmr: number;
  cores: number;
  hard_gems: number;
  energy: number;
  energy_updated_at: number;
  clan_id: string | null;
  vip_until: number;
  referred_by: string | null;
  current_season?: number;
  completed_seasons?: number;
  cbb_balance?: number;
  cbb_upgrades_json?: string;
  version: number;
  created_at: number;
  last_seen_at: number;
}

export interface TycoonRow {
  user_id: string;
  credits_str: string;
  last_collected_at: number;
  storage_level: number;
  boost_mult: number;
  boost_until: number;
  modules_json: string;
  version: number;
}

export interface UserUnitRow {
  user_id: string;
  unit_id: UnitId;
  level: number;
  stars: number;
  unlocked: number;
}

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
    referralCount: number;
    notifyOffline: boolean;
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
  tutorial: TutorialState;
}

interface UserUnitModRow {
  user_id: string;
  unit_id: UnitId;
  equipped_json: string;
  owned_json: string;
}

interface UserInventoryRow {
  user_id: string;
  item_id: string;
  quantity: number;
}

export async function ensureNicknameColumn(db: D1Database): Promise<void> {
  try {
    await db.prepare("ALTER TABLE users ADD COLUMN nickname TEXT").run();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!/duplicate column/i.test(msg)) {
      throw err;
    }
  }
}

async function ensureUnitModsTable(db: D1Database): Promise<void> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS user_unit_mods (
        user_id TEXT NOT NULL,
        unit_id TEXT NOT NULL,
        equipped_json TEXT NOT NULL DEFAULT '{}',
        owned_json TEXT NOT NULL DEFAULT '[]',
        PRIMARY KEY (user_id, unit_id)
      )`
    )
    .run();
}

async function ensureInventoryTables(db: D1Database): Promise<void> {
  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS user_inventory (
        user_id TEXT NOT NULL,
        item_id TEXT NOT NULL,
        quantity INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, item_id)
      )`
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS user_inventory_meta (
        user_id TEXT PRIMARY KEY,
        seeded_at INTEGER NOT NULL
      )`
    ),
  ]);
}

export function defaultModules(): ModuleState[] {
  return TYCOON_MODULES.map((m, idx) => ({
    id: m.id,
    level: idx === 0 ? 1 : 0,
    stars: 1,
    unlocked: idx === 0,
  }));
}

export function normalizeModulesList(raw: ModuleState[]): { modules: ModuleState[]; changed: boolean } {
  const byId = new Map(raw.map((m) => [m.id, m]));
  let changed = false;
  const normalized = TYCOON_MODULES.map((cfg, idx) => {
    const existing = byId.get(cfg.id);
    if (existing) return existing;
    changed = true;
    return {
      id: cfg.id,
      level: idx === 0 ? 1 : 0,
      stars: 1,
      unlocked: idx === 0,
    };
  });
  return { modules: normalized, changed };
}

export function computeEnergySnapshot(
  user: Pick<UserRow, "energy" | "energy_updated_at" | "vip_until" | "cbb_upgrades_json">,
  nowSec: number
): { energy: number; maxEnergy: number; energyUpdatedAt: number; nextEnergyInSec: number } {
  const isVip = user.vip_until > nowSec;
  const bonusCap = getCbbBonusMaxEnergy(parseCbbUpgrades(user.cbb_upgrades_json));
  const maxEnergy = (isVip ? ENERGY_MAX_VIP : ENERGY_MAX) + bonusCap;
  if (user.energy >= maxEnergy) {
    return {
      energy: user.energy,
      maxEnergy,
      energyUpdatedAt: nowSec,
      nextEnergyInSec: 0,
    };
  }
  const elapsed = Math.max(0, nowSec - user.energy_updated_at);
  const gained = Math.floor(elapsed / ENERGY_REGEN_SECONDS);
  const energy = Math.min(maxEnergy, user.energy + gained);
  const energyUpdatedAt =
    energy >= maxEnergy ? nowSec : user.energy_updated_at + gained * ENERGY_REGEN_SECONDS;
  const nextEnergyInSec =
    energy >= maxEnergy ? 0 : Math.max(1, ENERGY_REGEN_SECONDS - (nowSec - energyUpdatedAt));
  return { energy, maxEnergy, energyUpdatedAt, nextEnergyInSec };
}

export function computePendingIdle(
  tycoon: TycoonRow,
  modules: ModuleState[],
  isVip: boolean,
  inClan: boolean,
  nowSec: number,
  cbbIncomeMult = 1
): { pending: BigNum; ratePerSec: BigNum; storageCap: BigNum; storageHours: number; effectiveBoost: number } {
  const baseRate = getTotalRatePerSec(modules);
  const activeBoost = tycoon.boost_until > nowSec ? tycoon.boost_mult : 1;
  const vipMult = isVip ? 1.25 : 1;
  const clanMult = inClan ? CLAN_INCOME_BONUS : 1;
  const effectiveBoost = activeBoost * vipMult * clanMult * cbbIncomeMult;
  const ratePerSec = mul(baseRate, effectiveBoost);
  const storageHours = getStorageHours(tycoon.storage_level, isVip);
  const storageCap = floorWhole(mul(ratePerSec, storageHours * 3600));
  const elapsed = Math.max(0, nowSec - tycoon.last_collected_at);
  const rawEarned = floorWhole(mul(ratePerSec, elapsed));
  const pending = minBn(rawEarned, storageCap);
  return { pending, ratePerSec, storageCap, storageHours, effectiveBoost };
}

export async function ensureUserAndState(
  db: D1Database,
  tgUser: { id: number; first_name: string; username?: string },
  referredBy?: string
): Promise<UserRow> {
  await Promise.all([ensureNicknameColumn(db), ensureSeasonSchema(db), ensureBotSchema(db)]);
  const nowSec = Math.floor(Date.now() / 1000);
  const activeSeason = getActiveSeasonInfo(nowSec).seasonNumber;
  const existing = await db
    .prepare("SELECT * FROM users WHERE telegram_id = ?")
    .bind(tgUser.id)
    .first<UserRow>();

  if (existing) {
    const nickname = existing.nickname
      ? getSafeDisplayName(existing.nickname, tgUser.first_name, tgUser.id)
      : deriveInitialNickname(tgUser.first_name, tgUser.id);
    await db
      .prepare("UPDATE users SET first_name = ?, username = ?, nickname = ?, last_seen_at = ? WHERE id = ?")
      .bind(tgUser.first_name, tgUser.username ?? null, nickname, nowSec, existing.id)
      .run();
    return {
      ...existing,
      first_name: tgUser.first_name,
      username: tgUser.username ?? null,
      nickname,
      last_seen_at: nowSec,
    };
  }

  const id = crypto.randomUUID();
  const initialModules = JSON.stringify(defaultModules());
  let validRef: string | null = null;
  if (referredBy && referredBy !== id) {
    const inviterRow = await db
      .prepare("SELECT id FROM users WHERE id = ? AND COALESCE(is_bot, 0) = 0")
      .bind(referredBy)
      .first<{ id: string }>();
    if (inviterRow) {
      validRef = inviterRow.id;
    }
  }
  const initialNickname = deriveInitialNickname(tgUser.first_name, tgUser.id);
  const startCores = 5 + (validRef ? REFERRAL_INVITEE_CORES : 0);
  const startGems = 25 + (validRef ? REFERRAL_INVITEE_GEMS : 0);

  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO users (id, telegram_id, username, first_name, nickname, mmr, cores, hard_gems, energy, energy_updated_at, referred_by, current_season, created_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, 1000, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        tgUser.id,
        tgUser.username ?? null,
        tgUser.first_name,
        initialNickname,
        startCores,
        startGems,
        ENERGY_MAX,
        nowSec,
        validRef,
        activeSeason,
        nowSec,
        nowSec
      ),
    db
      .prepare(
        `INSERT INTO tycoon_state (user_id, credits_str, last_collected_at, storage_level, boost_mult, boost_until, modules_json, version)
         VALUES (?, '100', ?, 1, 1.0, 0, ?, 0)`
      )
      .bind(id, nowSec, initialModules),
  ];

  if (validRef) {
    stmts.push(
      db
        .prepare(
          "UPDATE users SET cores = cores + ?, hard_gems = hard_gems + ?, version = version + 1 WHERE id = ?"
        )
        .bind(REFERRAL_INVITER_CORES, REFERRAL_INVITER_GEMS, validRef)
    );
  }

  for (const unitId of UNIT_IDS) {
    const cfg = UNIT_CONFIGS[unitId];
    stmts.push(
      db
        .prepare(
          `INSERT INTO user_units (user_id, unit_id, level, stars, unlocked) VALUES (?, ?, 1, 1, ?)`
        )
        .bind(id, unitId, cfg.defaultUnlocked ? 1 : 0)
    );
  }

  await db.batch(stmts);
  const created = await db.prepare("SELECT * FROM users WHERE id = ?").bind(id).first<UserRow>();
  if (!created) throw new Error("Failed to create user");
  return created;
}

export async function updateUserNickname(
  db: D1Database,
  userId: string,
  rawNickname: string
): Promise<HydratedPlayerState> {
  await ensureNicknameColumn(db);
  const checked = validateNickname(rawNickname);
  if (!checked.ok) {
    throw new Error(`INVALID_NICKNAME_${checked.error}`);
  }
  await db
    .prepare("UPDATE users SET nickname = ?, version = version + 1 WHERE id = ?")
    .bind(checked.value, userId)
    .run();
  return loadHydratedState(db, userId);
}

export async function loadHydratedState(db: D1Database, userId: string): Promise<HydratedPlayerState> {
  const nowSec = Math.floor(Date.now() / 1000);
  await Promise.all([
    ensureNicknameColumn(db),
    ensureSeasonSchema(db),
    ensureUnitModsTable(db),
    ensureInventoryTables(db),
  ]);
  await checkAndSettleSeasonIfNeeded(db, userId, nowSec);
  const [user, tycoon, unitsRes, modsRes, invRes, invMeta, tutorialMeta, refCountRow, notifyOffline] = await Promise.all([
    db.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<UserRow>(),
    db.prepare("SELECT * FROM tycoon_state WHERE user_id = ?").bind(userId).first<TycoonRow>(),
    db.prepare("SELECT * FROM user_units WHERE user_id = ?").bind(userId).all<UserUnitRow>(),
    db.prepare("SELECT * FROM user_unit_mods WHERE user_id = ?").bind(userId).all<UserUnitModRow>(),
    db.prepare("SELECT * FROM user_inventory WHERE user_id = ? AND quantity > 0").bind(userId).all<UserInventoryRow>(),
    db.prepare("SELECT user_id FROM user_inventory_meta WHERE user_id = ?").bind(userId).first<{ user_id: string }>(),
    loadTutorialMeta(db, userId),
    db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE referred_by = ?").bind(userId).first<{ cnt: number }>(),
    getNotifyOfflinePreference(db, userId),
  ]);

  if (!user || !tycoon) throw new Error("Player state not found");
  let inventoryRows = invRes.results;
  if (!invMeta) {
    const starterItems = [
      { itemId: "plasma_wall", quantity: 1 },
      { itemId: "plasma_lance", quantity: 1 },
    ];
    await db.batch([
      db
        .prepare("INSERT OR IGNORE INTO user_inventory_meta (user_id, seeded_at) VALUES (?, ?)")
        .bind(userId, nowSec),
      ...starterItems.map((s) =>
        db
          .prepare(
            `INSERT INTO user_inventory (user_id, item_id, quantity)
             VALUES (?, ?, ?)
             ON CONFLICT(user_id, item_id) DO NOTHING`
          )
          .bind(userId, s.itemId, s.quantity)
      ),
    ]);
    const refreshed = await db
      .prepare("SELECT * FROM user_inventory WHERE user_id = ? AND quantity > 0")
      .bind(userId)
      .all<UserInventoryRow>();
    inventoryRows = refreshed.results;
  }
  const parsedModules = JSON.parse(tycoon.modules_json) as ModuleState[];
  const { modules, changed: modulesChanged } = normalizeModulesList(parsedModules);
  if (modulesChanged) {
    await db
      .prepare("UPDATE tycoon_state SET modules_json = ? WHERE user_id = ?")
      .bind(JSON.stringify(modules), userId)
      .run();
  }
  const isVip = user.vip_until > nowSec;
  const cbbUpgrades = parseCbbUpgrades(user.cbb_upgrades_json);
  const energySnap = computeEnergySnapshot(user, nowSec);
  const idle = computePendingIdle(
    tycoon,
    modules,
    isVip,
    Boolean(user.clan_id),
    nowSec,
    getCbbIncomeMultiplier(cbbUpgrades)
  );

  const unitMap = new Map(unitsRes.results.map((u) => [u.unit_id, u]));
  const modMap = new Map(modsRes.results.map((m) => [m.unit_id, m]));

  // Backfill any newly added units (e.g. rocket_trooper, cryo_titan) for existing accounts
  const missingUnits = UNIT_IDS.filter((uid) => !unitMap.has(uid));
  if (missingUnits.length > 0) {
    await db.batch(
      missingUnits.map((uid) =>
        db
          .prepare(
            `INSERT OR IGNORE INTO user_units (user_id, unit_id, level, stars, unlocked) VALUES (?, ?, 1, 1, ?)`
          )
          .bind(userId, uid, UNIT_CONFIGS[uid].defaultUnlocked ? 1 : 0)
      )
    );
    for (const uid of missingUnits) {
      unitMap.set(uid, {
        user_id: userId,
        unit_id: uid,
        level: 1,
        stars: 1,
        unlocked: UNIT_CONFIGS[uid].defaultUnlocked ? 1 : 0,
      });
    }
  }

  const hydratedUnits = UNIT_IDS.map((uid) => {
    const u = unitMap.get(uid)!;
    const m = modMap.get(uid);
    return {
      unitId: uid,
      level: u.level,
      stars: u.stars,
      unlocked: u.unlocked === 1,
      equipped: m ? (JSON.parse(m.equipped_json) as Record<string, string>) : {},
      ownedMods: m ? (JSON.parse(m.owned_json) as string[]) : [],
    };
  });

  return {
    user: {
      id: user.id,
      telegramId: user.telegram_id,
      username: user.username,
      firstName: user.first_name,
      nickname: getSafeDisplayName(user.nickname, user.first_name, user.telegram_id),
      mmr: user.mmr,
      cores: user.cores,
      hardGems: user.hard_gems,
      energy: energySnap.energy,
      maxEnergy: energySnap.maxEnergy,
      nextEnergyInSec: energySnap.nextEnergyInSec,
      clanId: user.clan_id,
      isVip,
      vipUntil: user.vip_until,
      currentSeason: user.current_season ?? getActiveSeasonInfo(nowSec).seasonNumber,
      completedSeasons: user.completed_seasons ?? 0,
      cbbBalance: user.cbb_balance ?? 0,
      referralCount: Number(refCountRow?.cnt ?? 0),
      notifyOffline,
    },
    tycoon: {
      creditsStr: tycoon.credits_str,
      pendingStr: toString(idle.pending),
      ratePerSecStr: toString(idle.ratePerSec),
      storageCapStr: toString(idle.storageCap),
      storageLevel: tycoon.storage_level,
      storageHours: idle.storageHours,
      boostMult: idle.effectiveBoost,
      boostUntil: tycoon.boost_until,
      lastCollectedAt: tycoon.last_collected_at,
      serverNowSec: nowSec,
      offlineElapsedSec: Math.max(0, nowSec - tycoon.last_collected_at),
      modules,
    },
    units: hydratedUnits,
    inventory: inventoryRows.map((row) => ({
      itemId: row.item_id,
      quantity: row.quantity,
    })),
    tutorial: buildTutorialState(modules, hydratedUnits, tutorialMeta.matchesCount, tutorialMeta.row),
  };
}

export async function collectIdleCredits(db: D1Database, userId: string): Promise<HydratedPlayerState> {
  const nowSec = Math.floor(Date.now() / 1000);
  const user = await db.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<UserRow>();
  const tycoon = await db.prepare("SELECT * FROM tycoon_state WHERE user_id = ?").bind(userId).first<TycoonRow>();
  if (!user || !tycoon) throw new Error("Player state not found");

  const parsedModules = JSON.parse(tycoon.modules_json) as ModuleState[];
  const { modules, changed: modulesChanged } = normalizeModulesList(parsedModules);
  if (modulesChanged) {
    await db
      .prepare("UPDATE tycoon_state SET modules_json = ? WHERE user_id = ?")
      .bind(JSON.stringify(modules), userId)
      .run();
  }
  const isVip = user.vip_until > nowSec;
  const cbbMult = getCbbIncomeMultiplier(parseCbbUpgrades(user.cbb_upgrades_json));
  const idle = computePendingIdle(tycoon, modules, isVip, Boolean(user.clan_id), nowSec, cbbMult);
  const newCredits = add(fromString(tycoon.credits_str), idle.pending);

  const res = await db
    .prepare(
      `UPDATE tycoon_state
       SET credits_str = ?, last_collected_at = ?, version = version + 1
       WHERE user_id = ? AND version = ?`
    )
    .bind(toString(newCredits), nowSec, userId, tycoon.version)
    .run();

  if ((res.meta.changes ?? 0) === 0) {
    throw new Error("CONCURRENT_MODIFICATION");
  }
  await Promise.all([
    incrementQuestProgress(db, userId, "collect_3", 1),
    recordCompetitionPoints(db, userId, COMPETITION_POINTS.collect),
  ]);
  return loadHydratedState(db, userId);
}

/**
 * Grants offline credits equivalent to `durationSec` of passive income (default 4h).
 * Retries briefly on version conflicts so Stars purchases always fulfill reliably.
 */
export async function applyTimeWarpCredits(
  db: D1Database,
  userId: string,
  durationSec = TIME_WARP_DURATION_SEC
): Promise<void> {
  const safeDuration = Math.max(60, Math.floor(durationSec));
  for (let attempt = 0; attempt < 3; attempt++) {
    const nowSec = Math.floor(Date.now() / 1000);
    const [user, tycoon] = await Promise.all([
      db.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<UserRow>(),
      db.prepare("SELECT * FROM tycoon_state WHERE user_id = ?").bind(userId).first<TycoonRow>(),
    ]);
    if (!user || !tycoon) throw new Error("Player state not found");

    const { modules } = normalizeModulesList(JSON.parse(tycoon.modules_json) as ModuleState[]);
    const isVip = user.vip_until > nowSec;
    const cbbMult = getCbbIncomeMultiplier(parseCbbUpgrades(user.cbb_upgrades_json));
    const idle = computePendingIdle(tycoon, modules, isVip, Boolean(user.clan_id), nowSec, cbbMult);
    const rawEarned = floorWhole(mul(idle.ratePerSec, safeDuration));
    const earned = gte(rawEarned, bn(500)) ? rawEarned : bn(500);
    const updatedCredits = add(fromString(tycoon.credits_str), earned);

    const res = await db
      .prepare("UPDATE tycoon_state SET credits_str = ?, version = version + 1 WHERE user_id = ? AND version = ?")
      .bind(toString(updatedCredits), userId, tycoon.version)
      .run();

    if ((res.meta.changes ?? 0) > 0) return;
  }
  throw new Error("CONCURRENT_MODIFICATION");
}

export async function upgradeTycoonModule(
  db: D1Database,
  userId: string,
  moduleId: ModuleId,
  action: "level" | "star",
  count = 1
): Promise<HydratedPlayerState> {
  const nowSec = Math.floor(Date.now() / 1000);
  const user = await db.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<UserRow>();
  const tycoon = await db.prepare("SELECT * FROM tycoon_state WHERE user_id = ?").bind(userId).first<TycoonRow>();
  if (!user || !tycoon) throw new Error("Player state not found");

  const { modules } = normalizeModulesList(JSON.parse(tycoon.modules_json) as ModuleState[]);
  const target = modules.find((m) => m.id === moduleId);
  if (!target) throw new Error("INVALID_MODULE");

  const isVip = user.vip_until > nowSec;
  const cbbMult = getCbbIncomeMultiplier(parseCbbUpgrades(user.cbb_upgrades_json));
  const idle = computePendingIdle(tycoon, modules, isVip, Boolean(user.clan_id), nowSec, cbbMult);
  let credits = add(fromString(tycoon.credits_str), idle.pending);
  let cores = user.cores;
  const safeCount = Math.max(1, Math.min(50, Math.floor(count)));
  let appliedUpgrades = 1;

  if (action === "level") {
    if (!target.unlocked) {
      const coreGate = canUnlockModule(modules, moduleId);
      if (coreGate.currentCoreLevel < coreGate.requiredCoreLevel) throw new Error("CORE_LEVEL_TOO_LOW");
      if (!coreGate.requiredModuleBuilt) throw new Error("REQUIRED_MODULE_NOT_BUILT");
      const cost = getModuleLevelUpgradeCost(target);
      if (!gte(credits, cost)) throw new Error("INSUFFICIENT_CREDITS");
      credits = subClamped(credits, cost);
      target.unlocked = true;
      target.level = 1;
    } else {
      const cost = getModuleMultiUpgradeCost(target, safeCount);
      if (!gte(credits, cost)) throw new Error("INSUFFICIENT_CREDITS");
      credits = subClamped(credits, cost);
      target.level += safeCount;
      appliedUpgrades = safeCount;
    }
  } else {
    if (!target.unlocked) throw new Error("MODULE_LOCKED");
    const req = getModuleStarBreakthroughCost(target);
    if (target.level < req.requiredLevel) throw new Error("LEVEL_TOO_LOW_FOR_STAR");
    if (cores < req.cores) throw new Error("INSUFFICIENT_CORES");
    if (!gte(credits, req.credits)) throw new Error("INSUFFICIENT_CREDITS");
    cores -= req.cores;
    credits = subClamped(credits, req.credits);
    target.stars += 1;
  }

  const batchRes = await db.batch([
    db
      .prepare(
        `UPDATE tycoon_state
         SET credits_str = ?, last_collected_at = ?, modules_json = ?, version = version + 1
         WHERE user_id = ? AND version = ?`
      )
      .bind(toString(credits), nowSec, JSON.stringify(modules), userId, tycoon.version),
    db
      .prepare(
        `UPDATE users SET cores = ?, version = version + 1 WHERE id = ? AND version = ?`
      )
      .bind(cores, userId, user.version),
  ]);

  if ((batchRes[0].meta.changes ?? 0) === 0 || (batchRes[1].meta.changes ?? 0) === 0) {
    throw new Error("CONCURRENT_MODIFICATION");
  }
  await Promise.all([
    incrementQuestProgress(db, userId, "upgrade_3", appliedUpgrades),
    recordCompetitionPoints(db, userId, COMPETITION_POINTS.upgrade * appliedUpgrades),
  ]);
  return loadHydratedState(db, userId);
}

export async function tapReactorBoost(
  db: D1Database,
  userId: string,
  taps: number
): Promise<{ state: HydratedPlayerState; earnedStr: string }> {
  const safeTaps = Math.max(1, Math.min(25, Math.floor(taps)));
  const nowSec = Math.floor(Date.now() / 1000);
  const [user, tycoon] = await Promise.all([
    db.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<UserRow>(),
    db.prepare("SELECT * FROM tycoon_state WHERE user_id = ?").bind(userId).first<TycoonRow>(),
  ]);
  if (!user || !tycoon) throw new Error("Player state not found");

  const modules = JSON.parse(tycoon.modules_json) as ModuleState[];
  const idle = computePendingIdle(tycoon, modules, user.vip_until > nowSec, Boolean(user.clan_id), nowSec);
  const perTap = gte(mul(idle.ratePerSec, 0.5), bn(5)) ? floorWhole(mul(idle.ratePerSec, 0.5)) : bn(5);
  const earned = floorWhole(mul(perTap, safeTaps));
  const updatedCredits = add(fromString(tycoon.credits_str), earned);

  const res = await db
    .prepare(
      `UPDATE tycoon_state SET credits_str = ?, version = version + 1 WHERE user_id = ? AND version = ?`
    )
    .bind(toString(updatedCredits), userId, tycoon.version)
    .run();

  if ((res.meta.changes ?? 0) === 0) throw new Error("CONCURRENT_MODIFICATION");
  return { state: await loadHydratedState(db, userId), earnedStr: toString(earned) };
}

export async function equipTycoonModuleMod(
  db: D1Database,
  userId: string,
  moduleId: ModuleId,
  slot: string,
  itemId: string
): Promise<HydratedPlayerState> {
  const nowSec = Math.floor(Date.now() / 1000);
  const [user, tycoon] = await Promise.all([
    db.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<UserRow>(),
    db.prepare("SELECT * FROM tycoon_state WHERE user_id = ?").bind(userId).first<TycoonRow>(),
  ]);
  if (!user || !tycoon) throw new Error("Player state not found");

  const modules = JSON.parse(tycoon.modules_json) as ModuleState[];
  const target = modules.find((m) => m.id === moduleId);
  if (!target) throw new Error("INVALID_MODULE");
  if (!target.unlocked) throw new Error("MODULE_LOCKED");

  const idle = computePendingIdle(tycoon, modules, user.vip_until > nowSec, Boolean(user.clan_id), nowSec);
  let credits = add(fromString(tycoon.credits_str), idle.pending);
  let cores = user.cores;

  const owned = new Set(target.ownedMods ?? []);
  const bonus = getModuleModBonus(itemId);
  const isFree = bonus.costCores === 0 && bonus.costCredits === 0;

  if (!isFree && !owned.has(itemId)) {
    if (cores < bonus.costCores) throw new Error("INSUFFICIENT_CORES");
    const creditCost = bn(bonus.costCredits);
    if (!gte(credits, creditCost)) throw new Error("INSUFFICIENT_CREDITS");
    cores -= bonus.costCores;
    credits = subClamped(credits, creditCost);
    owned.add(itemId);
  }

  target.ownedMods = Array.from(owned);
  target.equipped = { ...(target.equipped ?? {}), [slot]: itemId };

  const batchRes = await db.batch([
    db
      .prepare(
        `UPDATE tycoon_state
         SET credits_str = ?, last_collected_at = ?, modules_json = ?, version = version + 1
         WHERE user_id = ? AND version = ?`
      )
      .bind(toString(credits), nowSec, JSON.stringify(modules), userId, tycoon.version),
    db
      .prepare(`UPDATE users SET cores = ?, version = version + 1 WHERE id = ? AND version = ?`)
      .bind(cores, userId, user.version),
  ]);

  if ((batchRes[0].meta.changes ?? 0) === 0 || (batchRes[1].meta.changes ?? 0) === 0) {
    throw new Error("CONCURRENT_MODIFICATION");
  }
  return loadHydratedState(db, userId);
}

export async function equipUnitMod(
  db: D1Database,
  userId: string,
  unitId: UnitId,
  slot: string,
  itemId: string
): Promise<HydratedPlayerState> {
  await Promise.all([ensureUnitModsTable(db), ensureInventoryTables(db)]);
  const [user, unitRow, modRow, invRow] = await Promise.all([
    db.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<UserRow>(),
    db
      .prepare("SELECT * FROM user_units WHERE user_id = ? AND unit_id = ?")
      .bind(userId, unitId)
      .first<UserUnitRow>(),
    db
      .prepare("SELECT * FROM user_unit_mods WHERE user_id = ? AND unit_id = ?")
      .bind(userId, unitId)
      .first<UserUnitModRow>(),
    db
      .prepare("SELECT * FROM user_inventory WHERE user_id = ? AND item_id = ?")
      .bind(userId, itemId)
      .first<UserInventoryRow>(),
  ]);
  if (!user || !unitRow) throw new Error("Player or unit not found");
  if (unitRow.unlocked === 0) throw new Error("UNIT_LOCKED");

  const equipped = modRow ? (JSON.parse(modRow.equipped_json) as Record<string, string>) : {};
  const owned = new Set(modRow ? (JSON.parse(modRow.owned_json) as string[]) : []);
  const bonus = getUnitModBonus(itemId);
  let cores = user.cores;
  const invQty = invRow?.quantity ?? 0;
  let consumeFromInventory = false;

  if (bonus.costCores > 0 && !owned.has(itemId)) {
    if (invQty > 0) {
      consumeFromInventory = true;
      owned.add(itemId);
    } else {
      if (cores < bonus.costCores) throw new Error("INSUFFICIENT_CORES");
      cores -= bonus.costCores;
      owned.add(itemId);
    }
  }

  equipped[slot] = itemId;

  const stmts: D1PreparedStatement[] = [
    db
      .prepare(`UPDATE users SET cores = ?, version = version + 1 WHERE id = ? AND version = ?`)
      .bind(cores, userId, user.version),
    db
      .prepare(
        `INSERT INTO user_unit_mods (user_id, unit_id, equipped_json, owned_json)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id, unit_id) DO UPDATE SET equipped_json = excluded.equipped_json, owned_json = excluded.owned_json`
      )
      .bind(userId, unitId, JSON.stringify(equipped), JSON.stringify(Array.from(owned))),
  ];
  if (consumeFromInventory) {
    stmts.push(
      db
        .prepare("UPDATE user_inventory SET quantity = MAX(0, quantity - 1) WHERE user_id = ? AND item_id = ?")
        .bind(userId, itemId)
    );
  }

  const batchRes = await db.batch(stmts);
  if ((batchRes[0].meta.changes ?? 0) === 0) {
    throw new Error("CONCURRENT_MODIFICATION");
  }
  return loadHydratedState(db, userId);
}

export async function equipInventoryItem(
  db: D1Database,
  userId: string,
  itemId: string,
  unitId: UnitId
): Promise<HydratedPlayerState> {
  const def = getInventoryItemDef(itemId);
  if (!def) throw new Error("INVALID_ITEM");
  if (!def.compatibleUnits.includes(unitId)) throw new Error("INCOMPATIBLE_UNIT");

  await Promise.all([ensureUnitModsTable(db), ensureInventoryTables(db)]);
  const [unitRow, modRow, invRow] = await Promise.all([
    db
      .prepare("SELECT * FROM user_units WHERE user_id = ? AND unit_id = ?")
      .bind(userId, unitId)
      .first<UserUnitRow>(),
    db
      .prepare("SELECT * FROM user_unit_mods WHERE user_id = ? AND unit_id = ?")
      .bind(userId, unitId)
      .first<UserUnitModRow>(),
    db
      .prepare("SELECT * FROM user_inventory WHERE user_id = ? AND item_id = ?")
      .bind(userId, itemId)
      .first<UserInventoryRow>(),
  ]);

  if (!unitRow || unitRow.unlocked === 0) throw new Error("UNIT_LOCKED");
  if (!invRow || invRow.quantity < 1) throw new Error("ITEM_NOT_IN_INVENTORY");

  const equipped = modRow ? (JSON.parse(modRow.equipped_json) as Record<string, string>) : {};
  const owned = new Set(modRow ? (JSON.parse(modRow.owned_json) as string[]) : []);
  const previousItemId = equipped[def.slot];
  if (previousItemId === itemId) throw new Error("ALREADY_EQUIPPED");

  equipped[def.slot] = itemId;
  owned.add(itemId);

  const stmts: D1PreparedStatement[] = [
    db
      .prepare("UPDATE user_inventory SET quantity = quantity - 1 WHERE user_id = ? AND item_id = ? AND quantity > 0")
      .bind(userId, itemId),
    db
      .prepare(
        `INSERT INTO user_unit_mods (user_id, unit_id, equipped_json, owned_json)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id, unit_id) DO UPDATE SET equipped_json = excluded.equipped_json, owned_json = excluded.owned_json`
      )
      .bind(userId, unitId, JSON.stringify(equipped), JSON.stringify(Array.from(owned))),
  ];

  if (previousItemId && getInventoryItemDef(previousItemId)) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO user_inventory (user_id, item_id, quantity)
           VALUES (?, ?, 1)
           ON CONFLICT(user_id, item_id) DO UPDATE SET quantity = quantity + 1`
        )
        .bind(userId, previousItemId)
    );
  }

  const res = await db.batch(stmts);
  if ((res[0].meta.changes ?? 0) === 0) {
    throw new Error("CONCURRENT_MODIFICATION");
  }
  return loadHydratedState(db, userId);
}

/** Salvages one unequipped item from player Storage into Cores. */
export async function salvageInventoryItem(
  db: D1Database,
  userId: string,
  itemId: string
): Promise<HydratedPlayerState> {
  const def = getInventoryItemDef(itemId);
  if (!def) throw new Error("INVALID_ITEM");

  await ensureInventoryTables(db);
  const [user, invRow] = await Promise.all([
    db.prepare("SELECT id, cores, version FROM users WHERE id = ?").bind(userId).first<Pick<UserRow, "id" | "cores" | "version">>(),
    db.prepare("SELECT quantity FROM user_inventory WHERE user_id = ? AND item_id = ?").bind(userId, itemId).first<{ quantity: number }>(),
  ]);

  if (!user) throw new Error("Player state not found");
  if (!invRow || invRow.quantity < 1) throw new Error("ITEM_NOT_IN_INVENTORY");

  const res = await db.batch([
    db
      .prepare("UPDATE user_inventory SET quantity = quantity - 1 WHERE user_id = ? AND item_id = ? AND quantity > 0")
      .bind(userId, itemId),
    db
      .prepare("UPDATE users SET cores = cores + ?, version = version + 1 WHERE id = ? AND version = ?")
      .bind(SALVAGE_ITEM_CORES, userId, user.version),
  ]);

  if ((res[0].meta.changes ?? 0) === 0 || (res[1].meta.changes ?? 0) === 0) {
    throw new Error("CONCURRENT_MODIFICATION");
  }
  return loadHydratedState(db, userId);
}

export async function upgradeTycoonStorage(db: D1Database, userId: string): Promise<HydratedPlayerState> {
  const nowSec = Math.floor(Date.now() / 1000);
  const user = await db.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<UserRow>();
  const tycoon = await db.prepare("SELECT * FROM tycoon_state WHERE user_id = ?").bind(userId).first<TycoonRow>();
  if (!user || !tycoon) throw new Error("Player state not found");
  if (tycoon.storage_level >= MAX_STORAGE_LEVEL) throw new Error("MAX_STORAGE_REACHED");

  const modules = JSON.parse(tycoon.modules_json) as ModuleState[];
  const idle = computePendingIdle(tycoon, modules, user.vip_until > nowSec, Boolean(user.clan_id), nowSec);
  let credits = add(fromString(tycoon.credits_str), idle.pending);
  const cost = getStorageUpgradeCost(tycoon.storage_level);
  if (!gte(credits, cost)) throw new Error("INSUFFICIENT_CREDITS");
  credits = subClamped(credits, cost);

  const res = await db
    .prepare(
      `UPDATE tycoon_state
       SET credits_str = ?, last_collected_at = ?, storage_level = storage_level + 1, version = version + 1
       WHERE user_id = ? AND version = ?`
    )
    .bind(toString(credits), nowSec, userId, tycoon.version)
    .run();

  if ((res.meta.changes ?? 0) === 0) throw new Error("CONCURRENT_MODIFICATION");
  return loadHydratedState(db, userId);
}

export async function upgradeUnit(
  db: D1Database,
  userId: string,
  unitId: UnitId,
  action: "level" | "star"
): Promise<HydratedPlayerState> {
  const nowSec = Math.floor(Date.now() / 1000);
  const [user, tycoon, unitRow] = await Promise.all([
    db.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<UserRow>(),
    db.prepare("SELECT * FROM tycoon_state WHERE user_id = ?").bind(userId).first<TycoonRow>(),
    db
      .prepare("SELECT * FROM user_units WHERE user_id = ? AND unit_id = ?")
      .bind(userId, unitId)
      .first<UserUnitRow>(),
  ]);
  if (!user || !tycoon || !unitRow) throw new Error("Player or unit not found");

  const modules = JSON.parse(tycoon.modules_json) as ModuleState[];
  const idle = computePendingIdle(tycoon, modules, user.vip_until > nowSec, Boolean(user.clan_id), nowSec);
  let credits = add(fromString(tycoon.credits_str), idle.pending);
  let cores = user.cores;
  let newLevel = unitRow.level;
  let newStars = unitRow.stars;
  let newUnlocked = unitRow.unlocked;

  if (action === "level") {
    if (unitRow.unlocked === 0 && !isUnitBuildingBuilt(modules, unitId)) {
      throw new Error("REQUIRED_BUILDING_NOT_BUILT");
    }
    const cost = getUnitLevelUpgradeCost(unitId, unitRow.level, unitRow.unlocked === 1);
    if (!gte(credits, cost)) throw new Error("INSUFFICIENT_CREDITS");
    credits = subClamped(credits, cost);
    if (unitRow.unlocked === 0) {
      newUnlocked = 1;
      newLevel = 1;
    } else {
      newLevel += 1;
    }
  } else {
    if (unitRow.unlocked === 0) throw new Error("UNIT_LOCKED");
    if (unitRow.stars >= 5) throw new Error("MAX_STARS_REACHED");
    const coreCost = getUnitStarUpgradeCores(unitRow.stars);
    if (cores < coreCost) throw new Error("INSUFFICIENT_CORES");
    cores -= coreCost;
    newStars += 1;
  }

  const batchRes = await db.batch([
    db
      .prepare(
        `UPDATE tycoon_state SET credits_str = ?, last_collected_at = ?, version = version + 1 WHERE user_id = ? AND version = ?`
      )
      .bind(toString(credits), nowSec, userId, tycoon.version),
    db
      .prepare(`UPDATE users SET cores = ?, version = version + 1 WHERE id = ? AND version = ?`)
      .bind(cores, userId, user.version),
    db
      .prepare(`UPDATE user_units SET level = ?, stars = ?, unlocked = ? WHERE user_id = ? AND unit_id = ?`)
      .bind(newLevel, newStars, newUnlocked, userId, unitId),
  ]);

  if ((batchRes[0].meta.changes ?? 0) === 0 || (batchRes[1].meta.changes ?? 0) === 0) {
    throw new Error("CONCURRENT_MODIFICATION");
  }
  await Promise.all([
    incrementQuestProgress(db, userId, "upgrade_3", 1),
    recordCompetitionPoints(db, userId, COMPETITION_POINTS.upgrade),
  ]);
  return loadHydratedState(db, userId);
}

export async function activateOverdrive(db: D1Database, userId: string): Promise<HydratedPlayerState> {
  const nowSec = Math.floor(Date.now() / 1000);
  const [user, tycoon] = await Promise.all([
    db.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<UserRow>(),
    db.prepare("SELECT * FROM tycoon_state WHERE user_id = ?").bind(userId).first<TycoonRow>(),
  ]);
  if (!user || !tycoon) throw new Error("Player not found");
  if (user.hard_gems < OVERDRIVE_GEM_COST) throw new Error("INSUFFICIENT_GEMS");

  const baseUntil = Math.max(nowSec, tycoon.boost_until);
  const nextUntil = baseUntil + OVERDRIVE_DURATION_SEC;

  const res = await db.batch([
    db
      .prepare("UPDATE users SET hard_gems = hard_gems - ?, version = version + 1 WHERE id = ? AND version = ?")
      .bind(OVERDRIVE_GEM_COST, userId, user.version),
    db
      .prepare("UPDATE tycoon_state SET boost_mult = 2.0, boost_until = ?, version = version + 1 WHERE user_id = ? AND version = ?")
      .bind(nextUntil, userId, tycoon.version),
  ]);
  if ((res[0].meta.changes ?? 0) === 0 || (res[1].meta.changes ?? 0) === 0) {
    throw new Error("CONCURRENT_MODIFICATION");
  }
  return loadHydratedState(db, userId);
}

export async function consumeEnergyForMatch(db: D1Database, userId: string): Promise<boolean> {
  const nowSec = Math.floor(Date.now() / 1000);
  const user = await db.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<UserRow>();
  if (!user) return false;
  const snap = computeEnergySnapshot(user, nowSec);
  if (snap.energy < 1) return false;

  const newEnergy = snap.energy - 1;
  const updatedAt = snap.energy >= snap.maxEnergy ? nowSec : snap.energyUpdatedAt;

  const res = await db
    .prepare(
      `UPDATE users SET energy = ?, energy_updated_at = ?, version = version + 1 WHERE id = ? AND version = ?`
    )
    .bind(newEnergy, updatedAt, userId, user.version)
    .run();

  return (res.meta.changes ?? 0) > 0;
}

export async function applyMatchRewardToPlayer(
  db: D1Database,
  userId: string,
  mmrDelta: number,
  coresReward: number,
  grantIdleBoostMinutes: number,
  isVictory = false
): Promise<{ newMmr: number; idleBoostCreditsStr: string; droppedItemId: string | null }> {
  const nowSec = Math.floor(Date.now() / 1000);
  await ensureInventoryTables(db);
  const [user, tycoon] = await Promise.all([
    db.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<UserRow>(),
    db.prepare("SELECT * FROM tycoon_state WHERE user_id = ?").bind(userId).first<TycoonRow>(),
  ]);
  if (!user || !tycoon) throw new Error("Player not found");

  const parsedModules = JSON.parse(tycoon.modules_json) as ModuleState[];
  const { modules, changed: modulesChanged } = normalizeModulesList(parsedModules);
  if (modulesChanged) {
    await db
      .prepare("UPDATE tycoon_state SET modules_json = ? WHERE user_id = ?")
      .bind(JSON.stringify(modules), userId)
      .run();
  }
  const isVip = user.vip_until > nowSec;
  const cbbMult = getCbbIncomeMultiplier(parseCbbUpgrades(user.cbb_upgrades_json));
  const idle = computePendingIdle(tycoon, modules, isVip, Boolean(user.clan_id), nowSec, cbbMult);
  const boostCredits =
    grantIdleBoostMinutes > 0
      ? floorWhole(mul(idle.ratePerSec, grantIdleBoostMinutes * 60))
      : bn(0);
  const updatedCredits = add(fromString(tycoon.credits_str), boostCredits);
  const newMmr = Math.max(100, user.mmr + mmrDelta);

  let droppedItemId: string | null = null;
  if (isVictory && INVENTORY_ITEMS.length > 0) {
    const builtSet = new Set(modules.filter((m) => m.unlocked).map((m) => m.id));
    const builtPool = INVENTORY_ITEMS.filter((item) => builtSet.has(item.sourceModuleId));
    const pool = builtPool.length > 0 ? builtPool : INVENTORY_ITEMS;
    const rand = crypto.getRandomValues(new Uint32Array(1))[0];
    droppedItemId = pool[rand % pool.length].id;
  }

  const totalCoresReward =
    coresReward + (isVictory ? getCbbBonusPvpWinCores(parseCbbUpgrades(user.cbb_upgrades_json)) : 0);

  const stmts: D1PreparedStatement[] = [
    db
      .prepare(`UPDATE users SET mmr = ?, cores = cores + ?, version = version + 1 WHERE id = ?`)
      .bind(newMmr, totalCoresReward, userId),
    db
      .prepare(`UPDATE tycoon_state SET credits_str = ?, version = version + 1 WHERE user_id = ?`)
      .bind(toString(updatedCredits), userId),
  ];
  if (droppedItemId) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO user_inventory (user_id, item_id, quantity)
           VALUES (?, ?, 1)
           ON CONFLICT(user_id, item_id) DO UPDATE SET quantity = quantity + 1`
        )
        .bind(userId, droppedItemId)
    );
  }

  await db.batch(stmts);
  await Promise.all([
    incrementQuestProgress(db, userId, "play_pvp_2", 1),
    recordCompetitionPoints(
      db,
      userId,
      isVictory ? COMPETITION_POINTS.pvpWin : COMPETITION_POINTS.pvpMatch,
      isVictory ? 1 : 0
    ),
  ]);

  return { newMmr, idleBoostCreditsStr: toString(boostCredits), droppedItemId };
}
