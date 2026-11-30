import { z } from "zod";
import { TACTICAL_CHIP_IDS, TacticalChipId, UNIT_IDS, UnitId } from "./balance.js";

export const UnitIdSchema = z.enum(UNIT_IDS as [UnitId, ...UnitId[]]);
export const TacticalChipIdSchema = z.enum(TACTICAL_CHIP_IDS);

export const PlacementSchema = z.object({
  unitId: UnitIdSchema,
  x: z.number().int().min(0).max(3),
  y: z.number().int().min(0).max(3),
});

export type Placement = z.infer<typeof PlacementSchema>;

export const ClientWsMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("place_units"),
    round: z.number().int().min(1).max(3),
    placements: z.array(PlacementSchema).max(5),
  }),
  z.object({
    type: z.literal("select_chip"),
    round: z.number().int().min(1).max(3),
    chipId: TacticalChipIdSchema,
  }),
  z.object({
    type: z.literal("ready"),
    round: z.number().int().min(1).max(3),
  }),
  z.object({
    type: z.literal("surrender"),
  }),
  z.object({
    type: z.literal("ping"),
    ts: z.number(),
  }),
]);

export type ClientWsMessage = z.infer<typeof ClientWsMessageSchema>;

export type CombatSide = "p1" | "p2";

export interface CombatUnitSnapshot {
  instanceId: string;
  unitId: UnitId;
  side: CombatSide;
  x: number;
  y: number;
  maxHp: number;
  hp: number;
  shield: number;
  atk: number;
  level: number;
  stars: number;
}

export type CombatEvent =
  | { t: number; type: "shield"; actorId: string; targetId: string; amount: number }
  | { t: number; type: "move"; actorId: string; x: number; y: number }
  | { t: number; type: "attack"; actorId: string; targetId: string; isCrit?: boolean }
  | { t: number; type: "skill"; actorId: string; skill: string; targetIds: string[] }
  | {
      t: number;
      type: "damage";
      actorId?: string;
      targetId: string;
      amount: number;
      hpLeft: number;
      shieldLeft: number;
      isCrit?: boolean;
    }
  | { t: number; type: "heal"; actorId: string; targetId: string; amount: number; hpLeft: number }
  | { t: number; type: "stun"; targetId: string; durationMs: number }
  | { t: number; type: "die"; targetId: string };

export type ServerWsMessage =
  | {
      type: "room_state";
      roomId: string;
      mySide: CombatSide;
      round: number;
      phase: "prep" | "combat" | "finished";
      deadlineTs: number;
      maxUnits: number;
      scores: { p1: number; p2: number };
      opponentName: string;
      myPlacements: Placement[];
      myChip: TacticalChipId;
      lastOpponentPlacements: Placement[];
      myReady: boolean;
      opponentReady: boolean;
    }
  | {
      type: "phase_prep";
      round: number;
      deadlineTs: number;
      maxUnits: number;
      scores: { p1: number; p2: number };
      myChip: TacticalChipId;
      lastOpponentPlacements: Placement[];
    }
  | {
      type: "opponent_ready";
      ready: boolean;
    }
  | {
      type: "phase_combat";
      round: number;
      seed: number;
      p1Chip: TacticalChipId;
      p2Chip: TacticalChipId;
      p1Units: CombatUnitSnapshot[];
      p2Units: CombatUnitSnapshot[];
      events: CombatEvent[];
      winnerSide: CombatSide | "draw";
      scores: { p1: number; p2: number };
    }
  | {
      type: "match_end";
      winnerSide: CombatSide | "draw";
      scores: { p1: number; p2: number };
      rewards: {
        mmrDelta: number;
        cores: number;
        idleBoostCreditsStr: string;
        droppedItemId?: string;
      };
      newMmr: number;
    }
  | {
      type: "pong";
      ts: number;
      serverTs: number;
    }
  | {
      type: "error";
      code: string;
      message: string;
    };
