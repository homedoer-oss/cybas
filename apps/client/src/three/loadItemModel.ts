import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { buildProceduralEquipment } from "./proceduralUnits";
import { EquipmentItem, findEquipmentItemById } from "./unitCatalog";

export interface LoadedItemModel {
  root: THREE.Group;
  source: "glb" | "procedural";
  update: (elapsedSec: number) => void;
  dispose: () => void;
}

const gltfLoader = new GLTFLoader();
gltfLoader.setMeshoptDecoder(MeshoptDecoder);

function disposeObject3D(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry?.dispose();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        m?.dispose();
      }
    }
  });
}

/** Builds a stylized sci-fi armor bust (cuirass, pauldrons, helmet) for standalone chassis inspection. */
function buildProceduralArmorBust(item: EquipmentItem): THREE.Group {
  const g = new THREE.Group();

  const armorMat = new THREE.MeshStandardMaterial({
    color: item.primaryColor,
    metalness: 0.72,
    roughness: 0.3,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x0b1120,
    metalness: 0.55,
    roughness: 0.52,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: item.accentColor,
    emissive: item.accentColor,
    emissiveIntensity: 1.7,
    metalness: 0.2,
    roughness: 0.25,
  });

  // Lower abdomen plates
  const waist = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.26, 0.28), darkMat);
  waist.position.set(0, -0.32, 0);
  const absPlate = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.32), armorMat);
  absPlate.position.set(0, -0.3, 0.02);

  // Main armored chest cuirass
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.5, 0.38), armorMat);
  chest.position.set(0, 0.04, 0);
  chest.castShadow = true;

  // Angled chest armor breastplates
  const chestFront = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.34, 0.08), armorMat);
  chestFront.position.set(0, 0.08, 0.2);
  chestFront.rotation.x = -0.14;

  // Glowing reactor core emblem
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.095, 0), glowMat);
  core.position.set(0, 0.08, 0.24);
  core.scale.set(1.1, 1.1, 0.55);

  // Collar / neck guard
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.12, 8), darkMat);
  collar.position.set(0, 0.34, 0);

  // Helmet
  const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.36), armorMat);
  helmet.position.set(0, 0.55, 0.01);
  helmet.castShadow = true;

  const helmetCrest = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.38), darkMat);
  helmetCrest.position.set(0, 0.72, 0);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.085, 0.05), glowMat);
  visor.position.set(0, 0.55, 0.185);

  g.add(waist, absPlate, chest, chestFront, core, collar, helmet, helmetCrest, visor);

  // Heavy layered shoulder pauldrons with neon trim
  for (const side of [-1, 1]) {
    const pauldronGroup = new THREE.Group();
    pauldronGroup.position.set(side * 0.48, 0.2, 0);
    pauldronGroup.rotation.z = -side * 0.28;

    const mainPad = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.34, 0.4), armorMat);
    mainPad.castShadow = true;
    const upperCap = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.36), darkMat);
    upperCap.position.set(0, 0.16, 0);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.045, 0.42), glowMat);
    trim.position.set(0, 0.04, 0);

    pauldronGroup.add(mainPad, upperCap, trim);
    g.add(pauldronGroup);
  }

  return g;
}

/** Normalizes any equipment Object3D to fit cleanly centered above the display pedestal. */
function normalizeItemRoot(content: THREE.Object3D, targetSize = 1.38): THREE.Group {
  const holder = new THREE.Group();
  const pivot = new THREE.Group();
  pivot.add(content);

  // Enable shadows on all meshes
  content.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });

  const box = new THREE.Box3().setFromObject(pivot);
  const size = new THREE.Vector3();
  box.getSize(size);
  const maxDim = Math.max(size.x, size.y, size.z);
  if (maxDim > 0.001) {
    const scale = targetSize / maxDim;
    pivot.scale.setScalar(scale);
  }

  const scaledBox = new THREE.Box3().setFromObject(pivot);
  const center = new THREE.Vector3();
  scaledBox.getCenter(center);
  pivot.position.set(-center.x, -center.y, -center.z);

  // Float neatly centered above the pedestal at y = 0.92
  holder.position.y = 0.92;
  holder.add(pivot);
  return holder;
}

/**
 * Loads a standalone 3D model for an inventory equipment item.
 * - If `item.glbUrl` is configured (or registered in MESHY_ITEM_MODELS), loads it via GLTFLoader.
 * - Otherwise builds a procedural 3D preview (weapon/shield/module or armor bust).
 */
export async function loadItemModel(itemId: string): Promise<LoadedItemModel> {
  const item = findEquipmentItemById(itemId);

  if (item?.glbUrl) {
    try {
      const gltf = await gltfLoader.loadAsync(item.glbUrl);
      const root = new THREE.Group();
      const holder = normalizeItemRoot(gltf.scene, 1.42);
      root.add(holder);

      const mixer = gltf.animations.length > 0 ? new THREE.AnimationMixer(gltf.scene) : null;
      if (mixer && gltf.animations[0]) {
        mixer.clipAction(gltf.animations[0]).play();
      }
      let lastTime = 0;

      return {
        root,
        source: "glb",
        update: (elapsedSec: number) => {
          const dt = Math.max(0, elapsedSec - lastTime);
          lastTime = elapsedSec;
          mixer?.update(dt);
          holder.position.y = 0.92 + Math.sin(elapsedSec * 1.8) * 0.05;
        },
        dispose: () => {
          mixer?.stopAllAction();
          disposeObject3D(root);
        },
      };
    } catch {
      // Fall through cleanly to procedural preview
    }
  }

  const fallbackItem: EquipmentItem = item ?? {
    id: itemId,
    slot: "weapon",
    nameUk: itemId,
    primaryColor: 0x1e293b,
    accentColor: 0x22d3ee,
    style: "core_octa",
  };

  const meshGroup =
    fallbackItem.slot === "chassis"
      ? buildProceduralArmorBust(fallbackItem)
      : buildProceduralEquipment(fallbackItem);

  // Reset attachment socket offsets/rotations so the item centers cleanly on the showcase pedestal
  meshGroup.position.set(0, 0, 0);
  if (fallbackItem.slot !== "chassis") {
    meshGroup.rotation.set(0, 0, 0);
  }

  const root = new THREE.Group();
  const holder = normalizeItemRoot(meshGroup, 1.38);
  root.add(holder);

  return {
    root,
    source: "procedural",
    update: (elapsedSec: number) => {
      holder.position.y = 0.92 + Math.sin(elapsedSec * 1.8) * 0.05;
    },
    dispose: () => disposeObject3D(root),
  };
}
