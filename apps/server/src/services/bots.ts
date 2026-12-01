import {
  BOT_DISABLE_REAL_USER_THRESHOLD,
  COMPETITION_POINTS,
  NPC_BOT_COUNT,
  getDailyPeriodKey,
  getWeeklyPeriodKey,
} from "@cyber-bastion/shared";
import { ensureCompetitionTables, recordCompetitionPoints } from "./competitions.js";

const BOT_CALLSIGNS: readonly string[] = [
  "Kestrel-7",
  "Valkyrie-OS",
  "Borys-UA",
  "Mantis-9",
  "Specter-V",
  "Titan-Core",
  "Raptor-04",
  "Nova-Grid",
  "Taras-88",
  "Helios-X",
  "Cipher-Fox",
  "Orion-Net",
  "Lynx-Tac",
  "Cobalt-21",
  "Drako-UA",
  "Zephyr-K",
  "Aegis-Prime",
  "Vortex-11",
  "Sova-Recon",
  "Kronos-77",
  "Pulsar-MK",
  "Nyx-Shadow",
  "Vector-33",
  "Kodiak-HD",
  "Mirage-02",
  "Volt-Runner",
  "Atlas-Core",
  "Dnepr-Fox",
  "Echo-Nine",
  "Bison-84",
  "Wraith-V",
  "Zenith-19",
  "Sokol-7",
  "Prizma-OS",
  "Tundra-6",
  "Vertex-X",
  "Kyiv-Ghost",
  "Phoenix-42",
  "Omega-Shift",
  "Argon-12",
  "Gryphon-K",
  "Nexus-8",
  "Solaris-T",
  "Dagger-05",
  "Tempest-Q",
  "Lviv-Falcon",
  "Bastion-15",
  "Quasar-V",
  "Onyx-Unit",
  "Hyperion-3",
];

interface BotClanDef {
  id: string;
  name: string;
  tag: string;
  ownerBotId: string;
}

const BOT_CLANS: readonly BotClanDef[] = [
  { id: "clan_bot_1", name: "Syndicate Vanguard", tag: "SYND", ownerBotId: "npc_bot_01" },
  { id: "clan_bot_2", name: "Iron Bastion", tag: "IRON", ownerBotId: "npc_bot_02" },
  { id: "clan_bot_3", name: "Orbit Legion", tag: "ORBT", ownerBotId: "npc_bot_03" },
  { id: "clan_bot_4", name: "Nova Recon", tag: "NOVA", ownerBotId: "npc_bot_04" },
];

const BOT_SIM_INTERVAL_SEC = 600; // 10 minutes
const BOT_MMR_MIN = 1010;
const BOT_MMR_MAX = 1590;

export interface BotStatus {
  enabled: boolean;
  realUsersCount: number;
  ticked: boolean;
}

export interface PickedBotOpponent {
  userId: string;
  name: string;
  mmr: number;
}

function botIdForIndex(index: number): string {
  return `npc_bot_${String(index + 1).padStart(2, "0")}`;
}

function deterministicHash(seed: number): number {
  let x = (seed ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

export async function ensureBotSchema(db: D1Database): Promise<void> {
  try {
    await db.prepare("SELECT seeded, last_tick_at FROM bot_sim_state WHERE id = 'global' LIMIT 1").first();
    return;
  } catch {
    // Migration needed
  }

  for (const alterSql of [
    "ALTER TABLE users ADD COLUMN is_bot INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE users ADD COLUMN nickname TEXT",
    "ALTER TABLE clans ADD COLUMN is_bot INTEGER NOT NULL DEFAULT 0",
  ]) {
    try {
      await db.prepare(alterSql).run();
    } catch {
      // Column already exists
    }
  }

  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS bot_sim_state (
        id TEXT PRIMARY KEY,
        last_tick_at INTEGER NOT NULL DEFAULT 0,
        seeded INTEGER NOT NULL DEFAULT 0
      )`
    )
    .run();

  await ensureCompetitionTables(db);
}

export async function getRealRegisteredCount(db: D1Database): Promise<number> {
  await ensureBotSchema(db);
  const row = await db
    .prepare("SELECT COUNT(*) AS cnt FROM users WHERE COALESCE(is_bot, 0) = 0")
    .first<{ cnt: number }>();
  return Number(row?.cnt ?? 0);
}

export async function areBotsEnabled(db: D1Database): Promise<boolean> {
  const realCount = await getRealRegisteredCount(db);
  return realCount < BOT_DISABLE_REAL_USER_THRESHOLD;
}

async function ensureBotsSeeded(db: D1Database, now: Date): Promise<void> {
  await ensureBotSchema(db);
  const simRow = await db
    .prepare("SELECT seeded FROM bot_sim_state WHERE id = 'global'")
    .first<{ seeded: number }>();

  const nowSec = Math.floor(now.getTime() / 1000);
  if (simRow?.seeded === 1) {
    // Also verify daily period has bot baseline if a new day just started
    const dailyKey = getDailyPeriodKey(now);
    const dailyBotCnt = await db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM competition_scores cs
         JOIN users u ON u.id = cs.user_id
         WHERE cs.period_type = 'daily' AND cs.period_key = ? AND u.is_bot = 1`
      )
      .bind(dailyKey)
      .first<{ cnt: number }>();
    if ((dailyBotCnt?.cnt ?? 0) >= Math.floor(NPC_BOT_COUNT / 2)) {
      return;
    }
  }

  const dailyKey = getDailyPeriodKey(now);
  const weeklyKey = getWeeklyPeriodKey(now);
  const statements: D1PreparedStatement[] = [];

  // 1. Seed 4 starter bot clans
  for (const clan of BOT_CLANS) {
    statements.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO clans (id, name, tag, owner_id, total_mmr, member_count, created_at, is_bot)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
        )
        .bind(clan.id, clan.name, clan.tag, clan.ownerBotId, 11000, 9, nowSec - 86400 * 7)
    );
  }

  // 2. Seed 50 mid-level NPC bots (MMRs 1040 .. 1560)
  for (let i = 0; i < NPC_BOT_COUNT; i++) {
    const id = botIdForIndex(i);
    const telegramId = -(10001 + i);
    const callsign = BOT_CALLSIGNS[i] ?? `BotUnit-${i + 1}`;
    const h = deterministicHash(i * 131 + 17);
    const baseMmr = 1040 + (h % 521); // 1040..1560 mid-level MMR
    const cores = 5 + (h % 30);
    // Assign first 36 bots into the 4 starter clans (9 per clan), remaining 14 solo
    const clanId = i < 36 ? BOT_CLANS[i % BOT_CLANS.length].id : null;
    const createdAgo = 3600 * (12 + (h % 240));

    statements.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO users
           (id, telegram_id, username, first_name, nickname, mmr, cores, hard_gems, energy, energy_updated_at, clan_id, vip_until, referred_by, version, created_at, last_seen_at, is_bot)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0, 5, ?, ?, 0, NULL, 0, ?, ?, 1)`
        )
        .bind(
          id,
          telegramId,
          null,
          callsign,
          callsign,
          baseMmr,
          cores,
          nowSec,
          clanId,
          nowSec - createdAgo,
          nowSec - (h % 1800)
        )
    );

    // Mid-level tournament presence in daily & weekly boards
    const dailyWins = 1 + (h % 7);
    const dailyScore =
      dailyWins * COMPETITION_POINTS.pvpWin +
      (h % 4) * COMPETITION_POINTS.pvpMatch +
      (h % 6) * COMPETITION_POINTS.upgrade;
    const weeklyWins = dailyWins + 3 + (h % 18);
    const weeklyScore =
      weeklyWins * COMPETITION_POINTS.pvpWin +
      (5 + (h % 12)) * COMPETITION_POINTS.pvpMatch +
      (4 + (h % 10)) * COMPETITION_POINTS.collect;

    statements.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO competition_scores (period_type, period_key, user_id, score, wins, updated_at)
           VALUES ('daily', ?, ?, ?, ?, ?)`
        )
        .bind(dailyKey, id, dailyScore, dailyWins, nowSec - (h % 3600))
    );
    statements.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO competition_scores (period_type, period_key, user_id, score, wins, updated_at)
           VALUES ('weekly', ?, ?, ?, ?, ?)`
        )
        .bind(weeklyKey, id, weeklyScore, weeklyWins, nowSec - (h % 3600))
    );
  }

  // Run in chunks to stay well inside D1 batch limits
  for (let i = 0; i < statements.length; i += 40) {
    await db.batch(statements.slice(i, i + 40));
  }

  // Sync bot clan totals
  const clanSyncStatements = BOT_CLANS.map((clan) =>
    db
      .prepare(
        `UPDATE clans
         SET total_mmr = COALESCE((SELECT SUM(mmr) FROM users WHERE clan_id = ?), 0),
             member_count = COALESCE((SELECT COUNT(*) FROM users WHERE clan_id = ?), 0)
         WHERE id = ?`
      )
      .bind(clan.id, clan.id, clan.id)
  );
  await db.batch(clanSyncStatements);

  await db
    .prepare(
      `INSERT INTO bot_sim_state (id, last_tick_at, seeded)
       VALUES ('global', ?, 1)
       ON CONFLICT(id) DO UPDATE SET last_tick_at = excluded.last_tick_at, seeded = 1`
    )
    .bind(nowSec)
    .run();
}

export async function tickBotSimulationIfNeeded(
  db: D1Database,
  now: Date = new Date()
): Promise<BotStatus> {
  await ensureBotSchema(db);
  const realUsersCount = await getRealRegisteredCount(db);
  if (realUsersCount >= BOT_DISABLE_REAL_USER_THRESHOLD) {
    return { enabled: false, realUsersCount, ticked: false };
  }

  await ensureBotsSeeded(db, now);

  const nowSec = Math.floor(now.getTime() / 1000);
  const sim = await db
    .prepare("SELECT last_tick_at FROM bot_sim_state WHERE id = 'global'")
    .first<{ last_tick_at: number }>();
  const lastTick = Number(sim?.last_tick_at ?? 0);

  if (nowSec - lastTick < BOT_SIM_INTERVAL_SEC) {
    return { enabled: true, realUsersCount, ticked: false };
  }

  const bucket = Math.floor(nowSec / BOT_SIM_INTERVAL_SEC);
  const dailyKey = getDailyPeriodKey(now);
  const weeklyKey = getWeeklyPeriodKey(now);
  const statements: D1PreparedStatement[] = [];

  // Simulate ~14 active bots playing mid-level matches & upgrading
  const activeCount = 14;
  for (let k = 0; k < activeCount; k++) {
    const h = deterministicHash(bucket * 97 + k * 53);
    const botIdx = h % NPC_BOT_COUNT;
    const botId = botIdForIndex(botIdx);
    const won = h % 10 < 5; // ~50% mid-level win rate
    const mmrDelta = won ? 8 + (h % 8) : -(6 + (h % 8));
    const pointsGain = won
      ? COMPETITION_POINTS.pvpWin + COMPETITION_POINTS.upgrade
      : COMPETITION_POINTS.pvpMatch + COMPETITION_POINTS.collect;
    const winsGain = won ? 1 : 0;

    statements.push(
      db
        .prepare(
          `UPDATE users
           SET mmr = MAX(?, MIN(?, mmr + ?)),
               last_seen_at = ?
           WHERE id = ? AND is_bot = 1`
        )
        .bind(BOT_MMR_MIN, BOT_MMR_MAX, mmrDelta, nowSec - (h % 300), botId)
    );
    statements.push(
      db
        .prepare(
          `INSERT INTO competition_scores (period_type, period_key, user_id, score, wins, updated_at)
           VALUES ('daily', ?, ?, ?, ?, ?)
           ON CONFLICT(period_type, period_key, user_id)
           DO UPDATE SET
             score = MIN(650, score + excluded.score),
             wins = wins + excluded.wins,
             updated_at = excluded.updated_at`
        )
        .bind(dailyKey, botId, pointsGain, winsGain, nowSec)
    );
    statements.push(
      db
        .prepare(
          `INSERT INTO competition_scores (period_type, period_key, user_id, score, wins, updated_at)
           VALUES ('weekly', ?, ?, ?, ?, ?)
           ON CONFLICT(period_type, period_key, user_id)
           DO UPDATE SET
             score = MIN(2600, score + excluded.score),
             wins = wins + excluded.wins,
             updated_at = excluded.updated_at`
        )
        .bind(weeklyKey, botId, pointsGain, winsGain, nowSec)
    );
  }

  for (const clan of BOT_CLANS) {
    statements.push(
      db
        .prepare(
          `UPDATE clans
           SET total_mmr = COALESCE((SELECT SUM(mmr) FROM users WHERE clan_id = ?), total_mmr),
               member_count = COALESCE((SELECT COUNT(*) FROM users WHERE clan_id = ?), member_count)
           WHERE id = ?`
        )
        .bind(clan.id, clan.id, clan.id)
    );
  }

  statements.push(
    db.prepare("UPDATE bot_sim_state SET last_tick_at = ? WHERE id = 'global'").bind(nowSec)
  );

  for (let i = 0; i < statements.length; i += 40) {
    await db.batch(statements.slice(i, i + 40));
  }

  return { enabled: true, realUsersCount, ticked: true };
}

export async function pickMidLevelBotForMatch(
  db: D1Database,
  playerMmr: number,
  now: Date = new Date()
): Promise<PickedBotOpponent | null> {
  const status = await tickBotSimulationIfNeeded(db, now);
  if (!status.enabled) return null;

  const candidates = await db
    .prepare(
      `SELECT id, nickname, first_name, mmr
       FROM users
       WHERE is_bot = 1
       ORDER BY ABS(mmr - ?) ASC
       LIMIT 8`
    )
    .bind(playerMmr)
    .all<{ id: string; nickname: string | null; first_name: string; mmr: number }>();

  if (candidates.results.length === 0) return null;
  const r = crypto.getRandomValues(new Uint32Array(1))[0];
  const chosen = candidates.results[r % candidates.results.length];
  return {
    userId: chosen.id,
    name: chosen.nickname ?? chosen.first_name,
    mmr: chosen.mmr,
  };
}

export async function recordBotMatchOutcome(
  db: D1Database,
  botUserId: string,
  mmrDelta: number,
  won: boolean,
  now: Date = new Date()
): Promise<void> {
  if (!botUserId.startsWith("npc_bot_")) return;
  const enabled = await areBotsEnabled(db);
  if (!enabled) return;

  const nowSec = Math.floor(now.getTime() / 1000);
  await db
    .prepare(
      `UPDATE users
       SET mmr = MAX(?, MIN(?, mmr + ?)),
           last_seen_at = ?
       WHERE id = ? AND is_bot = 1`
    )
    .bind(BOT_MMR_MIN, BOT_MMR_MAX, mmrDelta, nowSec, botUserId)
    .run();

  const pts = won ? COMPETITION_POINTS.pvpWin : COMPETITION_POINTS.pvpMatch;
  await recordCompetitionPoints(db, botUserId, pts, won ? 1 : 0, now);
}
