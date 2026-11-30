import * as THREE from "three";

/**
 * Explicit placement of Meshy item models on bare unit chassis.
 *
 * Every item GLB comes in its own arbitrary orientation, so each one gets a hand-written entry: which native
 * direction is its "tip" (muzzle, blade point, shield face, body side of a backpack) and where that direction
 * must point in the socket frame (unit faces +z, up is +y, right hand at +x), its absolute size and how it is
 * anchored to the socket (grip point in the hand, back plate against the torso, bottom on a mount...).
 */
type V3 = [number, number, number];

export interface ItemPlacement {
  /** Native direction of the item's tip/front and where it must point (socket frame) */
  tip: [V3, V3];
  /** Optional second native direction (usually "up") to fix the roll around the tip axis */
  up?: [V3, V3];
  /** Longest dimension in world units after placement */
  len: number;
  /**
   * - grip: the point at `grip` (0 = butt, 1 = tip) along the tip axis sits on the socket
   * - back: the model's +z face sits on the socket (backpacks)
   * - bottom: the model's lowest point sits on the socket (top mounts)
   * - center: the bounding box center sits on the socket
   */
  anchor: "grip" | "back" | "bottom" | "center";
  grip?: number;
  /** Extra offset of the anchor from the socket */
  off?: V3;
  /** The model holds two separate weapons: split them and put one in each hand */
  pair?: boolean;
  /**
   * For pairs fused into one mesh: split by the plane through the center with this normal (native space,
   * positive side = right hand); triangles above `sharedAbove` along `sharedAxis` (e.g. a common blade
   * cluster) go to both halves. Coordinates are normalized to the native bounding box (-0.5..0.5).
   */
  split?: { normal: V3; sharedAxis?: V3; sharedAbove?: number };
  /** Point of the native model (normalized bbox coords, -0.5..0.5) that sits on the socket, e.g. a pistol grip */
  gripPoint?: V3;
}

const Z: V3 = [0, 0, 1];
const Y: V3 = [0, 1, 0];
const NX: V3 = [-1, 0, 0];
const PX: V3 = [1, 0, 0];
const NY: V3 = [0, -1, 0];
const NZ: V3 = [0, 0, -1];

// Target directions in the socket frame
const GUN: V3 = [0, 0, 1];
const MELEE: V3 = [0, 0.6, 1];
const POLE: V3 = [0, 1, 0.3];
const SHIELD_FACE: V3 = [-0.55, 0, 1];

/** Gun held by its pistol grip (`gripPoint` measured on the native model) */
const gun = (tipNative: V3, len: number, gripPoint: V3): ItemPlacement => ({
  tip: [tipNative, GUN], up: [Y, Y], len, anchor: "grip", gripPoint, off: [0, -0.04, 0],
});
/** `strikeNative`: native direction the striking face/edge points to; it is turned into the swing (down-forward) */
const melee = (tipNative: V3, len: number, strikeNative?: V3): ItemPlacement => ({
  tip: [tipNative, MELEE], up: strikeNative ? [strikeNative, [0, -1, 0.6]] : undefined, len, anchor: "grip", grip: 0.12,
});
const pole = (tipNative: V3, len: number, grip = 0.38): ItemPlacement => ({
  tip: [tipNative, POLE], len, anchor: "grip", grip,
});
const shield = (faceNative: V3, upNative: V3, len: number): ItemPlacement => ({
  tip: [faceNative, SHIELD_FACE], up: [upNative, Y], len, anchor: "center", off: [-0.12, 0.12, 0.16],
});
/** Backpack: native body-facing side → +z (towards the torso) */
const back = (bodyNative: V3, len: number, upNative: V3 = Y, off?: V3): ItemPlacement => ({
  tip: [bodyNative, Z], up: [upNative, Y], len, anchor: "back", off,
});
const hover = (len: number, off: V3, faceNative: V3 = Z): ItemPlacement => ({
  tip: [faceNative, Z], up: [Y, Y], len, anchor: "center", off,
});

export const ITEM_PLACEMENTS: Record<string, ItemPlacement> = {
  // --- shield_guard ---
  aegis_std: shield(Z, Y, 1.0),
  plasma_wall: shield(Z, Y, 1.0),
  titan_tower: shield(Z, Y, 1.2),
  shock_baton: melee(PX, 0.75),
  plasma_lance: pole(Y, 1.85, 0.35),
  kinetic_hammer: melee(Y, 0.9, PX),

  // --- rail_sniper ---
  mk1_railgun: gun(NX, 1.3, [0.1, -0.28, 0]),
  cryo_lance: gun(NX, 1.3, [0.13, -0.28, 0]),
  plasma_cannon: gun(NX, 1.35, [0.26, -0.32, 0]),
  holo_visor: back(Z, 0.55),
  target_drone: hover(0.34, [0.5, 0.55, 0.05]),
  stealth_fin: back(NY, 0.75, NZ),

  // --- phantom_blade ---
  cyber_katana: { tip: [Y, MELEE], len: 1.0, anchor: "grip", grip: 0.1, pair: true },
  mantis_blades: { tip: [NX, [0, -0.35, 1]], up: [Y, Y], len: 0.8, anchor: "grip", grip: 0.2 },
  void_daggers: { tip: [Y, MELEE], len: 0.6, anchor: "grip", grip: 0.12, pair: true },
  phase_pack: back(Z, 0.7),
  holo_wings: back(Z, 1.25),
  blink_thrusters: { tip: [PX, NY], up: [Z, PX], len: 0.62, anchor: "back" },

  // --- field_medic (walker: front mount + top mount) ---
  nanite_beam: gun(NX, 0.75, [0.12, -0.3, 0]),
  cryo_repair: gun(NX, 0.75, [0.2, -0.35, 0]),
  pulse_staff: { tip: [Y, Y], len: 1.0, anchor: "bottom", off: [0, -0.1, -0.15] },
  med_pack: { tip: [Y, Y], up: [NZ, Z], len: 0.6, anchor: "bottom", off: [0, -0.45, -0.05] },
  bio_drone: hover(0.38, [0, 0.05, 0]),
  shield_gen: { tip: [Y, Y], len: 0.55, anchor: "bottom", off: [0, -0.45, -0.05] },

  // --- tesla_drone (side mounts at ±x) ---
  twin_arc: { tip: [NX, Z], up: [Y, Y], len: 0.7, anchor: "center" },
  overcharge_ring: { tip: [Z, Y], len: 2.25, anchor: "center", off: [-1.15, -0.62, 0] },
  emp_spire: { tip: [Y, Y], len: 0.9, anchor: "center", off: [0, 0.15, 0] },
  plasma_core: hover(0.55, [-0.25, 0, 0]),
  quantum_orb: hover(0.6, [-0.28, 0, 0]),
  cryo_core: hover(0.55, [-0.25, 0, 0]),

  // --- rocket_trooper ---
  rocket_launcher: gun(NX, 1.15, [0.14, -0.3, 0]),
  // Shoulder pod over the right shoulder, tubes forward
  salvo_pod: { tip: [PX, Z], up: [Y, Y], len: 0.55, anchor: "center", off: [-0.1, 0.72, -0.12] },
  nuke_launcher: gun(NX, 1.3, [0.22, -0.3, 0]),
  std_pack: back(NZ, 0.68),
  ammo_pack: back(NZ, 0.7),
  radar_pod: back(Z, 0.6),

  // --- cryo_titan ---
  std_ice_shield: shield(Y, NZ, 1.05),
  frost_buckler: shield(Z, Y, 1.05),
  ice_aegis: shield(Z, Y, 1.2),
  std_ice_mace: melee(Y, 0.85, PX),
  // Axe raised for a chop: handle up-forward, edge facing the enemy
  cryo_hammer: { tip: [Y, [0, 1, 0.5]], up: [NX, [0, -0.5, 1]], len: 0.9, anchor: "grip", grip: 0.12 },
  glacier_maul: melee(PX, 1.15, Z),

  // --- plasma_reaper ---
  twin_scythes: { tip: [Y, MELEE], len: 1.05, anchor: "grip", grip: 0.1, pair: true },
  reaper_halberd: pole(NX, 1.85),
  crimson_glaive: pole(PX, 1.6, 0.5),
  dash_wings: back(Z, 0.95),
  stealth_shroud: back(Z, 0.8),
  vortex_thrusters: { tip: [Z, NY], up: [Y, NZ], len: 0.68, anchor: "back" },

  // --- aegis_sentinel (front mount + top mount) ---
  bastion_projector: hover(0.8, [0, 0, 0]),
  aegis_ring: hover(0.8, [0, 0, 0]),
  orbital_beacon: { tip: [Y, Y], len: 0.85, anchor: "bottom", off: [0, -0.2, 0] },
  sentinel_core: hover(0.6, [0, 0.1, 0]),
  nanite_matrix: hover(0.6, [0, 0.1, 0]),
  reactor_halo: hover(0.65, [0, 0.1, 0]),
};

const v = (a: V3) => new THREE.Vector3(...a).normalize();

/** Rotation that maps native direction `a` onto target `A` (and, if given, `b` as close as possible onto `B`). */
function orientation(p: ItemPlacement, tipNative?: THREE.Vector3): THREE.Quaternion {
  const a = tipNative ?? v(p.tip[0]);
  const A = v(p.tip[1]);
  if (!p.up) return new THREE.Quaternion().setFromUnitVectors(a, A);
  const frame = (x: THREE.Vector3, y0: THREE.Vector3) => {
    const y = y0.clone().sub(x.clone().multiplyScalar(y0.dot(x))).normalize();
    const z = new THREE.Vector3().crossVectors(x, y);
    return new THREE.Matrix4().makeBasis(x, y, z);
  };
  const n = frame(a, v(p.up[0]));
  const t = frame(A, v(p.up[1]));
  const m = t.multiply(n.transpose());
  return new THREE.Quaternion().setFromRotationMatrix(m);
}

/** Main axis of a (split) weapon half: principal component of its vertices, pointing to +y (blade up). */
function principalAxis(obj: THREE.Object3D): THREE.Vector3 {
  const pts: THREE.Vector3[] = [];
  obj.updateMatrixWorld(true);
  obj.traverse((c) => {
    if (!(c instanceof THREE.Mesh)) return;
    const pos = c.geometry.attributes.position;
    const idx = c.geometry.index;
    const n = idx ? idx.count : pos.count;
    for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 1500))) {
      pts.push(new THREE.Vector3().fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(c.matrixWorld));
    }
  });
  const mean = pts.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(Math.max(pts.length, 1));
  const cov = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (const p of pts) {
    const d = [p.x - mean.x, p.y - mean.y, p.z - mean.z];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) cov[i * 3 + j] += d[i] * d[j];
  }
  let axis = new THREE.Vector3(1, 1, 0.1).normalize();
  for (let k = 0; k < 30; k++) {
    axis = new THREE.Vector3(
      cov[0] * axis.x + cov[1] * axis.y + cov[2] * axis.z,
      cov[3] * axis.x + cov[4] * axis.y + cov[5] * axis.z,
      cov[6] * axis.x + cov[7] * axis.y + cov[8] * axis.z,
    ).normalize();
  }
  return axis.y < 0 ? axis.negate() : axis;
}

/** Orients, scales and anchors an item model to the socket according to its placement entry. */
export function placeItem(model: THREE.Object3D, p: ItemPlacement, tipNative?: THREE.Vector3): THREE.Group {
  const aligner = new THREE.Group();
  aligner.add(model);
  let marker: THREE.Object3D | null = null;
  if (p.gripPoint) {
    const nb = new THREE.Box3().setFromObject(model);
    const nSize = nb.getSize(new THREE.Vector3());
    marker = new THREE.Object3D();
    marker.position.copy(nb.getCenter(new THREE.Vector3())).add(new THREE.Vector3(...p.gripPoint).multiply(nSize));
    aligner.add(marker);
  }
  aligner.quaternion.copy(orientation(p, tipNative));

  const holder = new THREE.Group();
  holder.add(aligner);
  const size = new THREE.Box3().setFromObject(holder).getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z);
  if (maxDim > 1e-6) holder.scale.setScalar(p.len / maxDim);

  const outer = new THREE.Group();
  outer.add(holder);
  const box = new THREE.Box3().setFromObject(outer);
  const center = box.getCenter(new THREE.Vector3());
  const ext = box.getSize(new THREE.Vector3());
  const anchor = center.clone();
  if (marker) {
    outer.updateMatrixWorld(true);
    anchor.copy(marker.getWorldPosition(new THREE.Vector3()));
  } else if (p.anchor === "grip") {
    const dir = v(p.tip[1]);
    const along = Math.abs(dir.x) * ext.x + Math.abs(dir.y) * ext.y + Math.abs(dir.z) * ext.z;
    anchor.sub(dir.multiplyScalar(along * (0.5 - (p.grip ?? 0.3))));
  } else if (p.anchor === "back") {
    anchor.z = box.max.z;
  } else if (p.anchor === "bottom") {
    anchor.y = box.min.y;
  }
  holder.position.sub(anchor);
  if (p.off) holder.position.add(new THREE.Vector3(...p.off));

  outer.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return outer;
}

/**
 * Splits a model that holds two separate weapons (e.g. crossed katanas) into its two largest connected
 * pieces. Returns [right, left] by native x, or null if the model isn't made of two pieces.
 */
export function splitPair(model: THREE.Object3D): [THREE.Object3D, THREE.Object3D] | null {
  let mesh: THREE.Mesh | null = null;
  model.updateMatrixWorld(true);
  model.traverse((c) => {
    if (!mesh && c instanceof THREE.Mesh) mesh = c;
  });
  if (!mesh) return null;
  const m = mesh as THREE.Mesh;
  const geo = m.geometry;
  const pos = geo.attributes.position;
  const idx = geo.index;
  if (!idx) return null;

  // Union-find over welded vertex positions
  const weld = new Map<string, number>();
  const canon = new Int32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const k = `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`;
    let c = weld.get(k);
    if (c === undefined) {
      c = i;
      weld.set(k, i);
    }
    canon[i] = c;
  }
  const parent = Int32Array.from({ length: pos.count }, (_, i) => i);
  const find = (a: number): number => {
    while (parent[a] !== a) {
      parent[a] = parent[parent[a]];
      a = parent[a];
    }
    return a;
  };
  for (let t = 0; t < idx.count; t += 3) {
    const a = find(canon[idx.getX(t)]);
    parent[find(canon[idx.getX(t + 1)])] = a;
    parent[find(canon[idx.getX(t + 2)])] = a;
  }
  const groups = new Map<number, number[]>();
  for (let t = 0; t < idx.count; t += 3) {
    const r = find(canon[idx.getX(t)]);
    let g = groups.get(r);
    if (!g) groups.set(r, (g = []));
    g.push(idx.getX(t), idx.getX(t + 1), idx.getX(t + 2));
  }
  const parts = [...groups.values()].sort((a, b) => b.length - a.length);
  if (parts.length < 2 || parts[1].length < parts[0].length * 0.3) return null;

  const pieces = parts.slice(0, 2).map((indices) => {
    const g = geo.clone();
    g.setIndex(indices);
    const piece = new THREE.Mesh(g, m.material);
    piece.applyMatrix4(m.matrixWorld);
    const wrap = new THREE.Group();
    wrap.add(piece);
    return wrap;
  });
  const cx = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()).x;
  return cx(pieces[0]) >= cx(pieces[1]) ? [pieces[0], pieces[1]] : [pieces[1], pieces[0]];
}

/** Splits a fused pair by a plane (see ItemPlacement.split). Returns [right (positive side), left]. */
export function splitByPlane(model: THREE.Object3D, split: NonNullable<ItemPlacement["split"]>): [THREE.Object3D, THREE.Object3D] | null {
  let mesh: THREE.Mesh | null = null;
  model.updateMatrixWorld(true);
  model.traverse((c) => {
    if (!mesh && c instanceof THREE.Mesh) mesh = c;
  });
  if (!mesh) return null;
  const m = mesh as THREE.Mesh;
  const geo = m.geometry;
  const pos = geo.attributes.position;
  const idx = geo.index;
  if (!idx) return null;
  const box = new THREE.Box3().setFromObject(model);
  const c = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const n = v(split.normal);
  const sAxis = split.sharedAxis ? v(split.sharedAxis) : null;
  const plus: number[] = [];
  const minus: number[] = [];
  const p = new THREE.Vector3();
  for (let t = 0; t < idx.count; t += 3) {
    p.set(0, 0, 0);
    for (let j = 0; j < 3; j++) p.add(new THREE.Vector3().fromBufferAttribute(pos, idx.getX(t + j)).applyMatrix4(m.matrixWorld));
    p.divideScalar(3).sub(c).divide(size);
    const tri = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
    if (sAxis && p.dot(sAxis) > (split.sharedAbove ?? 0)) {
      plus.push(...tri);
      minus.push(...tri);
    } else if (p.dot(n) >= 0) plus.push(...tri);
    else minus.push(...tri);
  }
  if (!plus.length || !minus.length) return null;
  const make = (indices: number[]) => {
    const g = geo.clone();
    g.setIndex(indices);
    const piece = new THREE.Mesh(g, m.material);
    piece.applyMatrix4(m.matrixWorld);
    const wrap = new THREE.Group();
    wrap.add(piece);
    return wrap;
  };
  return [make(plus), make(minus)];
}

export { principalAxis };
