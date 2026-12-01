import { DurableObject } from "cloudflare:workers";
import {
  ClientWsMessageSchema,
  CombatSide,
  MATCH_PREP_SECONDS,
  MATCH_ROUNDS_TO_WIN,
  Placement,
  PlacedUnitInput,
  ServerWsMessage,
  TACTICAL_CHIP_IDS,
  TacticalChipId,
  UnitId,
  simulateCombatRound,
} from "@cyber-bastion/shared";
import { applyMatchRewardToPlayer } from "../services/tycoon.js";
import { recordBotMatchOutcome } from "../services/bots.js";
import type { MatchRosterUnit } from "./MatchmakerDO.js";

export interface RoomParticipant {
  userId: string;
  name: string;
  mmr: number;
  roster: MatchRosterUnit[];
  isBot: boolean;
}

export interface InitRoomConfig {
  roomId: string;
  mode: "ranked" | "duel";
  p1: RoomParticipant;
  p2: RoomParticipant;
}

interface PersistedRoomState {
  roomId: string;
  mode: "ranked" | "duel";
  p1: RoomParticipant;
  p2: RoomParticipant;
  round: number;
  phase: "prep" | "combat" | "finished";
  scores: { p1: number; p2: number };
  deadlineTs: number;
  startedAt: number;
  p1Placements: Placement[];
  p2Placements: Placement[];
  lastP1Placements: Placement[];
  lastP2Placements: Placement[];
  p1Chip: TacticalChipId;
  p2Chip: TacticalChipId;
  p1Ready: boolean;
  p2Ready: boolean;
}

export class GameRoomDO extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS room_kv (
          k TEXT PRIMARY KEY,
          v TEXT NOT NULL
        );
      `);
    });
  }

  private loadState(): PersistedRoomState | null {
    const row = this.ctx.storage.sql
      .exec<{ v: string }>("SELECT v FROM room_kv WHERE k = 'state'")
      .toArray()[0];
    return row ? (JSON.parse(row.v) as PersistedRoomState) : null;
  }

  private saveState(state: PersistedRoomState): void {
    this.ctx.storage.sql.exec(
      `INSERT INTO room_kv (k, v) VALUES ('state', ?)
       ON CONFLICT(k) DO UPDATE SET v = excluded.v`,
      JSON.stringify(state)
    );
  }

  private maxUnitsForRound(round: number): number {
    return Math.min(5, 2 + round);
  }

  private autoPlaceForSide(participant: RoomParticipant, side: CombatSide, maxUnits: number): Placement[] {
    const slots =
      side === "p1"
        ? [
            { x: 1, y: 2 },
            { x: 2, y: 2 },
            { x: 0, y: 3 },
            { x: 3, y: 3 },
            { x: 1, y: 3 },
          ]
        : [
            { x: 1, y: 1 },
            { x: 2, y: 1 },
            { x: 0, y: 0 },
            { x: 3, y: 0 },
            { x: 2, y: 0 },
          ];
    const available = participant.roster.slice(0, maxUnits);
    return available.map((u, idx) => ({
      unitId: u.unitId,
      x: slots[idx].x,
      y: slots[idx].y,
    }));
  }

  async initRoom(config: InitRoomConfig): Promise<void> {
    const now = Date.now();
    const deadlineTs = now + MATCH_PREP_SECONDS * 1000;
    const maxUnits = this.maxUnitsForRound(1);

    const state: PersistedRoomState = {
      roomId: config.roomId,
      mode: config.mode,
      p1: config.p1,
      p2: config.p2,
      round: 1,
      phase: "prep",
      scores: { p1: 0, p2: 0 },
      deadlineTs,
      startedAt: Math.floor(now / 1000),
      p1Placements: config.p1.isBot ? this.autoPlaceForSide(config.p1, "p1", maxUnits) : [],
      p2Placements: config.p2.isBot ? this.autoPlaceForSide(config.p2, "p2", maxUnits) : [],
      lastP1Placements: [],
      lastP2Placements: [],
      p1Chip: "orbital_shield",
      p2Chip: config.p2.isBot ? TACTICAL_CHIP_IDS[0] : "orbital_shield",
      p1Ready: config.p1.isBot,
      p2Ready: config.p2.isBot,
    };
    this.saveState(state);
    await this.ctx.storage.setAlarm(deadlineTs);
  }

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket", { status: 426 });
    }
    const url = new URL(request.url);
    const userId = url.searchParams.get("userId");
    if (!userId) return new Response("Missing userId", { status: 400 });

    const state = this.loadState();
    if (!state) return new Response("Room not initialized", { status: 404 });
    if (state.p1.userId !== userId && state.p2.userId !== userId) {
      return new Response("Forbidden", { status: 403 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server, [userId]);

    const side: CombatSide = state.p1.userId === userId ? "p1" : "p2";
    const opponent = side === "p1" ? state.p2 : state.p1;
    const snap: ServerWsMessage = {
      type: "room_state",
      roomId: state.roomId,
      mySide: side,
      round: state.round,
      phase: state.phase,
      deadlineTs: state.deadlineTs,
      maxUnits: this.maxUnitsForRound(state.round),
      scores: state.scores,
      opponentName: opponent.name,
      myPlacements: side === "p1" ? state.p1Placements : state.p2Placements,
      myChip: side === "p1" ? state.p1Chip : state.p2Chip,
      lastOpponentPlacements: side === "p1" ? state.lastP2Placements : state.lastP1Placements,
      myReady: side === "p1" ? state.p1Ready : state.p2Ready,
      opponentReady: side === "p1" ? state.p2Ready : state.p1Ready,
    };
    server.send(JSON.stringify(snap));

    return new Response(null, { status: 101, webSocket: client });
  }

  private getSideForSocket(ws: WebSocket, state: PersistedRoomState): CombatSide | null {
    const tags = this.ctx.getTags(ws);
    const userId = tags[0];
    if (!userId) return null;
    if (state.p1.userId === userId) return "p1";
    if (state.p2.userId === userId) return "p2";
    return null;
  }

  private sendToSide(state: PersistedRoomState, side: CombatSide, msg: ServerWsMessage): void {
    const targetUserId = side === "p1" ? state.p1.userId : state.p2.userId;
    const raw = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets(targetUserId)) {
      try {
        ws.send(raw);
      } catch {
        // Closed socket will be cleaned up on close event
      }
    }
  }

  private broadcast(msg: ServerWsMessage): void {
    const raw = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(raw);
      } catch {
        // Ignore stale socket
      }
    }
  }

  override async webSocketMessage(ws: WebSocket, rawMessage: string | ArrayBuffer): Promise<void> {
    if (typeof rawMessage !== "string") return;
    const state = this.loadState();
    if (!state) return;

    const side = this.getSideForSocket(ws, state);
    if (!side) return;

    let parsed: ReturnType<typeof ClientWsMessageSchema.safeParse>;
    try {
      parsed = ClientWsMessageSchema.safeParse(JSON.parse(rawMessage));
    } catch {
      ws.send(JSON.stringify({ type: "error", code: "BAD_JSON", message: "Invalid JSON" } satisfies ServerWsMessage));
      return;
    }

    if (!parsed.success) {
      ws.send(JSON.stringify({ type: "error", code: "BAD_PAYLOAD", message: "Invalid message schema" } satisfies ServerWsMessage));
      return;
    }

    const msg = parsed.data;
    if (msg.type === "ping") {
      ws.send(JSON.stringify({ type: "pong", ts: msg.ts, serverTs: Date.now() } satisfies ServerWsMessage));
      return;
    }

    if (state.phase === "finished") return;

    if (msg.type === "surrender") {
      const winnerSide: CombatSide = side === "p1" ? "p2" : "p1";
      await this.finishMatch(state, winnerSide);
      return;
    }

    if (state.phase !== "prep" || msg.round !== state.round) {
      ws.send(JSON.stringify({ type: "error", code: "WRONG_PHASE", message: "Not in matching prep phase" } satisfies ServerWsMessage));
      return;
    }

    if (msg.type === "place_units") {
      const maxUnits = this.maxUnitsForRound(state.round);
      if (msg.placements.length > maxUnits) {
        ws.send(JSON.stringify({ type: "error", code: "TOO_MANY_UNITS", message: `Max ${maxUnits} units` } satisfies ServerWsMessage));
        return;
      }
      const participant = side === "p1" ? state.p1 : state.p2;
      const ownedSet = new Set(participant.roster.map((r) => r.unitId));
      const seenCells = new Set<string>();
      const seenUnits = new Set<UnitId>();

      for (const p of msg.placements) {
        if (!ownedSet.has(p.unitId) || seenUnits.has(p.unitId)) {
          ws.send(JSON.stringify({ type: "error", code: "INVALID_UNIT", message: "Unit not owned or duplicated" } satisfies ServerWsMessage));
          return;
        }
        const validRow = side === "p1" ? p.y >= 2 && p.y <= 3 : p.y >= 0 && p.y <= 1;
        if (!validRow) {
          ws.send(JSON.stringify({ type: "error", code: "INVALID_CELL", message: "Placement outside your half" } satisfies ServerWsMessage));
          return;
        }
        const cellKey = `${p.x},${p.y}`;
        if (seenCells.has(cellKey)) {
          ws.send(JSON.stringify({ type: "error", code: "CELL_OCCUPIED", message: "Duplicate cell" } satisfies ServerWsMessage));
          return;
        }
        seenCells.add(cellKey);
        seenUnits.add(p.unitId);
      }

      if (side === "p1") state.p1Placements = msg.placements;
      else state.p2Placements = msg.placements;
      this.saveState(state);
      return;
    }

    if (msg.type === "select_chip") {
      if (side === "p1") state.p1Chip = msg.chipId;
      else state.p2Chip = msg.chipId;
      this.saveState(state);
      return;
    }

    if (msg.type === "ready") {
      if (side === "p1") {
        if (state.p1Placements.length === 0) {
          state.p1Placements = this.autoPlaceForSide(state.p1, "p1", this.maxUnitsForRound(state.round));
        }
        state.p1Ready = true;
        this.sendToSide(state, "p2", { type: "opponent_ready", ready: true });
      } else {
        if (state.p2Placements.length === 0) {
          state.p2Placements = this.autoPlaceForSide(state.p2, "p2", this.maxUnitsForRound(state.round));
        }
        state.p2Ready = true;
        this.sendToSide(state, "p1", { type: "opponent_ready", ready: true });
      }
      this.saveState(state);

      if (state.p1Ready && state.p2Ready) {
        await this.resolveCombatRound(state);
      }
    }
  }

  override async alarm(): Promise<void> {
    const state = this.loadState();
    if (!state || state.phase === "finished") return;

    if (state.phase === "prep") {
      const maxUnits = this.maxUnitsForRound(state.round);
      if (state.p1Placements.length === 0) {
        state.p1Placements = this.autoPlaceForSide(state.p1, "p1", maxUnits);
      }
      if (state.p2Placements.length === 0) {
        state.p2Placements = this.autoPlaceForSide(state.p2, "p2", maxUnits);
      }
      await this.resolveCombatRound(state);
    } else if (state.phase === "combat") {
      // Advance to next prep round after combat animation window
      state.round += 1;
      state.phase = "prep";
      state.deadlineTs = Date.now() + MATCH_PREP_SECONDS * 1000;
      const maxUnits = this.maxUnitsForRound(state.round);
      state.p1Placements = state.p1.isBot
        ? this.autoPlaceForSide(state.p1, "p1", maxUnits)
        : state.lastP1Placements;
      state.p2Placements = state.p2.isBot
        ? this.autoPlaceForSide(state.p2, "p2", maxUnits)
        : state.lastP2Placements;
      state.p1Ready = state.p1.isBot;
      state.p2Ready = state.p2.isBot;
      if (state.p1.isBot) state.p1Chip = TACTICAL_CHIP_IDS[(state.round - 1) % TACTICAL_CHIP_IDS.length];
      if (state.p2.isBot) state.p2Chip = TACTICAL_CHIP_IDS[(state.round - 1) % TACTICAL_CHIP_IDS.length];
      this.saveState(state);
      await this.ctx.storage.setAlarm(state.deadlineTs);

      this.sendToSide(state, "p1", {
        type: "phase_prep",
        round: state.round,
        deadlineTs: state.deadlineTs,
        maxUnits,
        scores: state.scores,
        myChip: state.p1Chip,
        lastOpponentPlacements: state.lastP2Placements,
      });
      this.sendToSide(state, "p2", {
        type: "phase_prep",
        round: state.round,
        deadlineTs: state.deadlineTs,
        maxUnits,
        scores: state.scores,
        myChip: state.p2Chip,
        lastOpponentPlacements: state.lastP1Placements,
      });
    }
  }

  private toPlacedInputs(placements: Placement[], roster: MatchRosterUnit[]): PlacedUnitInput[] {
    return placements.map((p) => {
      const meta = roster.find((r) => r.unitId === p.unitId);
      return {
        unitId: p.unitId,
        x: p.x,
        y: p.y,
        level: meta?.level ?? 1,
        stars: meta?.stars ?? 1,
        equipped: meta?.equipped,
      };
    });
  }

  private async resolveCombatRound(state: PersistedRoomState): Promise<void> {
    await this.ctx.storage.deleteAlarm();
    const seedBytes = crypto.getRandomValues(new Uint32Array(1));
    const seed = seedBytes[0];

    const p1Inputs = this.toPlacedInputs(state.p1Placements, state.p1.roster);
    const p2Inputs = this.toPlacedInputs(state.p2Placements, state.p2.roster);
    const result = simulateCombatRound(seed, p1Inputs, p2Inputs, state.p1Chip, state.p2Chip);

    if (result.winnerSide === "p1") state.scores.p1 += 1;
    else if (result.winnerSide === "p2") state.scores.p2 += 1;

    state.lastP1Placements = state.p1Placements;
    state.lastP2Placements = state.p2Placements;
    state.phase = "combat";
    this.saveState(state);

    this.broadcast({
      type: "phase_combat",
      round: state.round,
      seed,
      p1Chip: state.p1Chip,
      p2Chip: state.p2Chip,
      p1Units: result.p1Initial,
      p2Units: result.p2Initial,
      events: result.events,
      winnerSide: result.winnerSide,
      scores: state.scores,
    });

    if (
      state.scores.p1 >= MATCH_ROUNDS_TO_WIN ||
      state.scores.p2 >= MATCH_ROUNDS_TO_WIN ||
      state.round >= 3
    ) {
      let overallWinner: CombatSide | "draw" = "draw";
      if (state.scores.p1 > state.scores.p2) overallWinner = "p1";
      else if (state.scores.p2 > state.scores.p1) overallWinner = "p2";
      await this.finishMatch(state, overallWinner);
    } else {
      // Give clients enough time to render and animate the round at 1x speed
      const nextRoundAt = Date.now() + Math.min(18_000, Math.max(5_000, result.durationMs + 2_500));
      await this.ctx.storage.setAlarm(nextRoundAt);
    }
  }

  private async finishMatch(state: PersistedRoomState, winnerSide: CombatSide | "draw"): Promise<void> {
    state.phase = "finished";
    this.saveState(state);
    await this.ctx.storage.deleteAlarm();

    const endedAt = Math.floor(Date.now() / 1000);
    const winnerId =
      winnerSide === "p1" ? state.p1.userId : winnerSide === "p2" ? state.p2.userId : null;

    const p1MmrDelta = state.mode === "duel" ? 0 : winnerSide === "p1" ? 24 : winnerSide === "p2" ? -16 : 4;
    const p2MmrDelta = state.mode === "duel" ? 0 : winnerSide === "p2" ? 24 : winnerSide === "p1" ? -16 : 4;
    const p1Cores = winnerSide === "p1" ? 3 : 1;
    const p2Cores = winnerSide === "p2" ? 3 : 1;

    await this.env.DB.batch([
      this.env.DB.prepare(
        `INSERT OR IGNORE INTO matches (id, mode, status, winner_id, started_at, ended_at) VALUES (?, ?, 'finished', ?, ?, ?)`
      ).bind(state.roomId, state.mode, winnerId, state.startedAt, endedAt),
      this.env.DB.prepare(
        `INSERT OR IGNORE INTO match_players (match_id, user_id, rounds_won, mmr_delta, cores_reward, is_bot) VALUES (?, ?, ?, ?, ?, ?)`
      ).bind(state.roomId, state.p1.userId, state.scores.p1, p1MmrDelta, p1Cores, state.p1.isBot ? 1 : 0),
      this.env.DB.prepare(
        `INSERT OR IGNORE INTO match_players (match_id, user_id, rounds_won, mmr_delta, cores_reward, is_bot) VALUES (?, ?, ?, ?, ?, ?)`
      ).bind(state.roomId, state.p2.userId, state.scores.p2, p2MmrDelta, p2Cores, state.p2.isBot ? 1 : 0),
    ]);

    if (state.mode === "ranked") {
      if (state.p1.isBot && state.p1.userId.startsWith("npc_bot_")) {
        await recordBotMatchOutcome(
          this.env.DB,
          state.p1.userId,
          p1MmrDelta,
          winnerSide === "p1"
        );
      }
      if (state.p2.isBot && state.p2.userId.startsWith("npc_bot_")) {
        await recordBotMatchOutcome(
          this.env.DB,
          state.p2.userId,
          p2MmrDelta,
          winnerSide === "p2"
        );
      }
    }

    if (!state.p1.isBot) {
      const p1Won = winnerSide === "p1";
      const p1Reward = await applyMatchRewardToPlayer(
        this.env.DB,
        state.p1.userId,
        p1MmrDelta,
        p1Cores,
        p1Won ? 20 : 5,
        p1Won
      );
      this.sendToSide(state, "p1", {
        type: "match_end",
        winnerSide,
        scores: state.scores,
        rewards: {
          mmrDelta: p1MmrDelta,
          cores: p1Cores,
          idleBoostCreditsStr: p1Reward.idleBoostCreditsStr,
          droppedItemId: p1Reward.droppedItemId ?? undefined,
        },
        newMmr: p1Reward.newMmr,
      });
    }

    if (!state.p2.isBot) {
      const p2Won = winnerSide === "p2";
      const p2Reward = await applyMatchRewardToPlayer(
        this.env.DB,
        state.p2.userId,
        p2MmrDelta,
        p2Cores,
        p2Won ? 20 : 5,
        p2Won
      );
      this.sendToSide(state, "p2", {
        type: "match_end",
        winnerSide,
        scores: state.scores,
        rewards: {
          mmrDelta: p2MmrDelta,
          cores: p2Cores,
          idleBoostCreditsStr: p2Reward.idleBoostCreditsStr,
          droppedItemId: p2Reward.droppedItemId ?? undefined,
        },
        newMmr: p2Reward.newMmr,
      });
    }
  }

  override async webSocketClose(_ws: WebSocket): Promise<void> {
    // Player may reconnect within alarm window; nothing destructive needed on close
  }
}
