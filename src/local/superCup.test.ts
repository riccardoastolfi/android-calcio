import { describe, expect, it } from "vitest";
import { buildSuperCupsForNextSeason, superCupsOfSeason } from "./superCup";

describe("super cups", () => {
  it("builds the national super cup and the night of champions", () => {
    const cups = buildSuperCupsForNextSeason({
      season: 2,
      careerSeed: "supercup-seed",
      leagueName: "Serie A",
      championClubId: "inter",
      cupWinners: [
        { competition: "coppa-italia", clubId: "milan" },
        { competition: "champions", clubId: "la-liga-real-madrid-cf" },
        { competition: "europa", clubId: "premier-league-liverpool-f-c" },
      ],
    });
    expect(cups).toHaveLength(2);
    const national = cups.find((cup) => cup.kind === "national");
    expect(national?.name).toBe("Supercoppa Serie A");
    expect(national?.homeId).toBe("inter");
    expect(national?.awayId).toBe("milan");
    expect([national?.homeId, national?.awayId]).toContain(national?.winnerId);
    const european = cups.find((cup) => cup.kind === "european");
    expect(european?.name).toBe("Supercoppa Europea");
    expect(european?.homeId).toBe("la-liga-real-madrid-cf");
    expect(european?.awayId).toBe("premier-league-liverpool-f-c");
    expect([european?.homeId, european?.awayId]).toContain(european?.winnerId);
    expect(superCupsOfSeason(cups, 2)).toHaveLength(2);
    expect(superCupsOfSeason(cups, 3)).toHaveLength(0);
    // Deterministic.
    const again = buildSuperCupsForNextSeason({
      season: 2,
      careerSeed: "supercup-seed",
      leagueName: "Serie A",
      championClubId: "inter",
      cupWinners: [
        { competition: "coppa-italia", clubId: "milan" },
        { competition: "champions", clubId: "la-liga-real-madrid-cf" },
        { competition: "europa", clubId: "premier-league-liverpool-f-c" },
      ],
    });
    expect(again).toEqual(cups);
  });

  it("skips cups when the winner is missing or is the same club", () => {
    expect(
      buildSuperCupsForNextSeason({
        season: 2,
        careerSeed: "supercup-seed",
        leagueName: "Serie A",
        championClubId: "inter",
        cupWinners: [{ competition: "coppa-italia", clubId: "inter" }],
      }),
    ).toHaveLength(0);
  });
});
