import { describe, expect, it } from "vitest";
import { importDataset } from "../data/import";
import { DEFAULT_FIELD_POLICY } from "../data/schema";
import {
  MARKET_CLUBS,
  MARKET_LEAGUES,
  MARKET_PLAYERS,
  MARKET_SOURCES,
  MARKET_SEASON,
  marketGroupForLeague,
} from "../data/market-2026-27/marketData";
import { serieA202627Dataset } from "../data/serie-a-2026-27";
import { createTactics } from "../engine";
import {
  buildAutoLineup,
  getAllClubs,
  getAllPlayers,
  getClub,
  getPlayer,
  getPlayerClubId,
  getSquad,
  getSquadForClub,
  SERIE_A_CLUB_IDS,
  SERIE_A_CLUBS,
} from "./dataset";
import type { LocalCareerSave } from "./storage";
import {
  createTransferStateForCareer,
  minimumAcceptableFee,
  signingWageDemand,
  submitContractProposal,
  submitTransferBid,
  userWageSpend,
} from "./transfers";

function makeCareer(clubId: string): LocalCareerSave {
  const now = new Date().toISOString();
  return {
    id: "career-market-test",
    name: `Mister — ${clubId}`,
    createdAt: now,
    updatedAt: now,
    managerName: "Mister",
    clubId,
    careerSeed: "test-seed",
    tactics: createTactics("4-3-3"),
    lineup: buildAutoLineup(clubId, "4-3-3"),
    matchday: 1,
    results: {},
    discipline: {},
    ...createTransferStateForCareer(clubId),
  };
}

function validateLeagueDataset(leagueId: string): void {
  const clubs = MARKET_CLUBS.filter((club) => club.documented.leagueId === leagueId);
  const clubIds = new Set(clubs.map((club) => club.id));
  const players = MARKET_PLAYERS.filter((player) => clubIds.has(player.clubId));
  const sourceIds = new Set<string>();
  for (const club of clubs) for (const id of club.sourceIds) sourceIds.add(id);
  for (const player of players) for (const id of player.sourceIds) sourceIds.add(id);
  const league = MARKET_LEAGUES.find((item) => item.id === leagueId);
  if (!league) throw new Error(`Missing league ${leagueId}`);
  const result = importDataset({
    manifest: JSON.stringify({
      schemaVersion: 1,
      datasetId: `market-${leagueId}-2026-27`,
      name: `Mercato ${league.name} 2026/27`,
      season: MARKET_SEASON,
      competition: {
        id: leagueId,
        name: league.name,
        countryCode: league.countryCode,
        teamCount: clubs.length,
        format: "girone",
      },
      snapshotDate: "2026-12-19",
      licenses: [
        {
          id: "cc-by-sa-4.0",
          name: "Creative Commons Attribution-ShareAlike 4.0 International",
          url: "https://creativecommons.org/licenses/by-sa/4.0/",
          attributionRequired: true,
          shareAlike: true,
        },
      ],
      datasetLicense: {
        id: "cc-by-sa-4.0",
        name: "Creative Commons Attribution-ShareAlike 4.0 International",
        url: "https://creativecommons.org/licenses/by-sa/4.0/",
        attribution: "Wikipedia contributors",
      },
      fieldPolicy: DEFAULT_FIELD_POLICY,
      sources: MARKET_SOURCES.filter((source) => sourceIds.has(source.id)).map((source) => ({
        id: source.id,
        title: source.title,
        publisher: "Wikipedia",
        url: source.url,
        language: source.language,
        licenseId: "cc-by-sa-4.0",
        licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
        retrievedAt: "2026-12-19",
        revisionId: source.revisionId,
        revisionTimestamp: source.revisionTimestamp ?? undefined,
        usedFor: ["clubs", "players"],
      })),
      notes: [],
    }),
    clubs: { format: "json", content: JSON.stringify(clubs) },
    players: { format: "json", content: JSON.stringify(players) },
  });
  expect(result.dataset.clubs).toHaveLength(clubs.length);
  expect(result.dataset.players).toHaveLength(players.length);
}

describe("extended transfer market pool", () => {
  it("loads real clubs and players from Serie B, Serie C and foreign leagues", () => {
    expect(MARKET_LEAGUES.length).toBe(8);
    expect(MARKET_LEAGUES.map((league) => marketGroupForLeague(league.id))).toEqual(
      expect.arrayContaining(["serie-b", "serie-c", "estero"]),
    );
    expect(MARKET_CLUBS.length).toBeGreaterThanOrEqual(180);
    expect(MARKET_PLAYERS.length).toBeGreaterThan(5000);
    expect(getAllPlayers().length).toBe(
      MARKET_PLAYERS.length + serieA202627Dataset.players.length,
    );
    expect(getAllClubs().length).toBe(MARKET_CLUBS.length + SERIE_A_CLUBS.length);
    expect(SERIE_A_CLUBS).toHaveLength(20);
    expect(SERIE_A_CLUB_IDS).not.toContain(MARKET_CLUBS[0].id);

    const palermo = getAllClubs().find(
      (club) =>
        club.documented.leagueId === "serie-b" &&
        club.documented.name.toLowerCase().includes("palermo"),
    );
    expect(palermo).toBeDefined();
    if (palermo) expect(getSquad(palermo.id).length).toBeGreaterThan(11);

    const arsenal = getAllClubs().find((club) => club.id === "premier-league-arsenal-f-c");
    expect(arsenal).toBeDefined();
    if (arsenal) {
      expect(arsenal.documented.leagueId).toBe("premier-league");
      expect(arsenal.estimated.method).toBe("heuristic-market-v2");
      expect(getSquad(arsenal.id).some((player) => player.documented.name === "David Raya")).toBe(
        true,
      );
    }

    for (const league of MARKET_LEAGUES) {
      validateLeagueDataset(league.id);
    }
  });

  it("handles external club and player lookups and keeps Serie A fixtures separate", () => {
    const external = MARKET_CLUBS[0];
    expect(getClub(external.id)?.documented.name).toBe(external.documented.name);
    for (const club of SERIE_A_CLUBS) {
      expect(club.documented.leagueId).toBe("serie-a");
    }
    const samplePlayer = MARKET_PLAYERS[0];
    expect(getPlayer(samplePlayer.id)?.clubId).toBe(samplePlayer.clubId);
    expect(samplePlayer.estimated.attributes.finishing).toBeGreaterThanOrEqual(1);
    expect(samplePlayer.estimated.hidden.potential).toBeGreaterThanOrEqual(
      samplePlayer.estimated.currentAbility,
    );
  });

  it("buys a player from Serie B and one from a foreign league", () => {
    const save = makeCareer("inter");
    const clubLeague = (clubId: string): string => getClub(clubId)?.documented.leagueId ?? "";
    const candidatesFor = (group: "serie-b" | "estero") =>
      getAllPlayers().filter((player) => {
        const clubId = getPlayerClubId(player, save.playerClubs);
        if (!clubId || clubId === save.clubId) return false;
        if (marketGroupForLeague(clubLeague(clubId)) !== group) return false;
        const fee = minimumAcceptableFee(save, player);
        const wage = signingWageDemand(save, player);
        return fee <= save.transferBudget && userWageSpend(save) + wage <= save.wageBudget;
      });

    let currentSave = save;
    for (const group of ["serie-b", "estero"] as const) {
      const candidates = candidatesFor(group);
      expect(candidates.length).toBeGreaterThan(0);
      const target = [...candidates].sort(
        (a, b) => minimumAcceptableFee(currentSave, a) - minimumAcceptableFee(currentSave, b),
      )[0];
      const sellerClubId = getPlayerClubId(target, currentSave.playerClubs);
      expect(sellerClubId).not.toBeNull();
      const sellerLeague = clubLeague(sellerClubId ?? "");
      expect(
        group === "estero"
          ? marketGroupForLeague(sellerLeague) === "estero"
          : marketGroupForLeague(sellerLeague) === "serie-b",
      ).toBe(true);

      const fee = minimumAcceptableFee(currentSave, target);
      const bid = submitTransferBid(currentSave, target.id, fee);
      expect(bid.decision).toBe("accepted");
      const demand = signingWageDemand(currentSave, target);
      const proposal = submitContractProposal(
        currentSave,
        target.id,
        demand,
        3,
        "transfer",
        fee,
      );
      expect(proposal.decision).toBe("accepted");
      currentSave = proposal.save;
      expect(getPlayerClubId(target, currentSave.playerClubs)).toBe("inter");
      expect(
        getSquadForClub("inter", currentSave.playerClubs).some((player) => player.id === target.id),
      ).toBe(true);
    }
  });
});
