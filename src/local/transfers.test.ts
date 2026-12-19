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
  createTransferStateForCareer,
  ensureTransferState,
  expireUserContracts,
  generateIncomingOffers,
  getContract,
  getFreeAgents,
  minimumAcceptableFee,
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
    const lowBid = submitTransferBid(save, target.id, Math.round(minimumFee * 0.7));
    expect(lowBid.decision).toBe("counter");
    expect(lowBid.suggestedFee).toBe(minimumFee);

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
    for (let matchday = 2; matchday <= 40 && save.offers.length === 0; matchday += 1) {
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
    expect(migrated.version).toBe(2);
    expect(migrated.transferBudget).toBeGreaterThan(0);
    expect(Object.keys(migrated.contracts)).toHaveLength(getAllPlayers().length);
    expect(migrated.offers).toEqual([]);
  });
});
