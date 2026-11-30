import * as THREE from "three";
import { ModuleId, UnitId } from "@cyber-bastion/shared";

/**
 * Hand-placed equipment sockets for Meshy-generated .glb models (they ship without socket nodes).
 * Coordinates are in the loader's root space, i.e. after the model is normalized to its target size,
 * centered on x/z and grounded at y=0. Measured from orthographic front/side renders.
 */
export interface GlbSocket {
  pos: [number, number, number];
  /** Yaw of the socket, for models whose front faces +x instead of +z */
  rotY?: number;
  /** Uniform scale of attached equipment (Meshy buildings are wider than procedural ones) */
  scale?: number;
  /** Where wide, building-enclosing attachments (domes, rings, arches) go instead of `pos` */
  center?: [number, number, number];
  /** Box (w, h, d) the attachment is stretched to fill, centered on `pos` (armor shells) */
  size?: [number, number, number];
}

/** Module addon styles that wrap around the whole building and must be centered on it */
const WIDE_ADDON_STYLES = new Set(["addon_dome", "addon_rings", "addon_arch"]);

export const UNIT_GLB_SOCKETS: Partial<Record<UnitId, Partial<Record<"weapon" | "offhand" | "chassis" | "weaponLeft", GlbSocket>>>> = {
  // Humanoids: bare chassis in A-pose facing +z; weapon in the right (+x) hand
  shield_guard: { weapon: { pos: [0.78, 1.0, 0.15] }, offhand: { pos: [-0.75, 1.0, 0.15] },
    chassis: { pos: [0, 1.62, 0.03], size: [1.15, 1.0, 0.55] } },
  cryo_titan: { weapon: { pos: [0.7, 0.9, 0.1] }, offhand: { pos: [-0.68, 0.9, 0.15] },
    chassis: { pos: [0.05, 1.65, 0], size: [1.2, 1.05, 0.72] } },
  // Offhand is a backpack/back module for these; weaponLeft holds the second blade of paired weapons
  rail_sniper: { weapon: { pos: [0.45, 0.9, 0.1] }, offhand: { pos: [0, 1.5, -0.2] },
    chassis: { pos: [0, 1.62, 0], size: [0.82, 0.86, 0.42] } },
  phantom_blade: { weapon: { pos: [0.53, 0.94, 0.05] }, weaponLeft: { pos: [-0.53, 0.94, 0.05] }, offhand: { pos: [0, 1.45, -0.2] },
    chassis: { pos: [0, 1.58, 0], size: [0.86, 0.86, 0.42] } },
  rocket_trooper: { weapon: { pos: [0.62, 1.05, 0.1] }, offhand: { pos: [0, 1.5, -0.3] },
    chassis: { pos: [0, 1.6, 0], size: [1.0, 0.9, 0.58] } },
  plasma_reaper: { weapon: { pos: [0.6, 0.93, 0.05] }, weaponLeft: { pos: [-0.6, 0.93, 0.05] }, offhand: { pos: [0, 1.5, -0.2] },
    chassis: { pos: [0, 1.62, 0], size: [0.76, 0.86, 0.42] } },
  // Walker / drones: no humanoid armor shell, the armor slot only recolors them
  field_medic: { weapon: { pos: [0, 0.85, 0.75] }, offhand: { pos: [0, 1.7, -0.1] } },
  tesla_drone: { weapon: { pos: [1.15, 0.95, 0] }, offhand: { pos: [-1.15, 0.95, 0] } },
  aegis_sentinel: { weapon: { pos: [0, 0.3, 0.95] }, offhand: { pos: [0, 1.5, 0] } },
};

const M = 1.25;

export const MODULE_GLB_SOCKETS: Partial<Record<ModuleId, Partial<Record<"core" | "addon", GlbSocket>>>> = {
  energy_core: { core: { pos: [0, 0.95, 0], scale: M }, addon: { pos: [0, 1.6, 0], scale: M, center: [0, 1.6, 0] } },
  alloy_smelter: { core: { pos: [0, 1.15, 0.2], scale: M }, addon: { pos: [0, 1.15, -0.35], scale: M, center: [0, 1.2, 0] } },
  assembly_line: { core: { pos: [0, 0.55, 0.35], scale: M }, addon: { pos: [0.55, 0.95, -0.1], scale: M, center: [0, 1.1, 0] } },
  chip_lab: { core: { pos: [0.1, 1.35, 0.35], scale: M }, addon: { pos: [-0.65, 0.95, -0.3], scale: M, center: [0, 1.2, 0] } },
  drone_dock: { core: { pos: [0.06, 0.75, 0.1], scale: M }, addon: { pos: [0, 0.75, -0.55], scale: M, center: [0, 0.8, 0] } },
  quantum_reactor: { core: { pos: [0, 1.0, 0.1], scale: M }, addon: { pos: [0, 1.0, 0.1], scale: M, center: [0, 1.0, 0.1] } },
  ore_quarry: { core: { pos: [0, 0.55, 0.65], scale: M }, addon: { pos: [0, 1.0, -0.35], scale: M, center: [0, 1.1, 0] } },
  arsenal_workshop: { core: { pos: [0, 1.35, 0], scale: M }, addon: { pos: [0.7, 1.3, 0.5], scale: M, center: [0, 1.3, 0] } },
  silicon_mine: { core: { pos: [0, 0.8, 0], scale: M }, addon: { pos: [0.7, 0.25, -0.7], scale: M, center: [0, 1.0, 0] } },
  shield_foundry: { core: { pos: [0, 1.05, 0.05], scale: M }, addon: { pos: [0, 1.05, 0.05], scale: M, center: [0, 1.05, 0.05] } },
};

/** Creates named socket groups on `root` for the slots that have a hand-placed socket. */
export function attachGlbSockets(
  root: THREE.Object3D,
  slots: { id: string; socketName: string }[],
  table: Partial<Record<string, GlbSocket>> | undefined,
): void {
  if (!table) return;
  for (const slot of slots) {
    const def = table[slot.id];
    if (!def || root.getObjectByName(slot.socketName)) continue;
    const socket = new THREE.Group();
    socket.name = slot.socketName;
    socket.position.set(...def.pos);
    socket.userData.glbSocket = def;
    if (def.rotY) socket.rotation.y = def.rotY;
    if (def.scale) socket.scale.setScalar(def.scale);
    root.add(socket);
  }
}

/** Moves a hand-placed module socket to the building center for wide attachments, back to its spot otherwise. */
export function placeGlbSocketForItem(socket: THREE.Object3D, style: string): void {
  const def = socket.userData.glbSocket as GlbSocket | undefined;
  if (!def) return;
  const pos = def.center && WIDE_ADDON_STYLES.has(style) ? def.center : def.pos;
  socket.position.set(...pos);
}

/**
 * Stretches an armor model (helmet + chest + pauldrons) over the unit's upper body box. Scale is mostly
 * uniform with a partial per-axis correction so different armor proportions still cover the torso.
 */
export function fitToBox(model: THREE.Object3D, def: GlbSocket): THREE.Group {
  const holder = new THREE.Group();
  holder.add(model);
  const size = new THREE.Box3().setFromObject(holder).getSize(new THREE.Vector3());
  const [bw, bh, bd] = def.size ?? [1, 1, 1];
  const sx = bw / Math.max(size.x, 1e-4);
  const sy = bh / Math.max(size.y, 1e-4);
  const sz = bd / Math.max(size.z, 1e-4);
  const s = (sx + sy) / 2;
  const clampAxis = (v: number) => THREE.MathUtils.clamp(v, s * 0.75, s * 1.35);
  holder.scale.set(clampAxis((s + sx) / 2), clampAxis((s + sy) / 2), clampAxis(Math.max(sz, s * 0.85)));
  const center = new THREE.Box3().setFromObject(holder).getCenter(new THREE.Vector3());
  holder.position.sub(center);
  holder.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return holder;
}
