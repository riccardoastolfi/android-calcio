import { describe, expect, it } from "vitest";
import { autoPickLineup, simulateMatch, validateLineup } from "../engine";
import { serieA202627Dataset } from "./serie-a-2026-27";
import { calculateAge, toSimPlayer, toSimTeam } from "./simAdapter";

describe("simAdapter", () => {
  it("calculates age in full years on the snapshot date", () => {
    expect(calculateAge("2000-12-18", "2026-12-18")).toBe(26);
    expect(calculateAge("2000-12-19", "2026-12-18")).toBe(25);
    expect(calculateAge(null, "2026-12-18")).toBeUndefined();
  });

  it("converts a player record without dropping estimated data", () => {
    const record = serieA202627Dataset.players[0];
    const simPlayer = toSimPlayer(record, serieA202627Dataset.manifest.snapshotDate);
    expect(simPlayer.id).toBe(record.id);
    expect(simPlayer.name).toBe(record.documented.name);
    expect(simPlayer.role).toBe(record.estimated.role);
    expect(simPlayer.alternateRoles).toEqual(record.estimated.alternateRoles);
    expect(simPlayer.attributes).toEqual(record.estimated.attributes);
    expect(simPlayer.hidden).toEqual(record.estimated.hidden);
    expect(simPlayer.attributes).not.toBe(record.estimated.attributes);
  });

  it("builds a valid XI for every club in the dataset", () => {
    for (const club of serieA202627Dataset.clubs) {
      const team = toSimTeam(club, serieA202627Dataset.players, {
        snapshotDate: serieA202627Dataset.manifest.snapshotDate,
      });
      expect(team.id).toBe(club.id);
      expect(team.players.length).toBeGreaterThanOrEqual(11);
      const slots = autoPickLineup(team.players, "4-4-2");
      expect(slots).toHaveLength(11);
      const lineup = Object.fromEntries(slots.map((slot) => [slot.slot.id, slot.playerId]));
      expect(validateLineup("4-4-2", lineup, team.players).valid).toBe(true);
    }
  });

  it("simulates a match between two imported clubs", () => {
    const snapshotDate = serieA202627Dataset.manifest.snapshotDate;
    const inter = serieA202627Dataset.clubs.find((club) => club.id === "inter");
    const napoli = serieA202627Dataset.clubs.find((club) => club.id === "napoli");
    expect(inter).toBeDefined();
    expect(napoli).toBeDefined();
    if (!inter || !napoli) return;

    const home = toSimTeam(inter, serieA202627Dataset.players, {
      snapshotDate,
      formation: "3-5-2",
    });
    const away = toSimTeam(napoli, serieA202627Dataset.players, {
      snapshotDate,
      formation: "4-3-3",
    });
    const result = simulateMatch(home, away, { seed: "dataset-smoke-test" });
    expect(result.homeTeamId).toBe("inter");
    expect(result.awayTeamId).toBe("napoli");
    expect(result.homeGoals).toBeGreaterThanOrEqual(0);
    expect(result.awayGoals).toBeGreaterThanOrEqual(0);
    expect(result.events.length).toBeGreaterThan(0);
    expect(result.stats.home.possessionPct + result.stats.away.possessionPct).toBeCloseTo(100, 0);
    const teamIds = new Set(["inter", "napoli"]);
    for (const event of result.events) {
      expect(teamIds.has(event.teamId)).toBe(true);
    }
    expect(result.homeGoals).toBe(
      result.events.filter((event) => event.type === "goal" && event.teamId === "inter").length,
    );
    expect(result.awayGoals).toBe(
      result.events.filter((event) => event.type === "goal" && event.teamId === "napoli").length,
    );
  });
});
