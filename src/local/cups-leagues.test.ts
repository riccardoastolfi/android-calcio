import { describe, expect, it } from "vitest";
import { createTactics } from "../engine";
import {
  createCupsForSeason,
  ensureCupState,
  getPendingUserCupMatch,
  isNationalCup,
  playCupRoundsForMatchday,
} from "./cups";
import { buildAutoLineup } from "./dataset";
import { leagueInfo, PLAYABLE_LEAGUE_IDS } from "./leagues";
import type { LocalCareerSave } from "./storage";
import { createTransferStateForCareer } from "./transfers";
import { defaultLeagueStandings } from "./world";

function makeCareer(clubId: string, leagueId: string, careerSeed = "cup-leagues-seed"): LocalCareerSave {
  const now = new Date().toISOString();
  return {
    id: "career-cup-leagues",
    name: `Mister — ${clubId}`,
    createdAt: now,
    updatedAt: now,
    managerName: "Mister",
    clubId,
    careerSeed,
    tactics: createTactics("4-3-3"),
    lineup: buildAutoLineup(clubId, "4-3-3"),
    matchday: 1,
    results: {},
    discipline: {},
    injuries: {},
    cups: createCupsForSeason({ season: 1, careerSeed, history: [], leagueId }),
    season: 1,
    seasonStats: {},
    playerDevelopment: {},
    seasonHistory: [],
    ...createTransferStateForCareer(clubId),
  };
}

describe("cups of every league", () => {
  it("gives every playable league its national cup and the European cups to top divisions", () => {
    for (const leagueId of PLAYABLE_LEAGUE_IDS) {
      const league = leagueInfo(leagueId);
      const cups = createCupsForSeason({
        season: 1,
        careerSeed: "cup-all-leagues",
        leagueId,
        history: [],
      });
      const national = cups.find((cup) => isNationalCup(cup.competition));
      expect(national).toBeDefined();
      expect(national?.entrants).toHaveLength(league.clubs.length);
      expect(new Set(national?.entrants).size).toBe(league.clubs.length);
      const european = cups.filter((cup) => !isNationalCup(cup.competition));
      if (leagueId === "serie-b") {
        expect(european).toHaveLength(0);
      } else {
        expect(european.map((cup) => cup.competition).sort()).toEqual([
          "champions",
          "conference",
          "europa",
        ]);
        expect(european.find((cup) => cup.competition === "champions")?.entrants).toHaveLength(16);
        expect(european.find((cup) => cup.competition === "europa")?.entrants).toHaveLength(16);
        expect(european.find((cup) => cup.competition === "conference")?.entrants).toHaveLength(8);
        // The best clubs of every top league enter the Champions League.
        const champions = european.find((cup) => cup.competition === "champions")!;
        expect(champions.entrants).toContain(defaultLeagueStandings(leagueId)[0]);
        expect(champions.entrants).toContain(defaultLeagueStandings("serie-a")[0]);
      }
    }
  });

  it("creates the cups of a foreign career on load", () => {
    const leagueId = "premier-league";
    const clubId = leagueInfo(leagueId).clubs[0].id;
    const raw = makeCareer(clubId, leagueId);
    const ensured = ensureCupState({ ...raw, cups: undefined });
    const competitions = (ensured.cups ?? []).map((cup) => cup.competition);
    expect(competitions).toContain("fa-cup");
    expect(competitions).toContain("champions");
  });

  it("runs the 18-club national cup format up to the final", () => {
    const leagueId = "bundesliga";
    const league = leagueInfo(leagueId);
    const entrants = createCupsForSeason({
      season: 1,
      careerSeed: "cup-18-seed",
      leagueId,
      history: [],
    }).find((cup) => cup.competition === "dfb-pokal")!;
    expect(entrants.entrants).toHaveLength(18);
    const clubId = entrants.entrants[17];
    const save = makeCareer(clubId, leagueId, "cup-18-seed");
    const afterRound = playCupRoundsForMatchday(
      { ...save, matchday: 9 },
      8,
      { holdUserRound: true },
    );
    const pending = getPendingUserCupMatch(afterRound);
    expect(pending?.competition).toBe("dfb-pokal");
    const finished = playCupRoundsForMatchday(save, 40);
    const cup = (finished.cups ?? []).find(
      (item) => item.competition === "dfb-pokal",
    );
    expect(cup?.winnerId).not.toBeNull();
    expect(cup?.rounds).toHaveLength(5);
    expect(cup?.rounds[1].fixtures).toHaveLength(8);
    expect(cup?.rounds[2].fixtures).toHaveLength(4);
    expect(cup?.rounds[3].fixtures).toHaveLength(2);
    expect(cup?.rounds[4].fixtures).toHaveLength(1);
    expect(league.clubs.map((club) => club.id)).toContain(cup?.winnerId);
  });
});
