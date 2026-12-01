import {
  ModuleState,
  TUTORIAL_STEPS,
  TUTORIAL_STEP_IDS,
  TutorialState,
  TutorialStepId,
  UNIT_CONFIGS,
  UnitId,
  add,
  bn,
  fromString,
  getTutorialStepDef,
  toString,
} from "@cyber-bastion/shared";

export interface UserTutorialRow {
  user_id: string;
  claimed_steps_json: string;
  dismissed: number;
  updated_at: number;
}

export interface TutorialUnitSnapshot {
  unitId: UnitId;
  level: number;
  stars: number;
  unlocked: boolean;
  equipped: Record<string, string>;
  ownedMods: string[];
}

export async function ensureTutorialTable(db: D1Database): Promise<void> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS user_tutorial (
        user_id TEXT PRIMARY KEY,
        claimed_steps_json TEXT NOT NULL DEFAULT '[]',
        dismissed INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL DEFAULT 0
      )`
    )
    .run();
}

export async function loadTutorialMeta(
  db: D1Database,
  userId: string
): Promise<{ row: UserTutorialRow | null; matchesCount: number }> {
  await ensureTutorialTable(db);
  const [row, matchRow] = await Promise.all([
    db
      .prepare("SELECT user_id, claimed_steps_json, dismissed, updated_at FROM user_tutorial WHERE user_id = ?")
      .bind(userId)
      .first<UserTutorialRow>(),
    db
      .prepare("SELECT COUNT(*) AS cnt FROM match_players WHERE user_id = ?")
      .bind(userId)
      .first<{ cnt: number }>(),
  ]);
  return {
    row: row ?? null,
    matchesCount: Number(matchRow?.cnt ?? 0),
  };
}

function parseClaimedSteps(raw?: string | null): TutorialStepId[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const allowed = new Set<string>(TUTORIAL_STEP_IDS);
    return parsed.filter((x): x is TutorialStepId => typeof x === "string" && allowed.has(x));
  } catch {
    return [];
  }
}

export function evaluateTutorialCompletion(
  modules: ModuleState[],
  units: TutorialUnitSnapshot[],
  matchesCount: number
): Record<TutorialStepId, boolean> {
  const core = modules.find((m) => m.id === "energy_core");
  const quarry = modules.find((m) => m.id === "ore_quarry");

  const hasEquippedItem = units.some(
    (u) => Object.keys(u.equipped).length > 0 || u.ownedMods.length > 0
  );
  const hasUpgradedUnit = units.some(
    (u) =>
      u.level >= 2 ||
      u.stars >= 2 ||
      (!UNIT_CONFIGS[u.unitId].defaultUnlocked && u.unlocked)
  );

  return {
    upgrade_core: Boolean(core && core.unlocked && core.level >= 2),
    unlock_quarry: Boolean(quarry && quarry.unlocked),
    equip_item: hasEquippedItem,
    upgrade_unit: hasUpgradedUnit,
    play_match: matchesCount >= 1,
  };
}

export function buildTutorialState(
  modules: ModuleState[],
  units: TutorialUnitSnapshot[],
  matchesCount: number,
  row: UserTutorialRow | null
): TutorialState {
  const completion = evaluateTutorialCompletion(modules, units, matchesCount);
  const claimedSet = new Set(parseClaimedSteps(row?.claimed_steps_json));

  const steps = TUTORIAL_STEPS.map((def) => ({
    id: def.id,
    completed: completion[def.id],
    claimed: claimedSet.has(def.id),
  }));

  const completedCount = steps.filter((s) => s.completed).length;
  const claimedCount = steps.filter((s) => s.claimed).length;
  const allClaimed = claimedCount >= TUTORIAL_STEPS.length;

  const readyToClaim = steps.find((s) => s.completed && !s.claimed);
  const nextPending = steps.find((s) => !s.claimed);
  const activeStepId = readyToClaim?.id ?? nextPending?.id ?? null;

  return {
    dismissed: (row?.dismissed ?? 0) === 1,
    completedCount,
    claimedCount,
    totalCount: TUTORIAL_STEPS.length,
    allClaimed,
    activeStepId,
    steps,
  };
}

export async function claimTutorialStepReward(
  db: D1Database,
  userId: string,
  stepId: TutorialStepId
): Promise<void> {
  const def = getTutorialStepDef(stepId);
  await ensureTutorialTable(db);
  const nowSec = Math.floor(Date.now() / 1000);

  const [tycoon, unitsRes, modsRes, meta] = await Promise.all([
    db
      .prepare("SELECT credits_str, modules_json FROM tycoon_state WHERE user_id = ?")
      .bind(userId)
      .first<{ credits_str: string; modules_json: string }>(),
    db
      .prepare("SELECT unit_id, level, stars, unlocked FROM user_units WHERE user_id = ?")
      .bind(userId)
      .all<{ unit_id: UnitId; level: number; stars: number; unlocked: number }>(),
    db
      .prepare("SELECT unit_id, equipped_json, owned_json FROM user_unit_mods WHERE user_id = ?")
      .bind(userId)
      .all<{ unit_id: UnitId; equipped_json: string; owned_json: string }>(),
    loadTutorialMeta(db, userId),
  ]);

  if (!tycoon) throw new Error("PLAYER_NOT_FOUND");
  const modules = JSON.parse(tycoon.modules_json) as ModuleState[];
  const modMap = new Map(modsRes.results.map((m) => [m.unit_id, m]));
  const units: TutorialUnitSnapshot[] = unitsRes.results.map((u) => {
    const mod = modMap.get(u.unit_id);
    return {
      unitId: u.unit_id,
      level: u.level,
      stars: u.stars,
      unlocked: u.unlocked === 1,
      equipped: mod ? (JSON.parse(mod.equipped_json) as Record<string, string>) : {},
      ownedMods: mod ? (JSON.parse(mod.owned_json) as string[]) : [],
    };
  });

  const completion = evaluateTutorialCompletion(modules, units, meta.matchesCount);
  if (!completion[stepId]) {
    throw new Error("TUTORIAL_STEP_NOT_COMPLETED");
  }

  const prevJson = meta.row?.claimed_steps_json ?? "[]";
  const claimed = parseClaimedSteps(prevJson);
  if (claimed.includes(stepId)) {
    throw new Error("TUTORIAL_STEP_ALREADY_CLAIMED");
  }

  const nextClaimed = JSON.stringify([...claimed, stepId]);

  if (!meta.row) {
    const insertRes = await db
      .prepare(
        `INSERT OR IGNORE INTO user_tutorial (user_id, claimed_steps_json, dismissed, updated_at)
         VALUES (?, ?, 0, ?)`
      )
      .bind(userId, nextClaimed, nowSec)
      .run();
    if ((insertRes.meta.changes ?? 0) === 0) {
      throw new Error("TUTORIAL_STEP_ALREADY_CLAIMED");
    }
  } else {
    const updateRes = await db
      .prepare(
        `UPDATE user_tutorial
         SET claimed_steps_json = ?, updated_at = ?
         WHERE user_id = ? AND claimed_steps_json = ?`
      )
      .bind(nextClaimed, nowSec, userId, prevJson)
      .run();
    if ((updateRes.meta.changes ?? 0) === 0) {
      throw new Error("TUTORIAL_STEP_ALREADY_CLAIMED");
    }
  }

  const updatedCredits = add(fromString(tycoon.credits_str), bn(def.rewardCredits));
  await db.batch([
    db
      .prepare("UPDATE tycoon_state SET credits_str = ?, version = version + 1 WHERE user_id = ?")
      .bind(toString(updatedCredits), userId),
    db
      .prepare(
        `UPDATE users
         SET cores = cores + ?,
             hard_gems = hard_gems + ?,
             energy = MIN(12, energy + ?),
             version = version + 1
         WHERE id = ?`
      )
      .bind(def.rewardCores, def.rewardGems, def.rewardEnergy, userId),
  ]);
}

export async function setTutorialDismissed(
  db: D1Database,
  userId: string,
  dismissed: boolean
): Promise<void> {
  await ensureTutorialTable(db);
  const nowSec = Math.floor(Date.now() / 1000);
  await db
    .prepare(
      `INSERT INTO user_tutorial (user_id, claimed_steps_json, dismissed, updated_at)
       VALUES (?, '[]', ?, ?)
       ON CONFLICT(user_id)
       DO UPDATE SET dismissed = excluded.dismissed, updated_at = excluded.updated_at`
    )
    .bind(userId, dismissed ? 1 : 0, nowSec)
    .run();
}
