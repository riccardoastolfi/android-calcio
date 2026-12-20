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
  ensureTrainingFocus,
  type SeasonHistoryEntry,
  type SeasonStatsState,
  type TrainingFocus,
} from "./development";
import type { PlayerDevelopment } from "./dataset";
import type { StoredMatchResult } from "./fixtures";
import { ensureObjectiveState, type SeasonObjective } from "./objectives";
import { ensureTransferState, type TransferSaveState } from "./transfers";
import { ensureYouthState, type YouthProspect } from "./youth";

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
  /** Board objective for the current season. */
  objective?: SeasonObjective;
  /** Weekly training focus chosen by the manager. */
  trainingFocus?: TrainingFocus;
  /** Youth academy prospects (Primavera). */
  youth?: YouthProspect[];
  /** Youth prospects promoted to the first team (kept to reload their records). */
  youthAlumni?: YouthProspect[];
}

/** Format marker of the save export file. */
export const CAREER_EXPORT_FORMAT = "android-calcio-career";
export const CAREER_EXPORT_VERSION = 1;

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
    return parsed.filter(isLocalCareerSave).map(normalizeCareerSave);
  } catch {
    return [];
  }
}

/** Apply every migration step to a loaded or imported save. */
export function normalizeCareerSave(save: LocalCareerSave): LocalCareerSave {
  return [
    ensureTransferState,
    ensureDisciplineState,
    ensureCareerProgress,
    ensureInjuryState,
    ensureCupState,
    ensureObjectiveState,
    ensureYouthState,
    ensureTrainingFocus,
  ].reduce((current, step) => step(current), save);
}

/** Write the careers to localStorage. Returns false when the write fails. */
export function saveLocalCareers(saves: readonly LocalCareerSave[]): boolean {
  const store = storage();
  if (!store) return false;
  try {
    store.setItem(LOCAL_CAREERS_STORAGE_KEY, JSON.stringify(saves));
    return true;
  } catch (error) {
    console.warn("[serie-a] Could not save local careers:", error);
    return false;
  }
}

/** JSON text of a save backup file. */
export function serializeCareerExport(save: LocalCareerSave): string {
  return JSON.stringify(
    {
      format: CAREER_EXPORT_FORMAT,
      version: CAREER_EXPORT_VERSION,
      exportedAt: new Date().toISOString(),
      save,
    },
    null,
    2,
  );
}

/** Read one or more careers from an exported JSON file. */
export function parseCareerImport(text: string): LocalCareerSave[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("Il file non è un JSON valido.");
  }
  const candidates: unknown[] = [];
  if (Array.isArray(parsed)) {
    candidates.push(...parsed);
  } else if (isRecord(parsed) && isRecord(parsed.save)) {
    candidates.push(parsed.save);
  } else if (isRecord(parsed)) {
    candidates.push(parsed);
  }
  const saves = candidates.filter(isLocalCareerSave).map(normalizeCareerSave);
  if (saves.length === 0) {
    throw new Error("Nessuna carriera valida trovata nel file.");
  }
  return saves;
}

export function createLocalId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `career-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
