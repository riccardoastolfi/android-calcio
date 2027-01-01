/**
 * Build the arcade match setup from the career data: real squads, formations,
 * attributes and club colours.
 */
import type { ClubRecord } from "../data/schema";
import {
  autoPickLineup,
  getFormationSlots,
  overallForPlayer,
  validateLineup,
  type SimPlayer,
  type SimTeamInput,
} from "../engine";
import type {
  ArcadeMatchSetup,
  ArcadePlayerSetup,
  ArcadeTeamIndex,
  ArcadeTeamSetup,
} from "./arcadeEngine";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function toArcadePlayer(
  player: SimPlayer,
  slot: { role: ArcadePlayerSetup["role"]; x: number; y: number },
): ArcadePlayerSetup {
  const attributes = player.attributes;
  const pace = (attributes.pace + attributes.acceleration) / 2 / 20;
  const baseSpeed = 8.0 + pace * 4.0 + (attributes.stamina - 10) * 0.03;
  const isGK = slot.role === "GK" || player.role === "GK";
  return {
    id: player.id,
    name: player.name,
    role: slot.role,
    isGK,
    slotX: slot.x,
    slotY: slot.y,
    speed: clamp(baseSpeed, 7.6, 13.0),
    shot: attributes.finishing,
    pass: attributes.passing,
    tackle: attributes.tackling,
    dribbling: (attributes.dribbling + attributes.technique) / 2,
    reflexes: (attributes.reflexes + attributes.handling) / 2,
    ability: overallForPlayer(player),
  };
}

function toArcadeTeam(input: SimTeamInput, club: ClubRecord): ArcadeTeamSetup {
  const slots = getFormationSlots(input.tactics.formation);
  const playersById = new Map(input.players.map((player) => [player.id, player]));

  let lineup: Record<string, string> | null = input.lineup ?? null;
  if (lineup) {
    const validation = validateLineup(input.tactics.formation, { ...lineup }, input.players);
    if (!validation.valid) lineup = null;
  }
  if (!lineup) {
    lineup = Object.fromEntries(
      autoPickLineup(input.players, input.tactics.formation).map((entry) => [
        entry.slot.id,
        entry.playerId,
      ]),
    );
  }

  const players: ArcadePlayerSetup[] = [];
  for (const slot of slots) {
    const playerId = lineup[slot.id];
    const player = playerId ? playersById.get(playerId) : undefined;
    if (!player) continue;
    players.push(toArcadePlayer(player, slot));
  }

  const starterIds = new Set(players.map((player) => player.id));
  const bench = input.players
    .filter((player) => !starterIds.has(player.id))
    .sort(
      (a, b) =>
        overallForPlayer(b) - overallForPlayer(a) ||
        a.name.localeCompare(b.name, "it"),
    )
    .slice(0, 12)
    .map((player) =>
      toArcadePlayer(player, { role: player.role, x: 0.5, y: 0.5 }),
    );

  return {
    clubId: input.id,
    name: input.name,
    abbreviation: club.documented.abbreviation,
    primaryColor: club.documented.primaryColor,
    secondaryColor: club.documented.secondaryColor,
    formation: input.tactics.formation,
    mentality: input.tactics.mentality,
    players,
    bench,
  };
}

export interface CreateArcadeSetupParams {
  fixtureId: string;
  homeInput: SimTeamInput;
  awayInput: SimTeamInput;
  homeClub: ClubRecord;
  awayClub: ClubRecord;
  userTeamId: string;
  seed: string;
  seasonLabel: string;
  stageLabel?: string;
  matchday: number;
  totalMatchdays: number;
  halfRealSeconds?: number;
}

/** Build the setup for a playable arcade match. */
export function createArcadeSetup(params: CreateArcadeSetupParams): ArcadeMatchSetup {
  const userTeamIndex: ArcadeTeamIndex =
    params.homeInput.id === params.userTeamId ? 0 : 1;
  return {
    fixtureId: params.fixtureId,
    home: toArcadeTeam(params.homeInput, params.homeClub),
    away: toArcadeTeam(params.awayInput, params.awayClub),
    userTeamId: params.userTeamId,
    userTeamIndex,
    seed: params.seed,
    ...(params.halfRealSeconds !== undefined
      ? { halfRealSeconds: params.halfRealSeconds }
      : {}),
    seasonLabel: params.seasonLabel,
    ...(params.stageLabel ? { stageLabel: params.stageLabel } : {}),
    matchday: params.matchday,
    totalMatchdays: params.totalMatchdays,
  };
}
