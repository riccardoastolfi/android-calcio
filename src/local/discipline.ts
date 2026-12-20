/**
 * Local disciplinary rules for the Serie A 2026/27 career:
 * - every 5 yellow cards in the current cycle = 1 match suspended, then the
 *   yellow count resets (yellow cards in a match that ends with a second
 *   yellow do not count toward the cycle)
 * - a second yellow or a straight red = 1 match suspended
 * - a suspension gained on matchday N is served on matchday N+1 (and later
 *   matchdays for longer bans); existing bans are decremented once per
 *   matchday, before new cards from that matchday are applied
 */
import type { MatchEvent, MatchResult } from "../engine";
import type { LocalCareerSave } from "./storage";

export const YELLOW_SUSPENSION_THRESHOLD = 5;

export interface PlayerDiscipline {
  /** Yellow cards in the current cycle (0..4). */
  yellowCards: number;
  /** Matches still to sit out, starting from the next matchday. */
  suspendedMatches: number;
}

export type DisciplineState = Record<string, PlayerDiscipline>;

export function createDisciplineState(): DisciplineState {
  return {};
}

/** Fill the discipline field for older saves and drop invalid entries. */
export function ensureDisciplineState(save: LocalCareerSave): LocalCareerSave {
  const raw = (save as Partial<LocalCareerSave>).discipline;
  const discipline: DisciplineState = {};
  if (raw && typeof raw === "object") {
    for (const [playerId, value] of Object.entries(raw)) {
      if (!value || typeof value !== "object") continue;
      const entry = value as Partial<PlayerDiscipline>;
      const yellowCards = Math.max(0, Math.floor(Number(entry.yellowCards) || 0));
      const suspendedMatches = Math.max(
        0,
        Math.floor(Number(entry.suspendedMatches) || 0),
      );
      if (yellowCards > 0 || suspendedMatches > 0) {
        discipline[playerId] = { yellowCards, suspendedMatches };
      }
    }
  }
  return { ...save, discipline };
}

export function getPlayerDiscipline(
  state: DisciplineState | undefined,
  playerId: string,
): PlayerDiscipline {
  return state?.[playerId] ?? { yellowCards: 0, suspendedMatches: 0 };
}

export function isPlayerSuspended(
  state: DisciplineState | undefined,
  playerId: string,
): boolean {
  return getPlayerDiscipline(state, playerId).suspendedMatches > 0;
}

export function isPlayerOnWarning(
  state: DisciplineState | undefined,
  playerId: string,
): boolean {
  return (
    getPlayerDiscipline(state, playerId).yellowCards ===
    YELLOW_SUSPENSION_THRESHOLD - 1
  );
}

/** Snapshot of the discipline state used to pick the lineups of a matchday. */
export function suspendedPlayerIds(
  state: DisciplineState | undefined,
): Set<string> {
  const ids = new Set<string>();
  if (!state) return ids;
  for (const [playerId, entry] of Object.entries(state)) {
    if (entry.suspendedMatches > 0) ids.add(playerId);
  }
  return ids;
}

interface MatchCardCount {
  yellows: number;
  sentOff: boolean;
}

function cardsByPlayer(events: readonly MatchEvent[]): Map<string, MatchCardCount> {
  const perPlayer = new Map<string, MatchCardCount>();
  for (const event of events) {
    const playerId = event.playerId;
    if (!playerId) continue;
    if (
      event.type !== "yellowCard" &&
      event.type !== "secondYellow" &&
      event.type !== "redCard"
    ) {
      continue;
    }
    let count = perPlayer.get(playerId);
    if (!count) {
      count = { yellows: 0, sentOff: false };
      perPlayer.set(playerId, count);
    }
    if (event.type === "yellowCard") {
      count.yellows += 1;
    } else if (event.type === "secondYellow") {
      // The first yellow of the same match does not count toward the cycle.
      count.yellows = Math.max(0, count.yellows - 1);
      count.sentOff = true;
    } else {
      count.sentOff = true;
    }
  }
  return perPlayer;
}

/**
 * Apply one completed matchday: serve existing bans, then add the cards and
 * sending-offs from all matches played on that matchday.
 */
export function applyMatchdayDiscipline(
  state: DisciplineState | undefined,
  matches: readonly Pick<MatchResult, "events">[],
): DisciplineState {
  const next: DisciplineState = {};
  for (const [playerId, entry] of Object.entries(state ?? {})) {
    const suspendedMatches = Math.max(0, (entry.suspendedMatches ?? 0) - 1);
    const yellowCards = Math.max(0, entry.yellowCards ?? 0);
    if (suspendedMatches > 0 || yellowCards > 0) {
      next[playerId] = { yellowCards, suspendedMatches };
    }
  }

  for (const match of matches) {
    for (const [playerId, count] of cardsByPlayer(match.events)) {
      const current = next[playerId] ?? { yellowCards: 0, suspendedMatches: 0 };
      let yellowCards = current.yellowCards + count.yellows;
      let suspendedMatches = current.suspendedMatches;
      while (yellowCards >= YELLOW_SUSPENSION_THRESHOLD) {
        yellowCards -= YELLOW_SUSPENSION_THRESHOLD;
        suspendedMatches += 1;
      }
      if (count.sentOff) suspendedMatches += 1;
      if (yellowCards > 0 || suspendedMatches > 0) {
        next[playerId] = { yellowCards, suspendedMatches };
      }
    }
  }

  return next;
}

/** Start a new season: yellow-card cycles reset, pending suspensions carry over. */
export function resetDisciplineForNewSeason(
  state: DisciplineState | undefined,
): DisciplineState {
  const next: DisciplineState = {};
  for (const [playerId, entry] of Object.entries(state ?? {})) {
    const suspendedMatches = Math.max(0, Math.floor(entry.suspendedMatches ?? 0));
    if (suspendedMatches > 0) {
      next[playerId] = { yellowCards: 0, suspendedMatches };
    }
  }
  return next;
}
