/**
 * Playable penalty shootout for drawn cup ties.
 * Pure and deterministic: the same seed and the same kicks give the same result.
 * Rules: best of 5 kicks each, then sudden death until one team misses.
 */
export type ShootoutCorner = "left" | "center" | "right";

export interface ShootoutShooter {
  name: string;
  ability: number;
}

export interface ShootoutTeamInfo {
  shooters: readonly ShootoutShooter[];
  keeperAbility: number;
}

export interface ShootoutKick {
  team: "home" | "away";
  shooterName: string;
  scored: boolean;
  keeperCorner: ShootoutCorner;
  /** Corner chosen by the user (only for the user's kicks). */
  userCorner?: ShootoutCorner;
  power?: number;
  text: string;
}

export interface ShootoutState {
  seed: string;
  /** True when the user's club is the home team of the fixture. */
  userIsHome: boolean;
  home: ShootoutTeamInfo;
  away: ShootoutTeamInfo;
  homeScore: number;
  awayScore: number;
  kicks: readonly ShootoutKick[];
  nextTeam: "home" | "away";
  finished: boolean;
  winner: "home" | "away" | null;
  /** True after the first 5 kicks of both teams. */
  suddenDeath: boolean;
}

export const SHOOTOUT_REGULATION_KICKS = 5;
export const SHOOTOUT_CORNERS: readonly ShootoutCorner[] = ["left", "center", "right"];

export const CORNER_LABELS: Record<ShootoutCorner, string> = {
  left: "sinistra",
  center: "centro",
  right: "destra",
};

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function cornerFromRoll(roll: number): ShootoutCorner {
  return SHOOTOUT_CORNERS[roll % SHOOTOUT_CORNERS.length];
}

function shootersOf(info: ShootoutTeamInfo): ShootoutShooter[] {
  return info.shooters.length > 0
    ? [...info.shooters]
    : [{ name: "Giocatore", ability: 10 }];
}

function shooterFor(info: ShootoutTeamInfo, teamKickIndex: number): ShootoutShooter {
  const list = shootersOf(info);
  return list[teamKickIndex % list.length];
}

function kicksOfTeam(
  kicks: readonly ShootoutKick[],
  team: "home" | "away",
): number {
  let count = 0;
  for (const kick of kicks) if (kick.team === team) count += 1;
  return count;
}

export function shootoutUserTeam(state: ShootoutState): "home" | "away" {
  return state.userIsHome ? "home" : "away";
}

export function isUserShootoutTurn(state: ShootoutState): boolean {
  return !state.finished && state.nextTeam === shootoutUserTeam(state);
}

export function createShootout(params: {
  seed: string;
  userIsHome: boolean;
  home: ShootoutTeamInfo;
  away: ShootoutTeamInfo;
}): ShootoutState {
  return {
    seed: params.seed,
    userIsHome: params.userIsHome,
    home: {
      shooters: shootersOf(params.home),
      keeperAbility: params.home.keeperAbility,
    },
    away: {
      shooters: shootersOf(params.away),
      keeperAbility: params.away.keeperAbility,
    },
    homeScore: 0,
    awayScore: 0,
    kicks: [],
    nextTeam: "home",
    finished: false,
    winner: null,
    suddenDeath: false,
  };
}

function appendKick(state: ShootoutState, kick: ShootoutKick): ShootoutState {
  const kicks = [...state.kicks, kick];
  const homeScore = state.homeScore + (kick.team === "home" && kick.scored ? 1 : 0);
  const awayScore = state.awayScore + (kick.team === "away" && kick.scored ? 1 : 0);
  const homeTaken = kicksOfTeam(kicks, "home");
  const awayTaken = kicksOfTeam(kicks, "away");

  let winner: "home" | "away" | null = null;
  if (homeTaken < SHOOTOUT_REGULATION_KICKS || awayTaken < SHOOTOUT_REGULATION_KICKS) {
    const homeRemaining = Math.max(0, SHOOTOUT_REGULATION_KICKS - homeTaken);
    const awayRemaining = Math.max(0, SHOOTOUT_REGULATION_KICKS - awayTaken);
    if (homeScore > awayScore + awayRemaining) winner = "home";
    else if (awayScore > homeScore + homeRemaining) winner = "away";
  }

  const suddenDeath = homeTaken >= SHOOTOUT_REGULATION_KICKS && awayTaken >= SHOOTOUT_REGULATION_KICKS;
  if (
    !winner &&
    suddenDeath &&
    homeTaken === awayTaken &&
    homeScore !== awayScore
  ) {
    winner = homeScore > awayScore ? "home" : "away";
  }

  const finished = winner !== null;
  return {
    ...state,
    homeScore,
    awayScore,
    kicks,
    finished,
    winner,
    suddenDeath: suddenDeath || state.suddenDeath,
    nextTeam: finished
      ? state.nextTeam
      : kicks.length % 2 === 0
        ? "home"
        : "away",
  };
}

/**
 * Resolve a kick taken by the user's team.
 * The user picks a corner and stops a power meter (0 = weak, 1 = full power).
 * A strong shot in the green zone is hard to save; too much power goes over the bar.
 */
export function shootoutUserKick(
  state: ShootoutState,
  corner: ShootoutCorner,
  power: number,
): ShootoutState {
  if (state.finished) return state;
  const userTeam = shootoutUserTeam(state);
  if (state.nextTeam !== userTeam) return state;
  const team = userTeam;
  const opponent = team === "home" ? state.away : state.home;
  const info = team === "home" ? state.home : state.away;
  const teamKickIndex = kicksOfTeam(state.kicks, team);
  const shooter = shooterFor(info, teamKickIndex);
  const kickIndex = state.kicks.length;
  const keeperCorner = cornerFromRoll(
    hashString(`${state.seed}:kick:${kickIndex}:dive`),
  );
  const chosenPower = clamp(power, 0, 1);
  const accuracy =
    chosenPower >= 0.55 && chosenPower <= 0.92
      ? 1
      : clamp(1 - Math.abs(chosenPower < 0.55 ? 0.55 - chosenPower : chosenPower - 0.92) * 2.2, 0, 1);

  let scored = false;
  let text: string;
  if (chosenPower > 0.97) {
    text = "Fuori! Tiro troppo forte: il pallone va sopra la traversa.";
  } else if (chosenPower < 0.2) {
    text = "Tiro debole: il portiere lo blocca facile.";
  } else {
    const base =
      keeperCorner === corner ? 0.1 + 0.28 * accuracy : 0.6 + 0.38 * accuracy;
    const abilityBonus = clamp(
      (shooter.ability - opponent.keeperAbility) * 0.012,
      -0.08,
      0.08,
    );
    const chance = clamp(base + abilityBonus, 0.04, 0.96);
    const roll = hashString(`${state.seed}:kick:${kickIndex}:outcome`) % 1000;
    scored = roll < chance * 1000;
    if (scored) {
      text =
        keeperCorner === corner
          ? `Gol! ${shooter.name} tira forte nello stesso angolo e batte il portiere.`
          : `Gol! ${shooter.name} spiazza il portiere.`;
    } else {
      text =
        keeperCorner === corner
          ? `Parato! Il portiere sceglie ${CORNER_LABELS[keeperCorner]} e blocca il tiro di ${shooter.name}.`
          : `Parato! ${shooter.name} tira fuori misura.`;
    }
  }

  return appendKick(state, {
    team,
    shooterName: shooter.name,
    scored,
    keeperCorner,
    userCorner: corner,
    power: Math.round(chosenPower * 100) / 100,
    text,
  });
}

/** Resolve one kick of the AI team (whose turn it is). */
export function shootoutAiKick(state: ShootoutState): ShootoutState {
  if (state.finished) return state;
  const team = state.nextTeam;
  const opponent = team === "home" ? state.away : state.home;
  const info = team === "home" ? state.home : state.away;
  const teamKickIndex = kicksOfTeam(state.kicks, team);
  const shooter = shooterFor(info, teamKickIndex);
  const kickIndex = state.kicks.length;
  const keeperCorner = cornerFromRoll(
    hashString(`${state.seed}:kick:${kickIndex}:ai-dive`),
  );
  const chance = clamp(
    0.58 + (shooter.ability - opponent.keeperAbility) * 0.035,
    0.42,
    0.9,
  );
  const roll = hashString(`${state.seed}:kick:${kickIndex}:ai-outcome`) % 1000;
  const scored = roll < chance * 1000;
  return appendKick(state, {
    team,
    shooterName: shooter.name,
    scored,
    keeperCorner,
    text: scored
      ? `Gol! ${shooter.name} batte il portiere.`
      : `Parato! Il portiere salva il tiro di ${shooter.name}.`,
  });
}

/** Final penalties of the shootout, in home-away order. */
export function shootoutPenalties(state: ShootoutState): {
  home: number;
  away: number;
} {
  return { home: state.homeScore, away: state.awayScore };
}

