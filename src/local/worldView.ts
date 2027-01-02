/**
 * Read-only view of the living world: standings and results of every
 * playable league at the current point of the season. The manager's league
 * uses the real results; the other leagues use the same deterministic
 * simulation that closes the season, so the tables match the final archive.
 */
import {
  computeStandings,
  normalizeSeason,
  type LocalFixture,
  type StoredMatchResult,
} from "./fixtures";
import type { LocalCareerSave } from "./storage";
import {
  leagueIdOfClubInSave,
  leagueInfoForSave,
  simulateLeagueResults,
} from "./world";

export interface WorldFixtureResult {
  fixture: LocalFixture;
  result: StoredMatchResult | null;
}

export interface WorldLeagueView {
  leagueId: string;
  name: string;
  countryName: string;
  season: number;
  isUserLeague: boolean;
  clubIds: readonly string[];
  fixtures: readonly LocalFixture[];
  results: Readonly<Record<string, StoredMatchResult>>;
  standings: ReturnType<typeof computeStandings>;
  latestPlayedMatchday: number;
  totalMatchdays: number;
}

/** Table and results of a playable league at the current matchday. */
export function worldLeagueViewForSave(
  save: LocalCareerSave,
  leagueId: string,
): WorldLeagueView {
  const info = leagueInfoForSave(save, leagueId);
  const userLeagueId = leagueIdOfClubInSave(save, save.clubId);
  const isUserLeague = leagueId === userLeagueId;
  const season = normalizeSeason(save.season);
  const totalMatchdays = info.totalMatchdays;
  let results: Readonly<Record<string, StoredMatchResult>>;
  let latestPlayedMatchday: number;
  if (isUserLeague) {
    results = save.results ?? {};
    let latest = 0;
    for (const fixture of info.fixtures) {
      if (results[fixture.id] && fixture.matchday > latest) {
        latest = fixture.matchday;
      }
    }
    latestPlayedMatchday = Math.min(latest, totalMatchdays);
  } else {
    const through = Math.min(
      Math.max(0, (save.matchday ?? 1) - 1),
      totalMatchdays,
    );
    results = simulateLeagueResults({
      leagueId,
      fixtures: info.fixtures,
      season,
      careerSeed: save.careerSeed,
      throughMatchday: through,
    });
    latestPlayedMatchday = through;
  }
  return {
    leagueId,
    name: info.name,
    countryName: info.countryName,
    season,
    isUserLeague,
    clubIds: info.clubIds,
    fixtures: info.fixtures,
    results,
    standings: computeStandings(info.clubIds, info.fixtures, results),
    latestPlayedMatchday,
    totalMatchdays,
  };
}

/** Fixtures and scores of one matchday of a league view. */
export function worldMatchdayResults(
  view: WorldLeagueView,
  matchday: number,
): WorldFixtureResult[] {
  return view.fixtures
    .filter((fixture) => fixture.matchday === matchday)
    .map((fixture) => ({
      fixture,
      result: view.results[fixture.id] ?? null,
    }));
}
