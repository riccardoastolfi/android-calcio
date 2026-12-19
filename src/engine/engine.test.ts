import { describe, expect, it } from "vitest";
import {
  createAttributes,
  roleFamiliarity,
  roleRating,
  createRng,
  createTactics,
  autoPickLineup,
  FORMATION_NAMES,
  getFormationSlots,
  validateLineup,
  simulateMatch,
  deriveTacticEffects,
  DEFAULT_TACTICS,
  type Attributes,
  type FormationName,
  type MatchResult,
  type PlayerRole,
  type SimPlayer,
  type SimTeamInput,
  type Tactics,
} from "./index";

function attrs(base: number, overrides: Partial<Attributes> = {}): Attributes {
  return createAttributes(overrides, base);
}

function makePlayer(
  id: string,
  role: PlayerRole,
  level: number,
  overrides: Partial<Attributes> = {},
  condition = 100,
): SimPlayer {
  return {
    id,
    name: id,
    role,
    attributes: attrs(level, overrides),
    condition,
    morale: 70,
  };
}

function buildFormationPlayerId(teamId: string, slotId: string): string {
  return `${teamId}-${slotId}`;
}

function makeTeam(
  id: string,
  options: {
    level?: number;
    formation?: FormationName;
    tactics?: Partial<Tactics>;
    condition?: number;
    overrides?: Partial<Attributes>;
  } = {},
): SimTeamInput {
  const level = options.level ?? 12;
  const formation = options.formation ?? "4-4-2";
  const condition = options.condition ?? 100;
  const tactics = createTactics(formation, options.tactics);
  const slots = getFormationSlots(formation);
  const players: SimPlayer[] = slots.map((slot) =>
    makePlayer(
      buildFormationPlayerId(id, slot.id),
      slot.role,
      level,
      options.overrides ?? {},
      condition,
    ),
  );
  const benchRoles: PlayerRole[] = ["GK", "CB", "LB", "CM", "RM", "ST", "ST"];
  benchRoles.forEach((role, index) => {
    players.push(
      makePlayer(`bench-${id}-${index + 1}`, role, level - 1, options.overrides ?? {}, condition),
    );
  });
  return { id, name: id, players, tactics };
}

interface Aggregate {
  matches: number;
  homeWins: number;
  awayWins: number;
  draws: number;
  totalGoals: number;
  homeGoals: number;
  awayGoals: number;
  homeShots: number;
  awayShots: number;
  homeSot: number;
  awaySot: number;
  homeXg: number;
  awayXg: number;
  homePoss: number;
  homePassesAttempted: number;
  homePassesCompleted: number;
  homeFouls: number;
  homeYellow: number;
  homeCorners: number;
  homeFinalStaminaOfStarters: number;
  homeSubs: number;
  totalSubs: number;
  totalInjuries: number;
  redCards: number;
}

function emptyAggregate(): Aggregate {
  return {
    matches: 0,
    homeWins: 0,
    awayWins: 0,
    draws: 0,
    totalGoals: 0,
    homeGoals: 0,
    awayGoals: 0,
    homeShots: 0,
    awayShots: 0,
    homeSot: 0,
    awaySot: 0,
    homeXg: 0,
    awayXg: 0,
    homePoss: 0,
    homePassesAttempted: 0,
    homePassesCompleted: 0,
    homeFouls: 0,
    homeYellow: 0,
    homeCorners: 0,
    homeFinalStaminaOfStarters: 0,
    homeSubs: 0,
    totalSubs: 0,
    totalInjuries: 0,
    redCards: 0,
  };
}

function addToAggregate(agg: Aggregate, result: MatchResult): void {
  agg.matches += 1;
  agg.totalGoals += result.homeGoals + result.awayGoals;
  agg.homeGoals += result.homeGoals;
  agg.awayGoals += result.awayGoals;
  if (result.homeGoals > result.awayGoals) agg.homeWins += 1;
  else if (result.homeGoals < result.awayGoals) agg.awayWins += 1;
  else agg.draws += 1;
  agg.homeShots += result.stats.home.shots;
  agg.awayShots += result.stats.away.shots;
  agg.homeSot += result.stats.home.shotsOnTarget;
  agg.awaySot += result.stats.away.shotsOnTarget;
  agg.homeXg += result.stats.home.xg;
  agg.awayXg += result.stats.away.xg;
  agg.homePoss += result.stats.home.possessionPct;
  agg.homePassesAttempted += result.stats.home.passesAttempted;
  agg.homePassesCompleted += result.stats.home.passesCompleted;
  agg.homeFouls += result.stats.home.fouls;
  agg.homeYellow += result.stats.home.yellowCards;
  agg.homeCorners += result.stats.home.corners;
  let subEvents = 0;
  let injuryEvents = 0;
  let redEvents = 0;
  for (const event of result.events) {
    if (event.type === "substitution") {
      subEvents += 1;
      if (event.teamId === result.homeTeamId) agg.homeSubs += 1;
    }
    if (event.type === "injury") injuryEvents += 1;
    if (event.type === "redCard" || event.type === "secondYellow") redEvents += 1;
  }
  agg.totalSubs += subEvents;
  agg.totalInjuries += injuryEvents;
  agg.redCards += redEvents;
  for (const stat of Object.values(result.players)) {
    if (stat.teamId === result.homeTeamId && stat.started) {
      agg.homeFinalStaminaOfStarters += stat.finalStamina;
    }
  }
}

describe("seeded RNG", () => {
  it("is deterministic for the same seed and differs across seeds", () => {
    const a = createRng("match-1");
    const b = createRng("match-1");
    const c = createRng("match-2");
    const seqA = Array.from({ length: 20 }, () => a.next());
    const seqB = Array.from({ length: 20 }, () => b.next());
    const seqC = Array.from({ length: 20 }, () => c.next());
    expect(seqA).toEqual(seqB);
    expect(seqA).not.toEqual(seqC);
  });

  it("produces values in range and a plausible uniform distribution", () => {
    const rng = createRng(12345);
    let hits = 0;
    const buckets = new Array<number>(10).fill(0);
    for (let i = 0; i < 20000; i += 1) {
      const value = rng.next();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
      buckets[Math.floor(value * 10)] += 1;
      if (rng.chance(0.3)) hits += 1;
    }
    expect(Math.abs(hits / 20000 - 0.3)).toBeLessThan(0.02);
    for (const bucket of buckets) {
      expect(bucket).toBeGreaterThan(1700);
      expect(bucket).toBeLessThan(2300);
    }
  });

  it("respects weights, ints and forked streams", () => {
    const rng = createRng("weights");
    let high = 0;
    for (let i = 0; i < 5000; i += 1) {
      if (rng.weighted(["a", "b"], [1, 4]) === "b") high += 1;
      const n = rng.int(3, 5);
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThanOrEqual(5);
    }
    expect(high / 5000).toBeGreaterThan(0.76);
    expect(high / 5000).toBeLessThan(0.84);
    const parent = createRng("parent");
    const childA = parent.fork("one");
    const childB = parent.fork("two");
    expect(childA.next()).not.toBe(childB.next());
  });
});

describe("attributes and role fit", () => {
  it("uses role weights instead of a plain average", () => {
    const attributes = attrs(10, {
      finishing: 19,
      composure: 18,
      positioning: 17,
      heading: 16,
      tackling: 3,
      marking: 3,
      passing: 5,
    });
    const asStriker = roleRating(attributes, "ST");
    const asCentreBack = roleRating(attributes, "CB");
    expect(asStriker).toBeGreaterThan(asCentreBack + 2);
    expect(asStriker).not.toBe(asCentreBack);
  });

  it("penalises players used out of position", () => {
    expect(roleFamiliarity("ST", "ST").multiplier).toBe(1);
    expect(roleFamiliarity("ST", "ST", ["ST"]).level).toBe(1);
    expect(roleFamiliarity("ST", "CM", ["ST"]).multiplier).toBeCloseTo(0.94);
    expect(roleFamiliarity("CM", "RW").multiplier).toBeGreaterThan(roleFamiliarity("CB", "ST").multiplier);
    expect(roleFamiliarity("GK", "ST").multiplier).toBeLessThan(0.5);
    expect(roleFamiliarity("ST", "GK").multiplier).toBeLessThan(0.5);
  });

  it("auto-picks a valid lineup with a natural goalkeeper first", () => {
    const team = makeTeam("home");
    const lineup = autoPickLineup(team.players, "4-4-2");
    expect(lineup).toHaveLength(11);
    const ids = lineup.map((entry) => entry.playerId);
    expect(new Set(ids).size).toBe(11);
    const gkSlot = lineup.find((entry) => entry.slot.role === "GK");
    const gkPlayer = team.players.find((player) => player.id === gkSlot?.playerId);
    expect(gkPlayer?.role).toBe("GK");
  });

  it("validates lineups and reports errors", () => {
    const team = makeTeam("home");
    const lineup = autoPickLineup(team.players, "4-4-2");
    const map = Object.fromEntries(lineup.map((entry) => [entry.slot.id, entry.playerId]));
    expect(validateLineup("4-4-2", map, team.players).valid).toBe(true);
    const duplicated = { ...map, st2: map.st1 };
    const invalid = validateLineup("4-4-2", duplicated, team.players);
    expect(invalid.valid).toBe(false);
    expect(invalid.errors.join(" ")).toContain("more than one slot");
    const incomplete = { ...map };
    delete incomplete.gk;
    expect(validateLineup("4-4-2", incomplete, team.players).valid).toBe(false);
  });
});

describe("match engine determinism and coherence", () => {
  it("returns the same result for the same seed", () => {
    const home = makeTeam("home", { level: 13 });
    const away = makeTeam("away", { level: 11 });
    const first = simulateMatch(home, away, { seed: "repeatable" });
    const second = simulateMatch(home, away, { seed: "repeatable" });
    expect(second).toEqual(first);
    const other = simulateMatch(home, away, { seed: "different" });
    expect(other.events.length).toBeGreaterThan(0);
    expect(JSON.stringify(other)).not.toBe(JSON.stringify(first));
  });

  it("throws for invalid lineups and duplicate players", () => {
    const home = makeTeam("home");
    const away = makeTeam("away");
    const lineup = autoPickLineup(home.players, "4-4-2");
    const map = Object.fromEntries(lineup.map((entry) => [entry.slot.id, entry.playerId]));
    const broken = { ...home, lineup: { ...map, st2: map.st1 } };
    expect(() => simulateMatch(broken, away, { seed: 1 })).toThrow(/invalid lineup/);
    const notEnough = { ...home, players: home.players.slice(0, 10), lineup: undefined };
    expect(() => simulateMatch(notEnough, away, { seed: 1 })).toThrow(/at least 11 players/);
  });

  it("keeps events, stats, xG and player lines coherent", () => {
    const home = makeTeam("home", { level: 13 });
    const away = makeTeam("away", { level: 11 });

    for (let i = 0; i < 40; i += 1) {
      const result = simulateMatch(home, away, { seed: `coherence-${i}` });
      const events = result.events;

      // Kickoff, halftime and fulltime exist in chronological order.
      const typeOrder = events.map((event) => event.type);
      expect(typeOrder.indexOf("kickoff")).toBe(0);
      expect(typeOrder.indexOf("halftime")).toBeGreaterThan(0);
      expect(typeOrder.lastIndexOf("fulltime")).toBe(events.length - 1);
      for (let e = 1; e < events.length; e += 1) {
        const prev = events[e - 1];
        const current = events[e];
        const prevKey = prev.minute * 100 + prev.extraMinute;
        const currKey = current.minute * 100 + current.extraMinute;
        expect(currKey).toBeGreaterThanOrEqual(prevKey);
      }

      // Score equals goal events and summed player goals.
      for (const side of ["home", "away"] as const) {
        const teamId = side === "home" ? result.homeTeamId : result.awayTeamId;
        const score = side === "home" ? result.homeGoals : result.awayGoals;
        const teamStats = result.stats[side];
        expect(teamStats.goals).toBe(score);

        const goalEvents = events.filter((event) => event.type === "goal" && event.teamId === teamId);
        expect(goalEvents).toHaveLength(score);

        let playerGoals = 0;
        let playerShots = 0;
        let playerSot = 0;
        let playerXg = 0;
        let playerAssists = 0;
        let playerYellow = 0;
        let playerRed = 0;
        let playerSaves = 0;
        let playerMinutes = 0;
        for (const stat of Object.values(result.players)) {
          if (stat.teamId !== teamId) continue;
          playerGoals += stat.goals;
          playerShots += stat.shots;
          playerSot += stat.shotsOnTarget;
          playerXg += stat.xg;
          playerAssists += stat.assists;
          playerYellow += stat.yellowCards;
          playerRed += stat.redCards;
          playerSaves += stat.saves;
          playerMinutes += stat.minutes;
        }
        expect(playerGoals).toBe(score);
        expect(playerShots).toBe(teamStats.shots);
        expect(playerSot).toBe(teamStats.shotsOnTarget);
        expect(playerXg).toBeCloseTo(teamStats.xg, 6);
        expect(playerSaves).toBe(teamStats.saves);
        expect(playerYellow).toBe(teamStats.yellowCards);
        expect(playerRed).toBe(teamStats.redCards);
        expect(playerMinutes).toBeLessThanOrEqual(16 * 98);

        // Assists on goal events match player assist counters.
        const assistedGoals = goalEvents.filter((event) => Boolean(event.secondaryPlayerId));
        expect(assistedGoals.length).toBeGreaterThanOrEqual(0);
        expect(playerAssists).toBe(assistedGoals.length);

        // Shot-type events carry xG and add up to team xG.
        const shotEvents = events.filter(
          (event) =>
            event.teamId === teamId &&
            ["goal", "shotSaved", "shotMissed", "shotBlocked", "penaltyMissed"].includes(event.type),
        );
        expect(shotEvents).toHaveLength(teamStats.shots);
        const eventXg = shotEvents.reduce((sum, event) => sum + (event.xg ?? 0), 0);
        expect(eventXg).toBeCloseTo(teamStats.xg, 6);
        const onTargetEvents = shotEvents.filter(
          (event) => event.type === "goal" || event.type === "shotSaved",
        );
        expect(onTargetEvents).toHaveLength(teamStats.shotsOnTarget);
        for (const event of shotEvents) {
          expect(event.xg ?? 0).toBeGreaterThan(0);
          expect(event.xg ?? 0).toBeLessThanOrEqual(0.92);
        }

        const teamFeatured = Object.values(result.players).filter(
          (stat) => stat.minutes > 0 && stat.teamId === teamId,
        );
        expect(teamFeatured.length).toBeLessThanOrEqual(16);

        // Card counters match card events.
        const yellowEvents = events.filter(
          (event) =>
            event.teamId === teamId &&
            (event.type === "yellowCard" || event.type === "secondYellow"),
        );
        const redEvents = events.filter(
          (event) =>
            event.teamId === teamId &&
            (event.type === "redCard" || event.type === "secondYellow"),
        );
        expect(yellowEvents).toHaveLength(teamStats.yellowCards);
        expect(redEvents).toHaveLength(teamStats.redCards);
      }

      expect(result.stats.home.possessionPct + result.stats.away.possessionPct).toBe(100);

      // Expelled players take no further part in the match.
      for (const [index, event] of events.entries()) {
        if (event.type !== "redCard" && event.type !== "secondYellow") continue;
        expect(event.playerId).toBeTruthy();
        const playerId = event.playerId;
        const later = events.slice(index + 1);
        for (const next of later) {
          if (next.type === "fulltime" || next.type === "halftime") continue;
          expect(next.playerId).not.toBe(playerId);
          expect(next.secondaryPlayerId).not.toBe(playerId);
        }
      }

      // Substituted-out players do not appear after leaving; subs-in do not appear before.
      for (const [index, event] of events.entries()) {
        if (event.type !== "substitution") continue;
        const outId = event.playerId;
        const inId = event.secondaryPlayerId;
        expect(outId).toBeTruthy();
        expect(inId).toBeTruthy();
        const later = events.slice(index + 1);
        for (const next of later) {
          expect(next.playerId).not.toBe(outId);
          expect(next.secondaryPlayerId).not.toBe(outId);
        }
        const earlier = events.slice(0, index);
        for (const prev of earlier) {
          expect(prev.playerId).not.toBe(inId);
          expect(prev.secondaryPlayerId).not.toBe(inId);
        }
        const outStats = result.players[outId as string];
        const inStats = result.players[inId as string];
        expect(outStats?.started).toBe(true);
        expect(inStats?.started).toBe(false);
      }

      // No player plays more than 90 + stoppage, and no more than 16 players per team feature.
      for (const stat of Object.values(result.players)) {
        expect(stat.minutes).toBeLessThanOrEqual(98);
        if (stat.minutes === 0) expect(stat.rating).toBe(0);
        else {
          expect(stat.rating).toBeGreaterThanOrEqual(4);
          expect(stat.rating).toBeLessThanOrEqual(10);
        }
      }
    }
  });

  it("records cards, substitutions, injuries over a sample of matches", () => {
    const home = makeTeam("home", { level: 12, tactics: { intensity: 85, pressing: 80 } });
    const away = makeTeam("away", { level: 12, tactics: { intensity: 85, pressing: 80 } });
    const agg = emptyAggregate();
    for (let i = 0; i < 120; i += 1) {
      addToAggregate(agg, simulateMatch(home, away, { seed: `physical-${i}` }));
    }
    expect(agg.homeYellow).toBeGreaterThan(20);
    expect(agg.totalSubs).toBeGreaterThan(0);
    expect(agg.totalInjuries).toBeGreaterThan(0);
  });

  it("simulates every supported formation without errors", () => {
    for (const formation of FORMATION_NAMES) {
      const home = makeTeam("home", { formation, level: 12 });
      const away = makeTeam("away", { formation, level: 12 });
      for (let i = 0; i < 4; i += 1) {
        const result = simulateMatch(home, away, { seed: `${formation}-${i}` });
        expect(result.stats.home.shots).toBeGreaterThanOrEqual(0);
        expect(result.events.length).toBeGreaterThan(5);
        const players = Object.values(result.players).filter(
          (stat) => stat.teamId === result.homeTeamId && stat.started,
        );
        expect(players).toHaveLength(11);
      }
    }
  });
});

describe("match engine balance", () => {
  it("produces realistic aggregate football statistics for even teams", () => {
    const home = makeTeam("home", { level: 12 });
    const away = makeTeam("away", { level: 12 });
    const agg = emptyAggregate();
    const N = 500;
    for (let i = 0; i < N; i += 1) {
      addToAggregate(agg, simulateMatch(home, away, { seed: `calibration-${i}` }));
    }
    const avg = (value: number) => value / N;
    const homeWinPct = agg.homeWins / N;
    const awayWinPct = agg.awayWins / N;
    const drawPct = agg.draws / N;
    const avgGoals = avg(agg.totalGoals);
    const avgShots = avg(agg.homeShots + agg.awayShots) / 2;
    const avgSot = avg(agg.homeSot + agg.awaySot) / 2;
    const avgXg = avg(agg.homeXg + agg.awayXg) / 2;
    const passAccuracy = agg.homePassesCompleted / Math.max(1, agg.homePassesAttempted);
    const avgFouls = avg(agg.homeFouls);
    const avgYellow = avg(agg.homeYellow);
    const avgCorners = avg(agg.homeCorners);
    const avgPoss = avg(agg.homePoss);

    // Diagnostic output for calibration runs.
    console.info("[calibration]", {
      avgGoals: avgGoals.toFixed(2),
      homeWinPct: homeWinPct.toFixed(3),
      awayWinPct: awayWinPct.toFixed(3),
      drawPct: drawPct.toFixed(3),
      avgShots: avgShots.toFixed(1),
      avgSot: avgSot.toFixed(1),
      avgXg: avgXg.toFixed(2),
      passAccuracy: passAccuracy.toFixed(3),
      avgFouls: avgFouls.toFixed(1),
      avgYellow: avgYellow.toFixed(2),
      avgCorners: avgCorners.toFixed(1),
      avgPoss: avgPoss.toFixed(1),
      avgPasses: avg(agg.homePassesAttempted).toFixed(0),
      avgFinalStamina: avg(agg.homeFinalStaminaOfStarters / 11).toFixed(1),
      subsPerMatch: avg(agg.totalSubs).toFixed(1),
      injuriesPerMatch: avg(agg.totalInjuries).toFixed(2),
      redsPerMatch: avg(agg.redCards).toFixed(3),
    });

    expect(avgGoals).toBeGreaterThan(2.1);
    expect(avgGoals).toBeLessThan(3.4);
    expect(homeWinPct).toBeGreaterThan(awayWinPct + 0.04);
    expect(drawPct).toBeGreaterThan(0.15);
    expect(drawPct).toBeLessThan(0.36);
    expect(avgShots).toBeGreaterThan(7);
    expect(avgShots).toBeLessThan(22);
    expect(avgSot).toBeGreaterThan(2);
    expect(avgSot).toBeLessThan(9);
    expect(avgSot).toBeLessThan(avgShots);
    expect(avgXg).toBeGreaterThan(0.8);
    expect(avgXg).toBeLessThan(2.4);
    expect(passAccuracy).toBeGreaterThan(0.6);
    expect(passAccuracy).toBeLessThan(0.93);
    expect(avgFouls).toBeGreaterThan(5);
    expect(avgFouls).toBeLessThan(22);
    expect(avgYellow).toBeGreaterThan(0.7);
    expect(avgYellow).toBeLessThan(4.5);
    expect(avgCorners).toBeGreaterThan(1.5);
    expect(avgCorners).toBeLessThan(11);
    expect(Math.abs(avgPoss - 50)).toBeLessThan(3);
    // Goals and xG must agree in aggregate (xG is the conversion probability used).
    expect(Math.abs(agg.homeGoals - agg.homeXg) / Math.max(1, agg.homeXg)).toBeLessThan(0.15);
    expect(Math.abs(agg.awayGoals - agg.awayXg) / Math.max(1, agg.awayXg)).toBeLessThan(0.15);
  }, 60000);

  it("makes stronger teams win more often without making results certain", () => {
    const strong = makeTeam("strong", { level: 14 });
    const weak = makeTeam("weak", { level: 10 });
    let strongWins = 0;
    let weakWins = 0;
    let draws = 0;
    let strongGoalDiff = 0;
    const N = 240;
    for (let i = 0; i < N; i += 1) {
      const result = simulateMatch(strong, weak, { seed: `strength-${i}` });
      strongGoalDiff += result.homeGoals - result.awayGoals;
      if (result.homeGoals > result.awayGoals) strongWins += 1;
      else if (result.homeGoals < result.awayGoals) weakWins += 1;
      else draws += 1;
    }
    const strongWinPct = strongWins / N;
    const weakWinPct = weakWins / N;
    console.info("[strength]", {
      strongWinPct: strongWinPct.toFixed(3),
      weakWinPct: weakWinPct.toFixed(3),
      drawsPct: (draws / N).toFixed(3),
      avgGoalDiff: (strongGoalDiff / N).toFixed(2),
    });
    expect(strongWinPct).toBeGreaterThan(0.6);
    expect(strongWinPct).toBeLessThan(0.99);
    expect(weakWinPct).toBeGreaterThan(0.005);
    expect(weakWinPct).toBeLessThan(0.2);
    expect(strongGoalDiff / N).toBeGreaterThan(1);
  }, 60000);

  it("gives a moderate home advantage", () => {
    const home = makeTeam("home", { level: 12 });
    const away = makeTeam("away", { level: 12 });
    let homeWins = 0;
    let awayWins = 0;
    const N = 800;
    for (let i = 0; i < N; i += 1) {
      const result = simulateMatch(home, away, { seed: `venue-${i}` });
      if (result.homeGoals > result.awayGoals) homeWins += 1;
      if (result.homeGoals < result.awayGoals) awayWins += 1;
    }
    expect(homeWins / N).toBeGreaterThan(awayWins / N + 0.04);
    expect(homeWins / N).toBeLessThan(0.62);
  }, 60000);

  it("favours rotation and causes more fatigue and cards with high intensity", () => {
    const low = makeTeam("low", { tactics: { intensity: 5, pressing: 5 } });
    const high = makeTeam("high", { tactics: { intensity: 95, pressing: 95 } });
    let lowFouls = 0;
    let highFouls = 0;
    let lowStamina = 0;
    let highStamina = 0;
    let lowCards = 0;
    let highCards = 0;
    const N = 80;
    for (let i = 0; i < N; i += 1) {
      const result = simulateMatch(low, high, { seed: `intensity-${i}` });
      lowFouls += result.stats.home.fouls;
      highFouls += result.stats.away.fouls;
      lowCards += result.stats.home.yellowCards + result.stats.home.redCards;
      highCards += result.stats.away.yellowCards + result.stats.away.redCards;
      for (const stat of Object.values(result.players)) {
        if (stat.teamId !== low.id || !stat.started) continue;
        // Only compare players who completed the same participation.
        if (stat.minutes >= 60) lowStamina += stat.finalStamina;
      }
      for (const stat of Object.values(result.players)) {
        if (stat.teamId !== high.id || !stat.started) continue;
        if (stat.minutes >= 60) highStamina += stat.finalStamina;
      }
    }
    expect(highFouls).toBeGreaterThan(lowFouls * 1.15);
    expect(highCards).toBeGreaterThan(lowCards);
    expect(highStamina).toBeLessThan(lowStamina);
  }, 60000);
});

describe("tactics effects", () => {
  it("changes possession, passing and shot volume with the settings", () => {
    const balanced = deriveTacticEffects(DEFAULT_TACTICS, 0, 30);
    const highPress = deriveTacticEffects(createTactics("4-4-2", { pressing: 100 }), 0, 30);
    const lowPress = deriveTacticEffects(createTactics("4-4-2", { pressing: 0 }), 0, 30);
    expect(highPress.recoveryMult).toBeGreaterThan(lowPress.recoveryMult);
    expect(highPress.fatigueMult).toBeGreaterThan(lowPress.fatigueMult);
    expect(highPress.foulMult).toBeGreaterThan(lowPress.foulMult);

    const highLine = deriveTacticEffects(createTactics("4-4-2", { defensiveLine: 100 }), 0, 30);
    expect(highLine.highLineExposure).toBeGreaterThan(balanced.highLineExposure);
    expect(highLine.defenseMult).toBeLessThan(balanced.defenseMult);

    const direct = deriveTacticEffects(createTactics("4-4-2", { directness: 100 }), 0, 30);
    const patient = deriveTacticEffects(createTactics("4-4-2", { directness: 0 }), 0, 30);
    expect(direct.longBallChance).toBeGreaterThan(patient.longBallChance);
    expect(direct.shotBias).toBeGreaterThan(patient.shotBias);
    expect(direct.passAccuracyDelta).toBeLessThan(patient.passAccuracyDelta);

    const wide = deriveTacticEffects(createTactics("4-4-2", { width: 100, overlaps: 100 }), 0, 30);
    const narrow = deriveTacticEffects(createTactics("4-4-2", { width: 0, overlaps: 0 }), 0, 30);
    expect(wide.crossBias).toBeGreaterThan(narrow.crossBias);
    expect(wide.defenseMult).toBeLessThan(narrow.defenseMult);

    const counter = deriveTacticEffects(createTactics("4-4-2", { counterAttack: 100 }), 0, 30);
    expect(counter.counterXgMult).toBeGreaterThan(balanced.counterXgMult);

    // Mentality and game management: a leading team protects the result.
    const attacking = createTactics("4-4-2", { mentality: "attacking", gameManagement: 100 });
    const leading = deriveTacticEffects(attacking, 1, 80);
    const chasing = deriveTacticEffects(attacking, -1, 80);
    expect(chasing.attackMult).toBeGreaterThan(leading.attackMult);
    expect(leading.defenseMult).toBeGreaterThan(chasing.defenseMult);
  });

  it("turns possession settings into a real possession share", () => {
    const keepBall = makeTeam("home", { tactics: { possession: 95, directness: 10, tempo: 25 } });
    const directTeam = makeTeam("away", { tactics: { possession: 5, directness: 95, tempo: 85 } });
    let homePoss = 0;
    let homePasses = 0;
    let awayPasses = 0;
    const N = 120;
    for (let i = 0; i < N; i += 1) {
      const result = simulateMatch(keepBall, directTeam, { seed: `possession-${i}` });
      homePoss += result.stats.home.possessionPct;
      homePasses += result.stats.home.passesAttempted;
      awayPasses += result.stats.away.passesAttempted;
    }
    console.info("[tactics]", {
      homePossession: (homePoss / N).toFixed(1),
      homePasses: (homePasses / N).toFixed(0),
      awayPasses: (awayPasses / N).toFixed(0),
    });
    expect(homePoss / N).toBeGreaterThan(55);
    expect(homePasses).toBeGreaterThan(awayPasses);
  }, 60000);

  it("does not create a universally winning tactic", () => {
    const styles: Array<[string, Partial<Tactics>]> = [
      ["high press", { pressing: 100, intensity: 70, defensiveLine: 80 }],
      ["park the bus", { mentality: "veryDefensive", pressing: 20, defensiveLine: 20, tempo: 25 }],
      ["all out attack", { mentality: "veryAttacking", tempo: 90, creativeFreedom: 90, directness: 70 }],
      ["possession", { possession: 95, tempo: 35, pressing: 55 }],
      ["route one", { directness: 100, tempo: 80, width: 80, overlaps: 75 }],
    ];
    for (const [label, homeTactics] of styles) {
      let homeWins = 0;
      const N = 120;
      const home = makeTeam("home", { tactics: homeTactics });
      const away = makeTeam("away");
      for (let i = 0; i < N; i += 1) {
        const result = simulateMatch(home, away, { seed: `style-${label}-${i}` });
        if (result.homeGoals > result.awayGoals) homeWins += 1;
      }
      const winPct = homeWins / N;
      console.info("[style]", label, winPct.toFixed(3));
      // No style wins clearly more than balanced football over a large sample.
      expect(winPct).toBeGreaterThan(0.2);
      expect(winPct).toBeLessThan(0.68);
    }
  }, 60000);
});
