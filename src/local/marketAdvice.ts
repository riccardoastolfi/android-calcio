/**
 * Transfer suggestions for the user's club: find the weakest line of the
 * starting formation and list affordable players who would improve it.
 */
import { getFormationSlots } from "../engine";
import type { PlayerRecord, PositionGroup } from "../data/schema";
import {
  applyPlayerDevelopment,
  effectivePlayerAbility,
  getAllPlayers,
  getPlayerClubId,
  getSquadForClub,
} from "./dataset";
import type { LocalCareerSave } from "./storage";
import {
  MIN_SQUAD_AFTER_SALE,
  getContract,
  isContractExpiringInSave,
  marketValueForSave,
  minimumAcceptableFee,
  signingWageDemand,
  userWageSpend,
} from "./transfers";

const GROUP_LABELS: Record<PositionGroup, string> = {
  GK: "portiere",
  DEF: "difesa",
  MID: "centrocampo",
  FWD: "attacco",
};

export interface TransferRecommendation {
  player: PlayerRecord;
  clubId: string;
  group: PositionGroup;
  reason: string;
  fee: number;
  wage: number;
  value: number;
  ability: number;
  score: number;
}

interface GroupNeed {
  group: PositionGroup;
  needed: number;
  count: number;
  threshold: number;
  shortage: number;
}

function groupNeeds(save: LocalCareerSave): GroupNeed[] {
  const formation = save.tactics.formation;
  const slots = getFormationSlots(formation);
  const needed: Record<PositionGroup, number> = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
  for (const slot of slots) needed[slot.line] += 1;
  const squad = getSquadForClub(save.clubId, save.playerClubs, save.playerDevelopment);
  const needs: GroupNeed[] = [];
  for (const group of ["GK", "DEF", "MID", "FWD"] as const) {
    const players = squad
      .filter((player) => player.documented.positionGroup === group)
      .sort(
        (a, b) =>
          effectivePlayerAbility(b, save.playerDevelopment) -
          effectivePlayerAbility(a, save.playerDevelopment),
      );
    const need = needed[group];
    const starters = players.slice(0, need);
    const shortage = Math.max(0, need - starters.length);
    const threshold =
      starters.length > 0 && shortage === 0
        ? effectivePlayerAbility(starters[starters.length - 1], save.playerDevelopment)
        : 0;
    needs.push({ group, needed: need, count: players.length, threshold, shortage });
  }
  return needs.sort(
    (a, b) =>
      Number(b.shortage > 0) - Number(a.shortage > 0) ||
      (b.shortage > 0 ? b.shortage - a.shortage : a.threshold - b.threshold),
  );
}

/**
 * Best affordable targets for the weakest roles of the user's formation.
 * Suggestions respect budget, wage budget and the seller's minimum squad size.
 */
export function recommendedTransfers(
  save: LocalCareerSave,
  limit = 6,
): TransferRecommendation[] {
  const needs = groupNeeds(save).slice(0, 2);
  const needByGroup = new Map(needs.map((need) => [need.group, need]));
  const wageSpend = userWageSpend(save);
  const recommendations: TransferRecommendation[] = [];

  for (const candidateBase of getAllPlayers()) {
    const clubId = getPlayerClubId(candidateBase, save.playerClubs);
    if (!clubId || clubId === save.clubId) continue;
    const need = needByGroup.get(candidateBase.documented.positionGroup);
    if (!need) continue;
    const player = applyPlayerDevelopment(candidateBase, save.playerDevelopment);
    const ability = effectivePlayerAbility(player, save.playerDevelopment);
    const minAbility = need.threshold > 0 ? need.threshold + 0.8 : 6.5;
    if (ability < minAbility) continue;
    const sellerSquad = getSquadForClub(clubId, save.playerClubs, save.playerDevelopment);
    if (sellerSquad.length <= MIN_SQUAD_AFTER_SALE) continue;
    const fee = minimumAcceptableFee(save, player);
    if (fee > save.transferBudget) continue;
    const wage = signingWageDemand(save, player);
    if (wageSpend + wage > save.wageBudget) continue;
    const value = marketValueForSave(save, player);
    const expiring = isContractExpiringInSave(save, getContract(save, player.id)) ? 0.6 : 0;
    const score =
      (ability - (need.threshold || 8)) * 2 +
      ability * 0.3 -
      fee / 5_000_000 +
      expiring;
    const reason =
      need.shortage > 0
        ? `Hai ${need.count} ${GROUP_LABELS[need.group]} per ${need.needed} posti in formazione.`
        : `Il tuo ${GROUP_LABELS[need.group]} più debole ha CA ${need.threshold.toFixed(1)}: ${player.documented.name} salirebbe a ${ability.toFixed(1)}.`;
    recommendations.push({
      player,
      clubId,
      group: need.group,
      reason,
      fee,
      wage,
      value,
      ability,
      score,
    });
  }

  const perGroup = new Map<PositionGroup, number>();
  return recommendations
    .sort((a, b) => b.score - a.score || a.fee - b.fee)
    .filter((rec) => {
      const count = perGroup.get(rec.group) ?? 0;
      if (count >= 3) return false;
      perGroup.set(rec.group, count + 1);
      return true;
    })
    .slice(0, Math.max(0, limit));
}
