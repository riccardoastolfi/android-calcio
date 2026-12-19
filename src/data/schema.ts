import { HIDDEN_KEYS } from "../engine/attributes";
import type {
  AttributeKey,
  Attributes,
  HiddenAttributeKey,
  HiddenAttributes,
  PlayerRole,
} from "../engine/types";
import { ATTRIBUTE_KEYS } from "../engine/types";

/**
 * Data schema for real-world football datasets.
 *
 * Every club and player record has two separate blocks:
 * - `documented`: facts taken from cited external sources.
 * - `estimated`: values produced by this project (ratings, roles, attributes).
 *
 * The two blocks are never merged, so the UI and the engine can show what is a
 * sourced fact and what is an estimate.
 */

export const DATA_SCHEMA_VERSION = 1;

export const POSITION_GROUPS = ["GK", "DEF", "MID", "FWD"] as const;
export type PositionGroup = (typeof POSITION_GROUPS)[number];

/**
 * Position codes accepted in `documented.positions`.
 * Detailed codes (GK, RB, LB, ...) come from sources that list specific roles.
 * Group codes (DEF, MID, FWD) come from sources that only list a broad line.
 */
export const DOCUMENTED_POSITION_CODES = [
  "GK",
  "RB",
  "LB",
  "CB",
  "RWB",
  "LWB",
  "DM",
  "CM",
  "AM",
  "RM",
  "LM",
  "RW",
  "LW",
  "ST",
  "DEF",
  "MID",
  "FWD",
] as const;
export type DocumentedPositionCode = (typeof DOCUMENTED_POSITION_CODES)[number];

export const PLAYER_ROLES: readonly PlayerRole[] = [
  "GK",
  "RB",
  "CB",
  "LB",
  "RWB",
  "LWB",
  "DM",
  "CM",
  "AM",
  "RM",
  "LM",
  "RW",
  "LW",
  "ST",
];

export const FOOT_VALUES = ["left", "right", "both"] as const;
export type Foot = (typeof FOOT_VALUES)[number];

export const FIELD_STATUSES = ["documented", "estimated"] as const;
export type FieldStatus = (typeof FIELD_STATUSES)[number];

export const FIELD_ENTITIES = ["club", "player"] as const;
export type FieldEntity = (typeof FIELD_ENTITIES)[number];

export const CLUB_DOCUMENTED_FIELDS = [
  "name",
  "officialName",
  "abbreviation",
  "countryCode",
  "city",
  "region",
  "stadium",
  "stadiumCapacity",
  "foundedYear",
  "primaryColor",
  "secondaryColor",
  "manager",
  "leagueId",
  "season",
  "previousSeason",
] as const;

export const CLUB_ESTIMATED_FIELDS = ["reputation", "squadStrength", "method"] as const;

export const PLAYER_DOCUMENTED_FIELDS = [
  "name",
  "birthDate",
  "nationalityCode",
  "positions",
  "positionGroup",
  "shirtNumber",
  "foot",
] as const;

export const PLAYER_ESTIMATED_FIELDS = [
  "role",
  "alternateRoles",
  "currentAbility",
  "attributes",
  "hidden",
  "method",
] as const;

function toSnakeCase(value: string): string {
  return value.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

/** CSV column for a visible attribute, for example `firstTouch` -> `est_first_touch`. */
export const ATTRIBUTE_CSV_COLUMN = Object.fromEntries(
  ATTRIBUTE_KEYS.map((key) => [key, `est_${toSnakeCase(key)}`]),
) as Record<AttributeKey, string>;

/** CSV column for a hidden attribute, for example `injuryProneness` -> `est_hidden_injury_proneness`. */
export const HIDDEN_CSV_COLUMN = Object.fromEntries(
  HIDDEN_KEYS.map((key) => [key, `est_hidden_${toSnakeCase(key)}`]),
) as Record<HiddenAttributeKey, string>;

export const CLUB_CSV_COLUMNS = [
  "id",
  "name",
  "official_name",
  "abbreviation",
  "country_code",
  "city",
  "region",
  "stadium",
  "stadium_capacity",
  "founded_year",
  "primary_color",
  "secondary_color",
  "manager",
  "league_id",
  "season",
  "previous_competition_id",
  "previous_position",
  "previous_promoted",
  "est_reputation",
  "est_squad_strength",
  "est_method",
  "source_ids",
] as const;

export const PLAYER_CSV_COLUMNS: readonly string[] = [
  "id",
  "club_id",
  "name",
  "birth_date",
  "nationality_code",
  "positions",
  "position_group",
  "shirt_number",
  "foot",
  "est_role",
  "est_alternate_roles",
  "est_current_ability",
  ...ATTRIBUTE_KEYS.map((key) => ATTRIBUTE_CSV_COLUMN[key]),
  ...HIDDEN_KEYS.map((key) => HIDDEN_CSV_COLUMN[key]),
  "est_method",
  "source_ids",
];

export interface LicenseInfo {
  id: string;
  name: string;
  url: string;
  attributionRequired: boolean;
  shareAlike: boolean;
}

export interface DatasetSource {
  id: string;
  title: string;
  publisher: string;
  url: string;
  language?: string;
  licenseId: string;
  licenseUrl: string;
  retrievedAt: string;
  revisionId?: string;
  revisionTimestamp?: string;
  usedFor: string[];
}

export interface CompetitionInfo {
  id: string;
  name: string;
  countryCode: string;
  teamCount: number;
  format: string;
}

export interface FieldPolicyEntry {
  entity: FieldEntity;
  status: FieldStatus;
  fields: string[];
}

export interface DatasetLicenseInfo {
  id: string;
  name: string;
  url: string;
  attribution: string;
}

export interface DatasetManifest {
  schemaVersion: number;
  datasetId: string;
  name: string;
  season: string;
  competition: CompetitionInfo;
  snapshotDate: string;
  licenses: LicenseInfo[];
  datasetLicense: DatasetLicenseInfo;
  fieldPolicy: FieldPolicyEntry[];
  sources: DatasetSource[];
  notes: string[];
}

export interface PreviousSeasonRecord {
  competitionId: string;
  position: number;
  promoted: boolean;
}

export interface ClubDocumented {
  name: string;
  officialName: string;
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
  season: string;
  previousSeason: PreviousSeasonRecord;
}

export interface ClubEstimated {
  /** 1-20 reputation estimate used for game context. */
  reputation: number;
  /** Mean estimated currentAbility of the squad on the 1-20 scale. */
  squadStrength: number;
  method: string;
}

export interface ClubRecord {
  id: string;
  documented: ClubDocumented;
  estimated: ClubEstimated;
  sourceIds: string[];
}

export interface PlayerDocumented {
  name: string;
  /** ISO date (YYYY-MM-DD), or null when no source documents it. */
  birthDate: string | null;
  /** Three-letter FIFA-style nationality code, for example ITA, FRA, CIV. */
  nationalityCode: string;
  /** Specific roles when the source lists them, otherwise broad position codes. */
  positions: DocumentedPositionCode[];
  positionGroup: PositionGroup;
  shirtNumber: number | null;
  foot: Foot | null;
}

export interface PlayerEstimated {
  /** Concrete engine role. It is an estimate when documented.positions is group-only. */
  role: PlayerRole;
  alternateRoles: PlayerRole[];
  /** Overall current ability estimate on the 1-20 scale. */
  currentAbility: number;
  attributes: Attributes;
  hidden: HiddenAttributes;
  method: string;
}

export interface PlayerRecord {
  id: string;
  clubId: string;
  documented: PlayerDocumented;
  estimated: PlayerEstimated;
  sourceIds: string[];
}

export interface FootballDataset {
  manifest: DatasetManifest;
  clubs: ClubRecord[];
  players: PlayerRecord[];
}

export const DEFAULT_FIELD_POLICY: FieldPolicyEntry[] = [
  { entity: "club", status: "documented", fields: [...CLUB_DOCUMENTED_FIELDS] },
  { entity: "club", status: "estimated", fields: [...CLUB_ESTIMATED_FIELDS] },
  { entity: "player", status: "documented", fields: [...PLAYER_DOCUMENTED_FIELDS] },
  { entity: "player", status: "estimated", fields: [...PLAYER_ESTIMATED_FIELDS] },
];

const DEFENSIVE_CODES: readonly DocumentedPositionCode[] = [
  "RB",
  "LB",
  "CB",
  "RWB",
  "LWB",
  "DEF",
];
const MIDFIELD_CODES: readonly DocumentedPositionCode[] = [
  "DM",
  "CM",
  "AM",
  "RM",
  "LM",
  "MID",
];
const ATTACK_CODES: readonly DocumentedPositionCode[] = ["RW", "LW", "ST", "FWD"];

/** Derive the broad line from the documented position codes. */
export function positionGroupForPositions(
  positions: readonly DocumentedPositionCode[],
): PositionGroup {
  if (positions.includes("GK")) return "GK";
  if (positions.some((code) => DEFENSIVE_CODES.includes(code))) return "DEF";
  if (positions.some((code) => MIDFIELD_CODES.includes(code))) return "MID";
  if (positions.some((code) => ATTACK_CODES.includes(code))) return "FWD";
  return "FWD";
}

export function isDetailedPositionCode(code: DocumentedPositionCode): boolean {
  return code !== "DEF" && code !== "MID" && code !== "FWD";
}

export function isAttributeKey(value: string): value is AttributeKey {
  return (ATTRIBUTE_KEYS as readonly string[]).includes(value);
}

export function isHiddenAttributeKey(value: string): value is HiddenAttributeKey {
  return (HIDDEN_KEYS as readonly string[]).includes(value);
}
