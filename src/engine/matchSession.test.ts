import { describe, expect, it } from "vitest";
import {
  createAttributes,
  createTactics,
  getFormationSlots,
  getMatchSnapshot,
  getMatchTeamPlayers,
  playFirstHalf,
  playSecondHalf,
  playSecondHalfUntil,
  simulateMatch,
  startMatch,
  substituteMatchPlayer,
  updateMatchTactics,
  type PlayerRole,
  type SimPlayer,
  type SimTeamInput,
} from "./index";

function makeTeam(id: string, level = 12): SimTeamInput {
  const formation = "4-4-2" as const;
  const tactics = createTactics(formation);
  const slots = getFormationSlots(formation);
  const players: SimPlayer[] = slots.map((slot) => ({
    id: `${id}-${slot.id}`,
    name: `${id} ${slot.label}`,
    role: slot.role,
    attributes: createAttributes({}, level),
    condition: 100,
    morale: 70,
  }));
  const benchRoles: PlayerRole[] = ["GK", "CB", "LB", "CM", "RM", "ST", "ST"];
  benchRoles.forEach((role, index) => {
    players.push({
      id: `${id}-bench-${index + 1}`,
      name: `${id} bench ${index + 1}`,
      role,
      attributes: createAttributes({}, level - 1),
      condition: 100,
      morale: 70,
    });
  });
  return { id, name: id, players, tactics };
}

describe("match session", () => {
  it("splits a match into two halves with the same result as simulateMatch", () => {
    const home = makeTeam("home");
    const away = makeTeam("away");
    const expected = simulateMatch(home, away, { seed: "split-seed" });

    const session = startMatch(home, away, { seed: "split-seed" });
    const firstHalf = playFirstHalf(session);
    expect(firstHalf.events[firstHalf.events.length - 1]?.type).toBe("halftime");
    expect(firstHalf.events.some((event) => event.type === "fulltime")).toBe(false);
    expect(() => playFirstHalf(session)).toThrow();

    const actual = playSecondHalf(session);
    expect(actual).toEqual(expected);
    expect(actual.events[actual.events.length - 1]?.type).toBe("fulltime");
  });

  it("requires the first half before the second half", () => {
    const session = startMatch(makeTeam("home"), makeTeam("away"), {
      seed: "order-seed",
    });
    expect(() => playSecondHalf(session)).toThrow();
  });

  it("allows a half-time substitution and reports it in the events", () => {
    const session = startMatch(makeTeam("home"), makeTeam("away"), {
      seed: "sub-seed",
    });
    playFirstHalf(session);

    const before = getMatchTeamPlayers(session, "home");
    expect(before.substitutionsLeft).toBe(5);
    expect(before.bench.length).toBeGreaterThan(0);

    const out = before.onPitch.find((player) => player.role !== "GK") ?? before.onPitch[0];
    const inn = before.bench[0];
    const result = substituteMatchPlayer(session, "home", out.playerId, inn.playerId);
    expect(result.ok).toBe(true);

    const after = getMatchTeamPlayers(session, "home");
    expect(after.substitutionsLeft).toBe(4);
    expect(after.onPitch.some((player) => player.playerId === inn.playerId)).toBe(true);
    expect(after.onPitch.some((player) => player.playerId === out.playerId)).toBe(false);

    const snapshot = getMatchSnapshot(session);
    const subEvent = snapshot.events.find(
      (event) => event.type === "substitution" && event.teamId === "home",
    );
    expect(subEvent?.playerId).toBe(out.playerId);
    expect(subEvent?.secondaryPlayerId).toBe(inn.playerId);

    const invalid = substituteMatchPlayer(session, "home", "missing", "missing");
    expect(invalid.ok).toBe(false);

    const final = playSecondHalf(session);
    expect(
      final.events.some(
        (event) => event.type === "substitution" && event.teamId === "home",
      ),
    ).toBe(true);
  });

  it("pauses the second half at minute 60 and matches simulateMatch after resuming", () => {
    const home = makeTeam("home");
    const away = makeTeam("away");
    const expected = simulateMatch(home, away, { seed: "break-seed" });

    const session = startMatch(home, away, { seed: "break-seed" });
    playFirstHalf(session);
    const part = playSecondHalfUntil(session, 60);
    expect(
      part.events.some((event) => event.minute > 60 && event.type !== "fulltime"),
    ).toBe(false);
    expect(() => playSecondHalfUntil(session, 60)).toThrow();

    const actual = playSecondHalf(session);
    expect(actual).toEqual(expected);
  });

  it("applies in-match tactics and formation changes at the break", () => {
    const session = startMatch(makeTeam("home"), makeTeam("away"), {
      seed: "tactics-seed",
    });
    playFirstHalf(session);
    playSecondHalfUntil(session, 60);

    const before = getMatchTeamPlayers(session, "home");
    const nextTactics = {
      ...createTactics("3-5-2"),
      mentality: "attacking" as const,
      pressing: 80,
    };
    const result = updateMatchTactics(session, "home", nextTactics);
    expect(result.ok).toBe(true);

    const after = getMatchTeamPlayers(session, "home");
    expect(after.onPitch.map((player) => player.playerId).sort()).toEqual(
      before.onPitch.map((player) => player.playerId).sort(),
    );

    const final = playSecondHalf(session);
    expect(final.events[final.events.length - 1]?.type).toBe("fulltime");
  });
});
