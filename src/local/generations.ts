/**
 * Generational turnover of the career:
 * - every season some older players retire (age-based, deterministic)
 * - retired players leave their club and never appear in the market again
 * - AI clubs of the playable leagues get a young replacement ("regen") for
 *   the players who retired, so long careers keep valid squads
 */
import type { PlayerRecord, PositionGroup } from "../data/schema";
import { calculateAge } from "../data/simAdapter";
import type { PlayerRole } from "../engine/types";
import {
  effectivePlayerAbility,
  getAllPlayers,
  getClub,
  getPlayer,
  getPlayerClubId,
  getSquadForClub,
  registerExtraPlayers,
  type PlayerClubOverrides,
  type PlayerDevelopment,
} from "./dataset";
import { normalizeSeason, seasonEndDate, seasonStartYear } from "./fixtures";
import { PLAYABLE_LEAGUE_IDS } from "./leagues";
import type { LocalCareerSave } from "./storage";
import { generatedPlayerRecord, type GeneratedPlayerIdentity } from "./youth";

export interface RetiredPlayer {
  playerId: string;
  name: string;
  /** Age at the end of the retirement season. */
  age: number;
  season: number;
  /** Club of the player when he retired (null for free agents). */
  clubId: string | null;
  ability: number;
}

export interface GeneratedRegen extends GeneratedPlayerIdentity {
  clubId: string;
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
const FOREIGN_CODES = ["FRA", "ESP", "BRA", "ARG", "SRB", "CRO", "NGA", "MAR", "ALB", "ROU", "POR", "NED"];

const ROLES_BY_GROUP: Record<PositionGroup, readonly PlayerRole[]> = {
  GK: ["GK"],
  DEF: ["CB", "RB", "LB", "CB", "RWB", "LWB"],
  MID: ["CM", "DM", "AM", "CM", "LM", "RM"],
  FWD: ["ST", "LW", "RW", "ST", "LW", "RW"],
};
const REGEN_GROUP_CYCLE: readonly PositionGroup[] = [
  "DEF", "MID", "FWD", "DEF", "MID", "GK", "FWD",
];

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

function pick<T>(seed: string, index: number, pool: readonly T[]): T {
  return pool[hashString(`${seed}:${index}`) % pool.length];
}

/** Probability (percent) that a player retires at the end of a season. */
export function retirementChance(age: number): number {
  if (age >= 38) return 100;
  if (age >= 37) return 82;
  if (age >= 36) return 62;
  if (age >= 35) return 42;
  if (age >= 34) return 20;
  if (age >= 33) return 7;
  return 0;
}

function isRetiredEntry(value: unknown): value is RetiredPlayer {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Partial<RetiredPlayer>;
  return (
    typeof entry.playerId === "string" &&
    typeof entry.name === "string" &&
    typeof entry.age === "number" &&
    typeof entry.season === "number" &&
    (typeof entry.clubId === "string" || entry.clubId === null) &&
    typeof entry.ability === "number"
  );
}

function isGeneratedRegen(value: unknown): value is GeneratedRegen {
  if (typeof value !== "object" || value === null) return false;
  const regen = value as Partial<GeneratedRegen>;
  return (
    typeof regen.id === "string" &&
    typeof regen.clubId === "string" &&
    typeof regen.name === "string" &&
    typeof regen.birthDate === "string" &&
    typeof regen.nationalityCode === "string" &&
    (regen.positionGroup === "GK" ||
      regen.positionGroup === "DEF" ||
      regen.positionGroup === "MID" ||
      regen.positionGroup === "FWD") &&
    typeof regen.role === "string" &&
    typeof regen.ability === "number" &&
    typeof regen.potential === "number" &&
    typeof regen.seasonJoined === "number"
  );
}

/** Player ids that have already retired in this career. */
export function retiredPlayerIds(save: unknown): Set<string> {
  const raw = (save as { retiredPlayers?: unknown } | null)?.retiredPlayers;
  if (!Array.isArray(raw)) return new Set<string>();
  const ids = new Set<string>();
  for (const entry of raw) {
    if (isRetiredEntry(entry)) ids.add(entry.playerId);
  }
  return ids;
}

export function isRetiredPlayer(save: unknown, playerId: string): boolean {
  return retiredPlayerIds(save).has(playerId);
}

/** Register the generated regens of a save and keep their club overrides. */
export function ensureGenerationsState(save: LocalCareerSave): LocalCareerSave {
  const raw = save as Partial<LocalCareerSave>;
  const retiredPlayers = Array.isArray(raw.retiredPlayers)
    ? raw.retiredPlayers.filter(isRetiredEntry)
    : [];
  const regenPool = Array.isArray(raw.regenPool)
    ? raw.regenPool.filter(isGeneratedRegen)
    : [];
  if (regenPool.length > 0) {
    registerExtraPlayers(
      regenPool.map((regen) => generatedPlayerRecord(regen, "heuristic-regen-v1")),
    );
  }
  const nextPlayerClubs: PlayerClubOverrides = { ...save.playerClubs };
  let changed = false;
  for (const retired of retiredPlayers) {
    if (nextPlayerClubs[retired.playerId] !== null) {
      nextPlayerClubs[retired.playerId] = null;
      changed = true;
    }
  }
  for (const regen of regenPool) {
    if (!Object.prototype.hasOwnProperty.call(nextPlayerClubs, regen.id)) {
      nextPlayerClubs[regen.id] = regen.clubId;
      changed = true;
    }
  }
  return {
    ...save,
    retiredPlayers,
    regenPool,
    ...(changed ? { playerClubs: nextPlayerClubs } : {}),
  };
}

/** Extra player records stored in the save (free agents, youth alumni, regens). */
export function collectExtraPlayers(save: LocalCareerSave): PlayerRecord[] {
  const records: PlayerRecord[] = [];
  const seen = new Set<string>();
  const add = (player: PlayerRecord | undefined) => {
    if (!player || seen.has(player.id)) return;
    seen.add(player.id);
    records.push(player);
  };
  for (const agent of save.freeAgentPool ?? []) {
    add(getPlayer(agent.id) ?? generatedPlayerRecord(agent, "heuristic-free-agent-v1"));
  }
  for (const prospect of save.youthAlumni ?? []) {
    add(getPlayer(prospect.id) ?? generatedPlayerRecord(prospect));
  }
  for (const regen of save.regenPool ?? []) {
    add(getPlayer(regen.id) ?? generatedPlayerRecord(regen, "heuristic-regen-v1"));
  }
  return records;
}

/**
 * Decide who retires at the end of the season and remove them from their
 * clubs (playerClubs -> null). Returns the list and the updated overrides.
 */
export function processSeasonRetirements(params: {
  save: LocalCareerSave;
  season: number;
  playerClubs: PlayerClubOverrides;
  development?: PlayerDevelopment;
  extras?: readonly PlayerRecord[];
}): { retired: RetiredPlayer[]; playerClubs: PlayerClubOverrides } {
  const season = normalizeSeason(params.season);
  const endDate = seasonEndDate(season);
  const alreadyRetired = retiredPlayerIds(params.save);
  const playerClubs: PlayerClubOverrides = { ...params.playerClubs };
  const retired: RetiredPlayer[] = [];
  const seen = new Set<string>();
  for (const player of [...getAllPlayers(), ...(params.extras ?? [])]) {
    if (seen.has(player.id) || alreadyRetired.has(player.id)) continue;
    seen.add(player.id);
    const age = calculateAge(player.documented.birthDate, endDate);
    if (age === undefined) continue;
    const chance = retirementChance(age);
    if (chance <= 0) continue;
    const roll = hashString(`${params.save.careerSeed}:${season}:${player.id}:retire`) % 100;
    if (roll >= chance) continue;
    const clubId = getPlayerClubId(player, playerClubs);
    retired.push({
      playerId: player.id,
      name: player.documented.name,
      age,
      season,
      clubId,
      ability:
        Math.round(effectivePlayerAbility(player, params.development) * 10) / 10,
    });
    playerClubs[player.id] = null;
  }
  return { retired, playerClubs };
}

/**
 * Create a young replacement for each retired player of an AI club in a
 * playable league. The user's club is skipped: it signs free agents and
 * promotes Primavera players.
 */
export function generateRegensForRetirements(params: {
  save: LocalCareerSave;
  season: number;
  retired: readonly RetiredPlayer[];
  playerClubs: PlayerClubOverrides;
  development?: PlayerDevelopment;
}): { regens: GeneratedRegen[]; playerClubs: PlayerClubOverrides } {
  const season = normalizeSeason(params.season);
  const startYear = seasonStartYear(season);
  const playerClubs: PlayerClubOverrides = { ...params.playerClubs };
  const retiredByClub = new Map<string, number>();
  for (const entry of params.retired) {
    if (!entry.clubId || entry.clubId === params.save.clubId) continue;
    const leagueId = getClub(entry.clubId)?.documented.leagueId;
    if (!leagueId || !PLAYABLE_LEAGUE_IDS.includes(leagueId)) continue;
    retiredByClub.set(entry.clubId, (retiredByClub.get(entry.clubId) ?? 0) + 1);
  }
  const regens: GeneratedRegen[] = [];
  for (const [clubId, count] of retiredByClub) {
    const squad = getSquadForClub(clubId, playerClubs, params.development);
    const keeperCount = squad.filter(
      (player) => player.documented.positionGroup === "GK",
    ).length;
    const groups: PositionGroup[] = [];
    const total = Math.max(1, Math.min(3, count));
    for (let index = 0; index < total; index += 1) {
      groups.push(REGEN_GROUP_CYCLE[(hashString(`${clubId}:${season}`) + index) % REGEN_GROUP_CYCLE.length]);
    }
    if (keeperCount < 2) groups[0] = "GK";
    groups.forEach((group, index) => {
      const seed = `${params.save.careerSeed}:${season}:regen:${clubId}:${index}`;
      const hash = hashString(seed);
      const id = `regen:${hash.toString(36)}:${index}`;
      const role = pick(seed, 1, ROLES_BY_GROUP[group]);
      const first = pick(seed, 2, FIRST_NAMES);
      const last = pick(seed, 3, LAST_NAMES);
      const age = 18 + (hash % 3);
      const month = 1 + (hashString(`${seed}:m`) % 12);
      const day = 1 + (hashString(`${seed}:d`) % 27);
      const birthDate = `${startYear - age}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const nationalityCode =
        hashString(`${seed}:nat`) % 100 < 75 ? "ITA" : pick(seed, 4, FOREIGN_CODES);
      const ability =
        Math.round(clamp(7 + (hashString(`${seed}:ab`) % 5), 1, 20) * 10) / 10;
      const potential = Math.min(
        20,
        ability + 3 + (hashString(`${seed}:po`) % 6),
      );
      regens.push({
        id,
        clubId,
        name: `${first} ${last}`,
        birthDate,
        nationalityCode,
        positionGroup: group,
        role,
        ability,
        potential,
        seasonJoined: season,
      });
    });
  }
  if (regens.length > 0) {
    registerExtraPlayers(
      regens.map((regen) => generatedPlayerRecord(regen, "heuristic-regen-v1")),
    );
    for (const regen of regens) {
      playerClubs[regen.id] = regen.clubId;
    }
  }
  return { regens, playerClubs };
}
