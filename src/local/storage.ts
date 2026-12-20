import type { Tactics } from "../engine";
import { ensureCupState, type CupState } from "./cups";
import {
  ensureDisciplineState,
  type DisciplineState,
} from "./discipline";
import {
  ensureInjuryState,
  type InjuryState,
} from "./injuries";
import {
  ensureCareerProgress,
  type SeasonHistoryEntry,
  type SeasonStatsState,
} from "./development";
import type { PlayerDevelopment } from "./dataset";
import type { StoredMatchResult } from "./fixtures";
import { ensureTransferState, type TransferSaveState } from "./transfers";

/** localStorage key for the local-first Serie A careers. */
export const LOCAL_CAREERS_STORAGE_KEY = "ofm.serieA202627.careers.v1";

export interface LocalCareerSave extends TransferSaveState {
  name: string;
  createdAt: string;
  updatedAt: string;
  managerName: string;
  tactics: Tactics;
  lineup: Record<string, string>;
  /** Next matchday to play (1-based). totalMatchdays + 1 means the season is over. */
  matchday: number;
  results: Record<string, StoredMatchResult>;
  discipline: DisciplineState;
  /** Career season number: 1 = 2026/27, 2 = 2027/28, ... */
  season?: number;
  /** Player stats accumulated in the current season. */
  seasonStats?: SeasonStatsState;
  /** Developed current ability of the players (playerId -> ability). */
  playerDevelopment?: PlayerDevelopment;
  /** Summaries of the completed seasons. */
  seasonHistory?: SeasonHistoryEntry[];
  /** Players out with an injury in the current season. */
  injuries?: InjuryState;
  /** Knockout cups of the current season (Coppa Italia and European cups). */
  cups?: CupState[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isLocalCareerSave(value: unknown): value is LocalCareerSave {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.clubId === "string" &&
    typeof value.managerName === "string" &&
    typeof value.matchday === "number" &&
    typeof value.careerSeed === "string" &&
    isRecord(value.tactics) &&
    isRecord(value.lineup) &&
    isRecord(value.results)
  );
}

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadLocalCareers(): LocalCareerSave[] {
  const store = storage();
  if (!store) return [];
  try {
    const raw = store.getItem(LOCAL_CAREERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(isLocalCareerSave)
      .map(ensureTransferState)
      .map(ensureDisciplineState)
      .map(ensureCareerProgress)
      .map(ensureInjuryState)
      .map(ensureCupState);
  } catch {
    return [];
  }
}

export function saveLocalCareers(saves: readonly LocalCareerSave[]): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(LOCAL_CAREERS_STORAGE_KEY, JSON.stringify(saves));
  } catch (error) {
    console.warn("[serie-a] Could not save local careers:", error);
  }
}

export function createLocalId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `career-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
