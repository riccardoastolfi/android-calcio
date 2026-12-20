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
 * Build the cups of a season. European cups need the final standings of the
 * previous season, stored in the season history.
 */
export function createCupsForSeason(params: {
  season: number;
  careerSeed: string;
  history?: readonly SeasonHistoryEntry[];
}): CupState[] {
  const season = normalizeSeason(params.season);
  const completed = [...(params.history ?? [])]
    .filter(
      (entry) =>
        Array.isArray(entry.finalStandings) && entry.finalStandings.length >= 20,
    )
    .sort((a, b) => b.season - a.season)[0];
  const serieAOrder = completed?.finalStandings?.slice(0, 20) ?? [...SERIE_A_CLUB_IDS];
  const cups: CupState[] = [
    createCup("coppa-italia", season, params.careerSeed, serieAOrder),
  ];

  const table = completed?.finalStandings;
  if (!table) return cups;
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

/**
 * Play the cup rounds scheduled on or before this league matchday.
 * Returns the save unchanged when no round is due.
 */
export function playCupRoundsForMatchday(
  save: LocalCareerSave,
  matchday: number,
): LocalCareerSave {
  const cups = save.cups ?? [];
  if (cups.length === 0) return save;
  const season = normalizeSeason(save.season);
  let changed = false;
  let seasonStats = save.seasonStats;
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
      const seed = `${save.careerSeed}:cup:s${season}:${cup.competition}:r${roundIndex}`;
      const results: Record<string, CupMatchResult> = { ...cup.results };
      const userLineup = sanitizeLineupForClub({
        clubId: save.clubId,
        formation: save.tactics.formation,
        lineup: save.lineup,
        playerClubs: save.playerClubs,
        discipline: save.discipline,
        playerDevelopment: save.playerDevelopment,
        injuries: save.injuries,
      });
      const matchDetails: MatchResult[] = [];
      for (const fixture of round.fixtures) {
        const localFixture: LocalFixture = {
          id: fixture.id,
          matchday,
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
          onMatchDetail: (match) => {
            matchDetails.push(match);
          },
        });
        const homeGoals = simulation.result.homeGoals;
        const awayGoals = simulation.result.awayGoals;
        let winnerId: string;
        let penalties: CupPenalties | undefined;
        if (homeGoals !== awayGoals) {
          winnerId = homeGoals > awayGoals ? fixture.homeId : fixture.awayId;
        } else {
          penalties = shootout(fixture.id, seed);
          winnerId =
            penalties.home > penalties.away ? fixture.homeId : fixture.awayId;
        }
        results[fixture.id] = {
          ...simulation.result,
          winnerId,
          ...(penalties ? { penalties } : {}),
        };
      }
      seasonStats = accumulateMatchdayStats(seasonStats, matchDetails);
      const winners = round.fixtures.map((fixture) => results[fixture.id].winnerId);
      const totalRounds = ROUND_LABELS[cup.competition].length;
      const isFinal = roundIndex === totalRounds - 1;
      if (isFinal) {
        const finalFixture = round.fixtures[0];
        const winnerId = results[finalFixture.id].winnerId;
        cup = {
          ...cup,
          results,
          nextRound: totalRounds,
          winnerId,
          runnerUpId:
            winnerId === finalFixture.homeId ? finalFixture.awayId : finalFixture.homeId,
        };
      } else {
        const nextRound: CupRound = buildNextRound(
          cup,
          save.careerSeed,
          roundIndex,
          winners,
        );
        cup = {
          ...cup,
          results,
          nextRound: roundIndex + 1,
          rounds: [...cup.rounds, nextRound],
        };
      }
      changed = true;
    }
    nextCups.push(cup);
  }

  if (!changed) return save;
  return { ...save, cups: nextCups, seasonStats };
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
 * the current season are created and the rounds already due are played.
 */
export function ensureCupState(save: LocalCareerSave): LocalCareerSave {
  const raw = (save as Partial<LocalCareerSave>).cups;
  if (Array.isArray(raw)) {
    const cups = raw.filter(isCupState).map((cup) => ({
      ...cup,
      nextRound: Math.min(
        cup.rounds.length,
        Math.max(0, Math.floor(cup.nextRound)),
      ),
      winnerId: typeof cup.winnerId === "string" ? cup.winnerId : null,
      runnerUpId: typeof cup.runnerUpId === "string" ? cup.runnerUpId : null,
    }));
    return { ...save, cups };
  }
  const season = normalizeSeason(save.season);
  let next: LocalCareerSave = {
    ...save,
    cups: createCupsForSeason({
      season,
      careerSeed: save.careerSeed,
      history: save.seasonHistory,
    }),
  };
  const lastPlayed = Math.max(0, save.matchday - 1);
  for (let matchday = 1; matchday <= lastPlayed; matchday += 1) {
    next = playCupRoundsForMatchday(next, matchday);
  }
  return next;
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
