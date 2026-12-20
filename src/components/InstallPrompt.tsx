import { useEffect, useState } from "react";
import {
  getInstallPrompt,
  isIosSafari,
  isStandaloneMode,
  promptInstall,
  subscribeInstallPrompt,
  wasAppInstalled,
} from "../lib/pwaInstall";
import "../install-prompt.css";

const DISMISS_KEY = "ofm.installPrompt.dismissedAt";
const DISMISS_FOR_MS = 7 * 24 * 60 * 60 * 1000;
const IOS_HINT_DELAY_MS = 1200;

type InstallMode = "prompt" | "ios";

function wasDismissedRecently(): boolean {
  try {
    const raw = window.localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const dismissedAt = Number(raw);
    return (
      Number.isFinite(dismissedAt) && Date.now() - dismissedAt < DISMISS_FOR_MS
    );
  } catch {
    return false;
  }
}

function rememberDismissal(): void {
  try {
    window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
  } catch {
    // Storage may be unavailable (private mode); hide the popup for this session only.
  }
}

export default function InstallPrompt() {
  const [mode, setMode] = useState<InstallMode | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isStandaloneMode() || wasAppInstalled() || wasDismissedRecently()) return;

    const showPromptIfReady = () => {
      if (getInstallPrompt()) setMode("prompt");
    };
    showPromptIfReady();
    const unsubscribe = subscribeInstallPrompt(showPromptIfReady);

    let timer: number | undefined;
    if (!getInstallPrompt() && isIosSafari()) {
      timer = window.setTimeout(() => {
        if (!isStandaloneMode() && !getInstallPrompt()) setMode("ios");
      }, IOS_HINT_DELAY_MS);
    }

    return () => {
      unsubscribe();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (!mode) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        rememberDismissal();
        setMode(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mode]);

  if (!mode) return null;

  const dismiss = () => {
    rememberDismissal();
    setMode(null);
  };

  const handleInstall = async () => {
    setBusy(true);
    try {
      const outcome = await promptInstall();
      if (outcome === "dismissed") rememberDismissal();
      setMode(null);
    } catch {
      setMode(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="cm-install-overlay">
      <div
        className="cm-install-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cm-install-title"
        aria-describedby="cm-install-text"
      >
        <div className="cm-install-titlebar">
          <span id="cm-install-title">Installa l&apos;app</span>
          <button
            type="button"
            className="cm-install-close"
            aria-label="Chiudi"
            onClick={dismiss}
          >
            ×
          </button>
        </div>
        <div className="cm-install-body">
          <img
            className="cm-install-icon"
            src="/icons/icon-192.png"
            alt=""
            width={64}
            height={64}
          />
          <div>
            <p className="cm-install-heading">OpenFoot Manager</p>
            <p id="cm-install-text" className="cm-install-text">
              {mode === "ios"
                ? "Aggiungi l'app alla schermata Home: tocca il pulsante Condividi, poi «Aggiungi alla schermata Home»."
                : "Installa l'app sul dispositivo: si apre a schermo intero, come un'app vera."}
            </p>
          </div>
        </div>
        <div className="cm-install-actions">
          {mode === "prompt" && (
            <button
              type="button"
              className="cm-install-btn cm-install-btn-gold"
              onClick={() => {
                void handleInstall();
              }}
              disabled={busy}
            >
              {busy ? "Apertura..." : "Installa app"}
            </button>
          )}
          <button type="button" className="cm-install-btn" onClick={dismiss}>
            {mode === "ios" ? "Ho capito" : "Non ora"}
          </button>
        </div>
      </div>
    </div>
  );
}
