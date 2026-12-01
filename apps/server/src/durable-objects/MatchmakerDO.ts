import { DurableObject } from "cloudflare:workers";
import { UNIT_IDS, UnitId, computeSquadPower } from "@cyber-bastion/shared";

export interface MatchRosterUnit {
  unitId: UnitId;
  level: number;
  stars: number;
  equipped?: Record<string, string>;
}

export interface QueuedPlayer {
  userId: string;
  name: string;
  mmr: number;
  roster: MatchRosterUnit[];
}

type QueueRow = {
  user_id: string;
  name: string;
  mmr: number;
  power: number;
  roster_json: string;
  enqueued_at: number;
};

const BOT_CALLSIGNS = [
  "Sentinel-AI",
  "Vanguard-X",
  "Aegis-Core",
  "Phantom-OS",
  "Nova-Unit",
  "Stryker-09",
];

function randInt(min: number, max: number): number {
  if (max <= min) return min;
  const r = crypto.getRandomValues(new Uint32Array(1))[0];
  return min + (r % (max - min + 1));
}

function getToleranceForWaitMs(waitMs: number): { maxPowerPct: number; maxMmrDiff: number } {
  if (waitMs >= 10_000) return { maxPowerPct: 0.28, maxMmrDiff: 350 };
  if (waitMs >= 5_000) return { maxPowerPct: 0.20, maxMmrDiff: 220 };
  return { maxPowerPct: 0.12, maxMmrDiff: 120 };
}

export interface BotProfileOverride {
  userId: string;
  name: string;
  mmr: number;
}

/**
 * Generates a balanced AI opponent whose squad power is within roughly -10%..+8%
 * of the player's current squad power (slightly weaker, equal, or slightly stronger).
 */
function buildBalancedBot(
  player: QueuedPlayer,
  botOverride?: BotProfileOverride
): {
  userId: string;
  name: string;
  mmr: number;
  roster: MatchRosterUnit[];
} {
  const playerPower = Math.max(100, computeSquadPower(player.roster));
  // Target strength: 0.90 .. 1.08 of player's squad power
  const targetFactor = 0.9 + randInt(0, 18) / 100;
  const targetPower = Math.round(playerPower * targetFactor);

  const sortedPlayer = [...player.roster].sort((a, b) => b.level - a.level);
  const slotCount = Math.max(3, Math.min(4, sortedPlayer.length || 3));
  const avgLevel =
    sortedPlayer.length > 0
      ? Math.round(
          sortedPlayer.slice(0, slotCount).reduce((s, u) => s + Math.min(30, u.level), 0) /
            Math.min(slotCount, sortedPlayer.length)
        )
      : 1;
  const avgStars =
    sortedPlayer.length > 0
      ? Math.round(
          sortedPlayer.slice(0, slotCount).reduce((s, u) => s + Math.min(5, u.stars), 0) /
            Math.min(slotCount, sortedPlayer.length)
        )
      : 1;

  // Pick a balanced set of archetypes up to player's progression pool
  const poolSize = Math.max(3, Math.min(UNIT_IDS.length, player.roster.length + 1));
  const pool = UNIT_IDS.slice(0, poolSize);
  const chosenIds: UnitId[] = ["shield_guard", "rail_sniper", "phantom_blade"];
  if (slotCount >= 4) {
    const extraPool = pool.filter((id) => !chosenIds.includes(id));
    if (extraPool.length > 0) {
      chosenIds.push(extraPool[randInt(0, extraPool.length - 1)]);
    }
  }

  let botRoster: MatchRosterUnit[] = chosenIds.slice(0, slotCount).map((unitId) => ({
    unitId,
    level: Math.max(1, Math.min(30, avgLevel + randInt(-1, 1))),
    stars: Math.max(1, Math.min(5, avgStars)),
  }));

  // Fine-tune levels/stars so botPower closely matches targetPower
  for (let iter = 0; iter < 12; iter++) {
    const curPower = computeSquadPower(botRoster);
    const diffRatio = (targetPower - curPower) / Math.max(1, targetPower);
    if (Math.abs(diffRatio) <= 0.04) break;

    const idx = iter % botRoster.length;
    const u = botRoster[idx];
    if (diffRatio > 0) {
      if (u.level < 30) u.level += 1;
      else if (u.stars < 5) u.stars += 1;
    } else {
      if (u.level > 1) u.level -= 1;
      else if (u.stars > 1) u.stars -= 1;
    }
  }

  const mmrOffset = randInt(-45, 45);
  return {
    userId: botOverride?.userId ?? `bot_${crypto.randomUUID().slice(0, 8)}`,
    name: botOverride?.name ?? BOT_CALLSIGNS[randInt(0, BOT_CALLSIGNS.length - 1)],
    mmr: botOverride?.mmr ?? Math.max(100, player.mmr + mmrOffset),
    roster: botRoster,
  };
}

export class MatchmakerDO extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS ranked_queue (
          user_id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          mmr INTEGER NOT NULL,
          power INTEGER NOT NULL DEFAULT 0,
          roster_json TEXT NOT NULL,
          enqueued_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS duel_lobbies (
          code TEXT PRIMARY KEY,
          host_json TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
      `);
      try {
        this.ctx.storage.sql.exec("ALTER TABLE ranked_queue ADD COLUMN power INTEGER NOT NULL DEFAULT 0");
      } catch {
        // Column already exists
      }
    });
  }

  async joinRankedQueue(
    player: QueuedPlayer,
    allowBotFallback = false,
    botOverride?: BotProfileOverride
  ): Promise<{ status: "matched"; roomId: string; vsBot: boolean } | { status: "waiting" }> {
    const now = Date.now();
    // Clean stale entries older than 60s
    this.ctx.storage.sql.exec("DELETE FROM ranked_queue WHERE enqueued_at < ?", now - 60_000);

    const playerPower = Math.max(1, computeSquadPower(player.roster));
    const existingSelf = this.ctx.storage.sql
      .exec<{ enqueued_at: number }>("SELECT enqueued_at FROM ranked_queue WHERE user_id = ?", player.userId)
      .toArray()[0];
    const myWaitMs = existingSelf ? Math.max(0, now - existingSelf.enqueued_at) : 0;

    const candidates = this.ctx.storage.sql
      .exec<QueueRow>(
        "SELECT user_id, name, mmr, power, roster_json, enqueued_at FROM ranked_queue WHERE user_id != ?",
        player.userId
      )
      .toArray();

    let bestOpponent: QueueRow | null = null;
    let bestScore = Number.POSITIVE_INFINITY;

    for (const cand of candidates) {
      const candPower =
        cand.power > 0
          ? cand.power
          : Math.max(1, computeSquadPower(JSON.parse(cand.roster_json) as MatchRosterUnit[]));
      const maxWait = Math.max(myWaitMs, Math.max(0, now - cand.enqueued_at));
      const { maxPowerPct, maxMmrDiff } = getToleranceForWaitMs(maxWait);

      const powerDiffPct = Math.abs(candPower - playerPower) / Math.max(playerPower, candPower, 1);
      const mmrDiff = Math.abs(cand.mmr - player.mmr);

      if (powerDiffPct <= maxPowerPct && mmrDiff <= maxMmrDiff) {
        const matchScore = powerDiffPct * 2 + mmrDiff / 400;
        if (matchScore < bestScore) {
          bestScore = matchScore;
          bestOpponent = cand;
        }
      }
    }

    if (bestOpponent) {
      this.ctx.storage.sql.exec(
        "DELETE FROM ranked_queue WHERE user_id IN (?, ?)",
        player.userId,
        bestOpponent.user_id
      );
      const roomId = `ranked_${crypto.randomUUID()}`;
      const roomStub = this.env.GAME_ROOM.getByName(roomId);
      await roomStub.initRoom({
        roomId,
        mode: "ranked",
        p1: {
          userId: bestOpponent.user_id,
          name: bestOpponent.name,
          mmr: bestOpponent.mmr,
          roster: JSON.parse(bestOpponent.roster_json) as MatchRosterUnit[],
          isBot: false,
        },
        p2: {
          userId: player.userId,
          name: player.name,
          mmr: player.mmr,
          roster: player.roster,
          isBot: false,
        },
      });
      return { status: "matched", roomId, vsBot: false };
    }

    if (allowBotFallback) {
      this.ctx.storage.sql.exec("DELETE FROM ranked_queue WHERE user_id = ?", player.userId);
      const roomId = `ranked_${crypto.randomUUID()}`;
      const roomStub = this.env.GAME_ROOM.getByName(roomId);
      const bot = buildBalancedBot(player, botOverride);
      await roomStub.initRoom({
        roomId,
        mode: "ranked",
        p1: {
          userId: player.userId,
          name: player.name,
          mmr: player.mmr,
          roster: player.roster,
          isBot: false,
        },
        p2: {
          ...bot,
          isBot: true,
        },
      });
      return { status: "matched", roomId, vsBot: true };
    }

    const effectiveEnqueuedAt = existingSelf?.enqueued_at ?? now;
    this.ctx.storage.sql.exec(
      `INSERT INTO ranked_queue (user_id, name, mmr, power, roster_json, enqueued_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         name = excluded.name,
         mmr = excluded.mmr,
         power = excluded.power,
         roster_json = excluded.roster_json`,
      player.userId,
      player.name,
      player.mmr,
      playerPower,
      JSON.stringify(player.roster),
      effectiveEnqueuedAt
    );

    return { status: "waiting" };
  }

  async leaveRankedQueue(userId: string): Promise<void> {
    this.ctx.storage.sql.exec("DELETE FROM ranked_queue WHERE user_id = ?", userId);
  }

  async createDuelLobby(player: QueuedPlayer): Promise<{ code: string }> {
    const now = Date.now();
    this.ctx.storage.sql.exec("DELETE FROM duel_lobbies WHERE created_at < ?", now - 600_000);
    const code = crypto.randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase();
    this.ctx.storage.sql.exec(
      "INSERT INTO duel_lobbies (code, host_json, created_at) VALUES (?, ?, ?)",
      code,
      JSON.stringify(player),
      now
    );
    return { code };
  }

  async joinDuelLobby(
    code: string,
    guest: QueuedPlayer
  ): Promise<{ ok: true; roomId: string } | { ok: false; reason: string }> {
    const clean = code.trim().toUpperCase();
    const row = this.ctx.storage.sql
      .exec<{ host_json: string }>("SELECT host_json FROM duel_lobbies WHERE code = ?", clean)
      .toArray()[0];
    if (!row) return { ok: false, reason: "DUEL_NOT_FOUND" };

    const host = JSON.parse(row.host_json) as QueuedPlayer;
    if (host.userId === guest.userId) return { ok: false, reason: "CANNOT_JOIN_OWN_DUEL" };

    this.ctx.storage.sql.exec("DELETE FROM duel_lobbies WHERE code = ?", clean);
    const roomId = `duel_${crypto.randomUUID()}`;
    const roomStub = this.env.GAME_ROOM.getByName(roomId);
    await roomStub.initRoom({
      roomId,
      mode: "duel",
      p1: { ...host, isBot: false },
      p2: { ...guest, isBot: false },
    });
    return { ok: true, roomId };
  }
}
