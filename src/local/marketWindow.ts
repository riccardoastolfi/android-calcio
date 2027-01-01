/**
 * Transfer window of the AI clubs at the end of a season.
 *
 * The other clubs fill their squad with free agents or sign a player from a
 * club of the same league. Everything is deterministic and never touches the
 * manager's players. The moves become "voci di mercato" in the market screen.
 */
import type { PlayerRecord } from "../data/schema";
import {
  effectivePlayerAbility,
  getAllPlayers,
  getClub,
  getPlayer,
  getPlayerClubId,
  getSquadForClub,
  type PlayerClubOverrides,
  type PlayerDevelopment,
} from "./dataset";
import { formatSeasonLabel, seasonEndDate } from "./fixtures";
import { PLAYABLE_LEAGUE_IDS } from "./leagues";
import {
  estimateMarketValue,
  estimateWage,
  formatEuro,
  type PlayerContractState,
} from "./transfers";

export type MarketNewsKind = "transfer" | "free-agent";

export interface MarketNewsEntry {
  id: string;
  season: number;
  matchday: number;
  kind: MarketNewsKind;
  playerId: string;
  playerName: string;
  fromClubId: string | null;
  toClubId: string | null;
  fee: number;
  text: string;
}

export interface AiWindowParams {
  /** Finished season. */
  season: number;
  nextSeason: number;
  careerSeed: string;
  userClubId: string;
  playerClubs: PlayerClubOverrides;
  contracts: Record<string, PlayerContractState>;
  leagueClubs: Record<string, readonly string[]>;
  development?: PlayerDevelopment;
  retiredIds: ReadonlySet<string>;
}

export interface AiWindowResult {
  playerClubs: PlayerClubOverrides;
  contracts: Record<string, PlayerContractState>;
  news: MarketNewsEntry[];
  movedPlayers: string[];
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function clubStrength(clubId: string): number {
  return getClub(clubId)?.estimated.squadStrength ?? 12;
}

function clubName(clubId: string | null): string {
  if (!clubId) return "svincolato";
  return getClub(clubId)?.documented.name ?? clubId;
}

function abilityOf(player: PlayerRecord, development?: PlayerDevelopment): number {
  return effectivePlayerAbility(player, development);
}

function freeAgentPool(
  playerClubs: PlayerClubOverrides,
  retiredIds: ReadonlySet<string>,
): PlayerRecord[] {
  const seen = new Set<string>();
  const list: PlayerRecord[] = [];
  for (const player of getAllPlayers()) {
    if (seen.has(player.id)) continue;
    seen.add(player.id);
    if (retiredIds.has(player.id)) continue;
    if (getPlayerClubId(player, playerClubs) !== null) continue;
    list.push(player);
  }
  return list;
}

/**
 * Run the end-of-season window of the AI clubs.
 */
export function runAiTransferWindow(params: AiWindowParams): AiWindowResult {
  const playerClubs: PlayerClubOverrides = { ...params.playerClubs };
  const contracts: Record<string, PlayerContractState> = { ...params.contracts };
  const news: MarketNewsEntry[] = [];
  const movedPlayers = new Set<string>();
  const freeAgents = freeAgentPool(playerClubs, params.retiredIds).sort(
    (a, b) =>
      abilityOf(b, params.development) - abilityOf(a, params.development) ||
      a.id.localeCompare(b.id),
  );
  const nextSeason = params.nextSeason;

  for (const leagueId of PLAYABLE_LEAGUE_IDS) {
    const allClubs = params.leagueClubs[leagueId] ?? [];
    const aiClubs = allClubs.filter((clubId) => clubId !== params.userClubId);
    if (aiClubs.length < 2) continue;
    const buyers = [...aiClubs]
      .sort(
        (a, b) =>
          clubStrength(b) - clubStrength(a) || a.localeCompare(b),
      )
      .slice(0, 3);
    for (const [buyerIndex, buyerId] of buyers.entries()) {
      const seed = hashString(
        `${params.careerSeed}:ai:${params.season}:${leagueId}:${buyerId}`,
      );
      // The strongest AI club of every league always tries a move.
      if (buyerIndex > 0 && seed % 100 >= 60) continue;
      const buyerSquad = getSquadForClub(
        buyerId,
        playerClubs,
        params.development,
      );
      if (buyerSquad.length >= 32) continue;
      const buyerIds = new Set(buyerSquad.map((player) => player.id));
      const buyerStrength = clubStrength(buyerId);

      // 1) A free agent is a cheap way to add quality.
      const pickFree =
        seed % 3 === 0
          ? freeAgents.find(
              (player, index) =>
                index >= (seed >>> 3) % 8 &&
                !movedPlayers.has(player.id) &&
                !buyerIds.has(player.id) &&
                !params.retiredIds.has(player.id) &&
                getPlayerClubId(player, playerClubs) === null &&
                abilityOf(player, params.development) >= 11,
            )
          : undefined;
      if (pickFree) {
        const fee = 0;
        const endYear = nextSeason + 1 + (seed % 3);
        playerClubs[pickFree.id] = buyerId;
        contracts[pickFree.id] = {
          wage: estimateWage(
            estimateMarketValue(pickFree, {
              season: nextSeason,
              ability: abilityOf(pickFree, params.development),
            }),
          ),
          contractEnd: seasonEndDate(endYear),
          transferListed: false,
        };
        movedPlayers.add(pickFree.id);
        news.push({
          id: `ai-${params.season}-${leagueId}-${buyerId}-${pickFree.id}`,
          season: params.season,
          matchday: 0,
          kind: "free-agent",
          playerId: pickFree.id,
          playerName: pickFree.documented.name,
          fromClubId: null,
          toClubId: buyerId,
          fee,
          text: `${pickFree.documented.name} firma da svincolato per il ${clubName(buyerId)}.`,
        });
        continue;
      }

      // 2) Buy a squad player of a smaller club of the same league.
      const sellers = aiClubs
        .filter((clubId) => clubId !== buyerId && clubStrength(clubId) < buyerStrength)
        .sort(
          (a, b) =>
            clubStrength(a) - clubStrength(b) || a.localeCompare(b),
        );
      if (sellers.length === 0) continue;
      const sellerId = sellers[(seed >>> 5) % sellers.length];
      const sellerSquad = getSquadForClub(
        sellerId,
        playerClubs,
        params.development,
      );
      if (sellerSquad.length <= 18) continue;
      const sellerIdSet = new Set(buyerIds);
      const candidates = sellerSquad
        .filter(
          (player) =>
            !sellerIdSet.has(player.id) &&
            !movedPlayers.has(player.id) &&
            !params.retiredIds.has(player.id) &&
            getPlayerClubId(player, playerClubs) !== params.userClubId,
        )
        .sort(
          (a, b) =>
            abilityOf(a, params.development) -
              abilityOf(b, params.development) ||
            a.id.localeCompare(b.id),
        )
        .slice(0, 6);
      if (candidates.length === 0) continue;
      const pick = candidates[(seed >>> 9) % candidates.length];
      const goalkeeperCount = sellerSquad.filter(
        (player) => player.documented.positionGroup === "GK",
      ).length;
      if (pick.documented.positionGroup === "GK" && goalkeeperCount < 2) continue;
      const ability = abilityOf(pick, params.development);
      const fee = estimateMarketValue(pick, { season: nextSeason, ability });
      playerClubs[pick.id] = buyerId;
      contracts[pick.id] = {
        wage: estimateWage(fee),
        contractEnd: seasonEndDate(nextSeason + 1 + ((seed >>> 11) % 3)),
        transferListed: false,
      };
      movedPlayers.add(pick.id);
      news.push({
        id: `ai-${params.season}-${leagueId}-${buyerId}-${pick.id}`,
        season: params.season,
        matchday: 0,
        kind: "transfer",
        playerId: pick.id,
        playerName: pick.documented.name,
        fromClubId: sellerId,
        toClubId: buyerId,
        fee,
        text: `${pick.documented.name} passa dal ${clubName(sellerId)} al ${clubName(buyerId)} per ${formatEuro(fee)}.`,
      });
    }
  }

  return {
    playerClubs,
    contracts,
    news,
    movedPlayers: [...movedPlayers],
  };
}

/** Short label of the season of the news, for the market screen. */
export function marketNewsSeasonLabel(entry: MarketNewsEntry): string {
  return formatSeasonLabel(entry.season);
}

/** Lookup helper used by the market screen. */
export function marketNewsPlayer(entry: MarketNewsEntry): PlayerRecord | undefined {
  return getPlayer(entry.playerId);
}
