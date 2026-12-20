import { describe, expect, it } from "vitest";
import {
  createTactics,
  type MatchResult,
  type PlayerMatchStats,
} from "../engine";
import {
  createCupsForSeason,
  CUP_SCHEDULE,
  ensureCupState,
  playCupRoundsForMatchday,
} from "./cups";
import {
  buildAutoLineup,
  buildTeamForMatch,
  getSquadForClub,
  SERIE_A_CLUB_IDS,
} from "./dataset";
import {
  applyMatchdayInjuries,
  ensureInjuryState,
  getPlayerInjury,
  type InjuryState,
} from "./injuries";
import type { LocalCareerSave } from "./storage";
import { createTransferStateForCareer } from "./transfers";

function makeCareer(clubId: string): LocalCareerSave {
  const now = new Date().toISOString();
  const careerSeed = "cup-test-seed";
  return {
    id: "career-cup-test",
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
    cups: createCupsForSeason({ season: 1, careerSeed, history: [] }),
    season: 1,
    seasonStats: {},
    playerDevelopment: {},
    seasonHistory: [],
    ...createTransferStateForCareer(clubId),
  };
}

function matchWithPlayers(
  entries: readonly { playerId: string; minutes: number }[],
): Pick<MatchResult, "players"> {
  const players: Record<string, PlayerMatchStats> = {};
  for (const entry of entries) {
    players[entry.playerId] = {
      playerId: entry.playerId,
      minutes: entry.minutes,
    } as unknown as PlayerMatchStats;
  }
  return { players };
}

describe("local cups", () => {
  it("creates the Coppa Italia with a preliminary round of four ties", () => {
    const cups = createCupsForSeason({
      season: 1,
      careerSeed: "seed",
      history: [],
    });
    expect(cups).toHaveLength(1);
    const cup = cups[0];
    expect(cup.competition).toBe("coppa-italia");
    expect(cup.entrants).toHaveLength(20);
    expect(cup.rounds[0].fixtures).toHaveLength(4);
    expect(cup.nextRound).toBe(0);
  });

  it("plays every Coppa Italia round and crowns a winner", () => {
    let save = makeCareer("inter");
    for (let matchday = 1; matchday <= 38; matchday += 1) {
      save = playCupRoundsForMatchday(save, matchday);
    }
    const cup = save.cups?.[0];
    expect(cup).toBeDefined();
    expect(cup!.rounds).toHaveLength(5);
    expect(cup!.nextRound).toBe(5);
    expect(cup!.winnerId).toBeTruthy();
    expect(cup!.runnerUpId).toBeTruthy();
    expect(cup!.winnerId).not.toBe(cup!.runnerUpId);
    expect(Object.keys(cup!.results)).toHaveLength(4 + 8 + 4 + 2 + 1);
  });

  it("plays each cup round only after its scheduled league matchday", () => {
    let save = makeCareer("inter");
    save = playCupRoundsForMatchday(save, 7);
    expect(save.cups?.[0].nextRound).toBe(0);
    save = playCupRoundsForMatchday(save, CUP_SCHEDULE["coppa-italia"][0]);
    expect(save.cups?.[0].nextRound).toBe(1);
    save = playCupRoundsForMatchday(save, CUP_SCHEDULE["coppa-italia"][0]);
    expect(save.cups?.[0].nextRound).toBe(1);
  });

  it("gives the same results for the same save", () => {
    const first = makeCareer("inter");
    const second = makeCareer("inter");
    const a = playCupRoundsForMatchday(first, 8);
    const b = playCupRoundsForMatchday(second, 8);
    expect(a.cups).toEqual(b.cups);
  });

  it("qualifies Italian clubs for the European cups from the previous standings", () => {
    const finals = [...SERIE_A_CLUB_IDS];
    const cups = createCupsForSeason({
      season: 2,
      careerSeed: "seed",
      history: [
        {
          season: 1,
          label: "2026/27",
          championClubId: finals[0],
          userPosition: 1,
          userPoints: 80,
          userGoalsFor: 70,
          userGoalsAgainst: 20,
          topScorerPlayerId: null,
          topScorerName: null,
          topScorerGoals: 0,
          finalStandings: finals,
        },
      ],
    });
    expect(cups.map((cup) => cup.competition)).toEqual([
      "coppa-italia",
      "champions",
      "europa",
      "conference",
    ]);
    const champions = cups.find((cup) => cup.competition === "champions")!;
    const europa = cups.find((cup) => cup.competition === "europa")!;
    const conference = cups.find((cup) => cup.competition === "conference")!;
    expect(champions.entrants).toHaveLength(16);
    expect(europa.entrants).toHaveLength(16);
    expect(conference.entrants).toHaveLength(8);
    for (const clubId of finals.slice(0, 4)) {
      expect(champions.entrants).toContain(clubId);
    }
    expect(europa.entrants).toContain(finals[4]);
    expect(europa.entrants).toContain(finals[5]);
    expect(conference.entrants).toContain(finals[6]);
  });

  it("migrates older saves without cups and catches up played rounds", () => {
    const legacy = makeCareer("inter");
    delete legacy.cups;
    legacy.matchday = 9;
    const migrated = ensureCupState(legacy);
    const cup = migrated.cups?.[0];
    expect(cup).toBeDefined();
    expect(cup!.competition).toBe("coppa-italia");
    expect(cup!.nextRound).toBe(1);
  });
});

describe("local injuries", () => {
  it("heals by one matchday and removes healed injuries", () => {
    const state: InjuryState = {
      p1: { matchesOut: 2, label: "Stiramento" },
    };
    const afterOne = applyMatchdayInjuries({
      state,
      matches: [],
      careerSeed: "seed",
      season: 1,
      matchday: 1,
    }).injuries;
    expect(getPlayerInjury(afterOne, "p1")?.matchesOut).toBe(1);
    const afterTwo = applyMatchdayInjuries({
      state: afterOne,
      matches: [],
      careerSeed: "seed",
      season: 1,
      matchday: 2,
    }).injuries;
    expect(getPlayerInjury(afterTwo, "p1")).toBeNull();
  });

  it("injures some players who play and keeps rolling deterministically", () => {
    const squad = getSquadForClub("inter");
    const match = matchWithPlayers(
      squad.map((player) => ({ playerId: player.id, minutes: 90 })),
    );
    const firstRun = (() => {
      let state: InjuryState = {};
      let total = 0;
      for (let matchday = 1; matchday <= 20; matchday += 1) {
        const result = applyMatchdayInjuries({
          state,
          matches: [match],
          careerSeed: "injury-seed",
          season: 1,
          matchday,
        });
        state = result.injuries;
        total += result.newInjuries.length;
      }
      return { state, total };
    })();
    const secondRun = (() => {
      let state: InjuryState = {};
      let total = 0;
      for (let matchday = 1; matchday <= 20; matchday += 1) {
        const result = applyMatchdayInjuries({
          state,
          matches: [match],
          careerSeed: "injury-seed",
          season: 1,
          matchday,
        });
        state = result.injuries;
        total += result.newInjuries.length;
      }
      return { state, total };
    })();
    expect(firstRun.total).toBeGreaterThan(0);
    expect(firstRun.state).toEqual(secondRun.state);
    expect(firstRun.total).toBe(secondRun.total);
    for (const injury of Object.values(firstRun.state)) {
      expect(injury.matchesOut).toBeGreaterThanOrEqual(1);
      expect(injury.matchesOut).toBeLessThanOrEqual(5);
    }
  });

  it("does not injure players who did not play", () => {
    const match = matchWithPlayers([{ playerId: "p1", minutes: 0 }]);
    let state: InjuryState = {};
    for (let matchday = 1; matchday <= 50; matchday += 1) {
      state = applyMatchdayInjuries({
        state,
        matches: [match],
        careerSeed: "injury-seed",
        season: 1,
        matchday,
      }).injuries;
    }
    expect(state).toEqual({});
  });

  it("keeps injured players out of the automatic lineup", () => {
    const lineup = buildAutoLineup("inter", "4-3-3");
    const playerId = Object.values(lineup)[0];
    const injuries: InjuryState = {
      [playerId]: { matchesOut: 1, label: "Contusione" },
    };
    const nextLineup = buildAutoLineup(
      "inter",
      "4-3-3",
      undefined,
      undefined,
      undefined,
      injuries,
    );
    expect(Object.values(nextLineup)).not.toContain(playerId);
    expect(Object.values(nextLineup)).toHaveLength(11);
    const team = buildTeamForMatch({
      clubId: "inter",
      tactics: createTactics("4-3-3"),
      injuries,
    });
    expect(team.players.map((player) => player.id)).not.toContain(playerId);
  });

  it("sanitizes the injury state of older saves", () => {
    const legacy = makeCareer("inter");
    delete legacy.injuries;
    legacy.injuries = {
      good: { matchesOut: 2, label: "Stiramento" },
      zero: { matchesOut: 0, label: "Nessuna" },
      broken: { matchesOut: "x" } as unknown as InjuryState[string],
    };
    const cleaned = ensureInjuryState(legacy);
    expect(Object.keys(cleaned.injuries ?? {})).toEqual(["good"]);
  });
});
