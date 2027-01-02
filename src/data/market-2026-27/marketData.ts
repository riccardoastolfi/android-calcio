import { ROLE_WEIGHTS } from "../../engine/attributes";
import {
  ATTRIBUTE_KEYS,
  type AttributeKey,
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
 * `heuristic-market-v2` method so the bundle stays small.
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
export const MARKET_ESTIMATE_METHOD = "heuristic-market-v2";
export const MARKET_SNAPSHOT_DATE = raw.snapshotDate || "2026-12-19";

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

function playersAge(birthDate: string | null): number | null {
  if (!birthDate) return null;
  const [year, month, day] = birthDate.split("-").map(Number);
  if (!year || !month || !day) return null;
  const reference = new Date(`${MARKET_SNAPSHOT_DATE}T00:00:00Z`);
  if (Number.isNaN(reference.getTime())) return null;
  let age = reference.getUTCFullYear() - year;
  const refMonth = reference.getUTCMonth() + 1;
  const refDay = reference.getUTCDate();
  if (refMonth < month || (refMonth === month && refDay < day)) age -= 1;
  return age;
}

/** Base ability by league tier: lower divisions and smaller leagues are weaker. */
const LEAGUE_ABILITY_BASE: Record<string, number> = {
  "serie-c": 4.8,
  "serie-b": 7,
  eredivisie: 9,
  "primeira-liga": 9.2,
  "ligue-1": 9.9,
  bundesliga: 10.2,
  "la-liga": 10.3,
  "premier-league": 10.6,
};

/** Average club reputation of each league, used to compare clubs inside it. */
const LEAGUE_REPUTATION_AVG: Record<string, number> = {
  "serie-c": 7,
  "serie-b": 11,
  eredivisie: 13.5,
  "primeira-liga": 14,
  "ligue-1": 15,
  bundesliga: 15.5,
  "la-liga": 15,
  "premier-league": 17,
};

/**
 * Curated club reputation (1-20) for the notable clubs of the top leagues.
 * Project estimates based on public club stature; other clubs get a
 * deterministic value inside their league range.
 */
const CLUB_REPUTATION_TIERS: Record<string, number> = {
  // Premier League
  "premier-league-manchester-city-f-c": 19,
  "premier-league-liverpool-f-c": 19,
  "premier-league-arsenal-f-c": 19,
  "premier-league-chelsea-f-c": 18,
  "premier-league-manchester-united-f-c": 18,
  "premier-league-tottenham-hotspur-f-c": 17,
  "premier-league-newcastle-united-f-c": 17,
  "premier-league-aston-villa-f-c": 17,
  "premier-league-brighton-hove-albion-f-c": 16,
  "premier-league-crystal-palace-f-c": 16,
  "premier-league-everton-f-c": 16,
  "premier-league-nottingham-forest-f-c": 16,
  "premier-league-brentford-f-c": 14,
  "premier-league-fulham-f-c": 14,
  "premier-league-afc-bournemouth": 14,
  "premier-league-leeds-united-f-c": 14,
  "premier-league-sunderland-a-f-c": 13,
  "premier-league-ipswich-town-f-c": 13,
  "premier-league-coventry-city-f-c": 13,
  "premier-league-hull-city-a-f-c": 12,
  // La Liga
  "la-liga-real-madrid-cf": 19,
  "la-liga-fc-barcelona": 19,
  "la-liga-atletico-madrid": 18,
  "la-liga-athletic-bilbao": 17,
  "la-liga-villarreal-cf": 17,
  "la-liga-real-betis": 16,
  "la-liga-real-sociedad": 16,
  "la-liga-sevilla-fc": 16,
  "la-liga-valencia-cf": 15,
  "la-liga-rc-celta-de-vigo": 15,
  "la-liga-ca-osasuna": 14,
  "la-liga-rayo-vallecano": 14,
  "la-liga-getafe-cf": 13,
  "la-liga-rcd-espanyol": 13,
  "la-liga-deportivo-alaves": 13,
  "la-liga-elche-cf": 12,
  "la-liga-levante-ud": 12,
  "la-liga-malaga-cf": 12,
  "la-liga-racing-de-santander": 12,
  "la-liga-deportivo-de-a-coruna": 12,
  // Bundesliga
  "bundesliga-fc-bayern-munich": 19,
  "bundesliga-borussia-dortmund": 18,
  "bundesliga-bayer-04-leverkusen": 18,
  "bundesliga-rb-leipzig": 18,
  "bundesliga-vfb-stuttgart": 17,
  "bundesliga-eintracht-frankfurt": 17,
  "bundesliga-sc-freiburg": 16,
  "bundesliga-tsg-1899-hoffenheim": 16,
  "bundesliga-sv-werder-bremen": 15,
  "bundesliga-borussia-monchengladbach": 15,
  "bundesliga-fc-schalke-04": 15,
  "bundesliga-hamburger-sv": 15,
  "bundesliga-1-fc-union-berlin": 14,
  "bundesliga-1-fsv-mainz-05": 14,
  "bundesliga-1-fc-koln": 14,
  "bundesliga-fc-augsburg": 13,
  "bundesliga-sv-elversberg": 12,
  "bundesliga-sc-paderborn-07": 12,
  // Ligue 1
  "ligue-1-paris-saint-germain-fc": 19,
  "ligue-1-olympique-de-marseille": 18,
  "ligue-1-as-monaco-fc": 18,
  "ligue-1-olympique-lyonnais": 17,
  "ligue-1-lille-osc": 17,
  "ligue-1-ogc-nice": 16,
  "ligue-1-stade-rennais-fc": 16,
  "ligue-1-rc-lens": 16,
  "ligue-1-rc-strasbourg-alsace": 15,
  "ligue-1-toulouse-fc": 15,
  "ligue-1-stade-brestois-29": 15,
  "ligue-1-angers-sco": 13,
  "ligue-1-aj-auxerre": 13,
  "ligue-1-fc-lorient": 13,
  "ligue-1-le-havre-ac": 13,
  "ligue-1-paris-fc": 13,
  "ligue-1-es-troyes-ac": 13,
  "ligue-1-le-mans-fc": 13,
  // Eredivisie
  "eredivisie-afc-ajax": 17,
  "eredivisie-psv-eindhoven": 17,
  "eredivisie-feyenoord": 17,
  "eredivisie-az-alkmaar": 15,
  "eredivisie-fc-twente": 15,
  "eredivisie-fc-utrecht": 15,
  "eredivisie-nec-nijmegen": 13,
  "eredivisie-sc-heerenveen": 13,
  "eredivisie-fc-groningen": 13,
  "eredivisie-sparta-rotterdam": 13,
  "eredivisie-go-ahead-eagles": 12,
  "eredivisie-fortuna-sittard": 12,
  "eredivisie-pec-zwolle": 12,
  "eredivisie-willem-ii-tilburg": 12,
  "eredivisie-excelsior-rotterdam": 12,
  "eredivisie-ado-den-haag": 12,
  "eredivisie-sc-cambuur": 12,
  "eredivisie-sc-telstar": 12,
  // Primeira Liga
  "primeira-liga-s-l-benfica": 18,
  "primeira-liga-fc-porto": 18,
  "primeira-liga-sporting-cp": 18,
  "primeira-liga-s-c-braga": 16,
  "primeira-liga-vitoria-s-c": 14,
  "primeira-liga-fc-famalicao": 14,
  "primeira-liga-moreirense-f-c": 14,
  "primeira-liga-g-d-estoril-praia": 14,
  "primeira-liga-gil-vicente-f-c": 14,
  "primeira-liga-c-d-santa-clara": 14,
  "primeira-liga-f-c-arouca": 12,
  "primeira-liga-casa-pia-a-c": 12,
  "primeira-liga-c-f-estrela-da-amadora": 12,
  "primeira-liga-rio-ave-f-c": 12,
  "primeira-liga-c-d-nacional": 12,
  "primeira-liga-c-s-maritimo": 12,
  "primeira-liga-f-c-alverca": 12,
  "primeira-liga-academico-de-viseu-f-c": 12,
};

/** Club reputation: curated tiers for notable clubs, deterministic fallback otherwise. */
function clubReputation(club: CompactClub): number {
  const curated = CLUB_REPUTATION_TIERS[club.id];
  if (curated !== undefined) return curated;
  const hash = hashString(`${club.id}:reputation-v2`);
  if (club.leagueId === "serie-c") return 5 + (hash % 5);
  if (club.leagueId === "serie-b") return 9 + (hash % 5);
  if (club.leagueId === "eredivisie" || club.leagueId === "primeira-liga") {
    return 12 + (hash % 3);
  }
  return 11 + (hash % 4);
}

function ageAbilityAdjustment(age: number | null): number {
  if (age === null) return 0;
  if (age <= 19) return -1.8;
  if (age <= 21) return -1.1;
  if (age <= 23) return -0.5;
  if (age <= 26) return 0;
  if (age <= 29) return 0.2;
  if (age <= 32) return -0.3;
  if (age <= 34) return -0.9;
  return -1.6;
}

function playerPotential(ability: number, age: number | null, playerId: string): number {
  const hash = hashString(`${playerId}:potential`);
  let bonus: number;
  if (age === null) bonus = hash % 2;
  else if (age <= 19) bonus = 4 + (hash % 4);
  else if (age <= 22) bonus = 2 + (hash % 4);
  else if (age <= 25) bonus = 1 + (hash % 3);
  else if (age <= 29) bonus = hash % 2;
  else bonus = 0;
  return clamp(ability + bonus, ability, 20);
}

function playerAbility(club: CompactClub, reputation: number, player: CompactPlayer): number {
  const leagueBase = LEAGUE_ABILITY_BASE[club.leagueId] ?? 10;
  const leagueAverage = LEAGUE_REPUTATION_AVG[club.leagueId] ?? 15;
  const reputationAdjustment = (reputation - leagueAverage) * 0.45;
  const hash = hashString(`${player.id}:ability`);
  const talent = hash % 4;
  const starRoll = hashString(`${player.id}:star`) % 100;
  const starChance = clamp((reputation - 15) * 1.5, 0, 6);
  const starBonus = starRoll < starChance ? 3 : 0;
  const age = playersAge(player.birthDate);
  return clamp(
    Math.round(leagueBase + reputationAdjustment + talent + starBonus + ageAbilityAdjustment(age)),
    4,
    19,
  );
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

const GOALKEEPER_ONLY_KEYS: ReadonlySet<AttributeKey> = new Set([
  "reflexes",
  "handling",
  "gkPositioning",
  "rushingOut",
  "oneOnOne",
  "distribution",
]);

/** Visible attributes near the current ability, with role emphasis and age effects. */
function buildAttributes(
  playerId: string,
  ability: number,
  role: PlayerRole,
  age: number | null,
): Attributes {
  const weights = ROLE_WEIGHTS[role] ?? {};
  const attributes = {} as Attributes;
  for (const key of ATTRIBUTE_KEYS) {
    const idHash = hashString(`${playerId}:${key}`);
    const offset = (idHash % 3) - 1;
    if (role === "GK") {
      if (GOALKEEPER_ONLY_KEYS.has(key)) {
        const emphasis = key === "distribution" || key === "reflexes" ? 1 : 0;
        attributes[key] = clamp(Math.round(ability + emphasis - 1 + offset), 6, 20);
      } else {
        const base = Math.round(ability * 0.55) + offset;
        attributes[key] = clamp(base, 1, 12);
      }
      continue;
    }
    if (GOALKEEPER_ONLY_KEYS.has(key)) {
      attributes[key] = clamp(2 + (idHash % 3), 1, 6);
      continue;
    }
    const weight = weights[key] ?? 0;
    if (weight > 0) {
      const emphasis = Math.min(3, Math.ceil(weight / 6));
      attributes[key] = clamp(Math.round(ability + emphasis - 2 + offset), 1, 20);
    } else {
      attributes[key] = clamp(Math.round(ability - 1 + offset), 1, 20);
    }
  }
  if (age !== null) {
    if (role !== "GK") {
      const physicalLoss = age >= 36 ? 3 : age >= 33 ? 2 : age >= 30 ? 1 : 0;
      for (const key of ["pace", "acceleration", "stamina", "agility"] as const) {
        attributes[key] = clamp(attributes[key] - physicalLoss, 1, 20);
      }
    }
  }
  return attributes;
}

function buildPlayer(
  club: CompactClub,
  reputation: number,
  player: CompactPlayer,
): PlayerRecord {
  const hash = hashString(player.id);
  const ability = playerAbility(club, reputation, player);
  const age = playersAge(player.birthDate);
  const { role, alternateRoles } = rolesFor(player.positionGroup, hash);
  const attributes = buildAttributes(player.id, ability, role, age);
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
  hidden.potential = playerPotential(ability, age, player.id);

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
