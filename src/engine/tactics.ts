import type { FormationName, Mentality, Tactics } from "./types";

export const DEFAULT_TACTICS: Tactics = {
  formation: "4-4-2",
  mentality: "balanced",
  pressing: 50,
  intensity: 50,
  tempo: 50,
  width: 50,
  defensiveLine: 50,
  directness: 50,
  possession: 50,
  counterAttack: 50,
  overlaps: 50,
  marking: 50,
  creativeFreedom: 50,
  gameManagement: 50,
};

export function createTactics(
  formation: FormationName,
  overrides: Partial<Tactics> = {},
): Tactics {
  return { ...DEFAULT_TACTICS, ...overrides, formation };
}

/** Numeric effect bundle derived from the tactical settings and the match situation. */
export interface TacticEffects {
  attackMult: number;
  defenseMult: number;
  midfieldMult: number;
  /** Multiplier on the chance to win a loose ball or press the carrier. */
  recoveryMult: number;
  /** Added to pass success probability (around +-0.1). */
  passAccuracyDelta: number;
  /** Shot propensity multiplier in the final third. */
  shotBias: number;
  /** Cross propensity multiplier. */
  crossBias: number;
  /** Chance that a normal progression action becomes a long ball. */
  longBallChance: number;
  /** Dribble propensity multiplier. */
  dribbleBias: number;
  foulMult: number;
  cardMult: number;
  /** Stamina drain multiplier. */
  fatigueMult: number;
  /** xG multiplier for shots taken on a counter-attack. */
  counterXgMult: number;
  /** xG multiplier applied against this team on counters (exposure of the line). */
  highLineExposure: number;
  /** Added to the probability of keeping the ball. */
  possessionBonus: number;
  /** Multiplier when this team's defenders duel an opponent. */
  duelMult: number;
  /** Turnover risk multiplier from risky play. */
  turnoverRisk: number;
  /** Effective mentality index 0 (very defensive) .. 4 (very attacking). */
  mentalityIndex: number;
}

const MENTALITY_INDEX: Record<Mentality, number> = {
  veryDefensive: 0,
  defensive: 1,
  balanced: 2,
  attacking: 3,
  veryAttacking: 4,
};

const MENTALITY_SHAPE: Array<{
  attack: number;
  defense: number;
  midfield: number;
  shot: number;
}> = [
  { attack: 0.84, defense: 1.18, midfield: 0.96, shot: 0.86 },
  { attack: 0.92, defense: 1.09, midfield: 0.98, shot: 0.93 },
  { attack: 1.0, defense: 1.0, midfield: 1.0, shot: 1.0 },
  { attack: 1.08, defense: 0.92, midfield: 1.03, shot: 1.08 },
  { attack: 1.18, defense: 0.82, midfield: 1.06, shot: 1.18 },
];

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function shapeAt(index: number): (typeof MENTALITY_SHAPE)[number] {
  const low = Math.max(0, Math.min(4, Math.floor(index)));
  const high = Math.max(0, Math.min(4, Math.ceil(index)));
  const t = index - low;
  const a = MENTALITY_SHAPE[low];
  const b = MENTALITY_SHAPE[high];
  return {
    attack: a.attack + (b.attack - a.attack) * t,
    defense: a.defense + (b.defense - a.defense) * t,
    midfield: a.midfield + (b.midfield - a.midfield) * t,
    shot: a.shot + (b.shot - a.shot) * t,
  };
}

/**
 * Convert the tactics into concrete multipliers for the situation.
 * scoreDiff is "own goals minus opponent goals"; minute is 1..90+.
 * Every tactical parameter has a visible, two-sided consequence.
 */
export function deriveTacticEffects(
  tactics: Tactics,
  scoreDiff: number,
  minute: number,
): TacticEffects {
  const pressing = clamp(tactics.pressing, 0, 100) / 100;
  const intensity = clamp(tactics.intensity, 0, 100) / 100;
  const tempo = clamp(tactics.tempo, 0, 100) / 100;
  const width = clamp(tactics.width, 0, 100) / 100;
  const line = clamp(tactics.defensiveLine, 0, 100) / 100;
  const directness = clamp(tactics.directness, 0, 100) / 100;
  const possession = clamp(tactics.possession, 0, 100) / 100;
  const counter = clamp(tactics.counterAttack, 0, 100) / 100;
  const overlaps = clamp(tactics.overlaps, 0, 100) / 100;
  const marking = clamp(tactics.marking, 0, 100) / 100;
  const freedom = clamp(tactics.creativeFreedom, 0, 100) / 100;
  const gameManagement = clamp(tactics.gameManagement, 0, 100) / 100;

  // Game management shifts the effective mentality when leading or trailing.
  let mentalityIndex = MENTALITY_INDEX[tactics.mentality] ?? 2;
  const late = minute >= 60;
  if (scoreDiff > 0) {
    const lead = Math.min(2, scoreDiff);
    mentalityIndex -= gameManagement * (late ? 0.95 : 0.45) * (lead > 1 ? 1 : 0.65);
  } else if (scoreDiff < 0) {
    const deficit = Math.min(2, -scoreDiff);
    mentalityIndex += gameManagement * (late ? 0.95 : 0.5) * (deficit > 1 ? 1.05 : 0.75);
  }
  mentalityIndex = clamp(mentalityIndex, 0, 4);
  const shape = shapeAt(mentalityIndex);

  const cPress = pressing - 0.5;
  const cIntensity = intensity - 0.5;
  const cTempo = tempo - 0.5;
  const cWidth = width - 0.5;
  const cLine = line - 0.5;
  const cDirect = directness - 0.5;
  const cPoss = possession - 0.5;
  const cOverlap = overlaps - 0.5;
  const cMarking = marking - 0.5;
  const cFreedom = freedom - 0.5;

  const attackMult =
    shape.attack *
    (1 + 0.08 * cOverlap + 0.06 * cDirect + 0.04 * cLine - 0.05 * cPoss);
  const defenseMult =
    shape.defense *
    (1 - 0.14 * cOverlap - 0.10 * cLine + 0.05 * cPoss + 0.06 * cMarking);
  const midfieldMult =
    shape.midfield *
    (1 + 0.10 * cPress + 0.08 * cPoss - 0.05 * cDirect + 0.03 * cTempo);

  const recoveryMult = clamp(
    1 + 0.32 * cPress + 0.10 * cIntensity + 0.08 * cMarking,
    0.7,
    1.4,
  );
  const passAccuracyDelta =
    0.10 * cPoss - 0.10 * cDirect - 0.05 * cTempo - 0.03 * cPress - 0.02 * cFreedom;
  const shotBias = clamp(
    shape.shot * (1 + 0.16 * cTempo + 0.12 * cDirect + 0.12 * cFreedom),
    0.55,
    1.7,
  );
  const crossBias = clamp(1 + 0.45 * cWidth + 0.30 * cOverlap + 0.10 * cDirect, 0.5, 1.9);
  const longBallChance = clamp(0.10 + 0.28 * directness + 0.05 * tempo, 0.03, 0.45);
  const dribbleBias = clamp(1 + 0.25 * cFreedom + 0.15 * cWidth, 0.65, 1.5);
  const foulMult = clamp(1 + 0.40 * cPress + 0.34 * cIntensity + 0.25 * cMarking, 0.55, 1.8);
  const cardMult = clamp(1 + 0.30 * cIntensity + 0.18 * cMarking + 0.12 * cPress, 0.5, 1.7);
  const fatigueMult = clamp(
    1 + 0.36 * cPress + 0.32 * cIntensity + 0.14 * cTempo + 0.08 * cDirect,
    0.72,
    1.55,
  );
  const counterXgMult = clamp(1 + 0.22 * counter + 0.10 * directness, 0.85, 1.45);
  const highLineExposure = clamp(1 + 0.45 * cLine + 0.12 * cPress, 0.75, 1.4);
  const possessionBonus = 0.10 * cPoss - 0.05 * cDirect + 0.03 * cPress;
  const duelMult = clamp(1 + 0.22 * cIntensity + 0.12 * cMarking + 0.08 * cPress, 0.72, 1.5);
  const turnoverRisk = clamp(1 + 0.30 * cFreedom + 0.22 * cDirect + 0.10 * cTempo, 0.65, 1.6);

  return {
    attackMult,
    defenseMult,
    midfieldMult,
    recoveryMult,
    passAccuracyDelta,
    shotBias,
    crossBias,
    longBallChance,
    dribbleBias,
    foulMult,
    cardMult,
    fatigueMult,
    counterXgMult,
    highLineExposure,
    possessionBonus,
    duelMult,
    turnoverRisk,
    mentalityIndex,
  };
}
