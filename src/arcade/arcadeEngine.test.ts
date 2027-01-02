import { describe, expect, it } from "vitest";
import {
  EMPTY_ARCADE_INPUT,
  PITCH_LENGTH,
  PITCH_WIDTH,
  attackDirection,
  buildArcadeMatchResult,
  createArcadeGame,
  resolveArcadeSetPiece,
  startSecondHalf,
  stepArcadeGame,
  substituteArcadePlayer,
  type ArcadeGameState,
  type ArcadeInput,
  type ArcadeMatchSetup,
  type ArcadePlayerSetup,
  type ArcadeTeamSetup,
} from "./arcadeEngine";

function makeTeam(prefix: string, color: string): ArcadeTeamSetup {
  const slots: Array<{
    role: ArcadePlayerSetup["role"];
    x: number;
    y: number;
  }> = [
    { role: "GK", x: 0.5, y: 0.03 },
    { role: "RB", x: 0.85, y: 0.22 },
    { role: "CB", x: 0.62, y: 0.18 },
    { role: "CB", x: 0.38, y: 0.18 },
    { role: "LB", x: 0.15, y: 0.22 },
    { role: "CM", x: 0.72, y: 0.45 },
    { role: "CM", x: 0.5, y: 0.42 },
    { role: "CM", x: 0.28, y: 0.45 },
    { role: "RW", x: 0.82, y: 0.72 },
    { role: "ST", x: 0.5, y: 0.86 },
    { role: "LW", x: 0.18, y: 0.72 },
  ];
  const players: ArcadePlayerSetup[] = slots.map((slot, index) => ({
    id: `${prefix}${index + 1}`,
    name: `${prefix.toUpperCase()}${index + 1}`,
    role: slot.role,
    isGK: slot.role === "GK",
    slotX: slot.x,
    slotY: slot.y,
    speed: 9,
    shot: 13,
    pass: 13,
    tackle: 13,
    dribbling: 13,
    reflexes: 13,
    ability: 13,
  }));
  return {
    clubId: `club-${prefix}`,
    name: `Club ${prefix.toUpperCase()}`,
    abbreviation: prefix.toUpperCase(),
    primaryColor: color,
    secondaryColor: "#ffffff",
    formation: "4-3-3",
    mentality: "balanced",
    players,
  };
}

function makeSetup(overrides: Partial<ArcadeMatchSetup> = {}): ArcadeMatchSetup {
  return {
    fixtureId: "fixture-1",
    home: makeTeam("h", "#0000ff"),
    away: makeTeam("a", "#ff0000"),
    userTeamId: "club-h",
    userTeamIndex: 0,
    seed: "test-seed",
    halfRealSeconds: 10,
    seasonLabel: "2026/27",
    matchday: 1,
    totalMatchdays: 38,
    ...overrides,
  };
}

function run(
  game: ArcadeGameState,
  input: ArcadeInput,
  seconds: number,
): ArcadeGameState {
  const steps = Math.ceil(seconds / 0.04);
  for (let index = 0; index < steps; index += 1) {
    stepArcadeGame(game, input, 0.04);
  }
  return game;
}

function playerById(game: ArcadeGameState, id: string) {
  for (const team of game.teams) {
    for (const player of team.players) {
      if (player.id === id) return player;
    }
  }
  return null;
}

describe("arcade engine", () => {
  it("starts at the centre spot with the home kickoff controlled by the user", () => {
    const game = createArcadeGame(makeSetup());
    expect(game.phase).toBe("playing");
    expect(game.clock).toBe(0);
    expect(game.ball.x).toBe(PITCH_LENGTH / 2);
    expect(game.ball.y).toBe(PITCH_WIDTH / 2);
    expect(game.ball.ownerTeam).toBe(0);
    expect(game.controlledId).toBe(game.ball.ownerId);
    expect(game.teams[0].players).toHaveLength(11);
    expect(game.teams[1].players).toHaveLength(11);
  });

  it("moves the controlled player towards the input direction", () => {
    const game = createArcadeGame(makeSetup());
    const controlled = playerById(game, game.controlledId ?? "");
    expect(controlled).not.toBeNull();
    const startX = controlled!.x;
    run(game, { ...EMPTY_ARCADE_INPUT, dx: 1, sprint: true }, 0.6);
    expect(controlled!.x).toBeGreaterThan(startX + 2);
    expect(controlled!.stamina).toBeLessThan(100);
    expect(game.ball.ownerId).toBe(controlled!.id);
  });

  it("kicks the ball on pass and finds a teammate", () => {
    const game = createArcadeGame(makeSetup());
    const passerId = game.ball.ownerId ?? "";
    stepArcadeGame(game, { ...EMPTY_ARCADE_INPUT, pass: true }, 0.04);
    expect(game.ball.ownerId).toBeNull();
    expect(game.ball.passFromId).toBe(passerId);
    expect(game.teams[0].passesAttempted).toBe(1);
    let receiver = null;
    for (let index = 0; index < 80 && !receiver; index += 1) {
      stepArcadeGame(game, EMPTY_ARCADE_INPUT, 0.04);
      if (game.ball.ownerId) receiver = playerById(game, game.ball.ownerId);
    }
    expect(receiver).not.toBeNull();
    expect(receiver!.id).not.toBe(passerId);
  });

  it("records a goal when the ball crosses the line between the posts", () => {
    const game = createArcadeGame(makeSetup());
    game.ball.ownerId = null;
    game.ball.ownerTeam = null;
    game.ball.x = PITCH_LENGTH - 0.6;
    game.ball.y = PITCH_WIDTH / 2;
    game.ball.vx = 30;
    game.ball.vy = 0;
    game.ball.lastTouchId = "h10";
    game.ball.lastTouchTeam = 0;
    game.ball.passFromId = null;
    game.ball.passFromTeam = null;
    game.ball.shot = null;
    stepArcadeGame(game, EMPTY_ARCADE_INPUT, 0.04);
    expect(game.teams[0].score).toBe(1);
    expect(game.phase).toBe("goal");
    expect(game.lastGoal?.scorerName).toBe("H10");
    const goal = game.events.find((event) => event.type === "goal");
    expect(goal?.teamId).toBe("club-h");
    expect(goal?.minute).toBe(1);

    // After the goal pause the conceding team kicks off again.
    run(game, EMPTY_ARCADE_INPUT, 1.4);
    expect(game.phase).toBe("playing");
    expect(game.kickoffTeam).toBe(1);
    expect(game.ball.ownerTeam).toBe(1);
  });

  it("goes through half-time, swaps ends and finishes with a full MatchResult", () => {
    const game = createArcadeGame(makeSetup({ halfRealSeconds: 1 }));
    expect(attackDirection(game, 0)).toBe(1);
    run(game, EMPTY_ARCADE_INPUT, 1.08);
    expect(game.phase).toBe("halftime");
    expect(game.clock).toBe(45);
    startSecondHalf(game);
    expect(game.half).toBe(2);
    expect(game.phase).toBe("playing");
    expect(game.clock).toBe(45);
    expect(attackDirection(game, 0)).toBe(-1);
    expect(attackDirection(game, 1)).toBe(1);
    expect(game.kickoffTeam).toBe(1);
    run(game, EMPTY_ARCADE_INPUT, 1.12);
    expect(game.phase).toBe("fulltime");
    expect(game.clock).toBe(90);

    const result = buildArcadeMatchResult(game);
    expect(result.homeTeamId).toBe("club-h");
    expect(result.awayTeamId).toBe("club-a");
    expect(result.homeGoals).toBe(game.teams[0].score);
    expect(result.awayGoals).toBe(game.teams[1].score);
    expect(Object.keys(result.players)).toHaveLength(22);
    for (const entry of Object.values(result.players)) {
      expect(entry.minutes).toBe(90);
      expect(entry.rating).toBeGreaterThanOrEqual(3.5);
      expect(entry.rating).toBeLessThanOrEqual(9.5);
    }
    const possession =
      result.stats.home.possessionPct + result.stats.away.possessionPct;
    expect(possession).toBeGreaterThanOrEqual(99);
    expect(possession).toBeLessThanOrEqual(101);
    expect(result.stats.home.goals).toBe(result.homeGoals);
    expect(result.stats.away.goals).toBe(result.awayGoals);
  });

  it("credits a save to the keeper and a shot on target to the shooting team", () => {
    const game = createArcadeGame(makeSetup());
    game.ball.ownerId = null;
    game.ball.ownerTeam = null;
    game.ball.x = PITCH_LENGTH - 9;
    game.ball.y = PITCH_WIDTH / 2;
    game.ball.vx = -6;
    game.ball.vy = 0;
    game.ball.lastTouchId = "h10";
    game.ball.lastTouchTeam = 0;
    game.ball.passFromId = null;
    game.ball.passFromTeam = null;
    game.ball.passTargetId = null;
    game.ball.shot = { team: 0, playerId: "h10", xg: 0.2, situation: "openPlay" };
    game.teams[0].shots += 1;
    stepArcadeGame(game, EMPTY_ARCADE_INPUT, 0.04);
    expect(game.ball.ownerTeam).toBe(1);
    expect(game.teams[1].saves).toBe(1);
    expect(game.teams[0].shotsOnTarget).toBe(1);
    expect(game.teams[1].shotsOnTarget).toBe(0);
    expect(playerById(game, "a1")?.stats.saves).toBe(1);
  });

  it("is deterministic for the same setup and the same inputs", () => {
    const play = () => {
      const game = createArcadeGame(makeSetup());
      run(game, { ...EMPTY_ARCADE_INPUT, dx: 1, sprint: true }, 0.4);
      run(game, { ...EMPTY_ARCADE_INPUT, shoot: true }, 0.25);
      run(game, EMPTY_ARCADE_INPUT, 0.6);
      return {
        result: JSON.stringify(buildArcadeMatchResult(game)),
        ballX: game.ball.x,
        ballY: game.ball.y,
      };
    };
    const first = play();
    const second = play();
    expect(first.result).toBe(second.result);
    expect(first.ballX).toBeCloseTo(second.ballX, 6);
    expect(first.ballY).toBeCloseTo(second.ballY, 6);
  });

  it("counts a shot, its xG and the target when the user releases the shoot button", () => {
    const game = createArcadeGame(makeSetup());
    run(game, { ...EMPTY_ARCADE_INPUT, shoot: true }, 0.3);
    expect(game.teams[0].shots).toBe(0);
    stepArcadeGame(game, EMPTY_ARCADE_INPUT, 0.04);
    expect(game.ball.ownerId).toBeNull();
    expect(game.ball.shot).not.toBeNull();
    expect(game.ball.shot?.team).toBe(0);
    expect(game.teams[0].shots).toBe(1);
    expect(game.teams[0].xg).toBeGreaterThan(0);
    expect(game.teams[0].xg).toBeLessThan(0.8);
  });

  it("substitutes a bench player and keeps both players in the match result", () => {
    const setup = makeSetup();
    setup.home.bench = [
      {
        id: "h-sub",
        name: "SUB",
        role: "ST",
        isGK: false,
        slotX: 0.5,
        slotY: 0.5,
        speed: 10,
        shot: 15,
        pass: 12,
        tackle: 8,
        dribbling: 14,
        reflexes: 5,
        ability: 14,
      },
    ];
    const game = createArcadeGame(setup);
    expect(game.teams[0].bench).toHaveLength(1);
    expect(game.teams[0].substitutionsLeft).toBe(5);
    const result = substituteArcadePlayer(game, 0, "h10", "h-sub");
    expect(result.ok).toBe(true);
    expect(game.teams[0].players.some((player) => player.id === "h-sub")).toBe(true);
    expect(game.teams[0].players.some((player) => player.id === "h10")).toBe(false);
    expect(game.teams[0].bench).toHaveLength(0);
    expect(game.teams[0].substitutionsLeft).toBe(4);
    expect(
      game.events.some(
        (event) =>
          event.type === "substitution" &&
          event.playerId === "h10" &&
          event.secondaryPlayerId === "h-sub",
      ),
    ).toBe(true);
    expect(substituteArcadePlayer(game, 0, "h9", "missing").ok).toBe(false);
    run(game, EMPTY_ARCADE_INPUT, 0.2);
    const built = buildArcadeMatchResult(game);
    expect(built.players["h10"]?.started).toBe(true);
    expect(built.players["h10"]?.minutes).toBeLessThanOrEqual(2);
    expect(built.players["h-sub"]?.started).toBe(false);
    expect(built.players["h-sub"]?.minutes).toBe(90);
  });

  it("resolves a user penalty mini-game with the chosen zone", () => {
    const game = createArcadeGame(makeSetup());
    stepArcadeGame(game, EMPTY_ARCADE_INPUT, 0.04);
    const taker = playerById(game, "h10")!;
    game.phase = "setpiece";
    game.ball.ownerId = null;
    game.ball.ownerTeam = null;
    game.ball.x = PITCH_LENGTH - 11;
    game.ball.y = PITCH_WIDTH / 2;
    game.ball.vx = 0;
    game.ball.vy = 0;
    game.setPiece = {
      kind: "penalty",
      team: 0,
      takerId: taker.id,
      x: PITCH_LENGTH - 11,
      y: PITCH_WIDTH / 2,
    };
    // Time is frozen while the user chooses the zone.
    const clockBefore = game.clock;
    run(game, EMPTY_ARCADE_INPUT, 0.5);
    expect(game.phase).toBe("setpiece");
    expect(game.clock).toBe(clockBefore);
    expect(game.setPiece?.outcome).toBeUndefined();

    const scoreBefore = game.teams[0].score;
    resolveArcadeSetPiece(game, 1);
    const setPiece = game.setPiece;
    expect(setPiece?.chosenZone).toBe(1);
    expect(setPiece?.outcome).toBeDefined();
    expect(setPiece?.outcomeText).toBeTruthy();
    const outcome = setPiece!.outcome!;
    // Wait for the outcome to be applied (the timer ticks one substep per step).
    run(game, EMPTY_ARCADE_INPUT, 3);
    if (outcome === "goal") {
      expect(game.teams[0].score).toBe(scoreBefore + 1);
      expect(game.phase).toBe("goal");
      expect(
        game.events.some(
          (event) => event.type === "goal" && event.situation === "penalty",
        ),
      ).toBe(true);
      expect(taker.stats.goals).toBeGreaterThanOrEqual(1);
    } else {
      expect(game.teams[0].score).toBe(scoreBefore);
      expect(game.phase).toBe("playing");
    }
  });
});
