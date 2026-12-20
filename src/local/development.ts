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
  type CupCompetition,
} from "./cups";
import {
  buildAutoLineup,
  effectivePlayerAbility,
  getAllPlayers,
  getPlayer,
  getPlayerName,
  getSquadForClub,
  sanitizeLineupForClub,
  SERIE_A_CLUB_IDS,
  type PlayerDevelopment,
} from "./dataset";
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
import type { LocalCareerSave } from "./storage";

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
  championClubId: string;
  userPosition: number;
  userPoints: number;
  userGoalsFor: number;
  userGoalsAgainst: number;
  topScorerPlayerId: string | null;
  topScorerName: string | null;
  topScorerGoals: number;
  /** Final league standings of the season (club ids, winner first). */
  finalStandings?: string[];
  /** Cup winners of the season. */
  cupWinners?: { competition: CupCompetition; clubId: string }[];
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
  topScorerGoals: number;
  expiredCount: number;
  squadChanges: PlayerChangeSummary[];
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

  for (const player of getAllPlayers()) {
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
  const seasonStats = save.seasonStats ?? {};
  const developmentBefore = save.playerDevelopment ?? {};

  const standings = computeStandings(
    SERIE_A_CLUB_IDS,
    fixtures,
    save.results ?? {},
  );
  const userIndex = standings.findIndex((row) => row.clubId === save.clubId);
  const userRow = userIndex >= 0 ? standings[userIndex] : undefined;
  const championClubId = standings[0]?.clubId ?? save.clubId;

  const { development, changes } = developPlayers({
    season,
    careerSeed: save.careerSeed,
    seasonStats,
    playerDevelopment: developmentBefore,
  });
  const changeById = new Map(changes.map((change) => [change.playerId, change]));

  const expiredCount = (save.transferLog ?? []).filter(
    (entry) => entry.type === "expire" && entry.matchday > totalMatchdays,
  ).length;

  const topScorer = topScorerOf(seasonStats);
  const topScorerName = topScorer
    ? getPlayerName(topScorer.playerId) ?? null
    : null;

  const squad = getSquadForClub(
    save.clubId,
    save.playerClubs,
    developmentBefore,
  );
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

  const historyEntry: SeasonHistoryEntry = {
    season,
    label: formatSeasonLabel(season),
    championClubId,
    userPosition: userIndex >= 0 ? userIndex + 1 : standings.length,
    userPoints: userRow?.points ?? 0,
    userGoalsFor: userRow?.goalsFor ?? 0,
    userGoalsAgainst: userRow?.goalsAgainst ?? 0,
    topScorerPlayerId: topScorer?.playerId ?? null,
    topScorerName,
    topScorerGoals: topScorer?.goals ?? 0,
    finalStandings: standings.map((row) => row.clubId),
    cupWinners: cupWinnersOf(save.cups),
  };

  const discipline = resetDisciplineForNewSeason(save.discipline);
  const remainingSquad = getSquadForClub(
    save.clubId,
    save.playerClubs,
    development,
  );
  let lineup = save.lineup ?? {};
  if (remainingSquad.length >= 11) {
    try {
      lineup = sanitizeLineupForClub({
        clubId: save.clubId,
        formation: save.tactics.formation,
        lineup,
        playerClubs: save.playerClubs,
        discipline,
        playerDevelopment: development,
      });
    } catch {
      lineup = buildAutoLineup(
        save.clubId,
        save.tactics.formation,
        save.playerClubs,
        discipline,
        development,
      );
    }
  }

  const nextHistory = [...(save.seasonHistory ?? []), historyEntry];
  const nextSave: LocalCareerSave = {
    ...save,
    season: nextSeason,
    matchday: 1,
    results: {},
    discipline,
    injuries: {},
    cups: createCupsForSeason({
      season: nextSeason,
      careerSeed: save.careerSeed,
      history: nextHistory,
    }),
    seasonStats: {},
    playerDevelopment: development,
    seasonHistory: nextHistory,
    offers: [],
    lineup,
    updatedAt: new Date().toISOString(),
  };

  const report: SeasonReport = {
    season,
    seasonLabel: formatSeasonLabel(season),
    nextSeasonLabel: formatSeasonLabel(nextSeason),
    championClubId,
    userPosition: historyEntry.userPosition,
    userPoints: historyEntry.userPoints,
    topScorerName,
    topScorerGoals: historyEntry.topScorerGoals,
    expiredCount,
    squadChanges,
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

