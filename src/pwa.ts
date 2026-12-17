// Installable app (PWA): catches the browser's install prompt, works out how to
// install on browsers that have no prompt (iOS, Safari on Mac), and opens .jlab
// files handed to the installed app by the operating system.
import { create } from "zustand";
import { importPieceFile } from "./storage/pieceFile";
import { openPiece } from "./nav";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** How this browser installs web apps. */
export type InstallMethod =
  | "prompt" // Chrome, Edge, Samsung Internet, Android: a real install dialog
  | "ios" // iPhone / iPad: Share → Add to Home Screen
  | "mac-safari" // Safari 17+ on macOS: File → Add to Dock
  | null; // already installed, or no way to install

interface PwaState {
  deferred: BeforeInstallPromptEvent | null;
  installed: boolean;
  method: InstallMethod;
  open: boolean; // the invitation card is showing
}

const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
const isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && typeof navigator !== "undefined" && navigator.maxTouchPoints > 1);
const isMacSafari = !isIOS && /Macintosh/.test(ua) && /Version\/(1[7-9]|[2-9]\d)/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg|Firefox/.test(ua);

export function isStandalone() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: window-controls-overlay)").matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function fallbackMethod(): InstallMethod {
  if (isStandalone()) return null;
  if (isIOS) return "ios";
  if (isMacSafari) return "mac-safari";
  return null;
}

export const usePwa = create<PwaState>(() => ({ deferred: null, installed: isStandalone(), method: fallbackMethod(), open: false }));

/** Open the invitation card on request (the "Install app" button), regardless of earlier dismissals. */
export const showInstall = () => usePwa.setState({ open: true });

/** Show the browser's install dialog. Returns true when the user accepted. */
export async function promptInstall() {
  const e = usePwa.getState().deferred;
  if (!e) return false;
  await e.prompt();
  const { outcome } = await e.userChoice;
  usePwa.setState({ deferred: null, method: outcome === "accepted" ? null : fallbackMethod() });
  return outcome === "accepted";
}

// ---- asking politely ----

const KEY = "jl.install";
interface AskState { dismissed: number; count: number }
function readAsk(): AskState {
  try {
    return { dismissed: 0, count: 0, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return { dismissed: 0, count: 0 };
  }
}
/** Ask at most three times, and not again for two weeks after "Not now". */
export function mayAsk() {
  const a = readAsk();
  return a.count < 3 && Date.now() - a.dismissed > 14 * 24 * 3600 * 1000;
}
export function rememberDismiss() {
  const a = readAsk();
  localStorage.setItem(KEY, JSON.stringify({ dismissed: Date.now(), count: a.count + 1 }));
}

// ---- wiring ----

export function initPwa() {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // we show our own, better-timed invitation
    usePwa.setState({ deferred: e as BeforeInstallPromptEvent, method: "prompt" });
  });
  window.addEventListener("appinstalled", () => usePwa.setState({ deferred: null, installed: true, method: null }));

  // Installed app opened with a .jlab file (desktop Chrome / Edge "Open with")
  const lq = (window as unknown as { launchQueue?: { setConsumer(cb: (p: { files?: FileSystemFileHandle[] }) => void): void } }).launchQueue;
  lq?.setConsumer(async (params) => {
    const handle = params.files?.[0];
    if (!handle) return;
    try {
      const p = await importPieceFile(await handle.getFile());
      openPiece(p);
    } catch (err) {
      alert(err instanceof Error ? err.message : "That file couldn't be opened.");
    }
  });
}
