import * as THREE from "three";
import { attachGlbSockets, fitToBox, UNIT_GLB_SOCKETS } from "./glbSockets";
import { installRecolor } from "./recolor";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { UnitId } from "@cyber-bastion/shared";
import { buildProceduralEquipment, buildProceduralUnit } from "./proceduralUnits";
import { fitToReference } from "./fitEquipment";
import { ITEM_PLACEMENTS, placeItem, principalAxis, splitByPlane, splitPair } from "./itemPlacement";
import { EquipmentItem, EquipmentSlotId, UNIT_3D_CATALOG, UnitLoadout } from "./unitCatalog";

export interface LoadedUnitModel {
  root: THREE.Group;
  source: "glb" | "procedural";
  applyLoadout: (loadout: UnitLoadout) => Promise<void>;
  update: (elapsedSec: number) => void;
  dispose: () => void;
}

const gltfLoader = new GLTFLoader();
// Meshy-generated units are shipped meshopt-compressed (see public/assets/models/units)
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

/** Loads an item .glb and fits it into the space of its procedural placeholder for the socket. */
async function loadSocketItem(item: EquipmentItem, url: string): Promise<THREE.Object3D> {
  const itemGltf = await gltfLoader.loadAsync(url);
  const reference = buildProceduralEquipment(item);
  const fitted = fitToReference(itemGltf.scene, reference);
  disposeObject3D(reference);
  return fitted;
}

function findItem(unitId: UnitId, slotId: EquipmentSlotId, itemId: string): EquipmentItem | null {
  const slot = UNIT_3D_CATALOG[unitId].slots.find((s) => s.id === slotId);
  if (!slot) return null;
  return slot.items.find((i) => i.id === itemId) ?? slot.items[0] ?? null;
}

/**
 * Loads a unit's 3D model.
 * - If `UNIT_3D_CATALOG[unitId].glbUrl` is configured, attempts to load the external .glb via GLTFLoader
 *   and binds named sockets (`socket_weapon`, `socket_offhand`, etc.) for modular equipment swapping.
 * - Otherwise (or if loading fails), builds a stylized procedural 3D mech with full equipment swapping.
 */
export async function loadUnitModel(unitId: UnitId): Promise<LoadedUnitModel> {
  const cfg = UNIT_3D_CATALOG[unitId];

  if (cfg.glbUrl) {
    try {
      const gltf = await gltfLoader.loadAsync(cfg.glbUrl);
      const root = new THREE.Group();
      const model = gltf.scene;

      // Auto-normalize height and ground pivot to y=0
      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      box.getSize(size);
      // Wide units (drones, quadrupeds) are fitted by their footprint so they don't dwarf the humanoids
      const fitSize = Math.max(size.y, size.x / 1.15, size.z / 1.15);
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
      attachGlbSockets(root, cfg.slots, UNIT_GLB_SOCKETS[unitId]);

      const mixer = gltf.animations.length > 0 ? new THREE.AnimationMixer(model) : null;
      if (mixer && gltf.animations[0]) {
        mixer.clipAction(gltf.animations[0]).play();
      }
      let lastTime = 0;

      // Armor skins recolor the textured chassis (patched shader, see recolor.ts)
      const recolor = installRecolor(model);
      const sockets = UNIT_GLB_SOCKETS[unitId];
      let leftSocket: THREE.Group | null = null;
      if (sockets?.weaponLeft) {
        leftSocket = new THREE.Group();
        leftSocket.name = "socket_weapon_left";
        leftSocket.position.set(...sockets.weaponLeft.pos);
        root.add(leftSocket);
      }

      const applyLoadout = async (loadout: UnitLoadout) => {
        const chassisItem = findItem(unitId, "chassis", loadout.chassis);
        if (chassisItem && chassisItem.id !== cfg.defaultLoadout.chassis) {
          recolor.set(chassisItem.primaryColor, chassisItem.accentColor);
        } else {
          recolor.reset();
        }

        // Armor shell over the upper body (humanoids only)
        const chassisSlot = cfg.slots.find((s) => s.id === "chassis");
        const armorSocket = chassisSlot ? root.getObjectByName(chassisSlot.socketName) : undefined;
        if (armorSocket && sockets?.chassis) {
          clearGroup(armorSocket);
          if (chassisItem?.glbUrl) {
            try {
              const armorGltf = await gltfLoader.loadAsync(chassisItem.glbUrl);
              armorSocket.add(fitToBox(armorGltf.scene, sockets.chassis));
            } catch {
              // Recolor alone still shows the skin
            }
          }
        }

        for (const slot of cfg.slots) {
          if (slot.id === "chassis") continue;
          const socket = root.getObjectByName(slot.socketName);
          if (!socket) continue;
          clearGroup(socket);
          if (slot.id === "weapon" && leftSocket) clearGroup(leftSocket);
          const item = findItem(unitId, slot.id, loadout[slot.id]);
          // Unit GLBs are bare chassis: every equipped item (default included) is attached here
          if (!item) continue;
          if (item.glbUrl) {
            try {
              const placement = ITEM_PLACEMENTS[item.id];
              if (!placement) {
                socket.add(await loadSocketItem(item, item.glbUrl));
                continue;
              }
              const itemScene = (await gltfLoader.loadAsync(item.glbUrl)).scene;
              const halves =
                placement.pair && leftSocket
                  ? placement.split
                    ? splitByPlane(itemScene, placement.split)
                    : splitPair(itemScene)
                  : null;
              if (halves) {
                // Paired weapons (crossed katanas, twin scythes): one blade in each hand
                socket.add(placeItem(halves[0], placement, principalAxis(halves[0])));
                leftSocket!.add(placeItem(halves[1], placement, principalAxis(halves[1])));
              } else {
                socket.add(placeItem(itemScene, placement));
              }
              continue;
            } catch {
              // Fall back to procedural attachment if item .glb fails
            }
          }
          socket.add(buildProceduralEquipment(item));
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
        },
        dispose: () => {
          mixer?.stopAllAction();
          disposeObject3D(root);
        },
      };
    } catch {
      // Fall through cleanly to procedural model
    }
  }

  // Procedural fallback / default before external .glb assets are generated
  const rig = buildProceduralUnit(unitId);

  const applyLoadout = async (loadout: UnitLoadout) => {
    // 1. Apply chassis finish colors
    const chassisItem = findItem(unitId, "chassis", loadout.chassis);
    if (chassisItem) {
      for (const mat of rig.armorMaterials) {
        mat.color.setHex(chassisItem.primaryColor);
      }
      for (const mat of rig.accentMaterials) {
        mat.color.setHex(chassisItem.accentColor);
        mat.emissive.setHex(chassisItem.accentColor);
      }
    }

    // 2. Swap socketed equipment (shield, weapon, backpack, coils, etc.)
    for (const slot of cfg.slots) {
      if (slot.id === "chassis") continue;
      const socket = rig.sockets[slot.id];
      if (!socket) continue;
      clearGroup(socket);
      const item = findItem(unitId, slot.id, loadout[slot.id]);
      if (!item) continue;
      if (item.glbUrl) {
        try {
          socket.add(await loadSocketItem(item, item.glbUrl));
          continue;
        } catch {
          // Fall back to procedural attachment
        }
      }
      socket.add(buildProceduralEquipment(item));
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
