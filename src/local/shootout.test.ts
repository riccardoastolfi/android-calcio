import { describe, expect, it } from "vitest";
import {
  createShootout,
  isUserShootoutTurn,
  shootoutAiKick,
  shootoutPenalties,
  shootoutUserKick,
  type ShootoutState,
} from "./shootout";

function makeState(seed: string, userIsHome = true): ShootoutState {
  return createShootout({
    seed,
    userIsHome,
    home: {
      shooters: [
        { name: "Casa Uno", ability: 13 },
        { name: "Casa Due", ability: 12 },
        { name: "Casa Tre", ability: 11 },
        { name: "Casa Quattro", ability: 11 },
        { name: "Casa Cinque", ability: 10 },
      ],
      keeperAbility: 12,
    },
    away: {
      shooters: [
        { name: "Ospite Uno", ability: 12 },
        { name: "Ospite Due", ability: 12 },
        { name: "Ospite Tre", ability: 11 },
        { name: "Ospite Quattro", ability: 10 },
        { name: "Ospite Cinque", ability: 10 },
      ],
      keeperAbility: 11,
    },
  });
}

const CORNERS = ["left", "right", "center", "left", "right"] as const;

/** Play a full shootout with a fixed user policy. */
function playToEnd(initial: ShootoutState): ShootoutState {
  let state = initial;
  let guard = 0;
  while (!state.finished && guard < 60) {
    guard += 1;
    if (isUserShootoutTurn(state)) {
      const index = state.kicks.length;
      state = shootoutUserKick(state, CORNERS[index % CORNERS.length], 0.75);
    } else {
      state = shootoutAiKick(state);
    }
  }
  return state;
}

describe("penalty shootout", () => {
  it("alternates kicks starting with the home team", () => {
    const state = makeState("shootout-seed", false);
    // User is away: the home team (AI) kicks first.
    expect(state.nextTeam).toBe("home");
    expect(isUserShootoutTurn(state)).toBe(false);
    const afterAi = shootoutAiKick(state);
    expect(afterAi.nextTeam).toBe("away");
    expect(isUserShootoutTurn(afterAi)).toBe(true);
  });

  it("finishes with a winner and different penalties", () => {
    const finished = playToEnd(makeState("finish-seed"));
    expect(finished.finished).toBe(true);
    expect(finished.winner).not.toBeNull();
    const penalties = shootoutPenalties(finished);
    expect(penalties.home).not.toBe(penalties.away);
    expect(penalties.home + penalties.away).toBe(finished.kicks.filter((kick) => kick.scored).length);
    expect(finished.kicks.length).toBeGreaterThanOrEqual(6);
    expect(finished.kicks.length).toBeLessThanOrEqual(20);
  });

  it("is deterministic for the same seed and kicks", () => {
    const a = playToEnd(makeState("same-seed"));
    const b = playToEnd(makeState("same-seed"));
    expect(a.homeScore).toBe(b.homeScore);
    expect(a.awayScore).toBe(b.awayScore);
    expect(a.kicks.map((kick) => kick.scored)).toEqual(
      b.kicks.map((kick) => kick.scored),
    );
  });

  it("rejects a too strong or too weak user kick", () => {
    const state = makeState("power-seed");
    const over = shootoutUserKick(state, "left", 0.99);
    expect(over.kicks[0].scored).toBe(false);
    expect(over.kicks[0].text).toContain("Fuori");
    const weak = shootoutUserKick(state, "left", 0.1);
    expect(weak.kicks[0].scored).toBe(false);
    expect(weak.kicks[0].text).toContain("debole");
  });

  it("goes to sudden death when the first five kicks are tied", () => {
    let suddenDeath: ShootoutState | null = null;
    for (let index = 0; index < 400 && !suddenDeath; index += 1) {
      const state = makeState(`sudden-${index}`);
      let current = state;
      let guard = 0;
      while (!current.finished && guard < 10) {
        guard += 1;
        if (isUserShootoutTurn(current)) {
          current = shootoutUserKick(
            current,
            CORNERS[current.kicks.length % CORNERS.length],
            0.75,
          );
        } else {
          current = shootoutAiKick(current);
        }
      }
      if (!current.finished && current.kicks.length === 10) {
        suddenDeath = current;
      }
    }
    expect(suddenDeath).not.toBeNull();
    if (!suddenDeath) return;
    expect(suddenDeath.homeScore).toBe(suddenDeath.awayScore);
    const afterExtra = suddenDeath;
    const resolved = playToEnd({
      ...afterExtra,
      // Continue from the tied state with the same sequence.
    });
    expect(resolved.finished).toBe(true);
    expect(resolved.kicks.length).toBeGreaterThan(10);
  });

  it("can end early when the result is already decided", () => {
    let early: ShootoutState | null = null;
    for (let index = 0; index < 400 && !early; index += 1) {
      const state = playToEnd(makeState(`early-${index}`));
      if (state.kicks.length < 10) early = state;
    }
    expect(early).not.toBeNull();
    if (!early) return;
    expect(early.finished).toBe(true);
  });
});
