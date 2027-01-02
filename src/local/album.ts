/**
 * Album of champions: stickers of the clubs and players faced by the manager.
 * Rare stickers come from derbies and stronger opponents; legendary stickers
 * come from great wins and hat-tricks.
 */
import {
  effectivePlayerAbility,
  getClub,
  getPlayerName,
  getSquadForClub,
} from "./dataset";
import { normalizeSeason } from "./fixtures";
import { isDerby } from "./rivalries";
import type { LocalCareerSave } from "./storage";

export type AlbumRarity = "comune" | "rara" | "leggendaria";

export interface AlbumSticker {
  id: string;
  kind: "club" | "player";
  refId: string;
  name: string;
  rarity: AlbumRarity;
  season: number;
  matchday: number;
  note: string;
}

export interface AlbumState {
  stickers: AlbumSticker[];
}

export interface AlbumMatchInput {
  season: number;
  matchday: number;
  homeId: string;
  awayId: string;
  homeGoals: number;
  awayGoals: number;
  userClubId: string;
  /** Player ids of the goal scorers of this match (both teams). */
  goalScorerIds: readonly string[];
}

const RARITY_RANK: Record<AlbumRarity, number> = {
  comune: 0,
  rara: 1,
  leggendaria: 2,
};

export const RARITY_LABELS: Record<AlbumRarity, string> = {
  comune: "Comune",
  rara: "Rara",
  leggendaria: "Leggendaria",
};

const RARITY_ICONS: Record<AlbumRarity, string> = {
  comune: "⚪",
  rara: "🔵",
  leggendaria: "🟡",
};

export function rarityIcon(rarity: AlbumRarity): string {
  return RARITY_ICONS[rarity];
}

function strongerRarity(a: AlbumRarity, b: AlbumRarity): AlbumRarity {
  return RARITY_RANK[a] >= RARITY_RANK[b] ? a : b;
}

function lowerRarity(rarity: AlbumRarity): AlbumRarity {
  return rarity === "leggendaria" ? "rara" : "comune";
}

function addSticker(
  stickers: AlbumSticker[],
  sticker: AlbumSticker,
): void {
  const index = stickers.findIndex((item) => item.id === sticker.id);
  if (index < 0) {
    stickers.push(sticker);
    return;
  }
  const existing = stickers[index];
  const rarity = strongerRarity(existing.rarity, sticker.rarity);
  if (rarity !== existing.rarity) {
    stickers[index] = { ...existing, rarity, note: sticker.note };
  }
}

export function albumOf(save: LocalCareerSave): AlbumState {
  const raw = save.album?.stickers;
  if (!Array.isArray(raw)) return { stickers: [] };
  return {
    stickers: raw.filter(
      (item): item is AlbumSticker =>
        typeof item === "object" &&
        item !== null &&
        typeof item.id === "string" &&
        typeof item.refId === "string" &&
        typeof item.name === "string" &&
        (item.kind === "club" || item.kind === "player") &&
        (item.rarity === "comune" ||
          item.rarity === "rara" ||
          item.rarity === "leggendaria"),
    ),
  };
}

export function ensureAlbumState(save: LocalCareerSave): LocalCareerSave {
  return { ...save, album: albumOf(save) };
}

/** Add the stickers of a played match of the user's club. */
export function addAlbumForMatch(
  save: LocalCareerSave,
  input: AlbumMatchInput,
): LocalCareerSave {
  const { homeId, awayId, userClubId, goalScorerIds } = input;
  if (homeId !== userClubId && awayId !== userClubId) return save;
  const opponentId = homeId === userClubId ? awayId : homeId;
  if (!opponentId || opponentId === userClubId) return save;
  const opponentClub = getClub(opponentId);
  if (!opponentClub) return save;
  const opponentGoals =
    homeId === userClubId ? input.awayGoals : input.homeGoals;
  const userGoals = homeId === userClubId ? input.homeGoals : input.awayGoals;
  const userWon = userGoals > opponentGoals;
  const userStrength = getClub(userClubId)?.estimated.squadStrength ?? 12;
  const oppStrength = opponentClub.estimated.squadStrength;
  const derby = isDerby(homeId, awayId);
  const rarity: AlbumRarity =
    userWon && (derby || oppStrength >= userStrength + 1.5)
      ? "leggendaria"
      : derby || oppStrength > userStrength
        ? "rara"
        : "comune";
  const season = normalizeSeason(input.season);
  const stickers = [...albumOf(save).stickers];
  const firstMeeting = !stickers.some((item) => item.id === `club:${opponentId}`);
  addSticker(stickers, {
    id: `club:${opponentId}`,
    kind: "club",
    refId: opponentId,
    name: opponentClub.documented.name,
    rarity,
    season,
    matchday: input.matchday,
    note: derby
      ? "Derby"
      : oppStrength > userStrength
        ? "Contro una squadra più forte"
        : "Avversario affrontato",
  });
  if (firstMeeting) {
    const squad = getSquadForClub(
      opponentId,
      save.playerClubs,
      save.playerDevelopment,
    )
      .map((player) => ({
        player,
        ability: effectivePlayerAbility(player, save.playerDevelopment),
      }))
      .sort(
        (a, b) =>
          b.ability - a.ability ||
          a.player.id.localeCompare(b.player.id),
      )
      .slice(0, 3);
    squad.forEach((entry, index) => {
      addSticker(stickers, {
        id: `player:${entry.player.id}`,
        kind: "player",
        refId: entry.player.id,
        name: entry.player.documented.name,
        rarity:
          index === 0
            ? rarity
            : strongerRarity("comune", lowerRarity(rarity)),
        season,
        matchday: input.matchday,
        note: "Giocatore avversario",
      });
    });
  }
  const scorerCounts = new Map<string, number>();
  for (const id of goalScorerIds) {
    scorerCounts.set(id, (scorerCounts.get(id) ?? 0) + 1);
  }
  for (const [playerId, count] of scorerCounts) {
    const name = getPlayerName(playerId);
    if (!name) continue;
    const hattrick = count >= 3;
    const scorerRarity: AlbumRarity = hattrick
      ? "leggendaria"
      : derby
        ? "rara"
        : "comune";
    addSticker(stickers, {
      id: `player:${playerId}`,
      kind: "player",
      refId: playerId,
      name,
      rarity: scorerRarity,
      season,
      matchday: input.matchday,
      note: hattrick ? "Tripletta" : "Gol nella partita",
    });
  }
  return { ...save, album: { stickers } };
}
