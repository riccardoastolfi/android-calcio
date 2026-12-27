/**
 * Youth academy (Primavera): every club of the career has a small class of
 * generated prospects. They grow each season, leave the academy when they
 * turn 21 and can be promoted to the first team.
 */
import type { PlayerRecord } from "../data/schema";
import { calculateAge } from "../data/simAdapter";
import { HIDDEN_KEYS } from "../engine/attributes";
import { ATTRIBUTE_KEYS, type HiddenAttributes, type PlayerRole, type Attributes } from "../engine/types";
import type { PositionGroup } from "../data/schema";
import { registerExtraPlayers } from "./dataset";
import { normalizeSeason, seasonEndYear, seasonReferenceDate, seasonStartYear } from "./fixtures";
import {
  estimateMarketValue,
  estimateWage,
  formatContractEnd,
  formatEuro,
} from "./transfers";
import type { LocalCareerSave } from "./storage";
import type { TrainingFocus } from "./development";

export interface YouthProspect {
  id: string;
  clubId: string;
  name: string;
  /** ISO date (YYYY-MM-DD). */
  birthDate: string;
  nationalityCode: string;
  positionGroup: PositionGroup;
  role: PlayerRole;
  /** Current ability estimate on the 1-20 scale. */
  ability: number;
  /** Hidden potential estimate on the 1-20 scale. */
  potential: number;
  seasonJoined: number;
}

const FIRST_NAMES = [
  "Luca", "Marco", "Andrea", "Matteo", "Alessandro", "Davide", "Simone", "Federico",
  "Lorenzo", "Gabriele", "Riccardo", "Tommaso", "Nicolò", "Filippo", "Samuele", "Pietro",
  "Giacomo", "Edoardo", "Leonardo", "Francesco", "Mattia", "Diego", "Christian", "Manuel",
];
const LAST_NAMES = [
  "Rossi", "Russo", "Ferrari", "Esposito", "Bianchi", "Romano", "Colombo", "Ricci",
  "Marino", "Greco", "Bruno", "Gallo", "Conti", "De Luca", "Costa", "Giordano",
  "Mancini", "Rizzo", "Lombardi", "Moretti", "Barbieri", "Fontana", "Santoro", "Mariani",
  "Rinaldi", "Caruso", "Ferrara", "Galli", "Martini", "Leone", "Longo", "Gentile",
];
const FOREIGN_CODES = ["FRA", "ESP", "BRA", "ARG", "SRB", "CRO", "NGA", "MAR", "ALB", "ROU"];

const GROUP_CYCLE: readonly PositionGroup[] = ["GK", "DEF", "DEF", "MID", "MID", "FWD"];
const ROLES_BY_GROUP: Record<PositionGroup, readonly PlayerRole[]> = {
  GK: ["GK"],
  DEF: ["CB", "RB", "LB", "CB", "RWB", "LWB"],
  MID: ["CM", "DM", "AM", "CM", "LM", "RM"],
  FWD: ["ST", "LW", "RW", "ST", "LW", "RW"],
};

const GK_ATTRIBUTES: ReadonlySet<string> = new Set([
  "reflexes",
  "handling",
  "gkPositioning",
  "rushingOut",
  "oneOnOne",
  "distribution",
]);

const ROLE_BONUS: Record<PlayerRole, readonly string[]> = {
  GK: ["reflexes", "handling", "gkPositioning", "oneOnOne", "rushingOut", "distribution", "composure"],
  RB: ["tackling", "marking", "pace", "stamina", "crossing", "positioning"],
  LB: ["tackling", "marking", "pace", "stamina", "crossing", "positioning"],
  RWB: ["tackling", "pace", "stamina", "crossing", "acceleration", "teamwork"],
  LWB: ["tackling", "pace", "stamina", "crossing", "acceleration", "teamwork"],
  CB: ["tackling", "marking", "heading", "strength", "positioning", "concentration"],
  DM: ["tackling", "marking", "positioning", "stamina", "passing", "decisions"],
  CM: ["passing", "firstTouch", "stamina", "teamwork", "decisions", "vision"],
  AM: ["passing", "technique", "vision", "firstTouch", "flair", "dribbling"],
  RM: ["pace", "crossing", "stamina", "dribbling", "teamwork", "acceleration"],
  LM: ["pace", "crossing", "stamina", "dribbling", "teamwork", "acceleration"],
  RW: ["dribbling", "pace", "acceleration", "technique", "crossing", "flair"],
  LW: ["dribbling", "pace", "acceleration", "technique", "crossing", "flair"],
  ST: ["finishing", "firstTouch", "composure", "heading", "strength", "pace"],
};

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

function roundAbility(value: number): number {
  return Math.round(clamp(value, 1, 20) * 10) / 10;
}

function pick<T>(seed: string, index: number, pool: readonly T[]): T {
  return pool[hashString(`${seed}:${index}`) % pool.length];
}

/** Identity and ratings of a generated player (youth prospect or free agent). */
export interface GeneratedPlayerIdentity {
  id: string;
  name: string;
  birthDate: string;
  nationalityCode: string;
  positionGroup: PositionGroup;
  role: PlayerRole;
  ability: number;
  potential: number;
}

/** Build the dataset player record of a generated player (deterministic). */
export function generatedPlayerRecord(
  prospect: GeneratedPlayerIdentity,
  method = "heuristic-youth-v1",
): PlayerRecord {
  const ability = roundAbility(prospect.ability);
  const bonusKeys = new Set(ROLE_BONUS[prospect.role] ?? []);
  const isGoalkeeper = prospect.role === "GK";
  const attributes = {} as Attributes;
  for (const key of ATTRIBUTE_KEYS) {
    const noise = (hashString(`${prospect.id}:attr:${key}`) % 5) - 2;
    let offset = bonusKeys.has(key) ? 1 : 0;
    if (isGoalkeeper && !GK_ATTRIBUTES.has(key)) offset -= 5;
    if (!isGoalkeeper && GK_ATTRIBUTES.has(key)) offset -= 6;
    attributes[key] = Math.round(clamp(ability + offset + noise, 1, 20));
  }
  const hidden = {} as HiddenAttributes;
  for (const key of HIDDEN_KEYS) {
    if (key === "potential") {
      hidden[key] = Math.round(clamp(Math.max(ability, prospect.potential), 1, 20));
    } else if (key === "injuryProneness") {
      hidden[key] = 5 + (hashString(`${prospect.id}:hidden:${key}`) % 8);
    } else {
      hidden[key] = 8 + (hashString(`${prospect.id}:hidden:${key}`) % 8);
    }
  }
  const footRoll = hashString(`${prospect.id}:foot`) % 10;
  const foot = footRoll === 0 ? "left" : footRoll === 1 ? "both" : "right";
  return {
    id: prospect.id,
    // Not part of a base dataset squad: the club comes from the career overrides.
    clubId: "",
    documented: {
      name: prospect.name,
      birthDate: prospect.birthDate,
      nationalityCode: prospect.nationalityCode,
      positions: [prospect.role as PlayerRecord["documented"]["positions"][number]],
      positionGroup: prospect.positionGroup,
      shirtNumber: null,
      foot,
    },
    estimated: {
      role: prospect.role,
      alternateRoles: [],
      currentAbility: ability,
      attributes,
      hidden,
      method,
    },
    sourceIds: [],
  };
}

/** Build the dataset player record of a youth prospect (deterministic). */
export function youthPlayerRecord(prospect: YouthProspect): PlayerRecord {
  return generatedPlayerRecord(prospect);
}

/** Make the youth records known to the dataset lookups (without adding them to club squads). */
export function registerYouthProspects(prospects: readonly YouthProspect[]): void {
  if (prospects.length === 0) return;
  registerExtraPlayers(prospects.map(youthPlayerRecord));
}

/** One new class of generated prospects for a season. */
export function generateYouthClass(params: {
  clubId: string;
  season?: number;
  careerSeed: string;
  count?: number;
}): YouthProspect[] {
  const season = normalizeSeason(params.season);
  const count = Math.max(1, params.count ?? 6);
  const year = seasonStartYear(season);
  const prospects: YouthProspect[] = [];
  for (let index = 0; index < count; index += 1) {
    const seed = `${params.careerSeed}:${season}:${params.clubId}:youth:${index}`;
    const hash = hashString(seed);
    const id = `youth:${hash.toString(36)}:${index}`;
    const group = GROUP_CYCLE[index % GROUP_CYCLE.length];
    const role = pick(seed, 1, ROLES_BY_GROUP[group]);
    const first = pick(seed, 2, FIRST_NAMES);
    const last = pick(seed, 3, LAST_NAMES);
    const age = 16 + (hash % 4);
    const month = 1 + (hashString(`${seed}:m`) % 12);
    const day = 1 + (hashString(`${seed}:d`) % 27);
    const birthDate = `${year - age}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const nationalityCode =
      hashString(`${seed}:nat`) % 100 < 82 ? "ITA" : pick(seed, 4, FOREIGN_CODES);
    const ability = 9 + (hashString(`${seed}:ab`) % 6);
    const potential = Math.min(20, ability + 4 + (hashString(`${seed}:po`) % 6));
    prospects.push({
      id,
      clubId: params.clubId,
      name: `${first} ${last}`,
      birthDate,
      nationalityCode,
      positionGroup: group,
      role,
      ability,
      potential,
      seasonJoined: season,
    });
  }
  return prospects;
}

/** Initial Primavera class of a new career (registered for the engine). */
export function createInitialYouth(params: {
  clubId: string;
  season?: number;
  careerSeed: string;
  count?: number;
}): YouthProspect[] {
  const prospects = generateYouthClass(params);
  registerYouthProspects(prospects);
  return prospects;
}

/** Age of a prospect in a given season. */
export function youthAgeAt(prospect: YouthProspect, season = 1): number {
  return calculateAge(prospect.birthDate, seasonReferenceDate(season)) ?? 18;
}

/** Players leave the Primavera after the season in which they turn 21. */
export const YOUTH_MAX_AGE = 20;

/** Grow the prospects at the end of a season, capped by their potential. */
export function developYouthProspects(
  prospects: readonly YouthProspect[],
  params: { season: number; careerSeed: string; trainingFocus?: TrainingFocus },
): YouthProspect[] {
  const focus = params.trainingFocus ?? "balanced";
  return prospects.map((prospect) => {
    const age = youthAgeAt(prospect, params.season);
    const baseGrowth =
      age <= 17 ? 1.2 : age === 18 ? 0.95 : age === 19 ? 0.65 : age === 20 ? 0.4 : 0.15;
    const room = Math.max(0, prospect.potential - prospect.ability);
    const roomFactor = clamp(room / 3, 0, 1.2);
    const noise =
      (hashString(`${params.careerSeed}:${params.season}:${prospect.id}:youth-dev`) % 31) / 100;
    const focusBonus = focus === "youth" && age <= 20 ? 0.25 : 0;
    const delta = Math.max(0, baseGrowth * roomFactor * (0.75 + noise) + focusBonus);
    const ability = roundAbility(
      Math.min(prospect.potential, prospect.ability + delta),
    );
    return { ...prospect, ability };
  });
}

/**
 * End-of-season rollover of the academy: grow the prospects, let the over-age
 * players leave and add a new class for the next season.
 */
export function advanceYouthForNextSeason(params: {
  youth: readonly YouthProspect[];
  clubId: string;
  careerSeed: string;
  nextSeason: number;
  trainingFocus?: TrainingFocus;
  newClassCount?: number;
}): YouthProspect[] {
  const nextSeason = normalizeSeason(params.nextSeason);
  const developed = developYouthProspects(params.youth, {
    season: nextSeason - 1,
    careerSeed: params.careerSeed,
    trainingFocus: params.trainingFocus,
  });
  const staying = developed.filter(
    (prospect) => youthAgeAt(prospect, nextSeason) <= YOUTH_MAX_AGE,
  );
  const fresh = generateYouthClass({
    clubId: params.clubId,
    season: nextSeason,
    careerSeed: params.careerSeed,
    count: params.newClassCount ?? 5,
  });
  return [...staying, ...fresh];
}

function isProspect(value: unknown): value is YouthProspect {
  if (typeof value !== "object" || value === null) return false;
  const prospect = value as Partial<YouthProspect>;
  return (
    typeof prospect.id === "string" &&
    typeof prospect.clubId === "string" &&
    typeof prospect.name === "string" &&
    typeof prospect.birthDate === "string" &&
    typeof prospect.nationalityCode === "string" &&
    (prospect.positionGroup === "GK" ||
      prospect.positionGroup === "DEF" ||
      prospect.positionGroup === "MID" ||
      prospect.positionGroup === "FWD") &&
    typeof prospect.role === "string" &&
    typeof prospect.ability === "number" &&
    typeof prospect.potential === "number" &&
    typeof prospect.seasonJoined === "number"
  );
}

function sanitizeProspects(raw: unknown, clubId: string): YouthProspect[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isProspect).map((prospect) => ({
    ...prospect,
    clubId: prospect.clubId || clubId,
    ability: roundAbility(prospect.ability),
    potential: roundAbility(Math.max(prospect.ability, prospect.potential)),
  }));
}

/** Fill the youth academy for older saves and register its players. */
export function ensureYouthState(save: LocalCareerSave): LocalCareerSave {
  const raw = (save as Partial<LocalCareerSave>).youth;
  const youthAlumni = sanitizeProspects(save.youthAlumni, save.clubId);
  if (Array.isArray(raw)) {
    const youth = sanitizeProspects(raw, save.clubId);
    registerYouthProspects([...youth, ...youthAlumni]);
    return { ...save, youth, youthAlumni };
  }
  const season = normalizeSeason(save.season);
  const youth = generateYouthClass({
    clubId: save.clubId,
    season,
    careerSeed: save.careerSeed,
    count: 6,
  });
  registerYouthProspects([...youth, ...youthAlumni]);
  return { ...save, youth, youthAlumni };
}

/** Promote a prospect to the first team with a three-year contract. */
export function promoteYouthProspect(
  save: LocalCareerSave,
  prospectId: string,
): { save: LocalCareerSave; promoted: boolean; message: string } {
  const youth = save.youth ?? [];
  const prospect = youth.find((item) => item.id === prospectId);
  if (!prospect) {
    return { save, promoted: false, message: "Giocatore non trovato nella Primavera." };
  }
  registerYouthProspects([prospect]);
  const season = normalizeSeason(save.season);
  const record = youthPlayerRecord(prospect);
  const ability = roundAbility(prospect.ability);
  const marketValue = estimateMarketValue(record, { season, ability });
  const wage = estimateWage(marketValue);
  const contractEnd = `${seasonEndYear(season) + 2}-06-30`;
  const nextLog = [
    ...save.transferLog,
    {
      id: `log-${save.transferLog.length + 1}-youth-${prospect.id}`,
      type: "free-agent" as const,
      playerId: prospect.id,
      playerName: prospect.name,
      otherClubId: null,
      fee: 0,
      wage,
      contractEnd,
      matchday: save.matchday,
    },
  ];
  const nextSave: LocalCareerSave = {
    ...save,
    youth: youth.filter((item) => item.id !== prospectId),
    youthAlumni: [...(save.youthAlumni ?? []), prospect],
    playerClubs: { ...save.playerClubs, [prospect.id]: save.clubId },
    playerDevelopment: { ...(save.playerDevelopment ?? {}), [prospect.id]: ability },
    contracts: {
      ...save.contracts,
      [prospect.id]: { wage, contractEnd, transferListed: false },
    },
    transferLog: nextLog,
  };
  return {
    save: nextSave,
    promoted: true,
    message: `${prospect.name} è ora in prima squadra: ${formatEuro(wage)}/sett fino al ${formatContractEnd(contractEnd)}.`,
  };
}
