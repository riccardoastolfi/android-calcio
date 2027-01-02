import { useCallback, useEffect, useRef, useState } from "react";
import { Volume2 } from "lucide-react";
import sceneStadium from "../assets/sigla/scene-stadium.jpg";
import sceneAction from "../assets/sigla/scene-action.jpg";
import sceneCrowd from "../assets/sigla/scene-crowd.jpg";

const SIGLA_DURATION_MS = 10_000;
const SPLASH_DAY_KEY = "ofm.splashShownDay";

const SIGLA_SCENES = [
  { src: sceneStadium, caption: "La notte del calcio" },
  { src: sceneAction, caption: "Il gioco" },
  { src: sceneCrowd, caption: "Il tifo" },
];

function todayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
}

function alreadyShownToday(): boolean {
  try {
    return window.localStorage.getItem(SPLASH_DAY_KEY) === todayKey();
  } catch {
    return false;
  }
}

function rememberShownToday(): void {
  try {
    window.localStorage.setItem(SPLASH_DAY_KEY, todayKey());
  } catch {
    // Ignore storage errors: the sigla will show again next time.
  }
}

export default function SplashScreen() {
  const [visible, setVisible] = useState(() => !alreadyShownToday());
  const [needsTap, setNeedsTap] = useState(false);
  const [playKey, setPlayKey] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timerRef = useRef<number | null>(null);

  const close = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    audioRef.current?.pause();
    rememberShownToday();
    setVisible(false);
  }, []);

  const startTimer = useCallback(() => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(close, SIGLA_DURATION_MS);
  }, [close]);

  const playSigla = useCallback(() => {
    const audio = audioRef.current;
    setPlayKey((key) => key + 1);
    startTimer();
    if (!audio) return;
    try {
      audio.currentTime = 0;
    } catch {
      // Ignore: the file may not be loaded yet.
    }
    const result = audio.play();
    if (result && typeof result.then === "function") {
      result
        .then(() => setNeedsTap(false))
        .catch(() => setNeedsTap(true));
    }
  }, [startTimer]);

  useEffect(() => {
    if (!visible) return;
    playSigla();
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      audioRef.current?.pause();
    };
  }, [playSigla, visible]);

  useEffect(() => {
    if (!visible) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <div className="cm-splash" role="dialog" aria-modal="true" aria-label="Sigla di apertura">
      <audio ref={audioRef} src="/sigla.mp3" preload="auto" />
      <div className="cm-sigla-stage" aria-hidden="true">
        {SIGLA_SCENES.map((scene, index) => (
          <div key={scene.caption} className={`cm-sigla-slide cm-sigla-slide-${index + 1}`}>
            <img src={scene.src} alt="" />
            <span className="cm-sigla-caption">{scene.caption}</span>
          </div>
        ))}
      </div>
      <div className="cm-sigla-end">
        <div className="cm-splash-inner">
          <img
            className="cm-splash-logo"
            src="/android-calcio-logo.svg"
            alt="Android Calcio"
          />
          <p className="cm-splash-sub">Stagione 2026/27</p>
          {needsTap && (
            <button type="button" className="cm-splash-sound" onClick={playSigla}>
              <Volume2 className="h-4 w-4" aria-hidden="true" />
              Tocca per sentire la sigla
            </button>
          )}
        </div>
      </div>
      <button type="button" className="cm-splash-skip" onClick={close}>
        Salta
      </button>
      <div className="cm-splash-bar">
        <span key={playKey} />
      </div>
    </div>
  );
}
