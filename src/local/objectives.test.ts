import { describe, expect, it } from "vitest";
import { createTactics } from "../engine";
import { buildAutoLineup, SERIE_A_CLUBS } from "./dataset";
import {
  clubStrengthRank,
  createSeasonObjective,
  ensureObjectiveState,
  evaluateSeasonObjective,
  objectiveStatus,
} from "./objectives";
import {
  parseCareerImport,
  serializeCareerExport,
  type LocalCareerSave,
} from "./storage";
import { createTransferStateForCareer } from "./transfers";

function makeSave(clubId: string): LocalCareerSave {
  const now = new Date().toISOString();
  return {
    id: "career-objective-test",
    name: `Mister — ${clubId}`,
    createdAt: now,
    updatedAt: now,
    managerName: "Mister",
    clubId,
    careerSeed: "objective-seed",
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

describe("season objectives", () => {
  it("sets targets by squad strength", () => {
    const strongest = [...SERIE_A_CLUBS].sort(
      (a, b) => b.estimated.squadStrength - a.estimated.squadStrength,
    )[0];
    const weakest = [...SERIE_A_CLUBS].sort(
      (a, b) => a.estimated.squadStrength - b.estimated.squadStrength,
    )[0];
    const top = createSeasonObjective({ clubId: strongest.id, season: 1 });
    expect(clubStrengthRank(strongest.id)).toBe(1);
    expect(top.targetPosition).toBe(1);
    expect(top.label).toBe("Vincere la Serie A");

    const bottom = createSeasonObjective({ clubId: weakest.id, season: 1 });
    expect(bottom.targetPosition).toBe(17);
    expect(bottom.label).toBe("Salvarsi");
  });

  it("raises the bar after a season above expectations", () => {
    const weakest = [...SERIE_A_CLUBS].sort(
      (a, b) => a.estimated.squadStrength - b.estimated.squadStrength,
    )[0];
    const base = createSeasonObjective({ clubId: weakest.id, season: 2 });
    expect(base.targetPosition).toBe(17);
    const raised = createSeasonObjective({
      clubId: weakest.id,
      season: 2,
      previousPosition: 4,
    });
    expect(raised.targetPosition).toBe(4);
    expect(raised.label).toBe("Qualificarsi in Champions League");
  });

  it("gives a verdict with three levels", () => {
    const objective = createSeasonObjective({
      clubId: "inter",
      season: 1,
    });
    const target = objective.targetPosition;
    const reached = evaluateSeasonObjective(objective, target);
    expect(reached.reached).toBe(true);
    expect(reached.severity).toBe("success");
    const close = evaluateSeasonObjective(objective, target + 3);
    expect(close.reached).toBe(false);
    expect(close.severity).toBe("warning");
    const missed = evaluateSeasonObjective(objective, target + 4);
    expect(missed.reached).toBe(false);
    expect(missed.severity).toBe("danger");
    expect(objectiveStatus(objective, target).tone).toBe("success");
    expect(objectiveStatus(objective, target + 1).tone).toBe("warning");
    expect(objectiveStatus(objective, target + 5).tone).toBe("danger");
  });

  it("fills the objective for older saves", () => {
    const legacy = makeSave("inter");
    const migrated = ensureObjectiveState(legacy);
    expect(migrated.objective).toBeDefined();
    expect(migrated.objective?.season).toBe(1);
    const previous = migrated.objective;
    expect(ensureObjectiveState(migrated).objective).toEqual(previous);
  });

  it("exports and imports a career file", () => {
    const save = makeSave("inter");
    save.seasonHistory = [
      {
        season: 1,
        label: "2026/27",
        championClubId: "inter",
        userPosition: 3,
        userPoints: 70,
        userGoalsFor: 60,
        userGoalsAgainst: 30,
        topScorerPlayerId: null,
        topScorerName: "Mario Rossi",
        topScorerGoals: 22,
      },
    ];
    const text = serializeCareerExport(save);
    const imported = parseCareerImport(text);
    expect(imported).toHaveLength(1);
    expect(imported[0].id).toBe("career-objective-test");
    expect(imported[0].objective).toBeDefined();
    expect(imported[0].trainingFocus).toBe("balanced");
    expect(imported[0].youth?.length).toBeGreaterThan(0);
    expect(imported[0].seasonHistory?.[0]?.userPosition).toBe(3);
    expect(() => parseCareerImport("not json")).toThrow();
    expect(() => parseCareerImport("{}")).toThrow();
  });
});
