import { clamp, roleRating, resolveHidden } from "./attributes";
import { autoPickLineup, getFormationSlots, playerSlotRating, validateLineup } from "./formations";
import { createRng, type Rng } from "./rng";
import { deriveTacticEffects, type TacticEffects } from "./tactics";
import type {
  FormationName,
  FormationSlotSpec,
  HiddenAttributes,
  Line,
  MatchEvent,
  MatchEventType,
  MatchResult,
  PlayerMatchStats,
  PlayerRole,
  PlannedSubstitution,
  ShotSituation,
  SimPlayer,
  SimTeamInput,
  Tactics,
  TeamMatchStats,
} from "./types";

const SIDE_KEYS = ["home", "away"] as const;
type Side = (typeof SIDE_KEYS)[number];

const MAX_SUBSTITUTIONS = 5;
const AUTO_SUB_MINUTES: Record<number, number> = {
  58: 84,
  64: 80,
  70: 76,
  76: 72,
  82: 68,
};

interface RuntimePlayer {
  data: SimPlayer;
  hidden: HiddenAttributes;
  slot: FormationSlotSpec | null;
  onPitch: boolean;
  sentOff: boolean;
  injured: boolean;
  started: boolean;
  cameOn: boolean;
  minutes: number;
  stamina: number;
  stats: PlayerMatchStats;
  ratingDelta: number;
}

interface TeamPower {
  attack: number;
  midfield: number;
  defense: number;
  gk: number;
}

interface TeamState {
  side: Side;
  input: SimTeamInput;
  players: Map<string, RuntimePlayer>;
  slots: Array<{ spec: FormationSlotSpec; playerId: string | null }>;
  benchIds: string[];
  substitutesMade: number;
  plannedSubs: Array<PlannedSubstitution & { done: boolean }>;
  effects: TacticEffects;
  power: TeamPower;
  /** Day-form multiplier drawn once per match; creates controlled upsets. */
  form: number;
  score: number;
  stats: TeamMatchStats;
  possessionTicks: number;
}

interface MatchState {
  rng: Rng;
  home: TeamState;
  away: TeamState;
  possessionSide: Side;
  zone: 0 | 1 | 2;
  counterTicks: number;
  counterSide: Side | null;
  events: MatchEvent[];
  minute: number;
  extraMinute: number;
  /** Team that kicked off the first half; the other team kicks off the second half. */
  firstKickSide: Side;
  firstHalfPlayed: boolean;
  secondHalfStarted: boolean;
  /** Next minute of the second half that has not been played yet (46 at half-time). */
  secondHalfNextMinute: number;
  secondHalfPlayed: boolean;
}

function emptyTeamStats(teamId: string): TeamMatchStats {
  return {
    teamId,
    goals: 0,
    possessionPct: 50,
    shots: 0,
    shotsOnTarget: 0,
    xg: 0,
    passesAttempted: 0,
    passesCompleted: 0,
    dribblesAttempted: 0,
    dribblesCompleted: 0,
    crosses: 0,
    tackles: 0,
    interceptions: 0,
    fouls: 0,
    yellowCards: 0,
    redCards: 0,
    corners: 0,
    offsides: 0,
    saves: 0,
  };
}

function emptyPlayerStats(
  playerId: string,
  teamId: string,
  started: boolean,
): PlayerMatchStats {
  return {
    playerId,
    teamId,
    started,
    minutes: 0,
    goals: 0,
    assists: 0,
    shots: 0,
    shotsOnTarget: 0,
    xg: 0,
    passesAttempted: 0,
    passesCompleted: 0,
    dribblesAttempted: 0,
    dribblesCompleted: 0,
    crosses: 0,
    tackles: 0,
    interceptions: 0,
    fouls: 0,
    yellowCards: 0,
    redCards: 0,
    saves: 0,
    rating: 0,
    finalStamina: 100,
  };
}

function buildTeam(input: SimTeamInput, side: Side): TeamState {
  if (typeof input.tactics?.formation !== "string") {
    throw new Error(`simulateMatch: team ${input.id} has no formation`);
  }
  const seen = new Set<string>();
  for (const player of input.players) {
    if (seen.has(player.id)) {
      throw new Error(`simulateMatch: duplicate player id ${player.id}`);
    }
    seen.add(player.id);
  }
  if (input.players.length < 11) {
    throw new Error(`simulateMatch: team ${input.id} needs at least 11 players`);
  }

  let lineupMap: Record<string, string>;
  if (input.lineup) {
    const validation = validateLineup(input.tactics.formation, input.lineup, input.players);
    if (!validation.valid) {
      throw new Error(`simulateMatch: invalid lineup for ${input.id}: ${validation.errors.join("; ")}`);
    }
    lineupMap = input.lineup;
  } else {
    const picked = autoPickLineup(input.players, input.tactics.formation);
    lineupMap = Object.fromEntries(picked.map((entry) => [entry.slot.id, entry.playerId]));
  }

  const slots = getFormationSlots(input.tactics.formation).map((spec) => ({
    spec,
    playerId: lineupMap[spec.id] ?? null,
  }));
  const startingIds = new Set(slots.map((slot) => slot.playerId).filter((id): id is string => Boolean(id)));
  const slotByPlayer = new Map<string, FormationSlotSpec>();
  for (const slot of slots) {
    if (slot.playerId) slotByPlayer.set(slot.playerId, slot.spec);
  }

  const players = new Map<string, RuntimePlayer>();
  for (const player of input.players) {
    const isStarter = startingIds.has(player.id);
    players.set(player.id, {
      data: player,
      hidden: resolveHidden(player.hidden),
      slot: isStarter ? (slotByPlayer.get(player.id) ?? null) : null,
      onPitch: isStarter,
      sentOff: false,
      injured: false,
      started: isStarter,
      cameOn: false,
      minutes: 0,
      stamina: clamp(player.condition ?? 100, 1, 100),
      stats: emptyPlayerStats(player.id, input.id, isStarter),
      ratingDelta: 0,
    });
  }

  const benchIds = input.players
    .filter((player) => !startingIds.has(player.id))
    .map((player) => player.id);

  const team: TeamState = {
    side,
    input,
    players,
    slots,
    benchIds,
    substitutesMade: 0,
    plannedSubs: [...(input.substitutions ?? [])]
      .sort((a, b) => a.minute - b.minute)
      .map((sub) => ({ ...sub, done: false })),
    effects: deriveTacticEffects(input.tactics, 0, 0),
    power: { attack: 8, midfield: 8, defense: 8, gk: 8 },
    form: 1,
    score: 0,
    stats: emptyTeamStats(input.id),
    possessionTicks: 0,
  };
  return team;
}

function sideTeam(state: MatchState, side: Side): TeamState {
  return side === "home" ? state.home : state.away;
}

function otherSide(side: Side): Side {
  return side === "home" ? "away" : "home";
}

function pushEvent(
  state: MatchState,
  event: {
    type: MatchEventType;
    teamId: string;
    playerId?: string;
    secondaryPlayerId?: string;
    xg?: number;
    situation?: ShotSituation;
  },
): void {
  state.events.push({
    minute: state.minute,
    extraMinute: state.extraMinute,
    ...event,
  });
}

function adjust(player: RuntimePlayer, delta: number): void {
  player.ratingDelta += delta;
}

function onPitchPlayers(team: TeamState): RuntimePlayer[] {
  const list: RuntimePlayer[] = [];
  for (const slot of team.slots) {
    if (!slot.playerId) continue;
    const player = team.players.get(slot.playerId);
    if (player && player.onPitch) list.push(player);
  }
  return list;
}

function effectiveRating(player: RuntimePlayer, slot: FormationSlotSpec): number {
  const base = playerSlotRating(player.data, slot.role);
  const conditionFactor = 0.72 + 0.28 * (clamp(player.stamina, 0, 100) / 100);
  const morale = clamp(player.data.morale ?? 70, 0, 100);
  const moraleFactor = 0.94 + 0.12 * (morale / 100);
  const consistencyFactor = 0.97 + 0.003 * player.hidden.consistency;
  return base * conditionFactor * moraleFactor * consistencyFactor;
}

function rawStrength(team: TeamState): TeamPower {
  const sums: Record<Line, { total: number; count: number }> = {
    GK: { total: 0, count: 0 },
    DEF: { total: 0, count: 0 },
    MID: { total: 0, count: 0 },
    FWD: { total: 0, count: 0 },
  };
  let outfield = 0;
  for (const slot of team.slots) {
    if (!slot.playerId) continue;
    const player = team.players.get(slot.playerId);
    if (!player || !player.onPitch) continue;
    const bucket = sums[slot.spec.line];
    bucket.total += effectiveRating(player, slot.spec);
    bucket.count += 1;
    if (slot.spec.line !== "GK") outfield += 1;
  }
  const avg = (line: Line, fallback: number): number =>
    sums[line].count > 0 ? sums[line].total / sums[line].count : fallback;

  const gk = avg("GK", 4);
  const defAvg = avg("DEF", 6);
  const midAvg = avg("MID", 6);
  const fwdAvg =
    sums.FWD.count > 0 ? sums.FWD.total / sums.FWD.count : midAvg * 0.86;

  const countFactor = outfield >= 10 ? 1 : Math.pow(0.92, 10 - outfield);
  return {
    attack: (0.72 * fwdAvg + 0.28 * midAvg) * countFactor,
    midfield: (0.64 * midAvg + 0.20 * defAvg + 0.16 * fwdAvg) * countFactor,
    defense: (0.66 * defAvg + 0.24 * midAvg + 0.10 * gk) * countFactor,
    gk,
  };
}

function refreshPower(state: MatchState, team: TeamState): void {
  const opponent = sideTeam(state, otherSide(team.side));
  const diff = team.score - opponent.score;
  const effects = deriveTacticEffects(team.input.tactics, diff, state.minute);
  const raw = rawStrength(team);
  const home = team.side === "home";
  team.effects = effects;
  team.power = {
    attack: raw.attack * effects.attackMult * team.form * (home ? 1.1 : 1),
    midfield: raw.midfield * effects.midfieldMult * team.form * (home ? 1.07 : 1),
    defense: raw.defense * effects.defenseMult * team.form * (home ? 1.05 : 1),
    gk: raw.gk * (home ? 1.02 : 1),
  };
}

function refreshBoth(state: MatchState): void {
  refreshPower(state, state.home);
  refreshPower(state, state.away);
}

const LINE_ORDER: Record<Line, number> = { GK: 0, DEF: 1, MID: 2, FWD: 3 };

/** Move the players on the pitch to the slots of a new formation, by best fit. */
function applyFormationChange(team: TeamState, formation: FormationName): void {
  const specs = getFormationSlots(formation);
  const available = onPitchPlayers(team);
  const orderedSpecs = [...specs].sort(
    (a, b) => LINE_ORDER[a.line] - LINE_ORDER[b.line],
  );
  const used = new Set<string>();
  const playerBySpec = new Map<FormationSlotSpec, string>();
  for (const spec of orderedSpecs) {
    let best: RuntimePlayer | null = null;
    let bestRating = -Infinity;
    for (const player of available) {
      if (used.has(player.data.id)) continue;
      const rating = playerSlotRating(player.data, spec.role);
      if (rating > bestRating) {
        bestRating = rating;
        best = player;
      }
    }
    if (best) {
      used.add(best.data.id);
      playerBySpec.set(spec, best.data.id);
      best.slot = spec;
    }
  }
  for (const player of available) {
    if (!used.has(player.data.id)) player.slot = null;
  }
  team.slots = specs.map((spec) => ({
    spec,
    playerId: playerBySpec.get(spec) ?? null,
  }));
}

function chooseWeighted<T>(
  rng: Rng,
  items: readonly T[],
  weightOf: (item: T) => number,
): T | null {
  if (items.length === 0) return null;
  let total = 0;
  const weights = items.map((item) => {
    const w = Math.max(0, weightOf(item));
    total += w;
    return w;
  });
  if (total <= 0) return rng.pick(items);
  let roll = rng.next() * total;
  for (let i = 0; i < items.length; i += 1) {
    roll -= weights[i];
    if (roll < 0) return items[i];
  }
  return items[items.length - 1];
}

function lineWeights(line: Line, zone: 0 | 1 | 2, mode: "carry" | "target"): number {
  if (mode === "carry") {
    if (zone === 0) return line === "DEF" ? 3 : line === "MID" ? 2.4 : 0.4;
    if (zone === 1) return line === "DEF" ? 1.2 : line === "MID" ? 3 : 1.8;
    return line === "DEF" ? 0.4 : line === "MID" ? 2 : 3;
  }
  if (zone === 0) return line === "DEF" ? 1.4 : line === "MID" ? 2.4 : 1.8;
  if (zone === 1) return line === "DEF" ? 0.7 : line === "MID" ? 2.2 : 2.8;
  return line === "DEF" ? 0.3 : line === "MID" ? 1.8 : 3;
}

function pickActor(team: TeamState, zone: 0 | 1 | 2, rng: Rng): RuntimePlayer | null {
  const candidates = onPitchPlayers(team).filter(
    (player) => player.slot && player.slot.line !== "GK",
  );
  const pool = candidates.length > 0 ? candidates : onPitchPlayers(team);
  return chooseWeighted(rng, pool, (player) => {
    const slot = player.slot;
    if (!slot) return 0.1;
    const rating = roleRating(player.data.attributes, slot.role);
    return lineWeights(slot.line, zone, "carry") * (0.4 + rating / 20);
  });
}

function defendersFor(team: TeamState): RuntimePlayer[] {
  const outfield = onPitchPlayers(team).filter(
    (player) => player.slot && player.slot.line !== "GK",
  );
  return outfield.length > 0 ? outfield : onPitchPlayers(team);
}

function pickDefender(team: TeamState, zone: 0 | 1 | 2, rng: Rng): RuntimePlayer | null {
  return chooseWeighted(rng, defendersFor(team), (player) => {
    const slot = player.slot;
    const line = slot?.line ?? "MID";
    const lineWeight =
      zone === 2
        ? line === "DEF"
          ? 3.4
          : line === "MID"
            ? 2.2
            : 0.5
        : line === "DEF"
          ? 2.4
          : line === "MID"
            ? 2.6
            : 0.6;
    const tackling = player.data.attributes.tackling + player.data.attributes.positioning;
    return lineWeight * (0.5 + tackling / 40);
  });
}

function defendingPower(def: TeamState): number {
  return def.power.midfield * 0.6 + def.power.defense * 0.4;
}

function createTurnover(
  state: MatchState,
  newSide: Side,
  newZone: 0 | 1 | 2,
  counter: boolean,
): void {
  state.possessionSide = newSide;
  state.zone = newZone;
  if (counter) {
    state.counterSide = newSide;
    state.counterTicks = 2;
  } else {
    state.counterSide = null;
    state.counterTicks = 0;
  }
}

function sendOff(state: MatchState, team: TeamState, player: RuntimePlayer): void {
  player.sentOff = true;
  player.onPitch = false;
  player.stats.redCards += 1;
  team.stats.redCards += 1;
  adjust(player, -0.9);
  const slot = team.slots.find((entry) => entry.playerId === player.data.id);
  if (slot) slot.playerId = null;
  player.slot = null;
  refreshPower(state, team);
}

function giveCard(
  state: MatchState,
  team: TeamState,
  player: RuntimePlayer,
  inBox: boolean,
): void {
  const rng = state.rng;
  const straightRedChance = (inBox ? 0.03 : 0.003) * team.effects.cardMult;
  if (rng.chance(straightRedChance)) {
    pushEvent(state, { type: "redCard", teamId: team.input.id, playerId: player.data.id });
    sendOff(state, team, player);
    return;
  }
  // A player who is already booked plays more carefully to avoid a second yellow.
  const booked = player.stats.yellowCards >= 1;
  const yellowChance = clamp(
    (booked ? 0.03 : 0.12) *
      team.effects.cardMult *
      (0.6 + player.data.attributes.aggression / 25),
    booked ? 0.008 : 0.02,
    booked ? 0.2 : 0.45,
  );
  if (!rng.chance(yellowChance)) return;

  player.stats.yellowCards += 1;
  team.stats.yellowCards += 1;
  adjust(player, -0.15);
  if (player.stats.yellowCards >= 2) {
    pushEvent(state, { type: "secondYellow", teamId: team.input.id, playerId: player.data.id });
    sendOff(state, team, player);
  } else {
    pushEvent(state, { type: "yellowCard", teamId: team.input.id, playerId: player.data.id });
  }
}

function awardCorner(state: MatchState, att: TeamState): void {
  att.stats.corners += 1;
  const taker = chooseWeighted(
    state.rng,
    onPitchPlayers(att).filter((player) => player.slot?.line !== "GK"),
    (player) => {
      const a = player.data.attributes;
      return a.crossing * 0.6 + a.setPieces * 0.4 + (player.slot?.line === "FWD" ? -2 : 0);
    },
  );
  pushEvent(state, {
    type: "corner",
    teamId: att.input.id,
    playerId: taker?.data.id,
  });
}

function awardOffside(state: MatchState, att: TeamState, player: RuntimePlayer): void {
  att.stats.offsides += 1;
  pushEvent(state, { type: "offside", teamId: att.input.id, playerId: player.data.id });
  createTurnover(state, att.side === "home" ? "away" : "home", 0, false);
}

function commitFoul(
  state: MatchState,
  foulerTeam: TeamState,
  fouler: RuntimePlayer,
  victim: RuntimePlayer,
  inBox: boolean,
): void {
  const rng = state.rng;
  foulerTeam.stats.fouls += 1;
  fouler.stats.fouls += 1;
  adjust(fouler, -0.02);
  pushEvent(state, {
    type: "foul",
    teamId: foulerTeam.input.id,
    playerId: fouler.data.id,
    secondaryPlayerId: victim.data.id,
  });

  // The fouled team normally has the ball already; when the attacker commits
  // the foul the caller gives possession to the defending team afterwards.
  const fouledTeamIsAttacking = otherSide(foulerTeam.side) === state.possessionSide;
  giveCard(state, foulerTeam, fouler, inBox);
  if (!fouledTeamIsAttacking) return;

  const att = sideTeam(state, otherSide(foulerTeam.side));
  state.counterSide = null;
  state.counterTicks = 0;

  if (inBox) {
    awardPenalty(state, att);
    return;
  }

  // Direct free kick in the final third.
  if (state.zone === 2 && rng.chance(0.4)) {
    attemptShot(state, att, foulerTeam, "freeKick", null);
  }
}

function awardPenalty(state: MatchState, att: TeamState): void {
  const def = sideTeam(state, otherSide(att.side));
  pushEvent(state, { type: "penaltyAwarded", teamId: att.input.id });
  attemptShot(state, att, def, "penalty", null);
}

function attemptShot(
  state: MatchState,
  att: TeamState,
  def: TeamState,
  forcedSituation: ShotSituation | null,
  assist: RuntimePlayer | null,
): void {
  const rng = state.rng;
  let situation: ShotSituation;
  if (forcedSituation) {
    situation = forcedSituation;
  } else if (state.counterSide === att.side && state.counterTicks > 0) {
    situation = "counter";
  } else {
    const longChance = clamp(
      0.28 + 0.3 * (att.input.tactics.directness / 100 - 0.5) + 0.1 * (att.input.tactics.creativeFreedom / 100 - 0.5),
      0.12,
      0.55,
    );
    situation = rng.chance(longChance) ? "longShot" : "openPlay";
  }

  const pool = onPitchPlayers(att);
  if (pool.length === 0) return;

  const roleShotWeight = (player: RuntimePlayer): number => {
    const line = player.slot?.line ?? "MID";
    const role = player.slot?.role ?? "CM";
    if (situation === "header") {
      if (line === "GK") return 0;
      const h = player.data.attributes.heading * 2 + player.data.attributes.jumping + player.data.attributes.strength;
      return h * (role === "ST" ? 1.5 : line === "DEF" ? 0.7 : 1);
    }
    if (situation === "penalty" || situation === "freeKick") {
      const a = player.data.attributes;
      const skill = situation === "penalty" ? a.composure * 1.5 + a.finishing : a.setPieces * 2 + a.technique;
      return Math.pow(Math.max(1, skill), 3);
    }
    const base: Record<string, number> = {
      ST: 5.2,
      RW: 3.3,
      LW: 3.3,
      AM: 3.1,
      CM: 1.5,
      RM: 1.4,
      LM: 1.4,
      DM: 0.5,
      RWB: 0.5,
      LWB: 0.5,
      CB: 0.35,
      RB: 0.3,
      LB: 0.3,
      GK: 0.01,
    };
    const a = player.data.attributes;
    const skill = situation === "longShot" ? a.finishing * 0.5 + a.technique * 0.3 + a.flair * 0.2 : a.finishing * 0.6 + a.composure * 0.4;
    return (base[role] ?? 0.5) * (0.5 + skill / 20);
  };

  const shooter = chooseWeighted(rng, pool, roleShotWeight);
  if (!shooter) return;

  let assistPlayer: RuntimePlayer | null = assist;
  if (
    !assistPlayer &&
    (situation === "openPlay" || situation === "counter" || situation === "header") &&
    rng.chance(situation === "counter" ? 0.8 : 0.68)
  ) {
    const mates = pool.filter((player) => player.data.id !== shooter.data.id);
    assistPlayer =
      chooseWeighted(rng, mates, (player) => {
        const a = player.data.attributes;
        return a.passing * 0.5 + a.vision * 0.35 + a.flair * 0.15;
      }) ?? null;
  }
  if (assistPlayer && assistPlayer.data.id === shooter.data.id) {
    assistPlayer = null;
  }

  const a = shooter.data.attributes;
  const shootingAbility =
    situation === "header"
      ? a.heading * 0.5 + a.jumping * 0.2 + a.strength * 0.15 + a.composure * 0.15
      : a.finishing * 0.55 +
        a.composure * 0.25 +
        a.technique * 0.1 +
        a.decisions * 0.1 +
        (situation === "freeKick" ? (a.setPieces - 10) * 0.2 : 0);

  const ratio = clamp(Math.pow(att.power.attack / Math.max(1, def.power.defense), 0.6), 0.62, 1.6);
  const quality = 0.44 + 0.56 * (clamp(shootingAbility, 1, 20) / 20);
  const keeperFactor = clamp(1.06 - 0.01 * def.power.gk, 0.76, 1.05);

  let xg: number;
  if (situation === "penalty") {
    xg = clamp(0.78 * (0.65 + 0.5 * (a.composure / 20)) * keeperFactor, 0.5, 0.92);
  } else {
    const baseXg: Record<ShotSituation, number> = {
      openPlay: 0.128,
      counter: 0.205,
      header: 0.145,
      longShot: 0.05,
      freeKick: 0.077,
      penalty: 0.78,
    };
    let situationMult = 1;
    if (situation === "counter") {
      situationMult = att.effects.counterXgMult * def.effects.highLineExposure;
    } else if (situation === "header") {
      situationMult = Math.sqrt(att.effects.crossBias);
    } else if (situation === "longShot") {
      situationMult = clamp(1 + 0.25 * (att.input.tactics.creativeFreedom / 100 - 0.5), 0.8, 1.2);
    }
    xg = clamp(baseXg[situation] * quality * ratio * situationMult * keeperFactor, 0.004, 0.9);
  }

  att.stats.shots += 1;
  att.stats.xg += xg;
  shooter.stats.shots += 1;
  shooter.stats.xg += xg;
  adjust(shooter, 0.02);
  state.counterTicks = 0;
  state.counterSide = null;

  if (rng.chance(xg)) {
    att.score += 1;
    att.stats.goals += 1;
    att.stats.shotsOnTarget += 1;
    shooter.stats.goals += 1;
    shooter.stats.shotsOnTarget += 1;
    adjust(shooter, situation === "penalty" ? 0.75 : 1.0);
    if (assistPlayer) {
      assistPlayer.stats.assists += 1;
      adjust(assistPlayer, 0.55);
    }
    pushEvent(state, {
      type: "goal",
      teamId: att.input.id,
      playerId: shooter.data.id,
      secondaryPlayerId: assistPlayer?.data.id,
      xg,
      situation,
    });
    const gk = onPitchPlayers(def).find((player) => player.slot?.line === "GK");
    if (gk) adjust(gk, -0.08);
    refreshBoth(state);
    createTurnover(state, def.side, 1, false);
    return;
  }

  if (situation === "penalty") {
    pushEvent(state, {
      type: "penaltyMissed",
      teamId: att.input.id,
      playerId: shooter.data.id,
      xg,
      situation,
    });
    adjust(shooter, -0.25);
    createTurnover(state, def.side, 0, false);
    return;
  }

  const onTargetChance =
    situation === "header"
      ? clamp(0.32 + (shootingAbility - 10) * 0.025, 0.18, 0.55)
      : clamp(0.36 + (shootingAbility - 10) * 0.03, 0.2, 0.62);
  const keeper = onPitchPlayers(def).find((player) => player.slot?.line === "GK");

  if (rng.chance(onTargetChance)) {
    att.stats.shotsOnTarget += 1;
    shooter.stats.shotsOnTarget += 1;
    adjust(shooter, 0.05);
    def.stats.saves += 1;
    if (keeper) {
      keeper.stats.saves += 1;
      adjust(keeper, 0.12);
    }
    pushEvent(state, {
      type: "shotSaved",
      teamId: att.input.id,
      playerId: shooter.data.id,
      secondaryPlayerId: keeper?.data.id,
      xg,
      situation,
    });
    if (rng.chance(0.22)) {
      awardCorner(state, att);
      state.possessionSide = att.side;
      state.zone = 2;
      state.counterSide = null;
      state.counterTicks = 0;
    } else {
      createTurnover(state, def.side, 1, false);
    }
    return;
  }

  const blocked = rng.chance(0.5);
  pushEvent(state, {
    type: blocked ? "shotBlocked" : "shotMissed",
    teamId: att.input.id,
    playerId: shooter.data.id,
    xg,
    situation,
  });
  if (rng.chance(0.28)) {
    awardCorner(state, att);
    state.possessionSide = att.side;
    state.zone = 2;
    state.counterSide = null;
    state.counterTicks = 0;
  } else {
    createTurnover(state, def.side, 0, false);
  }
}

function playPass(
  state: MatchState,
  att: TeamState,
  def: TeamState,
  actor: RuntimePlayer,
  zone: 0 | 1 | 2,
): void {
  const rng = state.rng;
  const teammates = onPitchPlayers(att).filter((player) => player.data.id !== actor.data.id);
  const target = chooseWeighted(rng, teammates, (player) => {
    const slot = player.slot;
    if (!slot) return 0.2;
    const rating = roleRating(player.data.attributes, slot.role);
    // Pass forward in the middle third, back or sideways in the final third.
    const w = zone === 2 ? lineWeights(slot.line, 1, "target") : lineWeights(slot.line, zone, "target");
    return w * (0.4 + rating / 20);
  });
  if (!target) return;

  const pa = actor.data.attributes;
  const passerSkill = pa.passing * 0.55 + pa.technique * 0.25 + pa.decisions * 0.2;
  const press = defendingPower(def) * (1 + 0.12 * (def.input.tactics.pressing / 100 - 0.5));
  let pSuccess =
    0.85 +
    (passerSkill - press) * 0.02 +
    att.effects.passAccuracyDelta -
    0.04 * (zone === 2 ? 1 : 0) +
    0.02 * (att.effects.possessionBonus * 10);
  pSuccess = clamp(pSuccess, 0.4, 0.96);

  att.stats.passesAttempted += 1;
  actor.stats.passesAttempted += 1;

  if (rng.chance(pSuccess)) {
    att.stats.passesCompleted += 1;
    actor.stats.passesCompleted += 1;
    adjust(actor, 0.003);

    const ta = target.data.attributes;
    const progressChance = clamp(
      0.30 +
        (pa.vision + ta.positioning + pa.decisions - 30) * 0.008 +
        (att.input.tactics.tempo / 100 - 0.5) * 0.22 +
        (att.input.tactics.directness / 100 - 0.5) * 0.18,
      0.12,
      0.62,
    );
    if (rng.chance(progressChance)) {
      const throughBall = zone === 1 && rng.chance(0.1 + 0.16 * (att.input.tactics.directness / 100));
      if (throughBall && rng.chance(0.22)) {
        awardOffside(state, att, target);
        return;
      }
      state.zone = Math.min(2, zone + 1) as 0 | 1 | 2;
    }
    return;
  }

  // Failed pass: interception or tackle.
  const defender = pickDefender(def, zone, rng);
  if (!defender) {
    createTurnover(state, def.side, (2 - zone) as 0 | 1 | 2, false);
    return;
  }
  if (rng.chance(0.62)) {
    def.stats.interceptions += 1;
    defender.stats.interceptions += 1;
    adjust(defender, 0.035);
  } else {
    def.stats.tackles += 1;
    defender.stats.tackles += 1;
    adjust(defender, 0.04);
  }

  if (rng.chance(clamp(0.07 * def.effects.foulMult, 0.015, 0.25))) {
    commitFoul(state, def, defender, actor, false);
    return;
  }

  createTurnover(state, def.side, (2 - zone) as 0 | 1 | 2, zone === 0);
}

function playDribble(
  state: MatchState,
  att: TeamState,
  def: TeamState,
  actor: RuntimePlayer,
  zone: 0 | 1 | 2,
): void {
  const rng = state.rng;
  att.stats.dribblesAttempted += 1;
  actor.stats.dribblesAttempted += 1;

  const da = actor.data.attributes;
  const dribblerSkill = da.dribbling * 0.45 + da.agility * 0.25 + da.flair * 0.15 + da.pace * 0.15;
  const defender = pickDefender(def, zone, rng);
  if (!defender) {
    createTurnover(state, def.side, (2 - zone) as 0 | 1 | 2, false);
    return;
  }
  const ta = defender.data.attributes;
  const defenderSkill = ta.tackling * 0.5 + ta.marking * 0.3 + ta.pace * 0.2;
  const pSuccess = clamp(
    0.5 +
      (dribblerSkill - defenderSkill) * 0.03 +
      0.06 * (att.input.tactics.creativeFreedom / 100 - 0.5) -
      0.08 * (def.effects.duelMult - 1),
    0.15,
    0.85,
  );

  if (rng.chance(pSuccess)) {
    att.stats.dribblesCompleted += 1;
    actor.stats.dribblesCompleted += 1;
    adjust(actor, 0.02);
    state.zone = Math.min(2, zone + 1) as 0 | 1 | 2;
    return;
  }

  def.stats.tackles += 1;
  defender.stats.tackles += 1;
  adjust(defender, 0.04);

  // Fouls in the penalty area are rare compared with ordinary fouls.
  const inBox = zone === 2 && rng.chance(0.017);
  if (rng.chance(clamp(0.45 * def.effects.foulMult, 0.15, 0.75))) {
    commitFoul(state, def, defender, actor, inBox);
    return;
  }
  if (rng.chance(0.05)) {
    commitFoul(state, att, actor, defender, false);
    createTurnover(state, def.side, 0, false);
    return;
  }
  createTurnover(state, def.side, (2 - zone) as 0 | 1 | 2, zone === 0);
}

function playCross(state: MatchState, att: TeamState, def: TeamState): void {
  const rng = state.rng;
  const crossers = onPitchPlayers(att).filter(
    (player) =>
      player.slot &&
      (player.slot.line === "FWD" ||
        player.slot.line === "MID" ||
        player.slot.role === "RB" ||
        player.slot.role === "LB" ||
        player.slot.role === "RWB" ||
        player.slot.role === "LWB"),
  );
  const crosser = chooseWeighted(rng, crossers, (player) => {
    const a = player.data.attributes;
    const role = player.slot?.role;
    const wide = role === "RW" || role === "LW" || role === "RM" || role === "LM" || role === "RWB" || role === "LWB" || role === "RB" || role === "LB";
    return (a.crossing * 0.6 + a.technique * 0.2 + a.vision * 0.2) * (wide ? 1.6 : 0.8);
  });
  if (!crosser) return;
  att.stats.crosses += 1;
  crosser.stats.crosses += 1;

  const ca = crosser.data.attributes;
  const crossSkill = ca.crossing * 0.6 + ca.technique * 0.2 + ca.vision * 0.2;
  const pSuccess = clamp(
    0.36 + (crossSkill - def.power.defense) * 0.022 + 0.1 * (att.effects.crossBias - 1),
    0.14,
    0.78,
  );

  if (rng.chance(pSuccess)) {
    attemptShot(state, att, def, "header", crosser);
    return;
  }

  if (rng.chance(0.35)) {
    awardCorner(state, att);
    state.possessionSide = att.side;
    state.zone = 2;
    return;
  }
  createTurnover(state, def.side, 0, false);
}

function playLongBall(
  state: MatchState,
  att: TeamState,
  def: TeamState,
  actor: RuntimePlayer,
  zone: 0 | 1 | 2,
): void {
  const rng = state.rng;
  const pa = actor.data.attributes;
  att.stats.passesAttempted += 1;
  actor.stats.passesAttempted += 1;

  const targets = onPitchPlayers(att).filter(
    (player) =>
      player.data.id !== actor.data.id &&
      player.slot &&
      (player.slot.line === "FWD" || player.slot.line === "MID"),
  );
  const target = chooseWeighted(rng, targets, (player) => {
    const a = player.data.attributes;
    const line = player.slot?.line;
    return (a.heading * 0.4 + a.pace * 0.3 + a.positioning * 0.3) * (line === "FWD" ? 2 : 1);
  });
  if (!target) return;

  const pSuccess = clamp(
    0.42 +
      (pa.passing * 0.5 + pa.vision * 0.5 - def.power.defense) * 0.018 +
      (att.input.tactics.directness / 100 - 0.5) * 0.18,
    0.18,
    0.8,
  );
  if (rng.chance(pSuccess)) {
    att.stats.passesCompleted += 1;
    actor.stats.passesCompleted += 1;
    adjust(actor, 0.003);
    if (zone === 1 && rng.chance(0.14)) {
      awardOffside(state, att, target);
      return;
    }
    state.zone = 2;
    if (rng.chance(0.11)) {
      attemptShot(state, att, def, "header", actor);
    }
    return;
  }

  const defender = pickDefender(def, zone, rng);
  if (defender) {
    def.stats.interceptions += 1;
    defender.stats.interceptions += 1;
    adjust(defender, 0.03);
  }
  createTurnover(state, def.side, (2 - zone) as 0 | 1 | 2, false);
}

function determineShot(state: MatchState, att: TeamState, def: TeamState): void {
  if (state.zone !== 2) return;
  const rng = state.rng;
  const ratio = clamp(Math.pow(att.power.attack / Math.max(1, def.power.defense), 0.6), 0.65, 1.5);
  const shotProb = clamp(0.023 * att.effects.shotBias * ratio, 0.006, 0.1);
  if (rng.chance(shotProb)) {
    attemptShot(state, att, def, null, null);
  }
}

function playAction(state: MatchState): void {
  const att = sideTeam(state, state.possessionSide);
  const def = sideTeam(state, otherSide(state.possessionSide));
  const rng = state.rng;
  att.possessionTicks += 1;
  const zone = state.zone;

  const actor = pickActor(att, zone, rng);
  if (!actor) return;

  if (zone === 2) {
    determineShot(state, att, def);
    if (state.possessionSide !== att.side) return;

    const crossProb = clamp(0.115 * att.effects.crossBias, 0.02, 0.32);
    if (rng.chance(crossProb)) {
      playCross(state, att, def);
      return;
    }
  } else {
    const longChance = clamp(
      att.effects.longBallChance * (zone === 0 ? 1.15 : 0.7),
      0,
      0.5,
    );
    if (rng.chance(longChance)) {
      playLongBall(state, att, def, actor, zone);
      return;
    }
  }

  const dribbleChance = clamp(
    0.16 + 0.12 * (att.input.tactics.creativeFreedom / 100) + (zone === 2 ? 0.06 : 0),
    0.08,
    0.38,
  );
  if (rng.chance(dribbleChance)) {
    playDribble(state, att, def, actor, zone);
  } else {
    playPass(state, att, def, actor, zone);
  }
}

function performSubstitution(
  state: MatchState,
  team: TeamState,
  out: RuntimePlayer,
  inn: RuntimePlayer,
): boolean {
  const slot = team.slots.find((entry) => entry.playerId === out.data.id);
  if (!slot) return false;
  slot.playerId = inn.data.id;
  out.onPitch = false;
  out.slot = null;
  inn.onPitch = true;
  inn.slot = slot.spec;
  inn.cameOn = true;
  team.benchIds = team.benchIds.filter((id) => id !== inn.data.id);
  team.substitutesMade += 1;
  pushEvent(state, {
    type: "substitution",
    teamId: team.input.id,
    playerId: out.data.id,
    secondaryPlayerId: inn.data.id,
  });
  refreshPower(state, team);
  return true;
}

function pickBenchReplacement(team: TeamState, slot: FormationSlotSpec): RuntimePlayer | null {
  const bench = team.benchIds
    .map((id) => team.players.get(id))
    .filter((player): player is RuntimePlayer => Boolean(player && !player.sentOff && !player.injured));
  if (bench.length === 0) return null;
  let best: RuntimePlayer | null = null;
  let bestScore = -Infinity;
  for (const player of bench) {
    const score =
      playerSlotRating(player.data, slot.role) * (0.78 + 0.22 * (player.stamina / 100));
    if (score > bestScore) {
      bestScore = score;
      best = player;
    }
  }
  return best;
}

function removeInjuredPlayer(state: MatchState, team: TeamState, player: RuntimePlayer): void {
  player.injured = true;
  const replacement =
    team.substitutesMade < MAX_SUBSTITUTIONS && player.slot
      ? pickBenchReplacement(team, player.slot)
      : null;
  if (replacement && player.slot) {
    performSubstitution(state, team, player, replacement);
    return;
  }
  const slot = team.slots.find((entry) => entry.playerId === player.data.id);
  if (slot) slot.playerId = null;
  player.onPitch = false;
  player.slot = null;
  refreshPower(state, team);
}

function processInjury(state: MatchState, team: TeamState, player: RuntimePlayer): void {
  pushEvent(state, {
    type: "injury",
    teamId: team.input.id,
    playerId: player.data.id,
  });
  removeInjuredPlayer(state, team, player);
}

function processScheduledSubstitutions(state: MatchState, team: TeamState): void {
  for (const sub of team.plannedSubs) {
    if (sub.done || sub.minute > state.minute) continue;
    sub.done = true;
    if (team.substitutesMade >= MAX_SUBSTITUTIONS) continue;
    const out = team.players.get(sub.playerOutId);
    const inn = team.players.get(sub.playerInId);
    if (!out || !inn) continue;
    if (!out.onPitch || out.sentOff || out.injured) continue;
    if (inn.onPitch || inn.sentOff || !team.benchIds.includes(inn.data.id)) continue;
    performSubstitution(state, team, out, inn);
  }
}

function autoSubstitute(state: MatchState, team: TeamState, threshold: number): void {
  if (team.substitutesMade >= MAX_SUBSTITUTIONS) return;
  const candidates = onPitchPlayers(team).filter(
    (player) =>
      player.slot &&
      player.slot.line !== "GK" &&
      !player.cameOn &&
      !player.injured &&
      player.stamina < threshold,
  );
  if (candidates.length === 0) return;
  const worst = candidates.reduce((lowest, player) =>
    player.stamina < lowest.stamina ? player : lowest,
  );
  if (!worst.slot) return;
  const replacement = pickBenchReplacement(team, worst.slot);
  if (!replacement) return;
  performSubstitution(state, team, worst, replacement);
}

function tickOnPitchPlayers(state: MatchState, team: TeamState): void {
  const players = onPitchPlayers(team);
  for (const player of players) {
    if (!player.onPitch) continue;
    player.minutes += 1;
    player.stats.minutes += 1;
    const isGk = player.slot?.line === "GK";
    const staminaAttr = player.data.attributes.stamina;
    const enduranceFactor = 1.35 - (staminaAttr / 20) * 0.75;
    const drain = (isGk ? 0.04 : 0.42) * enduranceFactor * team.effects.fatigueMult;
    player.stamina = clamp(player.stamina - drain, 1, 100);

    const injuryProb =
      0.00008 *
      (1 + (100 - player.stamina) / 80) *
      (0.5 + player.hidden.injuryProneness / 15) *
      (1 + 0.3 * (team.input.tactics.intensity / 100) + 0.15 * (team.input.tactics.pressing / 100));
    if (state.rng.chance(injuryProb)) {
      processInjury(state, team, player);
    }
  }
}

function playMinute(state: MatchState): void {
  for (const side of SIDE_KEYS) {
    const team = sideTeam(state, side);
    processScheduledSubstitutions(state, team);
    const threshold = AUTO_SUB_MINUTES[state.minute];
    if (threshold) autoSubstitute(state, team, threshold);
  }
  refreshBoth(state);

  const actions = state.rng.int(3, 7);
  for (let i = 0; i < actions; i += 1) {
    playAction(state);
    if (state.possessionSide !== state.home.side && state.possessionSide !== state.away.side) break;
  }

  for (const side of SIDE_KEYS) {
    tickOnPitchPlayers(state, sideTeam(state, side));
  }
}

export interface SimulateMatchOptions {
  seed?: string | number;
}

/** Opaque handle of a match that can be played half by half. */
export interface MatchSession {
  readonly homeTeamId: string;
  readonly awayTeamId: string;
  readonly seed: string;
}

const sessionStates = new WeakMap<MatchSession, MatchState>();

function sessionState(session: MatchSession): MatchState {
  const state = sessionStates.get(session);
  if (!state) throw new Error("Invalid match session");
  return state;
}

export interface MatchSnapshot {
  homeTeamId: string;
  awayTeamId: string;
  homeGoals: number;
  awayGoals: number;
  minute: number;
  extraMinute: number;
  events: MatchEvent[];
  stats: { home: TeamMatchStats; away: TeamMatchStats };
}

export interface MatchPlayerState {
  playerId: string;
  name: string;
  role: PlayerRole;
  onPitch: boolean;
  sentOff: boolean;
  injured: boolean;
  minutes: number;
  /** Current condition, 0-100. */
  stamina: number;
  /** Live match rating, 4-10 (6 before the final whistle). */
  rating: number;
  goals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
}

export interface MatchTeamPlayers {
  teamId: string;
  onPitch: MatchPlayerState[];
  bench: MatchPlayerState[];
  substitutesMade: number;
  substitutionsLeft: number;
}

export interface SubstitutionResult {
  ok: boolean;
  message: string;
}

function teamForSession(state: MatchState, teamId: string): TeamState {
  if (teamId === state.home.input.id) return state.home;
  if (teamId === state.away.input.id) return state.away;
  throw new Error(`Unknown team for match session: ${teamId}`);
}

/** Create a match session and emit the kickoff event. */
export function startMatch(
  homeInput: SimTeamInput,
  awayInput: SimTeamInput,
  options: SimulateMatchOptions = {},
): MatchSession {
  if (homeInput.id === awayInput.id) {
    throw new Error("simulateMatch: home and away teams need different ids");
  }
  const seed =
    options.seed !== undefined
      ? String(options.seed)
      : `openfoot:${homeInput.id}:${awayInput.id}`;
  const rng = createRng(seed);

  const home = buildTeam(homeInput, "home");
  const away = buildTeam(awayInput, "away");
  home.form = clamp(1 + rng.normal(0, 0.14), 0.72, 1.35);
  away.form = clamp(1 + rng.normal(0, 0.14), 0.72, 1.35);
  const possessionSide: Side = rng.chance(0.5) ? "home" : "away";
  const state: MatchState = {
    rng,
    home,
    away,
    possessionSide,
    zone: 1,
    counterTicks: 0,
    counterSide: null,
    events: [],
    minute: 0,
    extraMinute: 0,
    firstKickSide: possessionSide,
    firstHalfPlayed: false,
    secondHalfStarted: false,
    secondHalfNextMinute: 46,
    secondHalfPlayed: false,
  };
  refreshBoth(state);
  pushEvent(state, { type: "kickoff", teamId: home.input.id });

  const session: MatchSession = {
    homeTeamId: home.input.id,
    awayTeamId: away.input.id,
    seed,
  };
  sessionStates.set(session, state);
  return session;
}

/** Current score, stats and events of a match session. */
export function getMatchSnapshot(session: MatchSession): MatchSnapshot {
  const state = sessionState(session);
  const totalTicks = state.home.possessionTicks + state.away.possessionTicks;
  const homePct =
    totalTicks > 0 ? Math.round((state.home.possessionTicks / totalTicks) * 100) : 50;
  return {
    homeTeamId: state.home.input.id,
    awayTeamId: state.away.input.id,
    homeGoals: state.home.score,
    awayGoals: state.away.score,
    minute: state.minute,
    extraMinute: state.extraMinute,
    events: state.events.map((event) => ({ ...event })),
    stats: {
      home: { ...state.home.stats, possessionPct: homePct, goals: state.home.score },
      away: { ...state.away.stats, possessionPct: 100 - homePct, goals: state.away.score },
    },
  };
}

/** On-pitch players and available bench players of one team. */
export function getMatchTeamPlayers(
  session: MatchSession,
  teamId: string,
): MatchTeamPlayers {
  const state = sessionState(session);
  const team = teamForSession(state, teamId);
  const toState = (player: RuntimePlayer): MatchPlayerState => ({
    playerId: player.data.id,
    name: player.data.name,
    role: player.data.role,
    onPitch: player.onPitch,
    sentOff: player.sentOff,
    injured: player.injured,
    minutes: player.minutes,
    stamina: Math.round(player.stamina),
    rating: Math.round(clamp(6 + player.ratingDelta, 4, 10) * 10) / 10,
    goals: player.stats.goals,
    assists: player.stats.assists,
    yellowCards: player.stats.yellowCards,
    redCards: player.stats.redCards,
  });
  const onPitch = onPitchPlayers(team).map(toState);
  const bench = team.benchIds
    .map((id) => team.players.get(id))
    .filter(
      (player): player is RuntimePlayer =>
        Boolean(player && !player.onPitch && !player.sentOff && !player.injured),
    )
    .map(toState);
  return {
    teamId,
    onPitch,
    bench,
    substitutesMade: team.substitutesMade,
    substitutionsLeft: Math.max(0, MAX_SUBSTITUTIONS - team.substitutesMade),
  };
}

/**
 * Make a substitution for a team during a break in play (for example at
 * half-time). Returns ok=false with a reason when the change is not legal.
 */
export function substituteMatchPlayer(
  session: MatchSession,
  teamId: string,
  playerOutId: string,
  playerInId: string,
): SubstitutionResult {
  const state = sessionState(session);
  if (state.secondHalfPlayed) {
    return { ok: false, message: "La partita è già finita." };
  }
  const team = teamForSession(state, teamId);
  if (team.substitutesMade >= MAX_SUBSTITUTIONS) {
    return { ok: false, message: "Hai già usato tutte le 5 sostituzioni." };
  }
  if (playerOutId === playerInId) {
    return { ok: false, message: "Scegli due giocatori diversi." };
  }
  const out = team.players.get(playerOutId);
  const inn = team.players.get(playerInId);
  if (!out || !inn) {
    return { ok: false, message: "Giocatore non trovato." };
  }
  if (!out.onPitch || out.sentOff || out.injured) {
    return { ok: false, message: "Il giocatore da sostituire non è in campo." };
  }
  if (inn.onPitch || inn.sentOff || inn.injured || !team.benchIds.includes(inn.data.id)) {
    return { ok: false, message: "Il giocatore da inserire non è in panchina." };
  }
  const done = performSubstitution(state, team, out, inn);
  if (!done) {
    return { ok: false, message: "Sostituzione non valida." };
  }
  return {
    ok: true,
    message: `${inn.data.name} entra al posto di ${out.data.name}.`,
  };
}

/** Play minutes 1-45 plus first-half stoppage time and reach half-time. */
export function playFirstHalf(session: MatchSession): MatchSnapshot {
  const state = sessionState(session);
  if (state.firstHalfPlayed) {
    throw new Error("playFirstHalf: first half already played");
  }
  for (let minute = 1; minute <= 45; minute += 1) {
    state.minute = minute;
    state.extraMinute = 0;
    playMinute(state);
  }
  const firstStoppage = state.rng.int(1, 3);
  for (let extra = 1; extra <= firstStoppage; extra += 1) {
    state.minute = 45;
    state.extraMinute = extra;
    playMinute(state);
  }
  state.minute = 45;
  state.extraMinute = firstStoppage;
  pushEvent(state, { type: "halftime", teamId: state.home.input.id });
  state.firstHalfPlayed = true;
  return getMatchSnapshot(session);
}

function finalizeMatchResult(state: MatchState, seed: string): MatchResult {
  const { home, away } = state;
  const totalTicks = home.possessionTicks + away.possessionTicks;
  const homePct = totalTicks > 0 ? Math.round((home.possessionTicks / totalTicks) * 100) : 50;
  home.stats.possessionPct = homePct;
  away.stats.possessionPct = 100 - homePct;
  home.stats.goals = home.score;
  away.stats.goals = away.score;

  const players: Record<string, PlayerMatchStats> = {};
  for (const team of [home, away]) {
    for (const player of team.players.values()) {
      player.stats.rating =
        player.stats.minutes > 0
          ? Math.round(clamp(6 + player.ratingDelta, 4, 10) * 10) / 10
          : 0;
      player.stats.finalStamina = Math.round(player.stamina);
      players[player.data.id] = player.stats;
    }
  }

  return {
    homeTeamId: home.input.id,
    awayTeamId: away.input.id,
    homeGoals: home.score,
    awayGoals: away.score,
    seed,
    events: state.events,
    stats: { home: home.stats, away: away.stats },
    players,
  };
}

/** Play the opening of the second half. The other team kicks off. */
function beginSecondHalf(state: MatchState): void {
  if (state.secondHalfStarted) return;
  state.possessionSide = otherSide(state.firstKickSide);
  state.zone = 1;
  state.counterTicks = 0;
  state.counterSide = null;
  state.extraMinute = 0;
  state.secondHalfStarted = true;
}

/**
 * Play the second half up to and including `untilMinute` and stop for a
 * tactical break. Call playSecondHalf afterwards to finish the match.
 */
export function playSecondHalfUntil(
  session: MatchSession,
  untilMinute = 60,
): MatchSnapshot {
  const state = sessionState(session);
  if (!state.firstHalfPlayed) {
    throw new Error("playSecondHalfUntil: play the first half first");
  }
  if (state.secondHalfPlayed) {
    throw new Error("playSecondHalfUntil: second half already played");
  }
  if (untilMinute < state.secondHalfNextMinute) {
    throw new Error("playSecondHalfUntil: minute already played");
  }
  if (untilMinute >= 90) {
    throw new Error("playSecondHalfUntil: use playSecondHalf to finish the match");
  }
  beginSecondHalf(state);
  for (let minute = state.secondHalfNextMinute; minute <= untilMinute; minute += 1) {
    state.minute = minute;
    state.extraMinute = 0;
    playMinute(state);
    state.secondHalfNextMinute = minute + 1;
  }
  return getMatchSnapshot(session);
}

/**
 * Change a team's tactics during a match (between halves or at a break).
 * A formation change moves the players on the pitch to the new slots by
 * best fit.
 */
export function updateMatchTactics(
  session: MatchSession,
  teamId: string,
  tactics: Tactics,
): SubstitutionResult {
  const state = sessionState(session);
  if (state.secondHalfPlayed) {
    return { ok: false, message: "La partita è già finita." };
  }
  const team = teamForSession(state, teamId);
  if (tactics.formation !== team.input.tactics.formation) {
    applyFormationChange(team, tactics.formation);
  }
  team.input = { ...team.input, tactics: { ...tactics } };
  refreshPower(state, team);
  return { ok: true, message: "Tattica aggiornata per il resto della partita." };
}

/** Play the second half plus stoppage time and return the final result. */
export function playSecondHalf(session: MatchSession): MatchResult {
  const state = sessionState(session);
  if (!state.firstHalfPlayed) {
    throw new Error("playSecondHalf: play the first half first");
  }
  if (state.secondHalfPlayed) {
    throw new Error("playSecondHalf: second half already played");
  }

  beginSecondHalf(state);

  for (let minute = state.secondHalfNextMinute; minute <= 90; minute += 1) {
    state.minute = minute;
    state.extraMinute = 0;
    playMinute(state);
    state.secondHalfNextMinute = minute + 1;
  }
  const secondStoppage = state.rng.int(2, 5);
  for (let extra = 1; extra <= secondStoppage; extra += 1) {
    state.minute = 90;
    state.extraMinute = extra;
    playMinute(state);
  }

  state.minute = 90;
  state.extraMinute = secondStoppage;
  pushEvent(state, { type: "fulltime", teamId: state.home.input.id });
  state.secondHalfPlayed = true;
  return finalizeMatchResult(state, session.seed);
}

/** Simulate a full match, event by event, and return the coherent result. */
export function simulateMatch(
  homeInput: SimTeamInput,
  awayInput: SimTeamInput,
  options: SimulateMatchOptions = {},
): MatchResult {
  const session = startMatch(homeInput, awayInput, options);
  playFirstHalf(session);
  return playSecondHalf(session);
}
