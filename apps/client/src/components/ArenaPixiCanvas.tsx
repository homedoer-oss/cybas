import { useEffect, useRef } from "react";
import { Application, Assets, Container, Graphics, Sprite, Text, Texture } from "pixi.js";
import {
  UNIT_CONFIGS,
  UnitId,
  type CombatEvent,
  type CombatSide,
  type CombatUnitSnapshot,
} from "@cyber-bastion/shared";
import { getUnitIconUrl } from "../api";
import { playLaserSfx, playSkillSfx } from "../sound";

interface ArenaPixiCanvasProps {
  mySide: CombatSide;
  p1Units: CombatUnitSnapshot[];
  p2Units: CombatUnitSnapshot[];
  events: CombatEvent[];
  speedMultiplier: 1 | 2;
  onPlaybackComplete?: () => void;
}

const CELL_SIZE = 75;
const GRID_PAD = 10;
const CANVAS_SIZE = CELL_SIZE * 4 + GRID_PAD * 2;

interface FloatingText {
  text: Text;
  vy: number;
  life: number;
  maxLife: number;
}

interface ExpandingRing {
  gfx: Graphics;
  cx: number;
  cy: number;
  color: number;
  maxR: number;
  life: number;
  maxLife: number;
}

interface TransientFx {
  gfx: Graphics;
  life: number;
  maxLife: number;
}

export function ArenaPixiCanvas({
  mySide,
  p1Units,
  p2Units,
  events,
  speedMultiplier,
  onPlaybackComplete,
}: ArenaPixiCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const speedRef = useRef(speedMultiplier);
  speedRef.current = speedMultiplier;
  const onCompleteRef = useRef(onPlaybackComplete);
  onCompleteRef.current = onPlaybackComplete;

  useEffect(() => {
    let destroyed = false;
    const host = hostRef.current;
    if (!host) return;

    const app = new Application();
    let timerId: number | null = null;

    const mapY = (y: number) => (mySide === "p1" ? y : 3 - y);
    const cellCenter = (x: number, y: number) => ({
      px: GRID_PAD + x * CELL_SIZE + CELL_SIZE / 2,
      py: GRID_PAD + mapY(y) * CELL_SIZE + CELL_SIZE / 2,
    });

    (async () => {
      await app.init({
        width: CANVAS_SIZE,
        height: CANVAS_SIZE,
        backgroundAlpha: 0,
        antialias: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        autoDensity: true,
      });
      if (destroyed) {
        app.destroy(true, { children: true });
        return;
      }
      host.innerHTML = "";
      host.appendChild(app.canvas);
      app.canvas.style.width = "100%";
      app.canvas.style.maxWidth = `${CANVAS_SIZE}px`;
      app.canvas.style.height = "auto";

      const worldLayer = new Container();
      app.stage.addChild(worldLayer);

      try {
        const bgTex = await Assets.load<Texture>("/assets/arena_bg.webp");
        if (!destroyed) {
          const bgSprite = new Sprite(bgTex);
          bgSprite.width = CANVAS_SIZE;
          bgSprite.height = CANVAS_SIZE;
          worldLayer.addChild(bgSprite);
        }
      } catch {
        const gridGfx = new Graphics();
        for (let gy = 0; gy < 4; gy++) {
          for (let gx = 0; gx < 4; gx++) {
            const isFriendlyHalf = gy >= 2;
            gridGfx.roundRect(
              GRID_PAD + gx * CELL_SIZE + 3,
              GRID_PAD + gy * CELL_SIZE + 3,
              CELL_SIZE - 6,
              CELL_SIZE - 6,
              10
            );
            gridGfx.fill({ color: isFriendlyHalf ? 0x13263a : 0x26162b, alpha: 0.9 });
            gridGfx.stroke({ color: isFriendlyHalf ? 0x22d3ee : 0xf43f5e, width: 1, alpha: 0.35 });
          }
        }
        worldLayer.addChild(gridGfx);
      }

      const fxLayer = new Container();
      const unitsLayer = new Container();
      worldLayer.addChild(unitsLayer, fxLayer);

      const uniqueUnitIds = Array.from(
        new Set([...p1Units, ...p2Units].map((u) => u.unitId))
      );
      const textures = new Map<string, Texture>();
      await Promise.all(
        uniqueUnitIds.map(async (uid) => {
          try {
            const tex = await Assets.load<Texture>(getUnitIconUrl(uid));
            textures.set(uid, tex);
          } catch {
            // Fallback to tactical ring
          }
        })
      );
      if (destroyed) {
        app.destroy(true, { children: true });
        return;
      }

      const unitMap = new Map<
        string,
        {
          root: Container;
          unitId: UnitId;
          hpFill: Graphics;
          shieldFill: Graphics;
          manaFill: Graphics;
          shieldText: Text;
          maxHp: number;
          mana: number;
          maxMana: number;
          side: CombatSide;
          targetX: number;
          targetY: number;
          lungeX: number;
          lungeY: number;
          hitFlash: number;
        }
      >();

      for (const u of [...p1Units, ...p2Units]) {
        const root = new Container();
        const pos = cellCenter(u.x, u.y);
        root.position.set(pos.px, pos.py);

        const isFriendly = u.side === mySide;
        const ring = new Graphics();
        ring.circle(0, 0, 24);
        ring.fill({ color: isFriendly ? 0x0c4a6e : 0x4c0519, alpha: 0.72 });
        ring.stroke({ color: isFriendly ? 0x22d3ee : 0xf43f5e, width: 2.2, alpha: 0.95 });
        root.addChild(ring);

        const tex = textures.get(u.unitId);
        if (tex) {
          const sprite = new Sprite(tex);
          sprite.anchor.set(0.5);
          sprite.width = 54;
          sprite.height = 54;
          root.addChild(sprite);
        }

        const hpBg = new Graphics();
        hpBg.roundRect(-22, -35, 44, 5.5, 2.5);
        hpBg.fill({ color: 0x0f172a });

        const hpFill = new Graphics();
        hpFill.roundRect(-22, -35, 44, 5.5, 2.5);
        hpFill.fill({ color: isFriendly ? 0x34d399 : 0xfb7185 });

        const shieldFill = new Graphics();

        const manaBg = new Graphics();
        manaBg.roundRect(-22, -28, 44, 3.5, 2);
        manaBg.fill({ color: 0x0f172a });

        const manaFill = new Graphics();
        const maxMana = UNIT_CONFIGS[u.unitId].maxMana;

        const shieldText = new Text({
          text: u.shield > 0 ? `SHD ${u.shield}` : "",
          style: { fontSize: 10, fill: 0x38bdf8, fontWeight: "bold" },
        });
        shieldText.anchor.set(0.5);
        shieldText.position.set(0, 27);

        root.addChild(hpBg, hpFill, shieldFill, manaBg, manaFill, shieldText);
        unitsLayer.addChild(root);

        const entry = {
          root,
          unitId: u.unitId,
          hpFill,
          shieldFill,
          manaFill,
          shieldText,
          maxHp: u.maxHp,
          mana: 0,
          maxMana,
          side: u.side,
          targetX: pos.px,
          targetY: pos.py,
          lungeX: 0,
          lungeY: 0,
          hitFlash: 0,
        };
        if (u.shield > 0) {
          const sRatio = Math.min(1, u.shield / u.maxHp);
          shieldFill.roundRect(-22, -35, 44 * sRatio, 2, 1);
          shieldFill.fill({ color: 0x38bdf8 });
        }
        unitMap.set(u.instanceId, entry);
      }

      const floats: FloatingText[] = [];
      const rings: ExpandingRing[] = [];
      const transients: TransientFx[] = [];
      let shakeAmp = 0;

      const drawMana = (entry: { manaFill: Graphics; mana: number; maxMana: number }) => {
        const ratio = Math.min(1, Math.max(0, entry.mana / entry.maxMana));
        entry.manaFill.clear();
        if (ratio > 0) {
          entry.manaFill.roundRect(-22, -28, 44 * ratio, 3.5, 2);
          entry.manaFill.fill({ color: 0x38bdf8 });
        }
      };

      const drawShieldBar = (entry: { shieldFill: Graphics; maxHp: number }, shieldLeft: number) => {
        entry.shieldFill.clear();
        if (shieldLeft > 0) {
          const ratio = Math.min(1, shieldLeft / entry.maxHp);
          entry.shieldFill.roundRect(-22, -35, 44 * ratio, 2, 1);
          entry.shieldFill.fill({ color: 0x38bdf8 });
        }
      };

      const spawnPop = (px: number, py: number, label: string, color: number, size = 13) => {
        const txt = new Text({
          text: label,
          style: {
            fontSize: size,
            fill: color,
            fontWeight: "bold",
            stroke: { color: 0x060b16, width: 3 },
          },
        });
        txt.anchor.set(0.5);
        txt.position.set(px + (Math.random() - 0.5) * 14, py - 24);
        fxLayer.addChild(txt);
        floats.push({ text: txt, vy: -0.95, life: 0, maxLife: 24 });
      };

      const spawnRing = (cx: number, cy: number, color: number, maxR = 34) => {
        const gfx = new Graphics();
        fxLayer.addChild(gfx);
        rings.push({ gfx, cx, cy, color, maxR, life: 0, maxLife: 14 });
      };

      const drawAttackFx = (
        from: { root: Container; unitId: UnitId; side: CombatSide },
        to: { root: Container },
        isUlt = false
      ) => {
        const gfx = new Graphics();
        const fx = from.root.x;
        const fy = from.root.y;
        const tx = to.root.x;
        const ty = to.root.y;
        const baseColor = isUlt
          ? 0xfacc15
          : from.unitId === "rocket_trooper"
          ? 0xf97316
          : from.unitId === "plasma_reaper"
          ? 0xf43f5e
          : from.unitId === "aegis_sentinel"
          ? 0x2dd4bf
          : from.unitId === "cryo_titan"
          ? 0x67e8f9
          : from.unitId === "field_medic"
          ? 0x34d399
          : from.side === mySide
          ? 0x38bdf8
          : 0xfb7185;

        if (from.unitId === "tesla_drone") {
          // Jagged lightning arc
          const segs = 5;
          gfx.moveTo(fx, fy);
          for (let i = 1; i < segs; i++) {
            const p = i / segs;
            const jx = (Math.random() - 0.5) * 16;
            const jy = (Math.random() - 0.5) * 16;
            gfx.lineTo(fx + (tx - fx) * p + jx, fy + (ty - fy) * p + jy);
          }
          gfx.lineTo(tx, ty);
          gfx.stroke({ color: baseColor, width: isUlt ? 4 : 2.8, alpha: 0.95 });
        } else {
          // Outer glow + bright core beam
          gfx.moveTo(fx, fy);
          gfx.lineTo(tx, ty);
          gfx.stroke({ color: baseColor, width: isUlt ? 6 : 4, alpha: 0.4 });
          gfx.moveTo(fx, fy);
          gfx.lineTo(tx, ty);
          gfx.stroke({ color: 0xffffff, width: isUlt ? 2.5 : 1.6, alpha: 0.95 });
        }

        fxLayer.addChild(gfx);
        transients.push({ gfx, life: 0, maxLife: isUlt ? 11 : 7 });

        if (from.unitId === "rocket_trooper" || isUlt) {
          spawnRing(tx, ty, baseColor, isUlt ? 40 : 28);
        }
      };

      let idx = 0;
      let simTime = 0;
      const tickMs = 33;

      timerId = window.setInterval(() => {
        if (destroyed) return;
        simTime += tickMs * speedRef.current;

        // Screen shake decay
        if (shakeAmp > 0.2) {
          worldLayer.position.set(
            (Math.random() - 0.5) * shakeAmp * 2,
            (Math.random() - 0.5) * shakeAmp * 2
          );
          shakeAmp *= 0.72;
        } else if (shakeAmp > 0) {
          shakeAmp = 0;
          worldLayer.position.set(0, 0);
        }

        // Animate units (movement + attack lunge + hit bounce)
        for (const entry of unitMap.values()) {
          entry.lungeX *= 0.72;
          entry.lungeY *= 0.72;
          entry.root.x += (entry.targetX + entry.lungeX - entry.root.x) * 0.32;
          entry.root.y += (entry.targetY + entry.lungeY - entry.root.y) * 0.32;
          if (entry.hitFlash > 0) {
            entry.hitFlash -= 1;
            const s = 1 + entry.hitFlash * 0.03;
            entry.root.scale.set(s, s);
          } else {
            entry.root.scale.set(1, 1);
          }
        }

        // Update floating damage/heal texts
        for (let i = floats.length - 1; i >= 0; i--) {
          const f = floats[i];
          f.life += 1;
          f.text.y += f.vy;
          f.text.alpha = Math.max(0, 1 - f.life / f.maxLife);
          if (f.life >= f.maxLife) {
            f.text.destroy();
            floats.splice(i, 1);
          }
        }

        // Update expanding rings
        for (let i = rings.length - 1; i >= 0; i--) {
          const r = rings[i];
          r.life += 1;
          const p = r.life / r.maxLife;
          r.gfx.clear();
          r.gfx.circle(r.cx, r.cy, 8 + r.maxR * p);
          r.gfx.stroke({ color: r.color, width: 3 * (1 - p), alpha: 1 - p });
          if (r.life >= r.maxLife) {
            r.gfx.destroy();
            rings.splice(i, 1);
          }
        }

        // Update transient beams
        for (let i = transients.length - 1; i >= 0; i--) {
          const tr = transients[i];
          tr.life += 1;
          tr.gfx.alpha = Math.max(0, 1 - tr.life / tr.maxLife);
          if (tr.life >= tr.maxLife) {
            tr.gfx.destroy();
            transients.splice(i, 1);
          }
        }

        while (idx < events.length && events[idx].t <= simTime) {
          const ev = events[idx++];
          if (ev.type === "move") {
            const actor = unitMap.get(ev.actorId);
            if (actor) {
              const p = cellCenter(ev.x, ev.y);
              actor.targetX = p.px;
              actor.targetY = p.py;
            }
          } else if (ev.type === "attack") {
            const a = unitMap.get(ev.actorId);
            const t = unitMap.get(ev.targetId);
            if (a && t) {
              // Subtle attack lunge toward target
              const dx = t.root.x - a.root.x;
              const dy = t.root.y - a.root.y;
              const len = Math.hypot(dx, dy) || 1;
              a.lungeX = (dx / len) * 10;
              a.lungeY = (dy / len) * 10;
              drawAttackFx(a, t, false);
              a.mana = Math.min(a.maxMana, a.mana + 25);
              drawMana(a);
              if (ev.isCrit) shakeAmp = Math.max(shakeAmp, 3.5);
              playLaserSfx();
            }
          } else if (ev.type === "skill") {
            const a = unitMap.get(ev.actorId);
            if (a) {
              a.mana = 0;
              drawMana(a);
              spawnPop(a.root.x, a.root.y - 6, "ULT!", 0xfacc15, 15);
              spawnRing(a.root.x, a.root.y, 0xfacc15, 38);
              shakeAmp = Math.max(shakeAmp, 5.5);
              playSkillSfx();
              for (const tid of ev.targetIds) {
                const t = unitMap.get(tid);
                if (t) drawAttackFx(a, t, true);
              }
            }
          } else if (ev.type === "damage") {
            const target = unitMap.get(ev.targetId);
            if (target) {
              const ratio = Math.max(0, ev.hpLeft / target.maxHp);
              target.hpFill.clear();
              target.hpFill.roundRect(-22, -35, 44 * ratio, 5.5, 2.5);
              target.hpFill.fill({ color: target.side === mySide ? 0x34d399 : 0xfb7185 });
              drawShieldBar(target, ev.shieldLeft);
              target.mana = Math.min(target.maxMana, target.mana + 10);
              drawMana(target);
              target.shieldText.text = ev.shieldLeft > 0 ? `SHD ${ev.shieldLeft}` : "";
              target.hitFlash = 4;
              if (ev.isCrit) {
                spawnPop(target.root.x, target.root.y, `CRIT -${ev.amount}`, 0xfbbf24, 15);
              } else {
                spawnPop(target.root.x, target.root.y, `-${ev.amount}`, 0xfda4af, 13);
              }
            }
          } else if (ev.type === "heal") {
            const target = unitMap.get(ev.targetId);
            if (target) {
              const ratio = Math.max(0, ev.hpLeft / target.maxHp);
              target.hpFill.clear();
              target.hpFill.roundRect(-22, -35, 44 * ratio, 5.5, 2.5);
              target.hpFill.fill({ color: target.side === mySide ? 0x34d399 : 0xfb7185 });
              spawnRing(target.root.x, target.root.y, 0x34d399, 28);
              spawnPop(target.root.x, target.root.y, `+${ev.amount}`, 0x4ade80, 13);
            }
          } else if (ev.type === "shield") {
            const target = unitMap.get(ev.targetId);
            if (target) {
              target.shieldText.text = `SHD ${ev.amount}`;
              drawShieldBar(target, ev.amount);
              spawnRing(target.root.x, target.root.y, 0x38bdf8, 28);
            }
          } else if (ev.type === "stun") {
            const target = unitMap.get(ev.targetId);
            if (target) {
              spawnPop(target.root.x, target.root.y - 10, "STUN", 0x67e8f9, 12);
            }
          } else if (ev.type === "die") {
            const target = unitMap.get(ev.targetId);
            if (target) {
              target.root.alpha = 0.2;
              spawnRing(target.root.x, target.root.y, 0xfb7185, 36);
            }
          }
        }

        if (idx >= events.length && floats.length === 0 && rings.length === 0) {
          if (timerId !== null) window.clearInterval(timerId);
          onCompleteRef.current?.();
        }
      }, tickMs);
    })();

    return () => {
      destroyed = true;
      if (timerId !== null) window.clearInterval(timerId);
      try {
        app.destroy(true, { children: true });
      } catch {
        // Ignore teardown before init completes
      }
    };
  }, [events, mySide, p1Units, p2Units]);

  return <div ref={hostRef} className="arena-canvas-host" />;
}
