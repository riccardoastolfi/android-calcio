/**
 * Board objectives: every season the club asks the manager for a league
 * position. At the end of the season the board gives a verdict.
 */
import { getClub, SERIE_A_CLUBS } from "./dataset";
import { normalizeSeason } from "./fixtures";
import type { LocalCareerSave } from "./storage";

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

const KIND_BY_TARGET: readonly { maxTarget: number; kind: ObjectiveKind; label: string }[] = [
  { maxTarget: 1, kind: "title", label: "Vincere la Serie A" },
  { maxTarget: 4, kind: "champions", label: "Qualificarsi in Champions League" },
  { maxTarget: 7, kind: "europe", label: "Qualificarsi in Europa" },
  { maxTarget: 10, kind: "top-half", label: "Chiudere nella prima metà" },
  { maxTarget: 15, kind: "survival-comfortable", label: "Salvezza tranquilla" },
  { maxTarget: 20, kind: "survival", label: "Salvarsi" },
];

function clampPosition(value: number): number {
  if (!Number.isFinite(value)) return 20;
  return Math.min(20, Math.max(1, Math.round(value)));
}

function objectiveKindForTarget(targetPosition: number): {
  kind: ObjectiveKind;
  label: string;
} {
  const target = clampPosition(targetPosition);
  const found = KIND_BY_TARGET.find((entry) => target <= entry.maxTarget);
  return found ?? KIND_BY_TARGET[KIND_BY_TARGET.length - 1];
}

/** 1-based rank of a club by estimated squad strength. */
export function clubStrengthRank(clubId: string): number {
  const ordered = [...SERIE_A_CLUBS].sort(
    (a, b) =>
      b.estimated.squadStrength - a.estimated.squadStrength ||
      a.documented.name.localeCompare(b.documented.name, "it"),
  );
  const index = ordered.findIndex((club) => club.id === clubId);
  return index >= 0 ? index + 1 : ordered.length;
}

function baseTargetForRank(rank: number): number {
  if (rank <= 2) return 1;
  if (rank <= 5) return 4;
  if (rank <= 8) return 7;
  if (rank <= 12) return 10;
  if (rank <= 17) return 15;
  return 17;
}

export function createSeasonObjective(params: {
  clubId: string;
  season?: number;
  /** League position of the previous season, when available. */
  previousPosition?: number | null;
}): SeasonObjective {
  const season = normalizeSeason(params.season);
  const baseTarget = baseTargetForRank(clubStrengthRank(params.clubId));
  const previous =
    typeof params.previousPosition === "number" && params.previousPosition >= 1
      ? clampPosition(params.previousPosition)
      : null;
  // After a season above expectations, the board raises the bar.
  const targetPosition = previous !== null ? Math.min(baseTarget, previous) : baseTarget;
  const { kind, label } = objectiveKindForTarget(targetPosition);
  const description =
    targetPosition === 1
      ? "Primo posto in Serie A."
      : `Almeno il ${targetPosition}° posto in Serie A.`;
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
    message: `La società è delusa: ${finalPosition}° posto contro un obiettivo di ${target}°. La panchina resta, ma la fiducia è in calo.`,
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
  return {
    ...save,
    objective: createSeasonObjective({
      clubId: save.clubId,
      season,
      previousPosition: lastEntry?.userPosition ?? null,
    }),
  };
}

/** Club display name of the board objective, for tests and labels. */
export function objectiveClubName(clubId: string): string {
  return getClub(clubId)?.documented.name ?? clubId;
}
