import { describe, expect, it } from "vitest";
import { createTactics } from "../engine";
import {
  buildAutoLineup,
  getAllClubs,
  getAllPlayers,
  getPlayerClubId,
  getSquadForClub,
  SERIE_A_CLUB_IDS,
} from "./dataset";
import {
  buildRoundRobinFixtures,
  totalMatchdaysOf,
} from "./fixtures";
import {
  collectExtraPlayers,
  ensureGenerationsState,
  generateRegensForRetirements,
  processSeasonRetirements,
  retirementChance,
  retiredPlayerIds,
} from "./generations";
import { leagueInfo, PLAYABLE_LEAGUE_IDS } from "./leagues";
import { startNextSeason } from "./development";
import type { LocalCareerSave } from "./storage";
import { createTransferStateForCareer, getFreeAgents } from "./transfers";

function makeCareer(clubId: string): LocalCareerSave {
  const now = new Date().toISOString();
  return {
    id: "career-gen-test",
    name: `Mister — ${clubId}`,
    createdAt: now,
    updatedAt: now,
    managerName: "Mister",
    clubId,
    careerSeed: "gen-seed",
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

describe("generational turnover", () => {
  it("increases the retirement chance with age", () => {
    expect(retirementChance(30)).toBe(0);
    expect(retirementChance(33)).toBeGreaterThan(0);
    expect(retirementChance(34)).toBeGreaterThan(retirementChance(33));
    expect(retirementChance(38)).toBe(100);
  });

  it("retires old players, removes them from squads and replaces AI clubs", () => {
    const save = { ...makeCareer("inter"), season: 12 };
    const playerClubs = { ...save.playerClubs };
    const extras = collectExtraPlayers(save);
    const result = processSeasonRetirements({
      save,
      season: 12,
      playerClubs,
      extras,
    });
    expect(result.retired.length).toBeGreaterThan(0);
    for (const entry of result.retired) {
      expect(result.playerClubs[entry.playerId]).toBeNull();
    }
    expect(retiredPlayerIds({ retiredPlayers: result.retired }).size).toBe(
      result.retired.length,
    );

    const regenResult = generateRegensForRetirements({
      save,
      season: 12,
      retired: result.retired,
      playerClubs: result.playerClubs,
    });
    expect(regenResult.regens.length).toBeGreaterThan(0);
    // Regens belong to AI clubs and are in their squads.
    for (const regen of regenResult.regens) {
      expect(regen.clubId).not.toBe("inter");
      expect(regenResult.playerClubs[regen.id]).toBe(regen.clubId);
      const squad = getSquadForClub(regen.clubId, regenResult.playerClubs);
      expect(squad.some((player) => player.id === regen.id)).toBe(true);
    }
    // The retired players are no longer in any squad and not among free agents.
    const retiredId = result.retired.find((entry) => entry.clubId)?.playerId;
    expect(retiredId).toBeDefined();
    if (retiredId) {
      expect(getPlayerClubId(
        getAllPlayers().find((player) => player.id === retiredId)!,
        result.playerClubs,
      )).toBeNull();
      const retiredSet = new Set(result.retired.map((entry) => entry.playerId));
      const freeAgentIds = getFreeAgents({
        ...save,
        playerClubs: result.playerClubs,
        retiredPlayers: result.retired,
      }).map((player) => player.id);
      expect(freeAgentIds.some((id) => retiredSet.has(id))).toBe(false);
    }
  });

  it("registers the regen pool again when a save is reloaded", () => {
    const base = makeCareer("inter");
    const regenResult = generateRegensForRetirements({
      save: { ...base, season: 12 },
      season: 12,
      retired: [
        {
          playerId: "retired-test",
          name: "Test Retired",
          age: 36,
          season: 12,
          clubId: "milan",
          ability: 10,
        },
      ],
      playerClubs: base.playerClubs,
    });
    expect(regenResult.regens.length).toBeGreaterThan(0);
    const saveWithRegens: LocalCareerSave = {
      ...base,
      retiredPlayers: [
        {
          playerId: "retired-test",
          name: "Test Retired",
          age: 36,
          season: 12,
          clubId: "milan",
          ability: 10,
        },
      ],
      regenPool: regenResult.regens,
    };
    const reloaded = ensureGenerationsState({
      ...saveWithRegens,
      playerClubs: base.playerClubs,
    });
    expect(reloaded.retiredPlayers).toHaveLength(1);
    expect(reloaded.regenPool).toHaveLength(regenResult.regens.length);
    expect(reloaded.playerClubs["retired-test"]).toBeNull();
    const regen = regenResult.regens[0];
    expect(reloaded.playerClubs[regen.id]).toBe(regen.clubId);
    expect(getSquadForClub(regen.clubId, reloaded.playerClubs).map((p) => p.id)).toContain(regen.id);
  });

  it("rolls over several seasons without breaking squads and market", () => {
    const fixtures = buildRoundRobinFixtures(SERIE_A_CLUB_IDS);
    const totalMatchdays = totalMatchdaysOf(fixtures);
    let save: LocalCareerSave = makeCareer("inter");
    let totalRetired = 0;
    let totalRegens = 0;
    for (let season = 1; season <= 8; season += 1) {
      const { save: next, report } = startNextSeason(
        { ...save, matchday: totalMatchdays + 1 },
        fixtures,
        totalMatchdays,
      );
      save = next;
      totalRetired += report.leagueRetirements ?? 0;
      totalRegens += report.newRegens ?? 0;
      const retiredSet = retiredPlayerIds(save);
      const userSquad = getSquadForClub(save.clubId, save.playerClubs, save.playerDevelopment);
      expect(userSquad.length).toBeGreaterThanOrEqual(11);
      expect(userSquad.some((player) => retiredSet.has(player.id))).toBe(false);
    }
    expect(save.season).toBe(9);
    expect(totalRetired).toBeGreaterThan(0);
    expect(totalRegens).toBeGreaterThan(0);
    expect(save.regenPool?.length ?? 0).toBeGreaterThan(0);
    // The market and the AI clubs never show retired players.
    const retiredSet = retiredPlayerIds(save);
    expect(getFreeAgents(save).some((player) => retiredSet.has(player.id))).toBe(false);
    for (const leagueId of PLAYABLE_LEAGUE_IDS) {
      const clubIds = save.leagueClubs?.[leagueId] ?? leagueInfo(leagueId).clubs.map((club) => club.id);
      for (const clubId of clubIds) {
        const squad = getSquadForClub(clubId, save.playerClubs, save.playerDevelopment);
        expect(squad.some((player) => retiredSet.has(player.id))).toBe(false);
        expect(squad.length).toBeGreaterThanOrEqual(11);
      }
    }
    expect(getAllClubs().length).toBeGreaterThan(100);
  });
});
