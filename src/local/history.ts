/**
 * Career history helpers: current-season top scorers, all-time palmares
 * (league titles and cups) and personal records.
 */
import { CUP_ORDER, isNationalCup, type CupCompetition } from "./cups";
import { calculateAge } from "../data/simAdapter";
import {
  getClub,
  getPlayer,
  getPlayerClubId,
  getPlayerName,
  type PlayerClubOverrides,
  type PlayerDevelopment,
} from "./dataset";
import type { SeasonHistoryEntry, SeasonStatsState } from "./development";
import { seasonEndDate } from "./fixtures";

export interface TopScorerRow {
  playerId: string;
  name: string;
  goals: number;
  assists: number;
  apps: number;
}

/** Best scorers of the season in progress, from the tracked player stats. */
export function currentSeasonTopScorers(
  stats: SeasonStatsState | undefined,
  limit = 10,
): TopScorerRow[] {
  if (!stats) return [];
  const rows: TopScorerRow[] = [];
  for (const [playerId, entry] of Object.entries(stats)) {
    if (entry.goals <= 0) continue;
    const name = getPlayerName(playerId);
    if (!name) continue;
    rows.push({
      playerId,
      name,
      goals: entry.goals,
      assists: entry.assists,
      apps: entry.apps,
    });
  }
  return rows
    .sort(
      (a, b) =>
        b.goals - a.goals ||
        b.assists - a.assists ||
        a.name.localeCompare(b.name, "it"),
    )
    .slice(0, Math.max(0, limit));
}

export interface PalmaresRow {
  clubId: string;
  name: string;
  championships: number;
  cups: Record<CupCompetition, number>;
  totalCups: number;
  total: number;
}

function emptyCups(): Record<CupCompetition, number> {
  const cups = {} as Record<CupCompetition, number>;
  for (const competition of CUP_ORDER) cups[competition] = 0;
  return cups;
}

/** All-time titles and cups from the archived seasons. */
export function computePalmares(history: readonly SeasonHistoryEntry[]): PalmaresRow[] {
  const rows = new Map<string, PalmaresRow>();
  const ensureRow = (clubId: string): PalmaresRow => {
    const existing = rows.get(clubId);
    if (existing) return existing;
    const created: PalmaresRow = {
      clubId,
      name: getClub(clubId)?.documented.name ?? clubId,
      championships: 0,
      cups: emptyCups(),
      totalCups: 0,
      total: 0,
    };
    rows.set(clubId, created);
    return created;
  };
  for (const entry of history) {
    const champion = ensureRow(entry.championClubId);
    champion.championships += 1;
    champion.total += 1;
    for (const winner of entry.cupWinners ?? []) {
      const row = ensureRow(winner.clubId);
      if (!CUP_ORDER.includes(winner.competition)) continue;
      row.cups[winner.competition] += 1;
      row.totalCups += 1;
      row.total += 1;
    }
  }
  return [...rows.values()]
    .filter((row) => row.total > 0)
    .sort(
      (a, b) =>
        b.championships - a.championships ||
        b.totalCups - a.totalCups ||
        a.name.localeCompare(b.name, "it"),
    );
}

export interface CareerSummary {
  seasons: number;
  championships: number;
  coppaItalia: number;
  europeanCups: number;
  totalTrophies: number;
  totalPoints: number;
  totalGoalsFor: number;
  totalGoalsAgainst: number;
  bestPosition: number | null;
  clubsCoached: number;
}

/** Trophy cabinet and totals of the manager across the archived seasons. */
export function computeCareerSummary(
  history: readonly SeasonHistoryEntry[],
  currentClubId?: string,
): CareerSummary {
  let championships = 0;
  let coppaItalia = 0;
  let europeanCups = 0;
  let totalPoints = 0;
  let totalGoalsFor = 0;
  let totalGoalsAgainst = 0;
  let bestPosition: number | null = null;
  const clubs = new Set<string>();
  if (currentClubId) clubs.add(currentClubId);
  for (const entry of history) {
    const userClub = entry.userClubId ?? currentClubId;
    if (userClub) clubs.add(userClub);
    if (entry.userPosition === 1) championships += 1;
    for (const winner of entry.cupWinners ?? []) {
      if (!userClub || winner.clubId !== userClub) continue;
      if (isNationalCup(winner.competition)) coppaItalia += 1;
      else europeanCups += 1;
    }
    totalPoints += entry.userPoints;
    totalGoalsFor += entry.userGoalsFor;
    totalGoalsAgainst += entry.userGoalsAgainst;
    if (bestPosition === null || entry.userPosition < bestPosition) {
      bestPosition = entry.userPosition;
    }
  }
  return {
    seasons: history.length,
    championships,
    coppaItalia,
    europeanCups,
    totalTrophies: championships + coppaItalia + europeanCups,
    totalPoints,
    totalGoalsFor,
    totalGoalsAgainst,
    bestPosition,
    clubsCoached: clubs.size,
  };
}

export interface SeasonAward {
  playerId: string;
  name: string;
  clubId: string | null;
  detail: string;
}

export interface SeasonAwards {
  mvp: SeasonAward | null;
  topScorer: SeasonAward | null;
  topAssister: SeasonAward | null;
  bestGoalkeeper: SeasonAward | null;
  bestYoung: SeasonAward | null;
}

/** End-of-season individual awards from the tracked player stats. */
export function computeSeasonAwards(params: {
  seasonStats?: SeasonStatsState;
  season: number;
  playerClubs?: PlayerClubOverrides;
  development?: PlayerDevelopment;
}): SeasonAwards {
  const stats = params.seasonStats ?? {};
  const endDate = seasonEndDate(params.season);
  interface Candidate {
    playerId: string;
    name: string;
    clubId: string | null;
    apps: number;
    goals: number;
    assists: number;
    average: number;
    isGoalkeeper: boolean;
    age: number | null;
  }
  const candidates: Candidate[] = [];
  for (const [playerId, entry] of Object.entries(stats)) {
    if (entry.apps <= 0 || entry.minutes <= 0) continue;
    const player = getPlayer(playerId);
    const name = getPlayerName(playerId) ?? player?.documented.name;
    if (!name || !player) continue;
    const age = calculateAge(player.documented.birthDate, endDate) ?? null;
    candidates.push({
      playerId,
      name,
      clubId: getPlayerClubId(player, params.playerClubs),
      apps: entry.apps,
      goals: entry.goals,
      assists: entry.assists,
      average: entry.ratingSum / entry.apps,
      isGoalkeeper: player.documented.positionGroup === "GK",
      age,
    });
  }
  const award = (candidate: Candidate | undefined, detail: string): SeasonAward | null =>
    candidate
      ? {
          playerId: candidate.playerId,
          name: candidate.name,
          clubId: candidate.clubId,
          detail,
        }
      : null;
  const byGoals = [...candidates].sort(
    (a, b) =>
      b.goals - a.goals ||
      b.assists - a.assists ||
      a.name.localeCompare(b.name, "it"),
  );
  const scorer = byGoals.find((item) => item.goals > 0);
  const assister = [...candidates]
    .filter((item) => item.assists > 0)
    .sort(
      (a, b) =>
        b.assists - a.assists ||
        b.goals - a.goals ||
        a.name.localeCompare(b.name, "it"),
    )[0];
  const mvpPool = candidates.filter((item) => item.apps >= 5);
  const mvp = [...mvpPool].sort(
    (a, b) =>
      b.average +
        0.15 * b.goals +
        0.12 * b.assists -
        (a.average + 0.15 * a.goals + 0.12 * a.assists) ||
      a.name.localeCompare(b.name, "it"),
  )[0];
  const keeper = candidates
    .filter((item) => item.isGoalkeeper && item.apps >= 5)
    .sort(
      (a, b) => b.average - a.average || a.name.localeCompare(b.name, "it"),
    )[0];
  const young = candidates
    .filter((item) => item.age !== null && item.age <= 21 && item.apps >= 3)
    .sort(
      (a, b) =>
        b.average - a.average ||
        b.goals + b.assists - (a.goals + a.assists) ||
        a.name.localeCompare(b.name, "it"),
    )[0];
  return {
    mvp:
      award(
        mvp ?? candidates[0],
        mvp
          ? `media ${mvp.average.toFixed(2)} · ${mvp.goals} gol · ${mvp.assists} assist`
          : "",
      ),
    topScorer: award(scorer, scorer ? `${scorer.goals} gol` : ""),
    topAssister: award(assister, assister ? `${assister.assists} assist` : ""),
    bestGoalkeeper: award(
      keeper,
      keeper ? `media ${keeper.average.toFixed(2)}` : "",
    ),
    bestYoung: award(
      young,
      young && young.age !== null
        ? `media ${young.average.toFixed(2)} · ${young.goals} gol · ${young.age} anni`
        : "",
    ),
  };
}

export interface CareerRecord {
  label: string;
  value: string;
  detail: string;
}

/** Personal records of the manager across the archived seasons. */
export function computeCareerRecords(
  history: readonly SeasonHistoryEntry[],
): CareerRecord[] {
  if (history.length === 0) return [];
  const bestFinish = history.reduce((best, entry) =>
    entry.userPosition < best.userPosition ? entry : best,
  );
  const mostPoints = history.reduce((best, entry) =>
    entry.userPoints > best.userPoints ? entry : best,
  );
  const bestAttack = history.reduce((best, entry) =>
    entry.userGoalsFor > best.userGoalsFor ? entry : best,
  );
  const bestDefense = history.reduce((best, entry) =>
    entry.userGoalsAgainst < best.userGoalsAgainst ? entry : best,
  );
  return [
    {
      label: "Miglior piazzamento",
      value: `${bestFinish.userPosition}° posto`,
      detail: `Stagione ${bestFinish.label}`,
    },
    {
      label: "Più punti",
      value: `${mostPoints.userPoints} punti`,
      detail: `Stagione ${mostPoints.label} (${mostPoints.userPosition}°)`,
    },
    {
      label: "Miglior attacco",
      value: `${bestAttack.userGoalsFor} gol fatti`,
      detail: `Stagione ${bestAttack.label}`,
    },
    {
      label: "Miglior difesa",
      value: `${bestDefense.userGoalsAgainst} gol subiti`,
      detail: `Stagione ${bestDefense.label}`,
    },
  ];
}
