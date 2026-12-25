import { describe, expect, it } from "vitest";
import { createTactics } from "../engine";
import {
  buildAutoLineup,
  buildTeamForMatch,
  getClub,
  SERIE_A_CLUB_IDS,
} from "../local/dataset";
import { createArcadeGame } from "./arcadeEngine";
import { createArcadeSetup } from "./setup";

describe("createArcadeSetup", () => {
  it("builds both teams from the real career dataset", () => {
    const homeId = SERIE_A_CLUB_IDS[0];
    const awayId = SERIE_A_CLUB_IDS[1];
    const homeClub = getClub(homeId);
    const awayClub = getClub(awayId);
    expect(homeClub).toBeDefined();
    expect(awayClub).toBeDefined();

    const homeInput = buildTeamForMatch({
      clubId: homeId,
      tactics: createTactics("4-3-3"),
      lineup: buildAutoLineup(homeId, "4-3-3"),
    });
    const awayInput = buildTeamForMatch({ clubId: awayId });
    const setup = createArcadeSetup({
      fixtureId: "fixture-test",
      homeInput,
      awayInput,
      homeClub: homeClub!,
      awayClub: awayClub!,
      userTeamId: homeId,
      seed: "seed-test",
      seasonLabel: "2026/27",
      matchday: 1,
      totalMatchdays: 38,
    });

    expect(setup.userTeamIndex).toBe(0);
    expect(setup.home.players).toHaveLength(11);
    expect(setup.away.players).toHaveLength(11);
    expect(setup.home.players.filter((player) => player.isGK)).toHaveLength(1);
    expect(setup.away.players.filter((player) => player.isGK)).toHaveLength(1);
    expect(setup.home.primaryColor).toBe(homeClub!.documented.primaryColor);
    expect(setup.away.abbreviation).toBe(awayClub!.documented.abbreviation);
    for (const player of [...setup.home.players, ...setup.away.players]) {
      expect(player.speed).toBeGreaterThan(5);
      expect(player.speed).toBeLessThan(13);
      expect(player.ability).toBeGreaterThan(0);
    }

    const game = createArcadeGame(setup);
    expect(game.controlledId).not.toBeNull();
    expect(game.teams[0].players).toHaveLength(11);
  });
});
