import { MARKET_CLUBS, MARKET_PLAYERS } from "../data/market-2026-27/marketData";
import { serieA202627Dataset } from "../data/serie-a-2026-27";
import type { ClubRecord, PlayerRecord } from "../data/schema";
import { calculateAge, toSimTeam } from "../data/simAdapter";
import {
  autoPickLineup,
  createTactics,
  FORMATION_NAMES,
  simulateMatch,
  startMatch,
  validateLineup,
  type FormationName,
  type MatchResult,
  type MatchSession,
  type SimTeamInput,
  type Tactics,
} from "../engine";
import { ATTRIBUTE_KEYS, type AttributeKey } from "../engine/types";
import type { DisciplineState } from "./discipline";
import type { InjuryState } from "./injuries";
import { seasonReferenceDate } from "./fixtures";
import { applyWeatherToTeamInput, type WeatherKind } from "./weather";
import type {
  LocalFixture,
  LocalScorer,
  StoredMatchResult,
  StoredPlayerRating,
} from "./fixtures";

/** Date used to compute player ages from the dataset snapshot. */
export const SNAPSHOT_DATE = serieA202627Dataset.manifest.snapshotDate;
export const DATASET_MANIFEST = serieA202627Dataset.manifest;

/**
 * Club overrides for players who moved during a career.
 * A missing key means the player stays at the club from the dataset.
 * A null value means the player is a free agent.
 */
export type PlayerClubOverrides = Record<string, string | null>;

const clubsById = new Map<string, ClubRecord>(
  serieA202627Dataset.clubs.map((club) => [club.id, club]),
);
const playersById = new Map<string, PlayerRecord>(
  serieA202627Dataset.players.map((player) => [player.id, player]),
);
const playerNamesById = new Map<string, string>(
  serieA202627Dataset.players.map((player) => [player.id, player.documented.name]),
);
const playersByClub = new Map<string, PlayerRecord[]>();
for (const player of serieA202627Dataset.players) {
  const squad = playersByClub.get(player.clubId);
  if (squad) {
    squad.push(player);
  } else {
    playersByClub.set(player.clubId, [player]);
  }
}

// Merge the extended market pool (Serie B, Serie C and foreign leagues) into
// the global lookup indexes. Serie A menus and fixtures keep using the main
// dataset only.
for (const club of MARKET_CLUBS) {
  if (!clubsById.has(club.id)) clubsById.set(club.id, club);
}
const allPlayers: PlayerRecord[] = [...serieA202627Dataset.players];
for (const player of MARKET_PLAYERS) {
  if (playersById.has(player.id)) continue;
  playersById.set(player.id, player);
  playerNamesById.set(player.id, player.documented.name);
  allPlayers.push(player);
  const squad = playersByClub.get(player.clubId);
  if (squad) {
    squad.push(player);
  } else {
    playersByClub.set(player.clubId, [player]);
  }
}
const allClubs: readonly ClubRecord[] = [
  ...serieA202627Dataset.clubs,
  ...MARKET_CLUBS.filter(
    (club) => !serieA202627Dataset.clubs.some((item) => item.id === club.id),
  ),
];

/** Clubs sorted by display name for menus, squad pickers and tables. */
export const SERIE_A_CLUBS: readonly ClubRecord[] = [...serieA202627Dataset.clubs].sort(
  (a, b) => a.documented.name.localeCompare(b.documented.name, "it"),
);

/** Stable club order used to build the round-robin schedule. */
export const SERIE_A_CLUB_IDS: readonly string[] = SERIE_A_CLUBS.map((club) => club.id);

export function getClub(clubId: string): ClubRecord | undefined {
  return clubsById.get(clubId);
}

export function getAllPlayers(): readonly PlayerRecord[] {
  return allPlayers;
}

/** Every club available in the market, including Serie B, Serie C and abroad. */
export function getAllClubs(): readonly ClubRecord[] {
  return allClubs;
}

export function getPlayer(playerId: string): PlayerRecord | undefined {
  return playersById.get(playerId);
}

/**
 * Register extra player records (for example generated youth prospects) in the
 * global lookups. They are not added to the base squads of the dataset.
 */
export function registerExtraPlayers(players: readonly PlayerRecord[]): void {
  for (const player of players) {
    if (playersById.has(player.id)) continue;
    playersById.set(player.id, player);
    playerNamesById.set(player.id, player.documented.name);
  }
}

/** Base squad from the dataset, without career overrides. */
export function getSquad(clubId: string): readonly PlayerRecord[] {
  return playersByClub.get(clubId) ?? [];
}

export function getPlayerName(playerId: string | undefined): string | undefined {
  return playerId ? playerNamesById.get(playerId) : undefined;
}

/** Current ability overrides developed during a career (playerId -> current ability). */
export type PlayerDevelopment = Record<string, number>;

/** Current ability of a player taking career development into account. */
export function effectivePlayerAbility(
  player: PlayerRecord,
  development?: PlayerDevelopment,
): number {
  const value = development?.[player.id];
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : player.estimated.currentAbility;
}

/**
 * Apply career development to a dataset player record. The attributes follow
 * the new current ability proportionally, so the player keeps his profile.
 */
export function applyPlayerDevelopment(
  player: PlayerRecord,
  development?: PlayerDevelopment,
): PlayerRecord {
  if (!development) return player;
  const rawAbility = development[player.id];
  if (typeof rawAbility !== "number" || !Number.isFinite(rawAbility)) return player;
  const ability = Math.round(Math.min(20, Math.max(1, rawAbility)) * 10) / 10;
  const baseAbility = player.estimated.currentAbility;
  if (Math.abs(ability - baseAbility) < 0.05) return player;
  const ratio = ability / Math.max(1, baseAbility);
  const attributes = { ...player.estimated.attributes };
  for (const key of ATTRIBUTE_KEYS as readonly AttributeKey[]) {
    const base = player.estimated.attributes[key];
    attributes[key] = Math.min(20, Math.max(1, Math.round(base * ratio)));
  }
  return {
    ...player,
    estimated: { ...player.estimated, currentAbility: ability, attributes },
  };
}

export function getPlayerAge(
  player: PlayerRecord,
  season = 1,
): number | undefined {
  return calculateAge(player.documented.birthDate, seasonReferenceDate(season));
}

/** Club of a player taking career transfer overrides into account. */
export function getPlayerClubId(
  player: PlayerRecord,
  playerClubs?: PlayerClubOverrides,
): string | null {
  if (
    playerClubs &&
    Object.prototype.hasOwnProperty.call(playerClubs, player.id)
  ) {
    return playerClubs[player.id];
  }
  return player.clubId;
}

/** Squad of a club taking career transfer overrides into account. */
export function getSquadForClub(
  clubId: string,
  playerClubs?: PlayerClubOverrides,
  development?: PlayerDevelopment,
): PlayerRecord[] {
  const base = playersByClub.get(clubId) ?? [];
  let result: PlayerRecord[];
  if (!playerClubs || Object.keys(playerClubs).length === 0) {
    result = [...base];
  } else {
    result = [];
    for (const player of base) {
      if (Object.prototype.hasOwnProperty.call(playerClubs, player.id)) {
        if (playerClubs[player.id] === clubId) result.push(player);
      } else {
        result.push(player);
      }
    }
    for (const [playerId, targetClubId] of Object.entries(playerClubs)) {
      if (targetClubId !== clubId) continue;
      const player = playersById.get(playerId);
      if (player && player.clubId !== clubId) result.push(player);
    }
  }
  return development
    ? result.map((player) => applyPlayerDevelopment(player, development))
    : result;
}

const POSITION_GROUP_ORDER: Record<PlayerRecord["documented"]["positionGroup"], number> = {
  GK: 0,
  DEF: 1,
  MID: 2,
  FWD: 3,
};

/** Sort a player list by line, then shirt number, then name. */
export function sortSquadPlayers(players: readonly PlayerRecord[]): PlayerRecord[] {
  return [...players].sort((a, b) => {
    const byGroup =
      POSITION_GROUP_ORDER[a.documented.positionGroup] -
      POSITION_GROUP_ORDER[b.documented.positionGroup];
    if (byGroup !== 0) return byGroup;
    const numberA = a.documented.shirtNumber ?? Number.MAX_SAFE_INTEGER;
    const numberB = b.documented.shirtNumber ?? Number.MAX_SAFE_INTEGER;
    if (numberA !== numberB) return numberA - numberB;
    return a.documented.name.localeCompare(b.documented.name, "it");
  });
}

/** Squad sorted by line, then shirt number, then name. */
export function getSortedSquad(
  clubId: string,
  playerClubs?: PlayerClubOverrides,
  development?: PlayerDevelopment,
): PlayerRecord[] {
  return sortSquadPlayers(getSquadForClub(clubId, playerClubs, development));
}

/** Formation chosen by the assistant for an AI-controlled club. */
export function getAiFormation(clubId: string): FormationName {
  let hash = 0;
  for (let index = 0; index < clubId.length; index += 1) {
    hash = (hash * 31 + clubId.charCodeAt(index)) >>> 0;
  }
  return FORMATION_NAMES[hash % FORMATION_NAMES.length];
}

/**
 * Automatic XI for a club in a given formation, as a slotId -> playerId map.
 */
export function buildAutoLineup(
  clubId: string,
  formation: FormationName,
  playerClubs?: PlayerClubOverrides,
  discipline?: DisciplineState,
  development?: PlayerDevelopment,
  injuries?: InjuryState,
): Record<string, string> {
  const input = buildTeamForMatch({
    clubId,
    tactics: createTactics(formation),
    playerClubs,
    discipline,
    playerDevelopment: development,
    injuries,
  });
  return Object.fromEntries(
    autoPickLineup(input.players, formation).map((slot) => [slot.slot.id, slot.playerId]),
  );
}

/**
 * Put a player into a lineup slot. If the player is already in the lineup,
 * the two players swap places so the XI stays valid.
 */
export function assignLineupPlayer(
  lineup: Readonly<Record<string, string>>,
  slotId: string,
  playerId: string,
): Record<string, string> {
  const next: Record<string, string> = { ...lineup };
  const previousPlayerId = next[slotId];
  const existingSlotId = Object.keys(next).find(
    (candidateSlotId) =>
      candidateSlotId !== slotId && next[candidateSlotId] === playerId,
  );
  if (existingSlotId && previousPlayerId) {
    next[existingSlotId] = previousPlayerId;
  }
  next[slotId] = playerId;
  return next;
}

/**
 * Turn a requested XI into a valid one using only available players:
 * keep every wanted player who is still available, then fill the missing
 * slots with the best automatic picks.
 */
export function buildUsableLineup(
  formation: FormationName,
  requested: Readonly<Record<string, string>>,
  players: readonly SimTeamInput["players"][number][],
): Record<string, string> {
  const auto = autoPickLineup(players, formation);
  const availableIds = new Set(players.map((player) => player.id));
  const used = new Set<string>();
  const next: Record<string, string> = {};

  for (const entry of auto) {
    const wanted = requested[entry.slot.id];
    if (wanted && availableIds.has(wanted) && !used.has(wanted)) {
      next[entry.slot.id] = wanted;
      used.add(wanted);
    }
  }

  const autoPool = auto.map((entry) => entry.playerId);
  for (const entry of auto) {
    if (next[entry.slot.id]) continue;
    const pick =
      (autoPool.includes(entry.playerId) && !used.has(entry.playerId)
        ? entry.playerId
        : undefined) ?? autoPool.find((playerId) => !used.has(playerId));
    if (!pick) break;
    next[entry.slot.id] = pick;
    used.add(pick);
  }
  return next;
}

/** XI for a club, replacing unavailable (suspended, injured, sold) players. */
export function sanitizeLineupForClub(params: {
  clubId: string;
  formation: FormationName;
  lineup: Readonly<Record<string, string>>;
  playerClubs?: PlayerClubOverrides;
  discipline?: DisciplineState;
  playerDevelopment?: PlayerDevelopment;
  injuries?: InjuryState;
}): Record<string, string> {
  const input = buildTeamForMatch({
    clubId: params.clubId,
    tactics: createTactics(params.formation),
    playerClubs: params.playerClubs,
    discipline: params.discipline,
    playerDevelopment: params.playerDevelopment,
    injuries: params.injuries,
  });
  return buildUsableLineup(params.formation, params.lineup, input.players);
}

export interface BuildTeamParams {
  clubId: string;
  /** Full user tactics. When omitted the assistant picks an AI formation. */
  tactics?: Tactics;
  /** User lineup (slotId -> playerId). Ignored when it is not valid. */
  lineup?: Readonly<Record<string, string>>;
  /** Career transfer overrides for the squad. */
  playerClubs?: PlayerClubOverrides;
  /** Suspended players are left out of the squad for this match. */
  discipline?: DisciplineState;
  /** Injured players are left out of the squad for this match. */
  injuries?: InjuryState;
  /** Career development overrides (playerId -> current ability). */
  playerDevelopment?: PlayerDevelopment;
  /** Squad morale (0-100) applied to every player for the match. */
  morale?: number;
  /** Individual player morale (playerId -> 0-100). Overrides the squad morale. */
  playerMorale?: Record<string, number>;
}

/** Build an engine team input for a club from the real dataset. */
export function buildTeamForMatch(params: BuildTeamParams): SimTeamInput {
  const club = getClub(params.clubId);
  if (!club) {
    throw new Error(`Club not found in dataset: ${params.clubId}`);
  }
  const tactics = params.tactics ?? createTactics(getAiFormation(club.id));
  const allSquad = getSquadForClub(
    club.id,
    params.playerClubs,
    params.playerDevelopment,
  ).map((player) =>
    player.clubId === club.id ? player : { ...player, clubId: club.id },
  );
  const discipline = params.discipline;
  const injuries = params.injuries;
  let squad = allSquad.filter(
    (player) =>
      (discipline?.[player.id]?.suspendedMatches ?? 0) <= 0 &&
      (injuries?.[player.id]?.matchesOut ?? 0) <= 0,
  );
  if (squad.length < 11) squad = allSquad;
  const input = toSimTeam(club, squad, {
    snapshotDate: SNAPSHOT_DATE,
    formation: tactics.formation,
    tactics,
  });
  if (params.lineup) {
    const usable = buildUsableLineup(tactics.formation, params.lineup, input.players);
    const validation = validateLineup(tactics.formation, { ...usable }, input.players);
    if (validation.valid) {
      input.lineup = usable;
    }
  }
  if (typeof params.morale === "number" && Number.isFinite(params.morale)) {
    const morale = Math.max(0, Math.min(100, params.morale));
    input.players = input.players.map((player) => ({ ...player, morale }));
  }
  if (params.playerMorale) {
    const individual = params.playerMorale;
    input.players = input.players.map((player) => {
      const value = individual[player.id];
      return typeof value === "number" && Number.isFinite(value)
        ? { ...player, morale: Math.max(0, Math.min(100, value)) }
        : player;
    });
  }
  return input;
}

export interface FixtureSimulation {
  fixture: LocalFixture;
  result: StoredMatchResult;
  /** Full engine result, only when the user's club plays this fixture. */
  detail: MatchResult | null;
}

export interface SimulateFixtureParams {
  fixture: LocalFixture;
  userClubId: string;
  userTactics: Tactics;
  userLineup: Readonly<Record<string, string>>;
  /** Career seed; combined with the fixture id so results are reproducible. */
  seed: string;
  playerClubs?: PlayerClubOverrides;
  discipline?: DisciplineState;
  injuries?: InjuryState;
  playerDevelopment?: PlayerDevelopment;
  /** Morale (0-100) applied to the user's team in this match. */
  userMorale?: number;
  /** Individual player morale of the user's squad (playerId -> 0-100). */
  playerMorale?: Record<string, number>;
  /** Weather effects applied to both teams. */
  weather?: WeatherKind;
  /** Called with the full engine result of every simulated match. */
  onMatchDetail?: (match: MatchResult) => void;
}

function buildFixtureTeamInputs(params: SimulateFixtureParams): {
  home: SimTeamInput;
  away: SimTeamInput;
} {
  const { fixture } = params;
  const homeIsUser = fixture.homeId === params.userClubId;
  const awayIsUser = fixture.awayId === params.userClubId;

  const home = homeIsUser
    ? buildTeamForMatch({
        clubId: fixture.homeId,
        tactics: params.userTactics,
        lineup: params.userLineup,
        playerClubs: params.playerClubs,
        discipline: params.discipline,
        injuries: params.injuries,
        playerDevelopment: params.playerDevelopment,
        ...(params.userMorale !== undefined ? { morale: params.userMorale } : {}),
        ...(params.playerMorale ? { playerMorale: params.playerMorale } : {}),
      })
    : buildTeamForMatch({
        clubId: fixture.homeId,
        playerClubs: params.playerClubs,
        discipline: params.discipline,
        injuries: params.injuries,
        playerDevelopment: params.playerDevelopment,
      });
  const away = awayIsUser
    ? buildTeamForMatch({
        clubId: fixture.awayId,
        tactics: params.userTactics,
        lineup: params.userLineup,
        playerClubs: params.playerClubs,
        discipline: params.discipline,
        injuries: params.injuries,
        playerDevelopment: params.playerDevelopment,
        ...(params.userMorale !== undefined ? { morale: params.userMorale } : {}),
        ...(params.playerMorale ? { playerMorale: params.playerMorale } : {}),
      })
    : buildTeamForMatch({
        clubId: fixture.awayId,
        playerClubs: params.playerClubs,
        discipline: params.discipline,
        injuries: params.injuries,
        playerDevelopment: params.playerDevelopment,
      });
  return { home, away };
}

/** Convert a full engine result into the compact result stored in the save. */
export function storedResultFromMatch(
  match: MatchResult,
  home: SimTeamInput,
  away: SimTeamInput,
  includePlayerRatings = false,
): StoredMatchResult {
  const playerNames = new Map<string, string>();
  for (const player of [...home.players, ...away.players]) {
    playerNames.set(player.id, player.name);
  }
  const scorers: LocalScorer[] = match.events
    .filter((event) => event.type === "goal")
    .map((event) => ({
      teamId: event.teamId,
      ...(event.playerId ? { playerId: event.playerId } : {}),
      playerName: playerNames.get(event.playerId ?? "") ?? "Sconosciuto",
      minute: event.minute,
      extraMinute: event.extraMinute,
    }));
  const players: StoredPlayerRating[] | undefined = includePlayerRatings
    ? Object.values(match.players)
        .filter((entry) => entry.minutes > 0)
        .map((entry) => ({
          playerId: entry.playerId,
          teamId: entry.teamId,
          started: entry.started,
          minutes: entry.minutes,
          rating: entry.rating,
          goals: entry.goals,
          assists: entry.assists,
          yellowCards: entry.yellowCards,
          redCards: entry.redCards,
        }))
    : undefined;
  return {
    homeGoals: match.homeGoals,
    awayGoals: match.awayGoals,
    scorers,
    ...(players ? { players } : {}),
  };
}

/** Simulate one fixture with the local engine. */
export function simulateLocalFixture(params: SimulateFixtureParams): FixtureSimulation {
  const { fixture } = params;
  const homeIsUser = fixture.homeId === params.userClubId;
  const awayIsUser = fixture.awayId === params.userClubId;
  const { home: baseHome, away: baseAway } = buildFixtureTeamInputs(params);
  const home = applyWeatherToTeamInput(baseHome, params.weather);
  const away = applyWeatherToTeamInput(baseAway, params.weather);
  const match = simulateMatch(home, away, {
    seed: `${params.seed}:${fixture.id}`,
  });
  params.onMatchDetail?.(match);
  return {
    fixture,
    result: storedResultFromMatch(
      match,
      home,
      away,
      homeIsUser || awayIsUser,
    ),
    detail: homeIsUser || awayIsUser ? match : null,
  };
}

export interface UserMatchSession {
  session: MatchSession;
  fixture: LocalFixture;
  homeInput: SimTeamInput;
  awayInput: SimTeamInput;
}

/** Start the user's match as a resumable session (first half, half-time, second half). */
export function createUserMatchSession(
  params: SimulateFixtureParams,
): UserMatchSession {
  const { home, away } = buildFixtureTeamInputs(params);
  const homeInput = applyWeatherToTeamInput(home, params.weather);
  const awayInput = applyWeatherToTeamInput(away, params.weather);
  const session = startMatch(homeInput, awayInput, {
    seed: `${params.seed}:${params.fixture.id}`,
  });
  return { session, fixture: params.fixture, homeInput, awayInput };
}

/** Simulate all fixtures of a matchday except the user's own match. */
export function simulateOtherMatchdayFixtures(
  params: SimulateMatchdayParams & { excludeFixtureId?: string },
): Record<string, StoredMatchResult> {
  const results: Record<string, StoredMatchResult> = {};
  for (const fixture of params.fixtures) {
    if (fixture.matchday !== params.matchday) continue;
    if (fixture.id === params.excludeFixtureId) continue;
    const simulation = simulateLocalFixture({
      fixture,
      userClubId: params.userClubId,
      userTactics: params.userTactics,
      userLineup: params.userLineup,
      seed: params.seed,
      playerClubs: params.playerClubs,
      discipline: params.discipline,
      injuries: params.injuries,
      playerDevelopment: params.playerDevelopment,
      ...(params.userMorale !== undefined ? { userMorale: params.userMorale } : {}),
      ...(params.playerMorale ? { playerMorale: params.playerMorale } : {}),
      ...(params.weather ? { weather: params.weather } : {}),
      onMatchDetail: params.onMatchDetail,
    });
    results[fixture.id] = simulation.result;
  }
  return results;
}

export interface SimulateMatchdayParams {
  fixtures: readonly LocalFixture[];
  matchday: number;
  userClubId: string;
  userTactics: Tactics;
  userLineup: Readonly<Record<string, string>>;
  seed: string;
  playerClubs?: PlayerClubOverrides;
  discipline?: DisciplineState;
  injuries?: InjuryState;
  playerDevelopment?: PlayerDevelopment;
  userMorale?: number;
  playerMorale?: Record<string, number>;
  weather?: WeatherKind;
  onMatchDetail?: (match: MatchResult) => void;
}

export interface MatchdaySimulation {
  results: Record<string, StoredMatchResult>;
  userDetail: MatchResult | null;
}

/** Simulate every fixture of one matchday. Other clubs are AI-controlled. */
export function simulateLocalMatchday(params: SimulateMatchdayParams): MatchdaySimulation {
  const results: Record<string, StoredMatchResult> = {};
  let userDetail: MatchResult | null = null;

  for (const fixture of params.fixtures) {
    if (fixture.matchday !== params.matchday) continue;
    const simulation = simulateLocalFixture({
      fixture,
      userClubId: params.userClubId,
      userTactics: params.userTactics,
      userLineup: params.userLineup,
      seed: params.seed,
      playerClubs: params.playerClubs,
      discipline: params.discipline,
      injuries: params.injuries,
      playerDevelopment: params.playerDevelopment,
      ...(params.userMorale !== undefined ? { userMorale: params.userMorale } : {}),
      ...(params.playerMorale ? { playerMorale: params.playerMorale } : {}),
      ...(params.weather ? { weather: params.weather } : {}),
      onMatchDetail: params.onMatchDetail,
    });
    results[fixture.id] = simulation.result;
    if (simulation.detail) {
      userDetail = simulation.detail;
    }
  }

  return { results, userDetail };
}
