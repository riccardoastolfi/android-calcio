/**
 * Career progression across seasons:
 * - season stats are accumulated for every player of every simulated match
 * - at the end of a season players improve or decline based on age, minutes
 *   played and match performance (capped by their potential)
 * - the next season rotates the calendar with the developed players
 */
import type { MatchResult } from "../engine";
import { calculateAge } from "../data/simAdapter";
import {
  createCupsForSeason,
  cupWinnersOf,
  playCupRoundsForMatchday,
  type CupCompetition,
} from "./cups";
import {
  createSeasonObjective,
  evaluateSeasonObjective,
  type ObjectiveVerdict,
  type SeasonObjective,
} from "./objectives";
import { advanceFreeAgentsForNextSeason } from "./freeAgents";
import { advanceYouthForNextSeason } from "./youth";
import {
  collectExtraPlayers,
  generateRegensForRetirements,
  processSeasonRetirements,
  type RetiredPlayer,
} from "./generations";
import {
  buildAutoLineup,
  effectivePlayerAbility,
  getAllPlayers,
  getPlayer,
  getPlayerName,
  getSquadForClub,
  sanitizeLineupForClub,
  type PlayerDevelopment,
} from "./dataset";
import { ensureMinimumUserSquad, resolveLoansAtSeasonEnd } from "./transfers";
import { applySeasonProgress } from "./gamification";
import { applyLifeSeason, ensureManagerLife } from "./managerLife";
import { buildSuperCupsForNextSeason } from "./superCup";
import { advanceNationalForNextSeason } from "./national";
import { resetDisciplineForNewSeason } from "./discipline";
import {
  computeStandings,
  formatSeasonLabel,
  normalizeSeason,
  seasonEndDate,
  type LocalFixture,
} from "./fixtures";
import {
  estimateMarketValue,
  estimatePlayerAge,
  estimatePlayerPotential,
} from "./transfers";
import type { LocalCareerSave, ManagerOffer } from "./storage";
import { generateManagerOffers } from "./careerExtras";
import { applySeasonFinances, ensureClubLife, fireManager } from "./clubLife";
import { computeSeasonAwards, type SeasonAwards } from "./history";
import { runAiTransferWindow } from "./marketWindow";
import {
  advanceWorldForNextSeason,
  leagueIdOfClubInSave,
  leagueInfoForClubs,
  leagueInfoForSave,
  leagueOfClubInClubs,
  qualificationOrders,
} from "./world";

export type TrainingFocus =
  | "balanced"
  | "attack"
  | "defense"
  | "fitness"
  | "youth";

export const TRAINING_FOCUS_ORDER: readonly TrainingFocus[] = [
  "balanced",
  "attack",
  "defense",
  "fitness",
  "youth",
];

export const TRAINING_FOCUS_LABELS: Record<TrainingFocus, string> = {
  balanced: "Equilibrato",
  attack: "Attacco",
  defense: "Difesa",
  fitness: "Condizione",
  youth: "Giovani",
};

export const TRAINING_FOCUS_DESCRIPTIONS: Record<TrainingFocus, string> = {
  balanced: "Crescita normale per tutti i reparti.",
  attack: "Più crescita per attaccanti e centrocampisti offensivi.",
  defense: "Più crescita per difensori e portieri.",
  fitness: "Più crescita per i giovani e cali più lenti per i veterani.",
  youth: "Più crescita per i giocatori fino a 23 anni, in prima squadra e in Primavera.",
};

export function normalizeTrainingFocus(value: unknown): TrainingFocus {
  return typeof value === "string" &&
    (TRAINING_FOCUS_ORDER as readonly string[]).includes(value)
    ? (value as TrainingFocus)
    : "balanced";
}

/** Fill the training focus field for older saves. */
export function ensureTrainingFocus(save: LocalCareerSave): LocalCareerSave {
  const focus = normalizeTrainingFocus(save.trainingFocus);
  return save.trainingFocus === focus ? save : { ...save, trainingFocus: focus };
}

export interface SeasonPlayerStats {
  apps: number;
  minutes: number;
  ratingSum: number;
  goals: number;
  assists: number;
}

export type SeasonStatsState = Record<string, SeasonPlayerStats>;

export interface SeasonHistoryEntry {
  season: number;
  label: string;
  /** Club coached by the manager in that season. */
  userClubId?: string;
  championClubId: string;
  userPosition: number;
  userPoints: number;
  userGoalsFor: number;
  userGoalsAgainst: number;
  topScorerPlayerId: string | null;
  topScorerName: string | null;
  topScorerGoals: number;
  /** Best scorer of the manager's own squad in that season. */
  userTopScorerPlayerId?: string | null;
  userTopScorerName?: string | null;
  userTopScorerGoals?: number;
  /** Final league standings of the season (club ids, winner first). */
  finalStandings?: string[];
  /** Cup winners of the season. */
  cupWinners?: { competition: CupCompetition; clubId: string }[];
  /** Board objective result of the season. */
  objective?: {
    label: string;
    targetPosition: number;
    position: number;
    reached: boolean;
  };
  /** Training focus used during the season. */
  trainingFocus?: TrainingFocus;
  /** Individual awards of the season. */
  awards?: SeasonAwards;
}

export interface PlayerChangeSummary {
  playerId: string;
  name: string;
  age: number;
  abilityBefore: number;
  abilityAfter: number;
  valueBefore: number;
  valueAfter: number;
  apps: number;
  minutes: number;
  averageRating: number | null;
}

export interface SeasonReport {
  season: number;
  seasonLabel: string;
  nextSeasonLabel: string;
  championClubId: string;
  userPosition: number;
  userPoints: number;
  topScorerName: string | null;
  topScorerPlayerId?: string | null;
  topScorerGoals: number;
  expiredCount: number;
  squadChanges: PlayerChangeSummary[];
  /** Verdict of the board on the finished season. */
  objectiveVerdict: ObjectiveVerdict | null;
  /** Objective set by the board for the next season. */
  nextObjective: SeasonObjective;
  /** Training focus used during the finished season. */
  trainingFocus: TrainingFocus;
  /** Prospects in the Primavera at the start of the next season. */
  youthCount: number;
  /** Job offers received on the bench after the season. */
  managerOffers?: ManagerOffer[];
  /** Promotion or relegation decided at the end of the season. */
  outcome?: "promoted" | "relegated";
  /** Club coached by the manager in the next season after a move. */
  movedToClubId?: string;
  /** True when the board sacked the manager at the end of the season. */
  fired?: { position: number; targetPosition: number; message: string };
  /** Players of the manager's squad who retired at the end of the season. */
  retiredPlayers?: RetiredPlayer[];
  /** Total retirements of the season across all clubs. */
  leagueRetirements?: number;
  /** Young replacements generated for the AI clubs. */
  newRegens?: number;
  /** Individual awards of the finished season. */
  awards?: SeasonAwards;
  /** Players moved between AI clubs in the end-of-season window. */
  marketMoves?: number;
}

export interface SeasonCompletion {
  save: LocalCareerSave;
  report: SeasonReport;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundAbility(value: number): number {
  return Math.round(clamp(value, 1, 20) * 10) / 10;
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Add the player lines of one match to the season stats. */
export function accumulateMatchStats(
  state: SeasonStatsState | undefined,
  match: Pick<MatchResult, "players">,
): SeasonStatsState {
  const next: SeasonStatsState = { ...(state ?? {}) };
  for (const stat of Object.values(match.players)) {
    if (!stat || stat.minutes <= 0) continue;
    const current = next[stat.playerId];
    next[stat.playerId] = current
      ? {
          apps: current.apps + 1,
          minutes: current.minutes + stat.minutes,
          ratingSum: current.ratingSum + stat.rating,
          goals: current.goals + stat.goals,
          assists: current.assists + stat.assists,
        }
      : {
          apps: 1,
          minutes: stat.minutes,
          ratingSum: stat.rating,
          goals: stat.goals,
          assists: stat.assists,
        };
  }
  return next;
}

/** Add every match of a matchday to the season stats. */
export function accumulateMatchdayStats(
  state: SeasonStatsState | undefined,
  matches: readonly Pick<MatchResult, "players">[],
): SeasonStatsState {
  let next = state ?? {};
  for (const match of matches) next = accumulateMatchStats(next, match);
  return next;
}

export interface DevelopPlayersInput {
  season: number;
  careerSeed: string;
  seasonStats?: SeasonStatsState;
  playerDevelopment?: PlayerDevelopment;
  /** Weekly training focus chosen by the manager during the season. */
  trainingFocus?: TrainingFocus;
  /** Extra players outside the dataset (for example promoted youth players). */
  extraPlayers?: readonly ReturnType<typeof getAllPlayers>[number][];
}

export interface PlayerAbilityChange {
  playerId: string;
  from: number;
  to: number;
}

/**
 * Compute the new current ability of every player after one season.
 * Young players grow more when they play a lot and get good ratings; older
 * players decline, and veterans decline faster. Growth stops at potential.
 */
export function developPlayers(input: DevelopPlayersInput): {
  development: PlayerDevelopment;
  changes: PlayerAbilityChange[];
} {
  const seasonStats = input.seasonStats ?? {};
  const previous = input.playerDevelopment ?? {};
  const season = normalizeSeason(input.season);
  const endDate = seasonEndDate(season);
  const development: PlayerDevelopment = { ...previous };
  const changes: PlayerAbilityChange[] = [];
  const trainingFocus = normalizeTrainingFocus(input.trainingFocus);

  for (const player of [...getAllPlayers(), ...(input.extraPlayers ?? [])]) {
    const baseAbility = player.estimated.currentAbility;
    const current = roundAbility(effectivePlayerAbility(player, previous));
    const age = calculateAge(player.documented.birthDate, endDate) ?? 27;
    const stats = seasonStats[player.id];
    const minutes = stats?.minutes ?? 0;
    const apps = stats?.apps ?? 0;
    const averageRating = apps > 0 && stats ? stats.ratingSum / apps : 0;
    const contributions = stats ? stats.goals + stats.assists : 0;
    const potential = estimatePlayerPotential(player, current);
    const room = Math.max(0, potential - current);
    const minutesShare = clamp(minutes / 2700, 0, 1);

    // How well the player played: average rating around 6.3 is normal.
    const ratingFactor =
      apps >= 3
        ? clamp(
            0.72 +
              (averageRating - 6.3) * 0.45 +
              clamp(contributions * 0.015, 0, 0.25),
            0.55,
            1.35,
          )
        : 0.8;

    let delta = 0;
    if (age <= 28) {
      const base =
        age <= 19
          ? 1.25
          : age <= 21
            ? 1.0
            : age <= 23
              ? 0.7
              : age <= 25
                ? 0.45
                : age <= 27
                  ? 0.28
                  : 0.15;
      const roomFactor = clamp(room / 2.5, 0, 1.5);
      const minutesFactor = 0.22 + 0.88 * minutesShare;
      delta += base * roomFactor * minutesFactor * ratingFactor;
    }
    if (age >= 30) {
      const decline =
        age >= 36
          ? 1.0
          : age >= 34
            ? 0.8
            : age >= 32
              ? 0.55
              : age >= 31
                ? 0.38
                : 0.22;
      const minutesFactor = 0.85 + 0.15 * minutesShare;
      delta -= decline * minutesFactor;
    } else if (age === 29) {
      // Prime age: small drift based on playing time.
      delta += minutesShare * 0.12 - 0.06;
    }

    // Weekly training focus: a small bonus during the season.
    const focusMinutes = 0.22 + 0.88 * minutesShare;
    const group = player.documented.positionGroup;
    if (trainingFocus === "attack") {
      if (group === "FWD") delta += 0.25 * focusMinutes;
      else if (group === "MID") delta += 0.1 * focusMinutes;
    } else if (trainingFocus === "defense") {
      if (group === "DEF" || group === "GK") delta += 0.22 * focusMinutes;
      else if (group === "MID") delta += 0.05 * focusMinutes;
    } else if (trainingFocus === "fitness") {
      if (age <= 28) delta += 0.12 * focusMinutes;
      else if (delta < 0) delta *= 0.8;
    } else if (trainingFocus === "youth") {
      if (age <= 21) delta += 0.3 * focusMinutes;
      else if (age <= 23) delta += 0.15 * focusMinutes;
    }

    const noise =
      ((hashString(`${input.careerSeed}:${season}:${player.id}:dev`) % 201) -
        100) /
      100;
    if (Math.abs(delta) > 0.001) delta += noise * 0.08;

    let nextAbility: number;
    if (delta > 0) {
      nextAbility = Math.min(Math.max(current, potential), current + delta);
    } else {
      nextAbility = Math.max(1, current + delta);
    }
    nextAbility = roundAbility(nextAbility);
    if (Math.abs(nextAbility - current) < 0.05) continue;

    changes.push({ playerId: player.id, from: current, to: nextAbility });
    if (Math.abs(nextAbility - baseAbility) < 0.05) {
      delete development[player.id];
    } else {
      development[player.id] = nextAbility;
    }
  }

  return { development, changes };
}

/** Top scorer of a season from the tracked player stats. */
function topScorerOf(
  seasonStats: SeasonStatsState,
): { playerId: string; goals: number } | null {
  let best: { playerId: string; goals: number } | null = null;
  for (const [playerId, stats] of Object.entries(seasonStats)) {
    if (stats.goals <= 0) continue;
    if (!getPlayer(playerId)) continue;
    if (!best || stats.goals > best.goals) {
      best = { playerId, goals: stats.goals };
    }
  }
  return best;
}

/**
 * Close the finished season and start the next one: archive the final
 * standings, develop (or decline) every player, reset the league and rebuild
 * a valid lineup with the new values.
 */
export function startNextSeason(
  save: LocalCareerSave,
  fixtures: readonly LocalFixture[],
  totalMatchdays: number,
): SeasonCompletion {
  const season = normalizeSeason(save.season);
  const nextSeason = season + 1;
  const leagueId = leagueIdOfClubInSave(save, save.clubId);
  const league = leagueInfoForSave(save, leagueId);
  // Close cup rounds still waiting for the user's match before archiving them.
  const seasonBase = (save.cups?.length ?? 0) > 0
    ? playCupRoundsForMatchday(save, Number.MAX_SAFE_INTEGER)
    : save;
  const seasonStats = seasonBase.seasonStats ?? {};
  const developmentBefore = save.playerDevelopment ?? {};
  const trainingFocus = normalizeTrainingFocus(save.trainingFocus);

  const standings = computeStandings(
    league.clubIds,
    fixtures,
    save.results ?? {},
  );
  const userIndex = standings.findIndex((row) => row.clubId === save.clubId);
  const userRow = userIndex >= 0 ? standings[userIndex] : undefined;
  const championClubId = standings[0]?.clubId ?? save.clubId;

  // Every extra player stored in the save (free agents, promoted youth,
  // generated regens) also develops and can retire.
  const extraPlayers = collectExtraPlayers(save);

  const { development, changes } = developPlayers({
    season,
    careerSeed: save.careerSeed,
    seasonStats,
    playerDevelopment: developmentBefore,
    trainingFocus,
    extraPlayers,
  });
  const changeById = new Map(changes.map((change) => [change.playerId, change]));

  const expiredCount = (save.transferLog ?? []).filter(
    (entry) => entry.type === "expire" && entry.matchday > totalMatchdays,
  ).length;

  const topScorer = topScorerOf(seasonStats);
  const topScorerName = topScorer
    ? getPlayerName(topScorer.playerId) ?? null
    : null;
  const awards = computeSeasonAwards({
    seasonStats,
    season,
    playerClubs: save.playerClubs,
  });

  const squad = getSquadForClub(
    save.clubId,
    save.playerClubs,
    developmentBefore,
  );
  let userTopScorer: { playerId: string; goals: number } | null = null;
  for (const player of squad) {
    const goals = seasonStats[player.id]?.goals ?? 0;
    if (goals <= 0) continue;
    if (!userTopScorer || goals > userTopScorer.goals) {
      userTopScorer = { playerId: player.id, goals };
    }
  }
  const userTopScorerName = userTopScorer
    ? getPlayerName(userTopScorer.playerId) ?? null
    : null;
  const squadChanges: PlayerChangeSummary[] = squad
    .map((player) => {
      const base = getPlayer(player.id) ?? player;
      const before = roundAbility(
        effectivePlayerAbility(base, developmentBefore),
      );
      const change = changeById.get(player.id);
      const after = change ? change.to : before;
      const stats = seasonStats[player.id];
      return {
        playerId: player.id,
        name: base.documented.name,
        age: estimatePlayerAge(base, nextSeason),
        abilityBefore: before,
        abilityAfter: after,
        valueBefore: estimateMarketValue(base, { season, ability: before }),
        valueAfter: estimateMarketValue(base, {
          season: nextSeason,
          ability: after,
        }),
        apps: stats?.apps ?? 0,
        minutes: stats?.minutes ?? 0,
        averageRating:
          stats && stats.apps > 0
            ? Math.round((stats.ratingSum / stats.apps) * 100) / 100
            : null,
      };
    })
    .sort(
      (a, b) =>
        b.abilityAfter - b.abilityBefore - (a.abilityAfter - a.abilityBefore) ||
        b.valueAfter - b.valueBefore - (a.valueAfter - a.valueBefore) ||
        a.name.localeCompare(b.name, "it"),
    );

  const userPosition = userIndex >= 0 ? userIndex + 1 : standings.length;
  const previousHistory = save.seasonHistory ?? [];
  const previousPosition =
    previousHistory.length > 0
      ? previousHistory[previousHistory.length - 1].userPosition
      : null;
  const objective =
    save.objective ??
    createSeasonObjective({
      clubId: save.clubId,
      season,
      previousPosition,
      leagueId: league.id,
    });
  const objectiveVerdict = evaluateSeasonObjective(objective, userPosition);
  const cupWinners = cupWinnersOf(seasonBase.cups);
  // World season: archive every league, simulate the other championships and
  // apply promotions and relegations between Serie A and Serie B. The user's
  // club goes up or down with its final position.
  const worldNext = advanceWorldForNextSeason({
    save,
    season,
    careerSeed: save.careerSeed,
    userLeagueId: leagueId,
    userFinalStandings: standings.map((row) => row.clubId),
  });
  const nextLeagueId = leagueOfClubInClubs(worldNext.leagueClubs, save.clubId);
  const nextLeague = leagueInfoForClubs(
    nextLeagueId,
    worldNext.leagueClubs[nextLeagueId] ?? league.clubIds,
  );
  let outcome: "promoted" | "relegated" | undefined;
  if (leagueId === "serie-b" && nextLeagueId === "serie-a") {
    outcome = "promoted";
  } else if (leagueId === "serie-a" && nextLeagueId === "serie-b") {
    outcome = "relegated";
  }
  const nextClubId = save.clubId;
  const nextObjective = createSeasonObjective({
    clubId: nextClubId,
    season: nextSeason,
    previousPosition: outcome ? null : userPosition,
    leagueId: nextLeague.id,
    clubs: nextLeague.clubs,
  });
  const nextYouth = advanceYouthForNextSeason({
    youth: save.youth ?? [],
    clubId: save.clubId,
    careerSeed: save.careerSeed,
    nextSeason,
    trainingFocus,
    newClassCount: 5,
  });

  const historyEntry: SeasonHistoryEntry = {
    season,
    label: formatSeasonLabel(season),
    userClubId: save.clubId,
    championClubId,
    userPosition,
    userPoints: userRow?.points ?? 0,
    userGoalsFor: userRow?.goalsFor ?? 0,
    userGoalsAgainst: userRow?.goalsAgainst ?? 0,
    topScorerPlayerId: topScorer?.playerId ?? null,
    topScorerName,
    topScorerGoals: topScorer?.goals ?? 0,
    userTopScorerPlayerId: userTopScorer?.playerId ?? null,
    userTopScorerName,
    userTopScorerGoals: userTopScorer?.goals ?? 0,
    finalStandings: standings.map((row) => row.clubId),
    cupWinners,
    objective: {
      label: objective.label,
      targetPosition: objective.targetPosition,
      position: userPosition,
      reached: objectiveVerdict.reached,
    },
    trainingFocus,
    awards,
  };

  const seasonPlayed = Object.keys(save.results ?? {}).length > 0;
  const relegatedZone =
    !objectiveVerdict.reached && userPosition >= league.clubs.length - 2;
  if (seasonPlayed && (objectiveVerdict.severity === "danger" || relegatedZone)) {
    const firedRecord = {
      season,
      matchday: save.matchday,
      position: userPosition,
      targetPosition: objective.targetPosition,
      message: `${objectiveVerdict.message} La società ti ha esonerato.`,
    };
    const firedSave = fireManager(
      {
        ...ensureClubLife(save),
        seasonHistory: [...previousHistory, historyEntry],
        objective,
        updatedAt: new Date().toISOString(),
      },
      firedRecord,
    );
    const firedReport: SeasonReport = {
      season,
      seasonLabel: formatSeasonLabel(season),
      nextSeasonLabel: formatSeasonLabel(nextSeason),
      championClubId,
      userPosition,
      userPoints: historyEntry.userPoints,
      topScorerName,
      topScorerPlayerId: topScorer?.playerId ?? null,
      topScorerGoals: historyEntry.topScorerGoals,
      expiredCount,
      squadChanges,
      objectiveVerdict,
      nextObjective,
      trainingFocus,
      youthCount: save.youth?.length ?? 0,
      managerOffers: [],
      fired: {
        position: userPosition,
        targetPosition: objective.targetPosition,
        message: firedRecord.message,
      },
    };
    return { save: firedSave, report: firedReport };
  }

  const discipline = resetDisciplineForNewSeason(save.discipline);
  const loansResolved = resolveLoansAtSeasonEnd(save);
  const freeAgentsNext = advanceFreeAgentsForNextSeason({
    pool: save.freeAgentPool ?? [],
    playerClubs: loansResolved.playerClubs,
    season: nextSeason,
    careerSeed: save.careerSeed,
  });
  // Retirements and young replacements for the next season.
  const retireResult = processSeasonRetirements({
    save,
    season,
    playerClubs: freeAgentsNext.playerClubs,
    development,
    extras: extraPlayers,
  });
  const regenResult = generateRegensForRetirements({
    save,
    season,
    retired: retireResult.retired,
    playerClubs: retireResult.playerClubs,
    development,
  });
  const retiredIds = new Set(retireResult.retired.map((entry) => entry.playerId));
  // End-of-season window of the AI clubs: signings and sales in every league.
  const aiWindow = runAiTransferWindow({
    season,
    nextSeason,
    careerSeed: save.careerSeed,
    userClubId: save.clubId,
    playerClubs: regenResult.playerClubs,
    contracts: loansResolved.contracts,
    leagueClubs: worldNext.leagueClubs,
    development,
    retiredIds: new Set([
      ...(save.retiredPlayers ?? []).map((entry) => entry.playerId),
      ...retiredIds,
    ]),
  });
  const nextPlayerClubs = aiWindow.playerClubs;
  const nextFreeAgentPool = freeAgentsNext.freeAgentPool.filter(
    (agent) => !retiredIds.has(agent.id),
  );
  const nextRegenPool = [...(save.regenPool ?? []), ...regenResult.regens];
  const remainingSquad = getSquadForClub(
    save.clubId,
    nextPlayerClubs,
    development,
  );
  // Save the ability of every player of the squad for the new season.
  const abilityHistory: Record<string, { season: number; ability: number }[]> = {
    ...(save.abilityHistory ?? {}),
  };
  for (const player of remainingSquad) {
    const base = getPlayer(player.id) ?? player;
    const ability = roundAbility(effectivePlayerAbility(base, development));
    const entries = (abilityHistory[player.id] ?? []).filter(
      (entry) => entry.season !== nextSeason,
    );
    abilityHistory[player.id] = [...entries, { season: nextSeason, ability }];
  }
  let lineup = save.lineup ?? {};
  if (remainingSquad.length >= 11) {
    try {
      lineup = sanitizeLineupForClub({
        clubId: save.clubId,
        formation: save.tactics.formation,
        lineup,
        playerClubs: nextPlayerClubs,
        discipline,
        playerDevelopment: development,
      });
    } catch {
      lineup = buildAutoLineup(
        save.clubId,
        save.tactics.formation,
        nextPlayerClubs,
        discipline,
        development,
      );
    }
  }

  const nextHistory = [...(save.seasonHistory ?? []), historyEntry];
  const managerOffers = generateManagerOffers(save, userPosition, season);
  const nextCups = createCupsForSeason({
    season: nextSeason,
    careerSeed: save.careerSeed,
    history: nextHistory,
    leagueId: nextLeague.id,
    leagueClubs: worldNext.leagueClubs,
    worldStandings: qualificationOrders(worldNext),
  });
  const nextMarketNews = [
    ...(save.marketNews ?? []),
    ...aiWindow.news,
  ].slice(-30);
  const nextSuperCups = [
    ...(save.superCups ?? []),
    ...buildSuperCupsForNextSeason({
      season: nextSeason,
      careerSeed: save.careerSeed,
      leagueName: league.name,
      championClubId,
      cupWinners,
    }),
  ].slice(-24);
  const baseNextSave: LocalCareerSave = {
    ...save,
    season: nextSeason,
    matchday: 1,
    results: {},
    discipline,
    injuries: {},
    cups: nextCups,
    seasonStats: {},
    playerDevelopment: development,
    seasonHistory: nextHistory,
    objective: nextObjective,
    trainingFocus,
    youth: nextYouth,
    offers: [],
    lineup,
    playerClubs: nextPlayerClubs,
    contracts: aiWindow.contracts,
    loans: loansResolved.loans,
    freeAgentPool: nextFreeAgentPool,
    regenPool: nextRegenPool,
    retiredPlayers: [...(save.retiredPlayers ?? []), ...retireResult.retired],
    leagueClubs: worldNext.leagueClubs,
    worldLeagues: worldNext.worldLeagues,
    marketNews: nextMarketNews,
    superCups: nextSuperCups,
    abilityHistory,
    managerOffers,
    press: undefined,
    trainingReport: undefined,
    updatedAt: new Date().toISOString(),
  };

  const seasonResult = {
    champion: championClubId === save.clubId,
    cupsWon: cupWinners.filter((winner) => winner.clubId === save.clubId).length,
    objectiveReached: objectiveVerdict.reached,
  };
  let prepared = baseNextSave;
  if (outcome) {
    prepared = {
      ...baseNextSave,
      objective: nextObjective,
      cups: nextCups,
      managerOffers: [],
    };
  }
  let nextSave = applySeasonProgress(
    applyLifeSeason(
      ensureManagerLife(ensureMinimumUserSquad(ensureClubLife(prepared))),
      seasonResult,
    ),
    seasonResult,
  );
  nextSave = applySeasonFinances(nextSave);
  nextSave = advanceNationalForNextSeason(nextSave, season, nextSeason);

  const report: SeasonReport = {
    season,
    seasonLabel: formatSeasonLabel(season),
    nextSeasonLabel: formatSeasonLabel(nextSeason),
    championClubId,
    userPosition,
    userPoints: historyEntry.userPoints,
    topScorerName,
    topScorerPlayerId: topScorer?.playerId ?? null,
    topScorerGoals: historyEntry.topScorerGoals,
    expiredCount,
    squadChanges,
    objectiveVerdict,
    nextObjective,
    trainingFocus,
    youthCount: nextSave.youth?.length ?? nextYouth.length,
    managerOffers: outcome ? [] : managerOffers,
    retiredPlayers: retireResult.retired.filter(
      (entry) => entry.clubId === save.clubId,
    ),
    leagueRetirements: retireResult.retired.length,
    newRegens: regenResult.regens.length,
    awards,
    marketMoves: aiWindow.news.length,
    ...(outcome ? { outcome, movedToClubId: nextClubId } : {}),
  };

  return { save: nextSave, report };
}

function isHistoryEntry(value: unknown): value is SeasonHistoryEntry {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Partial<SeasonHistoryEntry>;
  return (
    typeof entry.season === "number" &&
    typeof entry.label === "string" &&
    typeof entry.championClubId === "string" &&
    typeof entry.userPosition === "number" &&
    typeof entry.userPoints === "number"
  );
}

/** Fill the multi-season fields for older saves and sanitize their values. */
export function ensureCareerProgress(save: LocalCareerSave): LocalCareerSave {
  const raw = save as Partial<LocalCareerSave>;
  const season = normalizeSeason(raw.season);

  const seasonStats: SeasonStatsState = {};
  if (raw.seasonStats && typeof raw.seasonStats === "object") {
    for (const [playerId, entry] of Object.entries(raw.seasonStats)) {
      if (!entry || typeof entry !== "object") continue;
      const apps = Math.max(0, Math.floor(Number(entry.apps) || 0));
      const minutes = Math.max(0, Math.floor(Number(entry.minutes) || 0));
      const ratingSum = Math.max(0, Number(entry.ratingSum) || 0);
      const goals = Math.max(0, Math.floor(Number(entry.goals) || 0));
      const assists = Math.max(0, Math.floor(Number(entry.assists) || 0));
      if (apps > 0 || minutes > 0) {
        seasonStats[playerId] = { apps, minutes, ratingSum, goals, assists };
      }
    }
  }

  const playerDevelopment: PlayerDevelopment = {};
  if (raw.playerDevelopment && typeof raw.playerDevelopment === "object") {
    for (const [playerId, value] of Object.entries(raw.playerDevelopment)) {
      const ability = Number(value);
      if (Number.isFinite(ability) && ability >= 1 && ability <= 20) {
        playerDevelopment[playerId] = roundAbility(ability);
      }
    }
  }

  const seasonHistory = Array.isArray(raw.seasonHistory)
    ? raw.seasonHistory.filter(isHistoryEntry).map((entry) => ({
        season: normalizeSeason(entry.season),
        label:
          typeof entry.label === "string"
            ? entry.label
            : formatSeasonLabel(entry.season),
        ...(typeof entry.userClubId === "string"
          ? { userClubId: entry.userClubId }
          : {}),
        championClubId: entry.championClubId,
        userPosition: Math.max(1, Math.floor(Number(entry.userPosition) || 1)),
        userPoints: Math.max(0, Math.floor(Number(entry.userPoints) || 0)),
        userGoalsFor: Math.max(0, Math.floor(Number(entry.userGoalsFor) || 0)),
        userGoalsAgainst: Math.max(
          0,
          Math.floor(Number(entry.userGoalsAgainst) || 0),
        ),
        topScorerPlayerId:
          typeof entry.topScorerPlayerId === "string"
            ? entry.topScorerPlayerId
            : null,
        topScorerName:
          typeof entry.topScorerName === "string" ? entry.topScorerName : null,
        topScorerGoals: Math.max(
          0,
          Math.floor(Number(entry.topScorerGoals) || 0),
        ),
        userTopScorerPlayerId:
          typeof entry.userTopScorerPlayerId === "string"
            ? entry.userTopScorerPlayerId
            : null,
        userTopScorerName:
          typeof entry.userTopScorerName === "string"
            ? entry.userTopScorerName
            : null,
        userTopScorerGoals: Math.max(
          0,
          Math.floor(Number(entry.userTopScorerGoals) || 0),
        ),
        ...(Array.isArray(entry.finalStandings)
          ? {
              finalStandings: entry.finalStandings.filter(
                (clubId): clubId is string => typeof clubId === "string",
              ),
            }
          : {}),
        ...(Array.isArray(entry.cupWinners)
          ? {
              cupWinners: entry.cupWinners.filter(
                (winner): winner is { competition: CupCompetition; clubId: string } =>
                  typeof winner === "object" &&
                  winner !== null &&
                  typeof (winner as { competition?: unknown }).competition === "string" &&
                  typeof (winner as { clubId?: unknown }).clubId === "string",
              ),
            }
          : {}),
        ...(entry.objective && typeof entry.objective === "object"
          ? {
              objective: {
                label: String(entry.objective.label ?? ""),
                targetPosition: Math.max(
                  1,
                  Math.floor(Number(entry.objective.targetPosition) || 1),
                ),
                position: Math.max(
                  1,
                  Math.floor(Number(entry.objective.position) || 1),
                ),
                reached: Boolean(entry.objective.reached),
              },
            }
          : {}),
        ...(typeof entry.trainingFocus === "string"
          ? { trainingFocus: normalizeTrainingFocus(entry.trainingFocus) }
          : {}),
        ...(entry.awards && typeof entry.awards === "object"
          ? { awards: entry.awards }
          : {}),
      }))
    : [];

  return {
    ...save,
    season,
    seasonStats,
    playerDevelopment,
    seasonHistory,
  };
}

