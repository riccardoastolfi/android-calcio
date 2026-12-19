/**
 * Core data model of the Android Calcio simulation engine.
 * Everything here is plain data: the engine has no dependency on React,
 * the browser, IndexedDB or any network layer.
 */

export type AttributeKey =
  // Technical
  | "finishing"
  | "passing"
  | "firstTouch"
  | "dribbling"
  | "crossing"
  | "tackling"
  | "marking"
  | "heading"
  | "technique"
  | "setPieces"
  // Physical
  | "pace"
  | "acceleration"
  | "stamina"
  | "strength"
  | "agility"
  | "balance"
  | "jumping"
  // Mental
  | "decisions"
  | "concentration"
  | "vision"
  | "positioning"
  | "flair"
  | "determination"
  | "teamwork"
  | "aggression"
  | "composure"
  | "leadership"
  // Goalkeeper
  | "reflexes"
  | "handling"
  | "gkPositioning"
  | "rushingOut"
  | "oneOnOne"
  | "distribution";

export const ATTRIBUTE_KEYS: readonly AttributeKey[] = [
  "finishing",
  "passing",
  "firstTouch",
  "dribbling",
  "crossing",
  "tackling",
  "marking",
  "heading",
  "technique",
  "setPieces",
  "pace",
  "acceleration",
  "stamina",
  "strength",
  "agility",
  "balance",
  "jumping",
  "decisions",
  "concentration",
  "vision",
  "positioning",
  "flair",
  "determination",
  "teamwork",
  "aggression",
  "composure",
  "leadership",
  "reflexes",
  "handling",
  "gkPositioning",
  "rushingOut",
  "oneOnOne",
  "distribution",
];

export const ATTRIBUTE_MIN = 1;
export const ATTRIBUTE_MAX = 20;

/** All attributes on a 1-20 scale. */
export type Attributes = Record<AttributeKey, number>;

export type HiddenAttributeKey =
  | "professionalism"
  | "consistency"
  | "ambition"
  | "adaptability"
  | "injuryProneness"
  | "pressureHandling"
  | "potential";

/** Hidden attributes on a 1-20 scale. They are never shown as certain facts. */
export type HiddenAttributes = Record<HiddenAttributeKey, number>;

export type PlayerRole =
  | "GK"
  | "RB"
  | "CB"
  | "LB"
  | "RWB"
  | "LWB"
  | "DM"
  | "CM"
  | "AM"
  | "RM"
  | "LM"
  | "RW"
  | "LW"
  | "ST";

export type Line = "GK" | "DEF" | "MID" | "FWD";

export interface SimPlayer {
  id: string;
  name: string;
  role: PlayerRole;
  alternateRoles?: PlayerRole[];
  attributes: Attributes;
  hidden?: Partial<HiddenAttributes>;
  /** 0-100. 100 means fully rested. Default 100. */
  condition?: number;
  /** 0-100. Default 70. */
  morale?: number;
  /** Age in years. Used for recovery and decline later; optional for the match engine. */
  age?: number;
}

export type FormationName =
  | "4-4-2"
  | "4-3-3"
  | "4-2-3-1"
  | "3-5-2"
  | "3-4-3"
  | "4-3-1-2"
  | "4-5-1"
  | "5-3-2";

export type Mentality =
  | "veryDefensive"
  | "defensive"
  | "balanced"
  | "attacking"
  | "veryAttacking";

export interface Tactics {
  formation: FormationName;
  mentality: Mentality;
  /** 0-100. Higher pressing wins the ball more often, costs stamina and risks fouls. */
  pressing: number;
  /** 0-100. Higher intensity raises duel effort, fatigue and card risk. */
  intensity: number;
  /** 0-100. Higher tempo means faster progression and less accurate passing. */
  tempo: number;
  /** 0-100. Higher width means more crosses and less central presence. */
  width: number;
  /** 0-100. Higher line means more territory won and more exposure to balls in behind. */
  defensiveLine: number;
  /** 0-100. Higher directness means longer balls, fewer passes and more counter threat. */
  directness: number;
  /** 0-100. Higher possession means more keep-ball and patience. */
  possession: number;
  /** 0-100. Counter-attacking commitment. Rewards winning the ball deep. */
  counterAttack: number;
  /** 0-100. Full-backs push forward. More crosses, less defensive cover. */
  overlaps: number;
  /** 0-100. Zonal (low) to man-marking (high). Reduces opponent chances, raises fouls. */
  marking: number;
  /** 0-100. Risk allowed to creative players. More chances, more turnovers. */
  creativeFreedom: number;
  /** 0-100. How strongly the team protects a lead or chases a game. */
  gameManagement: number;
}

export interface FormationSlotSpec {
  id: string;
  label: string;
  role: PlayerRole;
  line: Line;
  /** Normalised pitch coordinates: x 0 (left) to 1 (right), y 0 (own goal) to 1 (opponent goal). */
  x: number;
  y: number;
}

export interface LineupSlot {
  slot: FormationSlotSpec;
  playerId: string;
}

export type PlannedSubstitution = {
  minute: number;
  playerOutId: string;
  playerInId: string;
};

export interface SimTeamInput {
  id: string;
  name: string;
  players: SimPlayer[];
  tactics: Tactics;
  /** Map slotId -> playerId. When omitted the engine picks the best available XI. */
  lineup?: Record<string, string>;
  /** Optional pre-planned substitutions (executed when the minute is reached and legal). */
  substitutions?: PlannedSubstitution[];
}

export type MatchEventType =
  | "kickoff"
  | "halftime"
  | "fulltime"
  | "goal"
  | "shotSaved"
  | "shotMissed"
  | "shotBlocked"
  | "penaltyAwarded"
  | "penaltyMissed"
  | "corner"
  | "offside"
  | "foul"
  | "yellowCard"
  | "secondYellow"
  | "redCard"
  | "injury"
  | "substitution";

export interface MatchEvent {
  minute: number;
  /** Extra minute inside injury time (1..5). 0 for regular minutes. */
  extraMinute: number;
  type: MatchEventType;
  teamId: string;
  /** Main player involved (scorer, shooter, fouler, carded, injured, player out). */
  playerId?: string;
  /** Secondary player (assister, keeper, substitute in). */
  secondaryPlayerId?: string;
  /** Expected goals of the shot, from the conversion probability actually used. */
  xg?: number;
  /** Goal-scoring situation, useful for commentary and stats. */
  situation?: ShotSituation;
}

export type ShotSituation =
  | "openPlay"
  | "header"
  | "longShot"
  | "counter"
  | "penalty"
  | "freeKick";

export interface PlayerMatchStats {
  playerId: string;
  teamId: string;
  started: boolean;
  minutes: number;
  goals: number;
  assists: number;
  shots: number;
  shotsOnTarget: number;
  xg: number;
  passesAttempted: number;
  passesCompleted: number;
  dribblesAttempted: number;
  dribblesCompleted: number;
  crosses: number;
  tackles: number;
  interceptions: number;
  fouls: number;
  yellowCards: number;
  redCards: number;
  saves: number;
  rating: number;
  /** Condition (0-100) at the final whistle. */
  finalStamina: number;
}

export interface TeamMatchStats {
  teamId: string;
  goals: number;
  possessionPct: number;
  shots: number;
  shotsOnTarget: number;
  xg: number;
  passesAttempted: number;
  passesCompleted: number;
  dribblesAttempted: number;
  dribblesCompleted: number;
  crosses: number;
  tackles: number;
  interceptions: number;
  fouls: number;
  yellowCards: number;
  redCards: number;
  corners: number;
  offsides: number;
  saves: number;
}

export interface MatchResult {
  homeTeamId: string;
  awayTeamId: string;
  homeGoals: number;
  awayGoals: number;
  seed: string;
  events: MatchEvent[];
  stats: {
    home: TeamMatchStats;
    away: TeamMatchStats;
  };
  players: Record<string, PlayerMatchStats>;
}
