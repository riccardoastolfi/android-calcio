/**
 * Playable leagues of the local career: Serie A, Serie B and the main
 * foreign championships. Every league uses the clubs already in the dataset
 * and market pool, so squads, ratings and badges work the same way.
 */
import type { ClubRecord } from "../data/schema";
import { MARKET_CLUBS, MARKET_LEAGUES } from "../data/market-2026-27/marketData";
import { getClub, SERIE_A_CLUBS } from "./dataset";
import {
  buildRoundRobinFixtures,
  totalMatchdaysOf,
  type LocalFixture,
} from "./fixtures";

export const DEFAULT_LEAGUE_ID = "serie-a";

/** Leagues a manager can choose at the start of a career. */
export const PLAYABLE_LEAGUE_IDS: readonly string[] = [
  "serie-a",
  "serie-b",
  "premier-league",
  "la-liga",
  "bundesliga",
  "ligue-1",
  "eredivisie",
  "primeira-liga",
];

export interface LeagueInfo {
  id: string;
  name: string;
  countryName: string;
  clubs: readonly ClubRecord[];
  clubIds: readonly string[];
  fixtures: readonly LocalFixture[];
  totalMatchdays: number;
}

const cache = new Map<string, LeagueInfo>();

function buildSerieA(): LeagueInfo {
  const clubs: readonly ClubRecord[] = [...SERIE_A_CLUBS];
  const clubIds = clubs.map((club) => club.id);
  const fixtures = buildRoundRobinFixtures(clubIds);
  return {
    id: DEFAULT_LEAGUE_ID,
    name: "Serie A",
    countryName: "Italia",
    clubs,
    clubIds,
    fixtures,
    totalMatchdays: totalMatchdaysOf(fixtures),
  };
}

/** Info and fixtures of a playable league. Unknown ids fall back to Serie A. */
export function leagueInfo(leagueId: string | undefined): LeagueInfo {
  const wanted =
    typeof leagueId === "string" && PLAYABLE_LEAGUE_IDS.includes(leagueId)
      ? leagueId
      : DEFAULT_LEAGUE_ID;
  const cached = cache.get(wanted);
  if (cached) return cached;
  if (wanted === DEFAULT_LEAGUE_ID) {
    const built = buildSerieA();
    cache.set(wanted, built);
    return built;
  }
  const meta = MARKET_LEAGUES.find((league) => league.id === wanted);
  const clubs = MARKET_CLUBS.filter(
    (club) => club.documented.leagueId === wanted,
  ).sort((a, b) => a.documented.name.localeCompare(b.documented.name, "it"));
  if (!meta || clubs.length < 2 || clubs.length % 2 !== 0) {
    const fallback = leagueInfo(DEFAULT_LEAGUE_ID);
    cache.set(wanted, fallback);
    return fallback;
  }
  const clubIds = clubs.map((club) => club.id);
  const fixtures = buildRoundRobinFixtures(clubIds);
  const built: LeagueInfo = {
    id: wanted,
    name: meta.name,
    countryName: meta.countryName,
    clubs,
    clubIds,
    fixtures,
    totalMatchdays: totalMatchdaysOf(fixtures),
  };
  cache.set(wanted, built);
  return built;
}

/** League id of a club, with Serie A as default. */
export function leagueOfClub(clubId: string): string {
  const leagueId = getClub(clubId)?.documented.leagueId;
  return leagueId && PLAYABLE_LEAGUE_IDS.includes(leagueId)
    ? leagueId
    : DEFAULT_LEAGUE_ID;
}

/** League of a club with name, clubs and fixtures. */
export function leagueOfClubInfo(clubId: string): LeagueInfo {
  return leagueInfo(leagueOfClub(clubId));
}

/** All leagues available in the new-career picker, in display order. */
export function playableLeagues(): LeagueInfo[] {
  return PLAYABLE_LEAGUE_IDS.map((id) => leagueInfo(id));
}

/** Total matchdays of the league of a club (34 for 18-club leagues, 38 for 20). */
export function totalMatchdaysForClub(clubId: string): number {
  return leagueOfClubInfo(clubId).totalMatchdays;
}
