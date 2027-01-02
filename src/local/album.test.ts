import { describe, expect, it } from "vitest";
import { addAlbumForMatch, albumOf } from "./album";
import { getSquadForClub } from "./dataset";
import type { LocalCareerSave } from "./storage";

function makeSave(): LocalCareerSave {
  return {
    clubId: "inter",
    careerSeed: "album-seed",
    season: 1,
    matchday: 1,
    results: {},
    discipline: {},
    playerDevelopment: {},
    playerClubs: {},
    album: { stickers: [] },
  } as unknown as LocalCareerSave;
}

describe("album of champions", () => {
  it("adds stickers of the opponent club, its best players and the scorers", () => {
    const save = makeSave();
    const squad = getSquadForClub("inter");
    const scorers = squad.slice(0, 1).map((player) => player.id);
    const next = addAlbumForMatch(save, {
      season: 1,
      matchday: 1,
      homeId: "inter",
      awayId: "milan",
      homeGoals: 2,
      awayGoals: 0,
      userClubId: "inter",
      goalScorerIds: scorers,
    });
    const stickers = albumOf(next).stickers;
    const club = stickers.find((item) => item.id === "club:milan");
    expect(club).toBeDefined();
    expect(club?.rarity).toBe("leggendaria");
    const players = stickers.filter((item) => item.kind === "player");
    // 3 opponent players + 1 scorer.
    expect(players.length).toBeGreaterThanOrEqual(4);
    expect(stickers.find((item) => item.id === `player:${scorers[0]}`)).toBeDefined();
  });

  it("ignores matches of other clubs and upgrades stickers on bigger results", () => {
    const save = makeSave();
    const same = addAlbumForMatch(save, {
      season: 1,
      matchday: 1,
      homeId: "milan",
      awayId: "roma",
      homeGoals: 1,
      awayGoals: 0,
      userClubId: "inter",
      goalScorerIds: [],
    });
    expect(same).toBe(save);

    const draw = addAlbumForMatch(save, {
      season: 1,
      matchday: 2,
      homeId: "inter",
      awayId: "milan",
      homeGoals: 1,
      awayGoals: 1,
      userClubId: "inter",
      goalScorerIds: [],
    });
    expect(
      albumOf(draw).stickers.find((item) => item.id === "club:milan")?.rarity,
    ).toBe("rara");
    const win = addAlbumForMatch(draw, {
      season: 1,
      matchday: 16,
      homeId: "inter",
      awayId: "milan",
      homeGoals: 2,
      awayGoals: 0,
      userClubId: "inter",
      goalScorerIds: [],
    });
    const stickers = albumOf(win).stickers;
    expect(stickers.filter((item) => item.id === "club:milan")).toHaveLength(1);
    expect(
      stickers.find((item) => item.id === "club:milan")?.rarity,
    ).toBe("leggendaria");
  });

  it("gives a legendary sticker for a hat-trick", () => {
    const save = makeSave();
    const striker = getSquadForClub("inter")[0];
    const next = addAlbumForMatch(save, {
      season: 1,
      matchday: 5,
      homeId: "inter",
      awayId: "torino",
      homeGoals: 3,
      awayGoals: 0,
      userClubId: "inter",
      goalScorerIds: [striker.id, striker.id, striker.id],
    });
    const sticker = albumOf(next).stickers.find(
      (item) => item.id === `player:${striker.id}`,
    );
    expect(sticker?.rarity).toBe("leggendaria");
    expect(sticker?.note).toBe("Tripletta");
  });
});
