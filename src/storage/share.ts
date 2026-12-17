import { deflateSync, inflateSync, strFromU8, strToU8 } from "fflate";
import type { Design } from "../types";

const b64url = (u8: Uint8Array) => {
  let s = "";
  for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromB64url = (s: string) => {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  const u8 = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) u8[i] = b.charCodeAt(i);
  return u8;
};

export function encodeDesign(d: Design) {
  return b64url(deflateSync(strToU8(JSON.stringify(d)), { level: 9 }));
}

export function decodeDesign(s: string): Design | null {
  try {
    return JSON.parse(strFromU8(inflateSync(fromB64url(s))));
  } catch {
    return null;
  }
}

export function shareLink(d: Design) {
  return `${location.origin}${location.pathname}#d=${encodeDesign(d)}`;
}

export function designFromHash(): Design | null {
  const m = location.hash.match(/#d=([\w-]+)/);
  return m ? decodeDesign(m[1]) : null;
}
