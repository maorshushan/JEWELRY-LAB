import { useEffect } from "react";
import { mayAsk, promptInstall, rememberDismiss, usePwa } from "../pwa";
import { useStore } from "../store";

const isPhone = () => window.matchMedia("(max-width: 820px)").matches;

const ShareIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-label="Share">
    <path d="M12 15V3.5M8 7.5l4-4 4 4" /><path d="M7 10.5H5.5v10h13v-10H17" />
  </svg>
);
const AddIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
    <rect x="4" y="4" width="16" height="16" rx="4" /><path d="M12 8.5v7M8.5 12h7" />
  </svg>
);

/** A small card inviting the user to install JEWELRY LAB to their home screen or dock. */
export function InstallPrompt() {
  const { method, installed, open } = usePwa();
  const view = useStore((s) => s.view);

  // pop up on its own after a short while: sooner on the home page, later while designing
  useEffect(() => {
    if (!method || installed || open || !mayAsk()) return;
    const t = setTimeout(() => usePwa.setState({ open: true }), view === "home" ? 4000 : 45000);
    return () => clearTimeout(t);
  }, [method, installed, open, view]);

  if (!open || !method || installed) return null;
  const close = (remember: boolean) => {
    if (remember) rememberDismiss();
    usePwa.setState({ open: false });
  };
  const phone = isPhone();
  return (
    <div className={"install-card" + (view === "editor" ? " install-card--editor" : "")} role="dialog" aria-label="Install JEWELRY LAB">
      <img className="install-card__icon" src={import.meta.env.BASE_URL + "icons/icon-192.png"} alt="" width={52} height={52} />
      <div className="install-card__body">
        <strong className="install-card__title">{phone ? "Add JEWELRY LAB to your home screen" : "Install JEWELRY LAB on this computer"}</strong>
        {method === "prompt" && (
          <p>{phone
            ? "It opens full screen like an app and keeps working offline."
            : "It opens in its own window from your dock or Start menu, works offline, and opens .jlab files."}</p>
        )}
        {method === "ios" && (
          <p>Tap <span className="install-key"><ShareIcon /> Share</span> in the browser's toolbar, then <span className="install-key"><AddIcon /> Add to Home Screen</span>.</p>
        )}
        {method === "mac-safari" && (
          <p>In Safari's menu bar, choose <span className="install-key">File → Add to Dock</span>.</p>
        )}
        <div className="install-card__actions">
          <button className="jl-btn jl-btn--ghost jl-btn--sm" onClick={() => close(true)}>Not now</button>
          {method === "prompt" ? (
            <button className="jl-btn jl-btn--primary jl-btn--sm" onClick={async () => {
              const ok = await promptInstall();
              close(!ok);
            }}>Install</button>
          ) : (
            <button className="jl-btn jl-btn--primary jl-btn--sm" onClick={() => close(true)}>Got it</button>
          )}
        </div>
      </div>
    </div>
  );
}
