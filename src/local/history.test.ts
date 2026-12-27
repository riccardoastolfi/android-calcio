import { describe, expect, it } from "vitest";
import type { SeasonHistoryEntry } from "./development";
import {
  computeCareerRecords,
  computeCareerSummary,
  computePalmares,
  currentSeasonTopScorers,
} from "./history";
import { getAllPlayers } from "./dataset";

function entry(overrides: Partial<SeasonHistoryEntry>): SeasonHistoryEntry {
  return {
    season: 1,
    label: "2026/27",
    championClubId: "inter",
    userPosition: 1,
    userPoints: 90,
    userGoalsFor: 80,
    userGoalsAgainst: 20,
    topScorerPlayerId: null,
    topScorerName: null,
    topScorerGoals: 0,
    ...overrides,
  };
}

describe("career history helpers", () => {
  it("lists the top scorers of the current season", () => {
    const players = getAllPlayers();
    const [first, second] = [players[0], players[1]];
    const rows = currentSeasonTopScorers(
      {
        [first.id]: { apps: 10, minutes: 900, ratingSum: 68, goals: 8, assists: 2 },
        [second.id]: { apps: 10, minutes: 900, ratingSum: 67, goals: 5, assists: 4 },
        "unknown-player": { apps: 5, minutes: 400, ratingSum: 30, goals: 12, assists: 0 },
        zero: { apps: 2, minutes: 100, ratingSum: 12, goals: 0, assists: 1 },
      },
      10,
    );
    expect(rows).toHaveLength(2);
    expect(rows[0].playerId).toBe(first.id);
    expect(rows[0].goals).toBe(8);
    expect(rows[1].playerId).toBe(second.id);
    expect(currentSeasonTopScorers(undefined)).toEqual([]);
  });

  it("builds the all-time palmares", () => {
    const palmares = computePalmares([
      entry({
        season: 1,
        championClubId: "inter",
        cupWinners: [
          { competition: "coppa-italia", clubId: "juventus" },
          { competition: "champions", clubId: "inter" },
        ],
      }),
      entry({
        season: 2,
        championClubId: "juventus",
        cupWinners: [{ competition: "coppa-italia", clubId: "juventus" }],
      }),
      entry({ season: 3, championClubId: "inter", cupWinners: [] }),
    ]);
    expect(palmares.map((row) => row.clubId)).toEqual(["inter", "juventus"]);
    const inter = palmares[0];
    expect(inter.championships).toBe(2);
    expect(inter.cups.champions).toBe(1);
    expect(inter.cups["coppa-italia"]).toBe(0);
    expect(inter.total).toBe(3);
    const juventus = palmares[1];
    expect(juventus.championships).toBe(1);
    expect(juventus.cups["coppa-italia"]).toBe(2);
    expect(computePalmares([])).toEqual([]);
  });

  it("summarizes trophies and totals of the manager", () => {
    const summary = computeCareerSummary(
      [
        entry({
          season: 1,
          userPosition: 1,
          userPoints: 86,
          userGoalsFor: 70,
          userGoalsAgainst: 25,
          cupWinners: [
            { competition: "coppa-italia", clubId: "inter" },
            { competition: "champions", clubId: "milan" },
          ],
        }),
        entry({
          season: 2,
          userPosition: 3,
          userPoints: 70,
          userGoalsFor: 60,
          userGoalsAgainst: 35,
          userClubId: "juventus",
          cupWinners: [
            { competition: "europa", clubId: "juventus" },
            { competition: "conference", clubId: "inter" },
          ],
        }),
      ],
      "inter",
    );
    expect(summary.seasons).toBe(2);
    expect(summary.championships).toBe(1);
    expect(summary.coppaItalia).toBe(1);
    expect(summary.europeanCups).toBe(1);
    expect(summary.totalTrophies).toBe(3);
    expect(summary.totalPoints).toBe(156);
    expect(summary.totalGoalsFor).toBe(130);
    expect(summary.totalGoalsAgainst).toBe(60);
    expect(summary.bestPosition).toBe(1);
    expect(summary.clubsCoached).toBe(2);
    const empty = computeCareerSummary([]);
    expect(empty.seasons).toBe(0);
    expect(empty.bestPosition).toBeNull();
    expect(empty.totalTrophies).toBe(0);
  });

  it("collects the personal records", () => {
    const records = computeCareerRecords([
      entry({ season: 1, label: "2026/27", userPosition: 5, userPoints: 62, userGoalsFor: 55, userGoalsAgainst: 40 }),
      entry({ season: 2, label: "2027/28", userPosition: 2, userPoints: 78, userGoalsFor: 70, userGoalsAgainst: 28 }),
    ]);
    const byLabel = Object.fromEntries(records.map((record) => [record.label, record.value]));
    expect(byLabel["Miglior piazzamento"]).toBe("2° posto");
    expect(byLabel["Più punti"]).toBe("78 punti");
    expect(byLabel["Miglior attacco"]).toBe("70 gol fatti");
    expect(byLabel["Miglior difesa"]).toBe("28 gol subiti");
    expect(computeCareerRecords([])).toEqual([]);
  });
});
