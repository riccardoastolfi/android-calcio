/**
 * Local knockout cups of the career: the national cup of the manager's league
 * and the three European cups (Champions League, Europa League, Conference).
 *
 * - National cup: all the clubs of the league. The lowest seeds play a
 *   preliminary round, then the winners join the best seeds in the round of 16.
 * - European cups: clubs qualify from the previous season's final standings of
 *   every top league (Serie A, Premier League, La Liga, Bundesliga, Ligue 1,
 *   Eredivisie, Primeira Liga).
 * - Every round is single-leg, played after a fixed league matchday. Draws
 *   are decided by a penalty shootout. All results are deterministic.
 */
import type { MatchResult } from "../engine";
import {
  getClub,
  sanitizeLineupForClub,
  simulateLocalFixture,
} from "./dataset";
import { accumulateMatchdayStats } from "./development";
import type { SeasonHistoryEntry } from "./development";
import { normalizeSeason, type LocalFixture, type StoredMatchResult } from "./fixtures";
import type { LocalCareerSave } from "./storage";
import { applyLifeCupResult, lifeOf } from "./managerLife";
import { addAlbumForMatch } from "./album";
import { leagueInfo } from "./leagues";
import { weatherForMatchday } from "./weather";
import {
  TOP_LEAGUES,
  allLeagueClubsForSave,
  defaultLeagueStandings,
  leagueIdOfClubInSave,
  leagueInfoForSave,
  worldStandingsForSave,
  worldStandingsForSeason,
} from "./world";

export type NationalCupCompetition =
  | "coppa-italia"
  | "coppa-serie-b"
  | "fa-cup"
  | "copa-del-rey"
  | "dfb-pokal"
  | "coupe-de-france"
  | "knvb-beker"
  | "taca-de-portugal";

export type CupCompetition =
  | NationalCupCompetition
  | "champions"
  | "europa"
  | "conference";

export const NATIONAL_CUPS: readonly NationalCupCompetition[] = [
  "coppa-italia",
  "coppa-serie-b",
  "fa-cup",
  "copa-del-rey",
  "dfb-pokal",
  "coupe-de-france",
  "knvb-beker",
  "taca-de-portugal",
];

/** National cup played by the clubs of each playable league. */
export const NATIONAL_CUP_BY_LEAGUE: Record<string, NationalCupCompetition> = {
  "serie-a": "coppa-italia",
  "serie-b": "coppa-serie-b",
  "premier-league": "fa-cup",
  "la-liga": "copa-del-rey",
  bundesliga: "dfb-pokal",
  "ligue-1": "coupe-de-france",
  eredivisie: "knvb-beker",
  "primeira-liga": "taca-de-portugal",
};

export const CUP_LABELS: Record<CupCompetition, string> = {
  "coppa-italia": "Coppa Italia",
  "coppa-serie-b": "Coppa Italia di Serie B",
  "fa-cup": "FA Cup",
  "copa-del-rey": "Copa del Rey",
  "dfb-pokal": "DFB-Pokal",
  "coupe-de-france": "Coupe de France",
  "knvb-beker": "KNVB Beker",
  "taca-de-portugal": "Taça de Portugal",
  champions: "Champions League",
  europa: "Europa League",
  conference: "Conference League",
};

export const CUP_SHORT_LABELS: Record<CupCompetition, string> = {
  "coppa-italia": "Coppa Italia",
  "coppa-serie-b": "Coppa Italia B",
  "fa-cup": "FA Cup",
  "copa-del-rey": "Copa del Rey",
  "dfb-pokal": "DFB-Pokal",
  "coupe-de-france": "Coupe de France",
  "knvb-beker": "KNVB Beker",
  "taca-de-portugal": "Taça",
  champions: "Champions",
  europa: "Europa",
  conference: "Conference",
};

export const CUP_ORDER: readonly CupCompetition[] = [
  ...NATIONAL_CUPS,
  "champions",
  "europa",
  "conference",
];

export function isNationalCup(
  competition: CupCompetition,
): competition is NationalCupCompetition {
  return (NATIONAL_CUPS as readonly string[]).includes(competition);
}

const NATIONAL_ROUND_LABELS: readonly string[] = [
  "Turno preliminare",
  "Ottavi di finale",
  "Quarti di finale",
  "Semifinali",
  "Finale",
];

function roundLabels(competition: CupCompetition): readonly string[] {
  if (isNationalCup(competition)) return NATIONAL_ROUND_LABELS;
  if (competition === "conference") {
    return ["Quarti di finale", "Semifinali", "Finale"];
  }
  return ["Ottavi di finale", "Quarti di finale", "Semifinali", "Finale"];
}

/** League matchday after which each cup round is played (38-matchday season). */
export const CUP_SCHEDULE: Record<CupCompetition, readonly number[]> = {
  "coppa-italia": [8, 13, 18, 25, 36],
  "coppa-serie-b": [8, 13, 18, 25, 36],
  "fa-cup": [8, 13, 18, 25, 36],
  "copa-del-rey": [8, 13, 18, 25, 36],
  "dfb-pokal": [8, 13, 18, 25, 36],
  "coupe-de-france": [8, 13, 18, 25, 36],
  "knvb-beker": [8, 13, 18, 25, 36],
  "taca-de-portugal": [8, 13, 18, 25, 36],
  champions: [10, 16, 24, 36],
  europa: [10, 16, 24, 36],
  conference: [16, 24, 36],
};

/** Schedule of a cup adapted to the length of the league season. */
export function cupScheduleFor(
  competition: CupCompetition,
  totalMatchdays = 38,
): readonly number[] {
  const base = CUP_SCHEDULE[competition];
  const last = Math.max(1, totalMatchdays - 2);
  return base.map((matchday) => Math.min(matchday, last));
}

export interface CupFixture {
  id: string;
  /** 0-based round index. */
  round: number;
  homeId: string;
  awayId: string;
}

export interface CupPenalties {
  home: number;
  away: number;
}

export interface CupMatchResult extends StoredMatchResult {
  winnerId: string;
  penalties?: CupPenalties;
}

export interface CupRound {
  label: string;
  fixtures: CupFixture[];
}

export interface CupState {
  competition: CupCompetition;
  season: number;
  /** Clubs that entered the competition, in seed order for the Coppa Italia. */
  entrants: string[];
  rounds: CupRound[];
  /** Index of the next round to play; equals rounds.length when finished. */
  nextRound: number;
  results: Record<string, CupMatchResult>;
  winnerId: string | null;
  runnerUpId: string | null;
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function shuffleBySeed(items: readonly string[], seed: string): string[] {
  return items
    .map((item) => ({ item, key: hashString(`${seed}:${item}`) }))
    .sort((a, b) => a.key - b.key || a.item.localeCompare(b.item))
    .map((entry) => entry.item);
}

function fixtureId(
  competition: CupCompetition,
  season: number,
  round: number,
  homeId: string,
  awayId: string,
): string {
  return `cup:${competition}:s${season}:r${round}:${homeId}:${awayId}`;
}

function pairAdjacent(
  competition: CupCompetition,
  season: number,
  round: number,
  ids: readonly string[],
): CupFixture[] {
  const fixtures: CupFixture[] = [];
  for (let index = 0; index + 1 < ids.length; index += 2) {
    const homeId = ids[index];
    const awayId = ids[index + 1];
    fixtures.push({
      id: fixtureId(competition, season, round, homeId, awayId),
      round,
      homeId,
      awayId,
    });
  }
  return fixtures;
}

function clubStrength(clubId: string): number {
  return getClub(clubId)?.estimated.squadStrength ?? 12;
}

/** Preliminary round of a national cup: the lowest seeds play, the others wait. */
function nationalPreliminary(entrants: readonly string[]): {
  low: string[];
  byes: number;
} {
  const prelim = Math.max(0, 2 * (entrants.length - 16));
  return {
    low: entrants.slice(entrants.length - prelim),
    byes: entrants.length - prelim,
  };
}

function createCup(
  competition: CupCompetition,
  season: number,
  careerSeed: string,
  entrants: readonly string[],
): CupState {
  const drawSeed = `${careerSeed}:cup:${season}:${competition}`;
  let firstFixtures: CupFixture[];
  if (isNationalCup(competition)) {
    const { low } = nationalPreliminary(entrants);
    const pairs: CupFixture[] = [];
    for (let index = 0; index < Math.floor(low.length / 2); index += 1) {
      const homeId = low[index];
      const awayId = low[low.length - 1 - index];
      pairs.push({
        id: fixtureId(competition, season, 0, homeId, awayId),
        round: 0,
        homeId,
        awayId,
      });
    }
    firstFixtures = pairs;
  } else {
    firstFixtures = pairAdjacent(
      competition,
      season,
      0,
      shuffleBySeed(entrants, `${drawSeed}:r0`),
    );
  }
  return {
    competition,
    season,
    entrants: [...entrants],
    rounds: [{ label: roundLabels(competition)[0], fixtures: firstFixtures }],
    nextRound: 0,
    results: {},
    winnerId: null,
    runnerUpId: null,
  };
}

/**
 * Build the cups of a season.
 *
 * The manager's league gives the national cup. The European cups take the
 * clubs from the final standings of the top leagues (the previous season,
 * stored in the world state or in the season history; in the first season the
 * documented 2025/26 standings are used).
 */
export function createCupsForSeason(params: {
  season: number;
  careerSeed: string;
  history?: readonly SeasonHistoryEntry[];
  /** League of the user's club. Defaults to Serie A. */
  leagueId?: string;
  /** Clubs of every playable league for the season (defaults to the dataset). */
  leagueClubs?: Record<string, readonly string[]>;
  /** Final standings of every top league (defaults to the last history entry). */
  worldStandings?: Record<string, readonly string[]>;
}): CupState[] {
  const season = normalizeSeason(params.season);
  const userLeagueId = params.leagueId ?? "serie-a";
  const poolFor = (id: string): string[] =>
    params.leagueClubs?.[id]
      ? [...(params.leagueClubs[id] ?? [])]
      : [...leagueInfo(id).clubIds];
  const orderFor = (id: string): string[] => {
    const pool = poolFor(id);
    const poolSet = new Set(pool);
    let source: readonly string[] | undefined = params.worldStandings?.[id];
    if (!source && id === userLeagueId) {
      const completed = [...(params.history ?? [])]
        .filter(
          (entry) =>
            Array.isArray(entry.finalStandings) && entry.finalStandings.length > 0,
        )
        .sort((a, b) => b.season - a.season)[0];
      source = completed?.finalStandings;
    }
    const ordered = (source ?? defaultLeagueStandings(id)).filter((clubId) =>
      poolSet.has(clubId),
    );
    const seen = new Set(ordered);
    const missing = pool
      .filter((clubId) => !seen.has(clubId))
      .sort((a, b) => clubStrength(b) - clubStrength(a) || a.localeCompare(b));
    const result = [...ordered, ...missing];
    return result.length >= pool.length ? result : pool;
  };
  const cups: CupState[] = [];
  const nationalCompetition = NATIONAL_CUP_BY_LEAGUE[userLeagueId];
  if (nationalCompetition) {
    const entrants = orderFor(userLeagueId);
    if (entrants.length >= 16) {
      cups.push(createCup(nationalCompetition, season, params.careerSeed, entrants));
    }
  }
  if (!TOP_LEAGUES.includes(userLeagueId)) return cups;
  const orders: Record<string, string[]> = {};
  for (const id of TOP_LEAGUES) orders[id] = orderFor(id);
  const take = (id: string, from: number, to: number): string[] =>
    orders[id]?.slice(from - 1, to) ?? [];
  const championsEntrants = [
    ...take("serie-a", 1, 4),
    ...take("premier-league", 1, 3),
    ...take("la-liga", 1, 3),
    ...take("bundesliga", 1, 2),
    ...take("ligue-1", 1, 2),
    ...take("eredivisie", 1, 1),
    ...take("primeira-liga", 1, 1),
  ];
  const europaEntrants = [
    ...take("serie-a", 5, 6),
    ...take("premier-league", 4, 5),
    ...take("la-liga", 4, 5),
    ...take("bundesliga", 3, 4),
    ...take("ligue-1", 3, 4),
    ...take("eredivisie", 2, 4),
    ...take("primeira-liga", 2, 4),
  ];
  const conferenceEntrants = [
    ...take("serie-a", 7, 7),
    ...take("premier-league", 6, 6),
    ...take("la-liga", 6, 6),
    ...take("bundesliga", 5, 5),
    ...take("ligue-1", 5, 5),
    ...take("eredivisie", 5, 5),
    ...take("primeira-liga", 5, 6),
  ];
  if (championsEntrants.length === 16) {
    cups.push(createCup("champions", season, params.careerSeed, championsEntrants));
  }
  if (europaEntrants.length === 16) {
    cups.push(createCup("europa", season, params.careerSeed, europaEntrants));
  }
  if (conferenceEntrants.length === 8) {
    cups.push(createCup("conference", season, params.careerSeed, conferenceEntrants));
  }
  return cups;
}

function buildNextRound(
  cup: CupState,
  careerSeed: string,
  roundIndex: number,
  winners: readonly string[],
): CupRound {
  const nextIndex = roundIndex + 1;
  let pool: string[];
  if (isNationalCup(cup.competition) && roundIndex === 0) {
    const { byes } = nationalPreliminary(cup.entrants);
    pool = [...cup.entrants.slice(0, byes), ...winners];
  } else {
    pool = [...winners];
  }
  const shuffled = shuffleBySeed(
    pool,
    `${careerSeed}:cup:${cup.season}:${cup.competition}:draw:r${nextIndex}`,
  );
  return {
    label: roundLabels(cup.competition)[nextIndex],
    fixtures: pairAdjacent(cup.competition, cup.season, nextIndex, shuffled),
  };
}

function shootout(fixture: string, seed: string): CupPenalties {
  const hash = hashString(`${seed}:pen:${fixture}`);
  const home = 3 + (hash % 3);
  let away = 3 + ((hash >>> 5) % 3);
  if (away === home) away = home < 5 ? home + 1 : home - 1;
  return { home, away };
}

export interface PlayCupRoundsOptions {
  /**
   * When true, a round with a fixture of the user's club waits for the user's
   * match: only the other fixtures of the round are simulated.
   */
  holdUserRound?: boolean;
}

/** Base seed of every simulation of a cup round. */
export function cupRoundSeed(
  save: Pick<LocalCareerSave, "careerSeed" | "season">,
  competition: CupCompetition,
  roundIndex: number,
): string {
  const season = normalizeSeason(save.season);
  return `${save.careerSeed}:cup:s${season}:${competition}:r${roundIndex}`;
}

/** Deterministic penalty shootout of a drawn cup fixture. */
export function cupShootout(fixtureId: string, seed: string): CupPenalties {
  return shootout(fixtureId, seed);
}

function userLineupForCups(save: LocalCareerSave): Record<string, string> {
  return sanitizeLineupForClub({
    clubId: save.clubId,
    formation: save.tactics.formation,
    lineup: save.lineup,
    playerClubs: save.playerClubs,
    discipline: save.discipline,
    playerDevelopment: save.playerDevelopment,
    injuries: save.injuries,
  });
}

function attachCupWinner(
  fixture: CupFixture,
  result: StoredMatchResult,
  seed: string,
  penaltiesOverride?: CupPenalties,
): CupMatchResult {
  if (result.homeGoals !== result.awayGoals) {
    return {
      ...result,
      winnerId:
        result.homeGoals > result.awayGoals ? fixture.homeId : fixture.awayId,
    };
  }
  const override = penaltiesOverride;
  const penalties =
    override &&
    override.home !== override.away &&
    override.home >= 0 &&
    override.away >= 0
      ? override
      : shootout(fixture.id, seed);
  return {
    ...result,
    winnerId: penalties.home > penalties.away ? fixture.homeId : fixture.awayId,
    penalties,
  };
}

/** Simulate one cup fixture (not the user's live match) and collect its detail. */
function simulateCupFixture(params: {
  save: LocalCareerSave;
  fixture: CupFixture;
  matchday: number;
  seed: string;
  userLineup: Readonly<Record<string, string>>;
  matchDetails: MatchResult[];
}): CupMatchResult {
  const { save, fixture, seed, userLineup, matchDetails } = params;
  const localFixture: LocalFixture = {
    id: fixture.id,
    matchday: params.matchday,
    homeId: fixture.homeId,
    awayId: fixture.awayId,
  };
  const simulation = simulateLocalFixture({
    fixture: localFixture,
    userClubId: save.clubId,
    userTactics: save.tactics,
    userLineup,
    seed,
    playerClubs: save.playerClubs,
    playerDevelopment: save.playerDevelopment,
    injuries: save.injuries,
    playerMorale: lifeOf(save).playerMorale,
    weather: weatherForMatchday(save.careerSeed, save.season ?? 1, params.matchday).kind,
    onMatchDetail: (match) => {
      matchDetails.push(match);
    },
  });
  return attachCupWinner(fixture, simulation.result, seed);
}

/** Record the results of a complete round and draw the next one. */
function advanceCup(
  cup: CupState,
  roundIndex: number,
  results: Record<string, CupMatchResult>,
  careerSeed: string,
): CupState {
  const round = cup.rounds[roundIndex];
  const winners = round.fixtures.map((fixture) => results[fixture.id].winnerId);
  const totalRounds = roundLabels(cup.competition).length;
  if (roundIndex === totalRounds - 1) {
    const finalFixture = round.fixtures[0];
    const winnerId = results[finalFixture.id].winnerId;
    return {
      ...cup,
      results,
      nextRound: totalRounds,
      winnerId,
      runnerUpId:
        winnerId === finalFixture.homeId ? finalFixture.awayId : finalFixture.homeId,
    };
  }
  const nextRound: CupRound = buildNextRound(
    cup,
    careerSeed,
    roundIndex,
    winners,
  );
  return {
    ...cup,
    results,
    nextRound: roundIndex + 1,
    rounds: [...cup.rounds, nextRound],
  };
}

/**
 * Play the cup rounds scheduled on or before this league matchday.
 * Returns the save unchanged when no round is due.
 */
export function playCupRoundsForMatchday(
  save: LocalCareerSave,
  matchday: number,
  options?: PlayCupRoundsOptions,
): LocalCareerSave {
  const cups = save.cups ?? [];
  if (cups.length === 0) return save;
  const holdUserRound = options?.holdUserRound ?? false;
  let changed = false;
  let seasonStats = save.seasonStats;
  const userLineup = userLineupForCups(save);
  const totalMatchdays = leagueInfoForSave(save).totalMatchdays;
  const nextCups: CupState[] = [];

  for (const original of cups) {
    let cup = original;
    while (
      cup.winnerId === null &&
      cup.nextRound < cup.rounds.length &&
      (cupScheduleFor(cup.competition, totalMatchdays)[cup.nextRound] ??
        Number.POSITIVE_INFINITY) <= matchday
    ) {
      const roundIndex = cup.nextRound;
      const round = cup.rounds[roundIndex];
      const seed = cupRoundSeed(save, cup.competition, roundIndex);
      const results: Record<string, CupMatchResult> = { ...cup.results };
      const matchDetails: MatchResult[] = [];
      let waitingForUser = false;
      for (const fixture of round.fixtures) {
        if (results[fixture.id]) continue;
        const isUserFixture =
          fixture.homeId === save.clubId || fixture.awayId === save.clubId;
        if (isUserFixture && holdUserRound) {
          waitingForUser = true;
          continue;
        }
        results[fixture.id] = simulateCupFixture({
          save,
          fixture,
          matchday,
          seed,
          userLineup,
          matchDetails,
        });
        changed = true;
      }
      seasonStats = accumulateMatchdayStats(seasonStats, matchDetails);
      if (waitingForUser) {
        cup = { ...cup, results };
        break;
      }
      cup = advanceCup(cup, roundIndex, results, save.careerSeed);
      changed = true;
    }
    nextCups.push(cup);
  }

  if (!changed) return save;
  return { ...save, cups: nextCups, seasonStats };
}

export interface PendingCupMatch {
  competition: CupCompetition;
  cup: CupState;
  roundIndex: number;
  roundLabel: string;
  fixture: CupFixture;
  /** League matchday after which the round is played. */
  scheduledAfter: number;
}

export interface UpcomingCupMatch extends PendingCupMatch {
  /** True when the round is due and waits for the user's match. */
  pending: boolean;
}

function cupOfSeason(
  save: LocalCareerSave,
  competition: CupCompetition,
): CupState | undefined {
  const season = normalizeSeason(save.season);
  return (save.cups ?? []).find(
    (cup) =>
      cup.competition === competition && normalizeSeason(cup.season) === season,
  );
}

function userFixtureOfRound(
  cup: CupState,
  roundIndex: number,
  userClubId: string,
): CupFixture | null {
  const round = cup.rounds[roundIndex];
  if (!round) return null;
  const fixture = round.fixtures.find(
    (item) =>
      (item.homeId === userClubId || item.awayId === userClubId) &&
      !cup.results[item.id],
  );
  return fixture ?? null;
}

function isRoundDue(
  save: LocalCareerSave,
  cup: CupState,
  roundIndex: number,
  totalMatchdays: number,
): boolean {
  const scheduledAfter = cupScheduleFor(cup.competition, totalMatchdays)[roundIndex];
  if (scheduledAfter === undefined) return false;
  return save.matchday - 1 >= scheduledAfter;
}

/**
 * User cup match whose round is due (the league matchday is already played)
 * but that is still waiting to be played.
 */
export function getPendingUserCupMatch(
  save: LocalCareerSave,
  competition?: CupCompetition,
): PendingCupMatch | null {
  const totalMatchdays = leagueInfoForSave(save).totalMatchdays;
  for (const competitionId of CUP_ORDER) {
    if (competition && competitionId !== competition) continue;
    const cup = cupOfSeason(save, competitionId);
    if (!cup || cup.winnerId !== null) continue;
    const roundIndex = cup.nextRound;
    if (roundIndex >= cup.rounds.length) continue;
    const fixture = userFixtureOfRound(cup, roundIndex, save.clubId);
    if (
      !fixture ||
      !isRoundDue(save, cup, roundIndex, totalMatchdays)
    ) {
      continue;
    }
    return {
      competition: cup.competition,
      cup,
      roundIndex,
      roundLabel: cup.rounds[roundIndex].label,
      fixture,
      scheduledAfter:
        cupScheduleFor(cup.competition, totalMatchdays)[roundIndex] ?? 0,
    };
  }
  return null;
}

/** Next cup match of the user: the one to play now, or the next scheduled one. */
export function getNextUserCupMatch(
  save: LocalCareerSave,
): UpcomingCupMatch | null {
  const pending = getPendingUserCupMatch(save);
  if (pending) return { ...pending, pending: true };
  const totalMatchdays = leagueInfoForSave(save).totalMatchdays;
  let best: UpcomingCupMatch | null = null;
  for (const competition of CUP_ORDER) {
    const cup = cupOfSeason(save, competition);
    if (!cup || cup.winnerId !== null) continue;
    const roundIndex = cup.nextRound;
    if (roundIndex >= cup.rounds.length) continue;
    const fixture = userFixtureOfRound(cup, roundIndex, save.clubId);
    if (!fixture) continue;
    const scheduledAfter = cupScheduleFor(cup.competition, totalMatchdays)[roundIndex];
    if (scheduledAfter === undefined) continue;
    const entry: UpcomingCupMatch = {
      competition,
      cup,
      roundIndex,
      roundLabel: cup.rounds[roundIndex].label,
      fixture,
      scheduledAfter,
      pending: false,
    };
    if (!best || entry.scheduledAfter < best.scheduledAfter) best = entry;
  }
  return best;
}

function finishPendingCupRound(
  save: LocalCareerSave,
  competition: CupCompetition,
  provided?: {
    fixtureId: string;
    userResult: StoredMatchResult;
    matchDetail?: MatchResult | null;
    /** Penalties taken by the user in the playable shootout of a drawn tie. */
    penalties?: CupPenalties;
  },
): LocalCareerSave {
  const pending = getPendingUserCupMatch(save, competition);
  if (!pending) return save;
  const round = pending.cup.rounds[pending.roundIndex];
  const seed = cupRoundSeed(save, pending.competition, pending.roundIndex);
  const results: Record<string, CupMatchResult> = { ...pending.cup.results };
  const matchDetails: MatchResult[] = [];
  const userLineup = userLineupForCups(save);
  for (const fixture of round.fixtures) {
    if (results[fixture.id]) continue;
    if (provided && fixture.id === provided.fixtureId) {
      results[fixture.id] = attachCupWinner(
        fixture,
        provided.userResult,
        seed,
        provided.penalties,
      );
      if (provided.matchDetail) matchDetails.push(provided.matchDetail);
      continue;
    }
    results[fixture.id] = simulateCupFixture({
      save,
      fixture,
      matchday: Math.max(1, save.matchday - 1),
      seed,
      userLineup,
      matchDetails,
    });
  }
  const cup = advanceCup(
    pending.cup,
    pending.roundIndex,
    results,
    save.careerSeed,
  );
  const seasonStats = accumulateMatchdayStats(save.seasonStats, matchDetails);
  const season = normalizeSeason(save.season);
  const userCupResult = results[pending.fixture.id];
  const userWonMatch = userCupResult?.winnerId === save.clubId;
  const nextSave = applyLifeCupResult(save, userWonMatch);
  const goalScorerIds: string[] = [];
  if (userCupResult) {
    for (const scorer of userCupResult.scorers ?? []) {
      if (scorer.playerId) goalScorerIds.push(scorer.playerId);
    }
    for (const line of userCupResult.players ?? []) {
      if (line.goals > 0) goalScorerIds.push(line.playerId);
    }
  }
  const withAlbum = userCupResult
    ? addAlbumForMatch(nextSave, {
        season,
        matchday: Math.max(1, save.matchday - 1),
        homeId: pending.fixture.homeId,
        awayId: pending.fixture.awayId,
        homeGoals: userCupResult.homeGoals,
        awayGoals: userCupResult.awayGoals,
        userClubId: save.clubId,
        goalScorerIds,
      })
    : nextSave;
  return {
    ...withAlbum,
    cups: (save.cups ?? []).map((item) =>
      item.competition === cup.competition &&
      normalizeSeason(item.season) === season
        ? cup
        : item,
    ),
    seasonStats,
  };
}

/** Play the user's pending cup match without watching it. */
export function playPendingUserCupMatch(
  save: LocalCareerSave,
  competition: CupCompetition,
): LocalCareerSave {
  return finishPendingCupRound(save, competition);
}

/** Record the result of the user's live cup match and close its round. */
export function recordUserCupResult(
  save: LocalCareerSave,
  input: {
    competition: CupCompetition;
    fixtureId: string;
    userResult: StoredMatchResult;
    matchDetail?: MatchResult | null;
    /** Penalties taken by the user in the playable shootout of a drawn tie. */
    penalties?: CupPenalties;
  },
): LocalCareerSave {
  return finishPendingCupRound(save, input.competition, input);
}

function isCupState(value: unknown): value is CupState {
  if (typeof value !== "object" || value === null) return false;
  const cup = value as Partial<CupState>;
  return (
    typeof cup.competition === "string" &&
    Array.isArray(cup.entrants) &&
    Array.isArray(cup.rounds) &&
    typeof cup.nextRound === "number" &&
    typeof cup.results === "object" &&
    cup.results !== null
  );
}

/**
 * Fill the cups field for older saves. When the field is missing, the cups of
 * the current season are created and the rounds already due are played. Cups
 * introduced later (for example the European cups in the first season) are
 * added to existing saves and caught up.
 */
export function ensureCupState(save: LocalCareerSave): LocalCareerSave {
  const raw = (save as Partial<LocalCareerSave>).cups;
  const season = normalizeSeason(save.season);
  const leagueId = leagueIdOfClubInSave(save, save.clubId);
  const leagueClubs = allLeagueClubsForSave(save);
  const worldStandings = worldStandingsForSave(save);
  const catchUp = (base: LocalCareerSave): LocalCareerSave => {
    let next = base;
    const lastPlayed = Math.max(0, save.matchday - 1);
    for (let matchday = 1; matchday <= lastPlayed; matchday += 1) {
      next = playCupRoundsForMatchday(next, matchday);
    }
    return next;
  };
  if (Array.isArray(raw)) {
    const cups = raw.filter(isCupState).map((cup) => ({
      ...cup,
      season: normalizeSeason(cup.season ?? season),
      nextRound: Math.min(
        cup.rounds.length,
        Math.max(0, Math.floor(cup.nextRound)),
      ),
      winnerId: typeof cup.winnerId === "string" ? cup.winnerId : null,
      runnerUpId: typeof cup.runnerUpId === "string" ? cup.runnerUpId : null,
    }));
    const expected = createCupsForSeason({
      season,
      careerSeed: save.careerSeed,
      history: save.seasonHistory,
      leagueId,
      leagueClubs,
      worldStandings,
    });
    const missing = expected.filter(
      (cup) =>
        !cups.some(
          (existing) =>
            existing.competition === cup.competition &&
            existing.season === cup.season,
        ),
    );
    if (missing.length === 0) return { ...save, cups };
    return catchUp({ ...save, cups: [...cups, ...missing] });
  }
  return catchUp({
    ...save,
    cups: createCupsForSeason({
      season,
      careerSeed: save.careerSeed,
      history: save.seasonHistory,
      leagueId,
      leagueClubs,
      worldStandings,
    }),
  });
}

/** League of every national cup. */
export const LEAGUE_BY_NATIONAL_CUP: Record<NationalCupCompetition, string> =
  Object.fromEntries(
    Object.entries(NATIONAL_CUP_BY_LEAGUE).map(([leagueId, cup]) => [cup, leagueId]),
  ) as Record<NationalCupCompetition, string>;

/** Simulate a world cup fixture with the same rules as the world leagues. */
function simulateWorldCupFixture(
  fixture: CupFixture,
  seed: string,
): CupMatchResult {
  const hash = hashString(`${seed}:${fixture.id}`);
  const home = clubStrength(fixture.homeId);
  const away = clubStrength(fixture.awayId);
  const diff = Math.max(-8, Math.min(8, home - away));
  const rollHome = (hash % 1000) / 1000;
  const rollAway = ((hash >>> 10) % 1000) / 1000;
  const homeGoals = Math.max(
    0,
    Math.min(5, Math.round(1.25 + diff * 0.22 + (rollHome - 0.5) * 2.2)),
  );
  const awayGoals = Math.max(
    0,
    Math.min(5, Math.round(1.05 - diff * 0.22 + (rollAway - 0.5) * 2.2)),
  );
  return attachCupWinner(fixture, { homeGoals, awayGoals, scorers: [] }, seed);
}

/** Play a simulated cup up to the matchdays already played in the save. */
function simulateCupToMatchday(params: {
  competition: CupCompetition;
  season: number;
  careerSeed: string;
  entrants: readonly string[];
  totalMatchdays: number;
  throughMatchday: number;
}): CupState {
  let cup = createCup(
    params.competition,
    params.season,
    params.careerSeed,
    params.entrants,
  );
  const schedule = cupScheduleFor(params.competition, params.totalMatchdays);
  while (
    cup.winnerId === null &&
    cup.nextRound < cup.rounds.length &&
    (schedule[cup.nextRound] ?? Number.POSITIVE_INFINITY) <=
      params.throughMatchday
  ) {
    const roundIndex = cup.nextRound;
    const round = cup.rounds[roundIndex];
    const seed = `${params.careerSeed}:worldcup:s${params.season}:${params.competition}:r${roundIndex}`;
    const results: Record<string, CupMatchResult> = { ...cup.results };
    for (const fixture of round.fixtures) {
      if (results[fixture.id]) continue;
      results[fixture.id] = simulateWorldCupFixture(fixture, seed);
    }
    cup = advanceCup(cup, roundIndex, results, params.careerSeed);
  }
  return cup;
}

/**
 * Every cup of the current season for the world screen: the cups already in
 * the save and the simulated cups of the other leagues (national cups and,
 * for a Serie B career, the European cups).
 */
export function cupsWorldViewForSave(save: LocalCareerSave): CupState[] {
  const season = normalizeSeason(save.season);
  const existing = (save.cups ?? []).filter(
    (cup) => normalizeSeason(cup.season) === season,
  );
  const throughBase = Math.min(Math.max(0, save.matchday - 1), 60);
  const hasEuropean = existing.some(
    (cup) =>
      cup.competition === "champions" ||
      cup.competition === "europa" ||
      cup.competition === "conference",
  );
  const euroCups = new Map<CupCompetition, CupState>();
  if (!hasEuropean) {
    const orders: Record<string, string[]> = {};
    for (const leagueId of TOP_LEAGUES) {
      orders[leagueId] = worldStandingsForSeason(save, leagueId);
    }
    const take = (id: string, from: number, to: number): string[] =>
      orders[id]?.slice(from - 1, to) ?? [];
    const entrantsByCompetition: [CupCompetition, string[]][] = [
      [
        "champions",
        [
          ...take("serie-a", 1, 4),
          ...take("premier-league", 1, 3),
          ...take("la-liga", 1, 3),
          ...take("bundesliga", 1, 2),
          ...take("ligue-1", 1, 2),
          ...take("eredivisie", 1, 1),
          ...take("primeira-liga", 1, 1),
        ],
      ],
      [
        "europa",
        [
          ...take("serie-a", 5, 6),
          ...take("premier-league", 4, 5),
          ...take("la-liga", 4, 5),
          ...take("bundesliga", 3, 4),
          ...take("ligue-1", 3, 4),
          ...take("eredivisie", 2, 4),
          ...take("primeira-liga", 2, 4),
        ],
      ],
      [
        "conference",
        [
          ...take("serie-a", 7, 7),
          ...take("premier-league", 6, 6),
          ...take("la-liga", 6, 6),
          ...take("bundesliga", 5, 5),
          ...take("ligue-1", 5, 5),
          ...take("eredivisie", 5, 5),
          ...take("primeira-liga", 5, 6),
        ],
      ],
    ];
    const total = leagueInfoForSave(save).totalMatchdays;
    for (const [competition, entrants] of entrantsByCompetition) {
      if (entrants.length === 0) continue;
      euroCups.set(
        competition,
        simulateCupToMatchday({
          competition,
          season,
          careerSeed: save.careerSeed,
          entrants,
          totalMatchdays: total,
          throughMatchday: Math.min(throughBase, total),
        }),
      );
    }
  }

  return CUP_ORDER.flatMap((competition) => {
    const inSave = existing.find((cup) => cup.competition === competition);
    if (inSave) return [inSave];
    if (isNationalCup(competition)) {
      const leagueId = LEAGUE_BY_NATIONAL_CUP[competition];
      if (!leagueId) return [];
      const entrants = worldStandingsForSeason(save, leagueId);
      if (entrants.length < 16) return [];
      const total = leagueInfoForSave(save, leagueId).totalMatchdays;
      return [
        simulateCupToMatchday({
          competition,
          season,
          careerSeed: save.careerSeed,
          entrants,
          totalMatchdays: total,
          throughMatchday: Math.min(throughBase, total),
        }),
      ];
    }
    const simulated = euroCups.get(competition);
    return simulated ? [simulated] : [];
  });
}

/** Winners of the cups of a season, in display order. */
export function cupWinnersOf(
  cups: readonly CupState[] | undefined,
): { competition: CupCompetition; clubId: string }[] {
  const winners: { competition: CupCompetition; clubId: string }[] = [];
  for (const competition of CUP_ORDER) {
    const cup = cups?.find((item) => item.competition === competition);
    if (cup?.winnerId) winners.push({ competition, clubId: cup.winnerId });
  }
  return winners;
}
