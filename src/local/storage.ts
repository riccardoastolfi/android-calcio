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
import {
  ensureMinimumUserSquad,
  ensureTransferState,
  type TransferSaveState,
} from "./transfers";
import { ensureProgressState, type CareerProgressState } from "./gamification";
import { ensureManagerLife, type ManagerLifeState } from "./managerLife";
import { ensureClubLife, type ClubLifeState } from "./clubLife";
import { ensureFreeAgentPool, type GeneratedFreeAgent } from "./freeAgents";
import { ensureCustomization, type ClubCustomization } from "./customization";
import { ensureYouthState, type YouthProspect } from "./youth";
import {
  ensureGenerationsState,
  type GeneratedRegen,
  type RetiredPlayer,
} from "./generations";
import type { MarketNewsEntry } from "./marketWindow";
import type { SuperCupResult } from "./superCup";
import { ensureAlbumState, type AlbumState } from "./album";
import type { ClubEventEntry } from "./clubEvents";
import { ensureNationalState, type NationalState } from "./national";
import {
  sanitizeWorldState,
  type WorldSaveFields,
} from "./world";

/** localStorage key for the local-first Serie A careers. */
export const LOCAL_CAREERS_STORAGE_KEY = "ofm.serieA202627.careers.v1";

export type PressAnswer = "carico" | "equilibrio" | "prudente";

export type TrainingIntensity = "light" | "medium" | "heavy";

export interface ScoutReport {
  season: number;
  /** Matchday from which the scout report is ready. */
  readyMatchday: number;
}

export interface TrainingReportGain {
  playerId: string;
  name: string;
  from: number;
  to: number;
}

export interface TrainingReport {
  season: number;
  matchday: number;
  focus: TrainingFocus;
  intensity: TrainingIntensity;
  gains: TrainingReportGain[];
  /** Players who lost a small amount of ability during the week. */
  declines?: TrainingReportGain[];
  injury: { playerId: string; name: string; label: string; matchesOut: number } | null;
}

export interface ManagerOffer {
  clubId: string;
  reason: string;
  targetPosition: number;
}

export interface ActiveLoan {
  playerId: string;
  fromClubId: string;
  /** Season in which the loan ends and the player goes back. */
  season: number;
}

export interface LocalCareerSave extends TransferSaveState, WorldSaveFields {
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
  /** Squad morale, 0-100. Defaults to 70. */
  teamMorale?: number;
  /** Last press conference answer of the current season. */
  press?: { season: number; matchday: number; answer: PressAnswer };
  /** Scout reports requested on other clubs' players. */
  scouted?: Record<string, ScoutReport>;
  /** Weekly training intensity chosen by the manager. */
  trainingIntensity?: TrainingIntensity;
  /** Report of the last weekly training session. */
  trainingReport?: TrainingReport;
  /** Season-by-season ability history for the players of the squad. */
  abilityHistory?: Record<string, { season: number; ability: number }[]>;
  /** Job offers received on the bench after the last season. */
  managerOffers?: ManagerOffer[];
  /** Players on loan at the user's club in the current season. */
  loans?: ActiveLoan[];
  /** Generated free agents of the career (stored to register their records). */
  freeAgentPool?: GeneratedFreeAgent[];
  /** Players who retired at the end of a season. */
  retiredPlayers?: RetiredPlayer[];
  /** Young players generated to replace retired AI players. */
  regenPool?: GeneratedRegen[];
  /** Kit, sponsor and stadium chosen by the manager. */
  customization?: ClubCustomization;
  /** Manager XP, counters and unlocked badges. */
  progress?: CareerProgressState;
  /** Manager life: avatar, talent, stadium, fans, meeting, player morale. */
  life?: ManagerLifeState;
  /** Club life: staff, money, individual training, ritiro, friendlies, sacking. */
  club?: ClubLifeState;
  /** Transfer news of the other clubs (end-of-season window). */
  marketNews?: MarketNewsEntry[];
  /** Super cups played at the start of every season. */
  superCups?: SuperCupResult[];
  /** Album of champions: stickers of clubs and players faced. */
  album?: AlbumState;
  /** Small surprise events of the club life. */
  events?: ClubEventEntry[];
  /** National team career (offer, role and tournaments). */
  national?: NationalState;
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
    ensureFreeAgentPool,
    ensureGenerationsState,
    ensureTrainingFocus,
    ensureCustomization,
    ensureMinimumUserSquad,
    ensureProgressState,
    ensureManagerLife,
    ensureClubLife,
    sanitizeWorldState,
    ensureAlbumState,
    ensureNationalState,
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
