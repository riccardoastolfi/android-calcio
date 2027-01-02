/**
 * Living world of the local career:
 * - every playable league can change its clubs between seasons (promotions
 *   and relegations between Serie A and Serie B)
 * - the leagues that the manager does not play are simulated at the end of
 *   each season, so every championship gets a champion and final standings
 * - European qualification uses those standings
 */
import type { ClubRecord } from "../data/schema";
import {
  buildRoundRobinFixtures,
  computeStandings,
  totalMatchdaysOf,
  type LocalFixture,
  type StoredMatchResult,
} from "./fixtures";
import { getClub } from "./dataset";
import {
  leagueInfo,
  leagueOfClub,
  PLAYABLE_LEAGUE_IDS,
  type LeagueInfo,
} from "./leagues";

/** Leagues that take part in the European cups. */
export const TOP_LEAGUES: readonly string[] = [
  "serie-a",
  "premier-league",
  "la-liga",
  "bundesliga",
  "ligue-1",
  "eredivisie",
  "primeira-liga",
];

/** Two divisions with promotions and relegations. */
export const PROMOTION_PAIRS: readonly {
  first: string;
  second: string;
  places: number;
}[] = [{ first: "serie-a", second: "serie-b", places: 3 }];

export interface WorldLeagueSnapshot {
  season: number;
  standings: string[];
  championClubId: string;
}

export interface WorldSaveFields {
  /** Club list of the current season for every playable league. */
  leagueClubs?: Record<string, string[]>;
  /** Last completed season of every playable league. */
  worldLeagues?: Record<string, WorldLeagueSnapshot>;
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clubStrength(clubId: string): number {
  return getClub(clubId)?.estimated.squadStrength ?? 12;
}

function validClubIds(ids: unknown): string[] | null {
  if (!Array.isArray(ids)) return null;
  if (ids.length < 2 || ids.length % 2 !== 0) return null;
  const unique = new Set<string>();
  const list: string[] = [];
  for (const id of ids) {
    if (typeof id !== "string" || unique.has(id) || !getClub(id)) return null;
    unique.add(id);
    list.push(id);
  }
  return list;
}

/** Standings of a league in the first season, from the documented table. */
export function defaultLeagueStandings(leagueId: string): string[] {
  const league = leagueInfo(leagueId);
  const hasPrevious = league.clubs.filter(
    (club) => club.documented.previousSeason?.competitionId === league.id,
  ).length;
  if (hasPrevious >= Math.floor(league.clubs.length / 2)) {
    const rank = (club: ClubRecord): number => {
      const previous = club.documented.previousSeason;
      if (!previous) return 100;
      return previous.competitionId === league.id
        ? previous.position
        : league.clubs.length + previous.position;
    };
    return [...league.clubs]
      .sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id))
      .map((club) => club.id);
  }
  return [...league.clubs]
    .sort(
      (a, b) =>
        b.estimated.squadStrength - a.estimated.squadStrength ||
        a.documented.name.localeCompare(b.documented.name, "it"),
    )
    .map((club) => club.id);
}

/** Club list of a playable league in the current season of the save. */
export function leagueClubsForSave(
  save: WorldSaveFields,
  leagueId: string,
): string[] {
  const stored = validClubIds(save.leagueClubs?.[leagueId]);
  if (stored) return stored;
  return [...leagueInfo(leagueId).clubIds];
}

/** League in which a club plays in the current season of the save. */
export function leagueIdOfClubInSave(
  save: WorldSaveFields,
  clubId: string,
): string {
  for (const leagueId of PLAYABLE_LEAGUE_IDS) {
    if (leagueClubsForSave(save, leagueId).includes(clubId)) return leagueId;
  }
  return leagueOfClub(clubId);
}

const infoCache = new Map<string, LeagueInfo>();

/** League info (clubs and fixtures) using the current-season club list. */
export function leagueInfoForClubs(
  leagueId: string,
  clubIds: readonly string[],
): LeagueInfo {
  const base = leagueInfo(leagueId);
  const same =
    clubIds.length === base.clubIds.length &&
    clubIds.every((id, index) => base.clubIds[index] === id);
  if (same) return base;
  const key = `${leagueId}:${clubIds.join(",")}`;
  const cached = infoCache.get(key);
  if (cached) return cached;
  const clubs = clubIds
    .map((id) => getClub(id))
    .filter((club): club is ClubRecord => Boolean(club));
  if (clubs.length !== clubIds.length) return base;
  const fixtures = buildRoundRobinFixtures(clubIds);
  const built: LeagueInfo = {
    ...base,
    clubs,
    clubIds: [...clubIds],
    fixtures,
    totalMatchdays: totalMatchdaysOf(fixtures),
  };
  infoCache.set(key, built);
  return built;
}

/** League info of the save; defaults to the league of the user's club. */
export function leagueInfoForSave(
  save: WorldSaveFields & { clubId?: string },
  leagueId?: string,
): LeagueInfo {
  const id =
    leagueId ?? (save.clubId ? leagueIdOfClubInSave(save, save.clubId) : "serie-a");
  return leagueInfoForClubs(id, leagueClubsForSave(save, id));
}

export function leagueOfClubInfoForSave(
  save: WorldSaveFields & { clubId: string },
  clubId?: string,
): LeagueInfo {
  const id = leagueIdOfClubInSave(save, clubId ?? save.clubId);
  return leagueInfoForSave(save, id);
}

/** Final standings of the last completed season of a league. */
export function worldStandingsForSeason(
  save: WorldSaveFields,
  leagueId: string,
): string[] {
  const pool = leagueClubsForSave(save, leagueId);
  const poolSet = new Set(pool);
  const stored = save.worldLeagues?.[leagueId]?.standings;
  const ordered: string[] = [];
  const seen = new Set<string>();
  if (Array.isArray(stored)) {
    for (const id of stored) {
      if (poolSet.has(id) && !seen.has(id)) {
        ordered.push(id);
        seen.add(id);
      }
    }
  }
  if (ordered.length === 0) {
    for (const id of defaultLeagueStandings(leagueId)) {
      if (poolSet.has(id) && !seen.has(id)) {
        ordered.push(id);
        seen.add(id);
      }
    }
  }
  const missing = pool
    .filter((id) => !seen.has(id))
    .sort(
      (a, b) =>
        clubStrength(b) - clubStrength(a) || a.localeCompare(b),
    );
  return [...ordered, ...missing];
}

/** Standings of every league used for the next season's cups. */
export function worldStandingsForSave(
  save: WorldSaveFields,
): Record<string, string[]> {
  const standings: Record<string, string[]> = {};
  for (const leagueId of PLAYABLE_LEAGUE_IDS) {
    standings[leagueId] = worldStandingsForSeason(save, leagueId);
  }
  return standings;
}

/**
 * Deterministic results of the simulated fixtures played up to a matchday.
 * The same fixture gets the same score in every call and every season view.
 */
export function simulateLeagueResults(params: {
  leagueId: string;
  fixtures: readonly LocalFixture[];
  season: number;
  careerSeed: string;
  /** Last matchday to include (inclusive). */
  throughMatchday: number;
}): Record<string, StoredMatchResult> {
  const results: Record<string, StoredMatchResult> = {};
  for (const fixture of params.fixtures) {
    if (fixture.matchday > params.throughMatchday) continue;
    const hash = hashString(
      `${params.careerSeed}:world:${params.season}:${params.leagueId}:${fixture.id}`,
    );
    const home = clubStrength(fixture.homeId);
    const away = clubStrength(fixture.awayId);
    const diff = clamp(home - away, -8, 8);
    const rollHome = (hash % 1000) / 1000;
    const rollAway = ((hash >>> 10) % 1000) / 1000;
    const homeGoals = clamp(
      Math.round(1.25 + diff * 0.22 + (rollHome - 0.5) * 2.2),
      0,
      5,
    );
    const awayGoals = clamp(
      Math.round(1.05 - diff * 0.22 + (rollAway - 0.5) * 2.2),
      0,
      5,
    );
    results[fixture.id] = { homeGoals, awayGoals, scorers: [] };
  }
  return results;
}

/** Simulate a whole league season without playing the matches. */
export function simulateLeagueSeason(params: {
  leagueId: string;
  clubIds: readonly string[];
  season: number;
  careerSeed: string;
}): WorldLeagueSnapshot {
  const fixtures = buildRoundRobinFixtures(params.clubIds);
  const results = simulateLeagueResults({
    leagueId: params.leagueId,
    fixtures,
    season: params.season,
    careerSeed: params.careerSeed,
    throughMatchday: totalMatchdaysOf(fixtures),
  });
  const standings = computeStandings(params.clubIds, fixtures, results).map(
    (row) => row.clubId,
  );
  return {
    season: params.season,
    standings,
    championClubId: standings[0] ?? params.clubIds[0] ?? "",
  };
}

export interface WorldNextSeason {
  leagueClubs: Record<string, string[]>;
  worldLeagues: Record<string, WorldLeagueSnapshot>;
}

/**
 * Close the world season: archive every league table, promote and relegate
 * clubs between Serie A and Serie B and build the club lists of next season.
 * The user's league uses the real final standings of the save.
 */
export function advanceWorldForNextSeason(params: {
  save: WorldSaveFields & { clubId: string };
  season: number;
  careerSeed: string;
  userLeagueId: string;
  userFinalStandings: readonly string[];
}): WorldNextSeason {
  const { save, season, careerSeed, userLeagueId } = params;
  const worldLeagues: Record<string, WorldLeagueSnapshot> = {
    ...(save.worldLeagues ?? {}),
  };
  for (const leagueId of PLAYABLE_LEAGUE_IDS) {
    const clubIds = leagueClubsForSave(save, leagueId);
    if (leagueId === userLeagueId) {
      const ordered = params.userFinalStandings.filter((id) =>
        clubIds.includes(id),
      );
      const missing = clubIds
        .filter((id) => !ordered.includes(id))
        .sort((a, b) => clubStrength(b) - clubStrength(a) || a.localeCompare(b));
      const standings = [...ordered, ...missing];
      worldLeagues[leagueId] = {
        season,
        standings,
        championClubId: standings[0] ?? clubIds[0] ?? "",
      };
    } else {
      worldLeagues[leagueId] = simulateLeagueSeason({
        leagueId,
        clubIds,
        season,
        careerSeed,
      });
    }
  }

  const leagueClubs: Record<string, string[]> = {};
  for (const leagueId of PLAYABLE_LEAGUE_IDS) {
    leagueClubs[leagueId] = leagueClubsForSave(save, leagueId);
  }
  for (const pair of PROMOTION_PAIRS) {
    const firstClubs = leagueClubs[pair.first];
    const secondClubs = leagueClubs[pair.second];
    if (!firstClubs || !secondClubs) continue;
    const firstStandings = worldLeagues[pair.first]?.standings ?? [];
    const secondStandings = worldLeagues[pair.second]?.standings ?? [];
    const relegated = firstStandings.slice(-pair.places);
    const promoted = secondStandings.slice(0, pair.places);
    if (relegated.length === 0 || promoted.length === 0) continue;
    const relegatedSet = new Set(relegated);
    const promotedSet = new Set(promoted);
    leagueClubs[pair.first] = [
      ...firstClubs.filter((id) => !relegatedSet.has(id)),
      ...promoted,
    ];
    leagueClubs[pair.second] = [
      ...secondClubs.filter((id) => !promotedSet.has(id)),
      ...relegated,
    ];
  }
  return { leagueClubs, worldLeagues };
}

/** League of a club in a given set of club lists. */
export function leagueOfClubInClubs(
  leagueClubs: Record<string, readonly string[]>,
  clubId: string,
): string {
  for (const leagueId of PLAYABLE_LEAGUE_IDS) {
    if (leagueClubs[leagueId]?.includes(clubId)) return leagueId;
  }
  return leagueOfClub(clubId);
}

/** Qualification order for the cups: last standings, then new clubs. */
export function qualificationOrders(params: {
  leagueClubs: Record<string, readonly string[]>;
  worldLeagues: Record<string, WorldLeagueSnapshot>;
}): Record<string, string[]> {
  const orders: Record<string, string[]> = {};
  for (const leagueId of TOP_LEAGUES) {
    const pool = [...(params.leagueClubs[leagueId] ?? [])];
    const poolSet = new Set(pool);
    const stored = params.worldLeagues[leagueId]?.standings ?? [];
    const ordered = stored.filter((id) => poolSet.has(id));
    const seen = new Set(ordered);
    const missing = pool
      .filter((id) => !seen.has(id))
      .sort((a, b) => clubStrength(b) - clubStrength(a) || a.localeCompare(b));
    orders[leagueId] = [...ordered, ...missing];
  }
  return orders;
}

/** Club ids of every playable league in the save (current season). */
export function allLeagueClubsForSave(
  save: WorldSaveFields,
): Record<string, string[]> {
  const map: Record<string, string[]> = {};
  for (const leagueId of PLAYABLE_LEAGUE_IDS) {
    map[leagueId] = leagueClubsForSave(save, leagueId);
  }
  return map;
}

/** Sanitize the world fields of a loaded save. */
export function sanitizeWorldState<
  T extends WorldSaveFields & { clubId?: string },
>(save: T): T {
  let changed = false;
  const leagueClubs: Record<string, string[]> = {};
  if (save.leagueClubs && typeof save.leagueClubs === "object") {
    for (const leagueId of PLAYABLE_LEAGUE_IDS) {
      const list = validClubIds(save.leagueClubs[leagueId]);
      if (list) leagueClubs[leagueId] = list;
      else changed = true;
    }
  } else if (save.leagueClubs !== undefined) {
    changed = true;
  }
  const worldLeagues: Record<string, WorldLeagueSnapshot> = {};
  if (save.worldLeagues && typeof save.worldLeagues === "object") {
    for (const leagueId of PLAYABLE_LEAGUE_IDS) {
      const entry = save.worldLeagues[leagueId];
      if (
        entry &&
        Array.isArray(entry.standings) &&
        entry.standings.every((id) => typeof id === "string") &&
        entry.standings.length > 0
      ) {
        worldLeagues[leagueId] = {
          season:
            typeof entry.season === "number" && entry.season >= 1
              ? Math.floor(entry.season)
              : 1,
          standings: [...entry.standings],
          championClubId:
            typeof entry.championClubId === "string"
              ? entry.championClubId
              : entry.standings[0],
        };
      } else {
        changed = true;
      }
    }
  } else if (save.worldLeagues !== undefined) {
    changed = true;
  }
  if (!changed) return save;
  const next: T = { ...save };
  const mutable = next as WorldSaveFields;
  if (Object.keys(leagueClubs).length > 0) mutable.leagueClubs = leagueClubs;
  else delete mutable.leagueClubs;
  if (Object.keys(worldLeagues).length > 0) mutable.worldLeagues = worldLeagues;
  else delete mutable.worldLeagues;
  return next;
}
