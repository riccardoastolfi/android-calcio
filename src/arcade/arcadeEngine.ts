/**
 * Arcade football match engine (top-down, Sensible Soccer style).
 *
 * The engine is a small physics and AI simulation for one playable match:
 * - 11 players per side from the real squad, with formation, speed, shooting,
 *   passing, tackling and goalkeeping taken from the player attributes
 * - the user controls the outfield player nearest to the ball (or the ball
 *   carrier): movement, sprint, pass, charged shot with aftertouch, slide tackle
 * - teammates and opponents are moved by a simple positional AI
 * - goals, cards, shots, saves and possession are collected and converted into
 *   the same MatchResult shape used by the career simulation engine
 *
 * Units: the pitch is 120 x 80 (like metres), time is in seconds.
 * Coordinates: x 0 (left goal line) to 120 (right goal line),
 * y 0 (top touchline) to 80 (bottom touchline). The home team attacks +x in
 * the first half and -x in the second half.
 */
import { getFormationSlots } from "../engine";
import type {
  FormationName,
  MatchEvent,
  MatchResult,
  Mentality,
  PlayerMatchStats,
  PlayerRole,
  ShotSituation,
  TeamMatchStats,
} from "../engine";

export const PITCH_LENGTH = 120;
export const PITCH_WIDTH = 80;
export const GOAL_HALF_WIDTH = 7;
export const GOAL_Y_MIN = PITCH_WIDTH / 2 - GOAL_HALF_WIDTH;
export const GOAL_Y_MAX = PITCH_WIDTH / 2 + GOAL_HALF_WIDTH;
/** Empty border drawn around the pitch (see ArcadeMatchView). */
export const ARENA_MARGIN = 4;
/** Real seconds for one half. 45 match minutes are played in this time. */
export const ARCADE_HALF_REAL_SECONDS = 90;
/** Seconds of holding the shoot button for full power. */
export const SHOOT_FULL_CHARGE_SECONDS = 0.6;

export type ArcadeTeamIndex = 0 | 1;

export interface ArcadePlayerSetup {
  id: string;
  name: string;
  role: PlayerRole;
  isGK: boolean;
  /** Normalised formation coordinates: slotX 0..1 (side), slotY 0..1 (depth). */
  slotX: number;
  slotY: number;
  /** Base running speed in pitch units per second. */
  speed: number;
  /** Attributes on the 1-20 scale. */
  shot: number;
  pass: number;
  tackle: number;
  dribbling: number;
  reflexes: number;
  ability: number;
}

export interface ArcadeTeamSetup {
  clubId: string;
  name: string;
  abbreviation: string;
  primaryColor: string;
  secondaryColor: string;
  formation: FormationName;
  mentality: Mentality;
  /** Starting eleven. */
  players: ArcadePlayerSetup[];
  /** Players on the bench, available for substitutions. */
  bench?: ArcadePlayerSetup[];
}

export interface ArcadeMatchSetup {
  fixtureId: string;
  home: ArcadeTeamSetup;
  away: ArcadeTeamSetup;
  userTeamId: string;
  userTeamIndex: ArcadeTeamIndex;
  seed: string;
  halfRealSeconds?: number;
  seasonLabel: string;
  stageLabel?: string;
  matchday: number;
  totalMatchdays: number;
}

export interface ArcadeInput {
  /** Movement direction, each axis -1..1. */
  dx: number;
  dy: number;
  sprint: boolean;
  /** Pass button edge (true only on the frame it is pressed). */
  pass: boolean;
  /** Shoot button held; release to shoot with the charged power. */
  shoot: boolean;
  /** Slide tackle button edge. */
  tackle: boolean;
}

export const EMPTY_ARCADE_INPUT: ArcadeInput = {
  dx: 0,
  dy: 0,
  sprint: false,
  pass: false,
  shoot: false,
  tackle: false,
};

interface ArcadePlayerStats {
  goals: number;
  assists: number;
  shots: number;
  shotsOnTarget: number;
  xg: number;
  passesAttempted: number;
  passesCompleted: number;
  tackles: number;
  interceptions: number;
  fouls: number;
  yellowCards: number;
  redCards: number;
  saves: number;
}

export interface ArcadePlayerState extends ArcadePlayerSetup {
  team: ArcadeTeamIndex;
  x: number;
  y: number;
  vx: number;
  vy: number;
  stamina: number;
  yellowCards: number;
  sentOff: boolean;
  sentOffMinute: number | null;
  slideTimer: number;
  slideDx: number;
  slideDy: number;
  slideAttempted: boolean;
  tackleCooldown: number;
  controlCooldown: number;
  protectTimer: number;
  aiCooldown: number;
  /** True for the starters, false for the players who came on. */
  started: boolean;
  /** Minute in which the player was replaced, null while on the pitch. */
  replacedAtMinute: number | null;
  stats: ArcadePlayerStats;
}

export interface ArcadeTeamState {
  index: ArcadeTeamIndex;
  clubId: string;
  name: string;
  abbreviation: string;
  primaryColor: string;
  secondaryColor: string;
  formation: FormationName;
  mentality: Mentality;
  players: ArcadePlayerState[];
  score: number;
  possessionSeconds: number;
  shots: number;
  shotsOnTarget: number;
  xg: number;
  passesAttempted: number;
  passesCompleted: number;
  tackles: number;
  interceptions: number;
  fouls: number;
  yellowCards: number;
  redCards: number;
  corners: number;
  saves: number;
  bench: ArcadePlayerSetup[];
  subbedOff: ArcadePlayerState[];
  substitutionsLeft: number;
}

export interface ArcadeShot {
  team: ArcadeTeamIndex;
  playerId: string;
  xg: number;
  situation: ShotSituation;
}

export interface ArcadeBallState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  ownerId: string | null;
  ownerTeam: ArcadeTeamIndex | null;
  lastTouchId: string | null;
  lastTouchTeam: ArcadeTeamIndex | null;
  passFromId: string | null;
  passFromTeam: ArcadeTeamIndex | null;
  passTime: number;
  /** Intended receiver of the pass in flight; he runs to meet the ball. */
  passTargetId: string | null;
  timeSinceKick: number;
  shot: ArcadeShot | null;
}

export type ArcadePhase =
  | "playing"
  | "goal"
  | "setpiece"
  | "halftime"
  | "fulltime";

export type ArcadeSetPieceKind = "penalty" | "free-kick";
export type ArcadeSetPieceZone = 0 | 1 | 2;
export type ArcadeSetPieceOutcome = "goal" | "saved" | "missed";

/** Penalty or dangerous free kick waiting for the user's kick. */
export interface ArcadeSetPiece {
  kind: ArcadeSetPieceKind;
  /** Team that takes the kick. */
  team: ArcadeTeamIndex;
  takerId: string;
  x: number;
  y: number;
  chosenZone?: ArcadeSetPieceZone;
  keeperZone?: ArcadeSetPieceZone;
  outcome?: ArcadeSetPieceOutcome;
  outcomeText?: string;
}

export interface ArcadeGoalInfo {
  team: ArcadeTeamIndex;
  scorerName: string;
  assistName: string | null;
  minute: number;
}

export interface ArcadeGameState {
  setup: ArcadeMatchSetup;
  seed: string;
  rngState: number;
  half: 1 | 2;
  /** Match clock in minutes: 0..45 in the first half, 45..90 in the second. */
  clock: number;
  /** Real seconds of play. */
  time: number;
  halfRealSeconds: number;
  phase: ArcadePhase;
  phaseTimer: number;
  teams: [ArcadeTeamState, ArcadeTeamState];
  ball: ArcadeBallState;
  controlledId: string | null;
  userTeam: ArcadeTeamIndex;
  userTeamId: string;
  kickoffTeam: ArcadeTeamIndex;
  events: MatchEvent[];
  lastGoal: ArcadeGoalInfo | null;
  setPiece: ArcadeSetPiece | null;
  shootCharge: number;
  prevShootHeld: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Deterministic random number in [0, 1). Stored in the game state. */
function nextRandom(game: ArcadeGameState): number {
  let t = (game.rngState = (game.rngState + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function eventMinute(game: ArcadeGameState): number {
  return clamp(Math.ceil(game.clock), 1, 90);
}

function normalizeInput(dx: number, dy: number): { x: number; y: number } {
  const length = Math.hypot(dx, dy);
  if (length < 0.12) return { x: 0, y: 0 };
  if (length <= 1) return { x: dx, y: dy };
  return { x: dx / length, y: dy / length };
}

/** Direction in which a team attacks: +1 towards x=120, -1 towards x=0. */
export function attackDirection(game: ArcadeGameState, team: ArcadeTeamIndex): 1 | -1 {
  const homeDirection: 1 | -1 = game.half === 1 ? 1 : -1;
  return team === 0 ? homeDirection : (-homeDirection as 1 | -1);
}

/** Half-time hint: which way the user's team attacks after the swap. */
export function arcadeDirectionLabel(game: ArcadeGameState): string {
  const nextDirection = -attackDirection(game, game.userTeam) as 1 | -1;
  return nextDirection > 0
    ? "Nel secondo tempo si cambia campo: la tua squadra attacca da sinistra a destra."
    : "Nel secondo tempo si cambia campo: la tua squadra attacca da destra a sinistra.";
}

function homePosition(
  player: Pick<ArcadePlayerSetup, "slotX" | "slotY">,
  direction: 1 | -1,
): { x: number; y: number } {
  const depth = 6 + player.slotY * 108;
  const lateral = 4 + (direction > 0 ? player.slotX : 1 - player.slotX) * 72;
  return { x: direction > 0 ? depth : PITCH_LENGTH - depth, y: lateral };
}

function ownGoalX(game: ArcadeGameState, team: ArcadeTeamIndex): number {
  return attackDirection(game, team) > 0 ? 0 : PITCH_LENGTH;
}

function findPlayer(game: ArcadeGameState, playerId: string): ArcadePlayerState | null {
  for (const team of game.teams) {
    for (const player of team.players) {
      if (player.id === playerId) return player;
    }
  }
  return null;
}

function nearestOutfield(
  team: ArcadeTeamState,
  x: number,
  y: number,
): ArcadePlayerState | null {
  let best: ArcadePlayerState | null = null;
  let bestDistance = Infinity;
  for (const player of team.players) {
    if (player.sentOff || player.isGK) continue;
    const d = dist(player.x, player.y, x, y);
    if (d < bestDistance) {
      bestDistance = d;
      best = player;
    }
  }
  return best;
}

function nearestOpponentDistance(game: ArcadeGameState, player: ArcadePlayerState): number {
  const opponents = game.teams[player.team === 0 ? 1 : 0].players;
  let best = Infinity;
  for (const opponent of opponents) {
    if (opponent.sentOff) continue;
    const d = dist(player.x, player.y, opponent.x, opponent.y);
    if (d < best) best = d;
  }
  return best;
}

function releaseBall(game: ArcadeGameState): void {
  game.ball.ownerId = null;
  game.ball.ownerTeam = null;
}

function giveBall(game: ArcadeGameState, player: ArcadePlayerState): void {
  const ball = game.ball;
  ball.ownerId = player.id;
  ball.ownerTeam = player.team;
  ball.lastTouchId = player.id;
  ball.lastTouchTeam = player.team;
  ball.shot = null;
  ball.passTargetId = null;
  ball.timeSinceKick = 0;
}

function makeTeam(setup: ArcadeTeamSetup, index: ArcadeTeamIndex): ArcadeTeamState {
  return {
    index,
    clubId: setup.clubId,
    name: setup.name,
    abbreviation: setup.abbreviation,
    primaryColor: setup.primaryColor,
    secondaryColor: setup.secondaryColor,
    formation: setup.formation,
    mentality: setup.mentality,
    players: setup.players.map((player) => ({
      ...player,
      team: index,
      started: true,
      replacedAtMinute: null,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      stamina: 100,
      yellowCards: 0,
      sentOff: false,
      sentOffMinute: null,
      slideTimer: 0,
      slideDx: 0,
      slideDy: 0,
      slideAttempted: false,
      tackleCooldown: 0,
      controlCooldown: 0,
      protectTimer: 0,
      aiCooldown: 0,
      stats: {
        goals: 0,
        assists: 0,
        shots: 0,
        shotsOnTarget: 0,
        xg: 0,
        passesAttempted: 0,
        passesCompleted: 0,
        tackles: 0,
        interceptions: 0,
        fouls: 0,
        yellowCards: 0,
        redCards: 0,
        saves: 0,
      },
    })),
    bench: (setup.bench ?? []).map((player) => ({ ...player })),
    subbedOff: [],
    substitutionsLeft: 5,
    score: 0,
    possessionSeconds: 0,
    shots: 0,
    shotsOnTarget: 0,
    xg: 0,
    passesAttempted: 0,
    passesCompleted: 0,
    tackles: 0,
    interceptions: 0,
    fouls: 0,
    yellowCards: 0,
    redCards: 0,
    corners: 0,
    saves: 0,
  };
}

/** Put every player in formation and give the ball to the kickoff team. */
function setupKickoff(game: ArcadeGameState, kickoffTeam: ArcadeTeamIndex): void {
  for (const team of game.teams) {
    const direction = attackDirection(game, team.index);
    for (const player of team.players) {
      const position = homePosition(player, direction);
      player.x = position.x;
      player.y = position.y;
      player.vx = 0;
      player.vy = 0;
      player.slideTimer = 0;
      player.slideAttempted = false;
      player.tackleCooldown = 0;
      player.controlCooldown = 0;
      player.protectTimer = 0;
    }
  }
  const ball = game.ball;
  ball.x = PITCH_LENGTH / 2;
  ball.y = PITCH_WIDTH / 2;
  ball.vx = 0;
  ball.vy = 0;
  ball.shot = null;
  ball.timeSinceKick = 0;
  ball.passFromId = null;
  ball.passFromTeam = null;
  ball.passTime = 0;
  ball.passTargetId = null;

  const team = game.teams[kickoffTeam];
  const taker =
    [...team.players]
      .filter(
        (player) =>
          !player.sentOff &&
          !player.isGK &&
          player.slotY > 0.25 &&
          player.slotY < 0.85,
      )
      .sort(
        (a, b) =>
          Math.abs(a.slotY - 0.5) - Math.abs(b.slotY - 0.5) ||
          Math.abs(a.slotX - 0.5) - Math.abs(b.slotX - 0.5),
      )[0] ??
    team.players.find((player) => !player.sentOff && !player.isGK) ??
    null;
  if (taker) {
    taker.x = PITCH_LENGTH / 2 - attackDirection(game, kickoffTeam) * 1.5;
    taker.y = PITCH_WIDTH / 2 + (taker.slotX < 0.5 ? -1.5 : 1.5);
    giveBall(game, taker);
    taker.aiCooldown = 0.45;
    game.controlledId =
      kickoffTeam === game.userTeam ? taker.id : null;
  }
  game.kickoffTeam = kickoffTeam;
  game.shootCharge = 0;
}

export function createArcadeGame(setup: ArcadeMatchSetup): ArcadeGameState {
  const game: ArcadeGameState = {
    setup,
    seed: setup.seed,
    rngState: hashString(`${setup.seed}:${setup.fixtureId}`),
    half: 1,
    clock: 0,
    time: 0,
    halfRealSeconds: setup.halfRealSeconds ?? ARCADE_HALF_REAL_SECONDS,
    phase: "playing",
    phaseTimer: 0,
    teams: [makeTeam(setup.home, 0), makeTeam(setup.away, 1)],
    ball: {
      x: PITCH_LENGTH / 2,
      y: PITCH_WIDTH / 2,
      vx: 0,
      vy: 0,
      ownerId: null,
      ownerTeam: null,
      lastTouchId: null,
      lastTouchTeam: null,
      passFromId: null,
      passFromTeam: null,
      passTime: 0,
      passTargetId: null,
      timeSinceKick: 0,
      shot: null,
    },
    controlledId: null,
    userTeam: setup.userTeamIndex,
    userTeamId: setup.userTeamId,
    kickoffTeam: 0,
    events: [],
    lastGoal: null,
    setPiece: null,
    shootCharge: 0,
    prevShootHeld: false,
  };
  setupKickoff(game, 0);
  return game;
}

/** Change formation and/or mentality of a team during the match. */
export function applyArcadeTeamTactics(
  game: ArcadeGameState,
  teamIndex: ArcadeTeamIndex,
  tactics: { formation?: FormationName; mentality?: Mentality },
): void {
  const team = game.teams[teamIndex];
  if (tactics.mentality) team.mentality = tactics.mentality;
  if (tactics.formation && tactics.formation !== team.formation) {
    const slots = getFormationSlots(tactics.formation)
      .map((slot) => ({ x: slot.x, y: slot.y, isGK: slot.role === "GK" }))
      .sort(
        (a, b) => Number(b.isGK) - Number(a.isGK) || a.y - b.y || a.x - b.x,
      );
    const players = team.players
      .filter((player) => !player.sentOff)
      .sort(
        (a, b) =>
          Number(b.isGK) - Number(a.isGK) || a.slotY - b.slotY || a.slotX - b.slotX,
      );
    players.forEach((player, index) => {
      const slot = slots[index];
      if (!slot) return;
      player.slotX = slot.x;
      player.slotY = slot.y;
    });
    team.formation = tactics.formation;
  }
}

export const MAX_ARCADE_SUBSTITUTIONS = 5;

export interface ArcadeSubstitutionResult {
  ok: boolean;
  message: string;
}

/**
 * Replace a player on the pitch with a player of the bench. The new player
 * takes the position and the role of the player who leaves the pitch.
 */
export function substituteArcadePlayer(
  game: ArcadeGameState,
  teamIndex: ArcadeTeamIndex,
  outId: string,
  inId: string,
): ArcadeSubstitutionResult {
  if (game.phase === "fulltime") {
    return { ok: false, message: "La partita è finita." };
  }
  const team = game.teams[teamIndex];
  if (team.substitutionsLeft <= 0) {
    return { ok: false, message: "Hai già usato tutte le sostituzioni." };
  }
  const index = team.players.findIndex((player) => player.id === outId);
  if (index < 0) {
    return { ok: false, message: "Giocatore in campo non trovato." };
  }
  const benchIndex = team.bench.findIndex((player) => player.id === inId);
  if (benchIndex < 0) {
    return { ok: false, message: "Giocatore non disponibile in panchina." };
  }
  const outgoing = team.players[index];
  if (outgoing.sentOff) {
    return { ok: false, message: "Il giocatore è stato espulso." };
  }
  const incomingSetup = team.bench[benchIndex];
  const incoming: ArcadePlayerState = {
    ...incomingSetup,
    role: outgoing.role,
    isGK: outgoing.isGK,
    slotX: outgoing.slotX,
    slotY: outgoing.slotY,
    team: teamIndex,
    started: false,
    replacedAtMinute: null,
    x: outgoing.x,
    y: outgoing.y,
    vx: 0,
    vy: 0,
    stamina: 100,
    yellowCards: 0,
    sentOff: false,
    sentOffMinute: null,
    slideTimer: 0,
    slideDx: 0,
    slideDy: 0,
    slideAttempted: false,
    tackleCooldown: 0,
    controlCooldown: 0,
    protectTimer: 0,
    aiCooldown: 0,
    stats: {
      goals: 0,
      assists: 0,
      shots: 0,
      shotsOnTarget: 0,
      xg: 0,
      passesAttempted: 0,
      passesCompleted: 0,
      tackles: 0,
      interceptions: 0,
      fouls: 0,
      yellowCards: 0,
      redCards: 0,
      saves: 0,
    },
  };
  outgoing.replacedAtMinute = eventMinute(game);
  team.subbedOff.push(outgoing);
  team.players[index] = incoming;
  team.bench.splice(benchIndex, 1);
  team.substitutionsLeft -= 1;
  const ball = game.ball;
  if (ball.ownerId === outId) giveBall(game, incoming);
  if (ball.passTargetId === outId) ball.passTargetId = null;
  if (ball.lastTouchId === outId) ball.lastTouchId = incoming.id;
  if (game.controlledId === outId) {
    game.controlledId = teamIndex === game.userTeam ? incoming.id : null;
  }
  game.events.push({
    minute: eventMinute(game),
    extraMinute: 0,
    type: "substitution",
    teamId: team.clubId,
    playerId: outId,
    secondaryPlayerId: inId,
  });
  return {
    ok: true,
    message: `${incoming.name} entra per ${outgoing.name}.`,
  };
}

/** Start the second half: teams swap ends and the away team kicks off. */
export function startSecondHalf(game: ArcadeGameState): void {
  if (game.phase !== "halftime") return;
  game.half = 2;
  game.clock = 45;
  game.phase = "playing";
  game.phaseTimer = 0;
  game.lastGoal = null;
  setupKickoff(game, 1);
}

function updateControlled(game: ArcadeGameState): void {
  const ball = game.ball;
  const owner = ball.ownerId ? findPlayer(game, ball.ownerId) : null;
  const userTeam = game.teams[game.userTeam];
  const current = game.controlledId ? findPlayer(game, game.controlledId) : null;

  if (owner && owner.team === game.userTeam && !owner.isGK && !owner.sentOff) {
    game.controlledId = owner.id;
    return;
  }

  let desired: ArcadePlayerState | null = null;
  let bestDistance = Infinity;
  for (const player of userTeam.players) {
    if (player.sentOff || player.isGK) continue;
    const d = dist(ball.x, ball.y, player.x, player.y);
    if (d < bestDistance) {
      bestDistance = d;
      desired = player;
    }
  }
  if (!desired) {
    game.controlledId = null;
    return;
  }
  if (
    !current ||
    current.sentOff ||
    current.team !== game.userTeam ||
    current.isGK
  ) {
    game.controlledId = desired.id;
    return;
  }
  if (owner && owner.team === game.userTeam) {
    // The user's goalkeeper has the ball: keep the current outfield player.
    return;
  }
  const currentDistance = dist(ball.x, ball.y, current.x, current.y);
  if (desired.id !== current.id && bestDistance + 1.2 < currentDistance) {
    game.controlledId = desired.id;
  }
}

function nearestTeamToBall(game: ArcadeGameState): ArcadeTeamIndex | null {
  let bestTeam: ArcadeTeamIndex | null = null;
  let bestDistance = Infinity;
  for (const team of game.teams) {
    for (const player of team.players) {
      if (player.sentOff) continue;
      const d = dist(game.ball.x, game.ball.y, player.x, player.y);
      if (d < bestDistance) {
        bestDistance = d;
        bestTeam = team.index;
      }
    }
  }
  return bestTeam;
}

function estimateXg(distanceToGoal: number, lateralDistance: number): number {
  const angle = Math.max(0.05, 1 - Math.abs(lateralDistance) / 46);
  return clamp(0.32 * Math.exp(-distanceToGoal / 14) * angle, 0.02, 0.7);
}

function pickPassTarget(
  game: ArcadeGameState,
  passer: ArcadePlayerState,
  aimX: number,
  aimY: number,
  longBall: boolean,
): ArcadePlayerState | null {
  const direction = attackDirection(game, passer.team);
  const magnitude = Math.hypot(aimX, aimY);
  const aim =
    magnitude < 0.15
      ? { x: direction, y: 0 }
      : { x: aimX / magnitude, y: aimY / magnitude };
  const opponents = game.teams[passer.team === 0 ? 1 : 0].players;
  let best: ArcadePlayerState | null = null;
  let bestScore = -Infinity;

  for (const mate of game.teams[passer.team].players) {
    if (mate.id === passer.id || mate.sentOff) continue;
    const dx = mate.x - passer.x;
    const dy = mate.y - passer.y;
    const d = Math.hypot(dx, dy);
    if (d < 4 || d > 58) continue;
    if (mate.isGK && (passer.isGK || d > 30)) continue;
    const ux = dx / d;
    const uy = dy / d;
    const alignment = ux * aim.x + uy * aim.y;
    if (!passer.isGK && alignment < -0.15 && d > 18) continue;
    const forward = (dx * direction) / 58;
    let nearestOpponent = Infinity;
    for (const opponent of opponents) {
      if (opponent.sentOff) continue;
      const od = dist(mate.x, mate.y, opponent.x, opponent.y);
      if (od < nearestOpponent) nearestOpponent = od;
    }
    const openness = clamp(nearestOpponent / 14, 0, 1);
    const distancePenalty = passer.isGK
      ? clamp(d / 45, 0, 1) * 0.4
      : clamp(Math.abs(d - 22) / 26, 0, 1) * 0.35;
    const score =
      alignment * 1.6 +
      openness * 1.2 +
      forward * (longBall ? 1.4 : 0.6) -
      distancePenalty +
      nextRandom(game) * 0.35;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

function kickBall(
  game: ArcadeGameState,
  kicker: ArcadePlayerState,
  targetX: number,
  targetY: number,
  speed: number,
): void {
  const ball = game.ball;
  let dx = targetX - ball.x;
  let dy = targetY - ball.y;
  const length = Math.hypot(dx, dy) || 1;
  dx /= length;
  dy /= length;
  releaseBall(game);
  ball.vx = dx * speed;
  ball.vy = dy * speed;
  ball.lastTouchId = kicker.id;
  ball.lastTouchTeam = kicker.team;
  ball.passFromId = kicker.id;
  ball.passFromTeam = kicker.team;
  ball.passTime = game.time;
  ball.passTargetId = null;
  ball.timeSinceKick = 0;
  ball.shot = null;
  kicker.controlCooldown = 0.25;
}

function performPass(
  game: ArcadeGameState,
  passer: ArcadePlayerState,
  aimX: number,
  aimY: number,
  longBall = false,
): boolean {
  const target = pickPassTarget(game, passer, aimX, aimY, longBall);
  if (!target) {
    const direction = attackDirection(game, passer.team);
    kickBall(
      game,
      passer,
      passer.x + direction * 20,
      passer.y + (nextRandom(game) - 0.5) * 10,
      21,
    );
    return false;
  }
  const dx = target.x - passer.x;
  const dy = target.y - passer.y;
  const distance = Math.hypot(dx, dy);
  const speed = clamp(18 + distance * 1.0, 21, 36);
  const flight = distance / Math.max(8, speed);
  const targetX = target.x + target.vx * flight * 0.75;
  const targetY = target.y + target.vy * flight * 0.75;
  const accuracy = clamp((passer.pass + passer.dribbling) / 40, 0.2, 1);
  const errorAngle =
    (nextRandom(game) * 2 - 1) *
    (1 - accuracy) *
    clamp(distance / 30, 0.4, 1.4) *
    0.22;
  const angle =
    Math.atan2(targetY - game.ball.y, targetX - game.ball.x) + errorAngle;
  releaseBall(game);
  game.ball.vx = Math.cos(angle) * speed;
  game.ball.vy = Math.sin(angle) * speed;
  game.ball.lastTouchId = passer.id;
  game.ball.lastTouchTeam = passer.team;
  game.ball.passFromId = passer.id;
  game.ball.passFromTeam = passer.team;
  game.ball.passTime = game.time;
  game.ball.passTargetId = target.id;
  game.ball.timeSinceKick = 0;
  game.ball.shot = null;
  passer.controlCooldown = 0.25;
  passer.stats.passesAttempted += 1;
  game.teams[passer.team].passesAttempted += 1;
  return true;
}

function performShot(
  game: ArcadeGameState,
  shooter: ArcadePlayerState,
  aimY: number,
  power: number,
): void {
  const direction = attackDirection(game, shooter.team);
  const goalX = direction > 0 ? PITCH_LENGTH : 0;
  const goalCenterY = PITCH_WIDTH / 2;
  const ball = game.ball;
  const distanceToGoal = Math.hypot(goalX - ball.x, goalCenterY - ball.y);
  const aim = clamp(aimY, -1, 1) * 8.5;
  const accuracyError =
    clamp(1 - shooter.shot / 30, 0.2, 0.9) *
    clamp(distanceToGoal / 26, 0.5, 1.5) *
    9;
  const targetY = clamp(
    goalCenterY + aim + (nextRandom(game) * 2 - 1) * accuracyError,
    10,
    70,
  );
  let dx = goalX + direction * 2 - ball.x;
  let dy = targetY - ball.y;
  const length = Math.hypot(dx, dy) || 1;
  dx /= length;
  dy /= length;
  const speed = clamp(29 + 13 * clamp(power, 0, 1), 28, 44);
  releaseBall(game);
  ball.vx = dx * speed;
  ball.vy = dy * speed;
  const xg = estimateXg(distanceToGoal, Math.abs(ball.y - goalCenterY));
  const situation: ShotSituation = distanceToGoal > 22 ? "longShot" : "openPlay";
  shooter.stats.shots += 1;
  shooter.stats.xg += xg;
  const team = game.teams[shooter.team];
  team.shots += 1;
  team.xg += xg;
  ball.shot = { team: shooter.team, playerId: shooter.id, xg, situation };
  ball.lastTouchId = shooter.id;
  ball.lastTouchTeam = shooter.team;
  ball.passTargetId = null;
  ball.timeSinceKick = 0;
  shooter.controlCooldown = 0.35;
}

function aiPass(game: ArcadeGameState, player: ArcadePlayerState, longBall: boolean): void {
  const direction = attackDirection(game, player.team);
  performPass(game, player, direction, 0, longBall);
}

function aiCarrier(
  game: ArcadeGameState,
  player: ArcadePlayerState,
  direction: 1 | -1,
): { vx: number; vy: number } {
  if (player.aiCooldown <= 0) {
    player.aiCooldown = 0.22 + nextRandom(game) * 0.18;
    const goalX = direction > 0 ? PITCH_LENGTH : 0;
    const goalCenterY = PITCH_WIDTH / 2;
    const distanceToGoal = Math.hypot(goalX - player.x, goalCenterY - player.y);
    const nearestOpponent = nearestOpponentDistance(game, player);
    if (
      distanceToGoal < 32 &&
      Math.abs(player.y - goalCenterY) < 30 &&
      nextRandom(game) < 0.45 + player.shot * 0.02
    ) {
      const aimY = (player.y < goalCenterY ? 1 : -1) * (0.25 + nextRandom(game) * 0.5);
      performShot(game, player, aimY, 0.55 + nextRandom(game) * 0.45);
      return { vx: 0, vy: 0 };
    }
    const passChance = nearestOpponent < 5.5 ? 0.82 : 0.36;
    if (nextRandom(game) < passChance) {
      const before = game.ball.ownerId;
      aiPass(game, player, false);
      if (before && game.ball.ownerId === null) return { vx: 0, vy: 0 };
    }
  }

  const goalX = direction > 0 ? PITCH_LENGTH : 0;
  let targetX = goalX - player.x;
  let targetY =
    PITCH_WIDTH / 2 + (player.y - PITCH_WIDTH / 2) * 0.35 - player.y;
  for (const opponent of game.teams[player.team === 0 ? 1 : 0].players) {
    if (opponent.sentOff) continue;
    const dx = player.x - opponent.x;
    const dy = player.y - opponent.y;
    const d = Math.hypot(dx, dy);
    if (d > 0.01 && d < 8) {
      const weight = ((8 - d) / 8) * 9.6;
      targetX += (dx / d) * weight;
      targetY += (dy / d) * weight;
    }
  }
  if (player.y < 8) targetY += 3;
  if (player.y > PITCH_WIDTH - 8) targetY -= 3;
  const length = Math.hypot(targetX, targetY) || 1;
  const speed = player.speed * 1.34 * (0.88 + 0.12 * (player.stamina / 100));
  return {
    vx: (targetX / length) * speed,
    vy: (targetY / length) * speed,
  };
}

function aiOutfield(
  game: ArcadeGameState,
  player: ArcadePlayerState,
  team: ArcadeTeamState,
  owner: ArcadePlayerState | null,
  direction: 1 | -1,
  isChaser: boolean,
): { vx: number; vy: number } {
  const ball = game.ball;
  if (owner === null && ball.passTargetId === player.id) {
    // Run to meet the pass.
    const meetX = clamp(ball.x + ball.vx * 0.32, 2, PITCH_LENGTH - 2);
    const meetY = clamp(ball.y + ball.vy * 0.32, 2, PITCH_WIDTH - 2);
    const dx = meetX - player.x;
    const dy = meetY - player.y;
    const d = Math.hypot(dx, dy);
    if (d > 0.3) {
      const speed =
        player.speed * 1.42 * (0.88 + 0.12 * (player.stamina / 100));
      return { vx: (dx / d) * speed, vy: (dy / d) * speed };
    }
  }
  const home = homePosition(player, direction);
  const teamHasBall = owner !== null && owner.team === team.index;
  const opponentHasBall = owner !== null && owner.team !== team.index;
  const loose = owner === null;

  const offsetX = clamp(
    (ball.x - PITCH_LENGTH / 2) * (teamHasBall ? 0.5 : 0.46),
    -30,
    28,
  );
  const offsetY = clamp((ball.y - PITCH_WIDTH / 2) * 0.32, -10, 10);
  let targetX = home.x + offsetX;
  let targetY = home.y + offsetY;

  const mentalityPush =
    team.mentality === "veryAttacking"
      ? 10
      : team.mentality === "attacking"
        ? 6
        : team.mentality === "defensive"
          ? -5
          : team.mentality === "veryDefensive"
            ? -9
            : 0;

  if (teamHasBall) {
    targetX += mentalityPush;
    if (player.slotY > 0.55) targetX += direction * 11;
    else if (player.slotY > 0.3) targetX += direction * 5;
    targetY += (home.y - targetY) * 0.25;
  } else if (opponentHasBall) {
    const pull =
      team.mentality === "defensive" || team.mentality === "veryDefensive" ? 3 : 0;
    targetX -= direction * ((player.slotY > 0.6 ? 2 : 4) + pull);
  }

  if (isChaser && (opponentHasBall || loose)) {
    const lead = loose ? 0.34 : 0.24;
    targetX = ball.x + ball.vx * lead;
    targetY = ball.y + ball.vy * lead;
  }

  targetX = clamp(targetX, 2, PITCH_LENGTH - 2);
  targetY = clamp(targetY, 2, PITCH_WIDTH - 2);
  const dx = targetX - player.x;
  const dy = targetY - player.y;
  const d = Math.hypot(dx, dy);
  if (d < 0.4) return { vx: 0, vy: 0 };
  const sprint = d > 9 || (isChaser && (opponentHasBall || loose));
  const speed =
    player.speed * (sprint ? 1.38 : 1) * (0.88 + 0.12 * (player.stamina / 100));
  return { vx: (dx / d) * speed, vy: (dy / d) * speed };
}

function aiGoalkeeper(
  game: ArcadeGameState,
  player: ArcadePlayerState,
  direction: 1 | -1,
): { vx: number; vy: number } {
  const ball = game.ball;
  const ownGoal = direction > 0 ? 0 : PITCH_LENGTH;
  const ballInOwnHalf =
    direction > 0 ? ball.x < PITCH_LENGTH / 2 : ball.x > PITCH_LENGTH / 2;
  const advance = ballInOwnHalf ? 3.2 : 5.5;
  const targetX = ownGoal + direction * advance;
  const targetY = clamp(
    PITCH_WIDTH / 2 +
      (ball.y - PITCH_WIDTH / 2) * 0.6 +
      ball.vy * 0.12,
    GOAL_Y_MIN + 1.1,
    GOAL_Y_MAX - 1.1,
  );
  const dx = targetX - player.x;
  const dy = targetY - player.y;
  const d = Math.hypot(dx, dy);
  if (d < 0.2) return { vx: 0, vy: 0 };
  const speed = Math.min(10, 6.8 + player.reflexes * 0.11);
  return { vx: (dx / d) * speed, vy: (dy / d) * speed };
}

function startSlideTowards(
  player: ArcadePlayerState,
  targetX: number,
  targetY: number,
): void {
  const dx = targetX - player.x;
  const dy = targetY - player.y;
  const length = Math.hypot(dx, dy) || 1;
  player.slideTimer = 0.36;
  player.slideDx = dx / length;
  player.slideDy = dy / length;
  player.tackleCooldown = 0.7;
  player.slideAttempted = false;
}

function startSlide(
  game: ArcadeGameState,
  player: ArcadePlayerState,
  dx: number,
  dy: number,
): void {
  let sx = dx;
  let sy = dy;
  const magnitude = Math.hypot(sx, sy);
  if (magnitude < 0.15) {
    const facing = Math.hypot(player.vx, player.vy) > 1.2;
    if (facing) {
      sx = player.vx;
      sy = player.vy;
    } else {
      sx = attackDirection(game, player.team);
      sy = 0;
    }
  }
  const length = Math.hypot(sx, sy) || 1;
  player.slideTimer = 0.36;
  player.slideDx = sx / length;
  player.slideDy = sy / length;
  player.tackleCooldown = 0.7;
  player.slideAttempted = false;
}

function bookPlayer(game: ArcadeGameState, player: ArcadePlayerState): void {
  const team = game.teams[player.team];
  const minute = eventMinute(game);
  if (player.yellowCards >= 1) {
    player.yellowCards += 1;
    player.stats.yellowCards += 1;
    player.stats.redCards += 1;
    player.sentOff = true;
    player.sentOffMinute = minute;
    team.yellowCards += 1;
    team.redCards += 1;
    game.events.push({
      minute,
      extraMinute: 0,
      type: "secondYellow",
      teamId: team.clubId,
      playerId: player.id,
    });
    if (game.controlledId === player.id) game.controlledId = null;
    if (game.ball.ownerId === player.id) releaseBall(game);
    return;
  }
  player.yellowCards += 1;
  player.stats.yellowCards += 1;
  team.yellowCards += 1;
  game.events.push({
    minute,
    extraMinute: 0,
    type: "yellowCard",
    teamId: team.clubId,
    playerId: player.id,
  });
}

function keeperGuessZone(game: ArcadeGameState): ArcadeSetPieceZone {
  const roll = nextRandom(game);
  if (roll < 0.4) return 0;
  if (roll < 0.55) return 1;
  return 2;
}

/** Place the ball with the defending goalkeeper and resume open play. */
function restartAfterSetPiece(
  game: ArcadeGameState,
  defendingTeam: ArcadeTeamIndex,
): void {
  game.setPiece = null;
  game.phase = "playing";
  game.phaseTimer = 0;
  game.controlledId = null;
  const team = game.teams[defendingTeam];
  const keeper =
    team.players.find((player) => player.isGK && !player.sentOff) ??
    nearestOutfield(team, ownGoalX(game, defendingTeam), PITCH_WIDTH / 2);
  if (keeper) {
    placeBallForPlayer(
      game,
      keeper,
      ownGoalX(game, defendingTeam) +
        attackDirection(game, defendingTeam) * 5.5,
      PITCH_WIDTH / 2,
    );
  }
}

/** Give the goal of a converted penalty or free kick to the taker's team. */
function awardSetPieceGoal(game: ArcadeGameState): void {
  const setPiece = game.setPiece;
  if (!setPiece) return;
  const team = game.teams[setPiece.team];
  const defending: ArcadeTeamIndex = setPiece.team === 0 ? 1 : 0;
  const taker = findPlayer(game, setPiece.takerId);
  const minute = eventMinute(game);
  const xg = setPiece.kind === "penalty" ? 0.76 : 0.12;
  team.score += 1;
  team.shots += 1;
  team.shotsOnTarget += 1;
  team.xg += xg;
  if (taker) {
    taker.stats.goals += 1;
    taker.stats.shotsOnTarget += 1;
    taker.stats.xg += xg;
  }
  game.events.push({
    minute,
    extraMinute: 0,
    type: "goal",
    teamId: team.clubId,
    ...(taker ? { playerId: taker.id } : {}),
    xg: Math.round(xg * 100) / 100,
    situation: setPiece.kind === "penalty" ? "penalty" : "freeKick",
  });
  game.lastGoal = {
    team: setPiece.team,
    scorerName: taker?.name ?? "Sconosciuto",
    assistName: null,
    minute,
  };
  game.setPiece = null;
  game.phase = "goal";
  game.phaseTimer = 1.3;
  game.kickoffTeam = defending;
  game.controlledId = null;
  game.shootCharge = 0;
  releaseBall(game);
  game.ball.vx = 0;
  game.ball.vy = 0;
  game.ball.shot = null;
}

/** Automatic resolution of a set piece taken by an AI team. */
function resolveAiSetPiece(
  game: ArcadeGameState,
  kind: ArcadeSetPieceKind,
  taker: ArcadePlayerState,
  defendingTeam: ArcadeTeamIndex,
): void {
  const goalChance =
    kind === "penalty"
      ? clamp(0.72 + (taker.shot - 12) * 0.015, 0.5, 0.9)
      : clamp(0.08 + (taker.shot - 12) * 0.012, 0.03, 0.25);
  const roll = nextRandom(game);
  if (roll < goalChance) {
    game.setPiece = {
      kind,
      team: taker.team,
      takerId: taker.id,
      x: game.ball.x,
      y: game.ball.y,
      outcome: "goal",
    };
    awardSetPieceGoal(game);
    return;
  }
  taker.stats.shots += 1;
  if (roll < goalChance + (1 - goalChance) * 0.7) {
    taker.stats.shotsOnTarget += 1;
    game.teams[defendingTeam].saves += 1;
  }
  restartAfterSetPiece(game, defendingTeam);
}

/**
 * The user chooses the corner of the goal for a penalty or a dangerous free
 * kick (0 = left, 1 = centre, 2 = right). The keeper guesses a zone.
 */
export function resolveArcadeSetPiece(
  game: ArcadeGameState,
  zone: ArcadeSetPieceZone,
): void {
  const setPiece = game.setPiece;
  if (!setPiece || game.phase !== "setpiece" || setPiece.outcome) return;
  const taker = findPlayer(game, setPiece.takerId);
  const defending: ArcadeTeamIndex = setPiece.team === 0 ? 1 : 0;
  const keeperZone = keeperGuessZone(game);
  const chosen: ArcadeSetPieceZone =
    zone === 0 || zone === 1 || zone === 2 ? zone : 1;
  let outcome: ArcadeSetPieceOutcome;
  if (setPiece.kind === "penalty") {
    if (chosen === keeperZone) {
      outcome = nextRandom(game) < 0.75 ? "saved" : "goal";
    } else {
      outcome = nextRandom(game) < 0.1 ? "missed" : "goal";
    }
  } else if (chosen === keeperZone) {
    outcome = nextRandom(game) < 0.8 ? "saved" : "goal";
  } else {
    const roll = nextRandom(game);
    outcome = roll < 0.55 ? "goal" : roll < 0.8 ? "saved" : "missed";
  }
  setPiece.chosenZone = chosen;
  setPiece.keeperZone = keeperZone;
  setPiece.outcome = outcome;
  setPiece.outcomeText =
    outcome === "goal"
      ? "Gol!"
      : outcome === "saved"
        ? "Parato dal portiere!"
        : "Fuori di poco!";
  if (taker) {
    taker.stats.shots += 1;
    taker.stats.xg += setPiece.kind === "penalty" ? 0.76 : 0.12;
    if (outcome !== "missed") taker.stats.shotsOnTarget += 1;
  }
  if (outcome === "saved") game.teams[defending].saves += 1;
  game.phaseTimer = 1.1;
}

function attemptTackle(
  game: ArcadeGameState,
  tackler: ArcadePlayerState,
  owner: ArcadePlayerState,
): void {
  if (tackler.sentOff || owner.sentOff || owner.protectTimer > 0) return;
  if (dist(tackler.x, tackler.y, owner.x, owner.y) > 2.9) return;
  tackler.stats.tackles += 1;
  game.teams[tackler.team].tackles += 1;
  const successChance = clamp(
    0.5 + (tackler.tackle - owner.dribbling) * 0.025,
    0.25,
    0.8,
  );
  if (nextRandom(game) < successChance) {
    const angle =
      Math.atan2(owner.y - tackler.y, owner.x - tackler.x) +
      (nextRandom(game) - 0.5) * 1.4;
    const speed = 9 + nextRandom(game) * 7;
    releaseBall(game);
    game.ball.vx = Math.cos(angle) * speed;
    game.ball.vy = Math.sin(angle) * speed;
    game.ball.lastTouchId = tackler.id;
    game.ball.lastTouchTeam = tackler.team;
    game.ball.shot = null;
    game.ball.passFromId = null;
    game.ball.passFromTeam = null;
    game.ball.passTargetId = null;
    owner.controlCooldown = 0.45;
    tackler.controlCooldown = 0.15;
    return;
  }
  // Foul: free kick for the team in possession.
  const team = game.teams[tackler.team];
  team.fouls += 1;
  tackler.stats.fouls += 1;
  tackler.slideTimer = 0;
  tackler.controlCooldown = 0.8;
  if (nextRandom(game) < 0.3) bookPlayer(game, tackler);
  if (owner.sentOff) return;
  owner.x = clamp(owner.x, 1.4, PITCH_LENGTH - 1.4);
  owner.y = clamp(owner.y, 1.4, PITCH_WIDTH - 1.4);
  const direction = attackDirection(game, owner.team);
  const goalX = direction > 0 ? PITCH_LENGTH : 0;
  const distanceToGoal = Math.abs(goalX - owner.x);
  const central = Math.abs(owner.y - PITCH_WIDTH / 2);
  const isPenalty = distanceToGoal <= 16.5 && central <= 20.16;
  const isDangerFreeKick =
    !isPenalty && distanceToGoal <= 28 && central <= 14;
  if (isPenalty || isDangerFreeKick) {
    const kind: ArcadeSetPieceKind = isPenalty ? "penalty" : "free-kick";
    game.ball.x = owner.x;
    game.ball.y = owner.y;
    game.ball.vx = 0;
    game.ball.vy = 0;
    game.ball.shot = null;
    if (owner.team !== game.userTeam) {
      // The AI team takes the set piece automatically.
      releaseBall(game);
      resolveAiSetPiece(game, kind, owner, tackler.team);
      return;
    }
    game.phase = "setpiece";
    game.setPiece = {
      kind,
      team: owner.team,
      takerId: owner.id,
      x: owner.x,
      y: owner.y,
    };
    game.phaseTimer = 0;
    game.controlledId = null;
    game.shootCharge = 0;
    releaseBall(game);
    return;
  }
  owner.protectTimer = 1.0;
  game.ball.x = owner.x + direction * 1.2;
  game.ball.y = owner.y;
  game.ball.vx = 0;
  game.ball.vy = 0;
  giveBall(game, owner);
}

function placeBallForPlayer(
  game: ArcadeGameState,
  player: ArcadePlayerState,
  x: number,
  y: number,
): void {
  const px = clamp(x - 0.4, 1.5, PITCH_LENGTH - 1.5);
  const py = clamp(y, 1.5, PITCH_WIDTH - 1.5);
  player.x = px;
  player.y = py;
  player.vx = 0;
  player.vy = 0;
  const ball = game.ball;
  ball.x = px + 0.4;
  ball.y = py;
  ball.vx = 0;
  ball.vy = 0;
  ball.shot = null;
  ball.timeSinceKick = 0;
  ball.passFromId = null;
  ball.passFromTeam = null;
  giveBall(game, player);
  player.protectTimer = 0.35;
}

function attackingTeamAtLine(game: ArcadeGameState, xLine: number): ArcadeTeamIndex {
  const toward = xLine >= PITCH_LENGTH / 2 ? 1 : -1;
  return attackDirection(game, 0) === toward ? 0 : 1;
}

function scoreGoal(game: ArcadeGameState, xLine: number): void {
  const scoringIndex = attackingTeamAtLine(game, xLine);
  const team = game.teams[scoringIndex];
  const shot = game.ball.shot;
  let scorer: ArcadePlayerState | null = null;
  if (shot && shot.team === scoringIndex) {
    scorer = findPlayer(game, shot.playerId);
  }
  if (
    !scorer &&
    game.ball.lastTouchTeam === scoringIndex &&
    game.ball.lastTouchId
  ) {
    scorer = findPlayer(game, game.ball.lastTouchId);
  }
  if (!scorer) {
    scorer = nearestOutfield(team, game.ball.x, game.ball.y);
  }
  let assist: ArcadePlayerState | null = null;
  if (
    game.ball.passFromTeam === scoringIndex &&
    game.ball.passFromId &&
    game.time - game.ball.passTime <= 6
  ) {
    const candidate = findPlayer(game, game.ball.passFromId);
    if (candidate && (!scorer || candidate.id !== scorer.id)) assist = candidate;
  }

  team.score += 1;
  if (shot && shot.team === scoringIndex) {
    team.shotsOnTarget += 1;
    if (scorer) scorer.stats.shotsOnTarget += 1;
  }
  if (scorer) scorer.stats.goals += 1;
  if (assist) assist.stats.assists += 1;
  const minute = eventMinute(game);
  game.events.push({
    minute,
    extraMinute: 0,
    type: "goal",
    teamId: team.clubId,
    ...(scorer ? { playerId: scorer.id } : {}),
    ...(assist ? { secondaryPlayerId: assist.id } : {}),
    ...(shot ? { xg: Math.round(shot.xg * 100) / 100 } : {}),
    situation: shot?.situation ?? "openPlay",
  });
  game.lastGoal = {
    team: scoringIndex,
    scorerName: scorer?.name ?? "Sconosciuto",
    assistName: assist?.name ?? null,
    minute,
  };
  game.phase = "goal";
  game.phaseTimer = 1.3;
  game.kickoffTeam = scoringIndex === 0 ? 1 : 0;
  game.controlledId = null;
  game.shootCharge = 0;
  releaseBall(game);
  game.ball.vx *= 0.25;
  game.ball.vy *= 0.25;
  game.ball.shot = null;
  game.ball.passFromId = null;
  game.ball.passFromTeam = null;
  game.ball.passTargetId = null;
  game.ball.x = clamp(game.ball.x, -2.5, PITCH_LENGTH + 2.5);
}

function checkBoundaries(
  game: ArcadeGameState,
  previousX: number,
  previousY: number,
): void {
  if (game.phase !== "playing") return;
  const ball = game.ball;

  if (ball.x < 0 || ball.x > PITCH_LENGTH) {
    const xLine = ball.x < 0 ? 0 : PITCH_LENGTH;
    const span = ball.x - previousX;
    const t = span === 0 ? 0.5 : clamp((xLine - previousX) / span, 0, 1);
    const yAtLine = previousY + (ball.y - previousY) * t;
    if (yAtLine >= GOAL_Y_MIN && yAtLine <= GOAL_Y_MAX) {
      scoreGoal(game, xLine);
      return;
    }
    const attacking = attackingTeamAtLine(game, xLine);
    const defending: ArcadeTeamIndex = attacking === 0 ? 1 : 0;
    if (ball.lastTouchTeam === attacking) {
      // Goal kick.
      const team = game.teams[defending];
      const keeper =
        team.players.find((player) => player.isGK && !player.sentOff) ??
        nearestOutfield(team, ownGoalX(game, defending), PITCH_WIDTH / 2);
      if (keeper) placeBallForPlayer(game, keeper, ownGoalX(game, defending) + attackDirection(game, defending) * 5.5, PITCH_WIDTH / 2);
      return;
    }
    // Corner for the attacking team.
    game.teams[attacking].corners += 1;
    const cornerY = yAtLine < PITCH_WIDTH / 2 ? 0.9 : PITCH_WIDTH - 0.9;
    const cornerX = xLine === 0 ? 0.9 : PITCH_LENGTH - 0.9;
    const taker = nearestOutfield(game.teams[attacking], cornerX, cornerY);
    if (taker) placeBallForPlayer(game, taker, cornerX, cornerY);
    return;
  }

  if (ball.y < 0 || ball.y > PITCH_WIDTH) {
    const yLine = ball.y < 0 ? 0 : PITCH_WIDTH;
    const span = ball.y - previousY;
    const t = span === 0 ? 0.5 : clamp((yLine - previousY) / span, 0, 1);
    const xAtLine = clamp(previousX + (ball.x - previousX) * t, 2, PITCH_LENGTH - 2);
    const lastTeam = ball.lastTouchTeam;
    const throwingTeam: ArcadeTeamIndex =
      lastTeam === null ? 0 : lastTeam === 0 ? 1 : 0;
    const placedY = yLine === 0 ? 0.9 : PITCH_WIDTH - 0.9;
    const taker = nearestOutfield(game.teams[throwingTeam], xAtLine, placedY);
    if (taker) placeBallForPlayer(game, taker, xAtLine, placedY);
  }
}

function separatePlayers(game: ArcadeGameState): void {
  const players: ArcadePlayerState[] = [];
  for (const team of game.teams) {
    for (const player of team.players) {
      if (!player.sentOff) players.push(player);
    }
  }
  const minimum = 2.7;
  for (let i = 0; i < players.length; i += 1) {
    for (let j = i + 1; j < players.length; j += 1) {
      const a = players[i];
      const b = players[j];
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let d = Math.hypot(dx, dy);
      if (d >= minimum) continue;
      if (d < 0.01) {
        dx = 0.01;
        dy = 0;
        d = 0.01;
      }
      const push = (minimum - d) * 0.5;
      const nx = dx / d;
      const ny = dy / d;
      a.x = clamp(a.x - nx * push, 1.4, PITCH_LENGTH - 1.4);
      a.y = clamp(a.y - ny * push, 1.4, PITCH_WIDTH - 1.4);
      b.x = clamp(b.x + nx * push, 1.4, PITCH_LENGTH - 1.4);
      b.y = clamp(b.y + ny * push, 1.4, PITCH_WIDTH - 1.4);
    }
  }
}

function stepOnce(game: ArcadeGameState, input: ArcadeInput, dt: number): void {
  if (game.phase === "halftime" || game.phase === "fulltime") return;
  if (game.phase === "setpiece") {
    const setPiece = game.setPiece;
    if (!setPiece || !setPiece.outcome) return;
    game.phaseTimer -= dt;
    if (game.phaseTimer > 0) return;
    if (setPiece.outcome === "goal") {
      awardSetPieceGoal(game);
    } else {
      restartAfterSetPiece(game, setPiece.team === 0 ? 1 : 0);
    }
    return;
  }
  if (game.phase === "goal") {
    game.phaseTimer -= dt;
    if (game.phaseTimer <= 0) {
      game.phase = "playing";
      game.lastGoal = null;
      setupKickoff(game, game.kickoffTeam);
    }
    return;
  }

  game.clock += dt * (45 / game.halfRealSeconds);
  game.time += dt;
  if (game.half === 1 && game.clock >= 45) {
    game.clock = 45;
    game.phase = "halftime";
    game.controlledId = null;
    game.ball.vx = 0;
    game.ball.vy = 0;
    return;
  }
  if (game.half === 2 && game.clock >= 90) {
    game.clock = 90;
    game.phase = "fulltime";
    game.controlledId = null;
    game.ball.vx = 0;
    game.ball.vy = 0;
    return;
  }

  const possessionTeam = game.ball.ownerTeam ?? nearestTeamToBall(game);
  if (possessionTeam !== null) {
    game.teams[possessionTeam].possessionSeconds += dt;
  }

  updateControlled(game);
  const controlled = game.controlledId
    ? findPlayer(game, game.controlledId)
    : null;

  for (const team of game.teams) {
    for (const player of team.players) {
      if (player.tackleCooldown > 0) {
        player.tackleCooldown = Math.max(0, player.tackleCooldown - dt);
      }
      if (player.controlCooldown > 0) {
        player.controlCooldown = Math.max(0, player.controlCooldown - dt);
      }
      if (player.protectTimer > 0) {
        player.protectTimer = Math.max(0, player.protectTimer - dt);
      }
      if (player.aiCooldown > 0) {
        player.aiCooldown = Math.max(0, player.aiCooldown - dt);
      }
      if (player.slideTimer > 0) {
        player.slideTimer = Math.max(0, player.slideTimer - dt);
      }
    }
  }

  let owner = game.ball.ownerId ? findPlayer(game, game.ball.ownerId) : null;
  if (owner && owner.sentOff) {
    releaseBall(game);
    owner = null;
  }

  // User actions (edges are passed only on the first substep).
  const userOwnsBall =
    owner !== null && controlled !== null && owner.id === controlled.id;
  if (controlled && !controlled.sentOff) {
    if (userOwnsBall) {
      if (input.pass) {
        performPass(game, controlled, input.dx, input.dy);
      } else if (input.shoot) {
        game.shootCharge = Math.min(1.25, game.shootCharge + dt);
      } else if (game.prevShootHeld && game.shootCharge > 0) {
        const power = Math.min(
          1,
          0.55 + (game.shootCharge / SHOOT_FULL_CHARGE_SECONDS) * 0.45,
        );
        performShot(game, controlled, input.dy, power);
        game.shootCharge = 0;
      }
    }
    if (
      input.tackle &&
      !userOwnsBall &&
      controlled.tackleCooldown <= 0 &&
      controlled.slideTimer <= 0
    ) {
      startSlide(game, controlled, input.dx, input.dy);
    }
  }
  if (!input.shoot) game.shootCharge = 0;
  game.prevShootHeld = input.shoot;

  owner = game.ball.ownerId ? findPlayer(game, game.ball.ownerId) : null;

  const chasers: [ArcadePlayerState | null, ArcadePlayerState | null] = [
    null,
    null,
  ];
  for (const team of game.teams) {
    let best: ArcadePlayerState | null = null;
    let bestDistance = Infinity;
    for (const player of team.players) {
      if (player.sentOff || player.isGK) continue;
      const d = dist(game.ball.x, game.ball.y, player.x, player.y);
      if (d < bestDistance) {
        bestDistance = d;
        best = player;
      }
    }
    chasers[team.index] = best;
  }

  for (const team of game.teams) {
    const direction = attackDirection(game, team.index);
    for (const player of team.players) {
      if (player.sentOff) continue;
      const isControlled = controlled !== null && player.id === controlled.id;
      const isChaser = chasers[team.index]?.id === player.id;
      let wantX = 0;
      let wantY = 0;

      if (owner && owner.id === player.id) {
        if (isControlled) {
          const move = normalizeInput(input.dx, input.dy);
          const sprint = input.sprint && player.stamina > 2;
          const speed =
            player.speed *
            (sprint ? 1.48 : 1.04) *
            (0.88 + 0.12 * (player.stamina / 100));
          wantX = move.x * speed;
          wantY = move.y * speed;
        } else if (player.isGK) {
          if (player.aiCooldown <= 0) {
            aiPass(game, player, true);
            player.aiCooldown = 0.7;
          }
        } else {
          const decided = aiCarrier(game, player, direction);
          wantX = decided.vx;
          wantY = decided.vy;
        }
      } else if (player.isGK) {
        const target = aiGoalkeeper(game, player, direction);
        wantX = target.vx;
        wantY = target.vy;
      } else if (isControlled) {
        const move = normalizeInput(input.dx, input.dy);
        const sprint = input.sprint && player.stamina > 2;
        const speed =
          player.speed *
          (sprint ? 1.48 : 1.04) *
          (0.88 + 0.12 * (player.stamina / 100));
        wantX = move.x * speed;
        wantY = move.y * speed;
      } else {
        const target = aiOutfield(game, player, team, owner, direction, isChaser);
        wantX = target.vx;
        wantY = target.vy;
      }

      if (player.slideTimer > 0 && !isControlled) {
        wantX = player.slideDx * 17;
        wantY = player.slideDy * 17;
      }

      const acceleration = 72;
      const diffX = wantX - player.vx;
      const diffY = wantY - player.vy;
      const diffLength = Math.hypot(diffX, diffY);
      if (diffLength > 0) {
        const maxStep = acceleration * dt;
        if (diffLength <= maxStep) {
          player.vx = wantX;
          player.vy = wantY;
        } else {
          player.vx += (diffX / diffLength) * maxStep;
          player.vy += (diffY / diffLength) * maxStep;
        }
      }
      player.x += player.vx * dt;
      player.y += player.vy * dt;
      player.x = clamp(player.x, 1.4, PITCH_LENGTH - 1.4);
      player.y = clamp(player.y, 1.4, PITCH_WIDTH - 1.4);

      const currentSpeed = Math.hypot(player.vx, player.vy);
      if (player.slideTimer > 0 || currentSpeed > player.speed * 1.15) {
        player.stamina = Math.max(0, player.stamina - 1.7 * dt);
      } else {
        player.stamina = Math.min(100, player.stamina + 1.5 * dt);
      }
    }
  }

  separatePlayers(game);

  // Slide tackle contact for user slides (AI tackles are resolved below).
  for (const team of game.teams) {
    for (const player of team.players) {
      if (player.sentOff || player.slideTimer <= 0 || player.slideAttempted) {
        continue;
      }
      const ballOwner = game.ball.ownerId
        ? findPlayer(game, game.ball.ownerId)
        : null;
      if (!ballOwner || ballOwner.team === player.team) continue;
      if (dist(player.x, player.y, ballOwner.x, ballOwner.y) <= 2.7) {
        player.slideAttempted = true;
        attemptTackle(game, player, ballOwner);
      }
    }
  }

  // AI tackles: any non-controlled outfield defender close to the ball owner.
  for (const team of game.teams) {
    const ballOwner = game.ball.ownerId
      ? findPlayer(game, game.ball.ownerId)
      : null;
    if (!ballOwner || ballOwner.team === team.index) continue;
    for (const defender of team.players) {
      if (
        defender.sentOff ||
        defender.isGK ||
        defender.slideTimer > 0 ||
        defender.tackleCooldown > 0
      ) {
        continue;
      }
      if (controlled !== null && defender.id === controlled.id) continue;
      if (dist(defender.x, defender.y, ballOwner.x, ballOwner.y) > 2.9) continue;
      defender.tackleCooldown = 0.9 + nextRandom(game) * 0.7;
      if (nextRandom(game) < 0.6) {
        startSlideTowards(defender, ballOwner.x, ballOwner.y);
        defender.slideAttempted = true;
        attemptTackle(game, defender, ballOwner);
        if (game.ball.ownerId !== ballOwner.id) break;
      }
    }
  }

  const previousBallX = game.ball.x;
  const previousBallY = game.ball.y;
  owner = game.ball.ownerId ? findPlayer(game, game.ball.ownerId) : null;

  if (owner && !owner.sentOff) {
    const moving = Math.hypot(owner.vx, owner.vy) > 1.2;
    const facingX = moving ? owner.vx : attackDirection(game, owner.team);
    const facingY = moving ? owner.vy : 0;
    const facingLength = Math.hypot(facingX, facingY) || 1;
    const offset = 1.7 + Math.min(0.9, Math.hypot(owner.vx, owner.vy) * 0.04);
    const targetX = owner.x + (facingX / facingLength) * offset;
    const targetY = owner.y + (facingY / facingLength) * offset;
    const k = Math.min(1, 28 * dt);
    game.ball.x += (targetX - game.ball.x) * k;
    game.ball.y += (targetY - game.ball.y) * k;
    game.ball.vx = owner.vx;
    game.ball.vy = owner.vy;
    game.ball.timeSinceKick = 0;
  } else {
    if (game.ball.ownerId) releaseBall(game);
    const friction = Math.exp(-0.55 * dt);
    game.ball.vx *= friction;
    game.ball.vy *= friction;
    const speed = Math.hypot(game.ball.vx, game.ball.vy);
    if (
      speed > 2 &&
      game.ball.lastTouchTeam === game.userTeam &&
      game.ball.timeSinceKick < 0.65
    ) {
      // Aftertouch: steer the ball in flight with the movement stick.
      const move = normalizeInput(input.dx, input.dy);
      const perpX = -game.ball.vy / speed;
      const perpY = game.ball.vx / speed;
      const lateral = move.x * perpX + move.y * perpY;
      game.ball.vx += perpX * lateral * 34 * dt;
      game.ball.vy += perpY * lateral * 34 * dt;
    }
    game.ball.x += game.ball.vx * dt;
    game.ball.y += game.ball.vy * dt;
    game.ball.timeSinceKick += dt;
    if (Math.hypot(game.ball.vx, game.ball.vy) < 0.35) {
      game.ball.vx = 0;
      game.ball.vy = 0;
    }

    // Goalkeeper claims and saves.
    for (const team of game.teams) {
      const keeper = team.players.find(
        (player) => player.isGK && !player.sentOff,
      );
      if (!keeper) continue;
      if (dist(game.ball.x, game.ball.y, keeper.x, keeper.y) > 2.0) continue;
      if (Math.abs(game.ball.x - ownGoalX(game, team.index)) > 22) continue;
      const shot = game.ball.shot;
      if (shot && shot.team !== team.index) {
        const shootingTeam = game.teams[shot.team];
        shootingTeam.shotsOnTarget += 1;
        const shooter = findPlayer(game, shot.playerId);
        if (shooter) shooter.stats.shotsOnTarget += 1;
        team.saves += 1;
        keeper.stats.saves += 1;
      }
      giveBall(game, keeper);
      game.ball.vx = 0;
      game.ball.vy = 0;
      game.ball.passFromId = null;
      game.ball.passFromTeam = null;
      game.ball.passTargetId = null;
      keeper.aiCooldown = 0.45;
      break;
    }

    // Outfield control and blocks.
    if (!game.ball.ownerId) {
      let receiver: ArcadePlayerState | null = null;
      let receiverDistance = Infinity;
      const ballSpeed = Math.hypot(game.ball.vx, game.ball.vy);
      for (const team of game.teams) {
        for (const player of team.players) {
          if (player.sentOff || player.isGK || player.controlCooldown > 0) {
            continue;
          }
          const d = dist(game.ball.x, game.ball.y, player.x, player.y);
          if (d > 2.1 || d >= receiverDistance) continue;
          const shot = game.ball.shot;
          if (shot && shot.team === player.team && ballSpeed > 14) continue;
          if (shot && shot.team !== player.team && ballSpeed > 16) {
            if (nextRandom(game) > 0.55 + player.tackle * 0.015) continue;
            team.interceptions += 1;
            player.stats.interceptions += 1;
          }
          receiver = player;
          receiverDistance = d;
        }
      }
      if (receiver) {
        const passer = game.ball.passFromId
          ? findPlayer(game, game.ball.passFromId)
          : null;
        if (
          game.ball.passFromTeam === receiver.team &&
          passer &&
          passer.id !== receiver.id
        ) {
          passer.stats.passesCompleted += 1;
          game.teams[receiver.team].passesCompleted += 1;
        }
        giveBall(game, receiver);
      }
    }
  }

  checkBoundaries(game, previousBallX, previousBallY);
}

/** Advance the match by dt seconds of real time. */
export function stepArcadeGame(
  game: ArcadeGameState,
  input: ArcadeInput,
  dt: number,
): void {
  let remaining = clamp(dt, 0, 0.05);
  let first = true;
  while (remaining > 0) {
    const step = Math.min(remaining, 1 / 60);
    stepOnce(
      game,
      first ? input : { ...input, pass: false, tackle: false },
      step,
    );
    remaining -= step;
    first = false;
    if (game.phase !== "playing" && game.phase !== "goal") break;
  }
}

function computeRating(
  team: ArcadeTeamState,
  opponent: ArcadeTeamState,
  player: ArcadePlayerState,
): number {
  let rating = 6.0 + (player.ability - 11) * 0.035;
  if (player.isGK) rating += player.stats.saves * 0.4;
  rating += player.stats.goals * 0.8 + player.stats.assists * 0.45;
  rating += player.stats.tackles * 0.04 + player.stats.interceptions * 0.05;
  rating -=
    player.stats.fouls * 0.06 +
    player.stats.yellowCards * 0.22 +
    player.stats.redCards * 0.7;
  if (team.score > opponent.score) rating += 0.25;
  else if (team.score < opponent.score) rating -= 0.2;
  return Math.round(clamp(rating, 3.5, 9.5) * 100) / 100;
}

/** Convert the played match into the engine MatchResult used by the career. */
export function buildArcadeMatchResult(game: ArcadeGameState): MatchResult {
  const [home, away] = game.teams;
  const players: Record<string, PlayerMatchStats> = {};
  for (const team of game.teams) {
    const opponent = game.teams[team.index === 0 ? 1 : 0];
    for (const player of [...team.players, ...team.subbedOff]) {
      const minutes =
        player.replacedAtMinute !== null
          ? Math.max(1, Math.min(90, player.replacedAtMinute))
          : player.sentOff && player.sentOffMinute !== null
            ? Math.max(1, Math.min(90, player.sentOffMinute))
            : 90;
      players[player.id] = {
        playerId: player.id,
        teamId: team.clubId,
        started: player.started,
        minutes,
        goals: player.stats.goals,
        assists: player.stats.assists,
        shots: player.stats.shots,
        shotsOnTarget: player.stats.shotsOnTarget,
        xg: Math.round(player.stats.xg * 100) / 100,
        passesAttempted: player.stats.passesAttempted,
        passesCompleted: player.stats.passesCompleted,
        dribblesAttempted: 0,
        dribblesCompleted: 0,
        crosses: 0,
        tackles: player.stats.tackles,
        interceptions: player.stats.interceptions,
        fouls: player.stats.fouls,
        yellowCards: player.stats.yellowCards,
        redCards: player.stats.redCards,
        saves: player.stats.saves,
        rating: computeRating(team, opponent, player),
        finalStamina: Math.round(player.stamina),
      };
    }
  }
  const totalPossession = home.possessionSeconds + away.possessionSeconds;
  const teamStats = (team: ArcadeTeamState): TeamMatchStats => ({
    teamId: team.clubId,
    goals: team.score,
    possessionPct:
      totalPossession > 0
        ? Math.round((team.possessionSeconds / totalPossession) * 100)
        : 50,
    shots: team.shots,
    shotsOnTarget: team.shotsOnTarget,
    xg: Math.round(team.xg * 100) / 100,
    passesAttempted: team.passesAttempted,
    passesCompleted: team.passesCompleted,
    dribblesAttempted: 0,
    dribblesCompleted: 0,
    crosses: 0,
    tackles: team.tackles,
    interceptions: team.interceptions,
    fouls: team.fouls,
    yellowCards: team.yellowCards,
    redCards: team.redCards,
    corners: team.corners,
    offsides: 0,
    saves: team.saves,
  });
  return {
    homeTeamId: home.clubId,
    awayTeamId: away.clubId,
    homeGoals: home.score,
    awayGoals: away.score,
    seed: game.seed,
    events: [...game.events],
    stats: { home: teamStats(home), away: teamStats(away) },
    players,
  };
}
