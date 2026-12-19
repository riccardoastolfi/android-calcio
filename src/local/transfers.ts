/**
 * Local transfer market engine for the Serie A 2026/27 career mode.
 *
 * The rules and formulas are adapted from the old OpenFoot engine:
 * - market value = ovr^2 * age factor (young 900, prime 700, veteran 420)
 * - weekly wage = market value / 210
 * - transfer budget = reputation * 4200, weekly wage budget = reputation * 420
 * - contracts end on 30 June
 *
 * Ratings use the 1-20 scale, so the old 1-99 overall is mapped to
 * currentAbility * 5 and the old 400-800 reputation to reputation * 50.
 */
import type { PlayerRecord } from "../data/schema";
import type { Tactics } from "../engine";
import { calculateAge } from "../data/simAdapter";
import {
  buildAutoLineup,
  getAllPlayers,
  getClub,
  getPlayer,
  getPlayerClubId,
  getSquadForClub,
  SERIE_A_CLUBS,
  SNAPSHOT_DATE,
  type PlayerClubOverrides,
} from "./dataset";
import type { LocalCareerSave } from "./storage";

export const SEASON_START_YEAR = 2026;
export const SEASON_END_YEAR = 2027;
export const SEASON_END_DATE = "2027-06-30";
export const MIN_SQUAD_AFTER_SALE = 14;
export const MIN_GOALKEEPERS_AFTER_SALE = 2;
export const MAX_CONTRACT_YEARS = 5;

export interface PlayerContractState {
  /** Weekly wage in euros. */
  wage: number;
  /** ISO date, always 30 June of the final season. */
  contractEnd: string;
  transferListed: boolean;
}

export interface TransferLogEntry {
  id: string;
  type: "buy" | "sell" | "renew" | "expire" | "free-agent";
  playerId: string;
  playerName: string;
  otherClubId: string | null;
  fee: number;
  wage: number;
  contractEnd: string;
  matchday: number;
}

export interface IncomingOffer {
  id: string;
  playerId: string;
  fromClubId: string;
  fee: number;
}

export interface TransferStateFields {
  version: number;
  transferBudget: number;
  /** Weekly wage budget in euros. */
  wageBudget: number;
  contracts: Record<string, PlayerContractState>;
  playerClubs: PlayerClubOverrides;
  transferLog: TransferLogEntry[];
  offers: IncomingOffer[];
}

export interface TransferSaveState extends TransferStateFields {
  id: string;
  clubId: string;
  careerSeed: string;
  matchday: number;
  tactics: Tactics;
  lineup: Record<string, string>;
}

export type ContractMode = "transfer" | "renewal" | "free-agent";

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundTo(value: number, step: number): number {
  return Math.round(value / step) * step;
}

export function formatEuro(value: number): string {
  return `€ ${Math.round(value).toLocaleString("it-IT")}`;
}

export function formatContractEnd(contractEnd: string): string {
  const [year, month, day] = contractEnd.split("-");
  if (!year || !month || !day) return contractEnd;
  return `${day}/${month}/${year}`;
}

export function estimatePlayerAge(player: PlayerRecord): number {
  return calculateAge(player.documented.birthDate, SNAPSHOT_DATE) ?? 27;
}

/** Market value estimate in euros, adapted from the old engine formula. */
export function estimateMarketValue(player: PlayerRecord): number {
  const age = estimatePlayerAge(player);
  const ovr99 = player.estimated.currentAbility * 5;
  const ageFactor = age <= 23 ? 900 : age <= 29 ? 700 : 420;
  return Math.round(ovr99 * ovr99 * ageFactor);
}

/** Weekly wage estimate in euros from the market value. */
export function estimateWage(marketValue: number): number {
  return Math.max(500, Math.round(marketValue / 210));
}

export function defaultContractFor(player: PlayerRecord): PlayerContractState {
  const marketValue = estimateMarketValue(player);
  const endYear = SEASON_END_YEAR + (hashString(player.id) % 4);
  return {
    wage: estimateWage(marketValue),
    contractEnd: `${endYear}-06-30`,
    transferListed: false,
  };
}

export function defaultFinancesForClub(clubId: string): {
  transferBudget: number;
  wageBudget: number;
} {
  const club = getClub(clubId);
  const reputation99 = (club?.estimated.reputation ?? 10) * 50;
  const baseTransferBudget = reputation99 * 4200;
  const baseWageBudget = reputation99 * 420;
  const weeklyBill = getSquadForClub(clubId).reduce(
    (sum, player) => sum + defaultContractFor(player).wage,
    0,
  );
  return {
    transferBudget: baseTransferBudget,
    wageBudget: Math.max(baseWageBudget, roundTo(weeklyBill * 1.25, 100)),
  };
}

/** Initial transfer state for a new career. */
export function createTransferStateForCareer(clubId: string): TransferStateFields {
  const contracts: Record<string, PlayerContractState> = {};
  for (const player of getAllPlayers()) {
    contracts[player.id] = defaultContractFor(player);
  }
  const finances = defaultFinancesForClub(clubId);
  return {
    version: 2,
    transferBudget: finances.transferBudget,
    wageBudget: finances.wageBudget,
    contracts,
    playerClubs: {},
    transferLog: [],
    offers: [],
  };
}

/** Fill transfer fields for saves created before the market existed (v1). */
export function ensureTransferState(save: LocalCareerSave): LocalCareerSave {
  const partial = save as Partial<TransferStateFields> & LocalCareerSave;
  if (
    partial.version === 2 &&
    typeof partial.transferBudget === "number" &&
    typeof partial.wageBudget === "number" &&
    partial.contracts &&
    partial.playerClubs &&
    Array.isArray(partial.transferLog) &&
    Array.isArray(partial.offers)
  ) {
    return save;
  }
  const contracts: Record<string, PlayerContractState> = {
    ...(partial.contracts ?? {}),
  };
  for (const player of getAllPlayers()) {
    if (!contracts[player.id]) {
      contracts[player.id] = defaultContractFor(player);
    }
  }
  const finances = defaultFinancesForClub(save.clubId);
  return {
    ...save,
    version: 2,
    transferBudget:
      typeof partial.transferBudget === "number"
        ? partial.transferBudget
        : finances.transferBudget,
    wageBudget:
      typeof partial.wageBudget === "number"
        ? partial.wageBudget
        : finances.wageBudget,
    contracts,
    playerClubs: partial.playerClubs ?? {},
    transferLog: partial.transferLog ?? [],
    offers: partial.offers ?? [],
  };
}

export function getContract(
  save: TransferSaveState,
  playerId: string,
): PlayerContractState {
  const existing = save.contracts[playerId];
  if (existing) return existing;
  const player = getPlayer(playerId);
  if (player) return defaultContractFor(player);
  return { wage: 500, contractEnd: SEASON_END_DATE, transferListed: false };
}

export function isContractExpiring(contract: PlayerContractState): boolean {
  return contract.contractEnd <= SEASON_END_DATE;
}

/** Weekly wage bill of the user's squad. */
export function userWageSpend(save: TransferSaveState): number {
  return getSquadForClub(save.clubId, save.playerClubs).reduce(
    (sum, player) => sum + getContract(save, player.id).wage,
    0,
  );
}

export function getFreeAgents(save: TransferSaveState): PlayerRecord[] {
  return getAllPlayers().filter(
    (player) => getPlayerClubId(player, save.playerClubs) === null,
  );
}

/** Minimum fee the selling club accepts, before negotiation. */
export function minimumAcceptableFee(
  save: TransferSaveState,
  player: PlayerRecord,
): number {
  const sellerClubId = getPlayerClubId(player, save.playerClubs);
  if (!sellerClubId) return 0;
  const sellerSquad = getSquadForClub(sellerClubId, save.playerClubs);
  const meanAbility =
    sellerSquad.length > 0
      ? sellerSquad.reduce((sum, item) => sum + item.estimated.currentAbility, 0) /
        sellerSquad.length
      : player.estimated.currentAbility;
  const keyPremium = clamp(
    1 + (player.estimated.currentAbility - meanAbility) * 0.05,
    0.9,
    1.4,
  );
  const contract = getContract(save, player.id);
  const expiringFactor = isContractExpiring(contract) ? 0.55 : 1;
  const temperament = 0.92 + (hashString(`${save.careerSeed}:${player.id}:fee`) % 21) / 100;
  const raw = estimateMarketValue(player) * expiringFactor * keyPremium * temperament;
  return Math.max(50000, roundTo(raw, 10000));
}

export interface BidResult {
  decision: "accepted" | "counter" | "rejected";
  message: string;
  suggestedFee: number | null;
}

/** Send a transfer bid to the club that owns the player. */
export function submitTransferBid(
  save: TransferSaveState,
  playerId: string,
  fee: number,
): BidResult {
  const player = getPlayer(playerId);
  if (!player) {
    return { decision: "rejected", message: "Giocatore non trovato.", suggestedFee: null };
  }
  const sellerClubId = getPlayerClubId(player, save.playerClubs);
  if (sellerClubId === save.clubId) {
    return {
      decision: "rejected",
      message: "Il giocatore è già nella tua rosa.",
      suggestedFee: null,
    };
  }
  if (!sellerClubId) {
    return {
      decision: "rejected",
      message: "Il giocatore è svincolato: usa la sezione Svincolati.",
      suggestedFee: null,
    };
  }
  if (!Number.isFinite(fee) || fee <= 0) {
    return { decision: "rejected", message: "Inserisci un'offerta valida.", suggestedFee: null };
  }
  if (fee > save.transferBudget) {
    return {
      decision: "rejected",
      message: `Offerta oltre il budget trasferimenti (${formatEuro(save.transferBudget)}).`,
      suggestedFee: null,
    };
  }
  const sellerName = getClub(sellerClubId)?.documented.name ?? sellerClubId;
  const sellerSquad = getSquadForClub(sellerClubId, save.playerClubs);
  if (sellerSquad.length <= MIN_SQUAD_AFTER_SALE) {
    return {
      decision: "rejected",
      message: `Il ${sellerName} non vende altri giocatori: rosa troppo corta.`,
      suggestedFee: null,
    };
  }
  const minimumFee = minimumAcceptableFee(save, player);
  if (fee >= minimumFee) {
    return {
      decision: "accepted",
      message: `Offerta accettata dal ${sellerName}. Ora concorda l'ingaggio con il giocatore.`,
      suggestedFee: null,
    };
  }
  if (fee >= minimumFee * 0.6) {
    return {
      decision: "counter",
      message: `Il ${sellerName} rifiuta ma chiede ${formatEuro(minimumFee)}.`,
      suggestedFee: minimumFee,
    };
  }
  return {
    decision: "rejected",
    message: `Il ${sellerName} rifiuta: l'offerta è troppo bassa.`,
    suggestedFee: null,
  };
}

/** Weekly wage the player asks to sign from another club or as a free agent. */
export function signingWageDemand(
  save: TransferSaveState,
  player: PlayerRecord,
): number {
  const contract = getContract(save, player.id);
  const base = Math.max(contract.wage, estimateWage(estimateMarketValue(player)) * 1.05);
  const reputation = getClub(save.clubId)?.estimated.reputation ?? 10;
  const appeal = clamp(1.08 - (reputation - 10) * 0.02, 0.85, 1.15);
  const variance = 0.98 + (hashString(`${save.careerSeed}:${player.id}:wage`) % 9) / 100;
  return Math.max(500, roundTo(base * appeal * variance, 100));
}

/** Weekly wage the player asks to renew with his current club. */
export function renewalWageDemand(
  save: TransferSaveState,
  player: PlayerRecord,
): number {
  const contract = getContract(save, player.id);
  const base = Math.max(contract.wage * 1.08, estimateWage(estimateMarketValue(player)));
  const variance = 0.98 + (hashString(`${save.careerSeed}:${player.id}:renew`) % 9) / 100;
  return Math.max(500, roundTo(base * variance, 100));
}

export function wageDemandFor(
  save: TransferSaveState,
  player: PlayerRecord,
  mode: ContractMode,
): number {
  return mode === "renewal"
    ? renewalWageDemand(save, player)
    : signingWageDemand(save, player);
}

export interface ContractProposalResult {
  decision: "accepted" | "counter" | "rejected" | "blocked";
  message: string;
  suggestedWage: number | null;
  save: LocalCareerSave;
}

function nextLogEntry(
  save: TransferSaveState,
  entry: Omit<TransferLogEntry, "id" | "matchday">,
): TransferLogEntry {
  return {
    ...entry,
    id: `log-${save.transferLog.length + 1}-${entry.type}-${entry.playerId}`,
    matchday: save.matchday,
  };
}

/**
 * Propose a contract (wage and years) for a renewal, an agreed transfer
 * or a free agent. Returns a new save when the deal is accepted.
 */
export function submitContractProposal(
  save: LocalCareerSave,
  playerId: string,
  wage: number,
  years: number,
  mode: ContractMode,
  fee = 0,
): ContractProposalResult {
  const reject = (decision: ContractProposalResult["decision"], message: string, suggestedWage: number | null = null): ContractProposalResult => ({
    decision,
    message,
    suggestedWage,
    save,
  });

  const player = getPlayer(playerId);
  if (!player) return reject("rejected", "Giocatore non trovato.");
  const playerName = player.documented.name;
  if (!Number.isFinite(wage) || wage < 500) {
    return reject("rejected", "Inserisci un ingaggio valido (almeno € 500 a settimana).");
  }
  if (!Number.isInteger(years) || years < 1 || years > MAX_CONTRACT_YEARS) {
    return reject("rejected", `La durata deve essere tra 1 e ${MAX_CONTRACT_YEARS} anni.`);
  }

  const clubId = getPlayerClubId(player, save.playerClubs);
  const currentContract = getContract(save, playerId);

  if (mode === "renewal") {
    if (clubId !== save.clubId) {
      return reject("rejected", "Puoi rinnovare solo i contratti dei tuoi giocatori.");
    }
  } else if (mode === "transfer") {
    if (clubId === save.clubId) return reject("rejected", "Il giocatore è già nella tua rosa.");
    if (!clubId) return reject("rejected", "Il giocatore è svincolato: usa il tesseramento.");
    if (!Number.isFinite(fee) || fee <= 0) return reject("rejected", "Accordo economico non valido.");
    if (fee > save.transferBudget) {
      return reject("rejected", `Budget trasferimenti insufficiente (${formatEuro(save.transferBudget)}).`);
    }
  } else {
    if (clubId !== null) return reject("rejected", "Il giocatore non è svincolato.");
  }

  const demand = wageDemandFor(save, player, mode);
  const currentBill = userWageSpend(save);
  const oldWage = mode === "renewal" ? currentContract.wage : 0;
  const projectedBill = currentBill - oldWage + wage;
  if (projectedBill > save.wageBudget) {
    return reject(
      "blocked",
      `Monte ingaggi superato: spesa prevista ${formatEuro(projectedBill)}/settimana contro un budget di ${formatEuro(save.wageBudget)}.`,
    );
  }

  if (wage < demand * 0.75) {
    return reject(
      "rejected",
      `${playerName} rifiuta la proposta. L'agente chiede ${formatEuro(demand)} a settimana.`,
    );
  }
  if (wage < demand) {
    return reject(
      "counter",
      `${playerName} chiede ${formatEuro(demand)} a settimana.`,
      demand,
    );
  }

  let contractEnd: string;
  if (mode === "renewal") {
    const currentEndYear = Number(currentContract.contractEnd.slice(0, 4)) || SEASON_END_YEAR;
    const newEndYear = Math.max(currentEndYear, SEASON_END_YEAR) + years;
    contractEnd = `${newEndYear}-06-30`;
  } else {
    contractEnd = `${SEASON_START_YEAR + years}-06-30`;
  }

  const nextPlayerClubs = { ...save.playerClubs };
  if (mode !== "renewal") nextPlayerClubs[playerId] = save.clubId;

  const nextContract: PlayerContractState = {
    wage,
    contractEnd,
    transferListed: false,
  };

  const logEntry = nextLogEntry(save, {
    type: mode === "transfer" ? "buy" : mode === "renewal" ? "renew" : "free-agent",
    playerId,
    playerName,
    otherClubId: mode === "transfer" ? clubId : null,
    fee: mode === "transfer" ? fee : 0,
    wage,
    contractEnd,
  });

  const endYearLabel = contractEnd.slice(0, 4);
  const message =
    mode === "transfer"
      ? `${playerName} firma per ${years} ${years === 1 ? "anno" : "anni"} a ${formatEuro(wage)} a settimana. Colpo chiuso!`
      : mode === "renewal"
        ? `${playerName} rinnova fino al 30/06/${endYearLabel} a ${formatEuro(wage)} a settimana.`
        : `${playerName} firma fino al 30/06/${endYearLabel} a ${formatEuro(wage)} a settimana.`;

  return {
    decision: "accepted",
    message,
    suggestedWage: null,
    save: {
      ...save,
      transferBudget: save.transferBudget - (mode === "transfer" ? fee : 0),
      playerClubs: nextPlayerClubs,
      contracts: { ...save.contracts, [playerId]: nextContract },
      transferLog: [...save.transferLog, logEntry],
    },
  };
}

/** Put a player on the transfer list or remove him from it. */
export function toggleTransferList(
  save: LocalCareerSave,
  playerId: string,
): LocalCareerSave {
  const player = getPlayer(playerId);
  if (!player || getPlayerClubId(player, save.playerClubs) !== save.clubId) {
    return save;
  }
  const contract = getContract(save, playerId);
  const listed = !contract.transferListed;
  const next: LocalCareerSave = {
    ...save,
    contracts: {
      ...save.contracts,
      [playerId]: { ...contract, transferListed: listed },
    },
  };
  if (!listed) {
    return {
      ...next,
      offers: next.offers.filter((offer) => offer.playerId !== playerId),
    };
  }
  return next;
}

/**
 * Generate deterministic offers from other Serie A clubs for transfer-listed
 * players. Called when a matchday is played, so offers arrive over time.
 */
export function generateIncomingOffers(save: LocalCareerSave): LocalCareerSave {
  const userSquad = getSquadForClub(save.clubId, save.playerClubs);
  const squadIds = new Set(userSquad.map((player) => player.id));
  const offers = save.offers.filter(
    (offer) =>
      squadIds.has(offer.playerId) &&
      getContract(save, offer.playerId).transferListed,
  );
  const playerIdsWithOffer = new Set(offers.map((offer) => offer.playerId));
  const buyers = SERIE_A_CLUBS.filter((club) => club.id !== save.clubId);

  for (const player of userSquad) {
    const contract = getContract(save, player.id);
    if (!contract.transferListed || playerIdsWithOffer.has(player.id)) continue;
    const seedBase = `${save.careerSeed}:${player.id}:${save.matchday}`;
    const roll = hashString(seedBase) % 100;
    if (roll >= 45) continue;

    const preferred = buyers.filter(
      (club) => club.estimated.reputation >= player.estimated.currentAbility - 6,
    );
    const pool = preferred.length > 0 ? preferred : buyers;
    const buyer = pool[hashString(`${seedBase}:buyer`) % pool.length];
    const expiringFactor = isContractExpiring(contract) ? 0.55 : 1;
    const factor = 0.7 + (hashString(`${seedBase}:fee`) % 45) / 100;
    const fee = Math.max(
      25000,
      roundTo(estimateMarketValue(player) * expiringFactor * factor, 10000),
    );
    offers.push({
      id: `offer-${player.id}-${save.matchday}-${buyer.id}`,
      playerId: player.id,
      fromClubId: buyer.id,
      fee,
    });
    playerIdsWithOffer.add(player.id);
  }

  return { ...save, offers };
}

export interface OfferResponse {
  decision: "accepted" | "rejected" | "blocked";
  message: string;
  save: LocalCareerSave;
}

/** Accept or reject an incoming offer for one of the user's players. */
export function respondToIncomingOffer(
  save: LocalCareerSave,
  offerId: string,
  accept: boolean,
): OfferResponse {
  const offer = save.offers.find((candidate) => candidate.id === offerId);
  if (!offer) {
    return { decision: "rejected", message: "Offerta non trovata.", save };
  }
  const removeOffer = (): LocalCareerSave => ({
    ...save,
    offers: save.offers.filter((candidate) => candidate.id !== offerId),
  });
  if (!accept) {
    return {
      decision: "rejected",
      message: "Offerta rifiutata.",
      save: removeOffer(),
    };
  }

  const player = getPlayer(offer.playerId);
  if (!player || getPlayerClubId(player, save.playerClubs) !== save.clubId) {
    return {
      decision: "rejected",
      message: "Il giocatore non è più nella tua rosa.",
      save: removeOffer(),
    };
  }
  const squad = getSquadForClub(save.clubId, save.playerClubs);
  if (squad.length - 1 < MIN_SQUAD_AFTER_SALE) {
    return {
      decision: "blocked",
      message: `Rosa troppo corta: devi tenere almeno ${MIN_SQUAD_AFTER_SALE} giocatori.`,
      save,
    };
  }
  const goalkeepers = squad.filter(
    (item) => item.documented.positionGroup === "GK",
  ).length;
  if (
    player.documented.positionGroup === "GK" &&
    goalkeepers - 1 < MIN_GOALKEEPERS_AFTER_SALE
  ) {
    return {
      decision: "blocked",
      message: `Devi avere almeno ${MIN_GOALKEEPERS_AFTER_SALE} portieri in rosa.`,
      save,
    };
  }

  const contract = getContract(save, player.id);
  const buyerName = getClub(offer.fromClubId)?.documented.name ?? offer.fromClubId;
  const nextPlayerClubs: PlayerClubOverrides = {
    ...save.playerClubs,
    [player.id]: offer.fromClubId,
  };
  const lineup = buildAutoLineup(
    save.clubId,
    save.tactics.formation,
    nextPlayerClubs,
  );
  const logEntry = nextLogEntry(save, {
    type: "sell",
    playerId: player.id,
    playerName: player.documented.name,
    otherClubId: offer.fromClubId,
    fee: offer.fee,
    wage: contract.wage,
    contractEnd: contract.contractEnd,
  });
  const nextSave: LocalCareerSave = {
    ...save,
    transferBudget: save.transferBudget + offer.fee,
    playerClubs: nextPlayerClubs,
    contracts: {
      ...save.contracts,
      [player.id]: {
        wage: contract.wage,
        contractEnd: contract.contractEnd,
        transferListed: false,
      },
    },
    offers: save.offers.filter((candidate) => candidate.playerId !== player.id),
    transferLog: [...save.transferLog, logEntry],
    lineup,
  };
  return {
    decision: "accepted",
    message: `${player.documented.name} ceduto al ${buyerName} per ${formatEuro(offer.fee)}.`,
    save: nextSave,
  };
}

/**
 * Process contract expiries at the end of the season: players of the user's
 * club with a contract ending on or before 30 June become free agents.
 * AI clubs renew automatically, so their squads stay valid.
 */
export function expireUserContracts(save: LocalCareerSave): LocalCareerSave {
  const squad = getSquadForClub(save.clubId, save.playerClubs);
  const expiring = squad.filter((player) =>
    isContractExpiring(getContract(save, player.id)),
  );
  if (expiring.length === 0) return save;

  const nextPlayerClubs: PlayerClubOverrides = { ...save.playerClubs };
  const nextContracts = { ...save.contracts };
  const nextLog = [...save.transferLog];
  const expiringIds = new Set<string>();

  for (const player of expiring) {
    const contract = getContract(save, player.id);
    expiringIds.add(player.id);
    nextPlayerClubs[player.id] = null;
    nextContracts[player.id] = {
      wage: contract.wage,
      contractEnd: contract.contractEnd,
      transferListed: false,
    };
    nextLog.push({
      id: `log-${nextLog.length + 1}-expire-${player.id}`,
      type: "expire",
      playerId: player.id,
      playerName: player.documented.name,
      otherClubId: null,
      fee: 0,
      wage: contract.wage,
      contractEnd: contract.contractEnd,
      matchday: save.matchday,
    });
  }

  const remaining = getSquadForClub(save.clubId, nextPlayerClubs);
  const lineup =
    remaining.length >= 11
      ? buildAutoLineup(save.clubId, save.tactics.formation, nextPlayerClubs)
      : save.lineup;

  return {
    ...save,
    playerClubs: nextPlayerClubs,
    contracts: nextContracts,
    offers: save.offers.filter((offer) => !expiringIds.has(offer.playerId)),
    transferLog: nextLog,
    lineup,
  };
}
