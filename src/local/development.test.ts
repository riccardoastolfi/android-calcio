import { describe, expect, it } from "vitest";
import { createTactics, type PlayerMatchStats } from "../engine";
import {
  buildAutoLineup,
  effectivePlayerAbility,
  getAllPlayers,
  getPlayerAge,
  SERIE_A_CLUB_IDS,
} from "./dataset";
import {
  accumulateMatchdayStats,
  accumulateMatchStats,
  developPlayers,
  ensureCareerProgress,
  startNextSeason,
} from "./development";
import {
  buildRoundRobinFixtures,
  formatSeasonLabel,
  seasonEndDate,
  seasonEndYear,
  seasonStartYear,
  totalMatchdaysOf,
} from "./fixtures";
import type { LocalCareerSave } from "./storage";
import {
  createTransferStateForCareer,
  getContract,
  isContractExpiring,
  seasonOf,
  submitContractProposal,
  wageDemandFor,
} from "./transfers";

function makeCareer(clubId: string): LocalCareerSave {
  const now = new Date().toISOString();
  return {
    id: "career-dev-test",
    name: `Mister — ${clubId}`,
    createdAt: now,
    updatedAt: now,
    managerName: "Mister",
    clubId,
    careerSeed: "dev-seed",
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

const SIGN_END_DATE = seasonEndDate(1);

function matchStats(
  playerId: string,
  overrides: Partial<PlayerMatchStats>,
): PlayerMatchStats {
  return {
    playerId,
    teamId: "inter",
    started: true,
    minutes: 90,
    rating: 6.5,
    goals: 0,
    assists: 0,
    shots: 0,
    shotsOnTarget: 0,
    xg: 0,
    passesAttempted: 0,
    passesCompleted: 0,
    dribblesAttempted: 0,
    dribblesCompleted: 0,
    crosses: 0,
    tackles: 0,
    interceptions: 0,
    fouls: 0,
    yellowCards: 0,
    redCards: 0,
    saves: 0,
    finalStamina: 70,
    ...overrides,
  };
}

describe("season calendar helpers", () => {
  it("labels seasons and computes their dates", () => {
    expect(formatSeasonLabel(1)).toBe("2026/27");
    expect(formatSeasonLabel(2)).toBe("2027/28");
    expect(seasonStartYear(2)).toBe(2027);
    expect(seasonEndDate(1)).toBe("2027-06-30");
    expect(seasonEndDate(2)).toBe("2028-06-30");
  });

  it("handles missing season fields in older saves", () => {
    const legacy = makeCareer("inter");
    delete (legacy as Partial<LocalCareerSave>).season;
    delete (legacy as Partial<LocalCareerSave>).seasonStats;
    delete (legacy as Partial<LocalCareerSave>).playerDevelopment;
    delete (legacy as Partial<LocalCareerSave>).seasonHistory;
    const migrated = ensureCareerProgress(legacy);
    expect(migrated.season).toBe(1);
    expect(seasonOf(migrated)).toBe(1);
    expect(migrated.seasonStats).toEqual({});
    expect(migrated.playerDevelopment).toEqual({});
    expect(migrated.seasonHistory).toEqual([]);
  });
});

describe("season stats accumulation", () => {
  it("adds minutes, ratings, goals and assists only for players who played", () => {
    const first = accumulateMatchStats(undefined, {
      players: {
        a: matchStats("a", { rating: 7, goals: 1 }),
        b: matchStats("b", { started: false, minutes: 0, rating: 0 }),
      },
    });
    expect(Object.keys(first)).toEqual(["a"]);
    const second = accumulateMatchdayStats(first, [
      {
        players: {
          a: matchStats("a", {
            minutes: 60,
            rating: 6,
            assists: 2,
            yellowCards: 1,
          }),
        },
      },
    ]);
    expect(second.a).toEqual({
      apps: 2,
      minutes: 150,
      ratingSum: 13,
      goals: 1,
      assists: 2,
    });
  });
});

describe("player development", () => {
  const players = getAllPlayers();
  const youngProspect = players.find((player) => {
    if (!player.documented.birthDate) return false;
    const age = getPlayerAge(player, 1);
    const potential = player.estimated.hidden?.potential ?? 0;
    return (
      age !== undefined &&
      age <= 20 &&
      potential >= player.estimated.currentAbility + 3
    );
  });
  const veteran = players.find((player) => {
    if (!player.documented.birthDate) return false;
    const age = getPlayerAge(player, 1);
    return age !== undefined && age >= 35 && player.estimated.currentAbility >= 8;
  });

  it("has suitable test players", () => {
    expect(youngProspect).toBeDefined();
    expect(veteran).toBeDefined();
  });

  it("grows a young player who plays a lot more than one on the bench", () => {
    if (!youngProspect) return;
    const base = youngProspect.estimated.currentAbility;
    const starterStats = {
      [youngProspect.id]: {
        apps: 32,
        minutes: 2880,
        ratingSum: 32 * 7.4,
        goals: 12,
        assists: 6,
      },
    };
    const starter = developPlayers({
      season: 1,
      careerSeed: "growth",
      seasonStats: starterStats,
    });
    const bench = developPlayers({
      season: 1,
      careerSeed: "growth",
    });
    const starterAbility = effectivePlayerAbility(youngProspect, starter.development);
    const benchAbility = effectivePlayerAbility(youngProspect, bench.development);
    expect(starterAbility).toBeGreaterThan(base);
    expect(starterAbility).toBeGreaterThan(benchAbility);
  });

  it("makes older players decline and never exceeds potential", () => {
    if (!veteran) return;
    const stats = {
      [veteran.id]: {
        apps: 30,
        minutes: 2700,
        ratingSum: 30 * 6.6,
        goals: 3,
        assists: 1,
      },
    };
    const result = developPlayers({
      season: 1,
      careerSeed: "decline",
      seasonStats: stats,
    });
    const veteranAfter = effectivePlayerAbility(veteran, result.development);
    expect(veteranAfter).toBeLessThan(veteran.estimated.currentAbility);

    for (const player of players) {
      const after = effectivePlayerAbility(player, result.development);
      const potential = Math.max(
        player.estimated.hidden?.potential ?? player.estimated.currentAbility,
        player.estimated.currentAbility,
      );
      expect(after).toBeLessThanOrEqual(potential + 0.001);
      expect(after).toBeGreaterThanOrEqual(1);
    }
  });

  it("is deterministic for the same seed and season", () => {
    const first = developPlayers({ season: 1, careerSeed: "same" });
    const second = developPlayers({ season: 1, careerSeed: "same" });
    expect(first.development).toEqual(second.development);
  });
});

describe("season rollover", () => {
  const fixtures = buildRoundRobinFixtures(SERIE_A_CLUB_IDS);
  const totalMatchdays = totalMatchdaysOf(fixtures);

  it("starts the next season and applies player development", () => {
    const base = makeCareer("inter");
    const seasonOne = {
      ...base,
      matchday: totalMatchdays + 1,
      seasonStats: {
        [getAllPlayers()[0].id]: {
          apps: 10,
          minutes: 900,
          ratingSum: 68,
          goals: 4,
          assists: 2,
        },
      },
      discipline: {
        "test-player": { yellowCards: 4, suspendedMatches: 1 },
      },
    };
    const { save: next, report } = startNextSeason(
      seasonOne,
      fixtures,
      totalMatchdays,
    );
    expect(next.season).toBe(2);
    expect(next.matchday).toBe(1);
    expect(next.results).toEqual({});
    expect(next.seasonStats).toEqual({});
    expect(next.offers).toEqual([]);
    expect(next.discipline["test-player"]).toEqual({
      yellowCards: 0,
      suspendedMatches: 1,
    });
    expect(next.seasonHistory).toHaveLength(1);
    expect(next.seasonHistory?.[0].season).toBe(1);
    expect(next.seasonHistory?.[0].label).toBe("2026/27");
    expect(next.seasonHistory?.[0].finalStandings).toHaveLength(20);
    expect(next.injuries).toEqual({});
    expect(next.cups?.map((cup) => cup.competition)).toEqual([
      "coppa-italia",
      "champions",
      "europa",
      "conference",
    ]);
    expect(report.season).toBe(1);
    expect(report.nextSeasonLabel).toBe("2027/28");
    expect(report.squadChanges.length).toBeGreaterThan(0);
    expect(Object.keys(next.playerDevelopment ?? {}).length).toBeGreaterThan(0);
    expect(Object.keys(next.lineup).length).toBe(11);
  });

  it("expires contracts at the end of the right season", () => {
    const save = makeCareer("inter");
    const playerId = Object.values(buildAutoLineup("inter", "4-3-3"))[0];
    const player = getAllPlayers().find((item) => item.id === playerId);
    expect(player).toBeDefined();
    if (!player) return;
    const contract = getContract(save, playerId);
    expect(isContractExpiring(contract, 1)).toBe(
      contract.contractEnd <= SIGN_END_DATE,
    );
    expect(isContractExpiring(contract, 2)).toBe(
      contract.contractEnd <= seasonEndDate(2),
    );

    const base = makeCareer("inter");
    const seasonTwo = {
      ...base,
      season: 2,
      wageBudget: 10_000_000,
    };
    const currentEndYear = Number(
      getContract(seasonTwo, playerId).contractEnd.slice(0, 4),
    );
    const demand = wageDemandFor(seasonTwo, player, "renewal");
    const proposal = submitContractProposal(
      seasonTwo,
      playerId,
      demand,
      2,
      "renewal",
    );
    expect(proposal.decision).toBe("accepted");
    expect(proposal.save.contracts[playerId].contractEnd).toBe(
      `${Math.max(currentEndYear, seasonEndYear(2)) + 2}-06-30`,
    );
  });
});
