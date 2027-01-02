import { describe, expect, it } from "vitest";
import {
  acceptNationalOffer,
  advanceNationalForNextSeason,
  declineNationalOffer,
  nationalOfferForSave,
  nationalOf,
  nationalStrength,
} from "./national";
import type { LocalCareerSave } from "./storage";

function makeSave(overrides: Record<string, unknown> = {}): LocalCareerSave {
  return {
    clubId: "inter",
    careerSeed: "national-seed",
    season: 1,
    matchday: 39,
    results: {},
    discipline: {},
    playerDevelopment: {},
    playerClubs: {},
    seasonHistory: [],
    ...overrides,
  } as unknown as LocalCareerSave;
}

describe("national team", () => {
  it("offers the national team from the second season and accepts it", () => {
    const fresh = makeSave();
    expect(nationalOfferForSave(fresh)).toBeNull();
    const offered = advanceNationalForNextSeason(fresh, 1, 2);
    const offer = nationalOfferForSave(offered);
    expect(offer?.nationId).toBe("italia");
    expect(offer?.nationName).toBe("Italia");
    // Declining hides the offer.
    const declined = declineNationalOffer(offered);
    expect(nationalOfferForSave(declined)).toBeNull();
    // Accepting makes the manager the coach.
    const accepted = acceptNationalOffer(offered);
    const state = nationalOf(accepted);
    expect(state.acceptedSeason).toBe(1);
    expect(state.nationId).toBe("italia");
  });

  it("plays a World Cup or European Championship at the end of the season", () => {
    let save = advanceNationalForNextSeason(makeSave({ season: 2 }), 1, 2);
    save = { ...acceptNationalOffer(save), season: 2 };
    const next = advanceNationalForNextSeason(save, 2, 3);
    const state = nationalOf(next);
    expect(state.tournaments).toHaveLength(1);
    const tournament = state.tournaments[0];
    expect(tournament.competition).toBe("Mondiali");
    expect(tournament.nationId).toBe("italia");
    expect(tournament.matches.length).toBeGreaterThanOrEqual(1);
    expect(tournament.championId.length).toBeGreaterThan(0);
    expect(["Quarti di finale", "Semifinale", "Finale", "Campione"]).toContain(
      tournament.stage,
    );
    if (tournament.won) {
      expect(tournament.stage).toBe("Campione");
      expect(tournament.championId).toBe("italia");
    }
    // Same season is not played twice.
    const again = advanceNationalForNextSeason(next, 2, 3);
    expect(nationalOf(again).tournaments).toHaveLength(1);
    // Tournament results are deterministic.
    const other = advanceNationalForNextSeason(
      { ...acceptNationalOffer(advanceNationalForNextSeason(makeSave({ season: 2 }), 1, 2)), season: 2 },
      2,
      3,
    );
    expect(nationalOf(other).tournaments[0]).toEqual(tournament);
  });

  it("computes realistic strengths for the national teams", () => {
    for (const code of ["ITA", "ENG", "ESP", "GER", "FRA", "NED", "POR", "BRA"]) {
      const strength = nationalStrength(code);
      expect(strength).toBeGreaterThan(1);
      expect(strength).toBeLessThanOrEqual(20);
    }
  });
});
