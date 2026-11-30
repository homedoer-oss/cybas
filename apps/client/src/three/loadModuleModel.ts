import * as THREE from "three";
import { buildFinishTrim, FinishTrim } from "./finishTrim";
import { installRecolor } from "./recolor";
import { attachGlbSockets, MODULE_GLB_SOCKETS, placeGlbSocketForItem } from "./glbSockets";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { ModuleId } from "@cyber-bastion/shared";
import {
  MODULE_3D_CATALOG,
  ModuleEquipmentItem,
  ModuleLoadout,
  ModuleSlotId,
} from "./moduleCatalog";
import { buildProceduralModule, buildProceduralModuleAddon } from "./proceduralModules";

export interface LoadedModuleModel {
  root: THREE.Group;
  source: "glb" | "procedural";
  applyLoadout: (loadout: ModuleLoadout) => Promise<void>;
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

function clearGroup(group: THREE.Object3D): void {
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    disposeObject3D(child);
  }
}

function findItem(
  moduleId: ModuleId,
  slotId: ModuleSlotId,
  itemId: string
): ModuleEquipmentItem | null {
  const slot = MODULE_3D_CATALOG[moduleId].slots.find((s) => s.id === slotId);
  if (!slot) return null;
  return slot.items.find((i) => i.id === itemId) ?? slot.items[0] ?? null;
}

/**
 * Loads a base module's 3D model.
 * - Uses GLTFLoader if `MODULE_3D_CATALOG[moduleId].glbUrl` is configured.
 * - Falls back cleanly to procedural 3D sci-fi building with live-swappable sockets.
 */
export async function loadModuleModel(moduleId: ModuleId): Promise<LoadedModuleModel> {
  const cfg = MODULE_3D_CATALOG[moduleId];

  if (cfg.glbUrl) {
    try {
      const gltf = await gltfLoader.loadAsync(cfg.glbUrl);
      const root = new THREE.Group();
      const model = gltf.scene;

      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      box.getSize(size);
      // Buildings sit on wide platforms: fit by footprint too so flat models don't balloon in width
      const fitSize = Math.max(size.y, size.x / 1.3, size.z / 1.3);
      const scale = fitSize > 0.001 ? cfg.targetHeight / fitSize : 1;
      model.scale.setScalar(scale);

      const scaledBox = new THREE.Box3().setFromObject(model);
      const center = new THREE.Vector3();
      scaledBox.getCenter(center);
      model.position.set(-center.x, -scaledBox.min.y, -center.z);

      model.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });

      root.add(model);
      // Meshy models have no socket nodes: add hand-placed ones
      attachGlbSockets(root, cfg.slots, MODULE_GLB_SOCKETS[moduleId]);

      const mixer = gltf.animations.length > 0 ? new THREE.AnimationMixer(model) : null;
      if (mixer && gltf.animations[0]) {
        mixer.clipAction(gltf.animations[0]).play();
      }
      let lastTime = 0;

      // Finish skins: recolor the texture (patched shader) and dress the foundation with procedural trim
      const recolor = installRecolor(model);
      const footprint = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
      let trim: FinishTrim | null = null;

      const applyLoadout = async (loadout: ModuleLoadout) => {
        const finishItem = findItem(moduleId, "finish", loadout.finish);
        if (trim) {
          root.remove(trim.group);
          trim.dispose();
          trim = null;
        }
        if (finishItem && finishItem.id !== cfg.defaultLoadout.finish) {
          recolor.set(finishItem.primaryColor, finishItem.accentColor);
          trim = buildFinishTrim(finishItem, footprint.x / 2, footprint.z / 2, footprint.y);
          root.add(trim.group);
        } else {
          recolor.reset();
        }

        for (const slot of cfg.slots) {
          if (slot.id === "finish") continue;
          const socket = root.getObjectByName(slot.socketName);
          if (!socket) continue;
          clearGroup(socket);
          const item = findItem(moduleId, slot.id, loadout[slot.id]);
          // The default item is already part of the generated mesh; only swapped items are attached
          if (!item || item.id === cfg.defaultLoadout[slot.id]) continue;
          placeGlbSocketForItem(socket, item.style);
          if (item.glbUrl) {
            try {
              const itemGltf = await gltfLoader.loadAsync(item.glbUrl);
              socket.add(itemGltf.scene);
              continue;
            } catch {
              // Fall back to procedural attachment
            }
          }
          socket.add(buildProceduralModuleAddon(item));
        }
      };

      return {
        root,
        source: "glb",
        applyLoadout,
        update: (elapsedSec: number) => {
          const dt = Math.max(0, elapsedSec - lastTime);
          lastTime = elapsedSec;
          mixer?.update(dt);
          trim?.update(elapsedSec);
        },
        dispose: () => {
          mixer?.stopAllAction();
          trim?.dispose();
          disposeObject3D(root);
        },
      };
    } catch {
      // Fall through cleanly to procedural model
    }
  }

  const rig = buildProceduralModule(moduleId);

  const applyLoadout = async (loadout: ModuleLoadout) => {
    const finishItem = findItem(moduleId, "finish", loadout.finish);
    if (finishItem) {
      for (const mat of rig.armorMaterials) {
        mat.color.setHex(finishItem.primaryColor);
      }
      for (const mat of rig.accentMaterials) {
        mat.color.setHex(finishItem.accentColor);
        mat.emissive.setHex(finishItem.accentColor);
      }
    }

    for (const slot of cfg.slots) {
      if (slot.id === "finish") continue;
      const socket = rig.sockets[slot.id];
      if (!socket) continue;
      clearGroup(socket);
      const item = findItem(moduleId, slot.id, loadout[slot.id]);
      if (!item) continue;
      if (item.glbUrl) {
        try {
          const itemGltf = await gltfLoader.loadAsync(item.glbUrl);
          socket.add(itemGltf.scene);
          continue;
        } catch {
          // Fall back to procedural attachment
        }
      }
      socket.add(buildProceduralModuleAddon(item));
    }
  };

  return {
    root: rig.root,
    source: "procedural",
    applyLoadout,
    update: rig.update,
    dispose: () => disposeObject3D(rig.root),
  };
}
