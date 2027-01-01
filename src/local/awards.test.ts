import { describe, expect, it } from "vitest";
import { calculateAge } from "../data/simAdapter";
import { getAllPlayers } from "./dataset";
import { seasonEndDate } from "./fixtures";
import { computeSeasonAwards } from "./history";

describe("season awards", () => {
  it("picks MVP, scorer, assister, goalkeeper and young player", () => {
    const players = getAllPlayers();
    const gk = players.find((player) => player.documented.positionGroup === "GK")!;
    const fwd = players.find(
      (player) => player.documented.positionGroup === "FWD" && player.id !== gk.id,
    )!;
    const mid = players.find(
      (player) =>
        player.documented.positionGroup === "MID" &&
        player.id !== gk.id &&
        player.id !== fwd.id,
    )!;
    const young = players.find((player) => {
      if (player.id === gk.id || player.id === fwd.id || player.id === mid.id) {
        return false;
      }
      const age = calculateAge(player.documented.birthDate, seasonEndDate(1)) ?? 99;
      return age <= 21;
    })!;
    expect(young).toBeDefined();
    const seasonStats = {
      [gk.id]: { apps: 10, minutes: 900, ratingSum: 73, goals: 0, assists: 0 },
      [fwd.id]: { apps: 10, minutes: 900, ratingSum: 77, goals: 12, assists: 2 },
      [mid.id]: { apps: 10, minutes: 900, ratingSum: 70, goals: 3, assists: 9 },
      [young.id]: { apps: 5, minutes: 420, ratingSum: 36, goals: 4, assists: 1 },
    };
    const awards = computeSeasonAwards({
      seasonStats,
      season: 1,
      playerClubs: {},
    });
    expect(awards.topScorer?.playerId).toBe(fwd.id);
    expect(awards.topScorer?.detail).toBe("12 gol");
    expect(awards.topAssister?.playerId).toBe(mid.id);
    expect(awards.topAssister?.detail).toBe("9 assist");
    expect(awards.bestGoalkeeper?.playerId).toBe(gk.id);
    expect(awards.bestYoung?.playerId).toBe(young.id);
    expect(awards.mvp?.playerId).toBe(fwd.id);
    expect(awards.mvp?.detail).toContain("gol");
  });

  it("returns empty awards when no player has stats", () => {
    const awards = computeSeasonAwards({ seasonStats: {}, season: 1 });
    expect(awards.mvp).toBeNull();
    expect(awards.topScorer).toBeNull();
    expect(awards.topAssister).toBeNull();
    expect(awards.bestGoalkeeper).toBeNull();
    expect(awards.bestYoung).toBeNull();
  });
});
