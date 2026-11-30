import * as THREE from "three";
import { ModuleId } from "@cyber-bastion/shared";
import { ModuleEquipmentItem, ModuleSlotId } from "./moduleCatalog";

export interface ProceduralModuleRig {
  root: THREE.Group;
  sockets: Partial<Record<ModuleSlotId, THREE.Group>>;
  armorMaterials: THREE.MeshStandardMaterial[];
  accentMaterials: THREE.MeshStandardMaterial[];
  update: (elapsedSec: number) => void;
}

function makeHullMat(color = 0x1e293b): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    metalness: 0.65,
    roughness: 0.35,
  });
}

function makeDarkMat(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: 0x0b1120,
    metalness: 0.5,
    roughness: 0.55,
  });
}

function makeGlowMat(color = 0x22d3ee, intensity = 1.5): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: intensity,
    metalness: 0.2,
    roughness: 0.25,
  });
}

/** Builds a procedural 3D sci-fi base building for each ModuleId with named equipment sockets. */
export function buildProceduralModule(moduleId: ModuleId): ProceduralModuleRig {
  const root = new THREE.Group();
  const hullMat = makeHullMat(0x1e293b);
  const darkMat = makeDarkMat();
  const glowMat = makeGlowMat(0x22d3ee, 1.5);

  const coreSocket = new THREE.Group();
  coreSocket.name = "socket_core";

  const addonSocket = new THREE.Group();
  addonSocket.name = "socket_addon";

  let animateExtra: ((t: number) => void) | null = null;

  switch (moduleId) {
    case "energy_core": {
      // Octagonal generator base + 4 vertical containment pillars
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.98, 0.34, 8), hullMat);
      base.position.y = 0.17;
      base.castShadow = true;
      base.receiveShadow = true;
      root.add(base);

      const trim = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.025, 8, 24), glowMat);
      trim.rotation.x = Math.PI / 2;
      trim.position.y = 0.35;
      root.add(trim);

      for (let i = 0; i < 4; i++) {
        const angle = (i * Math.PI) / 2 + Math.PI / 4;
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.15, 0.16), hullMat);
        pillar.position.set(Math.cos(angle) * 0.62, 0.85, Math.sin(angle) * 0.62);
        pillar.rotation.y = -angle;
        pillar.castShadow = true;
        root.add(pillar);
      }

      const capRing = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.06, 8, 8), darkMat);
      capRing.rotation.x = Math.PI / 2;
      capRing.position.y = 1.42;
      root.add(capRing);

      coreSocket.position.set(0, 0.92, 0);
      addonSocket.position.set(0, 1.46, 0);
      root.add(coreSocket, addonSocket);

      animateExtra = (t) => {
        coreSocket.rotation.y = t * 0.8;
        coreSocket.position.y = 0.92 + Math.sin(t * 2.2) * 0.05;
      };
      break;
    }

    case "alloy_smelter": {
      // Heavy industrial foundry block + side intake pipes
      const foundation = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.32, 1.3), hullMat);
      foundation.position.y = 0.16;
      foundation.castShadow = true;
      root.add(foundation);

      const furnaceBody = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.82, 0.96), hullMat);
      furnaceBody.position.set(0, 0.72, 0);
      furnaceBody.castShadow = true;
      root.add(furnaceBody);

      // Glowing molten vent slit on front
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.18, 0.06), glowMat);
      slit.position.set(0, 0.68, 0.49);
      root.add(slit);

      // Side conveyor chute
      const chute = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.24, 0.5), darkMat);
      chute.position.set(0.76, 0.44, 0);
      root.add(chute);

      coreSocket.position.set(0, 1.15, 0);
      addonSocket.position.set(0, 1.16, -0.18);
      root.add(coreSocket, addonSocket);

      animateExtra = (t) => {
        coreSocket.rotation.y = Math.sin(t * 0.9) * 0.15;
      };
      break;
    }

    case "assembly_line": {
      // Factory platform + conveyor belt + rollers
      const deck = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.24, 1.15), hullMat);
      deck.position.y = 0.12;
      deck.castShadow = true;
      root.add(deck);

      const belt = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.12, 0.56), darkMat);
      belt.position.set(0, 0.3, 0.14);
      root.add(belt);

      const rail1 = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.04, 0.05), glowMat);
      rail1.position.set(0, 0.37, 0.43);
      const rail2 = rail1.clone();
      rail2.position.z = -0.15;
      root.add(rail1, rail2);

      // Moving crate on belt
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.24), hullMat);
      crate.position.set(-0.5, 0.47, 0.14);
      crate.castShadow = true;
      root.add(crate);

      const controlBlock = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 0.36), hullMat);
      controlBlock.position.set(-0.46, 0.55, -0.34);
      controlBlock.castShadow = true;
      root.add(controlBlock);

      coreSocket.position.set(0.25, 0.46, -0.26);
      addonSocket.position.set(0, 0.34, 0.14);
      root.add(coreSocket, addonSocket);

      animateExtra = (t) => {
        const cycle = ((t * 0.45) % 1.1) - 0.55;
        crate.position.x = cycle;
        coreSocket.rotation.y = Math.sin(t * 1.8) * 0.35;
      };
      break;
    }

    case "chip_lab": {
      // Clean high-tech hexagonal lab building
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.0, 0.28, 6), hullMat);
      base.position.y = 0.14;
      base.castShadow = true;
      root.add(base);

      const labBody = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.8, 0.72, 6), hullMat);
      labBody.position.y = 0.64;
      labBody.castShadow = true;
      root.add(labBody);

      const windowBand = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.16, 6), glowMat);
      windowBand.position.y = 0.72;
      root.add(windowBand);

      const roofPad = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.66, 0.14, 6), darkMat);
      roofPad.position.y = 1.07;
      root.add(roofPad);

      coreSocket.position.set(0, 1.38, 0);
      addonSocket.position.set(0.36, 1.12, -0.22);
      root.add(coreSocket, addonSocket);

      animateExtra = (t) => {
        coreSocket.rotation.y = t * 0.7;
        coreSocket.position.y = 1.38 + Math.sin(t * 2.4) * 0.05;
      };
      break;
    }

    case "drone_dock": {
      // Landing pad with glowing H-ring + control tower
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 1.06, 0.22, 8), hullMat);
      pad.position.y = 0.11;
      pad.castShadow = true;
      root.add(pad);

      const padRing = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.028, 8, 32), glowMat);
      padRing.rotation.x = Math.PI / 2;
      padRing.position.y = 0.23;
      root.add(padRing);

      const tower = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.92, 0.36), hullMat);
      tower.position.set(-0.64, 0.56, -0.44);
      tower.castShadow = true;
      root.add(tower);

      const towerLight = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.1, 0.38), glowMat);
      towerLight.position.set(-0.64, 0.88, -0.44);
      root.add(towerLight);

      coreSocket.position.set(0.06, 0.85, 0.05);
      addonSocket.position.set(-0.64, 1.04, -0.44);
      root.add(coreSocket, addonSocket);

      animateExtra = (t) => {
        coreSocket.position.y = 0.85 + Math.sin(t * 2.8) * 0.08;
        coreSocket.rotation.y = Math.sin(t * 0.8) * 0.25;
      };
      break;
    }

    case "quantum_reactor": {
      // Stepped sci-fi reactor plinth + 3 angled stabilizer pylons
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 1.04, 0.34, 6), hullMat);
      plinth.position.y = 0.17;
      plinth.castShadow = true;
      root.add(plinth);

      const innerPlinth = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.68, 0.24, 6), darkMat);
      innerPlinth.position.y = 0.44;
      root.add(innerPlinth);

      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3;
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.1, 0.26), hullMat);
        pylon.position.set(Math.cos(a) * 0.68, 0.78, Math.sin(a) * 0.68);
        pylon.rotation.y = -a;
        pylon.rotation.z = 0.22;
        pylon.castShadow = true;
        root.add(pylon);

        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.9, 0.08), glowMat);
        strip.position.set(Math.cos(a) * 0.58, 0.78, Math.sin(a) * 0.58);
        strip.rotation.y = -a;
        strip.rotation.z = 0.22;
        root.add(strip);
      }

      coreSocket.position.set(0, 1.12, 0);
      addonSocket.position.set(0, 1.12, 0);
      root.add(coreSocket, addonSocket);

      animateExtra = (t) => {
        coreSocket.rotation.y = t * 1.1;
        coreSocket.position.y = 1.12 + Math.sin(t * 2.3) * 0.06;
        addonSocket.rotation.y = -t * 0.65;
      };
      break;
    }

    case "ore_quarry": {
      const deck = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.26, 1.3), hullMat);
      deck.position.y = 0.13;
      deck.castShadow = true;
      root.add(deck);

      const pit = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.34, 0.2, 8), darkMat);
      pit.position.set(-0.18, 0.24, 0.12);
      root.add(pit);

      const hopper = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.66, 0.56), hullMat);
      hopper.position.set(0.45, 0.56, -0.22);
      hopper.castShadow = true;
      root.add(hopper);

      coreSocket.position.set(-0.18, 0.62, 0.12);
      addonSocket.position.set(0.45, 0.92, -0.22);
      root.add(coreSocket, addonSocket);

      animateExtra = (t) => {
        coreSocket.rotation.y = Math.sin(t * 1.5) * 0.35;
      };
      break;
    }

    case "arsenal_workshop": {
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.28, 1.25), hullMat);
      base.position.y = 0.14;
      base.castShadow = true;
      root.add(base);

      const bunker = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.62, 0.86), hullMat);
      bunker.position.set(0, 0.56, -0.06);
      bunker.castShadow = true;
      root.add(bunker);

      const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.08, 0.06), glowMat);
      stripe.position.set(0, 0.62, 0.38);
      root.add(stripe);

      coreSocket.position.set(0.1, 0.94, 0.1);
      addonSocket.position.set(0, 0.88, -0.06);
      root.add(coreSocket, addonSocket);

      animateExtra = (t) => {
        coreSocket.rotation.y = Math.sin(t * 1.4) * 0.25;
      };
      break;
    }

    case "silicon_mine": {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.05, 0.28, 6), hullMat);
      base.position.y = 0.14;
      base.castShadow = true;
      root.add(base);

      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3 + 0.4;
        const rig = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.9, 0.18), darkMat);
        rig.position.set(Math.cos(a) * 0.56, 0.62, Math.sin(a) * 0.56);
        rig.rotation.z = Math.cos(a) * 0.18;
        root.add(rig);
      }

      coreSocket.position.set(0, 0.92, 0);
      addonSocket.position.set(0.45, 0.92, -0.35);
      root.add(coreSocket, addonSocket);

      animateExtra = (t) => {
        coreSocket.rotation.y = t * 0.9;
        coreSocket.position.y = 0.92 + Math.sin(t * 2.5) * 0.05;
      };
      break;
    }

    case "shield_foundry": {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.08, 0.28, 8), hullMat);
      base.position.y = 0.14;
      base.castShadow = true;
      root.add(base);

      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.035, 8, 32), glowMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.32;
      root.add(ring);

      coreSocket.position.set(0, 0.86, 0);
      addonSocket.position.set(0, 0.86, 0);
      root.add(coreSocket, addonSocket);

      animateExtra = (t) => {
        coreSocket.rotation.y = t * 0.75;
        addonSocket.rotation.y = -t * 0.55;
      };
      break;
    }
  }

  return {
    root,
    sockets: {
      core: coreSocket,
      addon: addonSocket,
    },
    armorMaterials: [hullMat],
    accentMaterials: [glowMat],
    update: (elapsedSec: number) => {
      animateExtra?.(elapsedSec);
    },
  };
}

/** Builds a procedural 3D attachment mesh for a base module slot option. */
export function buildProceduralModuleAddon(item: ModuleEquipmentItem): THREE.Group {
  const g = new THREE.Group();
  const baseMat = makeHullMat(item.primaryColor);
  const darkMat = makeDarkMat();
  const glowMat = makeGlowMat(item.accentColor, 1.6);
  const holoMat = new THREE.MeshStandardMaterial({
    color: item.accentColor,
    emissive: item.accentColor,
    emissiveIntensity: 1.0,
    transparent: true,
    opacity: 0.34,
    roughness: 0.12,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });

  switch (item.style) {
    // --- CORES / MECHANISMS ---
    case "core_sphere": {
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 20, 16), glowMat);
      const cage = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.025, 8, 24), baseMat);
      cage.rotation.x = Math.PI / 3;
      const cage2 = cage.clone();
      cage2.rotation.y = Math.PI / 2;
      g.add(orb, cage, cage2);
      break;
    }
    case "core_torus": {
      const torus = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.1, 12, 28), glowMat);
      torus.rotation.x = Math.PI / 2;
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.42, 10), baseMat);
      g.add(torus, hub);
      break;
    }
    case "core_crystal": {
      const top = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.54, 6), glowMat);
      top.position.y = 0.24;
      const bot = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.36, 6), glowMat);
      bot.rotation.x = Math.PI;
      bot.position.y = -0.21;
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.03, 8, 6), baseMat);
      collar.rotation.x = Math.PI / 2;
      g.add(top, bot, collar);
      break;
    }
    case "smelter_vat": {
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.22, 8), darkMat);
      const lava = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.14, 12), glowMat);
      lava.position.y = 0.06;
      g.add(rim, lava);
      break;
    }
    case "robo_arm": {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.18, 10), darkMat);
      const arm1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.56, 0.12), baseMat);
      arm1.position.set(0, 0.32, 0);
      arm1.rotation.z = 0.28;
      const arm2 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 0.1), baseMat);
      arm2.position.set(-0.22, 0.54, 0.14);
      arm2.rotation.x = 0.7;
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), glowMat);
      tip.position.set(-0.22, 0.36, 0.34);
      g.add(base, arm1, arm2, tip);
      break;
    }
    case "laser_head": {
      const gantry = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.65, 0.24), baseMat);
      gantry.position.y = 0.32;
      const emitter = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.26, 8), darkMat);
      emitter.rotation.x = Math.PI;
      emitter.position.set(0, 0.54, 0.24);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.48, 8), glowMat);
      beam.position.set(0, 0.22, 0.24);
      g.add(gantry, emitter, beam);
      break;
    }
    case "holo_cube": {
      const cube = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.36), holoMat);
      cube.rotation.set(0.5, 0.7, 0.2);
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), glowMat);
      g.add(cube, core);
      break;
    }
    case "docked_drone_scout":
    case "docked_drone_cargo":
    case "docked_drone_combat": {
      const hullW = item.style === "docked_drone_cargo" ? 0.52 : 0.36;
      const hull = new THREE.Mesh(new THREE.BoxGeometry(hullW, 0.16, 0.46), baseMat);
      hull.castShadow = true;
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), glowMat);
      eye.position.set(0, 0, 0.23);
      g.add(hull, eye);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const rotor = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.02, 6, 16), glowMat);
          rotor.rotation.x = Math.PI / 2;
          rotor.position.set(sx * (hullW * 0.65 + 0.08), 0.05, sz * 0.22);
          g.add(rotor);
        }
      }
      if (item.style === "docked_drone_combat") {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.04, 0.18), baseMat);
        g.add(wing);
      }
      break;
    }

    // --- ADDONS / SUPERSTRUCTURES ---
    case "addon_fins": {
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.46, 0.28), baseMat);
        fin.position.set(Math.cos(a) * 0.44, 0.14, Math.sin(a) * 0.44);
        fin.rotation.y = -a;
        const edge = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.42, 0.04), glowMat);
        edge.position.set(Math.cos(a) * 0.56, 0.14, Math.sin(a) * 0.56);
        edge.rotation.y = -a;
        g.add(fin, edge);
      }
      break;
    }
    case "addon_spire": {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.12, 0.72, 8), baseMat);
      mast.position.y = 0.36;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.025, 8, 18), glowMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.46;
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), glowMat);
      tip.position.y = 0.74;
      g.add(mast, ring, tip);
      break;
    }
    case "addon_dome": {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.76, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
        holoMat
      );
      dome.position.y = -0.35;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.024, 8, 32), glowMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = -0.35;
      g.add(dome, ring);
      break;
    }
    case "addon_stacks": {
      for (const s of [-1, 1]) {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.72, 10), baseMat);
        pipe.position.set(s * 0.32, 0.36, 0);
        const cap = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 8, 14), glowMat);
        cap.rotation.x = Math.PI / 2;
        cap.position.set(s * 0.32, 0.72, 0);
        g.add(pipe, cap);
      }
      break;
    }
    case "addon_arch": {
      for (const s of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.88, 0.14), baseMat);
        post.position.set(s * 0.56, 0.44, 0);
        g.add(post);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.14, 0.18), baseMat);
      beam.position.y = 0.88;
      const scanner = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.04, 0.06), glowMat);
      scanner.position.y = 0.79;
      g.add(beam, scanner);
      break;
    }
    case "addon_holo": {
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.32, 8), darkMat);
      stand.position.y = 0.16;
      const screen = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.44, 0.03), holoMat);
      screen.position.y = 0.56;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.04, 0.05), glowMat);
      frame.position.y = 0.78;
      const frameBot = frame.clone();
      frameBot.position.y = 0.34;
      g.add(stand, screen, frame, frameBot);
      break;
    }
    case "addon_dish": {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.34, 8), darkMat);
      post.position.y = 0.17;
      const dish = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.45),
        baseMat
      );
      dish.position.set(0, 0.42, 0);
      dish.rotation.x = Math.PI * 0.72;
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), glowMat);
      beacon.position.set(0, 0.48, 0.12);
      g.add(post, dish, beacon);
      break;
    }
    case "addon_rings": {
      const r1 = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.03, 8, 32), glowMat);
      r1.rotation.x = Math.PI / 3;
      const r2 = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.025, 8, 32), baseMat);
      r2.rotation.y = Math.PI / 3;
      r2.rotation.x = -Math.PI / 4;
      g.add(r1, r2);
      break;
    }
    default: {
      const fallback = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 0.25), glowMat);
      g.add(fallback);
    }
  }

  return g;
}
