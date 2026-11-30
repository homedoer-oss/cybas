import {
  TacticalChipId,
  UnitId,
  computeSquadSynergies,
  getNormalizedPvpUnitStats,
} from "./balance.js";
import { CombatEvent, CombatSide, CombatUnitSnapshot } from "./protocol.js";

export interface PlacedUnitInput {
  unitId: UnitId;
  x: number;
  y: number;
  level: number;
  stars: number;
  equipped?: Record<string, string>;
}

interface SimUnit {
  instanceId: string;
  unitId: UnitId;
  side: CombatSide;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  shield: number;
  atk: number;
  critChance: number;
  range: number;
  attackCooldownMs: number;
  mana: number;
  maxMana: number;
  level: number;
  stars: number;
  nextAttackAt: number;
  nextMoveAt: number;
  nextHealAt: number;
  stunnedUntil: number;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function manhattan(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function createSimUnit(
  input: PlacedUnitInput,
  side: CombatSide,
  index: number
): SimUnit {
  const stats = getNormalizedPvpUnitStats(input.unitId, input.level, input.stars, input.equipped);
  return {
    instanceId: `${side}_${index}_${input.unitId}`,
    unitId: input.unitId,
    side,
    x: input.x,
    y: input.y,
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    shield: 0,
    atk: stats.atk,
    critChance: 0.15,
    range: stats.range,
    attackCooldownMs: stats.attackCooldownMs,
    mana: 0,
    maxMana: stats.maxMana,
    level: input.level,
    stars: input.stars,
    nextAttackAt: 200,
    nextMoveAt: 200,
    nextHealAt: 1500,
    stunnedUntil: 0,
  };
}

function snapshot(u: SimUnit): CombatUnitSnapshot {
  return {
    instanceId: u.instanceId,
    unitId: u.unitId,
    side: u.side,
    x: u.x,
    y: u.y,
    maxHp: u.maxHp,
    hp: u.hp,
    shield: u.shield,
    atk: u.atk,
    level: u.level,
    stars: u.stars,
  };
}

export interface CombatSimulationResult {
  winnerSide: CombatSide | "draw";
  durationMs: number;
  p1Initial: CombatUnitSnapshot[];
  p2Initial: CombatUnitSnapshot[];
  events: CombatEvent[];
}

export function simulateCombatRound(
  seed: number,
  p1Placed: readonly PlacedUnitInput[],
  p2Placed: readonly PlacedUnitInput[],
  p1Chip: TacticalChipId = "orbital_shield",
  p2Chip: TacticalChipId = "orbital_shield"
): CombatSimulationResult {
  const rng = mulberry32(seed);
  const units: SimUnit[] = [
    ...p1Placed.map((u, i) => createSimUnit(u, "p1", i)),
    ...p2Placed.map((u, i) => createSimUnit(u, "p2", i)),
  ];

  // Apply squad synergies & round tactical chips to unit base stats before t=0
  const applySideModifiers = (side: CombatSide, chip: TacticalChipId) => {
    const sideUnits = units.filter((u) => u.side === side);
    const synergies = computeSquadSynergies(sideUnits.map((u) => u.unitId));
    const synIds = new Set(synergies.map((s) => s.id));

    for (const u of sideUnits) {
      if (synIds.has("bastion_line")) {
        u.atk = Math.round(u.atk * 1.15);
      }
      if (synIds.has("heavy_firepower")) {
        u.atk = Math.round(u.atk * 1.18);
        u.critChance += 0.12;
      }
      if (synIds.has("nanite_link")) {
        u.maxHp = Math.round(u.maxHp * 1.15);
        u.hp = u.maxHp;
      }
      if (synIds.has("high_voltage")) {
        u.mana = Math.min(u.maxMana, u.mana + 25);
      }
      if (synIds.has("frost_wall")) {
        u.shield += Math.round(u.maxHp * 0.25);
      }
      if (synIds.has("reaper_protocol")) {
        u.atk = Math.round(u.atk * 1.15);
        u.critChance += 0.15;
      }
      if (synIds.has("orbital_matrix")) {
        u.maxHp = Math.round(u.maxHp * 1.18);
        u.hp = u.maxHp;
        u.shield += Math.round(u.maxHp * 0.15);
      }
      if (chip === "overclock_surge") {
        u.attackCooldownMs = Math.max(450, Math.round(u.attackCooldownMs * 0.8));
      }
    }
  };
  applySideModifiers("p1", p1Chip);
  applySideModifiers("p2", p2Chip);

  const events: CombatEvent[] = [];

  const isCellFree = (x: number, y: number): boolean =>
    !units.some((u) => u.hp > 0 && u.x === x && u.y === y);

  // Start-of-round triggers (t = 0): Tactical Chips + Shield Guard aura & Phantom Blade jump
  const applyChipStart = (side: CombatSide, chip: TacticalChipId) => {
    if (chip === "orbital_shield") {
      for (const ally of units.filter((u) => u.side === side)) {
        const shieldAmount = Math.round(ally.maxHp * 0.2);
        ally.shield += shieldAmount;
        events.push({
          t: 0,
          type: "shield",
          actorId: ally.instanceId,
          targetId: ally.instanceId,
          amount: shieldAmount,
        });
      }
    } else if (chip === "emp_strike") {
      for (const enemy of units.filter((u) => u.side !== side)) {
        const empDmg = 45;
        let rem = empDmg;
        if (enemy.shield > 0) {
          const abs = Math.min(enemy.shield, rem);
          enemy.shield -= abs;
          rem -= abs;
        }
        enemy.hp = Math.max(1, enemy.hp - rem);
        enemy.stunnedUntil = Math.max(enemy.stunnedUntil, 800);
        events.push({
          t: 0,
          type: "damage",
          targetId: enemy.instanceId,
          amount: empDmg,
          hpLeft: enemy.hp,
          shieldLeft: enemy.shield,
        });
        events.push({ t: 0, type: "stun", targetId: enemy.instanceId, durationMs: 800 });
      }
    }
  };
  applyChipStart("p1", p1Chip);
  applyChipStart("p2", p2Chip);
  for (const unit of units) {
    if (unit.unitId === "shield_guard") {
      const allies = units.filter(
        (other) =>
          other.side === unit.side &&
          other.y === unit.y &&
          Math.abs(other.x - unit.x) <= 1
      );
      for (const ally of allies) {
        const shieldAmount = Math.round(unit.maxHp * 0.25);
        ally.shield += shieldAmount;
        events.push({
          t: 0,
          type: "shield",
          actorId: unit.instanceId,
          targetId: ally.instanceId,
          amount: shieldAmount,
        });
      }
    } else if (unit.unitId === "phantom_blade") {
      const backRow = unit.side === "p1" ? 0 : 3;
      const candidates = [unit.x, 0, 1, 2, 3].filter(
        (cx, idx, arr) => arr.indexOf(cx) === idx && isCellFree(cx, backRow)
      );
      if (candidates.length > 0) {
        unit.x = candidates[0];
        unit.y = backRow;
        events.push({ t: 0, type: "move", actorId: unit.instanceId, x: unit.x, y: unit.y });
      }
    }
  }

  const p1Initial = units.filter((u) => u.side === "p1").map(snapshot);
  const p2Initial = units.filter((u) => u.side === "p2").map(snapshot);

  const applyDamage = (t: number, attacker: SimUnit, target: SimUnit, rawDmg: number, isCrit = false) => {
    if (target.hp <= 0) return;
    let remaining = Math.max(1, Math.round(rawDmg));
    if (target.shield > 0) {
      const absorbed = Math.min(target.shield, remaining);
      target.shield -= absorbed;
      remaining -= absorbed;
    }
    target.hp = Math.max(0, target.hp - remaining);
    target.mana = Math.min(target.maxMana, target.mana + 10);
    events.push({
      t,
      type: "damage",
      actorId: attacker.instanceId,
      targetId: target.instanceId,
      amount: Math.round(rawDmg),
      hpLeft: target.hp,
      shieldLeft: target.shield,
      isCrit: isCrit || undefined,
    });
    if (target.hp <= 0) {
      events.push({ t, type: "die", targetId: target.instanceId });
      attacker.mana = Math.min(attacker.maxMana, attacker.mana + 15);
    }
  };

  const applyHeal = (t: number, healer: SimUnit, target: SimUnit, amount: number) => {
    if (target.hp <= 0) return;
    const healed = Math.min(target.maxHp - target.hp, Math.round(amount));
    if (healed <= 0) return;
    target.hp += healed;
    events.push({
      t,
      type: "heal",
      actorId: healer.instanceId,
      targetId: target.instanceId,
      amount: healed,
      hpLeft: target.hp,
    });
  };

  const stepMs = 100;
  const maxMs = 20_000;
  let finalDuration = 0;

  for (let t = stepMs; t <= maxMs; t += stepMs) {
    finalDuration = t;
    const p1Alive = units.filter((u) => u.side === "p1" && u.hp > 0);
    const p2Alive = units.filter((u) => u.side === "p2" && u.hp > 0);
    if (p1Alive.length === 0 || p2Alive.length === 0) break;

    const turnOrder = [...p1Alive, ...p2Alive].sort((a, b) => {
      const ra = rng();
      const rb = rng();
      return ra === rb ? a.instanceId.localeCompare(b.instanceId) : ra - rb;
    });

    for (const actor of turnOrder) {
      if (actor.hp <= 0 || t < actor.stunnedUntil) continue;
      const enemies = units.filter((u) => u.side !== actor.side && u.hp > 0);
      if (enemies.length === 0) break;

      const allies = units.filter((u) => u.side === actor.side && u.hp > 0);

      // Support periodic heal
      if (actor.unitId === "field_medic" && t >= actor.nextHealAt) {
        const wounded = [...allies].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        if (wounded && wounded.hp < wounded.maxHp) {
          applyHeal(t, actor, wounded, actor.atk * 1.4);
        }
        actor.nextHealAt = t + 2000;
      }

      // Target selection
      const sortedTargets = [...enemies].sort((a, b) => {
        const da = manhattan(actor, a);
        const db = manhattan(actor, b);
        if (actor.unitId === "rail_sniper") {
          return db !== da ? db - da : a.hp - b.hp;
        }
        if (actor.unitId === "plasma_reaper") {
          return a.hp !== b.hp ? a.hp - b.hp : da - db;
        }
        return da !== db ? da - db : a.hp - b.hp;
      });
      const target = sortedTargets[0];
      const dist = manhattan(actor, target);

      if (dist <= actor.range) {
        if (t >= actor.nextAttackAt) {
          actor.nextAttackAt = t + actor.attackCooldownMs;

          if (actor.mana >= actor.maxMana) {
            actor.mana = 0;
            if (actor.unitId === "shield_guard") {
              const shieldGain = Math.round(actor.maxHp * 0.35);
              actor.shield += shieldGain;
              events.push({
                t,
                type: "skill",
                actorId: actor.instanceId,
                skill: "fortress_shield",
                targetIds: [actor.instanceId],
              });
              events.push({
                t,
                type: "shield",
                actorId: actor.instanceId,
                targetId: actor.instanceId,
                amount: shieldGain,
              });
            } else if (actor.unitId === "rail_sniper") {
              events.push({
                t,
                type: "skill",
                actorId: actor.instanceId,
                skill: "piercing_shot",
                targetIds: [target.instanceId],
              });
              applyDamage(t, actor, target, Math.round(actor.atk * 2.2));
            } else if (actor.unitId === "phantom_blade") {
              events.push({
                t,
                type: "skill",
                actorId: actor.instanceId,
                skill: "shadow_flurry",
                targetIds: [target.instanceId],
              });
              applyDamage(t, actor, target, Math.round(actor.atk * 1.9));
            } else if (actor.unitId === "field_medic") {
              const wounded = [...allies].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
              if (wounded) {
                events.push({
                  t,
                  type: "skill",
                  actorId: actor.instanceId,
                  skill: "nanite_surge",
                  targetIds: [wounded.instanceId],
                });
                applyHeal(t, actor, wounded, wounded.maxHp * 0.32);
              }
            } else if (actor.unitId === "tesla_drone") {
              const hitTargets = sortedTargets.slice(0, 2);
              events.push({
                t,
                type: "skill",
                actorId: actor.instanceId,
                skill: "arc_overload",
                targetIds: hitTargets.map((e) => e.instanceId),
              });
              for (const enemy of hitTargets) {
                applyDamage(t, actor, enemy, Math.round(actor.atk * 1.3));
                if (enemy.hp > 0) {
                  enemy.stunnedUntil = Math.max(enemy.stunnedUntil, t + 1000);
                  events.push({ t, type: "stun", targetId: enemy.instanceId, durationMs: 1000 });
                }
              }
            } else if (actor.unitId === "rocket_trooper") {
              const hitTargets = sortedTargets.slice(0, 2);
              events.push({
                t,
                type: "skill",
                actorId: actor.instanceId,
                skill: "salvo_barrage",
                targetIds: hitTargets.map((e) => e.instanceId),
              });
              for (const enemy of hitTargets) {
                applyDamage(t, actor, enemy, Math.round(actor.atk * 1.65), true);
              }
            } else if (actor.unitId === "cryo_titan") {
              const hitTargets = sortedTargets.slice(0, 2);
              const shieldGain = Math.round(actor.maxHp * 0.25);
              actor.shield += shieldGain;
              events.push({
                t,
                type: "skill",
                actorId: actor.instanceId,
                skill: "cryo_nova",
                targetIds: hitTargets.map((e) => e.instanceId),
              });
              events.push({
                t,
                type: "shield",
                actorId: actor.instanceId,
                targetId: actor.instanceId,
                amount: shieldGain,
              });
              for (const enemy of hitTargets) {
                applyDamage(t, actor, enemy, Math.round(actor.atk * 1.3));
                if (enemy.hp > 0) {
                  enemy.stunnedUntil = Math.max(enemy.stunnedUntil, t + 1200);
                  events.push({ t, type: "stun", targetId: enemy.instanceId, durationMs: 1200 });
                }
              }
            } else if (actor.unitId === "plasma_reaper") {
              const executeMult = target.hp < target.maxHp * 0.5 ? 2.6 : 2.1;
              events.push({
                t,
                type: "skill",
                actorId: actor.instanceId,
                skill: "plasma_execute",
                targetIds: [target.instanceId],
              });
              applyDamage(t, actor, target, Math.round(actor.atk * executeMult), true);
              applyHeal(t, actor, actor, Math.round(actor.maxHp * 0.16));
            } else if (actor.unitId === "aegis_sentinel") {
              const shieldAllies = [...allies]
                .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)
                .slice(0, 2);
              events.push({
                t,
                type: "skill",
                actorId: actor.instanceId,
                skill: "aegis_matrix",
                targetIds: [target.instanceId],
              });
              for (const ally of shieldAllies) {
                const shieldGain = Math.round(actor.maxHp * 0.3);
                ally.shield += shieldGain;
                events.push({
                  t,
                  type: "shield",
                  actorId: actor.instanceId,
                  targetId: ally.instanceId,
                  amount: shieldGain,
                });
              }
              applyDamage(t, actor, target, Math.round(actor.atk * 1.25));
            }
          } else {
            actor.mana = Math.min(actor.maxMana, actor.mana + 25);
            const isCrit = rng() < actor.critChance;
            const dmg = isCrit ? Math.round(actor.atk * 1.5) : actor.atk;
            events.push({ t, type: "attack", actorId: actor.instanceId, targetId: target.instanceId, isCrit: isCrit || undefined });
            applyDamage(t, actor, target, dmg, isCrit);
            if (actor.unitId === "tesla_drone" && sortedTargets[1] && manhattan(actor, sortedTargets[1]) <= actor.range + 1) {
              applyDamage(t, actor, sortedTargets[1], Math.round(actor.atk * 0.55));
            }
            if (actor.unitId === "rocket_trooper" && sortedTargets[1] && manhattan(target, sortedTargets[1]) <= 1) {
              applyDamage(t, actor, sortedTargets[1], Math.round(actor.atk * 0.45));
            }
          }
        }
      } else if (t >= actor.nextMoveAt) {
        const dx = Math.sign(target.x - actor.x);
        const dy = Math.sign(target.y - actor.y);
        const stepOptions: Array<[number, number]> =
          Math.abs(target.x - actor.x) >= Math.abs(target.y - actor.y)
            ? [
                [actor.x + dx, actor.y],
                [actor.x, actor.y + dy],
              ]
            : [
                [actor.x, actor.y + dy],
                [actor.x + dx, actor.y],
              ];
        for (const [nx, ny] of stepOptions) {
          if (nx >= 0 && nx <= 3 && ny >= 0 && ny <= 3 && (nx !== actor.x || ny !== actor.y) && isCellFree(nx, ny)) {
            actor.x = nx;
            actor.y = ny;
            actor.nextMoveAt = t + 500;
            events.push({ t, type: "move", actorId: actor.instanceId, x: nx, y: ny });
            break;
          }
        }
      }
    }
  }

  const p1Left = units.filter((u) => u.side === "p1" && u.hp > 0);
  const p2Left = units.filter((u) => u.side === "p2" && u.hp > 0);

  let winnerSide: CombatSide | "draw" = "draw";
  if (p1Left.length > 0 && p2Left.length === 0) {
    winnerSide = "p1";
  } else if (p2Left.length > 0 && p1Left.length === 0) {
    winnerSide = "p2";
  } else if (p1Left.length > 0 && p2Left.length > 0) {
    const p1Pct = p1Left.reduce((s, u) => s + u.hp / u.maxHp, 0) / Math.max(1, p1Initial.length);
    const p2Pct = p2Left.reduce((s, u) => s + u.hp / u.maxHp, 0) / Math.max(1, p2Initial.length);
    if (Math.abs(p1Pct - p2Pct) > 0.01) {
      winnerSide = p1Pct > p2Pct ? "p1" : "p2";
    }
  }

  return {
    winnerSide,
    durationMs: finalDuration,
    p1Initial,
    p2Initial,
    events,
  };
}
