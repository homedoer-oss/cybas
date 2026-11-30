import * as THREE from "three";

/**
 * Procedural trim that dresses a building's foundation platform in a finish skin: a glowing octagonal band
 * around the base, armored corner plates and a few style-specific extras. Used on textured (Meshy) buildings,
 * where the finish otherwise only recolors the texture.
 */
export interface FinishTrim {
  group: THREE.Group;
  update: (elapsedSec: number) => void;
  dispose: () => void;
}

export interface FinishTrimInput {
  style: string;
  primaryColor: number;
  accentColor: number;
}

/**
 * @param halfX/halfZ half extents of the building footprint
 * @param height building height (for floating elements)
 */
export function buildFinishTrim(item: FinishTrimInput, halfX: number, halfZ: number, height: number): FinishTrim {
  const group = new THREE.Group();
  group.name = "finish_trim";
  const r = Math.min(halfX, halfZ);

  const hullMat = new THREE.MeshStandardMaterial({
    color: item.primaryColor,
    metalness: 0.75,
    roughness: 0.35,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: item.accentColor,
    emissive: item.accentColor,
    emissiveIntensity: 1.6,
    metalness: 0.2,
    roughness: 0.4,
  });

  const addMesh = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  // Glowing octagonal band hugging the foundation edge
  const band = addMesh(new THREE.TorusGeometry(r * 1.01, 0.035, 6, 8), glowMat);
  band.rotation.set(Math.PI / 2, 0, Math.PI / 8);
  band.position.y = 0.06;

  const plateW = item.style === "industrial" ? 0.42 : 0.3;
  const plateH = item.style === "industrial" ? 0.24 : 0.17;
  const plateR = r * 0.97;
  const diagonals = [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4];

  for (const a of diagonals) {
    const x = Math.cos(a) * plateR;
    const z = Math.sin(a) * plateR;
    const facing = -a + Math.PI / 2;

    // Armored corner plate with an accent strip
    const plate = addMesh(new THREE.BoxGeometry(plateW, plateH, 0.1), hullMat);
    plate.position.set(x, plateH / 2, z);
    plate.rotation.y = facing;
    const strip = addMesh(new THREE.BoxGeometry(plateW * 0.8, 0.03, 0.02), glowMat);
    strip.position.set(x * 1.035, plateH * 0.62, z * 1.035);
    strip.rotation.y = facing;

    if (item.style === "industrial") {
      // Warning beacons
      const beacon = addMesh(new THREE.SphereGeometry(0.05, 10, 8), glowMat);
      beacon.position.set(x, plateH + 0.05, z);
    } else if (item.style === "ecotech") {
      // Bio-tech fins
      const fin = addMesh(new THREE.ConeGeometry(0.06, 0.5, 6), glowMat);
      fin.position.set(x * 0.92, plateH + 0.22, z * 0.92);
    } else if (item.style === "titanium") {
      const cap = addMesh(new THREE.BoxGeometry(plateW * 0.9, 0.05, 0.14), hullMat);
      cap.position.set(x, plateH + 0.025, z);
      cap.rotation.y = facing;
    }
  }

  let floating: THREE.Mesh | null = null;
  if (item.style === "titanium") {
    // Double band
    const band2 = addMesh(new THREE.TorusGeometry(r * 0.99, 0.02, 6, 8), glowMat);
    band2.rotation.set(Math.PI / 2, 0, Math.PI / 8);
    band2.position.y = 0.16;
  } else if (item.style === "quantum") {
    // Slowly turning containment ring floating around the building
    floating = addMesh(new THREE.TorusGeometry(r * 0.82, 0.025, 8, 48), glowMat);
    floating.rotation.x = Math.PI / 2;
    floating.position.y = height * 0.55;
  }

  return {
    group,
    update: (t) => {
      if (floating) {
        floating.rotation.z = t * 0.6;
        floating.position.y = height * 0.55 + Math.sin(t * 1.3) * 0.05;
      }
    },
    dispose: () => {
      group.traverse((child) => {
        if (child instanceof THREE.Mesh) child.geometry.dispose();
      });
      hullMat.dispose();
      glowMat.dispose();
    },
  };
}
