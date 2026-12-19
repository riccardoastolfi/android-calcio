import type {
  AttributeKey,
  Attributes,
  HiddenAttributes,
  HiddenAttributeKey,
  Line,
  PlayerRole,
} from "./types";
import { ATTRIBUTE_KEYS, ATTRIBUTE_MAX, ATTRIBUTE_MIN } from "./types";

export const DEFAULT_HIDDEN: HiddenAttributes = {
  professionalism: 10,
  consistency: 10,
  ambition: 10,
  adaptability: 10,
  injuryProneness: 10,
  pressureHandling: 10,
  potential: 10,
};

export const HIDDEN_KEYS: readonly HiddenAttributeKey[] = [
  "professionalism",
  "consistency",
  "ambition",
  "adaptability",
  "injuryProneness",
  "pressureHandling",
  "potential",
];

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function clampAttribute(value: number): number {
  return clamp(value, ATTRIBUTE_MIN, ATTRIBUTE_MAX);
}

export function createAttributes(
  values: Partial<Attributes> = {},
  fallback = 10,
): Attributes {
  const result = {} as Attributes;
  for (const key of ATTRIBUTE_KEYS) {
    result[key] = clampAttribute(values[key] ?? fallback);
  }
  return result;
}

export function resolveHidden(
  hidden: Partial<HiddenAttributes> | undefined,
): HiddenAttributes {
  const result = { ...DEFAULT_HIDDEN };
  if (!hidden) return result;
  for (const key of HIDDEN_KEYS) {
    const value = hidden[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      result[key] = clampAttribute(value);
    }
  }
  return result;
}

/**
 * Relative importance of each attribute for a role. Weights are normalised,
 * so the rating is a weighted combination and never a plain arithmetic mean.
 */
export type RoleWeights = Partial<Record<AttributeKey, number>>;

export const ROLE_WEIGHTS: Record<PlayerRole, RoleWeights> = {
  GK: {
    reflexes: 22,
    handling: 18,
    gkPositioning: 18,
    oneOnOne: 10,
    rushingOut: 8,
    distribution: 8,
    composure: 6,
    concentration: 6,
    jumping: 4,
  },
  CB: {
    marking: 18,
    tackling: 16,
    positioning: 15,
    heading: 10,
    strength: 10,
    concentration: 9,
    jumping: 7,
    composure: 6,
    pace: 5,
    decisions: 4,
  },
  RB: {
    tackling: 13,
    marking: 11,
    pace: 12,
    acceleration: 8,
    stamina: 10,
    positioning: 8,
    crossing: 9,
    teamwork: 6,
    decisions: 7,
    dribbling: 5,
    agility: 5,
    strength: 6,
  },
  LB: {
    tackling: 13,
    marking: 11,
    pace: 12,
    acceleration: 8,
    stamina: 10,
    positioning: 8,
    crossing: 9,
    teamwork: 6,
    decisions: 7,
    dribbling: 5,
    agility: 5,
    strength: 6,
  },
  RWB: {
    tackling: 11,
    marking: 8,
    pace: 13,
    acceleration: 8,
    stamina: 13,
    positioning: 7,
    crossing: 13,
    teamwork: 6,
    decisions: 6,
    dribbling: 8,
    agility: 4,
    strength: 3,
  },
  LWB: {
    tackling: 11,
    marking: 8,
    pace: 13,
    acceleration: 8,
    stamina: 13,
    positioning: 7,
    crossing: 13,
    teamwork: 6,
    decisions: 6,
    dribbling: 8,
    agility: 4,
    strength: 3,
  },
  DM: {
    tackling: 15,
    positioning: 13,
    marking: 10,
    passing: 12,
    decisions: 10,
    concentration: 8,
    stamina: 8,
    strength: 7,
    teamwork: 7,
    composure: 5,
    vision: 5,
  },
  CM: {
    passing: 16,
    vision: 11,
    firstTouch: 9,
    technique: 9,
    decisions: 9,
    stamina: 9,
    teamwork: 8,
    positioning: 7,
    dribbling: 6,
    composure: 6,
  },
  AM: {
    vision: 14,
    passing: 12,
    technique: 11,
    firstTouch: 10,
    flair: 10,
    dribbling: 9,
    decisions: 8,
    finishing: 8,
    composure: 7,
    positioning: 6,
    setPieces: 5,
  },
  RM: {
    pace: 12,
    acceleration: 9,
    crossing: 12,
    stamina: 11,
    dribbling: 10,
    passing: 9,
    teamwork: 8,
    firstTouch: 7,
    decisions: 6,
    positioning: 6,
    tackling: 5,
    agility: 5,
  },
  LM: {
    pace: 12,
    acceleration: 9,
    crossing: 12,
    stamina: 11,
    dribbling: 10,
    passing: 9,
    teamwork: 8,
    firstTouch: 7,
    decisions: 6,
    positioning: 6,
    tackling: 5,
    agility: 5,
  },
  RW: {
    pace: 14,
    acceleration: 11,
    dribbling: 16,
    crossing: 9,
    finishing: 10,
    firstTouch: 8,
    flair: 8,
    technique: 6,
    agility: 7,
    decisions: 5,
    composure: 6,
  },
  LW: {
    pace: 14,
    acceleration: 11,
    dribbling: 16,
    crossing: 9,
    finishing: 10,
    firstTouch: 8,
    flair: 8,
    technique: 6,
    agility: 7,
    decisions: 5,
    composure: 6,
  },
  ST: {
    finishing: 20,
    composure: 12,
    positioning: 12,
    firstTouch: 9,
    heading: 9,
    pace: 9,
    strength: 8,
    dribbling: 7,
    technique: 5,
    decisions: 5,
    jumping: 4,
  },
};

const NORMALISED_ROLE_WEIGHTS: Record<PlayerRole, [AttributeKey, number][]> = (
  Object.keys(ROLE_WEIGHTS) as PlayerRole[]
).reduce(
  (acc, role) => {
    const entries = Object.entries(ROLE_WEIGHTS[role]) as [AttributeKey, number][];
    const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
    acc[role] = entries.map(([key, weight]) => [key, weight / total]);
    return acc;
  },
  {} as Record<PlayerRole, [AttributeKey, number][]>,
);

/** Weighted rating on the 1-20 scale for a role. Not an arithmetic mean. */
export function roleRating(attributes: Attributes, role: PlayerRole): number {
  let total = 0;
  for (const [key, weight] of NORMALISED_ROLE_WEIGHTS[role]) {
    total += weight * attributes[key];
  }
  return total;
}

/** Best natural-role rating for a player among their primary and alternate roles. */
export function playerOverviewRating(player: {
  role: PlayerRole;
  alternateRoles?: PlayerRole[];
  attributes: Attributes;
}): number {
  const roles = [player.role, ...(player.alternateRoles ?? [])];
  return Math.max(...roles.map((role) => roleRating(player.attributes, role)));
}

type RoleGroup = "GK" | "CB" | "FB" | "DM" | "CM" | "AM" | "WM" | "W" | "ST";

interface RoleSpec {
  group: RoleGroup;
  side?: "left" | "right";
  line: Line;
}

const ROLE_SPEC: Record<PlayerRole, RoleSpec> = {
  GK: { group: "GK", line: "GK" },
  RB: { group: "FB", side: "right", line: "DEF" },
  LB: { group: "FB", side: "left", line: "DEF" },
  RWB: { group: "FB", side: "right", line: "DEF" },
  LWB: { group: "FB", side: "left", line: "DEF" },
  CB: { group: "CB", line: "DEF" },
  DM: { group: "DM", line: "MID" },
  CM: { group: "CM", line: "MID" },
  AM: { group: "AM", line: "MID" },
  RM: { group: "WM", side: "right", line: "MID" },
  LM: { group: "WM", side: "left", line: "MID" },
  RW: { group: "W", side: "right", line: "FWD" },
  LW: { group: "W", side: "left", line: "FWD" },
  ST: { group: "ST", line: "FWD" },
};

/** Base familiarity between role groups before side adjustment. */
const GROUP_FAMILIARITY: Record<RoleGroup, Partial<Record<RoleGroup, number>>> = {
  GK: { GK: 1 },
  CB: { CB: 1, DM: 0.78, FB: 0.78 },
  FB: { FB: 1, CB: 0.82, WM: 0.8, W: 0.74, DM: 0.76 },
  DM: { DM: 1, CM: 0.9, CB: 0.82, AM: 0.78 },
  CM: { CM: 1, DM: 0.9, AM: 0.86, WM: 0.82 },
  AM: { AM: 1, CM: 0.86, W: 0.78, ST: 0.8 },
  WM: { WM: 1, W: 0.86, CM: 0.82, FB: 0.78, AM: 0.78 },
  W: { W: 1, WM: 0.86, ST: 0.78, AM: 0.78, FB: 0.68 },
  ST: { ST: 1, AM: 0.8, W: 0.78 },
};

export interface RoleFamiliarity {
  /** 0..1 multiplier applied to the player's rating in the slot. */
  multiplier: number;
  /** 0 out of position, 1 natural, 2 listed alternate. */
  level: 0 | 1 | 2;
}

/**
 * How well a player can play a slot role.
 * Same role = 1.0; listed alternate = 0.94; related roles lose some quality;
 * wrong side or wrong line lose more; outfield players in goal and vice versa are heavily penalised.
 */
export function roleFamiliarity(
  slotRole: PlayerRole,
  playerRole: PlayerRole,
  alternateRoles: readonly PlayerRole[] = [],
): RoleFamiliarity {
  if (slotRole === playerRole) return { multiplier: 1, level: 1 };
  if (alternateRoles.includes(slotRole)) return { multiplier: 0.94, level: 2 };

  if (slotRole === "GK" || playerRole === "GK") {
    return { multiplier: slotRole === "GK" ? 0.35 : 0.4, level: 0 };
  }

  const slot = ROLE_SPEC[slotRole];
  const player = ROLE_SPEC[playerRole];
  let base = GROUP_FAMILIARITY[slot.group][player.group] ?? 0.55;

  // Wing-back slots reward full-backs slightly more than centre-backs.
  if ((slotRole === "RWB" || slotRole === "LWB") && player.group === "FB") {
    base = 0.92;
  }
  // A striker playing as an attacking midfielder or winger stays useful.
  if (slot.group === "FB" && player.group === "FB") base = 0.92;

  if (slot.side && player.side && slot.side !== player.side) {
    base *= 0.9;
  }

  // Large step down between lines is penalised a bit more.
  const lineOrder: Record<RoleGroup, number> = {
    GK: 0,
    CB: 1,
    FB: 1,
    DM: 2,
    CM: 2,
    WM: 2,
    AM: 3,
    W: 3,
    ST: 4,
  };
  const gap = Math.abs(lineOrder[slot.group] - lineOrder[player.group]);
  if (gap >= 2) base *= 0.86;

  return { multiplier: clamp(base, 0.3, 0.94), level: 0 };
}
