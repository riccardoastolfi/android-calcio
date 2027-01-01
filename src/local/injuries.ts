/**
 * Local injury model for the Serie A career:
 * - after every league matchday some players who played pick up an injury
 * - an injury makes a player miss a number of league matchdays (1 to 5)
 * - injured players cannot be picked in the lineup, like suspended players
 * - injuries heal one matchday at a time and reset at the start of a season
 * All rolls are deterministic (career seed + season + matchday + player id).
 */
import type { MatchResult } from "../engine";
import { normalizeSeason } from "./fixtures";
import type { LocalCareerSave } from "./storage";

export interface PlayerInjury {
  /** Upcoming league matchdays the player will miss. */
  matchesOut: number;
  /** Short diagnosis label shown in the UI. */
  label: string;
}

export type InjuryState = Record<string, PlayerInjury>;

export interface NewInjury {
  playerId: string;
  matchesOut: number;
  label: string;
}

/** Base injury chance per 1000 for a player who plays the full match. */
export const INJURY_CHANCE_PER_1000 = 24;

const INJURY_LABELS: Record<number, string> = {
  1: "Contusione",
  2: "Stiramento",
  3: "Lesione muscolare",
  4: "Distorsione",
  5: "Infortunio grave",
};

export function createInjuryState(): InjuryState {
  return {};
}

export function injuryLabel(matchesOut: number): string {
  return INJURY_LABELS[matchesOut] ?? INJURY_LABELS[Math.min(5, Math.max(1, matchesOut))];
}

export function getPlayerInjury(
  state: InjuryState | undefined,
  playerId: string,
): PlayerInjury | null {
  const entry = state?.[playerId];
  if (!entry || entry.matchesOut <= 0) return null;
  return entry;
}

export function isPlayerInjured(
  state: InjuryState | undefined,
  playerId: string,
): boolean {
  return getPlayerInjury(state, playerId) !== null;
}

export function injuredPlayerIds(state: InjuryState | undefined): Set<string> {
  const ids = new Set<string>();
  if (!state) return ids;
  for (const [playerId, entry] of Object.entries(state)) {
    if (entry.matchesOut > 0) ids.add(playerId);
  }
  return ids;
}

/** Fill the injuries field for older saves and drop invalid entries. */
export function ensureInjuryState(save: LocalCareerSave): LocalCareerSave {
  const raw = (save as Partial<LocalCareerSave>).injuries;
  const injuries: InjuryState = {};
  if (raw && typeof raw === "object") {
    for (const [playerId, value] of Object.entries(raw)) {
      if (!value || typeof value !== "object") continue;
      const entry = value as Partial<PlayerInjury>;
      const matchesOut = Math.min(
        5,
        Math.max(0, Math.floor(Number(entry.matchesOut) || 0)),
      );
      if (matchesOut > 0) {
        injuries[playerId] = {
          matchesOut,
          label:
            typeof entry.label === "string" && entry.label.trim().length > 0
              ? entry.label
              : injuryLabel(matchesOut),
        };
      }
    }
  }
  return { ...save, injuries };
}

/** A new season starts with every player fit. */
export function resetInjuriesForNewSeason(): InjuryState {
  return {};
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function rollInjuryLength(hash: number): number {
  const roll = hash % 100;
  if (roll < 55) return 1;
  if (roll < 82) return 2;
  if (roll < 94) return 3;
  if (roll < 98) return 4;
  return 5;
}

export interface ApplyMatchdayInjuriesInput {
  state?: InjuryState;
  matches: readonly Pick<MatchResult, "players">[];
  careerSeed: string;
  season?: number;
  matchday: number;
  /** Injury chance in percent of the normal value (staff medico). */
  chancePercent?: number;
  /** Matchdays removed from every new injury (staff fisioterapista). */
  severityReduction?: number;
}

export interface ApplyMatchdayInjuriesResult {
  injuries: InjuryState;
  newInjuries: NewInjury[];
}

/**
 * Apply one completed league matchday: existing injuries heal by one matchday,
 * then players who played may pick up a new injury.
 */
export function applyMatchdayInjuries(
  input: ApplyMatchdayInjuriesInput,
): ApplyMatchdayInjuriesResult {
  const season = normalizeSeason(input.season);
  const next: InjuryState = {};
  for (const [playerId, entry] of Object.entries(input.state ?? {})) {
    const matchesOut = Math.max(0, Math.floor(entry.matchesOut ?? 0) - 1);
    if (matchesOut > 0) {
      next[playerId] = { matchesOut, label: entry.label || injuryLabel(matchesOut) };
    }
  }

  const newInjuries: NewInjury[] = [];
  for (const match of input.matches) {
    for (const stat of Object.values(match.players ?? {})) {
      if (!stat || stat.minutes <= 0) continue;
      if (next[stat.playerId]) continue;
      const hash = hashString(
        `${input.careerSeed}:s${season}:injury:${input.matchday}:${stat.playerId}`,
      );
      const chance = Math.round(
        ((INJURY_CHANCE_PER_1000 * Math.min(90, stat.minutes)) / 90) *
          (Math.max(0, input.chancePercent ?? 100) / 100),
      );
      if (hash % 1000 >= chance) continue;
      const reduction = Math.max(0, Math.floor(input.severityReduction ?? 0));
      const matchesOut = Math.max(
        1,
        rollInjuryLength(hash >>> 11) - reduction,
      );
      next[stat.playerId] = { matchesOut, label: injuryLabel(matchesOut) };
      newInjuries.push({ playerId: stat.playerId, matchesOut, label: injuryLabel(matchesOut) });
    }
  }

  return { injuries: next, newInjuries };
}
