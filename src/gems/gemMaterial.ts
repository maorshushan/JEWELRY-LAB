import * as THREE from "three";
import type { CutGeom } from "./cuts";
import type { GemPreset } from "../data/materials";

// Physically motivated gem shader. Each pixel follows the refracted ray through the
// stone's convex facet planes (per colour channel for dispersion), loses energy to
// absorption with path length, and gathers light from a cube map where it exits.
// Approach inspired by Mobicat's Jewels (MIT): https://github.com/shaarmander/mobicats-jewels

const MAX_PLANES = 128;

export interface GemUniforms {
  envMap: { value: THREE.Texture | null };
  envRot: { value: THREE.Matrix3 };
  iors: { value: THREE.Vector3 };
  absorb: { value: THREE.Vector3 };
  mmPerUnit: { value: number };
  planes: { value: THREE.Vector4[] };
  sparkleBoost: { value: number };
  highlight: { value: number };
  [key: string]: { value: unknown };
}

export function gemMaterial(cut: CutGeom, pathLimit: number) {
  const planes = cut.planes.slice(0, MAX_PLANES);
  const uniforms: GemUniforms = {
    envMap: { value: null },
    envRot: { value: new THREE.Matrix3() },
    iors: { value: new THREE.Vector3(2.4, 2.42, 2.45) },
    absorb: { value: new THREE.Vector3() },
    mmPerUnit: { value: 1 },
    planes: { value: planes },
    sparkleBoost: { value: 1.0 },
    highlight: { value: 0 },
  };
  return new THREE.ShaderMaterial({
    uniforms,
    defines: { PLANE_COUNT: planes.length, PATH_LIMIT: pathLimit },
    vertexShader: /* glsl */ `
      varying vec3 vLocal;
      varying vec3 vNormalLocal;
      varying vec3 vEyeLocal;
      varying mat3 vToWorld;
      void main() {
        vLocal = position;
        vNormalLocal = normal;
        vEyeLocal = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
        mat3 m = mat3(modelMatrix);
        vToWorld = mat3(normalize(m[0]), normalize(m[1]), normalize(m[2]));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform samplerCube envMap;
      uniform mat3 envRot;
      uniform vec3 iors;
      uniform vec3 absorb;
      uniform float mmPerUnit;
      uniform float sparkleBoost;
      uniform float highlight;
      uniform vec4 planes[PLANE_COUNT];
      varying vec3 vLocal;
      varying vec3 vNormalLocal;
      varying vec3 vEyeLocal;
      varying mat3 vToWorld;

      float fresnel(float cosI, float n1, float n2) {
        float s = (n1 / n2) * (n1 / n2) * max(0.0, 1.0 - cosI * cosI);
        if (s >= 1.0) return 1.0;
        float cosT = sqrt(1.0 - s);
        float rs = (n1 * cosI - n2 * cosT) / (n1 * cosI + n2 * cosT);
        float rp = (n1 * cosT - n2 * cosI) / (n1 * cosT + n2 * cosI);
        return 0.5 * (rs * rs + rp * rp);
      }
      float nextFacet(vec3 p, vec3 d, out int face) {
        float best = 1e6; face = 0;
        for (int i = 0; i < PLANE_COUNT; i++) {
          vec4 pl = planes[i];
          float dn = dot(pl.xyz, d);
          if (dn > 1e-5) {
            float t = (pl.w - dot(pl.xyz, p)) / dn;
            if (t > 1e-5 && t < best) { best = t; face = i; }
          }
        }
        return best;
      }
      vec3 env(vec3 dLocal, vec3 camDir) {
        vec3 w = normalize(vToWorld * dLocal);
        // the viewer's head blocks light coming from straight behind the camera
        float flag = smoothstep(0.86, 0.975, dot(w, camDir));
        return textureLod(envMap, envRot * w, 0.0).rgb * (1.0 - 0.8 * flag);
      }
      float trace(vec3 incident, vec3 n, vec3 camDir, float ior, float absorbC, int channel, float frontR) {
        float cosI = clamp(-dot(incident, n), 0.0, 1.0);
        float R = fresnel(cosI, 1.0, ior);
        float result = R * frontR;
        float through = 1.0 - R;
        vec3 d = refract(incident, n, 1.0 / ior);
        vec3 p = vLocal;
        float pathMm = 0.0;
        for (int s = 0; s < PATH_LIMIT; s++) {
          int face;
          float t = nextFacet(p, d, face);
          if (t > 1e5) break;
          p += d * t;
          pathMm += t * mmPerUnit;
          float alive = through * exp(-absorbC * pathMm);
          vec3 fn = planes[face].xyz;
          float c = clamp(dot(d, fn), 0.0, 1.0);
          float r = fresnel(c, ior, 1.0);
          if (r < 0.9999) {
            vec3 outDir = refract(d, -fn, ior);
            vec3 L = env(outDir, camDir);
            result += alive * (1.0 - r) * L[channel];
          }
          through *= r;
          if (through * exp(-absorbC * pathMm) < 0.003) return result;
          d = reflect(d, fn);
        }
        vec3 L = env(d, camDir);
        return result + through * 0.3 * exp(-absorbC * (pathMm + mmPerUnit)) * L[channel];
      }
      void main() {
        vec3 n = normalize(vNormalLocal);
        vec3 incident = normalize(vLocal - vEyeLocal);
        vec3 camDir = normalize(vToWorld * (vEyeLocal - vLocal));
        vec3 front = env(reflect(incident, n), camDir);
        vec3 col = vec3(
          trace(incident, n, camDir, iors.r, absorb.r, 0, front.r),
          trace(incident, n, camDir, iors.g, absorb.g, 1, front.g),
          trace(incident, n, camDir, iors.b, absorb.b, 2, front.b));
        col *= sparkleBoost;
        col = mix(col, col + vec3(0.25, 0.45, 1.0) * 0.6, highlight);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export function applyGem(mat: THREE.ShaderMaterial, gem: GemPreset, color: string | undefined, widthMm: number) {
  const u = mat.uniforms as unknown as GemUniforms;
  const n = gem.ior, disp = gem.dispersion;
  u.iors.value.set(n - disp * 0.4, n, n + disp * 0.6);
  const c = new THREE.Color(color ?? gem.color); // converted to linear
  const refLen = 3.2; // mm of stone that shows the nominal colour
  u.absorb.value.set(
    -Math.log(Math.max(0.004, c.r)) / refLen,
    -Math.log(Math.max(0.004, c.g)) / refLen,
    -Math.log(Math.max(0.004, c.b)) / refLen,
  );
  u.mmPerUnit.value = widthMm;
}
