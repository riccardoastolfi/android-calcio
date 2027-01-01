import { describe, expect, it } from "vitest";
import { createTactics } from "../engine";
import { buildAutoLineup, getPlayer, getPlayerClubId } from "./dataset";
import { startNextSeason } from "./development";
import { buildRoundRobinFixtures, totalMatchdaysOf } from "./fixtures";
import { leagueInfo } from "./leagues";
import { retiredPlayerIds } from "./generations";
import type { LocalCareerSave } from "./storage";
import { createTransferStateForCareer, getFreeAgents } from "./transfers";

function makeCareer(clubId: string): LocalCareerSave {
  const now = new Date().toISOString();
  return {
    id: "career-market-test",
    name: `Mister — ${clubId}`,
    createdAt: now,
    updatedAt: now,
    managerName: "Mister",
    clubId,
    careerSeed: "market-window-seed",
    tactics: createTactics("4-3-3"),
    lineup: buildAutoLineup(clubId, "4-3-3"),
    matchday: 1,
    results: {},
    discipline: {},
    season: 1,
    seasonStats: {},
    playerDevelopment: {},
    seasonHistory: [],
    ...createTransferStateForCareer(clubId),
  };
}

describe("AI transfer window", () => {
  it("moves players between AI clubs and creates market news", () => {
    const fixtures = buildRoundRobinFixtures(leagueInfo("serie-a").clubIds);
    const totalMatchdays = totalMatchdaysOf(fixtures);
    const save = makeCareer("inter");
    const { save: next, report } = startNextSeason(
      { ...save, matchday: totalMatchdays + 1 },
      fixtures,
      totalMatchdays,
    );
    const news = next.marketNews ?? [];
    expect(news.length).toBeGreaterThan(0);
    expect(report.marketMoves).toBe(news.length);
    const retired = retiredPlayerIds(next);
    for (const entry of news) {
      const player = getPlayer(entry.playerId);
      expect(player).toBeDefined();
      expect(entry.toClubId).not.toBe("inter");
      expect(retired.has(entry.playerId)).toBe(false);
      if (player && entry.toClubId) {
        expect(getPlayerClubId(player, next.playerClubs)).toBe(entry.toClubId);
      }
      expect(next.contracts[entry.playerId]).toBeDefined();
      expect(entry.text.length).toBeGreaterThan(0);
    }
    // Retired players never join a club and free agents stay consistent.
    for (const agent of getFreeAgents(next)) {
      expect(retired.has(agent.id)).toBe(false);
    }
  });
});
