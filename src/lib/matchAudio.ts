/**
 * Small sound layer for the match views (crowd, goal cheer, referee whistle).
 * The user can turn it off with the "Suoni" button (saved in localStorage).
 */
const SOUND_STORAGE_KEY = "ofm.matchSound";

export function isMatchSoundEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SOUND_STORAGE_KEY) !== "0";
  } catch {
    return true;
  }
}

export function setMatchSoundEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(SOUND_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // Storage can be unavailable (private mode, blocked storage).
  }
  if (!enabled) pauseCrowd();
  else if (crowdActive) playCrowd();
}

let crowdAudio: HTMLAudioElement | null = null;
/** True while a match view wants the crowd ambience. */
let crowdActive = false;

function safePlay(audio: HTMLAudioElement): void {
  try {
    const result = audio.play();
    if (result && typeof result.catch === "function") {
      result.catch(() => undefined);
    }
  } catch {
    // Audio not allowed or not available.
  }
}

function playOnce(src: string, volume: number): void {
  if (!isMatchSoundEnabled()) return;
  if (typeof Audio === "undefined") return;
  try {
    const audio = new Audio(src);
    audio.preload = "auto";
    audio.volume = volume;
    safePlay(audio);
  } catch {
    // Ignore audio errors.
  }
}

function ensureCrowd(): HTMLAudioElement | null {
  if (typeof Audio === "undefined") return null;
  if (!crowdAudio) {
    crowdAudio = new Audio("/sounds/crowd.mp3");
    crowdAudio.loop = true;
    crowdAudio.preload = "auto";
    crowdAudio.volume = 0.3;
  }
  return crowdAudio;
}

function playCrowd(): void {
  if (!isMatchSoundEnabled()) return;
  const audio = ensureCrowd();
  if (!audio || !audio.paused) return;
  audio.volume = 0.3;
  safePlay(audio);
}

function pauseCrowd(): void {
  if (!crowdAudio) return;
  try {
    crowdAudio.pause();
    crowdAudio.currentTime = 0;
  } catch {
    // Ignore audio errors.
  }
}

/** Start the stadium crowd loop (no-op when sounds are off). */
export function startCrowdLoop(): void {
  crowdActive = true;
  playCrowd();
}

/** Stop the stadium crowd loop. */
export function stopCrowdLoop(): void {
  crowdActive = false;
  pauseCrowd();
}

/** Referee whistle: short for kickoff, long for the end of a half. */
export function playWhistle(kind: "start" | "end"): void {
  playOnce(
    kind === "start" ? "/sounds/whistle-short.mp3" : "/sounds/whistle-long.mp3",
    kind === "start" ? 0.45 : 0.5,
  );
}

/** Crowd cheer after a goal. */
export function playGoalCheer(): void {
  playOnce("/sounds/goal.mp3", 0.75);
}
