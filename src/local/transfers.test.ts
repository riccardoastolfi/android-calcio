import { describe, expect, it } from "vitest";
import { createTactics } from "../engine";
import {
  buildAutoLineup,
  getAllPlayers,
  getPlayer,
  getPlayerClubId,
  getSquadForClub,
} from "./dataset";
import type { LocalCareerSave } from "./storage";
import {
  bidCredibility,
  createTransferStateForCareer,
  ensureTransferState,
  estimateMarketValue,
  expireUserContracts,
  generateIncomingOffers,
  getContract,
  getFreeAgents,
  marketValueForSave,
  minimumAcceptableFee,
  TRANSFER_STATE_VERSION,
  renewalWageDemand,
  respondToIncomingOffer,
  SEASON_END_DATE,
  signingWageDemand,
  submitContractProposal,
  submitTransferBid,
  toggleTransferList,
  userWageSpend,
} from "./transfers";

function makeCareer(clubId: string): LocalCareerSave {
  const now = new Date().toISOString();
  return {
    id: "career-test",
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

describe("local transfer market", () => {
  it("creates default contracts and budgets for every player", () => {
    const save = makeCareer("inter");
    expect(Object.keys(save.contracts)).toHaveLength(getAllPlayers().length);
    expect(save.transferBudget).toBeGreaterThan(0);
    expect(save.wageBudget).toBeGreaterThan(0);
    expect(userWageSpend(save)).toBeLessThanOrEqual(save.wageBudget);
    for (const player of getSquadForClub("inter", save.playerClubs)) {
      const contract = getContract(save, player.id);
      expect(contract.wage).toBeGreaterThanOrEqual(500);
      expect(contract.contractEnd.endsWith("-06-30")).toBe(true);
    }
  });

  it("negotiates a bid, counters a low fee, and completes a transfer", () => {
    const save = makeCareer("inter");
    const candidates = getAllPlayers().filter((player) => {
      const clubId = getPlayerClubId(player, save.playerClubs);
      if (!clubId || clubId === save.clubId) return false;
      const fee = minimumAcceptableFee(save, player);
      const wage = signingWageDemand(save, player);
      return fee <= save.transferBudget && userWageSpend(save) + wage <= save.wageBudget;
    });
    const target = candidates[0];
    expect(target).toBeDefined();

    const minimumFee = minimumAcceptableFee(save, target);
    const lowballFee = Math.round(minimumFee * 0.5);
    const lowballBid = submitTransferBid(save, target.id, lowballFee);
    expect(lowballBid.decision).toBe("rejected");
    expect(lowballBid.suggestedFee).toBeNull();
    expect(bidCredibility(save, target, lowballFee).level).toBe("low");
    expect(bidCredibility(save, target, Math.round(minimumFee * 0.9)).level).toBe(
      "close",
    );
    expect(bidCredibility(save, target, minimumFee).level).toBe("fair");

    const lowBid = submitTransferBid(save, target.id, Math.round(minimumFee * 0.85));
    expect(lowBid.decision).toBe("counter");
    expect(lowBid.suggestedFee).not.toBeNull();
    expect(lowBid.suggestedFee ?? 0).toBeLessThanOrEqual(minimumFee);
    expect(lowBid.suggestedFee ?? 0).toBeGreaterThanOrEqual(
      Math.round(minimumFee * 0.85),
    );

    const acceptedBid = submitTransferBid(save, target.id, minimumFee);
    expect(acceptedBid.decision).toBe("accepted");

    const demand = signingWageDemand(save, target);
    const lowball = submitContractProposal(
      save,
      target.id,
      Math.round(demand * 0.5),
      3,
      "transfer",
      minimumFee,
    );
    expect(lowball.decision).toBe("rejected");
    expect(lowball.save).toBe(save);

    const contract = submitContractProposal(
      save,
      target.id,
      demand,
      3,
      "transfer",
      minimumFee,
    );
    expect(contract.decision).toBe("accepted");
    const next = contract.save;
    expect(getPlayerClubId(target, next.playerClubs)).toBe("inter");
    expect(next.transferBudget).toBe(save.transferBudget - minimumFee);
    expect(getContract(next, target.id).wage).toBe(demand);
    expect(getContract(next, target.id).contractEnd).toBe("2029-06-30");
    expect(next.transferLog.some((entry) => entry.type === "buy")).toBe(true);
  });

  it("renews a contract and counters a low wage", () => {
    const save = makeCareer("inter");
    const squad = getSquadForClub("inter", save.playerClubs);
    const player = squad.find((candidate) => {
      const current = getContract(save, candidate.id);
      const demand = renewalWageDemand(save, candidate);
      return userWageSpend(save) - current.wage + demand <= save.wageBudget;
    });
    expect(player).toBeDefined();
    if (!player) return;
    const demand = renewalWageDemand(save, player);
    const current = getContract(save, player.id);

    const counter = submitContractProposal(
      save,
      player.id,
      Math.round(demand * 0.8),
      2,
      "renewal",
    );
    expect(counter.decision).toBe("counter");
    expect(counter.suggestedWage).toBe(demand);

    const accepted = submitContractProposal(save, player.id, demand, 2, "renewal");
    expect(accepted.decision).toBe("accepted");
    const nextContract = getContract(accepted.save, player.id);
    expect(nextContract.wage).toBe(demand);
    const oldEndYear = Number(current.contractEnd.slice(0, 4));
    const newEndYear = Number(nextContract.contractEnd.slice(0, 4));
    expect(newEndYear).toBeGreaterThanOrEqual(oldEndYear + 2);
    expect(accepted.save.transferLog.some((entry) => entry.type === "renew")).toBe(true);
  });

  it("sells a transfer-listed player when an offer arrives", () => {
    const base = makeCareer("inter");
    const player = getSquadForClub("inter", base.playerClubs).find(
      (candidate) => candidate.documented.positionGroup !== "GK",
    );
    expect(player).toBeDefined();
    if (!player) return;
    let save = generateIncomingOffers(toggleTransferList(base, player.id));
    for (
      let matchday = 2;
      matchday <= 40 && !save.offers.some((item) => item.playerId === player.id);
      matchday += 1
    ) {
      save = generateIncomingOffers({ ...save, matchday });
    }
    const offer = save.offers.find((item) => item.playerId === player.id);
    expect(offer).toBeDefined();
    if (!offer) return;

    const response = respondToIncomingOffer(save, offer.id, true);
    expect(response.decision).toBe("accepted");
    const next = response.save;
    expect(getPlayerClubId(player, next.playerClubs)).toBe(offer.fromClubId);
    expect(next.transferBudget).toBe(base.transferBudget + offer.fee);
    expect(next.offers.some((item) => item.id === offer.id)).toBe(false);
    expect(Object.values(next.lineup)).not.toContain(player.id);
    expect(next.transferLog.some((entry) => entry.type === "sell")).toBe(true);
  });

  it("drains patience and blocks talks when the club loses patience", () => {
    const base = makeCareer("inter");
    const target = getAllPlayers().find((player) => {
      const clubId = getPlayerClubId(player, base.playerClubs);
      if (!clubId || clubId === base.clubId) return false;
      return minimumAcceptableFee(base, player) <= base.transferBudget;
    });
    expect(target).toBeDefined();
    if (!target) return;
    const ask = minimumAcceptableFee(base, target);
    let save = base;
    let blocked = false;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const bid = submitTransferBid(save, target.id, Math.round(ask * 0.6));
      save = bid.save;
      expect(bid.decision === "rejected" || bid.decision === "counter").toBe(true);
      if (save.negotiations?.[target.id]?.status === "collapsed") {
        blocked = true;
        break;
      }
    }
    expect(blocked).toBe(true);
    const state = save.negotiations?.[target.id];
    expect(state?.patience).toBe(0);
    expect(state?.blockedUntilMatchday).toBeGreaterThan(save.matchday);
    const blockedBid = submitTransferBid(save, target.id, ask);
    expect(blockedBid.decision).toBe("rejected");
    expect(blockedBid.message).toContain("chiuso la trattativa");
    const later = submitTransferBid(
      { ...save, matchday: (state?.blockedUntilMatchday ?? 0) + 1 },
      target.id,
      ask,
    );
    expect(later.decision).toBe("accepted");
  });

  it("changes market value with season performance", () => {
    const base = makeCareer("inter");
    const player = getSquadForClub("inter", base.playerClubs)[0];
    const neutral = marketValueForSave(base, player);
    const inForm: LocalCareerSave = {
      ...base,
      seasonStats: {
        [player.id]: { apps: 20, minutes: 1800, ratingSum: 150, goals: 15, assists: 8 },
      },
    };
    const poorForm: LocalCareerSave = {
      ...base,
      seasonStats: {
        [player.id]: { apps: 20, minutes: 1800, ratingSum: 116, goals: 0, assists: 0 },
      },
    };
    expect(marketValueForSave(inForm, player)).toBeGreaterThan(neutral);
    expect(marketValueForSave(poorForm, player)).toBeLessThan(neutral);
  });

  it("sends unsolicited offers for top players during the season", () => {
    let save = makeCareer("inter");
    let found: { playerId: string; fee: number; unsolicited?: boolean } | null = null;
    for (let matchday = 1; matchday <= 38 && !found; matchday += 1) {
      save = generateIncomingOffers({
        ...save,
        matchday,
        offers: save.offers.filter((offer) => !offer.unsolicited),
      });
      found = save.offers.find((offer) => offer.unsolicited) ?? null;
    }
    expect(found).not.toBeNull();
    if (!found) return;
    const offered = getPlayer(found.playerId);
    expect(offered).toBeDefined();
    expect(getPlayerClubId(offered!, save.playerClubs)).toBe("inter");
    expect(getContract(save, found.playerId).transferListed).toBe(false);
    expect(found.fee).toBeGreaterThan(0);
  });

  it("releases expiring contracts at the end of the season", () => {
    const base = makeCareer("inter");
    const [released, kept] = getSquadForClub("inter", base.playerClubs);
    const save: LocalCareerSave = {
      ...base,
      contracts: {
        ...base.contracts,
        [released.id]: {
          ...getContract(base, released.id),
          contractEnd: SEASON_END_DATE,
        },
        [kept.id]: {
          ...getContract(base, kept.id),
          contractEnd: "2030-06-30",
        },
      },
      transferBudget: 1234567,
    };
    const next = expireUserContracts(save);
    expect(getPlayerClubId(released, next.playerClubs)).toBeNull();
    expect(getPlayerClubId(kept, next.playerClubs)).toBe("inter");
    expect(getFreeAgents(next).some((player) => player.id === released.id)).toBe(true);
    expect(next.transferLog.some((entry) => entry.type === "expire" && entry.playerId === released.id)).toBe(true);

    const freeAgent = getPlayer(released.id);
    expect(freeAgent).toBeDefined();
    if (freeAgent) {
      const demand = signingWageDemand(next, freeAgent);
      const wageFits = userWageSpend(next) + demand <= next.wageBudget;
      const proposal = submitContractProposal(next, released.id, demand, 2, "free-agent");
      if (wageFits) {
        expect(proposal.decision).toBe("accepted");
      }
    }
  });

  it("values young strong players much higher than veterans", () => {
    const base = getPlayer("como-nico-paz");
    expect(base).toBeDefined();
    if (!base) return;
    const young = {
      ...base,
      documented: { ...base.documented, birthDate: "2004-09-08" },
      estimated: {
        ...base.estimated,
        currentAbility: 15,
        hidden: { ...base.estimated.hidden, potential: 18 },
      },
    };
    const veteran = {
      ...base,
      documented: { ...base.documented, birthDate: "1994-09-08" },
      estimated: {
        ...base.estimated,
        currentAbility: 15,
        hidden: { ...base.estimated.hidden, potential: 15 },
      },
    };
    expect(estimateMarketValue(young)).toBeGreaterThan(
      estimateMarketValue(veteran) * 2,
    );
    for (const player of getAllPlayers()) {
      expect(estimateMarketValue(player)).toBeGreaterThan(0);
    }
  });

  it("migrates old market saves to the new value scale", () => {
    const career = makeCareer("inter");
    const oldWage = 1200;
    const legacy = {
      ...career,
      version: 2,
      transferBudget: 3_990_000,
      contracts: {
        ...career.contracts,
        [getSquadForClub("inter", career.playerClubs)[0].id]: {
          wage: oldWage,
          contractEnd: "2029-06-30",
          transferListed: true,
        },
      },
      offers: [
        { id: "old-offer", playerId: "x", fromClubId: "milan", fee: 500_000 },
      ],
    };
    const migrated = ensureTransferState(legacy);
    expect(migrated.version).toBe(TRANSFER_STATE_VERSION);
    expect(migrated.transferBudget).toBeGreaterThan(legacy.transferBudget * 5);
    expect(migrated.offers).toEqual([]);
    const firstPlayer = getSquadForClub("inter", migrated.playerClubs)[0];
    const migratedContract = getContract(migrated, firstPlayer.id);
    expect(migratedContract.wage).toBeGreaterThan(oldWage);
    expect(migratedContract.contractEnd).toBe("2029-06-30");
    expect(migratedContract.transferListed).toBe(true);
  });

  it("fills transfer fields for saves created before the market", () => {
    const career = makeCareer("napoli");
    const legacy = { ...career } as Partial<LocalCareerSave>;
    delete legacy.version;
    delete legacy.transferBudget;
    delete legacy.wageBudget;
    delete legacy.contracts;
    delete legacy.playerClubs;
    delete legacy.transferLog;
    delete legacy.offers;
    const migrated = ensureTransferState(legacy as LocalCareerSave);
    expect(migrated.version).toBe(TRANSFER_STATE_VERSION);
    expect(migrated.transferBudget).toBeGreaterThan(0);
    expect(Object.keys(migrated.contracts)).toHaveLength(getAllPlayers().length);
    expect(migrated.offers).toEqual([]);
  });
});
