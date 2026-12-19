import { describe, expect, it } from "vitest";
import { createTactics, type MatchEvent, type MatchResult } from "../engine";
import {
  applyMatchdayDiscipline,
  createDisciplineState,
  ensureDisciplineState,
  getPlayerDiscipline,
  isPlayerOnWarning,
  isPlayerSuspended,
  YELLOW_SUSPENSION_THRESHOLD,
  type DisciplineState,
} from "./discipline";
import {
  buildAutoLineup,
  buildTeamForMatch,
  getSquadForClub,
  sanitizeLineupForClub,
} from "./dataset";
import type { LocalCareerSave } from "./storage";

function card(
  type: MatchEvent["type"],
  playerId: string,
  teamId = "inter",
  minute = 20,
): MatchEvent {
  return { minute, extraMinute: 0, type, teamId, playerId };
}

function matchOf(...events: MatchEvent[]): Pick<MatchResult, "events"> {
  return { events };
}

describe("local discipline", () => {
  it("suspends a player after five yellow cards and resets the cycle", () => {
    let state: DisciplineState = createDisciplineState();
    for (let i = 0; i < YELLOW_SUSPENSION_THRESHOLD - 1; i += 1) {
      state = applyMatchdayDiscipline(state, [
        matchOf(card("yellowCard", "p1")),
      ]);
    }
    expect(getPlayerDiscipline(state, "p1").yellowCards).toBe(4);
    expect(isPlayerOnWarning(state, "p1")).toBe(true);
    expect(isPlayerSuspended(state, "p1")).toBe(false);

    state = applyMatchdayDiscipline(state, [
      matchOf(card("yellowCard", "p1")),
    ]);
    expect(getPlayerDiscipline(state, "p1")).toEqual({
      yellowCards: 0,
      suspendedMatches: 1,
    });
    expect(isPlayerSuspended(state, "p1")).toBe(true);
  });

  it("suspends for a second yellow without counting that yellow in the cycle", () => {
    const before: DisciplineState = {
      p1: { yellowCards: 4, suspendedMatches: 0 },
    };
    const after = applyMatchdayDiscipline(before, [
      matchOf(card("yellowCard", "p1"), card("secondYellow", "p1")),
    ]);
    expect(getPlayerDiscipline(after, "p1")).toEqual({
      yellowCards: 4,
      suspendedMatches: 1,
    });
  });

  it("suspends for a straight red and keeps previous yellows", () => {
    const before: DisciplineState = {
      p1: { yellowCards: 3, suspendedMatches: 0 },
    };
    const after = applyMatchdayDiscipline(before, [
      matchOf(card("yellowCard", "p1"), card("redCard", "p1")),
    ]);
    expect(getPlayerDiscipline(after, "p1")).toEqual({
      yellowCards: 4,
      suspendedMatches: 1,
    });
  });

  it("serves one match of a ban per matchday, before new cards", () => {
    let state: DisciplineState = {
      banned: { yellowCards: 0, suspendedMatches: 2 },
      bannedOne: { yellowCards: 2, suspendedMatches: 1 },
    };
    state = applyMatchdayDiscipline(state, [
      matchOf(card("redCard", "newRed", "milan")),
      matchOf(),
    ]);
    expect(state.banned?.suspendedMatches).toBe(1);
    expect(state.bannedOne).toEqual({ yellowCards: 2, suspendedMatches: 0 });
    expect(getPlayerDiscipline(state, "newRed").suspendedMatches).toBe(1);

    state = applyMatchdayDiscipline(state, [matchOf()]);
    expect(state.banned).toBeUndefined();
    expect(getPlayerDiscipline(state, "newRed").suspendedMatches).toBe(0);
  });

  it("fills and cleans the discipline state of old saves", () => {
    const migrated = ensureDisciplineState({} as LocalCareerSave);
    expect(migrated.discipline).toEqual({});
    const cleaned = ensureDisciplineState({
      discipline: {
        bad: { yellowCards: -3, suspendedMatches: "x" },
        zero: { yellowCards: 0, suspendedMatches: 0 },
        ok: { yellowCards: 2, suspendedMatches: 1 },
      },
    } as unknown as LocalCareerSave);
    expect(cleaned.discipline).toEqual({
      ok: { yellowCards: 2, suspendedMatches: 1 },
    });
  });

  it("leaves suspended players out of automatic lineups and squads", () => {
    const formation = "4-3-3" as const;
    const squad = getSquadForClub("inter");
    const suspendedId = squad[0].id;
    const discipline: DisciplineState = {
      [suspendedId]: { yellowCards: 0, suspendedMatches: 1 },
    };
    const auto = buildAutoLineup("inter", formation, undefined, discipline);
    expect(Object.values(auto)).not.toContain(suspendedId);
    expect(Object.values(auto)).toHaveLength(11);

    const team = buildTeamForMatch({
      clubId: "inter",
      tactics: createTactics(formation),
      discipline,
    });
    expect(team.players.some((player) => player.id === suspendedId)).toBe(false);
  });

  it("replaces only the suspended player in a saved user lineup", () => {
    const formation = "4-3-3" as const;
    const lineup = buildAutoLineup("inter", formation);
    const slotIds = Object.keys(lineup);
    const suspendedSlot = slotIds[0];
    const suspendedId = lineup[suspendedSlot];
    const discipline: DisciplineState = {
      [suspendedId]: { yellowCards: 0, suspendedMatches: 1 },
    };
    const sanitized = sanitizeLineupForClub({
      clubId: "inter",
      formation,
      lineup,
      discipline,
    });
    expect(sanitized[suspendedSlot]).not.toBe(suspendedId);
    expect(Object.values(sanitized)).not.toContain(suspendedId);
    expect(new Set(Object.values(sanitized)).size).toBe(11);
    for (const slotId of slotIds.slice(1)) {
      expect(sanitized[slotId]).toBe(lineup[slotId]);
    }

    const team = buildTeamForMatch({
      clubId: "inter",
      tactics: createTactics(formation),
      lineup,
      discipline,
    });
    expect(team.lineup?.[suspendedSlot]).toBe(sanitized[suspendedSlot]);
    expect(Object.values(team.lineup ?? {})).not.toContain(suspendedId);
  });
});
