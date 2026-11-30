import * as THREE from "three";
import { UnitId } from "@cyber-bastion/shared";
import { EquipmentItem, EquipmentSlotId } from "./unitCatalog";

export interface ProceduralUnitRig {
  root: THREE.Group;
  sockets: Partial<Record<EquipmentSlotId, THREE.Group>>;
  armorMaterials: THREE.MeshStandardMaterial[];
  accentMaterials: THREE.MeshStandardMaterial[];
  update: (elapsedSec: number) => void;
}

function makeArmorMat(color = 0x1e293b): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    metalness: 0.65,
    roughness: 0.34,
  });
}

function makeDarkJointMat(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: 0x0b1120,
    metalness: 0.5,
    roughness: 0.55,
  });
}

function makeAccentMat(color = 0x22d3ee, intensity = 1.4): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: intensity,
    metalness: 0.2,
    roughness: 0.25,
  });
}

/** Builds a stylized sci-fi humanoid chassis with named equipment sockets. */
function buildHumanoidChassis(options: {
  bulk: number;
  heightScale: number;
  primaryColor: number;
  accentColor: number;
  visorShape: "wide" | "mono" | "v" | "cross";
}): {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  weaponSocket: THREE.Group;
  offhandSocket: THREE.Group;
  armorMaterials: THREE.MeshStandardMaterial[];
  accentMaterials: THREE.MeshStandardMaterial[];
} {
  const { bulk, heightScale, primaryColor, accentColor, visorShape } = options;
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const armorMat = makeArmorMat(primaryColor);
  const jointMat = makeDarkJointMat();
  const accentMat = makeAccentMat(accentColor, 1.5);

  const armorMaterials = [armorMat];
  const accentMaterials = [accentMat];

  // Legs
  for (const side of [-1, 1]) {
    const legGroup = new THREE.Group();
    legGroup.position.set(side * 0.2 * bulk, 0, 0);

    // Boot / foot
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.2 * bulk, 0.14, 0.32), armorMat);
    foot.position.set(0, 0.07, 0.04);
    foot.castShadow = true;
    legGroup.add(foot);

    // Lower leg
    const shin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085 * bulk, 0.1 * bulk, 0.45 * heightScale, 8),
      armorMat
    );
    shin.position.set(0, 0.34 * heightScale, 0);
    shin.castShadow = true;
    legGroup.add(shin);

    // Knee joint
    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.085 * bulk, 10, 8), jointMat);
    knee.position.set(0, 0.56 * heightScale, 0.03);
    legGroup.add(knee);

    // Thigh
    const thigh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.105 * bulk, 0.09 * bulk, 0.42 * heightScale, 8),
      armorMat
    );
    thigh.position.set(0, 0.78 * heightScale, 0);
    thigh.castShadow = true;
    legGroup.add(thigh);

    bodyGroup.add(legGroup);
  }

  // Pelvis
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.46 * bulk, 0.2, 0.28 * bulk), jointMat);
  pelvis.position.set(0, 0.98 * heightScale, 0);
  pelvis.castShadow = true;
  bodyGroup.add(pelvis);

  // Torso
  const torso = new THREE.Mesh(
    new THREE.BoxGeometry(0.58 * bulk, 0.58 * heightScale, 0.36 * bulk),
    armorMat
  );
  torso.position.set(0, 1.34 * heightScale, 0);
  torso.castShadow = true;
  bodyGroup.add(torso);

  // Chest core accent
  const chestCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.1 * bulk, 0), accentMat);
  chestCore.position.set(0, 1.38 * heightScale, 0.19 * bulk);
  chestCore.scale.set(1.1, 0.9, 0.45);
  bodyGroup.add(chestCore);

  // Shoulders & Arms
  const weaponSocket = new THREE.Group();
  weaponSocket.name = "socket_weapon";

  const offhandSocket = new THREE.Group();
  offhandSocket.name = "socket_offhand";

  for (const side of [-1, 1]) {
    const armRoot = new THREE.Group();
    armRoot.position.set(side * (0.37 * bulk), 1.54 * heightScale, 0);

    const pauldron = new THREE.Mesh(
      new THREE.BoxGeometry(0.24 * bulk, 0.22 * bulk, 0.3 * bulk),
      armorMat
    );
    pauldron.castShadow = true;
    armRoot.add(pauldron);

    const pauldronTrim = new THREE.Mesh(
      new THREE.BoxGeometry(0.26 * bulk, 0.04, 0.32 * bulk),
      accentMat
    );
    pauldronTrim.position.y = 0.09 * bulk;
    armRoot.add(pauldronTrim);

    const upperArm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075 * bulk, 0.068 * bulk, 0.34, 8),
      jointMat
    );
    upperArm.position.set(0, -0.22, 0);
    armRoot.add(upperArm);

    const forearm = new THREE.Mesh(
      new THREE.BoxGeometry(0.14 * bulk, 0.34, 0.15 * bulk),
      armorMat
    );
    forearm.position.set(0, -0.48, 0.12);
    forearm.rotation.x = -0.45;
    forearm.castShadow = true;
    armRoot.add(forearm);

    if (side === 1) {
      // Right hand -> Weapon socket
      weaponSocket.position.set(0, -0.58, 0.28);
      armRoot.add(weaponSocket);
    } else {
      // Left hand -> Offhand socket
      offhandSocket.position.set(-0.08, -0.5, 0.28);
      armRoot.add(offhandSocket);
    }

    bodyGroup.add(armRoot);
  }

  // Neck + Head
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.12, 8), jointMat);
  neck.position.set(0, 1.66 * heightScale, 0);
  bodyGroup.add(neck);

  const head = new THREE.Mesh(
    new THREE.BoxGeometry(0.28 * bulk, 0.3, 0.3 * bulk),
    armorMat
  );
  head.position.set(0, 1.84 * heightScale, 0);
  head.castShadow = true;
  bodyGroup.add(head);

  // Visor
  if (visorShape === "wide") {
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24 * bulk, 0.075, 0.05), accentMat);
    visor.position.set(0, 1.86 * heightScale, 0.15 * bulk);
    bodyGroup.add(visor);
  } else if (visorShape === "mono") {
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.14, 12), accentMat);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0.05, 1.86 * heightScale, 0.17 * bulk);
    bodyGroup.add(scope);
  } else if (visorShape === "v") {
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.035, 0.04), accentMat);
      eye.position.set(s * 0.06, 1.85 * heightScale, 0.155 * bulk);
      eye.rotation.z = s * 0.25;
      bodyGroup.add(eye);
    }
  } else {
    const v1 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.04), accentMat);
    v1.position.set(0, 1.86 * heightScale, 0.155 * bulk);
    const v2 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.04), accentMat);
    v2.position.set(0, 1.86 * heightScale, 0.155 * bulk);
    bodyGroup.add(v1, v2);
  }

  return { root, bodyGroup, weaponSocket, offhandSocket, armorMaterials, accentMaterials };
}

/** Builds a hovering sci-fi drone chassis for Tesla Drone. */
function buildDroneChassis(primaryColor: number, accentColor: number): ProceduralUnitRig {
  const root = new THREE.Group();
  const hoverGroup = new THREE.Group();
  hoverGroup.position.y = 1.1;
  root.add(hoverGroup);

  const armorMat = makeArmorMat(primaryColor);
  const jointMat = makeDarkJointMat();
  const accentMat = makeAccentMat(accentColor, 1.6);

  // Outer armored shell rings
  const upperHull = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 0.26, 8), armorMat);
  upperHull.position.y = 0.24;
  upperHull.castShadow = true;
  hoverGroup.add(upperHull);

  const lowerHull = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.28, 0.24, 8), armorMat);
  lowerHull.position.y = -0.24;
  lowerHull.castShadow = true;
  hoverGroup.add(lowerHull);

  // Gyro ring
  const gyroRing = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.035, 10, 32), armorMat);
  gyroRing.rotation.x = Math.PI / 2;
  hoverGroup.add(gyroRing);

  const gyroGlow = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.015, 8, 32), accentMat);
  gyroGlow.rotation.x = Math.PI / 2;
  gyroGlow.position.y = 0.03;
  hoverGroup.add(gyroGlow);

  // Thruster base
  const thruster = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.12, 10), jointMat);
  thruster.position.y = -0.4;
  hoverGroup.add(thruster);

  const thrusterGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.04, 0.18, 10), accentMat);
  thrusterGlow.position.y = -0.5;
  hoverGroup.add(thrusterGlow);

  const weaponSocket = new THREE.Group();
  weaponSocket.name = "socket_weapon";
  hoverGroup.add(weaponSocket);

  const offhandSocket = new THREE.Group();
  offhandSocket.name = "socket_offhand";
  hoverGroup.add(offhandSocket);

  return {
    root,
    sockets: {
      weapon: weaponSocket,
      offhand: offhandSocket,
    },
    armorMaterials: [armorMat],
    accentMaterials: [accentMat],
    update: (elapsedSec: number) => {
      hoverGroup.position.y = 1.12 + Math.sin(elapsedSec * 2.6) * 0.09;
      gyroRing.rotation.z = elapsedSec * 0.9;
      gyroGlow.rotation.z = -elapsedSec * 1.4;
      weaponSocket.rotation.y = Math.sin(elapsedSec * 1.2) * 0.15;
    },
  };
}

export function buildProceduralUnit(unitId: UnitId): ProceduralUnitRig {
  if (unitId === "tesla_drone") {
    return buildDroneChassis(0x172554, 0x38bdf8);
  }
  if (unitId === "aegis_sentinel") {
    return buildDroneChassis(0x0f2937, 0x2dd4bf);
  }

  const preset =
    unitId === "shield_guard"
      ? { bulk: 1.16, heightScale: 1.0, primaryColor: 0x1e293b, accentColor: 0x22d3ee, visorShape: "wide" as const }
      : unitId === "cryo_titan"
      ? { bulk: 1.24, heightScale: 1.06, primaryColor: 0x1e3a5f, accentColor: 0x67e8f9, visorShape: "v" as const }
      : unitId === "rocket_trooper"
      ? { bulk: 1.08, heightScale: 1.0, primaryColor: 0x2a1822, accentColor: 0xfb7185, visorShape: "wide" as const }
      : unitId === "rail_sniper"
      ? { bulk: 0.9, heightScale: 1.04, primaryColor: 0x1e293b, accentColor: 0x22d3ee, visorShape: "mono" as const }
      : unitId === "phantom_blade"
      ? { bulk: 0.86, heightScale: 1.0, primaryColor: 0x1e1b4b, accentColor: 0xc084fc, visorShape: "v" as const }
      : unitId === "plasma_reaper"
      ? { bulk: 0.92, heightScale: 1.02, primaryColor: 0x1f1224, accentColor: 0xf43f5e, visorShape: "v" as const }
      : { bulk: 0.96, heightScale: 0.97, primaryColor: 0x132a27, accentColor: 0x34d399, visorShape: "cross" as const };

  const built = buildHumanoidChassis(preset);

  // Reposition offhand socket to back for units whose offhand is a backpack/module
  if (
    unitId === "phantom_blade" ||
    unitId === "plasma_reaper" ||
    unitId === "field_medic" ||
    unitId === "rail_sniper" ||
    unitId === "rocket_trooper"
  ) {
    built.offhandSocket.parent?.remove(built.offhandSocket);
    built.offhandSocket.position.set(0, 1.42 * preset.heightScale, -0.26 * preset.bulk);
    built.bodyGroup.add(built.offhandSocket);
  }

  return {
    root: built.root,
    sockets: {
      weapon: built.weaponSocket,
      offhand: built.offhandSocket,
    },
    armorMaterials: built.armorMaterials,
    accentMaterials: built.accentMaterials,
    update: (elapsedSec: number) => {
      built.bodyGroup.position.y = Math.sin(elapsedSec * 2.1) * 0.025;
    },
  };
}

/** Builds a procedural 3D equipment attachment mesh for a given EquipmentItem. */
export function buildProceduralEquipment(item: EquipmentItem): THREE.Group {
  const g = new THREE.Group();
  const baseMat = makeArmorMat(item.primaryColor);
  const darkMat = makeDarkJointMat();
  const glowMat = makeAccentMat(item.accentColor, 1.6);
  const holoMat = new THREE.MeshStandardMaterial({
    color: item.accentColor,
    emissive: item.accentColor,
    emissiveIntensity: 1.1,
    transparent: true,
    opacity: 0.42,
    roughness: 0.1,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });

  switch (item.style) {
    // --- SHIELDS ---
    case "hex_shield": {
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.42, 0.08, 6), baseMat);
      plate.rotation.x = Math.PI / 2;
      plate.scale.set(0.88, 1, 1.25);
      plate.castShadow = true;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.028, 8, 6), glowMat);
      rim.scale.set(0.88, 1.25, 1);
      rim.position.z = 0.03;
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), glowMat);
      core.position.z = 0.06;
      g.add(plate, rim, core);
      g.position.set(-0.14, 0.02, 0.18);
      g.rotation.y = -0.35;
      break;
    }
    case "plasma_shield": {
      const emitter = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.34, 0.1), baseMat);
      const field = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.18, 0.04), holoMat);
      field.position.z = 0.06;
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.05, 0.07), glowMat);
      topBar.position.set(0, 0.59, 0.06);
      const botBar = topBar.clone();
      botBar.position.y = -0.59;
      g.add(emitter, field, topBar, botBar);
      g.position.set(-0.16, 0.04, 0.22);
      g.rotation.y = -0.32;
      break;
    }
    case "tower_shield": {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.32, 0.12), baseMat);
      body.castShadow = true;
      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.26, 0.15), darkMat);
      upper.position.y = 0.42;
      const chevron1 = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.06, 0.15), glowMat);
      chevron1.position.y = 0.12;
      const chevron2 = chevron1.clone();
      chevron2.position.y = -0.18;
      const visorSlot = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.07, 0.16), glowMat);
      visorSlot.position.y = 0.42;
      g.add(body, upper, chevron1, chevron2, visorSlot);
      g.position.set(-0.18, -0.04, 0.2);
      g.rotation.y = -0.35;
      break;
    }

    // --- MELEE WEAPONS ---
    case "baton": {
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.36, 8), darkMat);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.52, 8), baseMat);
      shaft.position.y = 0.4;
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.22, 8), glowMat);
      tip.position.y = 0.65;
      g.add(handle, shaft, tip);
      g.rotation.x = Math.PI / 2.6;
      break;
    }
    case "lance": {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 1.45, 8), baseMat);
      pole.position.y = 0.4;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.45, 6), glowMat);
      tip.position.y = 1.28;
      const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.06, 0.12, 6), darkMat);
      guard.position.y = 0.98;
      g.add(pole, tip, guard);
      g.rotation.x = Math.PI / 2.8;
      break;
    }
    case "hammer": {
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 1.1, 8), darkMat);
      handle.position.y = 0.35;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 0.48), baseMat);
      head.position.y = 0.9;
      head.castShadow = true;
      const face1 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.05), glowMat);
      face1.position.set(0, 0.9, 0.25);
      const face2 = face1.clone();
      face2.position.z = -0.25;
      g.add(handle, head, face1, face2);
      g.rotation.x = Math.PI / 2.7;
      break;
    }

    // --- SNIPER RIFLES ---
    case "railgun":
    case "cryo_rifle":
    case "heavy_sniper": {
      const len = item.style === "heavy_sniper" ? 1.55 : item.style === "cryo_rifle" ? 1.4 : 1.35;
      const thick = item.style === "heavy_sniper" ? 0.12 : 0.085;
      const stock = new THREE.Mesh(new THREE.BoxGeometry(thick, 0.16, 0.42), darkMat);
      stock.position.z = -0.18;
      const receiver = new THREE.Mesh(new THREE.BoxGeometry(thick * 1.15, 0.18, 0.55), baseMat);
      receiver.position.z = 0.22;
      const railTop = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.045, len * 0.68), baseMat);
      railTop.position.set(0, 0.05, 0.72);
      const railBot = railTop.clone();
      railBot.position.y = -0.04;
      const energyCore = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, len * 0.64), glowMat);
      energyCore.position.set(0, 0.005, 0.72);
      const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.3, 10), darkMat);
      scope.rotation.x = Math.PI / 2;
      scope.position.set(0, 0.15, 0.28);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 10), glowMat);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(0, 0.15, 0.43);
      g.add(stock, receiver, railTop, railBot, energyCore, scope, lens);
      g.position.set(-0.04, 0.05, 0.12);
      g.rotation.y = -0.12;
      break;
    }

    // --- ASSASSIN BLADES ---
    case "dual_katana":
    case "mantis":
    case "void_blades": {
      const bladeLen = item.style === "dual_katana" ? 1.05 : item.style === "mantis" ? 0.85 : 0.72;
      const bladeWidth = item.style === "void_blades" ? 0.09 : 0.045;
      const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.03, 0.24, 8), darkMat);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.02, bladeLen, bladeWidth), baseMat);
      blade.position.y = bladeLen * 0.5 + 0.1;
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.026, bladeLen * 0.96, 0.018), glowMat);
      edge.position.set(0, bladeLen * 0.5 + 0.1, bladeWidth * 0.5);
      g.add(hilt, blade, edge);
      if (item.style === "mantis") {
        const subBlade = blade.clone();
        subBlade.scale.set(1, 0.65, 0.8);
        subBlade.position.set(0, 0.42, -0.07);
        subBlade.rotation.x = -0.2;
        g.add(subBlade);
      }
      g.rotation.x = Math.PI / 2.2;
      break;
    }

    // --- MEDIC WEAPONS ---
    case "emitter":
    case "repair_gun": {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.18, 0.56), baseMat);
      body.position.z = 0.22;
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.05, 0.2, 10), darkMat);
      nozzle.rotation.x = Math.PI / 2;
      nozzle.position.z = 0.54;
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), glowMat);
      core.position.z = 0.62;
      g.add(body, nozzle, core);
      break;
    }
    case "med_staff": {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.5, 8), baseMat);
      pole.position.y = 0.45;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.028, 8, 16), glowMat);
      ring.position.y = 1.25;
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), glowMat);
      orb.position.y = 1.25;
      g.add(pole, ring, orb);
      g.rotation.x = Math.PI / 4;
      break;
    }

    // --- BACKPACKS & MODULES ---
    case "sensor_fin":
    case "shoulder_shield": {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 0.18), baseMat);
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.65, 0.22), baseMat);
      fin.position.set(0.16, 0.35, -0.04);
      fin.rotation.z = -0.18;
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.58, 0.04), glowMat);
      trim.position.set(0.16, 0.35, -0.15);
      trim.rotation.z = -0.18;
      g.add(pod, fin, trim);
      break;
    }
    case "spotter_pod": {
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.16), darkMat);
      const drone = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), baseMat);
      drone.position.set(0.36, 0.52, 0.06);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), glowMat);
      eye.position.set(0.36, 0.52, 0.18);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.016, 8, 20), glowMat);
      halo.rotation.x = Math.PI / 2;
      halo.position.set(0.36, 0.52, 0.06);
      g.add(pack, drone, eye, halo);
      break;
    }
    case "phase_pack":
    case "thrusters": {
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.42, 0.18), baseMat);
      g.add(pack);
      for (const s of [-1, 1]) {
        const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.24, 8), darkMat);
        nozzle.position.set(s * 0.16, -0.18, -0.05);
        nozzle.rotation.z = s * 0.2;
        const flame = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.26, 8), glowMat);
        flame.rotation.x = Math.PI;
        flame.position.set(s * 0.18, -0.36, -0.05);
        g.add(nozzle, flame);
      }
      break;
    }
    case "holo_wings": {
      const hub = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.3, 0.14), baseMat);
      g.add(hub);
      for (const s of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.26, 0.025), holoMat);
        wing.position.set(s * 0.48, 0.16, -0.08);
        wing.rotation.z = s * 0.38;
        wing.rotation.y = -s * 0.28;
        const spar = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.035, 0.04), glowMat);
        spar.position.set(s * 0.48, 0.27, -0.08);
        spar.rotation.z = s * 0.38;
        spar.rotation.y = -s * 0.28;
        g.add(wing, spar);
      }
      break;
    }
    case "med_pack":
    case "shield_emitter": {
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.48, 0.22), baseMat);
      const tankL = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.38, 10), glowMat);
      tankL.position.set(-0.11, 0, -0.1);
      const tankR = tankL.clone();
      tankR.position.x = 0.11;
      g.add(pack, tankL, tankR);
      break;
    }

    // --- TESLA DRONE ATTACHMENTS ---
    case "twin_coils": {
      for (const s of [-1, 1]) {
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.65, 8), baseMat);
        mast.position.set(s * 0.42, 0.42, 0);
        mast.rotation.z = -s * 0.22;
        const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.022, 8, 16), glowMat);
        ring1.rotation.x = Math.PI / 2;
        ring1.position.set(s * 0.48, 0.62, 0);
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), glowMat);
        orb.position.set(s * 0.5, 0.78, 0);
        g.add(mast, ring1, orb);
      }
      break;
    }
    case "arc_ring": {
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.04, 10, 28), baseMat);
      halo.position.y = 0.52;
      halo.rotation.x = Math.PI / 2;
      const glowHalo = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.02, 8, 28), glowMat);
      glowHalo.position.y = 0.56;
      glowHalo.rotation.x = Math.PI / 2;
      g.add(halo, glowHalo);
      break;
    }
    case "emp_spire": {
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.85, 6), baseMat);
      spire.position.y = 0.72;
      for (let i = 0; i < 3; i++) {
        const coil = new THREE.Mesh(new THREE.TorusGeometry(0.24 - i * 0.05, 0.022, 8, 18), glowMat);
        coil.rotation.x = Math.PI / 2;
        coil.position.y = 0.48 + i * 0.18;
        g.add(coil);
      }
      g.add(spire);
      break;
    }
    case "core_sphere": {
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 18, 14), glowMat);
      g.add(orb);
      break;
    }
    case "core_octa": {
      const octa = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), glowMat);
      g.add(octa);
      break;
    }
    case "core_crystal": {
      const crystal = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.62, 6), glowMat);
      crystal.position.y = 0.08;
      const lower = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.34, 6), glowMat);
      lower.rotation.x = Math.PI;
      lower.position.y = -0.35;
      g.add(crystal, lower);
      break;
    }
    default: {
      const fallback = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), glowMat);
      g.add(fallback);
    }
  }

  return g;
}
