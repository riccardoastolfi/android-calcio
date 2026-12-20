import { describe, expect, it } from "vitest";
import { createTactics } from "../engine";
import { buildAutoLineup, getPlayer, getSquadForClub } from "./dataset";
import { seasonReferenceDate } from "./fixtures";
import {
  advanceYouthForNextSeason,
  createInitialYouth,
  developYouthProspects,
  ensureYouthState,
  generateYouthClass,
  promoteYouthProspect,
  registerYouthProspects,
  YOUTH_MAX_AGE,
  youthAgeAt,
  youthPlayerRecord,
  type YouthProspect,
} from "./youth";
import type { LocalCareerSave } from "./storage";
import { createTransferStateForCareer } from "./transfers";

function makeSave(clubId: string, youth: YouthProspect[]): LocalCareerSave {
  const now = new Date().toISOString();
  return {
    id: "career-youth-test",
    name: `Mister — ${clubId}`,
    createdAt: now,
    updatedAt: now,
    managerName: "Mister",
    clubId,
    careerSeed: "youth-seed",
    tactics: createTactics("4-3-3"),
    lineup: buildAutoLineup(clubId, "4-3-3"),
    matchday: 1,
    results: {},
    discipline: {},
    season: 1,
    seasonStats: {},
    playerDevelopment: {},
    seasonHistory: [],
    youth,
    ...createTransferStateForCareer(clubId),
  };
}

describe("youth academy", () => {
  it("generates a deterministic class with unique ids and valid values", () => {
    const first = generateYouthClass({
      clubId: "inter",
      season: 1,
      careerSeed: "alpha",
      count: 6,
    });
    const second = generateYouthClass({
      clubId: "inter",
      season: 1,
      careerSeed: "alpha",
      count: 6,
    });
    expect(first).toEqual(second);
    expect(first).toHaveLength(6);
    expect(new Set(first.map((item) => item.id)).size).toBe(6);
    expect(first.some((item) => item.positionGroup === "GK")).toBe(true);
    for (const prospect of first) {
      expect(prospect.ability).toBeGreaterThanOrEqual(9);
      expect(prospect.potential).toBeGreaterThanOrEqual(prospect.ability);
      expect(prospect.potential).toBeLessThanOrEqual(20);
      const age = youthAgeAt(prospect, 1);
      expect(age).toBeGreaterThanOrEqual(16);
      expect(age).toBeLessThanOrEqual(19);
    }
    const other = generateYouthClass({
      clubId: "inter",
      season: 1,
      careerSeed: "beta",
      count: 6,
    });
    expect(other.map((item) => item.id)).not.toEqual(first.map((item) => item.id));
  });

  it("builds valid player records for the engine", () => {
    const prospects = createInitialYouth({
      clubId: "inter",
      season: 1,
      careerSeed: "registry",
      count: 6,
    });
    const record = youthPlayerRecord(prospects[0]);
    expect(record.id).toBe(prospects[0].id);
    expect(record.estimated.currentAbility).toBe(prospects[0].ability);
    expect(record.estimated.hidden.potential).toBe(prospects[0].potential);
    expect(getPlayer(prospects[0].id)?.documented.name).toBe(prospects[0].name);
  });

  it("grows prospects up to their potential", () => {
    const prospects = generateYouthClass({
      clubId: "inter",
      season: 1,
      careerSeed: "growth",
      count: 6,
    });
    const grown = developYouthProspects(prospects, {
      season: 1,
      careerSeed: "growth",
      trainingFocus: "youth",
    });
    expect(grown).toHaveLength(prospects.length);
    grown.forEach((prospect, index) => {
      expect(prospect.ability).toBeGreaterThanOrEqual(prospects[index].ability);
      expect(prospect.ability).toBeLessThanOrEqual(prospect.potential);
    });
  });

  it("lets over-age players leave and adds a new class", () => {
    const prospects = generateYouthClass({
      clubId: "inter",
      season: 1,
      careerSeed: "rollover",
      count: 6,
    });
    const oldProspect: YouthProspect = {
      ...prospects[0],
      id: "youth-old-test",
      birthDate: `1990-01-01`,
      ability: 10,
      potential: 18,
    };
    const next = advanceYouthForNextSeason({
      youth: [...prospects, oldProspect],
      clubId: "inter",
      careerSeed: "rollover",
      nextSeason: 9,
      trainingFocus: "youth",
      newClassCount: 5,
    });
    expect(next.some((item) => item.id === oldProspect.id)).toBe(false);
    expect(next.some((item) => item.seasonJoined === 9)).toBe(true);
    for (const prospect of next) {
      expect(youthAgeAt(prospect, 9)).toBeLessThanOrEqual(YOUTH_MAX_AGE);
    }
    expect(youthAgeAt(oldProspect, 9)).toBeGreaterThan(YOUTH_MAX_AGE);
    expect(seasonReferenceDate(9)).toContain("2034");
  });

  it("promotes a prospect to the first team with a contract", () => {
    const youth = generateYouthClass({
      clubId: "inter",
      season: 1,
      careerSeed: "promote",
      count: 6,
    });
    registerYouthProspects(youth);
    const save = makeSave("inter", youth);
    const before = getSquadForClub("inter", save.playerClubs, save.playerDevelopment);
    const prospect = youth[0];
    const result = promoteYouthProspect(save, prospect.id);
    expect(result.promoted).toBe(true);
    expect(result.message).toContain(prospect.name);
    expect(result.save.youth?.some((item) => item.id === prospect.id)).toBe(false);
    expect(result.save.playerClubs[prospect.id]).toBe("inter");
    expect(result.save.contracts[prospect.id]).toBeDefined();
    expect(result.save.contracts[prospect.id].contractEnd).toBe("2029-06-30");
    const after = getSquadForClub(
      "inter",
      result.save.playerClubs,
      result.save.playerDevelopment,
    );
    expect(after.length).toBe(before.length + 1);
    expect(after.some((player) => player.id === prospect.id)).toBe(true);
    // The promoted prospect is kept in the alumni list so a reload keeps him in the squad.
    expect(result.save.youthAlumni?.some((item) => item.id === prospect.id)).toBe(true);
    const reloaded = ensureYouthState(result.save);
    expect(reloaded.youthAlumni?.some((item) => item.id === prospect.id)).toBe(true);
    const afterReload = getSquadForClub(
      "inter",
      reloaded.playerClubs,
      reloaded.playerDevelopment,
    );
    expect(afterReload.some((player) => player.id === prospect.id)).toBe(true);
    const missing = promoteYouthProspect(save, "missing-id");
    expect(missing.promoted).toBe(false);
    expect(missing.save).toBe(save);
  });
});
