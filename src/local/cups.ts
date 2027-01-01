/**
 * Local knockout cups for the Serie A career: Coppa Italia and the three
 * European cups (Champions League, Europa League, Conference League).
 *
 * - Coppa Italia: all 20 Serie A clubs. Seeds 13-20 play a preliminary round,
 *   then the 4 winners join seeds 1-12 in the round of 16.
 * - European cups: Italian clubs qualify from the previous season's final
 *   standings (top 4 -> Champions, 5th-6th -> Europa, 7th -> Conference).
 *   The other clubs come from the foreign leagues of the market pool.
 * - Every round is single-leg, played after a fixed league matchday. Draws
 *   are decided by a penalty shootout. All results are deterministic.
 */
import type { MatchResult } from "../engine";
import {
  getAllClubs,
  SERIE_A_CLUB_IDS,
  sanitizeLineupForClub,
  simulateLocalFixture,
} from "./dataset";
import { accumulateMatchdayStats } from "./development";
import type { SeasonHistoryEntry } from "./development";
import { normalizeSeason, type LocalFixture, type StoredMatchResult } from "./fixtures";
import type { LocalCareerSave } from "./storage";
import { applyLifeCupResult, lifeOf } from "./managerLife";
import { leagueOfClub } from "./leagues";
import { weatherForMatchday } from "./weather";

export type CupCompetition = "coppa-italia" | "champions" | "europa" | "conference";

export const CUP_LABELS: Record<CupCompetition, string> = {
  "coppa-italia": "Coppa Italia",
  champions: "Champions League",
  europa: "Europa League",
  conference: "Conference League",
};

export const CUP_SHORT_LABELS: Record<CupCompetition, string> = {
  "coppa-italia": "Coppa Italia",
  champions: "Champions",
  europa: "Europa",
  conference: "Conference",
};

export const CUP_ORDER: readonly CupCompetition[] = [
  "coppa-italia",
  "champions",
  "europa",
  "conference",
];

const ROUND_LABELS: Record<CupCompetition, readonly string[]> = {
  "coppa-italia": [
    "Turno preliminare",
    "Ottavi di finale",
    "Quarti di finale",
    "Semifinali",
    "Finale",
  ],
  champions: ["Ottavi di finale", "Quarti di finale", "Semifinali", "Finale"],
  europa: ["Ottavi di finale", "Quarti di finale", "Semifinali", "Finale"],
  conference: ["Quarti di finale", "Semifinali", "Finale"],
};

/** League matchday after which each cup round is played. */
export const CUP_SCHEDULE: Record<CupCompetition, readonly number[]> = {
  "coppa-italia": [8, 13, 18, 25, 36],
  champions: [10, 16, 24, 36],
  europa: [10, 16, 24, 36],
  conference: [16, 24, 36],
};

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

const FOREIGN_LEAGUES = [
  "premier-league",
  "la-liga",
  "bundesliga",
  "ligue-1",
  "eredivisie",
  "primeira-liga",
] as const;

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

/** Foreign clubs ordered by league position: 1st of each league, then 2nd... */
function foreignClubPool(): string[] {
  const byLeague = new Map<string, { clubId: string; position: number }[]>();
  for (const club of getAllClubs()) {
    const leagueId = club.documented.leagueId;
    if (!(FOREIGN_LEAGUES as readonly string[]).includes(leagueId)) continue;
    const position = club.documented.previousSeason?.position ?? 99;
    const list = byLeague.get(leagueId);
    if (list) list.push({ clubId: club.id, position });
    else byLeague.set(leagueId, [{ clubId: club.id, position }]);
  }
  for (const list of byLeague.values()) {
    list.sort((a, b) => a.position - b.position || a.clubId.localeCompare(b.clubId));
  }
  const pool: string[] = [];
  for (let position = 1; position <= 20; position += 1) {
    for (const leagueId of FOREIGN_LEAGUES) {
      const entry = byLeague.get(leagueId)?.find((item) => item.position === position);
      if (entry) pool.push(entry.clubId);
    }
  }
  return pool;
}

function createCup(
  competition: CupCompetition,
  season: number,
  careerSeed: string,
  entrants: readonly string[],
): CupState {
  const drawSeed = `${careerSeed}:cup:${season}:${competition}`;
  let firstFixtures: CupFixture[];
  if (competition === "coppa-italia") {
    const low = entrants.slice(12);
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
    rounds: [{ label: ROUND_LABELS[competition][0], fixtures: firstFixtures }],
    nextRound: 0,
    results: {},
    winnerId: null,
    runnerUpId: null,
  };
}

/**
 * Serie A clubs in the order of the documented previous season (2025/26).
 * The career uses it in the first season, when there are no career standings
 * yet, to decide the European qualifications.
 */
function serieAOrderFromDataset(): string[] {
  const clubs = getAllClubs().filter(
    (club) => club.documented.leagueId === "serie-a",
  );
  const rank = (club: (typeof clubs)[number]): number => {
    const previous = club.documented.previousSeason;
    if (!previous) return 100;
    // Clubs promoted from Serie B come after the clubs already in Serie A.
    return previous.competitionId === "serie-a"
      ? previous.position
      : 20 + previous.position;
  };
  const ordered = [...clubs]
    .sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id))
    .map((club) => club.id);
  return ordered.length >= 20 ? ordered.slice(0, 20) : [...SERIE_A_CLUB_IDS];
}

/**
 * Build the cups of a season.
 *
 * The Italian clubs of the European cups come from the final standings of the
 * previous season, stored in the season history. In the first season the
 * documented 2025/26 standings are used instead.
 */
export function createCupsForSeason(params: {
  season: number;
  careerSeed: string;
  history?: readonly SeasonHistoryEntry[];
  /** League of the user's club: cups exist only for Serie A. */
  leagueId?: string;
}): CupState[] {
  if (params.leagueId && params.leagueId !== "serie-a") return [];
  const season = normalizeSeason(params.season);
  const completed = [...(params.history ?? [])]
    .filter(
      (entry) =>
        Array.isArray(entry.finalStandings) && entry.finalStandings.length >= 20,
    )
    .sort((a, b) => b.season - a.season)[0];
  const table = completed?.finalStandings?.slice(0, 20) ?? serieAOrderFromDataset();
  const cups: CupState[] = [
    createCup("coppa-italia", season, params.careerSeed, table),
  ];

  const foreign = foreignClubPool();
  const european: {
    competition: CupCompetition;
    italian: string[];
    foreignCount: number;
    offset: number;
  }[] = [
    { competition: "champions", italian: table.slice(0, 4), foreignCount: 12, offset: 0 },
    { competition: "europa", italian: table.slice(4, 6), foreignCount: 14, offset: 12 },
    { competition: "conference", italian: table.slice(6, 7), foreignCount: 7, offset: 26 },
  ];
  for (const item of european) {
    if (item.italian.length === 0) continue;
    const foreignIds = foreign.slice(item.offset, item.offset + item.foreignCount);
    if (foreignIds.length < item.foreignCount) continue;
    cups.push(
      createCup(item.competition, season, params.careerSeed, [
        ...item.italian,
        ...foreignIds,
      ]),
    );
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
  const pool =
    cup.competition === "coppa-italia" && roundIndex === 0
      ? [...cup.entrants.slice(0, 12), ...winners]
      : [...winners];
  const shuffled = shuffleBySeed(
    pool,
    `${careerSeed}:cup:${cup.season}:${cup.competition}:draw:r${nextIndex}`,
  );
  return {
    label: ROUND_LABELS[cup.competition][nextIndex],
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
  const totalRounds = ROUND_LABELS[cup.competition].length;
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
  const nextCups: CupState[] = [];

  for (const original of cups) {
    let cup = original;
    while (
      cup.winnerId === null &&
      cup.nextRound < cup.rounds.length &&
      (CUP_SCHEDULE[cup.competition][cup.nextRound] ?? Number.POSITIVE_INFINITY) <=
        matchday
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
): boolean {
  const scheduledAfter = CUP_SCHEDULE[cup.competition][roundIndex];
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
  for (const competitionId of CUP_ORDER) {
    if (competition && competitionId !== competition) continue;
    const cup = cupOfSeason(save, competitionId);
    if (!cup || cup.winnerId !== null) continue;
    const roundIndex = cup.nextRound;
    if (roundIndex >= cup.rounds.length) continue;
    const fixture = userFixtureOfRound(cup, roundIndex, save.clubId);
    if (!fixture || !isRoundDue(save, cup, roundIndex)) continue;
    return {
      competition: cup.competition,
      cup,
      roundIndex,
      roundLabel: cup.rounds[roundIndex].label,
      fixture,
      scheduledAfter: CUP_SCHEDULE[cup.competition][roundIndex],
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
  let best: UpcomingCupMatch | null = null;
  for (const competition of CUP_ORDER) {
    const cup = cupOfSeason(save, competition);
    if (!cup || cup.winnerId !== null) continue;
    const roundIndex = cup.nextRound;
    if (roundIndex >= cup.rounds.length) continue;
    const fixture = userFixtureOfRound(cup, roundIndex, save.clubId);
    if (!fixture) continue;
    const scheduledAfter = CUP_SCHEDULE[cup.competition][roundIndex];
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
  const userWonMatch = results[pending.fixture.id]?.winnerId === save.clubId;
  const nextSave = applyLifeCupResult(save, userWonMatch);
  return {
    ...nextSave,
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
  const leagueId = leagueOfClub(save.clubId);
  if (leagueId !== "serie-a") {
    return { ...save, cups: [] };
  }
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
    }),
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
