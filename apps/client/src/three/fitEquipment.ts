import * as THREE from "three";

const AXES: ("x" | "y" | "z")[] = ["x", "y", "z"];

function longestAxis(size: THREE.Vector3): 0 | 1 | 2 {
  if (size.x >= size.y && size.x >= size.z) return 0;
  if (size.y >= size.z) return 1;
  return 2;
}

/**
 * Wraps an external (e.g. Meshy-generated) equipment model so it occupies the same space as the
 * procedural placeholder built for that socket: longest axes aligned, same max dimension, same center.
 * Both boxes are measured in socket-local space (neither object may have a parent yet).
 */
export function fitToReference(model: THREE.Object3D, reference: THREE.Object3D): THREE.Group {
  const refBox = new THREE.Box3().setFromObject(reference);
  const refSize = refBox.getSize(new THREE.Vector3());
  const refCenter = refBox.getCenter(new THREE.Vector3());

  const aligner = new THREE.Group();
  aligner.add(model);

  const modelSize = new THREE.Box3().setFromObject(aligner).getSize(new THREE.Vector3());
  const from = longestAxis(modelSize);
  const to = longestAxis(refSize);
  if (from !== to) {
    // Rotate 90° around the remaining axis so the model's long side matches the placeholder's
    const pivot = 3 - from - to;
    aligner.rotation[AXES[pivot]] = Math.PI / 2;
  }

  const holder = new THREE.Group();
  holder.add(aligner);

  const alignedSize = new THREE.Box3().setFromObject(holder).getSize(new THREE.Vector3());
  const modelMax = Math.max(alignedSize.x, alignedSize.y, alignedSize.z);
  const refMax = Math.max(refSize.x, refSize.y, refSize.z);
  if (modelMax > 1e-6 && refMax > 1e-6) {
    holder.scale.setScalar(refMax / modelMax);
  }

  const alignedCenter = new THREE.Box3().setFromObject(holder).getCenter(new THREE.Vector3());
  holder.position.add(refCenter.sub(alignedCenter));

  holder.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return holder;
}
