/**
 * Local transfer market engine for the Serie A 2026/27 career mode.
 *
 * The rules are adapted from the old OpenFoot engine, with a Transfermarkt-like
 * market curve:
 * - market value grows steeply with ability, adjusts for age (young players
 *   and high-potential prospects get a premium, veterans lose value) and for
 *   role (strikers and wingers cost more, goalkeepers less)
 * - values are rounded to realistic steps (25k, 100k, 500k) with a 50k floor
 * - weekly wage = market value / 380
 * - transfer budget = reputation^2 * 200000, weekly wage budget = reputation^2 * 9000
 * - contracts end on 30 June
 * - selling clubs reject low offers, counter close offers and accept fair ones
 *
 * Ratings use the 1-20 scale.
 */
import type { PlayerRecord } from "../data/schema";
import type { PlayerRole, Tactics } from "../engine";
import { calculateAge } from "../data/simAdapter";
import {
  applyPlayerDevelopment,
  buildAutoLineup,
  effectivePlayerAbility,
  getAllPlayers,
  getClub,
  getPlayer,
  getPlayerClubId,
  getSquadForClub,
  SERIE_A_CLUBS,
  type PlayerClubOverrides,
  type PlayerDevelopment,
} from "./dataset";
import {
  normalizeSeason,
  seasonEndDate,
  seasonEndYear,
  seasonReferenceDate,
  seasonStartYear,
} from "./fixtures";
import { leagueOfClubInfoForSave } from "./world";
import type { ActiveLoan, LocalCareerSave } from "./storage";
import { isRetiredPlayer, type RetiredPlayer } from "./generations";

export const SEASON_START_YEAR = 2026;
export const SEASON_END_YEAR = 2027;
export const SEASON_END_DATE = "2027-06-30";
export const MIN_SQUAD_AFTER_SALE = 14;
export const MIN_GOALKEEPERS_AFTER_SALE = 2;
export const MAX_CONTRACT_YEARS = 5;
export const TRANSFER_STATE_VERSION = 3;

const VALUE_BASE = 30_000;
const VALUE_ABILITY_GROWTH = 1.65;
const MIN_MARKET_VALUE = 50_000;
const WAGE_VALUE_DIVISOR = 380;
const TRANSFER_BUDGET_FACTOR = 200_000;
const WAGE_BUDGET_FACTOR = 9_000;

/** Role premium on the market value: attackers cost more, keepers less. */
const ROLE_VALUE_FACTOR: Record<PlayerRole, number> = {
  GK: 0.75,
  CB: 0.9,
  RB: 0.95,
  LB: 0.95,
  RWB: 1,
  LWB: 1,
  DM: 1,
  CM: 1.05,
  AM: 1.1,
  RM: 1,
  LM: 1,
  RW: 1.1,
  LW: 1.1,
  ST: 1.2,
};

/** Age curve similar to public market-value sites. */
function ageValueFactor(age: number): number {
  if (age <= 20) return 1.35;
  if (age <= 22) return 1.2;
  if (age <= 24) return 1.1;
  if (age <= 26) return 1.05;
  if (age <= 28) return 1;
  if (age <= 29) return 0.85;
  if (age <= 31) return 0.6;
  if (age <= 33) return 0.38;
  if (age <= 35) return 0.22;
  return 0.12;
}

/** Round a value to steps that look like published market values. */
function roundMarketValue(value: number): number {
  if (value < 100_000) return Math.max(10_000, Math.round(value / 10_000) * 10_000);
  if (value < 1_000_000) return Math.round(value / 25_000) * 25_000;
  if (value < 10_000_000) return Math.round(value / 100_000) * 100_000;
  return Math.round(value / 500_000) * 500_000;
}

export interface PlayerContractState {
  /** Weekly wage in euros. */
  wage: number;
  /** ISO date, always 30 June of the final season. */
  contractEnd: string;
  transferListed: boolean;
}

export interface TransferLogEntry {
  id: string;
  type: "buy" | "sell" | "renew" | "expire" | "free-agent" | "loan" | "swap";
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
  /** True when the club bids for a player who is not on the transfer list. */
  unsolicited?: boolean;
}

/** State of a negotiation with the selling club for one player. */
export interface NegotiationState {
  season: number;
  round: number;
  /** Patience of the selling club, 0-100. When it reaches 0 talks collapse. */
  patience: number;
  /** Current asking fee of the selling club. */
  askFee: number;
  lastBid: number | null;
  status: "open" | "agreed" | "collapsed";
  /** Talks stay closed until this matchday after a collapse. */
  blockedUntilMatchday?: number;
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
  /** Open or recent negotiations with selling clubs (playerId -> state). */
  negotiations?: Record<string, NegotiationState>;
}

export interface PerformanceStatsLike {
  apps: number;
  minutes: number;
  ratingSum: number;
  goals: number;
  assists: number;
}

export interface TransferSaveState extends TransferStateFields {
  id: string;
  clubId: string;
  careerSeed: string;
  matchday: number;
  tactics: Tactics;
  lineup: Record<string, string>;
  /** Career season number (1 = 2026/27). Defaults to 1 for older saves. */
  season?: number;
  /** Career development overrides (playerId -> current ability). */
  playerDevelopment?: PlayerDevelopment;
  /** Generated free agents of the career (kept to register their records). */
  freeAgentPool?: readonly { id: string }[];
}

/** Season number of a save, with fallback to the first season. */
export function seasonOf(save: TransferSaveState): number {
  return normalizeSeason(save.season);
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

/** Player age during a given season (default 1 = 2026/27). */
export function estimatePlayerAge(player: PlayerRecord, season = 1): number {
  return calculateAge(player.documented.birthDate, seasonReferenceDate(season)) ?? 27;
}

/** Hidden potential estimate, never lower than the given ability. */
export function estimatePlayerPotential(
  player: PlayerRecord,
  ability = player.estimated.currentAbility,
): number {
  const potential = player.estimated.hidden?.potential;
  if (typeof potential !== "number" || !Number.isFinite(potential)) {
    return ability;
  }
  return Math.max(ability, potential);
}

/**
 * Multiplier applied to the base market value from the player's season form.
 * Good ratings and goals/assists raise the value, poor form lowers it.
 */
export function performanceValueFactor(stats?: PerformanceStatsLike): number {
  if (!stats || stats.apps < 3) return 1;
  const rating = stats.ratingSum / stats.apps;
  const minutes = Math.max(1, stats.minutes);
  const contributionsPer90 = ((stats.goals + stats.assists) * 90) / minutes;
  const raw =
    1 +
    (rating - 6.4) * 0.07 +
    clamp((contributionsPer90 - 0.35) * 0.04, -0.06, 0.14);
  return clamp(Math.round(raw * 1000) / 1000, 0.82, 1.28);
}

/** Apply the season-form multiplier to a market value, keeping clean steps. */
export function adjustMarketValueForPerformance(
  value: number,
  stats?: PerformanceStatsLike,
): number {
  const factor = performanceValueFactor(stats);
  if (Math.abs(factor - 1) < 0.005) return value;
  return Math.max(50000, Math.round((value * factor) / 10000) * 10000);
}

/**
 * Market value estimate in euros. Good players cost much more than average
 * ones, young players and high-potential prospects carry a premium, veterans
 * lose value as they age, and the role adjusts the price. Development and
 * season can be passed so the value reflects the current ability and age of
 * the career.
 */
export function estimateMarketValue(
  player: PlayerRecord,
  options: { season?: number; ability?: number } = {},
): number {
  const ability = Math.max(1, options.ability ?? player.estimated.currentAbility);
  const age = estimatePlayerAge(player, options.season ?? 1);
  const role = player.estimated.role;
  const baseValue = VALUE_BASE * Math.pow(VALUE_ABILITY_GROWTH, ability - 1);
  const ageFactor = ageValueFactor(age);
  const roleFactor = ROLE_VALUE_FACTOR[role] ?? 1;
  const potentialGap = Math.max(0, estimatePlayerPotential(player, ability) - ability);
  const potentialFactor = age <= 23 ? Math.min(1.2, 1 + potentialGap * 0.05) : 1;
  const raw = baseValue * ageFactor * roleFactor * potentialFactor;
  return Math.max(MIN_MARKET_VALUE, roundMarketValue(raw));
}

/** Market value of a player in a career, using ability, age and season form. */
export function marketValueForSave(
  save: TransferSaveState,
  player: PlayerRecord,
): number {
  const base = estimateMarketValue(player, {
    season: seasonOf(save),
    ability: effectivePlayerAbility(player, save.playerDevelopment),
  });
  const stats = (save as TransferSaveState & {
    seasonStats?: Record<string, PerformanceStatsLike>;
  }).seasonStats?.[player.id];
  return adjustMarketValueForPerformance(base, stats);
}

/** Direction and percent change of a player's value from his season form. */
export function valueTrendForSave(
  save: TransferSaveState,
  player: PlayerRecord,
): { pct: number; direction: "up" | "down" | "same" } {
  const stats = (save as TransferSaveState & {
    seasonStats?: Record<string, PerformanceStatsLike>;
  }).seasonStats?.[player.id];
  const pct = Math.round((performanceValueFactor(stats) - 1) * 100);
  return { pct, direction: pct > 0 ? "up" : pct < 0 ? "down" : "same" };
}

/** Age of a player in a career season. */
export function ageForSave(
  save: TransferSaveState,
  player: PlayerRecord,
): number {
  return estimatePlayerAge(player, seasonOf(save));
}

/** True when the contract ends on or before the current season's 30 June. */
export function isContractExpiringInSave(
  save: TransferSaveState,
  contract: PlayerContractState,
): boolean {
  return isContractExpiring(contract, seasonOf(save));
}

/** Weekly wage estimate in euros from the market value. */
export function estimateWage(marketValue: number): number {
  return Math.max(500, roundTo(marketValue / WAGE_VALUE_DIVISOR, 100));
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
  const reputation = getClub(clubId)?.estimated.reputation ?? 10;
  const reputationBase = reputation * reputation;
  const baseTransferBudget = reputationBase * TRANSFER_BUDGET_FACTOR;
  const baseWageBudget = reputationBase * WAGE_BUDGET_FACTOR;
  const weeklyBill = getSquadForClub(clubId).reduce(
    (sum, player) => sum + defaultContractFor(player).wage,
    0,
  );
  return {
    transferBudget: baseTransferBudget,
    wageBudget: Math.max(baseWageBudget, roundTo(weeklyBill * 1.2, 1000)),
  };
}

/** Transfer budget of a save created with the old reputation * 210000 rule. */
function legacyTransferBudget(clubId: string): number {
  const reputation = getClub(clubId)?.estimated.reputation ?? 10;
  return reputation * 210_000;
}

/** Initial transfer state for a new career. */
export function createTransferStateForCareer(clubId: string): TransferStateFields {
  const contracts: Record<string, PlayerContractState> = {};
  for (const player of getAllPlayers()) {
    contracts[player.id] = defaultContractFor(player);
  }
  const finances = defaultFinancesForClub(clubId);
  return {
    version: TRANSFER_STATE_VERSION,
    transferBudget: finances.transferBudget,
    wageBudget: finances.wageBudget,
    contracts,
    playerClubs: {},
    transferLog: [],
    offers: [],
    negotiations: {},
  };
}

/**
 * Fill transfer fields for older saves and migrate old market values to the
 * current scale. Club moves, contract dates and the transfer log are kept.
 */
export function ensureTransferState(save: LocalCareerSave): LocalCareerSave {
  const partial = save as Partial<TransferStateFields> & LocalCareerSave;
  if (
    partial.version === TRANSFER_STATE_VERSION &&
    typeof partial.transferBudget === "number" &&
    typeof partial.wageBudget === "number" &&
    partial.contracts &&
    partial.playerClubs &&
    Array.isArray(partial.transferLog) &&
    Array.isArray(partial.offers)
  ) {
    return partial.negotiations ? save : { ...save, negotiations: {} };
  }
  const contracts: Record<string, PlayerContractState> = {};
  for (const player of getAllPlayers()) {
    const fresh = defaultContractFor(player);
    const previous = partial.contracts?.[player.id];
    contracts[player.id] = previous
      ? {
          wage: fresh.wage,
          contractEnd: previous.contractEnd || fresh.contractEnd,
          transferListed: previous.transferListed ?? false,
        }
      : fresh;
  }
  const finances = defaultFinancesForClub(save.clubId);
  const oldDefault = legacyTransferBudget(save.clubId);
  let transferBudget = finances.transferBudget;
  if (typeof partial.transferBudget === "number") {
    transferBudget =
      partial.version === 2 && oldDefault > 0
        ? Math.round(partial.transferBudget * (finances.transferBudget / oldDefault))
        : partial.transferBudget;
  }
  return {
    ...save,
    version: TRANSFER_STATE_VERSION,
    transferBudget,
    wageBudget: finances.wageBudget,
    contracts,
    playerClubs: partial.playerClubs ?? {},
    transferLog: partial.transferLog ?? [],
    offers: [],
    negotiations: partial.negotiations ?? {},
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
  return {
    wage: 500,
    contractEnd: seasonEndDate(seasonOf(save)),
    transferListed: false,
  };
}

export function isContractExpiring(
  contract: PlayerContractState,
  season = 1,
): boolean {
  return contract.contractEnd <= seasonEndDate(season);
}

/** Weekly wage bill of the user's squad. */
export function userWageSpend(save: TransferSaveState): number {
  return getSquadForClub(
    save.clubId,
    save.playerClubs,
    save.playerDevelopment,
  ).reduce((sum, player) => sum + getContract(save, player.id).wage, 0);
}

export function getFreeAgents(
  save: TransferSaveState & { retiredPlayers?: readonly RetiredPlayer[] },
): PlayerRecord[] {
  const freeAgents: PlayerRecord[] = getAllPlayers()
    .filter(
      (player) =>
        getPlayerClubId(player, save.playerClubs) === null &&
        !isRetiredPlayer(save, player.id),
    )
    .map((player) => applyPlayerDevelopment(player, save.playerDevelopment));
  const seen = new Set(freeAgents.map((player) => player.id));
  for (const entry of save.freeAgentPool ?? []) {
    if (seen.has(entry.id)) continue;
    if (isRetiredPlayer(save, entry.id)) continue;
    const player = getPlayer(entry.id);
    if (!player) continue;
    if (getPlayerClubId(player, save.playerClubs) !== null) continue;
    freeAgents.push(applyPlayerDevelopment(player, save.playerDevelopment));
    seen.add(entry.id);
  }
  return freeAgents;
}

/**
 * Fee the selling club asks for a player. Key players, long contracts and
 * small clubs that do not need money push the price up; expiring contracts
 * make it drop.
 */
export function minimumAcceptableFee(
  save: TransferSaveState,
  player: PlayerRecord,
): number {
  const season = seasonOf(save);
  const sellerClubId = getPlayerClubId(player, save.playerClubs);
  if (!sellerClubId) return 0;
  const sellerSquad = getSquadForClub(
    sellerClubId,
    save.playerClubs,
    save.playerDevelopment,
  );
  const ability = effectivePlayerAbility(player, save.playerDevelopment);
  const meanAbility =
    sellerSquad.length > 0
      ? sellerSquad.reduce((sum, item) => sum + item.estimated.currentAbility, 0) /
        sellerSquad.length
      : ability;
  const relativeKey = clamp(1 + (ability - meanAbility) * 0.05, 0.92, 1.35);
  const starFactor = ability >= 16 ? 1.25 : ability >= 14 ? 1.12 : 1;
  const age = estimatePlayerAge(player, season);
  const potentialGap = Math.max(0, estimatePlayerPotential(player, ability) - ability);
  const prospectFactor = age <= 23 && potentialGap >= 2 ? 1.1 : 1;
  const keyPremium = Math.min(1.55, relativeKey * starFactor * prospectFactor);
  const contract = getContract(save, player.id);
  const contractEndYear = Number(contract.contractEnd.slice(0, 4)) || seasonEndYear(season);
  const yearsAfterSeason = contractEndYear - seasonEndYear(season);
  const contractFactor = isContractExpiring(contract, season)
    ? 0.55
    : yearsAfterSeason <= 1
      ? 1
      : yearsAfterSeason === 2
        ? 1.1
        : 1.2;
  const sellerReputation = getClub(sellerClubId)?.estimated.reputation ?? 10;
  const buyerReputation = getClub(save.clubId)?.estimated.reputation ?? 10;
  const clubFactor = clamp(1 + (sellerReputation - buyerReputation) * 0.01, 0.95, 1.12);
  const temperament = 0.95 + (hashString(`${save.careerSeed}:${player.id}:fee`) % 16) / 100;
  const raw =
    marketValueForSave(save, player) * contractFactor * keyPremium * clubFactor * temperament;
  return Math.max(25000, roundTo(raw, 10000));
}

/** Negotiation with the selling club for a player, when the season matches. */
export function activeNegotiation(
  save: TransferSaveState,
  playerId: string,
): NegotiationState | null {
  const state = save.negotiations?.[playerId];
  if (!state || state.season !== seasonOf(save)) return null;
  return state;
}

/** True while the selling club refuses to talk after a collapsed negotiation. */
export function isNegotiationBlocked(
  save: TransferSaveState,
  playerId: string,
): boolean {
  const state = activeNegotiation(save, playerId);
  return (
    state !== null &&
    state.status === "collapsed" &&
    (state.blockedUntilMatchday ?? 0) > save.matchday
  );
}

/** Current asking fee of the selling club, including open negotiation rounds. */
export function negotiationAskFee(
  save: TransferSaveState,
  player: PlayerRecord,
): number {
  const state = activeNegotiation(save, player.id);
  if (state && state.status === "open") return state.askFee;
  return minimumAcceptableFee(save, player);
}

export interface BidCredibility {
  /** Fee divided by the selling club's asking fee. */
  ratio: number;
  /** Clamped 0-100 value for a progress bar. */
  percent: number;
  level: "low" | "close" | "fair" | "strong";
  label: string;
  hint: string;
}

/** How credible a bid looks to the selling club. */
export function bidCredibility(
  save: TransferSaveState,
  player: PlayerRecord,
  fee: number,
): BidCredibility {
  const askingFee = negotiationAskFee(save, player);
  const ratio = askingFee > 0 && Number.isFinite(fee) ? fee / askingFee : 0;
  const percent = clamp(Math.round(ratio * 100), 0, 100);
  if (ratio < 0.8) {
    return {
      ratio,
      percent,
      level: "low",
      label: "Bassa",
      hint: "Offerta poco credibile: il club la rifiuterà.",
    };
  }
  if (ratio < 1) {
    return {
      ratio,
      percent,
      level: "close",
      label: "Vicina",
      hint: "Offerta vicina alla richiesta: il club può controproporre.",
    };
  }
  if (ratio < 1.25) {
    return {
      ratio,
      percent,
      level: "fair",
      label: "Credibile",
      hint: "Offerta credibile: il club può accettare.",
    };
  }
  return {
    ratio,
    percent,
    level: "strong",
    label: "Alta",
    hint: "Offerta molto alta: il club può accettare.",
  };
}

export interface BidResult {
  decision: "accepted" | "counter" | "rejected";
  message: string;
  suggestedFee: number | null;
  /** Save with the updated negotiation state (patience, asking fee, round). */
  save: LocalCareerSave;
}

/**
 * Send a transfer bid to the club that owns the player. Talks are dynamic:
 * the selling club has patience, can lower the asking fee when the buyer is
 * close, can raise it when another club steps in, and can end the talks.
 */
export function submitTransferBid(
  save: LocalCareerSave,
  playerId: string,
  fee: number,
): BidResult {
  const player = getPlayer(playerId);
  if (!player) {
    return { decision: "rejected", message: "Giocatore non trovato.", suggestedFee: null, save };
  }
  const sellerClubId = getPlayerClubId(player, save.playerClubs);
  if (sellerClubId === save.clubId) {
    return {
      decision: "rejected",
      message: "Il giocatore è già nella tua rosa.",
      suggestedFee: null,
      save,
    };
  }
  if (!sellerClubId) {
    return {
      decision: "rejected",
      message: "Il giocatore è svincolato: usa la sezione Svincolati.",
      suggestedFee: null,
      save,
    };
  }
  if (!Number.isFinite(fee) || fee <= 0) {
    return { decision: "rejected", message: "Inserisci un'offerta valida.", suggestedFee: null, save };
  }
  if (fee > save.transferBudget) {
    return {
      decision: "rejected",
      message: `Offerta oltre il budget trasferimenti (${formatEuro(save.transferBudget)}).`,
      suggestedFee: null,
      save,
    };
  }
  const sellerName = getClub(sellerClubId)?.documented.name ?? sellerClubId;
  const sellerSquad = getSquadForClub(
    sellerClubId,
    save.playerClubs,
    save.playerDevelopment,
  );
  if (sellerSquad.length <= MIN_SQUAD_AFTER_SALE) {
    return {
      decision: "rejected",
      message: `Il ${sellerName} non vende altri giocatori: rosa troppo corta.`,
      suggestedFee: null,
      save,
    };
  }

  const season = seasonOf(save);
  const existing = activeNegotiation(save, playerId);
  if (
    existing &&
    existing.status === "collapsed" &&
    (existing.blockedUntilMatchday ?? 0) > save.matchday
  ) {
    return {
      decision: "rejected",
      message: `Il ${sellerName} ha chiuso la trattativa. Riprova dalla giornata ${existing.blockedUntilMatchday}.`,
      suggestedFee: null,
      save,
    };
  }

  const negotiations = { ...(save.negotiations ?? {}) };
  const baseAsk = minimumAcceptableFee(save, player);
  const fresh = !existing || existing.status !== "open";
  const round = fresh ? 1 : existing.round + 1;
  let askFee = fresh ? baseAsk : existing.askFee;
  let patience = fresh ? 100 : existing.patience;
  const roll = hashString(`${save.careerSeed}:${playerId}:${season}:neg:${round}`) % 100;
  const withNegotiation = (state: NegotiationState): LocalCareerSave => ({
    ...save,
    negotiations: { ...negotiations, [playerId]: state },
  });
  const collapse = (): BidResult => {
    const blockedUntilMatchday = save.matchday + 2;
    return {
      decision: "rejected",
      message: `Il ${sellerName} ha perso la pazienza: trattativa sfumata. Riprova dalla giornata ${blockedUntilMatchday}.`,
      suggestedFee: null,
      save: withNegotiation({
        season,
        round,
        patience: 0,
        askFee,
        lastBid: fee,
        status: "collapsed",
        blockedUntilMatchday,
      }),
    };
  };

  if (fee >= askFee) {
    return {
      decision: "accepted",
      message: `Offerta accettata dal ${sellerName}. Ora concorda l'ingaggio con il giocatore.`,
      suggestedFee: null,
      save: withNegotiation({
        season,
        round,
        patience,
        askFee,
        lastBid: fee,
        status: "agreed",
      }),
    };
  }

  if (fee >= askFee * 0.8) {
    patience = clamp(patience - 12, 0, 100);
    if (patience <= 0) return collapse();
    let nextAsk = askFee;
    let message = `Il ${sellerName} rifiuta ma chiede ${formatEuro(askFee)}.`;
    if (round >= 2 && roll < 45) {
      nextAsk = Math.max(roundTo(baseAsk * 0.85, 10_000), roundTo(askFee * 0.94, 10_000));
      if (nextAsk < askFee) {
        message = `Il ${sellerName} vuole chiudere: scende a ${formatEuro(nextAsk)}.`;
      }
    }
    return {
      decision: "counter",
      message,
      suggestedFee: nextAsk,
      save: withNegotiation({
        season,
        round,
        patience,
        askFee: nextAsk,
        lastBid: fee,
        status: "open",
      }),
    };
  }

  if (fee >= askFee * 0.55) {
    patience = clamp(patience - 20, 0, 100);
    if (patience <= 0) return collapse();
    let nextAsk = askFee;
    let message = `Il ${sellerName} rifiuta: ${formatEuro(fee)} è troppo bassa. Chiede ${formatEuro(askFee)}.`;
    if (round >= 2 && roll < 30) {
      nextAsk = roundTo(askFee * 1.03, 10_000);
      message = `Un altro club si è fatto avanti: il ${sellerName} alza la richiesta a ${formatEuro(nextAsk)}.`;
    }
    return {
      decision: "counter",
      message,
      suggestedFee: nextAsk,
      save: withNegotiation({
        season,
        round,
        patience,
        askFee: nextAsk,
        lastBid: fee,
        status: "open",
      }),
    };
  }

  patience = clamp(patience - 35, 0, 100);
  if (patience <= 0) return collapse();
  return {
    decision: "rejected",
    message: `Il ${sellerName} rifiuta: ${formatEuro(fee)} non è un'offerta credibile per ${player.documented.name}.`,
    suggestedFee: null,
    save: withNegotiation({
      season,
      round,
      patience,
      askFee,
      lastBid: fee,
      status: "open",
    }),
  };
}

/** Weekly wage the player asks to sign from another club or as a free agent. */
export function signingWageDemand(
  save: TransferSaveState,
  player: PlayerRecord,
): number {
  const contract = getContract(save, player.id);
  const base = Math.max(contract.wage, estimateWage(marketValueForSave(save, player)) * 1.05);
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
  const base = Math.max(contract.wage * 1.08, estimateWage(marketValueForSave(save, player)));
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
  let agentDiscount = false;
  if (wage < demand) {
    const roll =
      hashString(`${save.careerSeed}:${playerId}:${mode}:agent:${save.matchday}`) % 100;
    if (wage >= demand * 0.93 && roll < 45) {
      agentDiscount = true;
    } else {
      return reject(
        "counter",
        `${playerName} chiede ${formatEuro(demand)} a settimana.`,
        demand,
      );
    }
  }

  const season = seasonOf(save);
  let contractEnd: string;
  if (mode === "renewal") {
    const currentEndYear = Number(currentContract.contractEnd.slice(0, 4)) || seasonEndYear(season);
    const newEndYear = Math.max(currentEndYear, seasonEndYear(season)) + years;
    contractEnd = `${newEndYear}-06-30`;
  } else {
    contractEnd = `${seasonStartYear(season) + years}-06-30`;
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
  const discountNote = agentDiscount
    ? " L'agente ha accettato di chiudere senza rilanciare."
    : "";
  const message =
    (mode === "transfer"
      ? `${playerName} firma per ${years} ${years === 1 ? "anno" : "anni"} a ${formatEuro(wage)} a settimana. Colpo chiuso!`
      : mode === "renewal"
        ? `${playerName} rinnova fino al 30/06/${endYearLabel} a ${formatEuro(wage)} a settimana.`
        : `${playerName} firma fino al 30/06/${endYearLabel} a ${formatEuro(wage)} a settimana.`) + discountNote;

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
  const season = seasonOf(save);
  const userSquad = getSquadForClub(
    save.clubId,
    save.playerClubs,
    save.playerDevelopment,
  );
  const squadIds = new Set(userSquad.map((player) => player.id));
  const offers = save.offers.filter((offer) => squadIds.has(offer.playerId));
  const playerIdsWithOffer = new Set(offers.map((offer) => offer.playerId));
  const leagueClubs = leagueOfClubInfoForSave(save).clubs;
  const buyers =
    leagueClubs.filter((club) => club.id !== save.clubId).length > 0
      ? leagueClubs.filter((club) => club.id !== save.clubId)
      : SERIE_A_CLUBS.filter((club) => club.id !== save.clubId);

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
    const expiringFactor = isContractExpiring(contract, season) ? 0.55 : 1;
    const factor = 0.8 + (hashString(`${seedBase}:fee`) % 41) / 100;
    const fee = Math.max(
      25000,
      roundTo(marketValueForSave(save, player) * expiringFactor * factor, 10000),
    );
    offers.push({
      id: `offer-${player.id}-${save.matchday}-${buyer.id}`,
      playerId: player.id,
      fromClubId: buyer.id,
      fee,
    });
    playerIdsWithOffer.add(player.id);
  }

  // Unsolicited bids: every matchday there is a small chance that another
  // club bids for one of the best players of the squad, even if not listed.
  const ownReputation = getClub(save.clubId)?.estimated.reputation ?? 10;
  const unsolicitedTargets = [...userSquad]
    .filter(
      (player) =>
        player.documented.positionGroup !== "GK" &&
        !getContract(save, player.id).transferListed &&
        !playerIdsWithOffer.has(player.id) &&
        marketValueForSave(save, player) >= 1_500_000,
    )
    .sort((a, b) => marketValueForSave(save, b) - marketValueForSave(save, a))
    .slice(0, 5);
  for (const player of unsolicitedTargets) {
    const seedBase = `${save.careerSeed}:${player.id}:unsolicited:${save.matchday}`;
    if (hashString(seedBase) % 100 >= 12) continue;
    const ability = effectivePlayerAbility(player, save.playerDevelopment);
    const interested = buyers.filter(
      (club) =>
        club.estimated.reputation >= ability - 5 &&
        club.estimated.reputation >= ownReputation - 2,
    );
    const pool = interested.length > 0 ? interested : buyers;
    const buyer = pool[hashString(`${seedBase}:buyer`) % pool.length];
    const factor = 0.85 + (hashString(`${seedBase}:fee`) % 41) / 100;
    const fee = Math.max(
      50000,
      roundTo(marketValueForSave(save, player) * factor, 10000),
    );
    offers.push({
      id: `offer-u-${player.id}-${save.matchday}-${buyer.id}`,
      playerId: player.id,
      fromClubId: buyer.id,
      fee,
      unsolicited: true,
    });
    playerIdsWithOffer.add(player.id);
    break;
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
  const squad = getSquadForClub(
    save.clubId,
    save.playerClubs,
    save.playerDevelopment,
  );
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
    undefined,
    save.playerDevelopment,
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
 * Ask to take a player of another club on loan until the end of the season.
 * The seller accepts for players below star level and with a long enough squad.
 * The loan wage is half of the player's estimated wage.
 */
export function requestLoan(
  save: LocalCareerSave,
  playerId: string,
): { decision: "accepted" | "rejected"; message: string; save: LocalCareerSave } {
  const player = getPlayer(playerId);
  if (!player) {
    return { decision: "rejected", message: "Giocatore non trovato.", save };
  }
  const sellerClubId = getPlayerClubId(player, save.playerClubs);
  if (!sellerClubId) {
    return { decision: "rejected", message: "Il giocatore è svincolato: usa il tesseramento.", save };
  }
  if (sellerClubId === save.clubId) {
    return { decision: "rejected", message: "Il giocatore è già nella tua rosa.", save };
  }
  const sellerName = getClub(sellerClubId)?.documented.name ?? sellerClubId;
  const sellerSquad = getSquadForClub(sellerClubId, save.playerClubs, save.playerDevelopment);
  if (sellerSquad.length <= 16) {
    return {
      decision: "rejected",
      message: `Il ${sellerName} ha la rosa troppo corta per un prestito.`,
      save,
    };
  }
  // Clubs loan out squad players, not their stars.
  const value = marketValueForSave(save, player);
  const squadAverage =
    sellerSquad.reduce(
      (sum, mate) => sum + marketValueForSave(save, mate),
      0,
    ) / sellerSquad.length;
  if (value > squadAverage * 1.15) {
    return {
      decision: "rejected",
      message: `Il ${sellerName} non concede in prestito ${player.documented.name}: è un punto fermo della rosa.`,
      save,
    };
  }
  const season = seasonOf(save);
  const wage = Math.max(500, roundTo(estimateWage(value) * 0.5, 100));
  const projectedBill = userWageSpend(save) + wage;
  if (projectedBill > save.wageBudget) {
    return {
      decision: "rejected",
      message: `Monte ingaggi superato: il prestito costerebbe ${formatEuro(wage)} a settimana.`,
      save,
    };
  }
  const contractEnd = seasonEndDate(season);
  const loans: ActiveLoan[] = [
    ...(save.loans ?? []).filter((loan) => loan.playerId !== playerId),
    { playerId, fromClubId: sellerClubId, season },
  ];
  const logEntry = nextLogEntry(save, {
    type: "loan",
    playerId,
    playerName: player.documented.name,
    otherClubId: sellerClubId,
    fee: 0,
    wage,
    contractEnd,
  });
  return {
    decision: "accepted",
    message: `${player.documented.name} arriva in prestito dal ${sellerName} fino al ${formatContractEnd(contractEnd)} (${formatEuro(wage)}/sett).`,
    save: {
      ...save,
      playerClubs: { ...save.playerClubs, [playerId]: save.clubId },
      contracts: {
        ...save.contracts,
        [playerId]: { wage, contractEnd, transferListed: false },
      },
      loans,
      offers: save.offers.filter((offer) => offer.playerId !== playerId),
      transferLog: [...save.transferLog, logEntry],
    },
  };
}

/**
 * Propose a swap: one of your players goes to the seller club, the target
 * arrives at your club, with a cash top-up when your player is worth less.
 */
export function submitSwapOffer(
  save: LocalCareerSave,
  targetId: string,
  ownPlayerId: string,
): { decision: "accepted" | "rejected"; message: string; save: LocalCareerSave } {
  const target = getPlayer(targetId);
  const own = getPlayer(ownPlayerId);
  if (!target || !own) {
    return { decision: "rejected", message: "Giocatore non trovato.", save };
  }
  if (targetId === ownPlayerId) {
    return { decision: "rejected", message: "Scegli un giocatore diverso da quello che vuoi acquistare.", save };
  }
  const sellerClubId = getPlayerClubId(target, save.playerClubs);
  if (!sellerClubId || sellerClubId === save.clubId) {
    return { decision: "rejected", message: "Puoi proporre uno scambio solo per giocatori di altri club.", save };
  }
  if (getPlayerClubId(own, save.playerClubs) !== save.clubId) {
    return { decision: "rejected", message: "Il giocatore da cedere non è nella tua rosa.", save };
  }
  const sellerName = getClub(sellerClubId)?.documented.name ?? sellerClubId;
  const targetMinimum = minimumAcceptableFee(save, target);
  const ownValue = marketValueForSave(save, own);
  if (ownValue < targetMinimum * 0.6) {
    return {
      decision: "rejected",
      message: `Il ${sellerName} rifiuta: ${own.documented.name} vale troppo poco per ${target.documented.name}.`,
      save,
    };
  }
  const cash = Math.max(0, targetMinimum - ownValue);
  if (cash > save.transferBudget) {
    return {
      decision: "rejected",
      message: `Serve un conguaglio di ${formatEuro(cash)}, oltre il budget (${formatEuro(save.transferBudget)}).`,
      save,
    };
  }
  const season = seasonOf(save);
  const endYear = seasonStartYear(season) + 3;
  const contractEnd = `${endYear}-06-30`;
  const targetContract = getContract(save, targetId);
  const ownContract = getContract(save, ownPlayerId);
  const base = save.transferLog.length;
  const logEntries: TransferLogEntry[] = [
    {
      id: `log-${base + 1}-swap-${targetId}`,
      type: "swap",
      playerId: targetId,
      playerName: target.documented.name,
      otherClubId: sellerClubId,
      fee: cash,
      wage: targetContract.wage,
      contractEnd,
      matchday: save.matchday,
    },
    {
      id: `log-${base + 2}-swap-${ownPlayerId}`,
      type: "swap",
      playerId: ownPlayerId,
      playerName: own.documented.name,
      otherClubId: sellerClubId,
      fee: 0,
      wage: ownContract.wage,
      contractEnd: ownContract.contractEnd,
      matchday: save.matchday,
    },
  ];
  return {
    decision: "accepted",
    message: `${target.documented.name} arriva dal ${sellerName}: ${own.documented.name} va al ${sellerName}${cash > 0 ? ` con ${formatEuro(cash)} di conguaglio` : ""}.`,
    save: {
      ...save,
      transferBudget: save.transferBudget - cash,
      playerClubs: {
        ...save.playerClubs,
        [targetId]: save.clubId,
        [ownPlayerId]: sellerClubId,
      },
      contracts: {
        ...save.contracts,
        [targetId]: {
          wage: targetContract.wage,
          contractEnd,
          transferListed: false,
        },
      },
      transferLog: [...save.transferLog, ...logEntries],
      lineup: buildAutoLineup(
        save.clubId,
        save.tactics.formation,
        {
          ...save.playerClubs,
          [targetId]: save.clubId,
          [ownPlayerId]: sellerClubId,
        },
        undefined,
        save.playerDevelopment,
      ),
    },
  };
}

/** Send expiring loans back to their club at the end of the season. */
export function resolveLoansAtSeasonEnd(save: LocalCareerSave): {
  playerClubs: PlayerClubOverrides;
  loans: ActiveLoan[];
  contracts: Record<string, PlayerContractState>;
  loanedOutIds: string[];
} {
  const season = seasonOf(save);
  const loans = save.loans ?? [];
  const playerClubs: PlayerClubOverrides = { ...save.playerClubs };
  const contracts = { ...save.contracts };
  const loanedOutIds: string[] = [];
  for (const loan of loans) {
    if (loan.season !== season) continue;
    const loanPlayer = getPlayer(loan.playerId);
    if (!loanPlayer) continue;
    if (getPlayerClubId(loanPlayer, playerClubs) !== save.clubId) continue;
    playerClubs[loan.playerId] = loan.fromClubId;
    loanedOutIds.push(loan.playerId);
    const contract = getContract(save, loan.playerId);
    contracts[loan.playerId] = {
      wage: contract.wage,
      contractEnd: contract.contractEnd,
      transferListed: false,
    };
  }
  return {
    playerClubs,
    contracts,
    loans: loans.filter((loan) => loan.season > season),
    loanedOutIds,
  };
}

/**
 * Process contract expiries at the end of the season: players of the user's
 * club with a contract ending on or before 30 June become free agents.
 * AI clubs renew automatically, so their squads stay valid.
 */
export function expireUserContracts(save: LocalCareerSave): LocalCareerSave {
  const season = seasonOf(save);
  const squad = getSquadForClub(
    save.clubId,
    save.playerClubs,
    save.playerDevelopment,
  );
  const expiring = squad.filter((player) =>
    isContractExpiring(getContract(save, player.id), season),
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

  const remaining = getSquadForClub(
    save.clubId,
    nextPlayerClubs,
    save.playerDevelopment,
  );
  const lineup =
    remaining.length >= 11
      ? buildAutoLineup(
          save.clubId,
          save.tactics.formation,
          nextPlayerClubs,
          undefined,
          save.playerDevelopment,
        )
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

/** Minimum senior players the user's squad must have to play a season. */
export const MIN_SQUAD_FOR_SEASON = 14;

/**
 * Fill the user's squad when it has too few players to play (for example
 * after many contracts expired without renewals). The club signs free
 * agents until it reaches the minimum. The lineup is rebuilt for the new
 * signings, so the career can always continue.
 */
export function ensureMinimumUserSquad(
  save: LocalCareerSave,
  minCount = MIN_SQUAD_FOR_SEASON,
): LocalCareerSave {
  const squad = getSquadForClub(
    save.clubId,
    save.playerClubs,
    save.playerDevelopment,
  );
  if (squad.length >= minCount) return save;

  const season = seasonOf(save);
  const candidates = getFreeAgents(save).filter(
    (player) => !squad.some((member) => member.id === player.id),
  );
  const keepersNeeded = Math.max(
    0,
    2 - squad.filter((player) => player.documented.positionGroup === "GK").length,
  );
  const keepers = candidates
    .filter((player) => player.documented.positionGroup === "GK")
    .sort((a, b) => effectivePlayerAbility(b, save.playerDevelopment) - effectivePlayerAbility(a, save.playerDevelopment))
    .slice(0, keepersNeeded);
  const outfield = candidates
    .filter((player) => player.documented.positionGroup !== "GK")
    .sort((a, b) => effectivePlayerAbility(b, save.playerDevelopment) - effectivePlayerAbility(a, save.playerDevelopment));
  const picks = [...keepers, ...outfield].slice(0, minCount - squad.length);
  if (picks.length === 0) return save;

  const playerClubs: PlayerClubOverrides = { ...save.playerClubs };
  const contracts = { ...save.contracts };
  const transferLog = [...save.transferLog];
  for (const player of picks) {
    playerClubs[player.id] = save.clubId;
    const wage = estimateWage(estimateMarketValue(player));
    const contractEnd = `${seasonStartYear(season) + 2}-06-30`;
    contracts[player.id] = {
      wage,
      contractEnd,
      transferListed: false,
    };
    transferLog.push({
      id: `log-${transferLog.length + 1}-free-agent-${player.id}`,
      type: "free-agent",
      playerId: player.id,
      playerName: player.documented.name,
      otherClubId: null,
      fee: 0,
      wage,
      contractEnd,
      matchday: save.matchday,
    });
  }

  const next: LocalCareerSave = {
    ...save,
    playerClubs,
    contracts,
    transferLog,
  };
  let lineup = next.lineup;
  try {
    lineup = buildAutoLineup(
      next.clubId,
      next.tactics.formation,
      next.playerClubs,
      undefined,
      next.playerDevelopment,
    );
  } catch {
    lineup = next.lineup;
  }
  return { ...next, lineup };
}
