import * as THREE from "three";

/**
 * Skin recoloring for textured (Meshy) models. A plain color multiply barely shows on their near-black
 * textures, so this patches the standard shader instead:
 * - saturated bright texels (neon trims, visors, cores) take the hue of `accent` and glow with it;
 * - the remaining metal keeps its texture detail but is re-tinted toward `primary` (and brightened for
 *   light primaries such as white/titanium skins).
 * Uniforms are shared per material, so switching skins never recompiles the shader.
 */
export interface RecolorHandle {
  set: (primary: number, accent: number) => void;
  reset: () => void;
}

interface RecolorUniforms {
  uCbOn: { value: number };
  uCbPrimary: { value: THREE.Color };
  uCbAccent: { value: THREE.Color };
  uCbBright: { value: number };
}

function patchMaterial(mat: THREE.MeshStandardMaterial, u: RecolorUniforms): void {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uCbOn;
uniform vec3 uCbPrimary;
uniform vec3 uCbAccent;
uniform float uCbBright;`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
float cbGlow = 0.0;
vec3 cbAccentCol = vec3(0.0);
if (uCbOn > 0.5) {
  vec3 c = diffuseColor.rgb;
  float mx = max(c.r, max(c.g, c.b));
  float mn = min(c.r, min(c.g, c.b));
  float sat = mx > 1e-4 ? (mx - mn) / mx : 0.0;
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  // Saturated neon trims, plus pale but bright lenses/visors (white panels stay excluded by saturation)
  cbGlow = max(smoothstep(0.3, 0.6, sat) * smoothstep(0.04, 0.2, mx),
               smoothstep(0.12, 0.3, sat) * smoothstep(0.45, 0.8, mx));
  float accMax = max(uCbAccent.r, max(uCbAccent.g, uCbAccent.b));
  cbAccentCol = uCbAccent / max(accMax, 1e-4) * mx;
  float primLum = max(dot(uCbPrimary, vec3(0.2126, 0.7152, 0.0722)), 0.004);
  vec3 metal = uCbPrimary / primLum * lum * uCbBright;
  diffuseColor.rgb = mix(mix(c, metal, 0.75), cbAccentCol, cbGlow);
}`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
totalEmissiveRadiance += cbAccentCol * cbGlow * 0.9 * uCbOn;`,
      );
  };
  mat.customProgramCacheKey = () => "cb-recolor-v2";
  mat.needsUpdate = true;
}

/** Installs the recolor patch on every MeshStandardMaterial under `root` (call before adding equipment). */
export function installRecolor(root: THREE.Object3D): RecolorHandle {
  const u: RecolorUniforms = {
    uCbOn: { value: 0 },
    uCbPrimary: { value: new THREE.Color(0xffffff) },
    uCbAccent: { value: new THREE.Color(0xffffff) },
    uCbBright: { value: 1 },
  };
  const seen = new Set<THREE.Material>();
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    for (const m of mats) {
      if (m instanceof THREE.MeshStandardMaterial && !seen.has(m)) {
        seen.add(m);
        patchMaterial(m, u);
      }
    }
  });
  return {
    set: (primary, accent) => {
      u.uCbPrimary.value.set(primary);
      u.uCbAccent.value.set(accent);
      // Light skins (white/titanium) need the dark texture lifted, dark skins keep their depth
      const srgbLum =
        (0.2126 * ((primary >> 16) & 255) + 0.7152 * ((primary >> 8) & 255) + 0.0722 * (primary & 255)) / 255;
      u.uCbBright.value = 1.1 + srgbLum * 2.6;
      u.uCbOn.value = 1;
    },
    reset: () => {
      u.uCbOn.value = 0;
    },
  };
}
