import { createTactics } from "../engine/tactics";
import type { FormationName, SimPlayer, SimTeamInput, Tactics } from "../engine/types";
import type { ClubRecord, PlayerRecord } from "./schema";

/** Age in full years on the dataset snapshot date. Returns undefined when birthDate is unknown. */
export function calculateAge(birthDate: string | null, snapshotDate: string): number | undefined {
  if (birthDate === null) return undefined;
  const [birthYear, birthMonth, birthDay] = birthDate.split("-").map(Number);
  const [snapYear, snapMonth, snapDay] = snapshotDate.split("-").map(Number);
  let age = snapYear - birthYear;
  if (snapMonth < birthMonth || (snapMonth === birthMonth && snapDay < birthDay)) {
    age -= 1;
  }
  return age;
}

/** Convert a dataset player record into the plain input expected by the simulation engine. */
export function toSimPlayer(player: PlayerRecord, snapshotDate: string): SimPlayer {
  return {
    id: player.id,
    name: player.documented.name,
    role: player.estimated.role,
    alternateRoles: [...player.estimated.alternateRoles],
    attributes: { ...player.estimated.attributes },
    hidden: { ...player.estimated.hidden },
    age: calculateAge(player.documented.birthDate, snapshotDate),
  };
}

export interface SimTeamOptions {
  snapshotDate: string;
  formation?: FormationName;
  tactics?: Partial<Tactics>;
}

/** Build the simulation engine input for a club using its players from the dataset. */
export function toSimTeam(
  club: ClubRecord,
  allPlayers: readonly PlayerRecord[],
  options: SimTeamOptions,
): SimTeamInput {
  const squad = allPlayers
    .filter((player) => player.clubId === club.id)
    .map((player) => toSimPlayer(player, options.snapshotDate));
  return {
    id: club.id,
    name: club.documented.name,
    players: squad,
    tactics: createTactics(options.formation ?? "4-4-2", options.tactics ?? {}),
  };
}
