import { describe, expect, it } from "vitest";
import { createTactics } from "../engine";
import { CUP_ORDER, cupsWorldViewForSave } from "./cups";
import { leagueInfo } from "./leagues";
import type { LocalCareerSave } from "./storage";
import { simulateLeagueSeason } from "./world";
import { worldLeagueViewForSave, worldMatchdayResults } from "./worldView";

function makeSave(clubId: string, matchday: number): LocalCareerSave {
  const now = new Date().toISOString();
  return {
    id: "career-world-view-test",
    name: `Mister — ${clubId}`,
    createdAt: now,
    updatedAt: now,
    managerName: "Mister",
    clubId,
    careerSeed: "world-view-seed",
    tactics: createTactics("4-3-3"),
    lineup: {},
    matchday,
    results: {},
    discipline: {},
    season: 1,
    seasonStats: {},
    playerDevelopment: {},
    seasonHistory: [],
    version: 3,
    transferBudget: 0,
    wageBudget: 0,
    contracts: {},
    playerClubs: {},
    transferLog: [],
    offers: [],
  };
}

describe("world view", () => {
  it("shows the simulated table and results of another league", () => {
    const save = makeSave("inter", 15);
    const view = worldLeagueViewForSave(save, "premier-league");
    expect(view.isUserLeague).toBe(false);
    expect(view.latestPlayedMatchday).toBe(14);
    expect(view.totalMatchdays).toBe(38);
    expect(view.standings).toHaveLength(20);
    for (const row of view.standings) {
      expect(row.played).toBe(14);
    }
    // 10 matches for each of the 14 matchdays.
    expect(Object.keys(view.results)).toHaveLength(140);
    const rows = worldMatchdayResults(view, 14);
    expect(rows).toHaveLength(10);
    for (const entry of rows) {
      expect(entry.result).not.toBeNull();
    }
    expect(worldMatchdayResults(view, 20).every((entry) => entry.result === null)).toBe(
      true,
    );
    // The same view is deterministic.
    const again = worldLeagueViewForSave(save, "premier-league");
    expect(again.standings).toEqual(view.standings);
  });

  it("matches the final archived standings at the end of the season", () => {
    const save = makeSave("inter", 39);
    const league = leagueInfo("premier-league");
    const final = simulateLeagueSeason({
      leagueId: "premier-league",
      clubIds: league.clubIds,
      season: 1,
      careerSeed: save.careerSeed,
    });
    const view = worldLeagueViewForSave(save, "premier-league");
    expect(view.latestPlayedMatchday).toBe(38);
    expect(view.standings.map((row) => row.clubId)).toEqual(final.standings);
  });

  it("uses the real results for the user league", () => {
    const save = makeSave("inter", 2);
    const fixtures = leagueInfo("serie-a").fixtures.filter(
      (fixture) => fixture.matchday === 1,
    );
    const first = fixtures[0];
    save.results[first.id] = { homeGoals: 2, awayGoals: 1, scorers: [] };
    const view = worldLeagueViewForSave(save, "serie-a");
    expect(view.isUserLeague).toBe(true);
    expect(view.latestPlayedMatchday).toBe(1);
    const played = view.standings.reduce((sum, row) => sum + row.played, 0);
    expect(played).toBe(2);
    const homeRow = view.standings.find((row) => row.clubId === first.homeId);
    const awayRow = view.standings.find((row) => row.clubId === first.awayId);
    expect(homeRow?.points).toBe(3);
    expect(awayRow?.points).toBe(0);
  });

  it("builds every national cup and the European cups for the world screen", () => {
    const early = makeSave("inter", 15);
    const cups = cupsWorldViewForSave(early);
    expect(cups.map((cup) => cup.competition)).toEqual([...CUP_ORDER]);
    const faCup = cups.find((cup) => cup.competition === "fa-cup");
    expect(faCup).toBeDefined();
    expect(faCup!.entrants).toHaveLength(20);
    expect(faCup!.nextRound).toBeGreaterThanOrEqual(2);
    expect(Object.keys(faCup!.results).length).toBeGreaterThan(0);
    expect(faCup!.winnerId).toBeNull();
    const champions = cups.find((cup) => cup.competition === "champions");
    expect(champions).toBeDefined();
    expect(champions!.nextRound).toBeGreaterThanOrEqual(1);
    expect(champions!.entrants).toHaveLength(16);

    const final = makeSave("inter", 39);
    const finalCups = cupsWorldViewForSave(final);
    for (const cup of finalCups) {
      expect(cup.winnerId, cup.competition).not.toBeNull();
    }
  });
});
