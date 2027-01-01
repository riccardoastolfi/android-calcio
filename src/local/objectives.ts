/**
 * Board objectives: every season the club asks the manager for a league
 * position. At the end of the season the board gives a verdict.
 */
import type { ClubRecord } from "../data/schema";
import { getClub } from "./dataset";
import { normalizeSeason } from "./fixtures";
import { leagueInfo, leagueOfClub } from "./leagues";
import type { LocalCareerSave } from "./storage";
import { leagueIdOfClubInSave, leagueInfoForSave } from "./world";

export type ObjectiveKind =
  | "title"
  | "champions"
  | "europe"
  | "top-half"
  | "survival-comfortable"
  | "survival";

export interface SeasonObjective {
  season: number;
  kind: ObjectiveKind;
  label: string;
  description: string;
  /** The manager must finish on or above this league position. */
  targetPosition: number;
}

export interface ObjectiveVerdict {
  reached: boolean;
  severity: "success" | "warning" | "danger";
  title: string;
  message: string;
  position: number;
  targetPosition: number;
}

export interface ObjectiveStatus {
  tone: "success" | "warning" | "danger";
  text: string;
}

function clampPosition(value: number, max = 20): number {
  if (!Number.isFinite(value)) return max;
  return Math.min(max, Math.max(1, Math.round(value)));
}

/** 1-based rank of a club by estimated squad strength inside its league. */
export function clubStrengthRank(
  clubId: string,
  leagueId?: string,
  clubs?: readonly ClubRecord[],
): number {
  const league = leagueInfo(leagueId ?? leagueOfClub(clubId));
  const ordered = [...(clubs ?? league.clubs)].sort(
    (a, b) =>
      b.estimated.squadStrength - a.estimated.squadStrength ||
      a.documented.name.localeCompare(b.documented.name, "it"),
  );
  const index = ordered.findIndex((club) => club.id === clubId);
  return index >= 0 ? index + 1 : ordered.length;
}

function baseTargetForRank(rank: number, leagueId: string, size: number): number {
  if (leagueId === "serie-b") {
    if (rank <= 1) return 1;
    if (rank <= 3) return 3;
    if (rank <= 8) return 8;
    if (rank <= 15) return 15;
    return 17;
  }
  if (leagueId === "serie-a") {
    if (rank <= 2) return 1;
    if (rank <= 5) return 4;
    if (rank <= 8) return 7;
    if (rank <= 12) return 10;
    if (rank <= 17) return 15;
    return 17;
  }
  const half = Math.round(size / 2);
  if (rank <= 2) return 1;
  if (rank <= 5) return 4;
  if (rank <= 8) return 7;
  if (rank <= half) return half;
  if (rank <= Math.round(size * 0.75)) return Math.round(size * 0.75);
  return Math.max(1, size - 3);
}

function objectiveForTarget(
  leagueId: string,
  leagueName: string,
  targetPosition: number,
): { kind: ObjectiveKind; label: string } {
  if (leagueId === "serie-b") {
    if (targetPosition <= 1) return { kind: "title", label: "Vincere la Serie B" };
    if (targetPosition <= 3) return { kind: "champions", label: "Promozione in Serie A" };
    if (targetPosition <= 8) return { kind: "top-half", label: "Chiudere tra le prime 8" };
    if (targetPosition <= 15) {
      return { kind: "survival-comfortable", label: "Salvezza tranquilla" };
    }
    return { kind: "survival", label: "Salvarsi" };
  }
  if (targetPosition <= 1) return { kind: "title", label: `Vincere la ${leagueName}` };
  if (targetPosition <= 4) {
    return { kind: "champions", label: "Qualificarsi in Champions League" };
  }
  if (targetPosition <= 7) return { kind: "europe", label: "Qualificarsi in Europa" };
  if (targetPosition <= 10) return { kind: "top-half", label: "Chiudere nella prima metà" };
  if (targetPosition <= 15) {
    return { kind: "survival-comfortable", label: "Salvezza tranquilla" };
  }
  return { kind: "survival", label: "Salvarsi" };
}

export function createSeasonObjective(params: {
  clubId: string;
  season?: number;
  /** League position of the previous season, when available. */
  previousPosition?: number | null;
  /** League of the club. Defaults to the club's own league. */
  leagueId?: string;
  /** Clubs of the league, when the composition changed during the career. */
  clubs?: readonly ClubRecord[];
}): SeasonObjective {
  const season = normalizeSeason(params.season);
  const league = leagueInfo(params.leagueId ?? leagueOfClub(params.clubId));
  const clubs = params.clubs ?? league.clubs;
  const size = clubs.length;
  const baseTarget = baseTargetForRank(
    clubStrengthRank(params.clubId, league.id, clubs),
    league.id,
    size,
  );
  const previous =
    typeof params.previousPosition === "number" && params.previousPosition >= 1
      ? clampPosition(params.previousPosition, size)
      : null;
  // After a season above expectations, the board raises the bar.
  const targetPosition = previous !== null ? Math.min(baseTarget, previous) : baseTarget;
  const { kind, label } = objectiveForTarget(league.id, league.name, targetPosition);
  const description =
    targetPosition === 1
      ? `Primo posto in ${league.name}.`
      : `Almeno il ${targetPosition}° posto in ${league.name}.`;
  return { season, kind, label, description, targetPosition };
}

function isObjective(value: unknown): value is SeasonObjective {
  if (typeof value !== "object" || value === null) return false;
  const objective = value as Partial<SeasonObjective>;
  return (
    typeof objective.season === "number" &&
    typeof objective.kind === "string" &&
    typeof objective.label === "string" &&
    typeof objective.description === "string" &&
    typeof objective.targetPosition === "number" &&
    objective.targetPosition >= 1 &&
    objective.targetPosition <= 20
  );
}

/** End-of-season verdict of the board on the finished season. */
export function evaluateSeasonObjective(
  objective: SeasonObjective,
  position: number,
): ObjectiveVerdict {
  const target = clampPosition(objective.targetPosition);
  const finalPosition = clampPosition(position);
  if (finalPosition <= target) {
    return {
      reached: true,
      severity: "success",
      title: "Obiettivo raggiunto",
      message: `La società è soddisfatta: «${objective.label}» centrato con il ${finalPosition}° posto.`,
      position: finalPosition,
      targetPosition: target,
    };
  }
  if (finalPosition <= target + 3) {
    return {
      reached: false,
      severity: "warning",
      title: "Obiettivo mancato di poco",
      message: `La società chiede di più: serviva almeno il ${target}° posto, hai chiuso ${finalPosition}°.`,
      position: finalPosition,
      targetPosition: target,
    };
  }
  return {
    reached: false,
    severity: "danger",
    title: "Obiettivo mancato",
    message: `La società è delusa: ${finalPosition}° posto contro un obiettivo di ${target}°. La fiducia è al minimo.`,
    position: finalPosition,
    targetPosition: target,
  };
}

/** Short status of the objective while the season is in progress. */
export function objectiveStatus(
  objective: SeasonObjective,
  position: number,
): ObjectiveStatus {
  const target = clampPosition(objective.targetPosition);
  const current = clampPosition(position);
  if (current <= target) {
    return {
      tone: "success",
      text: `In linea: sei ${current}° e l'obiettivo è entro il ${target}° posto.`,
    };
  }
  if (current <= target + 3) {
    return {
      tone: "warning",
      text: `Fuori di poco: sei ${current}°, serve rientrare entro il ${target}° posto.`,
    };
  }
  return {
    tone: "danger",
    text: `Lontano dall'obiettivo: sei ${current}°, la società chiede almeno il ${target}° posto.`,
  };
}

/** Add the season objective to older saves, using the last known position. */
export function ensureObjectiveState(save: LocalCareerSave): LocalCareerSave {
  const season = normalizeSeason(save.season);
  const existing = save.objective;
  if (isObjective(existing) && existing.season === season) {
    return save;
  }
  const history = save.seasonHistory ?? [];
  const lastEntry = history.length > 0 ? history[history.length - 1] : undefined;
  const leagueId = leagueIdOfClubInSave(save, save.clubId);
  const league = leagueInfoForSave(save, leagueId);
  return {
    ...save,
    objective: createSeasonObjective({
      clubId: save.clubId,
      season,
      previousPosition: lastEntry?.userPosition ?? null,
      leagueId,
      clubs: league.clubs,
    }),
  };
}

/** Club display name of the board objective, for tests and labels. */
export function objectiveClubName(clubId: string): string {
  return getClub(clubId)?.documented.name ?? clubId;
}
