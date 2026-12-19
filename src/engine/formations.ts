import { playerOverviewRating, roleFamiliarity, roleRating } from "./attributes";
import type {
  FormationName,
  FormationSlotSpec,
  LineupSlot,
  PlayerRole,
  SimPlayer,
} from "./types";

type SlotSeed = [id: string, label: string, role: PlayerRole, x: number, y: number];

const LINE_BY_ROLE: Record<PlayerRole, FormationSlotSpec["line"]> = {
  GK: "GK",
  RB: "DEF",
  LB: "DEF",
  CB: "DEF",
  RWB: "DEF",
  LWB: "DEF",
  DM: "MID",
  CM: "MID",
  AM: "MID",
  RM: "MID",
  LM: "MID",
  RW: "FWD",
  LW: "FWD",
  ST: "FWD",
};

function buildSlots(seeds: SlotSeed[]): FormationSlotSpec[] {
  return seeds.map(([id, label, role, x, y]) => ({
    id,
    label,
    role,
    line: LINE_BY_ROLE[role],
    x,
    y,
  }));
}

export const FORMATIONS: Record<FormationName, FormationSlotSpec[]> = {
  "4-4-2": buildSlots([
    ["gk", "POR", "GK", 0.5, 0.03],
    ["rb", "TD", "RB", 0.86, 0.22],
    ["cb1", "DC", "CB", 0.62, 0.16],
    ["cb2", "DC", "CB", 0.38, 0.16],
    ["lb", "TS", "LB", 0.14, 0.22],
    ["rm", "ED", "RM", 0.86, 0.5],
    ["cm1", "CC", "CM", 0.6, 0.44],
    ["cm2", "CC", "CM", 0.4, 0.44],
    ["lm", "ES", "LM", 0.14, 0.5],
    ["st1", "ATT", "ST", 0.58, 0.82],
    ["st2", "ATT", "ST", 0.42, 0.82],
  ]),
  "4-3-3": buildSlots([
    ["gk", "POR", "GK", 0.5, 0.03],
    ["rb", "TD", "RB", 0.86, 0.22],
    ["cb1", "DC", "CB", 0.62, 0.16],
    ["cb2", "DC", "CB", 0.38, 0.16],
    ["lb", "TS", "LB", 0.14, 0.22],
    ["dm", "MED", "DM", 0.5, 0.34],
    ["cm1", "CC", "CM", 0.68, 0.48],
    ["cm2", "CC", "CM", 0.32, 0.48],
    ["rw", "AD", "RW", 0.84, 0.78],
    ["st", "ATT", "ST", 0.5, 0.86],
    ["lw", "AS", "LW", 0.16, 0.78],
  ]),
  "4-2-3-1": buildSlots([
    ["gk", "POR", "GK", 0.5, 0.03],
    ["rb", "TD", "RB", 0.86, 0.22],
    ["cb1", "DC", "CB", 0.62, 0.16],
    ["cb2", "DC", "CB", 0.38, 0.16],
    ["lb", "TS", "LB", 0.14, 0.22],
    ["dm1", "MED", "DM", 0.62, 0.36],
    ["dm2", "MED", "DM", 0.38, 0.36],
    ["rm", "ED", "RM", 0.84, 0.62],
    ["am", "COC", "AM", 0.5, 0.62],
    ["lm", "ES", "LM", 0.16, 0.62],
    ["st", "ATT", "ST", 0.5, 0.86],
  ]),
  "3-5-2": buildSlots([
    ["gk", "POR", "GK", 0.5, 0.03],
    ["cb1", "DC", "CB", 0.7, 0.16],
    ["cb2", "DC", "CB", 0.5, 0.14],
    ["cb3", "DC", "CB", 0.3, 0.16],
    ["rwb", "ESD", "RWB", 0.88, 0.46],
    ["cm1", "CC", "CM", 0.66, 0.44],
    ["dm", "MED", "DM", 0.5, 0.36],
    ["cm2", "CC", "CM", 0.34, 0.44],
    ["lwb", "ESS", "LWB", 0.12, 0.46],
    ["st1", "ATT", "ST", 0.58, 0.83],
    ["st2", "ATT", "ST", 0.42, 0.83],
  ]),
  "3-4-3": buildSlots([
    ["gk", "POR", "GK", 0.5, 0.03],
    ["cb1", "DC", "CB", 0.7, 0.16],
    ["cb2", "DC", "CB", 0.5, 0.14],
    ["cb3", "DC", "CB", 0.3, 0.16],
    ["rwb", "ESD", "RWB", 0.88, 0.46],
    ["cm1", "CC", "CM", 0.62, 0.42],
    ["cm2", "CC", "CM", 0.38, 0.42],
    ["lwb", "ESS", "LWB", 0.12, 0.46],
    ["rw", "AD", "RW", 0.82, 0.8],
    ["st", "ATT", "ST", 0.5, 0.86],
    ["lw", "AS", "LW", 0.18, 0.8],
  ]),
  "4-3-1-2": buildSlots([
    ["gk", "POR", "GK", 0.5, 0.03],
    ["rb", "TD", "RB", 0.86, 0.22],
    ["cb1", "DC", "CB", 0.62, 0.16],
    ["cb2", "DC", "CB", 0.38, 0.16],
    ["lb", "TS", "LB", 0.14, 0.22],
    ["dm", "MED", "DM", 0.5, 0.34],
    ["cm1", "CC", "CM", 0.68, 0.46],
    ["cm2", "CC", "CM", 0.32, 0.46],
    ["am", "COC", "AM", 0.5, 0.64],
    ["st1", "ATT", "ST", 0.58, 0.84],
    ["st2", "ATT", "ST", 0.42, 0.84],
  ]),
  "4-5-1": buildSlots([
    ["gk", "POR", "GK", 0.5, 0.03],
    ["rb", "TD", "RB", 0.86, 0.22],
    ["cb1", "DC", "CB", 0.62, 0.16],
    ["cb2", "DC", "CB", 0.38, 0.16],
    ["lb", "TS", "LB", 0.14, 0.22],
    ["rm", "ED", "RM", 0.86, 0.54],
    ["cm1", "CC", "CM", 0.65, 0.42],
    ["dm", "MED", "DM", 0.5, 0.34],
    ["cm2", "CC", "CM", 0.35, 0.42],
    ["lm", "ES", "LM", 0.14, 0.54],
    ["st", "ATT", "ST", 0.5, 0.85],
  ]),
  "5-3-2": buildSlots([
    ["gk", "POR", "GK", 0.5, 0.03],
    ["rwb", "ESD", "RWB", 0.88, 0.42],
    ["cb1", "DC", "CB", 0.68, 0.16],
    ["cb2", "DC", "CB", 0.5, 0.14],
    ["cb3", "DC", "CB", 0.32, 0.16],
    ["lwb", "ESS", "LWB", 0.12, 0.42],
    ["cm1", "CC", "CM", 0.66, 0.44],
    ["dm", "MED", "DM", 0.5, 0.36],
    ["cm2", "CC", "CM", 0.34, 0.44],
    ["st1", "ATT", "ST", 0.58, 0.83],
    ["st2", "ATT", "ST", 0.42, 0.83],
  ]),
};

export const FORMATION_NAMES = Object.keys(FORMATIONS) as FormationName[];

export function getFormationSlots(formation: FormationName): FormationSlotSpec[] {
  return FORMATIONS[formation];
}

/** Role-weighted rating (1-20) of a player when used in a specific slot role. */
export function playerSlotRating(player: SimPlayer, slotRole: PlayerRole): number {
  const base = roleRating(player.attributes, slotRole);
  const familiarity = roleFamiliarity(
    slotRole,
    player.role,
    player.alternateRoles ?? [],
  );
  return base * familiarity.multiplier;
}

export interface LineupValidation {
  valid: boolean;
  errors: string[];
}

/** Validate a slotId -> playerId map against the formation and the available squad. */
export function validateLineup(
  formation: FormationName,
  lineup: Record<string, string>,
  players: readonly SimPlayer[],
): LineupValidation {
  const errors: string[] = [];
  const slots = getFormationSlots(formation);
  const byId = new Map(players.map((player) => [player.id, player]));
  const used = new Set<string>();

  for (const slot of slots) {
    const playerId = lineup[slot.id];
    if (!playerId) {
      errors.push(`Slot ${slot.id} (${slot.label}) is empty`);
      continue;
    }
    if (!byId.has(playerId)) {
      errors.push(`Player ${playerId} is not in the squad`);
    }
    if (used.has(playerId)) {
      errors.push(`Player ${playerId} is assigned to more than one slot`);
    }
    used.add(playerId);
  }

  for (const slotId of Object.keys(lineup)) {
    if (!slots.some((slot) => slot.id === slotId)) {
      errors.push(`Unknown slot ${slotId} for formation ${formation}`);
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Automatic lineup suggestion: the goalkeeper slot is filled first,
 * then every other slot takes the best remaining fit by role-weighted rating,
 * with condition and morale as secondary factors.
 */
export function autoPickLineup(
  players: readonly SimPlayer[],
  formation: FormationName,
): LineupSlot[] {
  const slots = getFormationSlots(formation);
  const available = players.filter((player) => (player.condition ?? 100) > 0);
  const used = new Set<string>();
  const assigned = new Map<string, string>();

  if (available.length < slots.length) {
    throw new Error(
      `autoPickLineup: need at least ${slots.length} available players, got ${available.length}`,
    );
  }

  const scoreFor = (player: SimPlayer, slot: FormationSlotSpec): number => {
    const familiarity = roleFamiliarity(
      slot.role,
      player.role,
      player.alternateRoles ?? [],
    );
    const condition = Math.max(0, Math.min(1, (player.condition ?? 100) / 100));
    const morale = Math.max(0, Math.min(1, (player.morale ?? 70) / 100));
    return (
      playerSlotRating(player, slot.role) *
        (0.78 + 0.22 * condition) *
        (0.96 + 0.08 * morale) +
      familiarity.level * 0.01
    );
  };

  const orderedSlots = [...slots].sort((a, b) => {
    if (a.role === "GK") return -1;
    if (b.role === "GK") return 1;
    return 0;
  });

  for (const slot of orderedSlots) {
    let bestPlayer: SimPlayer | null = null;
    let bestScore = -Infinity;
    for (const player of available) {
      if (used.has(player.id)) continue;
      const score = scoreFor(player, slot);
      if (score > bestScore) {
        bestScore = score;
        bestPlayer = player;
      }
    }
    if (!bestPlayer) {
      throw new Error(`autoPickLineup: no player available for slot ${slot.id}`);
    }
    used.add(bestPlayer.id);
    assigned.set(slot.id, bestPlayer.id);
  }

  return slots.map((slot) => ({
    slot,
    playerId: assigned.get(slot.id) as string,
  }));
}

export function overallForPlayer(player: SimPlayer): number {
  return playerOverviewRating(player);
}
