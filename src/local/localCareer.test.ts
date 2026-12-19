import { describe, expect, it } from "vitest";
import { createTactics, playFirstHalf, playSecondHalf, validateLineup } from "../engine";
import {
  buildAutoLineup,
  buildTeamForMatch,
  createUserMatchSession,
  getSortedSquad,
  SERIE_A_CLUB_IDS,
  SERIE_A_CLUBS,
  simulateLocalMatchday,
  simulateOtherMatchdayFixtures,
  storedResultFromMatch,
} from "./dataset";
import {
  buildRoundRobinFixtures,
  computeStandings,
  fixturesForMatchday,
  totalMatchdaysOf,
  type StoredMatchResult,
} from "./fixtures";

describe("local Serie A season", () => {
  const fixtures = buildRoundRobinFixtures(SERIE_A_CLUB_IDS);

  it("builds a double round-robin with 38 matchdays and 380 fixtures", () => {
    expect(SERIE_A_CLUBS).toHaveLength(20);
    expect(fixtures).toHaveLength(380);
    expect(totalMatchdaysOf(fixtures)).toBe(38);
    for (let matchday = 1; matchday <= 38; matchday += 1) {
      expect(fixturesForMatchday(fixtures, matchday)).toHaveLength(10);
    }
    const orderedPairs = new Set(fixtures.map((f) => `${f.homeId}>${f.awayId}`));
    expect(orderedPairs.size).toBe(380);
    for (const homeId of SERIE_A_CLUB_IDS) {
      for (const awayId of SERIE_A_CLUB_IDS) {
        if (homeId === awayId) continue;
        expect(orderedPairs.has(`${homeId}>${awayId}`)).toBe(true);
      }
    }
  });

  it("computes standings from played results", () => {
    const results: Record<string, StoredMatchResult> = {
      "f1": { homeGoals: 2, awayGoals: 1, scorers: [] },
      "f2": { homeGoals: 0, awayGoals: 0, scorers: [] },
    };
    const miniFixtures = [
      { id: "f1", matchday: 1, homeId: "a", awayId: "b" },
      { id: "f2", matchday: 1, homeId: "c", awayId: "d" },
    ];
    const table = computeStandings(["a", "b", "c", "d"], miniFixtures, results);
    const rowA = table.find((row) => row.clubId === "a");
    const rowB = table.find((row) => row.clubId === "b");
    expect(rowA).toMatchObject({ played: 1, won: 1, points: 3, goalsFor: 2, goalsAgainst: 1 });
    expect(rowB).toMatchObject({ played: 1, lost: 1, points: 0 });
    expect(table[0].clubId).toBe("a");
    expect(table.filter((row) => row.points === 1)).toHaveLength(2);
  });

  it("builds a valid automatic XI for every club", () => {
    for (const club of SERIE_A_CLUBS) {
      const formation = "4-3-3" as const;
      const lineup = buildAutoLineup(club.id, formation);
      const team = buildTeamForMatch({
        clubId: club.id,
        tactics: createTactics(formation),
        lineup,
      });
      expect(validateLineup(formation, lineup, team.players).valid).toBe(true);
      expect(getSortedSquad(club.id).length).toBeGreaterThanOrEqual(11);
    }
  });

  it("simulates a full matchday and updates standings for the user", () => {
    const clubId = "inter";
    const tactics = createTactics("4-3-3");
    const simulation = simulateLocalMatchday({
      fixtures,
      matchday: 1,
      userClubId: clubId,
      userTactics: tactics,
      userLineup: buildAutoLineup(clubId, "4-3-3"),
      seed: "test-seed",
    });
    expect(Object.keys(simulation.results)).toHaveLength(10);
    expect(simulation.userDetail).not.toBeNull();
    expect(simulation.userDetail?.homeTeamId === clubId || simulation.userDetail?.awayTeamId === clubId).toBe(true);
    const table = computeStandings(SERIE_A_CLUB_IDS, fixtures, simulation.results);
    expect(table.reduce((sum, row) => sum + row.played, 0)).toBe(20);
    expect(table[0].points).toBeGreaterThanOrEqual(1);
  });

  it("plays the user match half by half with the same result as a full matchday", () => {
    const clubId = "inter";
    const tactics = createTactics("4-3-3");
    const lineup = buildAutoLineup(clubId, "4-3-3");
    const params = {
      fixtures,
      matchday: 1,
      userClubId: clubId,
      userTactics: tactics,
      userLineup: lineup,
      seed: "split-seed",
    };
    const full = simulateLocalMatchday(params);
    const userFixture = fixturesForMatchday(fixtures, 1).find(
      (fixture) => fixture.homeId === clubId || fixture.awayId === clubId,
    );
    expect(userFixture).toBeDefined();
    if (!userFixture) return;

    const otherResults = simulateOtherMatchdayFixtures({
      ...params,
      excludeFixtureId: userFixture.id,
    });
    expect(Object.keys(otherResults)).toHaveLength(9);

    const created = createUserMatchSession({ ...params, fixture: userFixture });
    const firstHalf = playFirstHalf(created.session);
    expect(firstHalf.events.some((event) => event.type === "halftime")).toBe(true);
    const result = playSecondHalf(created.session);
    const stored = storedResultFromMatch(
      result,
      created.homeInput,
      created.awayInput,
      true,
    );
    expect({ ...otherResults, [userFixture.id]: stored }).toEqual(full.results);
  });
});
