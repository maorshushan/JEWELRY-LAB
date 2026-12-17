import * as THREE from "three";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";

const hdrCache = new Map<string, Promise<THREE.DataTexture>>();
/** Preview hosts that can't serve .hdr get a base64 text copy instead. */
async function loadHDRBase64(url: string) {
  const text = await (await fetch(url + ".b64.txt")).text();
  const bin = atob(text.trim());
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const loader = new HDRLoader();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const d = loader.parse(bytes.buffer) as any;
  const tex = new THREE.DataTexture(d.data, d.width, d.height, THREE.RGBAFormat, d.type);
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.flipY = true;
  tex.needsUpdate = true;
  return tex;
}

export function loadHDR(url: string) {
  let p = hdrCache.get(url);
  if (!p) {
    p = import.meta.env.VITE_HDR_B64
      ? loadHDRBase64(url)
      : (new HDRLoader().loadAsync(url) as Promise<THREE.DataTexture>);
    hdrCache.set(url, p);
  }
  return p;
}

