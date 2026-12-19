import { serieA202627Dataset } from "../data/serie-a-2026-27";
import type { ClubRecord, PlayerRecord } from "../data/schema";
import { calculateAge, toSimTeam } from "../data/simAdapter";
import {
  autoPickLineup,
  createTactics,
  FORMATION_NAMES,
  simulateMatch,
  validateLineup,
  type FormationName,
  type MatchResult,
  type SimTeamInput,
  type Tactics,
} from "../engine";
import type {
  LocalFixture,
  LocalScorer,
  StoredMatchResult,
} from "./fixtures";

/** Date used to compute player ages from the dataset snapshot. */
export const SNAPSHOT_DATE = serieA202627Dataset.manifest.snapshotDate;
export const DATASET_MANIFEST = serieA202627Dataset.manifest;

const clubsById = new Map<string, ClubRecord>(
  serieA202627Dataset.clubs.map((club) => [club.id, club]),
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

/** Clubs sorted by display name for menus, squad pickers and tables. */
export const SERIE_A_CLUBS: readonly ClubRecord[] = [...serieA202627Dataset.clubs].sort(
  (a, b) => a.documented.name.localeCompare(b.documented.name, "it"),
);

/** Stable club order used to build the round-robin schedule. */
export const SERIE_A_CLUB_IDS: readonly string[] = SERIE_A_CLUBS.map((club) => club.id);

export function getClub(clubId: string): ClubRecord | undefined {
  return clubsById.get(clubId);
}

export function getSquad(clubId: string): readonly PlayerRecord[] {
  return playersByClub.get(clubId) ?? [];
}

export function getPlayerName(playerId: string | undefined): string | undefined {
  return playerId ? playerNamesById.get(playerId) : undefined;
}

export function getPlayerAge(player: PlayerRecord): number | undefined {
  return calculateAge(player.documented.birthDate, SNAPSHOT_DATE);
}

const POSITION_GROUP_ORDER: Record<PlayerRecord["documented"]["positionGroup"], number> = {
  GK: 0,
  DEF: 1,
  MID: 2,
  FWD: 3,
};

/** Squad sorted by line, then shirt number, then name. */
export function getSortedSquad(clubId: string): PlayerRecord[] {
  return [...getSquad(clubId)].sort((a, b) => {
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

function aiFormationFor(clubId: string): FormationName {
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
): Record<string, string> {
  const input = buildTeamForMatch({ clubId, tactics: createTactics(formation) });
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

export interface BuildTeamParams {
  clubId: string;
  /** Full user tactics. When omitted the assistant picks an AI formation. */
  tactics?: Tactics;
  /** User lineup (slotId -> playerId). Ignored when it is not valid. */
  lineup?: Readonly<Record<string, string>>;
}

/** Build an engine team input for a club from the real dataset. */
export function buildTeamForMatch(params: BuildTeamParams): SimTeamInput {
  const club = getClub(params.clubId);
  if (!club) {
    throw new Error(`Club not found in dataset: ${params.clubId}`);
  }
  const tactics = params.tactics ?? createTactics(aiFormationFor(club.id));
  const input = toSimTeam(club, getSquad(club.id), {
    snapshotDate: SNAPSHOT_DATE,
    formation: tactics.formation,
    tactics,
  });
  if (params.lineup) {
    const validation = validateLineup(tactics.formation, { ...params.lineup }, input.players);
    if (validation.valid) {
      input.lineup = { ...params.lineup };
    }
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
}

/** Simulate one fixture with the local engine. */
export function simulateLocalFixture(params: SimulateFixtureParams): FixtureSimulation {
  const { fixture } = params;
  const homeIsUser = fixture.homeId === params.userClubId;
  const awayIsUser = fixture.awayId === params.userClubId;

  const home = homeIsUser
    ? buildTeamForMatch({
        clubId: fixture.homeId,
        tactics: params.userTactics,
        lineup: params.userLineup,
      })
    : buildTeamForMatch({ clubId: fixture.homeId });
  const away = awayIsUser
    ? buildTeamForMatch({
        clubId: fixture.awayId,
        tactics: params.userTactics,
        lineup: params.userLineup,
      })
    : buildTeamForMatch({ clubId: fixture.awayId });

  const match = simulateMatch(home, away, {
    seed: `${params.seed}:${fixture.id}`,
  });

  const playerNames = new Map<string, string>();
  for (const player of [...home.players, ...away.players]) {
    playerNames.set(player.id, player.name);
  }

  const scorers: LocalScorer[] = match.events
    .filter((event) => event.type === "goal")
    .map((event) => ({
      teamId: event.teamId,
      playerName: playerNames.get(event.playerId ?? "") ?? "Sconosciuto",
      minute: event.minute,
      extraMinute: event.extraMinute,
    }));

  return {
    fixture,
    result: {
      homeGoals: match.homeGoals,
      awayGoals: match.awayGoals,
      scorers,
    },
    detail: homeIsUser || awayIsUser ? match : null,
  };
}

export interface SimulateMatchdayParams {
  fixtures: readonly LocalFixture[];
  matchday: number;
  userClubId: string;
  userTactics: Tactics;
  userLineup: Readonly<Record<string, string>>;
  seed: string;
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
    });
    results[fixture.id] = simulation.result;
    if (simulation.detail) {
      userDetail = simulation.detail;
    }
  }

  return { results, userDetail };
}
