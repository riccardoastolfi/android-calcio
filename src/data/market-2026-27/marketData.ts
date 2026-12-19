import { ROLE_WEIGHTS } from "../../engine/attributes";
import {
  ATTRIBUTE_KEYS,
  type Attributes,
  type HiddenAttributeKey,
  type HiddenAttributes,
  type PlayerRole,
} from "../../engine/types";
import type {
  ClubRecord,
  PlayerRecord,
  PositionGroup,
} from "../schema";
import marketJson from "./market.json";

/**
 * Compact transfer-market pool generated from Wikipedia by
 * `scripts/fetch-market-data.py`. Documented fields are stored once; ratings,
 * roles and attributes are expanded deterministically at load time with the
 * `heuristic-market-v1` method so the bundle stays small.
 */

export type MarketGroup = "serie-a" | "serie-b" | "serie-c" | "estero";

export interface MarketLeagueInfo {
  id: string;
  name: string;
  shortName: string;
  countryCode: string;
  countryName: string;
  tier: number;
  group: MarketGroup;
}

interface CompactClub {
  id: string;
  name: string;
  abbreviation: string;
  countryCode: string;
  city: string;
  region: string;
  stadium: string;
  stadiumCapacity: number;
  foundedYear: number;
  primaryColor: string;
  secondaryColor: string;
  manager: string;
  leagueId: string;
  previousPosition: number;
  promoted: boolean;
  girone?: string;
  sourceId: string;
}

interface CompactPlayer {
  id: string;
  clubId: string;
  name: string;
  nationalityCode: string;
  positionGroup: PositionGroup;
  positions: CompactPlayer["positionGroup"][];
  shirtNumber: number | null;
  birthDate: string | null;
  foot: "left" | "right" | "both" | null;
  sourceId: string;
}

interface CompactSource {
  id: string;
  language: string;
  title: string;
  url: string;
  revisionId: string;
  revisionTimestamp: string | null;
}

interface CompactMarketData {
  version: number;
  snapshotDate: string;
  attribution: {
    source: string;
    license: string;
    licenseUrl: string;
    note: string;
  };
  placeholderFields: string[];
  leagues: Array<{
    id: string;
    name: string;
    shortName: string;
    countryCode: string;
    countryName: string;
    tier: number;
    group: string;
  }>;
  sources: CompactSource[];
  clubs: CompactClub[];
  players: CompactPlayer[];
  skipped: Array<Record<string, unknown>>;
}

const raw = marketJson as unknown as CompactMarketData;

export const MARKET_SEASON = "2026/27";
export const MARKET_ESTIMATE_METHOD = "heuristic-market-v1";

export const MARKET_LEAGUES: readonly MarketLeagueInfo[] = raw.leagues.map((league) => ({
  id: league.id,
  name: league.name,
  shortName: league.shortName,
  countryCode: league.countryCode,
  countryName: league.countryName,
  tier: league.tier,
  group:
    league.group === "serie-b"
      ? "serie-b"
      : league.group === "serie-c"
        ? "serie-c"
        : "estero",
}));

export const MARKET_SOURCES = raw.sources;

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

function clubReputation(club: CompactClub): number {
  const hash = hashString(`${club.id}:reputation`);
  if (club.leagueId === "serie-c") return 5 + (hash % 5);
  if (club.leagueId === "serie-b") return 9 + (hash % 5);
  if (club.leagueId === "eredivisie" || club.leagueId === "primeira-liga") {
    return 10 + (hash % 6);
  }
  return 12 + (hash % 7);
}

function playerAbility(club: CompactClub, reputation: number, playerId: string): number {
  const hash = hashString(`${playerId}:ability`);
  let base: number;
  if (club.leagueId === "serie-c") base = 5 + (hash % 4);
  else if (club.leagueId === "serie-b") base = 7 + (hash % 4);
  else if (club.leagueId === "eredivisie" || club.leagueId === "primeira-liga") {
    base = 8 + (hash % 5);
  } else {
    base = 10 + (hash % 6);
    if (reputation >= 15) base += 1;
  }
  return clamp(base, 4, 18);
}

function rolesFor(group: PositionGroup, hash: number): {
  role: PlayerRole;
  alternateRoles: PlayerRole[];
} {
  if (group === "GK") return { role: "GK", alternateRoles: [] };
  if (group === "DEF") {
    const pick = hash % 5;
    if (pick <= 2) {
      return {
        role: "CB",
        alternateRoles: hash % 3 === 0 ? ["DM"] : hash % 2 === 0 ? ["RB"] : [],
      };
    }
    if (pick === 3) {
      return {
        role: "RB",
        alternateRoles: hash % 2 === 0 ? ["RWB", "CB"] : ["CB"],
      };
    }
    return {
      role: "LB",
      alternateRoles: hash % 2 === 0 ? ["LWB", "CB"] : ["CB"],
    };
  }
  if (group === "MID") {
    const pick = hash % 4;
    if (pick === 0) return { role: "DM", alternateRoles: hash % 2 === 0 ? ["CM"] : [] };
    if (pick <= 2) return { role: "CM", alternateRoles: hash % 2 === 0 ? ["DM", "AM"] : ["AM"] };
    return { role: "AM", alternateRoles: hash % 2 === 0 ? ["CM", "RW"] : ["CM"] };
  }
  const pick = hash % 4;
  if (pick <= 1) return { role: "ST", alternateRoles: hash % 2 === 0 ? ["AM"] : [] };
  if (pick === 2) return { role: "RW", alternateRoles: hash % 2 === 0 ? ["LW", "RM"] : ["LW"] };
  return { role: "LW", alternateRoles: hash % 2 === 0 ? ["RW", "LM"] : ["RW"] };
}

function buildPlayer(
  club: CompactClub,
  reputation: number,
  player: CompactPlayer,
): PlayerRecord {
  const hash = hashString(player.id);
  const ability = playerAbility(club, reputation, player.id);
  const { role, alternateRoles } = rolesFor(player.positionGroup, hash);
  const weights = ROLE_WEIGHTS[role] ?? {};
  const attributes = {} as Attributes;
  const base = ability - 2;
  for (const key of ATTRIBUTE_KEYS) {
    const emphasis = Math.min(3, Math.floor((weights[key] ?? 0) / 6));
    const offset = (hashString(`${player.id}:${key}`) % 5) - 2;
    attributes[key] = clamp(Math.round(base + emphasis + offset), 1, 20);
  }
  const hidden = {} as HiddenAttributes;
  const hiddenKeys: HiddenAttributeKey[] = [
    "professionalism",
    "consistency",
    "ambition",
    "adaptability",
    "injuryProneness",
    "pressureHandling",
  ];
  for (const key of hiddenKeys) {
    const hashValue = hashString(`${player.id}:${key}`);
    if (key === "injuryProneness") {
      hidden[key] = 4 + (hashValue % 9);
    } else {
      hidden[key] = 7 + (hashValue % 10);
    }
  }
  const potentialGap = hashString(`${player.id}:potential`) % 4;
  hidden.potential = clamp(ability + potentialGap, ability, 20);

  return {
    id: player.id,
    clubId: player.clubId,
    documented: {
      name: player.name,
      birthDate: player.birthDate,
      nationalityCode: player.nationalityCode,
      positions: [player.positionGroup] as PlayerRecord["documented"]["positions"],
      positionGroup: player.positionGroup,
      shirtNumber: player.shirtNumber,
      foot: player.foot,
    },
    estimated: {
      role,
      alternateRoles,
      currentAbility: ability,
      attributes,
      hidden,
      method: MARKET_ESTIMATE_METHOD,
    },
    sourceIds: [player.sourceId],
  };
}

function buildMarket(): { clubs: ClubRecord[]; players: PlayerRecord[] } {
  const playersByClub = new Map<string, CompactPlayer[]>();
  for (const player of raw.players) {
    const group = playersByClub.get(player.clubId);
    if (group) group.push(player);
    else playersByClub.set(player.clubId, [player]);
  }

  const clubs: ClubRecord[] = [];
  const players: PlayerRecord[] = [];
  for (const club of raw.clubs) {
    const reputation = clubReputation(club);
    const squad = playersByClub.get(club.id) ?? [];
    const expanded = squad.map((player) => buildPlayer(club, reputation, player));
    if (expanded.length === 0) continue;
    const squadStrength =
      Math.round(
        (expanded.reduce((sum, player) => sum + player.estimated.currentAbility, 0) /
          expanded.length) *
          100,
      ) / 100;
    clubs.push({
      id: club.id,
      documented: {
        name: club.name,
        officialName: club.name,
        abbreviation: club.abbreviation,
        countryCode: club.countryCode,
        city: club.city,
        region: club.region,
        stadium: club.stadium,
        stadiumCapacity: club.stadiumCapacity,
        foundedYear: club.foundedYear,
        primaryColor: club.primaryColor.toUpperCase(),
        secondaryColor: club.secondaryColor.toUpperCase(),
        manager: club.manager,
        leagueId: club.leagueId,
        season: MARKET_SEASON,
        previousSeason: {
          competitionId: club.leagueId,
          position: clamp(Math.round(club.previousPosition), 1, 20),
          promoted: club.promoted,
        },
      },
      estimated: {
        reputation,
        squadStrength,
        method: MARKET_ESTIMATE_METHOD,
      },
      sourceIds: [club.sourceId],
    });
    players.push(...expanded);
  }
  return { clubs, players };
}

const built = buildMarket();

/** Expanded club records for the extended transfer market (Serie B/C and abroad). */
export const MARKET_CLUBS: readonly ClubRecord[] = built.clubs;

/** Expanded player records for the extended transfer market. */
export const MARKET_PLAYERS: readonly PlayerRecord[] = built.players;

/** Serie A clubs are not in the compact pool; they come from the main dataset. */
export function isMarketLeague(leagueId: string): boolean {
  return MARKET_LEAGUES.some((league) => league.id === leagueId);
}

export function marketGroupForLeague(leagueId: string): MarketGroup {
  if (leagueId === "serie-a") return "serie-a";
  if (leagueId === "serie-b") return "serie-b";
  if (leagueId === "serie-c") return "serie-c";
  return "estero";
}

export function getMarketLeague(leagueId: string): MarketLeagueInfo | undefined {
  return MARKET_LEAGUES.find((league) => league.id === leagueId);
}
