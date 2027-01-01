import { describe, expect, it } from "vitest";
import { createTactics } from "../engine";
import { applyWeeklyTraining, TRAINING_INTENSITY_ORDER } from "./careerExtras";
import {
  applyMatchdayFinances,
  applySeasonFinances,
  chooseRitiro,
  emptyClubLife,
  financeSummary,
  friendliesOfSeason,
  hireOrUpgradeStaff,
  isSaveFired,
  maybeFireDuringSeason,
  playFriendly,
  setIndividualTraining,
  staffLevel,
} from "./clubLife";
import {
  buildAutoLineup,
  getSquadForClub,
  SERIE_A_CLUBS,
  SERIE_A_CLUB_IDS,
} from "./dataset";
import { startNextSeason } from "./development";
import {
  buildRoundRobinFixtures,
  type StoredMatchResult,
} from "./fixtures";
import { leagueInfo, leagueOfClub, playableLeagues } from "./leagues";
import { createSeasonObjective } from "./objectives";
import type { LocalCareerSave } from "./storage";
import { createTransferStateForCareer } from "./transfers";

function makeSave(clubId: string): LocalCareerSave {
  const now = new Date().toISOString();
  return {
    id: "career-club-test",
    name: `Mister — ${clubId}`,
    createdAt: now,
    updatedAt: now,
    managerName: "Mister",
    clubId,
    careerSeed: "club-test-seed",
    tactics: createTactics("4-3-3"),
    lineup: buildAutoLineup(clubId, "4-3-3"),
    matchday: 1,
    results: {},
    discipline: {},
    season: 1,
    seasonStats: {},
    playerDevelopment: {},
    seasonHistory: [],
    club: emptyClubLife(clubId),
    ...createTransferStateForCareer(clubId),
  };
}

describe("playable leagues", () => {
  it("offers Serie A, Serie B and the foreign championships", () => {
    const leagues = playableLeagues();
    expect(leagues.length).toBe(8);
    expect(leagueInfo("serie-a").totalMatchdays).toBe(38);
    expect(leagueInfo("serie-b").clubs.length).toBe(20);
    expect(leagueInfo("serie-b").totalMatchdays).toBe(38);
    expect(leagueInfo("premier-league").clubs.length).toBe(20);
    expect(leagueInfo("bundesliga").clubs.length).toBe(18);
    expect(leagueInfo("bundesliga").totalMatchdays).toBe(34);
    expect(leagueInfo("la-liga").clubs.length).toBe(20);
    const serieBClub = leagueInfo("serie-b").clubs[0];
    expect(leagueOfClub(serieBClub.id)).toBe("serie-b");
    expect(getSquadForClub(serieBClub.id).length).toBeGreaterThan(10);
  });

  it("creates league-aware objectives", () => {
    const serieB = leagueInfo("serie-b");
    const ordered = [...serieB.clubs].sort(
      (a, b) => b.estimated.squadStrength - a.estimated.squadStrength,
    );
    const top = createSeasonObjective({ clubId: ordered[0].id, season: 1 });
    expect(top.label).toBe("Vincere la Serie B");
    expect(top.targetPosition).toBe(1);
    const bottom = createSeasonObjective({
      clubId: ordered[ordered.length - 1].id,
      season: 1,
    });
    expect(bottom.label).toBe("Salvarsi");
    expect(bottom.description).toContain("Serie B");
    const premier = leagueInfo("premier-league");
    const topPremier = [...premier.clubs].sort(
      (a, b) => b.estimated.squadStrength - a.estimated.squadStrength,
    )[0];
    const foreign = createSeasonObjective({ clubId: topPremier.id, season: 1 });
    expect(foreign.label).toContain("Premier League");
  });
});

describe("club staff and money", () => {
  it("gives season tickets income and matchday income", () => {
    const save = applySeasonFinances(makeSave("inter"));
    const afterSeason = financeSummary(save);
    expect(afterSeason.income).toBeGreaterThan(0);
    expect(afterSeason.cash).toBeGreaterThan(emptyClubLife("inter").cash);

    const home = applyMatchdayFinances(save, { isHome: true, matchday: 1 });
    const ledgers = home.club?.ledger ?? [];
    expect(ledgers.some((entry) => entry.label === "Biglietti")).toBe(true);
    expect(ledgers.some((entry) => entry.label === "Ristorazione")).toBe(true);
    expect(ledgers.some((entry) => entry.label === "Merchandising")).toBe(true);
    expect(ledgers.some((entry) => entry.label === "Ingaggi")).toBe(true);

    const away = applyMatchdayFinances(save, { isHome: false, matchday: 2 });
    expect(
      (away.club?.ledger ?? []).some((entry) => entry.label === "Trasferta"),
    ).toBe(true);
  });

  it("hires staff with cash and refuses when money is missing", () => {
    const save = makeSave("inter");
    const hired = hireOrUpgradeStaff(save, "preparatore");
    expect(hired.ok).toBe(true);
    expect(staffLevel(hired.save, "preparatore")).toBe(1);
    expect(staffLevel(hired.save, "medico")).toBe(0);
    expect(hired.save.club?.cash).toBe(
      (save.club?.cash ?? 0) - 300_000,
    );

    const broke: LocalCareerSave = {
      ...save,
      club: { ...emptyClubLife("inter"), cash: 1000 },
    };
    const failed = hireOrUpgradeStaff(broke, "medico");
    expect(failed.ok).toBe(false);
    expect(failed.save).toBe(broke);
  });

  it("follows up to three players with individual training", () => {
    let save = makeSave("inter");
    const squad = getSquadForClub("inter");
    const first = setIndividualTraining(save, squad[0].id, "attack");
    expect(first.ok).toBe(true);
    save = first.save;
    save = setIndividualTraining(save, squad[1].id, "defense").save;
    save = setIndividualTraining(save, squad[2].id, "fitness").save;
    const fourth = setIndividualTraining(save, squad[3].id, "technique");
    expect(fourth.ok).toBe(false);
    expect(Object.keys(save.club?.individualTraining ?? {})).toHaveLength(3);
    const removed = setIndividualTraining(save, squad[0].id, null);
    expect(removed.ok).toBe(true);
    expect(Object.keys(removed.save.club?.individualTraining ?? {})).toHaveLength(2);
  });

  it("boosts weekly training with the preparatore and individual plans", () => {
    const base = makeSave("inter");
    const squad = getSquadForClub("inter");
    const boosted: LocalCareerSave = {
      ...base,
      trainingIntensity: TRAINING_INTENSITY_ORDER[1],
      club: {
        ...emptyClubLife("inter"),
        staff: { ...emptyClubLife("inter").staff, preparatore: 3 },
        individualTraining: { [squad[0].id]: "attack" },
      },
    };
    const baseTraining = applyWeeklyTraining(base, 1);
    const boostedTraining = applyWeeklyTraining(boosted, 1);
    const total = (save: LocalCareerSave) =>
      Object.values(save.playerDevelopment ?? {}).reduce(
        (sum, value) => sum + value,
        0,
      );
    expect(total(boostedTraining)).toBeGreaterThan(total(baseTraining));
  });
});

describe("ritiro, friendlies and sacking", () => {
  it("chooses the summer camp once and lifts morale", () => {
    const save = makeSave("inter");
    const chosen = chooseRitiro(save, "montagna");
    expect(chosen.ok).toBe(true);
    expect(chosen.save.teamMorale).toBe(78);
    const again = chooseRitiro(chosen.save, "mare");
    expect(again.ok).toBe(false);
  });

  it("plays up to three pre-season friendlies", () => {
    let save = makeSave("inter");
    const opponents = SERIE_A_CLUB_IDS.filter((id) => id !== "inter");
    for (let index = 0; index < 3; index += 1) {
      const result = playFriendly(save, opponents[index]);
      expect(result.ok).toBe(true);
      expect(result.result?.opponentId).toBe(opponents[index]);
      save = result.save;
    }
    expect(friendliesOfSeason(save)).toHaveLength(3);
    const extra = playFriendly(save, opponents[3]);
    expect(extra.ok).toBe(false);
  });

  it("fires the manager after a very bad season", () => {
    const clubId = [...SERIE_A_CLUBS].sort(
      (a, b) => a.estimated.squadStrength - b.estimated.squadStrength,
    )[0].id;
    const fixtures = buildRoundRobinFixtures(SERIE_A_CLUB_IDS);
    const results: Record<string, StoredMatchResult> = {};
    for (const fixture of fixtures) {
      const userIsHome = fixture.homeId === clubId;
      const userIsAway = fixture.awayId === clubId;
      results[fixture.id] = {
        homeGoals: userIsHome ? 0 : userIsAway ? 2 : 0,
        awayGoals: userIsAway ? 0 : userIsHome ? 2 : 0,
        scorers: [],
      };
    }
    const save: LocalCareerSave = {
      ...makeSave(clubId),
      matchday: 39,
      results,
    };
    const completion = startNextSeason(save, fixtures, 38);
    expect(completion.report.fired).toBeDefined();
    expect(isSaveFired(completion.save)).toBe(true);
    expect(completion.save.season).toBe(1);
  });

  it("promotes the Serie B manager's club to Serie A", () => {
    const serieB = leagueInfo("serie-b");
    const clubId = serieB.clubs[0].id;
    const fixtures = serieB.fixtures;
    const results: Record<string, StoredMatchResult> = {};
    for (const fixture of fixtures) {
      const userIsHome = fixture.homeId === clubId;
      const userIsAway = fixture.awayId === clubId;
      results[fixture.id] = {
        homeGoals: userIsHome ? 3 : 0,
        awayGoals: userIsAway ? 3 : 0,
        scorers: [],
      };
    }
    const save: LocalCareerSave = {
      ...makeSave(clubId),
      matchday: serieB.totalMatchdays + 1,
      results,
    };
    const completion = startNextSeason(save, fixtures, serieB.totalMatchdays);
    expect(completion.report.outcome).toBe("promoted");
    expect(completion.save.clubId).toBe(clubId);
    expect(
      completion.save.leagueClubs?.["serie-a"] ?? [],
    ).toContain(clubId);
    expect(
      completion.save.leagueClubs?.["serie-b"] ?? [],
    ).not.toContain(clubId);
    expect(completion.save.season).toBe(2);
  });

  it("can fire during the season when far from the objective", () => {
    const clubId = "inter";
    const league = leagueInfo("serie-a");
    const save = makeSave(clubId);
    const withObjective: LocalCareerSave = {
      ...save,
      matchday: 28,
      objective: {
        season: 1,
        kind: "title",
        label: "Vincere la Serie A",
        description: "Primo posto in Serie A.",
        targetPosition: 1,
      },
    };
    const fired = maybeFireDuringSeason(withObjective, league.totalMatchdays);
    // With no results every club has 0 points: Inter is last by alphabetical order only,
    // so check the rule with a dominated table instead.
    const results: Record<string, StoredMatchResult> = {};
    for (const fixture of league.fixtures) {
      if (fixture.matchday > 27) continue;
      const userIsHome = fixture.homeId === clubId;
      const userIsAway = fixture.awayId === clubId;
      results[fixture.id] = {
        homeGoals: userIsHome ? 0 : userIsAway ? 1 : 0,
        awayGoals: userIsAway ? 0 : userIsHome ? 1 : 0,
        scorers: [],
      };
    }
    const bad: LocalCareerSave = { ...withObjective, results };
    const afterBad = maybeFireDuringSeason(bad, league.totalMatchdays);
    expect(isSaveFired(afterBad)).toBe(true);
    expect(fired).toBeDefined();
  });
});
