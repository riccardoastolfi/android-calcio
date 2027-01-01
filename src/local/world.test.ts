import { describe, expect, it } from "vitest";
import {
  advanceWorldForNextSeason,
  defaultLeagueStandings,
  leagueClubsForSave,
  leagueInfoForSave,
  leagueIdOfClubInSave,
  qualificationOrders,
  simulateLeagueSeason,
} from "./world";
import { PLAYABLE_LEAGUE_IDS, leagueInfo } from "./leagues";
import { getClub } from "./dataset";
import type { LocalCareerSave } from "./storage";
import { createTactics } from "../engine";

function makeSave(clubId: string): LocalCareerSave {
  const now = new Date().toISOString();
  return {
    id: "career-world-test",
    name: `Mister — ${clubId}`,
    createdAt: now,
    updatedAt: now,
    managerName: "Mister",
    clubId,
    careerSeed: "world-test-seed",
    tactics: createTactics("4-3-3"),
    lineup: {},
    matchday: 1,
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

describe("living world", () => {
  it("simulates every playable league deterministically", () => {
    for (const leagueId of PLAYABLE_LEAGUE_IDS) {
      const league = leagueInfo(leagueId);
      const first = simulateLeagueSeason({
        leagueId,
        clubIds: league.clubIds,
        season: 1,
        careerSeed: "world-seed",
      });
      const second = simulateLeagueSeason({
        leagueId,
        clubIds: league.clubIds,
        season: 1,
        careerSeed: "world-seed",
      });
      expect(first.standings).toEqual(second.standings);
      expect(first.standings).toHaveLength(league.clubIds.length);
      expect(new Set(first.standings).size).toBe(league.clubIds.length);
      expect(first.championClubId).toBe(first.standings[0]);
      expect(getClub(first.championClubId)).toBeDefined();
    }
  });

  it("promotes and relegates real clubs between Serie A and Serie B", () => {
    const save = makeSave("inter");
    const serieA = leagueClubsForSave(save, "serie-a");
    const serieB = leagueClubsForSave(save, "serie-b");
    // Inter finishes last: it goes down with the other bottom clubs.
    const userStandings = [
      ...serieA.filter((id) => id !== "inter"),
      "inter",
    ];
    const next = advanceWorldForNextSeason({
      save,
      season: 1,
      careerSeed: save.careerSeed,
      userLeagueId: "serie-a",
      userFinalStandings: userStandings,
    });
    const nextA = next.leagueClubs["serie-a"];
    const nextB = next.leagueClubs["serie-b"];
    expect(nextA).toHaveLength(serieA.length);
    expect(nextB).toHaveLength(serieB.length);
    expect(nextB).toContain("inter");
    expect(nextA).not.toContain("inter");
    expect(next.worldLeagues["serie-a"].championClubId).toBe(userStandings[0]);
    expect(next.worldLeagues["serie-b"].championClubId).toBe(
      next.worldLeagues["serie-b"].standings[0],
    );
    // Promoted clubs of Serie B are now in Serie A.
    const promoted = next.worldLeagues["serie-b"].standings.slice(0, 3);
    for (const clubId of promoted) {
      expect(nextA).toContain(clubId);
      expect(nextB).not.toContain(clubId);
    }
    // Foreign leagues advance too.
    for (const leagueId of [
      "premier-league",
      "la-liga",
      "bundesliga",
      "ligue-1",
      "eredivisie",
      "primeira-liga",
    ]) {
      expect(next.worldLeagues[leagueId]?.standings).toHaveLength(
        leagueClubsForSave(save, leagueId).length,
      );
    }
    // The save follows the new composition and fixtures.
    const withWorld: LocalCareerSave = {
      ...save,
      leagueClubs: next.leagueClubs,
      worldLeagues: next.worldLeagues,
    };
    expect(leagueIdOfClubInSave(withWorld, "inter")).toBe("serie-b");
    const info = leagueInfoForSave(withWorld);
    expect(info.id).toBe("serie-b");
    expect(info.clubs.map((club) => club.id)).toEqual(nextB);
    expect(info.fixtures.length).toBe(nextB.length * (nextB.length - 1));
  });

  it("builds qualification orders from the last standings and the new clubs", () => {
    const save = makeSave("inter");
    const next = advanceWorldForNextSeason({
      save,
      season: 1,
      careerSeed: save.careerSeed,
      userLeagueId: "serie-a",
      userFinalStandings: defaultLeagueStandings("serie-a"),
    });
    const orders = qualificationOrders(next);
    for (const leagueId of [
      "serie-a",
      "premier-league",
      "la-liga",
      "bundesliga",
      "ligue-1",
      "eredivisie",
      "primeira-liga",
    ]) {
      expect(orders[leagueId]).toHaveLength(next.leagueClubs[leagueId].length);
      expect(new Set(orders[leagueId]).size).toBe(next.leagueClubs[leagueId].length);
    }
  });
});
