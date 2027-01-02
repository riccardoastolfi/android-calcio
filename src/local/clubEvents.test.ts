import { describe, expect, it } from "vitest";
import { advanceClubEvents, eventsOfSeason } from "./clubEvents";
import { emptyLife, lifeOf } from "./managerLife";
import type { LocalCareerSave } from "./storage";

function makeSave(): LocalCareerSave {
  const base = {
    clubId: "inter",
    careerSeed: "events-seed",
    season: 1,
    matchday: 5,
    results: {},
    discipline: {},
    playerDevelopment: {},
    playerClubs: {},
    teamMorale: 70,
    life: { ...emptyLife(), playerMorale: {} },
    events: [],
  };
  return base as unknown as LocalCareerSave;
}

describe("club events", () => {
  it("rolls surprise events deterministically and applies their effect once", () => {
    let save = makeSave();
    const seen: string[] = [];
    for (let matchday = 1; matchday <= 20; matchday += 1) {
      const next = advanceClubEvents(save, matchday);
      if ((next.events ?? []).length > (save.events ?? []).length) {
        seen.push(next.events![next.events!.length - 1].id);
        // Applying the same matchday again does not duplicate the event.
        const again = advanceClubEvents(next, matchday);
        expect(again.events).toHaveLength(next.events!.length);
        expect(lifeOf(again).fanMood).toBe(lifeOf(next).fanMood);
      }
      save = next;
    }
    expect(seen.length).toBeGreaterThan(0);
    expect(eventsOfSeason(save).length).toBe(seen.length);
    // Deterministic on a fresh save with the same seed.
    let other = makeSave();
    for (let matchday = 1; matchday <= 20; matchday += 1) {
      other = advanceClubEvents(other, matchday);
    }
    expect(other.events).toEqual(save.events);
    for (const event of save.events ?? []) {
      expect(event.title.length).toBeGreaterThan(0);
      expect(event.text.length).toBeGreaterThan(0);
      expect(event.effectText.length).toBeGreaterThan(0);
    }
  });

  it("changes fan mood or stars when an event fires", () => {
    let save = makeSave();
    const before = lifeOf(save);
    let changed = false;
    for (let matchday = 1; matchday <= 20; matchday += 1) {
      const next = advanceClubEvents(save, matchday);
      if ((next.events ?? []).length > (save.events ?? []).length) {
        const after = lifeOf(next);
        expect(
          after.fanMood !== before.fanMood ||
            after.stars !== before.stars ||
            next.teamMorale !== save.teamMorale,
        ).toBe(true);
        changed = true;
        break;
      }
      save = next;
    }
    expect(changed).toBe(true);
  });
});
