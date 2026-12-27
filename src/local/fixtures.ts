/**
 * Local Serie A season scheduling and standings.
 * Pure functions: no React, no storage, no engine dependency.
 */

export interface LocalFixture {
  id: string;
  /** 1-based matchday number. */
  matchday: number;
  homeId: string;
  awayId: string;
}

/** Season 1 is 2026/27, season 2 is 2027/28 and so on. */
export const FIRST_SEASON_YEAR = 2026;
const SEASON_SNAPSHOT_MONTH_DAY = "12-18";

export function normalizeSeason(season: unknown): number {
  const value = Number(season);
  return Number.isFinite(value) && value >= 1 ? Math.floor(value) : 1;
}

/** Calendar year in which the season starts (2026 for 2026/27). */
export function seasonStartYear(season = 1): number {
  return FIRST_SEASON_YEAR + normalizeSeason(season) - 1;
}

/** Calendar year in which the season ends (2027 for 2026/27). */
export function seasonEndYear(season = 1): number {
  return seasonStartYear(season) + 1;
}

/** ISO date on which contracts of the season expire (30 June). */
export function seasonEndDate(season = 1): string {
  return `${seasonEndYear(season)}-06-30`;
}

/** Date used to compute player ages during the season (same day as the dataset snapshot). */
export function seasonReferenceDate(season = 1): string {
  return `${seasonStartYear(season)}-${SEASON_SNAPSHOT_MONTH_DAY}`;
}

/** Short label of the season, for example "2026/27". */
export function formatSeasonLabel(season = 1): string {
  const start = seasonStartYear(season);
  return `${start}/${String((start + 1) % 100).padStart(2, "0")}`;
}

export interface LocalScorer {
  teamId: string;
  /** Dataset id of the scorer when known (older saves may not have it). */
  playerId?: string;
  playerName: string;
  minute: number;
  extraMinute: number;
}

/** Player rating line stored for the user's own match. */
export interface StoredPlayerRating {
  playerId: string;
  teamId: string;
  started: boolean;
  minutes: number;
  rating: number;
  goals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
}

/** Compact match result stored in a local career save. */
export interface StoredMatchResult {
  homeGoals: number;
  awayGoals: number;
  scorers: LocalScorer[];
  /** Player ratings of the user's match (older saves may not have them). */
  players?: StoredPlayerRating[];
}

export interface StandingRow {
  clubId: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
}

/**
 * Double round-robin schedule using the circle method.
 * Every club plays every other club twice (home and away).
 * The input order decides the schedule, so keep it stable between calls.
 */
export function buildRoundRobinFixtures(clubIds: readonly string[]): LocalFixture[] {
  const teamCount = clubIds.length;
  if (teamCount < 2 || teamCount % 2 !== 0) {
    throw new Error("buildRoundRobinFixtures: an even number of clubs (2 or more) is required");
  }

  const fixed = clubIds[0];
  const rotating = clubIds.slice(1);
  const rotationSize = rotating.length;
  const roundsPerHalf = teamCount - 1;
  const fixtures: LocalFixture[] = [];

  for (let round = 0; round < roundsPerHalf; round += 1) {
    const pairs: { homeId: string; awayId: string }[] = [];

    const opponent = rotating[round % rotationSize];
    pairs.push(
      round % 2 === 0
        ? { homeId: fixed, awayId: opponent }
        : { homeId: opponent, awayId: fixed },
    );

    for (let offset = 1; offset < teamCount / 2; offset += 1) {
      const first = rotating[(round + offset) % rotationSize];
      const second = rotating[(round - offset + rotationSize * 2) % rotationSize];
      const firstAtHome = (round + offset) % 2 === 0;
      pairs.push(
        firstAtHome
          ? { homeId: first, awayId: second }
          : { homeId: second, awayId: first },
      );
    }

    pairs.sort((a, b) => a.homeId.localeCompare(b.homeId));

    const firstHalfMatchday = round + 1;
    const secondHalfMatchday = firstHalfMatchday + roundsPerHalf;

    for (const pair of pairs) {
      fixtures.push({
        id: `md${firstHalfMatchday}:${pair.homeId}:${pair.awayId}`,
        matchday: firstHalfMatchday,
        homeId: pair.homeId,
        awayId: pair.awayId,
      });
      fixtures.push({
        id: `md${secondHalfMatchday}:${pair.awayId}:${pair.homeId}`,
        matchday: secondHalfMatchday,
        homeId: pair.awayId,
        awayId: pair.homeId,
      });
    }
  }

  return fixtures.sort(
    (a, b) => a.matchday - b.matchday || a.id.localeCompare(b.id),
  );
}

export function totalMatchdaysOf(fixtures: readonly LocalFixture[]): number {
  return fixtures.reduce((highest, fixture) => Math.max(highest, fixture.matchday), 0);
}

export function fixturesForMatchday(
  fixtures: readonly LocalFixture[],
  matchday: number,
): LocalFixture[] {
  return fixtures.filter((fixture) => fixture.matchday === matchday);
}

/** Compute the live standings table from the played fixtures. */
export function computeStandings(
  clubIds: readonly string[],
  fixtures: readonly LocalFixture[],
  results: Readonly<Record<string, StoredMatchResult>>,
): StandingRow[] {
  const rows = new Map<string, StandingRow>();
  for (const clubId of clubIds) {
    rows.set(clubId, {
      clubId,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      points: 0,
    });
  }

  for (const fixture of fixtures) {
    const result = results[fixture.id];
    if (!result) continue;
    const home = rows.get(fixture.homeId);
    const away = rows.get(fixture.awayId);
    if (!home || !away) continue;

    home.played += 1;
    away.played += 1;
    home.goalsFor += result.homeGoals;
    home.goalsAgainst += result.awayGoals;
    away.goalsFor += result.awayGoals;
    away.goalsAgainst += result.homeGoals;

    if (result.homeGoals > result.awayGoals) {
      home.won += 1;
      home.points += 3;
      away.lost += 1;
    } else if (result.homeGoals < result.awayGoals) {
      away.won += 1;
      away.points += 3;
      home.lost += 1;
    } else {
      home.drawn += 1;
      away.drawn += 1;
      home.points += 1;
      away.points += 1;
    }
  }

  return [...rows.values()].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    const goalDifference = b.goalsFor - b.goalsAgainst - (a.goalsFor - a.goalsAgainst);
    if (goalDifference !== 0) return goalDifference;
    if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
    return a.clubId.localeCompare(b.clubId);
  });
}
