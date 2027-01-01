import { describe, expect, it } from "vitest";
import { createTactics } from "../engine";
import { buildAutoLineup, buildTeamForMatch, getSquadForClub } from "./dataset";
import { createTransferStateForCareer } from "./transfers";
import { normalizeCareerSave, type LocalCareerSave } from "./storage";
import { progressOf } from "./gamification";
import {
  answerManagerQuiz,
  applyLifeMatchday,
  applyLifeSeason,
  emptyLife,
  ensureManagerLife,
  hasMeetingThisMatchday,
  holdTeamMeeting,
  lifeOf,
  MANAGER_AVATARS,
  MAX_STADIUM_LEVEL,
  playerMoraleOf,
  quizViewForSave,
  setManagerAvatar,
  setManagerTalent,
  stadiumAttendance,
  upgradeStadium,
} from "./managerLife";
import { applyWeatherToTeamInput, weatherForMatchday } from "./weather";

function makeCareer(): LocalCareerSave {
  const clubId = "inter";
  const now = new Date().toISOString();
  return {
    id: "career-life-test",
    name: "Mister — Inter",
    createdAt: now,
    updatedAt: now,
    managerName: "Mister",
    clubId,
    careerSeed: "life-seed",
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
    life: emptyLife(),
  };
}

function withProgress(save: LocalCareerSave, xp: number): LocalCareerSave {
  return {
    ...save,
    progress: {
      ...progressOf(save),
      xp,
    },
  };
}

describe("manager life", () => {
  it("seeds the life of older saves and keeps the squad morale map", () => {
    const base = makeCareer();
    delete (base as Partial<LocalCareerSave>).life;
    const old = { ...base, teamMorale: 82 };
    const migrated = ensureManagerLife(old);
    const life = lifeOf(migrated);
    expect(life.avatar).toBe(MANAGER_AVATARS[0].id);
    expect(life.fanMood).toBe(82);
    expect(life.stars).toBe(0);
    const squad = getSquadForClub("inter", old.playerClubs, old.playerDevelopment);
    expect(Object.keys(life.playerMorale)).toHaveLength(squad.length);
    expect(playerMoraleOf(life, squad[0].id)).toBe(82);
    expect(normalizeCareerSave(old).life).toBeDefined();
  });

  it("saves weather is deterministic and winter has no hot days", () => {
    const first = weatherForMatchday("life-seed", 1, 10);
    expect(weatherForMatchday("life-seed", 1, 10)).toEqual(first);
    const winter = Array.from({ length: 16 }, (_, index) =>
      weatherForMatchday("life-seed", 1, 14 + index).kind,
    );
    expect(winter).not.toContain("hot");
    expect(winter.every((kind) => kind !== "hot")).toBe(true);
    const kinds = new Set(
      Array.from({ length: 60 }, (_, index) =>
        weatherForMatchday("life-seed", 1, index + 1).kind,
      ),
    );
    expect(kinds.size).toBeGreaterThan(2);
  });

  it("weather changes the team input on a rainy day", () => {
    const base = buildTeamForMatch({ clubId: "inter" });
    const rainy = applyWeatherToTeamInput(base, "rain");
    const sunny = applyWeatherToTeamInput(base, "sunny");
    expect(sunny).toBe(base);
    expect(rainy.players[0].attributes.finishing).toBeLessThanOrEqual(
      base.players[0].attributes.finishing,
    );
    expect(rainy.players.some((player, index) =>
      player.attributes.passing < base.players[index].attributes.passing,
    )).toBe(true);
  });

  it("upgrades the stadium with stars and stops at the max level", () => {
    const poor = makeCareer();
    expect(upgradeStadium(poor).ok).toBe(false);
    const rich: LocalCareerSave = {
      ...poor,
      life: { ...emptyLife(), stars: 30 },
    };
    let next = rich;
    for (let level = 1; level <= MAX_STADIUM_LEVEL; level += 1) {
      const result = upgradeStadium(next);
      expect(result.ok).toBe(true);
      next = result.save;
      expect(lifeOf(next).stadiumLevel).toBe(level);
    }
    expect(lifeOf(next).stars).toBeGreaterThanOrEqual(0);
    expect(upgradeStadium(next).ok).toBe(false);
  });

  it("holds one team meeting per matchday and lifts morale", () => {
    let save = ensureManagerLife(makeCareer());
    const before = save.teamMorale ?? 70;
    save = holdTeamMeeting(save, "carico");
    expect(hasMeetingThisMatchday(save)).toBe(true);
    expect(save.teamMorale).toBe(before + 5);
    const again = holdTeamMeeting(save, "calmo");
    expect(again.teamMorale).toBe(save.teamMorale);
    expect(lifeOf(again).meeting?.tone).toBe("carico");
  });

  it("rewards the quiz once per matchday with XP", () => {
    let save = withProgress(ensureManagerLife(makeCareer()), 0);
    const view = quizViewForSave(save);
    expect(view.answered).toBe(false);
    const wrong = (view.correct + 1) % view.options.length;
    const fail = answerManagerQuiz(save, wrong);
    expect(fail.correct).toBe(false);
    expect(fail.save).not.toBe(save);
    expect(progressOf(fail.save).xp).toBe(0);
    const blocked = answerManagerQuiz(fail.save, view.correct);
    expect(blocked.alreadyAnswered).toBe(true);
    expect(progressOf(blocked.save).xp).toBe(0);

    const fresh = withProgress(ensureManagerLife(makeCareer()), 0);
    const ok = answerManagerQuiz(fresh, quizViewForSave(fresh).correct);
    expect(ok.correct).toBe(true);
    expect(progressOf(ok.save).xp).toBe(20);
    expect(quizViewForSave(ok.save).answered).toBe(true);
  });

  it("updates player morale, fans and stars after a match", () => {
    let save = ensureManagerLife(makeCareer());
    const squad = getSquadForClub("inter", save.playerClubs, save.playerDevelopment);
    const [striker, bench] = squad;
    save = applyLifeMatchday(save, {
      outcome: "win",
      goalsFor: 2,
      goalsAgainst: 0,
      isHome: true,
      playedPlayerIds: [striker.id],
      scorers: [striker.id],
    });
    const life = lifeOf(save);
    expect(life.fanMood).toBe(58);
    expect(life.stars).toBe(1);
    expect(playerMoraleOf(life, striker.id)).toBeGreaterThan(
      playerMoraleOf(life, bench.id),
    );
    expect(playerMoraleOf(life, bench.id)).toBe(71);

    const withTalent = setManagerTalent(save, "attack");
    const boosted = applyLifeMatchday(withTalent, {
      outcome: "win",
      goalsFor: 2,
      goalsAgainst: 0,
      isHome: true,
      playedPlayerIds: [striker.id],
      scorers: [striker.id],
    });
    expect(lifeOf(boosted).stars).toBe(life.stars + 2);
    expect(boosted.teamMorale).toBe((save.teamMorale ?? 70) + 2);

    const lost = applyLifeMatchday(save, {
      outcome: "loss",
      goalsFor: 0,
      goalsAgainst: 2,
      isHome: false,
      playedPlayerIds: [striker.id],
      scorers: [],
    });
    expect(lifeOf(lost).fanMood).toBe(life.fanMood - 7);
    expect(lifeOf(lost).stars).toBe(life.stars);
  });

  it("locks avatars by level and lets the manager pick a talent", () => {
    const start = ensureManagerLife(makeCareer());
    const lockedId = MANAGER_AVATARS[1].id;
    expect(setManagerAvatar(start, lockedId).life?.avatar).toBe(
      MANAGER_AVATARS[0].id,
    );
    const level2 = withProgress(start, 400);
    expect(lifeOf(setManagerAvatar(level2, lockedId)).avatar).toBe(lockedId);
    expect(lifeOf(setManagerTalent(level2, "youth")).talent).toBe("youth");
  });

  it("rewards season trophies and resets player morale for the new season", () => {
    const start = ensureManagerLife(makeCareer());
    const lifeBefore = lifeOf(start);
    const next = applyLifeSeason(start, {
      champion: true,
      cupsWon: 1,
      objectiveReached: true,
    });
    const lifeAfter = lifeOf(next);
    expect(lifeAfter.stars).toBe(lifeBefore.stars + 5 + 3 + 2);
    expect(lifeAfter.fanMood).toBeGreaterThan(lifeBefore.fanMood);
    expect(lifeAfter.playerMorale).toEqual({});
  });

  it("estimates attendance within the stadium capacity", () => {
    const seats = stadiumAttendance(40000, 0, 50);
    expect(seats).toBeGreaterThan(0);
    expect(seats).toBeLessThanOrEqual(40000);
    expect(stadiumAttendance(40000, 3, 90)).toBeGreaterThanOrEqual(seats);
    expect(stadiumAttendance(40000, 3, 100)).toBeLessThanOrEqual(40000);
  });
});
