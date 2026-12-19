import { HIDDEN_KEYS } from "../engine/attributes";
import { ATTRIBUTE_KEYS } from "../engine/types";
import type {
  AttributeKey,
  Attributes,
  HiddenAttributeKey,
  HiddenAttributes,
  PlayerRole,
} from "../engine/types";
import { CsvParseError, parseCsv } from "./csv";
import {
  ATTRIBUTE_CSV_COLUMN,
  CLUB_CSV_COLUMNS,
  CLUB_DOCUMENTED_FIELDS,
  CLUB_ESTIMATED_FIELDS,
  DATA_SCHEMA_VERSION,
  DEFAULT_FIELD_POLICY,
  DOCUMENTED_POSITION_CODES,
  FIELD_ENTITIES,
  FIELD_STATUSES,
  FOOT_VALUES,
  HIDDEN_CSV_COLUMN,
  PLAYER_CSV_COLUMNS,
  PLAYER_DOCUMENTED_FIELDS,
  PLAYER_ESTIMATED_FIELDS,
  PLAYER_ROLES,
  POSITION_GROUPS,
  positionGroupForPositions,
  type ClubDocumented,
  type ClubEstimated,
  type ClubRecord,
  type CompetitionInfo,
  type DatasetLicenseInfo,
  type DatasetManifest,
  type DatasetSource,
  type DocumentedPositionCode,
  type FieldEntity,
  type FieldPolicyEntry,
  type FieldStatus,
  type FootballDataset,
  type Foot,
  type LicenseInfo,
  type PlayerDocumented,
  type PlayerEstimated,
  type PlayerRecord,
  type PositionGroup,
  type PreviousSeasonRecord,
} from "./schema";

export type ImportSeverity = "error" | "warning";

export interface ImportIssue {
  severity: ImportSeverity;
  code: string;
  path: string;
  message: string;
}

export class DatasetImportError extends Error {
  readonly issues: ImportIssue[];

  constructor(issues: ImportIssue[]) {
    const errors = issues.filter((issue) => issue.severity === "error");
    const first = errors[0];
    super(
      `Dataset import failed with ${errors.length} error(s)` +
        (first ? `: ${first.code} at ${first.path} (${first.message})` : ""),
    );
    this.name = "DatasetImportError";
    this.issues = issues;
  }
}

export type DatasetInputFormat = "json" | "csv";

export interface DatasetFileInput {
  format: DatasetInputFormat;
  content: string;
}

export interface DatasetImportInput {
  /** Dataset manifest as JSON text. */
  manifest: string;
  clubs: DatasetFileInput;
  players: DatasetFileInput;
}

export interface DatasetImportResult {
  dataset: FootballDataset;
  warnings: ImportIssue[];
}

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const HEX_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const NATIONALITY_PATTERN = /^[A-Z]{3}$/;
const ABBREVIATION_PATTERN = /^[A-Z0-9]{3}$/;
const URL_PATTERN = /^https?:\/\/\S+$/;
const LICENSE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9.-]*$/;
const REVISION_PATTERN = /^\d+$/;
const METHOD_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

const MANIFEST_KEYS = [
  "schemaVersion",
  "datasetId",
  "name",
  "season",
  "competition",
  "snapshotDate",
  "licenses",
  "datasetLicense",
  "fieldPolicy",
  "sources",
  "notes",
] as const;
const COMPETITION_KEYS = ["id", "name", "countryCode", "teamCount", "format"] as const;
const LICENSE_KEYS = ["id", "name", "url", "attributionRequired", "shareAlike"] as const;
const DATASET_LICENSE_KEYS = ["id", "name", "url", "attribution"] as const;
const FIELD_POLICY_KEYS = ["entity", "status", "fields"] as const;
const SOURCE_KEYS = [
  "id",
  "title",
  "publisher",
  "url",
  "language",
  "licenseId",
  "licenseUrl",
  "retrievedAt",
  "revisionId",
  "revisionTimestamp",
  "usedFor",
] as const;
const CLUB_KEYS = ["id", "documented", "estimated", "sourceIds"] as const;
const PREVIOUS_SEASON_KEYS = ["competitionId", "position", "promoted"] as const;
const PLAYER_KEYS = ["id", "clubId", "documented", "estimated", "sourceIds"] as const;

interface ImportContext {
  issues: ImportIssue[];
}

function addIssue(
  ctx: ImportContext,
  severity: ImportSeverity,
  code: string,
  path: string,
  message: string,
): void {
  ctx.issues.push({ severity, code, path, message });
}

function fail(ctx: ImportContext, code: string, path: string, message: string): void {
  addIssue(ctx, "error", code, path, message);
}

function warn(ctx: ImportContext, code: string, path: string, message: string): void {
  addIssue(ctx, "warning", code, path, message);
}

function hasErrors(ctx: ImportContext): boolean {
  return ctx.issues.some((issue) => issue.severity === "error");
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fieldPath(path: string, key: string): string {
  return `${path}.${key}`;
}

function checkKeys(
  ctx: ImportContext,
  obj: Record<string, unknown>,
  allowed: readonly string[],
  path: string,
): void {
  for (const key of Object.keys(obj)) {
    if (!allowed.includes(key)) {
      fail(ctx, "unexpected-field", fieldPath(path, key), `Unknown field "${key}"`);
    }
  }
}

function asObject(
  ctx: ImportContext,
  value: unknown,
  path: string,
  allowedKeys?: readonly string[],
): Record<string, unknown> {
  if (!isPlainObject(value)) {
    fail(ctx, "expected-object", path, "Expected an object");
    return {};
  }
  if (allowedKeys) checkKeys(ctx, value, allowedKeys, path);
  return value;
}

function readNestedObject(
  ctx: ImportContext,
  obj: Record<string, unknown>,
  key: string,
  path: string,
  allowedKeys?: readonly string[],
): Record<string, unknown> {
  const pathForKey = fieldPath(path, key);
  if (!(key in obj)) {
    fail(ctx, "missing-field", pathForKey, `Missing required field "${key}"`);
    return {};
  }
  return asObject(ctx, obj[key], pathForKey, allowedKeys);
}

function readArrayField(
  ctx: ImportContext,
  obj: Record<string, unknown>,
  key: string,
  path: string,
  options: { minItems?: number } = {},
): unknown[] {
  const pathForKey = fieldPath(path, key);
  if (!(key in obj)) {
    fail(ctx, "missing-field", pathForKey, `Missing required field "${key}"`);
    return [];
  }
  const value = obj[key];
  if (!Array.isArray(value)) {
    fail(ctx, "expected-array", pathForKey, `Field "${key}" must be an array`);
    return [];
  }
  if (options.minItems !== undefined && value.length < options.minItems) {
    fail(
      ctx,
      "too-few-items",
      pathForKey,
      `Field "${key}" must contain at least ${options.minItems} item(s)`,
    );
  }
  return value;
}

function readString(
  ctx: ImportContext,
  obj: Record<string, unknown>,
  key: string,
  path: string,
  options: { minLength?: number; pattern?: RegExp } = {},
): string {
  const pathForKey = fieldPath(path, key);
  if (!(key in obj)) {
    fail(ctx, "missing-field", pathForKey, `Missing required field "${key}"`);
    return "";
  }
  const value = obj[key];
  if (typeof value !== "string") {
    fail(ctx, "expected-string", pathForKey, `Field "${key}" must be a string`);
    return "";
  }
  if (options.minLength !== undefined && value.trim().length < options.minLength) {
    fail(
      ctx,
      "invalid-value",
      pathForKey,
      `Field "${key}" must have at least ${options.minLength} character(s)`,
    );
  }
  if (options.pattern && !options.pattern.test(value)) {
    fail(ctx, "invalid-value", pathForKey, `Field "${key}" has an invalid format`);
  }
  return value;
}

function readOptionalString(
  ctx: ImportContext,
  obj: Record<string, unknown>,
  key: string,
  path: string,
  options: { pattern?: RegExp } = {},
): string | undefined {
  if (!(key in obj)) return undefined;
  const value = obj[key];
  const pathForKey = fieldPath(path, key);
  if (typeof value !== "string") {
    fail(ctx, "expected-string", pathForKey, `Field "${key}" must be a string when present`);
    return undefined;
  }
  if (value.trim().length === 0) {
    fail(ctx, "invalid-value", pathForKey, `Field "${key}" must not be empty when present`);
    return undefined;
  }
  if (options.pattern && !options.pattern.test(value)) {
    fail(ctx, "invalid-value", pathForKey, `Field "${key}" has an invalid format`);
  }
  return value;
}

function readNullableString(
  ctx: ImportContext,
  obj: Record<string, unknown>,
  key: string,
  path: string,
): string | null {
  const pathForKey = fieldPath(path, key);
  if (!(key in obj)) {
    fail(ctx, "missing-field", pathForKey, `Missing required field "${key}"`);
    return null;
  }
  const value = obj[key];
  if (value === null) return null;
  if (typeof value !== "string") {
    fail(ctx, "expected-string-or-null", pathForKey, `Field "${key}" must be a string or null`);
    return null;
  }
  return value;
}

function readNumber(
  ctx: ImportContext,
  obj: Record<string, unknown>,
  key: string,
  path: string,
  options: { min?: number; max?: number; integer?: boolean } = {},
): number {
  const pathForKey = fieldPath(path, key);
  if (!(key in obj)) {
    fail(ctx, "missing-field", pathForKey, `Missing required field "${key}"`);
    return options.min ?? 0;
  }
  const value = obj[key];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    fail(ctx, "expected-number", pathForKey, `Field "${key}" must be a finite number`);
    return options.min ?? 0;
  }
  if (options.integer && !Number.isInteger(value)) {
    fail(ctx, "expected-integer", pathForKey, `Field "${key}" must be an integer`);
  }
  if (
    (options.min !== undefined && value < options.min) ||
    (options.max !== undefined && value > options.max)
  ) {
    fail(
      ctx,
      "out-of-range",
      pathForKey,
      `Field "${key}" must be between ${options.min ?? "-inf"} and ${options.max ?? "inf"}`,
    );
  }
  return value;
}

function readNullableNumber(
  ctx: ImportContext,
  obj: Record<string, unknown>,
  key: string,
  path: string,
  options: { min?: number; max?: number; integer?: boolean } = {},
): number | null {
  const pathForKey = fieldPath(path, key);
  if (!(key in obj)) {
    fail(ctx, "missing-field", pathForKey, `Missing required field "${key}"`);
    return null;
  }
  if (obj[key] === null) return null;
  return readNumber(ctx, obj, key, path, options);
}

function readBoolean(
  ctx: ImportContext,
  obj: Record<string, unknown>,
  key: string,
  path: string,
): boolean {
  const pathForKey = fieldPath(path, key);
  if (!(key in obj)) {
    fail(ctx, "missing-field", pathForKey, `Missing required field "${key}"`);
    return false;
  }
  const value = obj[key];
  if (typeof value !== "boolean") {
    fail(ctx, "expected-boolean", pathForKey, `Field "${key}" must be true or false`);
    return false;
  }
  return value;
}

function readEnum<T extends string>(
  ctx: ImportContext,
  obj: Record<string, unknown>,
  key: string,
  path: string,
  allowed: readonly T[],
): T {
  const pathForKey = fieldPath(path, key);
  if (!(key in obj)) {
    fail(ctx, "missing-field", pathForKey, `Missing required field "${key}"`);
    return allowed[0];
  }
  const value = obj[key];
  if (typeof value !== "string" || !(allowed as readonly string[]).includes(value)) {
    fail(
      ctx,
      "invalid-enum",
      pathForKey,
      `Field "${key}" must be one of: ${allowed.join(", ")}`,
    );
    return allowed[0];
  }
  return value as T;
}

function readNullableEnum<T extends string>(
  ctx: ImportContext,
  obj: Record<string, unknown>,
  key: string,
  path: string,
  allowed: readonly T[],
): T | null {
  const pathForKey = fieldPath(path, key);
  if (!(key in obj)) {
    fail(ctx, "missing-field", pathForKey, `Missing required field "${key}"`);
    return null;
  }
  const value = obj[key];
  if (value === null) return null;
  if (typeof value !== "string" || !(allowed as readonly string[]).includes(value)) {
    fail(
      ctx,
      "invalid-enum",
      pathForKey,
      `Field "${key}" must be null or one of: ${allowed.join(", ")}`,
    );
    return null;
  }
  return value as T;
}

function readStringArray(
  ctx: ImportContext,
  obj: Record<string, unknown>,
  key: string,
  path: string,
  options: { minItems?: number; unique?: boolean; pattern?: RegExp } = {},
): string[] {
  const pathForKey = fieldPath(path, key);
  if (!(key in obj)) {
    fail(ctx, "missing-field", pathForKey, `Missing required field "${key}"`);
    return [];
  }
  const value = obj[key];
  if (!Array.isArray(value)) {
    fail(ctx, "expected-array", pathForKey, `Field "${key}" must be an array`);
    return [];
  }
  if (options.minItems !== undefined && value.length < options.minItems) {
    fail(
      ctx,
      "too-few-items",
      pathForKey,
      `Field "${key}" must contain at least ${options.minItems} item(s)`,
    );
  }
  const result: string[] = [];
  value.forEach((item, index) => {
    const itemPath = `${pathForKey}[${index}]`;
    if (typeof item !== "string" || item.length === 0) {
      fail(ctx, "expected-string", itemPath, "Array items must be non-empty strings");
      return;
    }
    if (options.pattern && !options.pattern.test(item)) {
      fail(ctx, "invalid-value", itemPath, "Array item has an invalid format");
    }
    if (result.includes(item)) {
      if (options.unique) {
        fail(ctx, "duplicate-value", itemPath, `Duplicate value "${item}"`);
      }
      return;
    }
    result.push(item);
  });
  return result;
}

function readEnumArray<T extends string>(
  ctx: ImportContext,
  obj: Record<string, unknown>,
  key: string,
  path: string,
  allowed: readonly T[],
  options: { minItems?: number; unique?: boolean } = {},
): T[] {
  const pathForKey = fieldPath(path, key);
  if (!(key in obj)) {
    fail(ctx, "missing-field", pathForKey, `Missing required field "${key}"`);
    return [];
  }
  const value = obj[key];
  if (!Array.isArray(value)) {
    fail(ctx, "expected-array", pathForKey, `Field "${key}" must be an array`);
    return [];
  }
  if (options.minItems !== undefined && value.length < options.minItems) {
    fail(
      ctx,
      "too-few-items",
      pathForKey,
      `Field "${key}" must contain at least ${options.minItems} item(s)`,
    );
  }
  const result: T[] = [];
  value.forEach((item, index) => {
    const itemPath = `${pathForKey}[${index}]`;
    if (typeof item !== "string" || !(allowed as readonly string[]).includes(item)) {
      fail(ctx, "invalid-enum", itemPath, `Expected one of: ${allowed.join(", ")}`);
      return;
    }
    if (result.includes(item as T)) {
      if (options.unique) {
        fail(ctx, "duplicate-value", itemPath, `Duplicate value "${item}"`);
      }
      return;
    }
    result.push(item as T);
  });
  return result;
}

function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function readDate(
  ctx: ImportContext,
  obj: Record<string, unknown>,
  key: string,
  path: string,
): string {
  const value = readString(ctx, obj, key, path, { pattern: ISO_DATE_PATTERN });
  if (value.length > 0 && !isValidIsoDate(value)) {
    fail(ctx, "invalid-date", fieldPath(path, key), `Field "${key}" is not a valid calendar date`);
  }
  return value;
}

// ---------------------------------------------------------------------------
// Manifest
// ---------------------------------------------------------------------------

function parseLicense(ctx: ImportContext, raw: unknown, path: string): LicenseInfo {
  const obj = asObject(ctx, raw, path, LICENSE_KEYS);
  return {
    id: readString(ctx, obj, "id", path, { pattern: LICENSE_ID_PATTERN }),
    name: readString(ctx, obj, "name", path, { minLength: 1 }),
    url: readString(ctx, obj, "url", path, { pattern: URL_PATTERN }),
    attributionRequired: readBoolean(ctx, obj, "attributionRequired", path),
    shareAlike: readBoolean(ctx, obj, "shareAlike", path),
  };
}

function parseSource(
  ctx: ImportContext,
  raw: unknown,
  path: string,
  licensesById: Map<string, LicenseInfo>,
): DatasetSource {
  const obj = asObject(ctx, raw, path, SOURCE_KEYS);
  const source: DatasetSource = {
    id: readString(ctx, obj, "id", path, { pattern: SLUG_PATTERN }),
    title: readString(ctx, obj, "title", path, { minLength: 1 }),
    publisher: readString(ctx, obj, "publisher", path, { minLength: 1 }),
    url: readString(ctx, obj, "url", path, { pattern: URL_PATTERN }),
    licenseId: readString(ctx, obj, "licenseId", path, { minLength: 1 }),
    licenseUrl: readString(ctx, obj, "licenseUrl", path, { pattern: URL_PATTERN }),
    retrievedAt: readDate(ctx, obj, "retrievedAt", path),
    usedFor: readStringArray(ctx, obj, "usedFor", path, { minItems: 1, unique: true }),
  };
  const language = readOptionalString(ctx, obj, "language", path);
  if (language !== undefined) source.language = language;
  const revisionId = readOptionalString(ctx, obj, "revisionId", path, {
    pattern: REVISION_PATTERN,
  });
  if (revisionId !== undefined) source.revisionId = revisionId;
  const revisionTimestamp = readOptionalString(ctx, obj, "revisionTimestamp", path);
  if (revisionTimestamp !== undefined) source.revisionTimestamp = revisionTimestamp;

  const license = licensesById.get(source.licenseId);
  if (!license) {
    fail(
      ctx,
      "unknown-license",
      fieldPath(path, "licenseId"),
      `Source "${source.id}" references unknown license "${source.licenseId}"`,
    );
  } else if (source.licenseUrl !== license.url) {
    fail(
      ctx,
      "license-url-mismatch",
      fieldPath(path, "licenseUrl"),
      `Source "${source.id}" must use the license URL "${license.url}"`,
    );
  }
  return source;
}

function parseFieldPolicyEntry(
  ctx: ImportContext,
  raw: unknown,
  path: string,
): FieldPolicyEntry {
  const obj = asObject(ctx, raw, path, FIELD_POLICY_KEYS);
  return {
    entity: readEnum<FieldEntity>(ctx, obj, "entity", path, FIELD_ENTITIES),
    status: readEnum<FieldStatus>(ctx, obj, "status", path, FIELD_STATUSES),
    fields: readStringArray(ctx, obj, "fields", path, { minItems: 1, unique: true }),
  };
}

function validateFieldPolicy(ctx: ImportContext, policy: FieldPolicyEntry[]): void {
  const seen = new Set<string>();
  policy.forEach((entry, index) => {
    const key = `${entry.entity}:${entry.status}`;
    const path = `manifest.fieldPolicy[${index}]`;
    if (seen.has(key)) {
      fail(ctx, "field-policy-duplicate", path, `Duplicate field policy for ${key}`);
    }
    seen.add(key);
    const expected = DEFAULT_FIELD_POLICY.find(
      (candidate) => candidate.entity === entry.entity && candidate.status === entry.status,
    );
    if (!expected) {
      fail(ctx, "field-policy-mismatch", path, `Unknown field policy group ${key}`);
      return;
    }
    const expectedFields = [...expected.fields].sort().join(",");
    const actualFields = [...entry.fields].sort().join(",");
    if (expectedFields !== actualFields) {
      fail(
        ctx,
        "field-policy-mismatch",
        fieldPath(path, "fields"),
        `Fields for ${key} must be exactly: ${expected.fields.join(", ")}`,
      );
    }
  });
  for (const expected of DEFAULT_FIELD_POLICY) {
    const key = `${expected.entity}:${expected.status}`;
    if (!seen.has(key)) {
      fail(ctx, "field-policy-mismatch", "manifest.fieldPolicy", `Missing field policy for ${key}`);
    }
  }
}

function parseManifest(ctx: ImportContext, raw: unknown): DatasetManifest {
  const obj = asObject(ctx, raw, "manifest", MANIFEST_KEYS);

  const schemaVersion = readNumber(ctx, obj, "schemaVersion", "manifest", {
    integer: true,
    min: DATA_SCHEMA_VERSION,
    max: DATA_SCHEMA_VERSION,
  });

  const competitionObj = readNestedObject(ctx, obj, "competition", "manifest", COMPETITION_KEYS);
  const competition: CompetitionInfo = {
    id: readString(ctx, competitionObj, "id", "manifest.competition", { pattern: SLUG_PATTERN }),
    name: readString(ctx, competitionObj, "name", "manifest.competition", { minLength: 1 }),
    countryCode: readString(ctx, competitionObj, "countryCode", "manifest.competition", {
      pattern: /^[A-Z]{2}$/,
    }),
    teamCount: readNumber(ctx, competitionObj, "teamCount", "manifest.competition", {
      integer: true,
      min: 2,
      max: 64,
    }),
    format: readString(ctx, competitionObj, "format", "manifest.competition", { minLength: 1 }),
  };

  const licenseItems = readArrayField(ctx, obj, "licenses", "manifest", { minItems: 1 });
  const licenses = licenseItems.map((item, index) =>
    parseLicense(ctx, item, `manifest.licenses[${index}]`),
  );
  const licensesById = new Map<string, LicenseInfo>();
  licenses.forEach((license, index) => {
    if (licensesById.has(license.id)) {
      fail(
        ctx,
        "duplicate-id",
        `manifest.licenses[${index}].id`,
        `Duplicate license id "${license.id}"`,
      );
    }
    licensesById.set(license.id, license);
  });

  const datasetLicenseObj = readNestedObject(
    ctx,
    obj,
    "datasetLicense",
    "manifest",
    DATASET_LICENSE_KEYS,
  );
  const datasetLicense: DatasetLicenseInfo = {
    id: readString(ctx, datasetLicenseObj, "id", "manifest.datasetLicense", {
      pattern: LICENSE_ID_PATTERN,
    }),
    name: readString(ctx, datasetLicenseObj, "name", "manifest.datasetLicense", { minLength: 1 }),
    url: readString(ctx, datasetLicenseObj, "url", "manifest.datasetLicense", {
      pattern: URL_PATTERN,
    }),
    attribution: readString(ctx, datasetLicenseObj, "attribution", "manifest.datasetLicense", {
      minLength: 1,
    }),
  };
  const datasetLicenseInfo = licensesById.get(datasetLicense.id);
  if (!datasetLicenseInfo) {
    fail(
      ctx,
      "unknown-license",
      "manifest.datasetLicense.id",
      `Dataset license "${datasetLicense.id}" is not in manifest.licenses`,
    );
  } else if (datasetLicense.url !== datasetLicenseInfo.url) {
    fail(
      ctx,
      "license-url-mismatch",
      "manifest.datasetLicense.url",
      `Dataset license URL must match "${datasetLicenseInfo.url}"`,
    );
  }

  const fieldPolicyItems = readArrayField(ctx, obj, "fieldPolicy", "manifest", { minItems: 4 });
  const fieldPolicy = fieldPolicyItems.map((item, index) =>
    parseFieldPolicyEntry(ctx, item, `manifest.fieldPolicy[${index}]`),
  );
  validateFieldPolicy(ctx, fieldPolicy);

  const sourceItems = readArrayField(ctx, obj, "sources", "manifest", { minItems: 1 });
  const sources = sourceItems.map((item, index) =>
    parseSource(ctx, item, `manifest.sources[${index}]`, licensesById),
  );
  const sourceIdSet = new Set<string>();
  sources.forEach((source, index) => {
    if (sourceIdSet.has(source.id)) {
      fail(
        ctx,
        "duplicate-id",
        `manifest.sources[${index}].id`,
        `Duplicate source id "${source.id}"`,
      );
    }
    sourceIdSet.add(source.id);
  });

  const notes = readStringArray(ctx, obj, "notes", "manifest", { unique: false });

  return {
    schemaVersion,
    datasetId: readString(ctx, obj, "datasetId", "manifest", { pattern: SLUG_PATTERN }),
    name: readString(ctx, obj, "name", "manifest", { minLength: 1 }),
    season: readString(ctx, obj, "season", "manifest", { minLength: 1 }),
    competition,
    snapshotDate: readDate(ctx, obj, "snapshotDate", "manifest"),
    licenses,
    datasetLicense,
    fieldPolicy,
    sources,
    notes,
  };
}

// ---------------------------------------------------------------------------
// Clubs
// ---------------------------------------------------------------------------

function parsePreviousSeason(
  ctx: ImportContext,
  documented: Record<string, unknown>,
  path: string,
): PreviousSeasonRecord {
  const previousPath = fieldPath(path, "previousSeason");
  const obj = readNestedObject(ctx, documented, "previousSeason", path, PREVIOUS_SEASON_KEYS);
  return {
    competitionId: readString(ctx, obj, "competitionId", previousPath, { minLength: 1 }),
    position: readNumber(ctx, obj, "position", previousPath, {
      integer: true,
      min: 1,
      max: 20,
    }),
    promoted: readBoolean(ctx, obj, "promoted", previousPath),
  };
}

function parseClub(ctx: ImportContext, raw: unknown, path: string): ClubRecord {
  const obj = asObject(ctx, raw, path, CLUB_KEYS);
  const documentedPath = fieldPath(path, "documented");
  const documentedObj = readNestedObject(ctx, obj, "documented", path, CLUB_DOCUMENTED_FIELDS);
  const documented: ClubDocumented = {
    name: readString(ctx, documentedObj, "name", documentedPath, { minLength: 1 }),
    officialName: readString(ctx, documentedObj, "officialName", documentedPath, { minLength: 1 }),
    abbreviation: readString(ctx, documentedObj, "abbreviation", documentedPath, {
      pattern: ABBREVIATION_PATTERN,
    }),
    countryCode: readString(ctx, documentedObj, "countryCode", documentedPath, {
      pattern: /^[A-Z]{2}$/,
    }),
    city: readString(ctx, documentedObj, "city", documentedPath, { minLength: 1 }),
    region: readString(ctx, documentedObj, "region", documentedPath, { minLength: 1 }),
    stadium: readString(ctx, documentedObj, "stadium", documentedPath, { minLength: 1 }),
    stadiumCapacity: readNumber(ctx, documentedObj, "stadiumCapacity", documentedPath, {
      integer: true,
      min: 500,
      max: 200000,
    }),
    foundedYear: readNumber(ctx, documentedObj, "foundedYear", documentedPath, {
      integer: true,
      min: 1850,
      max: 2026,
    }),
    primaryColor: readString(ctx, documentedObj, "primaryColor", documentedPath, {
      pattern: HEX_COLOR_PATTERN,
    }),
    secondaryColor: readString(ctx, documentedObj, "secondaryColor", documentedPath, {
      pattern: HEX_COLOR_PATTERN,
    }),
    manager: readString(ctx, documentedObj, "manager", documentedPath, { minLength: 2 }),
    leagueId: readString(ctx, documentedObj, "leagueId", documentedPath, { minLength: 1 }),
    season: readString(ctx, documentedObj, "season", documentedPath, { minLength: 1 }),
    previousSeason: parsePreviousSeason(ctx, documentedObj, documentedPath),
  };

  // Normalise colours to uppercase so JSON/CSV comparisons are stable.
  documented.primaryColor = documented.primaryColor.toUpperCase();
  documented.secondaryColor = documented.secondaryColor.toUpperCase();

  const estimatedPath = fieldPath(path, "estimated");
  const estimatedObj = readNestedObject(ctx, obj, "estimated", path, CLUB_ESTIMATED_FIELDS);
  const estimated: ClubEstimated = {
    reputation: readNumber(ctx, estimatedObj, "reputation", estimatedPath, {
      integer: true,
      min: 1,
      max: 20,
    }),
    squadStrength: readNumber(ctx, estimatedObj, "squadStrength", estimatedPath, {
      min: 1,
      max: 20,
    }),
    method: readString(ctx, estimatedObj, "method", estimatedPath, { pattern: METHOD_PATTERN }),
  };

  return {
    id: readString(ctx, obj, "id", path, { pattern: SLUG_PATTERN }),
    documented,
    estimated,
    sourceIds: readStringArray(ctx, obj, "sourceIds", path, {
      minItems: 1,
      unique: true,
      pattern: SLUG_PATTERN,
    }),
  };
}

// ---------------------------------------------------------------------------
// Players
// ---------------------------------------------------------------------------

function parsePlayer(ctx: ImportContext, raw: unknown, path: string): PlayerRecord {
  const obj = asObject(ctx, raw, path, PLAYER_KEYS);
  const documentedPath = fieldPath(path, "documented");
  const documentedObj = readNestedObject(ctx, obj, "documented", path, PLAYER_DOCUMENTED_FIELDS);
  const positions = readEnumArray<DocumentedPositionCode>(
    ctx,
    documentedObj,
    "positions",
    documentedPath,
    DOCUMENTED_POSITION_CODES,
    { minItems: 1, unique: true },
  );
  const positionGroup = readEnum<PositionGroup>(
    ctx,
    documentedObj,
    "positionGroup",
    documentedPath,
    POSITION_GROUPS,
  );
  if (positions.length > 0) {
    const derived = positionGroupForPositions(positions);
    if (derived !== positionGroup) {
      fail(
        ctx,
        "position-group-mismatch",
        fieldPath(documentedPath, "positionGroup"),
        `positionGroup "${positionGroup}" does not match documented positions (${derived})`,
      );
    }
  }
  const birthDate = readNullableString(ctx, documentedObj, "birthDate", documentedPath);
  if (birthDate !== null && !isValidIsoDate(birthDate)) {
    fail(
      ctx,
      "invalid-date",
      fieldPath(documentedPath, "birthDate"),
      "birthDate must be a valid ISO date (YYYY-MM-DD) or null",
    );
  }
  const documented: PlayerDocumented = {
    name: readString(ctx, documentedObj, "name", documentedPath, { minLength: 1 }),
    birthDate,
    nationalityCode: readString(ctx, documentedObj, "nationalityCode", documentedPath, {
      pattern: NATIONALITY_PATTERN,
    }),
    positions,
    positionGroup,
    shirtNumber: readNullableNumber(ctx, documentedObj, "shirtNumber", documentedPath, {
      integer: true,
      min: 1,
      max: 99,
    }),
    foot: readNullableEnum<Foot>(ctx, documentedObj, "foot", documentedPath, FOOT_VALUES),
  };

  const estimatedPath = fieldPath(path, "estimated");
  const estimatedObj = readNestedObject(ctx, obj, "estimated", path, PLAYER_ESTIMATED_FIELDS);
  const role = readEnum<PlayerRole>(ctx, estimatedObj, "role", estimatedPath, PLAYER_ROLES);
  const alternateRoles = readEnumArray<PlayerRole>(
    ctx,
    estimatedObj,
    "alternateRoles",
    estimatedPath,
    PLAYER_ROLES,
    { unique: true },
  );
  if (alternateRoles.includes(role)) {
    fail(
      ctx,
      "alternate-role-conflict",
      fieldPath(estimatedPath, "alternateRoles"),
      `alternateRoles must not contain the primary role "${role}"`,
    );
  }

  const attributesPath = fieldPath(estimatedPath, "attributes");
  const attributesObj = readNestedObject(ctx, estimatedObj, "attributes", estimatedPath);
  checkKeys(ctx, attributesObj, ATTRIBUTE_KEYS, attributesPath);
  const attributes = {} as Attributes;
  for (const key of ATTRIBUTE_KEYS) {
    attributes[key] = readNumber(ctx, attributesObj, key, attributesPath, {
      integer: true,
      min: 1,
      max: 20,
    });
  }

  const hiddenPath = fieldPath(estimatedPath, "hidden");
  const hiddenObj = readNestedObject(ctx, estimatedObj, "hidden", estimatedPath);
  checkKeys(ctx, hiddenObj, HIDDEN_KEYS, hiddenPath);
  const hidden = {} as HiddenAttributes;
  for (const key of HIDDEN_KEYS) {
    hidden[key] = readNumber(ctx, hiddenObj, key, hiddenPath, {
      integer: true,
      min: 1,
      max: 20,
    });
  }

  const estimated: PlayerEstimated = {
    role,
    alternateRoles,
    currentAbility: readNumber(ctx, estimatedObj, "currentAbility", estimatedPath, {
      integer: true,
      min: 1,
      max: 20,
    }),
    attributes,
    hidden,
    method: readString(ctx, estimatedObj, "method", estimatedPath, { pattern: METHOD_PATTERN }),
  };

  return {
    id: readString(ctx, obj, "id", path, { pattern: SLUG_PATTERN }),
    clubId: readString(ctx, obj, "clubId", path, { pattern: SLUG_PATTERN }),
    documented,
    estimated,
    sourceIds: readStringArray(ctx, obj, "sourceIds", path, {
      minItems: 1,
      unique: true,
      pattern: SLUG_PATTERN,
    }),
  };
}

// ---------------------------------------------------------------------------
// CSV adapters
// ---------------------------------------------------------------------------

function splitList(value: string): string[] {
  return value
    .split(";")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function parseCsvNumber(value: string): number | string {
  const trimmed = value.trim();
  if (trimmed.length === 0) return value;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : value;
}

function parseCsvNullableNumber(value: string): number | string | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : value;
}

function parseCsvBoolean(value: string): boolean | string {
  const trimmed = value.trim().toLowerCase();
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  return value;
}

function parseCsvNullableString(value: string): string | null {
  return value.trim().length === 0 ? null : value;
}

function readCsvTable(
  ctx: ImportContext,
  content: string,
  path: string,
  expectedColumns: readonly string[],
): { header: string[]; rows: string[][] } | null {
  let table: { header: string[]; rows: string[][] };
  try {
    table = parseCsv(content);
  } catch (error) {
    const message = error instanceof CsvParseError ? error.message : String(error);
    fail(ctx, "csv-parse-error", path, message);
    return null;
  }

  const seen = new Set<string>();
  let headerValid = true;
  table.header.forEach((column, index) => {
    if (seen.has(column)) {
      fail(ctx, "duplicate-column", `${path}.header[${index}]`, `Duplicate column "${column}"`);
      headerValid = false;
    }
    seen.add(column);
  });
  for (const column of expectedColumns) {
    if (!seen.has(column)) {
      fail(ctx, "missing-column", `${path}.header`, `Missing required column "${column}"`);
      headerValid = false;
    }
  }
  for (const column of table.header) {
    if (!expectedColumns.includes(column)) {
      fail(ctx, "unexpected-column", `${path}.header`, `Unknown column "${column}"`);
      headerValid = false;
    }
  }
  return headerValid ? table : null;
}

function rowToMap(header: string[], row: string[]): Record<string, string> {
  const map: Record<string, string> = {};
  header.forEach((column, index) => {
    map[column] = row[index] ?? "";
  });
  return map;
}

function parseClubsCsv(ctx: ImportContext, content: string, path: string): unknown[] | null {
  const table = readCsvTable(ctx, content, path, CLUB_CSV_COLUMNS);
  if (!table) return null;
  const records: unknown[] = [];
  table.rows.forEach((row, index) => {
    const rowPath = `${path}.row[${index + 2}]`;
    if (row.length !== table.header.length) {
      fail(
        ctx,
        "csv-column-count",
        rowPath,
        `Row has ${row.length} columns, expected ${table.header.length}`,
      );
      return;
    }
    const map = rowToMap(table.header, row);
    records.push({
      id: map.id,
      documented: {
        name: map.name,
        officialName: map.official_name,
        abbreviation: map.abbreviation,
        countryCode: map.country_code,
        city: map.city,
        region: map.region,
        stadium: map.stadium,
        stadiumCapacity: parseCsvNumber(map.stadium_capacity),
        foundedYear: parseCsvNumber(map.founded_year),
        primaryColor: map.primary_color,
        secondaryColor: map.secondary_color,
        manager: map.manager,
        leagueId: map.league_id,
        season: map.season,
        previousSeason: {
          competitionId: map.previous_competition_id,
          position: parseCsvNumber(map.previous_position),
          promoted: parseCsvBoolean(map.previous_promoted),
        },
      },
      estimated: {
        reputation: parseCsvNumber(map.est_reputation),
        squadStrength: parseCsvNumber(map.est_squad_strength),
        method: map.est_method,
      },
      sourceIds: splitList(map.source_ids),
    });
  });
  return records;
}

function parsePlayersCsv(ctx: ImportContext, content: string, path: string): unknown[] | null {
  const table = readCsvTable(ctx, content, path, PLAYER_CSV_COLUMNS);
  if (!table) return null;
  const records: unknown[] = [];
  table.rows.forEach((row, index) => {
    const rowPath = `${path}.row[${index + 2}]`;
    if (row.length !== table.header.length) {
      fail(
        ctx,
        "csv-column-count",
        rowPath,
        `Row has ${row.length} columns, expected ${table.header.length}`,
      );
      return;
    }
    const map = rowToMap(table.header, row);
    const attributes: Record<string, number | string> = {};
    for (const key of ATTRIBUTE_KEYS) {
      attributes[key] = parseCsvNumber(map[ATTRIBUTE_CSV_COLUMN[key as AttributeKey]]);
    }
    const hidden: Record<string, number | string> = {};
    for (const key of HIDDEN_KEYS) {
      hidden[key] = parseCsvNumber(map[HIDDEN_CSV_COLUMN[key as HiddenAttributeKey]]);
    }
    records.push({
      id: map.id,
      clubId: map.club_id,
      documented: {
        name: map.name,
        birthDate: parseCsvNullableString(map.birth_date),
        nationalityCode: map.nationality_code,
        positions: splitList(map.positions),
        positionGroup: map.position_group,
        shirtNumber: parseCsvNullableNumber(map.shirt_number),
        foot: parseCsvNullableString(map.foot),
      },
      estimated: {
        role: map.est_role,
        alternateRoles: splitList(map.est_alternate_roles),
        currentAbility: parseCsvNumber(map.est_current_ability),
        attributes,
        hidden,
        method: map.est_method,
      },
      sourceIds: splitList(map.source_ids),
    });
  });
  return records;
}

// ---------------------------------------------------------------------------
// JSON adapters
// ---------------------------------------------------------------------------

function parseJson(ctx: ImportContext, content: string, path: string): unknown {
  try {
    return JSON.parse(content) as unknown;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    fail(ctx, "invalid-json", path, `Invalid JSON: ${message}`);
    return undefined;
  }
}

function unwrapEntityList(
  ctx: ImportContext,
  parsed: unknown,
  entity: "clubs" | "players",
  path: string,
): unknown[] | null {
  if (Array.isArray(parsed)) return parsed;
  if (isPlainObject(parsed)) {
    for (const key of Object.keys(parsed)) {
      if (key !== entity) {
        fail(ctx, "unexpected-field", `${path}.${key}`, `Unknown top-level field "${key}"`);
      }
    }
    const list = parsed[entity];
    if (!Array.isArray(list)) {
      fail(
        ctx,
        "expected-array",
        path,
        `JSON object must contain a "${entity}" array`,
      );
      return null;
    }
    return list;
  }
  fail(ctx, "expected-array-or-object", path, `Expected an array or an object with "${entity}"`);
  return null;
}

// ---------------------------------------------------------------------------
// Cross-record validation and public API
// ---------------------------------------------------------------------------

function crossCheckDataset(
  ctx: ImportContext,
  manifest: DatasetManifest,
  clubs: ClubRecord[],
  players: PlayerRecord[],
): void {
  const sourceIds = new Set(manifest.sources.map((source) => source.id));
  const clubIndex = new Map<string, number>();
  const playersByClub = new Map<string, Array<{ player: PlayerRecord; index: number }>>();

  clubs.forEach((club, index) => {
    if (clubIndex.has(club.id)) {
      fail(ctx, "duplicate-id", `clubs[${index}].id`, `Duplicate club id "${club.id}"`);
    } else {
      clubIndex.set(club.id, index);
    }
    if (club.documented.leagueId !== manifest.competition.id) {
      fail(
        ctx,
        "competition-mismatch",
        `clubs[${index}].documented.leagueId`,
        `Club leagueId "${club.documented.leagueId}" must match manifest competition "${manifest.competition.id}"`,
      );
    }
    if (club.documented.season !== manifest.season) {
      fail(
        ctx,
        "season-mismatch",
        `clubs[${index}].documented.season`,
        `Club season "${club.documented.season}" must match manifest season "${manifest.season}"`,
      );
    }
    club.sourceIds.forEach((sourceId, sourceIndex) => {
      if (!sourceIds.has(sourceId)) {
        fail(
          ctx,
          "unknown-source",
          `clubs[${index}].sourceIds[${sourceIndex}]`,
          `Unknown source id "${sourceId}"`,
        );
      }
    });
  });

  if (clubs.length !== manifest.competition.teamCount) {
    fail(
      ctx,
      "team-count-mismatch",
      "manifest.competition.teamCount",
      `Manifest declares ${manifest.competition.teamCount} teams, but ${clubs.length} clubs were imported`,
    );
  }

  const playerIds = new Map<string, number>();
  players.forEach((player, index) => {
    if (playerIds.has(player.id)) {
      fail(ctx, "duplicate-id", `players[${index}].id`, `Duplicate player id "${player.id}"`);
    } else {
      playerIds.set(player.id, index);
    }
    if (!clubIndex.has(player.clubId)) {
      fail(
        ctx,
        "unknown-club",
        `players[${index}].clubId`,
        `Player "${player.id}" references unknown club "${player.clubId}"`,
      );
    }
    player.sourceIds.forEach((sourceId, sourceIndex) => {
      if (!sourceIds.has(sourceId)) {
        fail(
          ctx,
          "unknown-source",
          `players[${index}].sourceIds[${sourceIndex}]`,
          `Unknown source id "${sourceId}"`,
        );
      }
    });
    const list = playersByClub.get(player.clubId) ?? [];
    list.push({ player, index });
    playersByClub.set(player.clubId, list);
  });

  clubs.forEach((club, clubPosition) => {
    const squad = playersByClub.get(club.id) ?? [];
    if (squad.length < 11) {
      warn(
        ctx,
        "squad-too-small",
        `clubs[${clubPosition}]`,
        `Club "${club.id}" has only ${squad.length} player(s); at least 11 are needed for a match`,
      );
    }
    const shirtOwners = new Map<number, string>();
    for (const { player, index } of squad) {
      const shirt = player.documented.shirtNumber;
      if (shirt === null) continue;
      const owner = shirtOwners.get(shirt);
      if (owner) {
        warn(
          ctx,
          "duplicate-shirt-number",
          `players[${index}].documented.shirtNumber`,
          `Shirt number ${shirt} at club "${club.id}" is used by both ${owner} and ${player.documented.name}`,
        );
      } else {
        shirtOwners.set(shirt, player.documented.name);
      }
    }
    if (squad.length > 0) {
      const meanAbility =
        squad.reduce((sum, entry) => sum + entry.player.estimated.currentAbility, 0) /
        squad.length;
      if (Math.abs(meanAbility - club.estimated.squadStrength) > 0.15) {
        warn(
          ctx,
          "squad-strength-mismatch",
          `clubs[${clubPosition}].estimated.squadStrength`,
          `squadStrength ${club.estimated.squadStrength} differs from the mean currentAbility ${meanAbility.toFixed(2)} of club "${club.id}"`,
        );
      }
    }
  });
}

/**
 * Validate and import a dataset from JSON or CSV.
 *
 * - Manifest is always JSON.
 * - Clubs and players can independently be JSON or CSV.
 * - Returns the typed dataset when there are no errors.
 * - Throws DatasetImportError with all collected issues when any error exists.
 * - Warnings are returned for valid-but-noteworthy data (for example duplicate shirt numbers).
 */
export function importDataset(input: DatasetImportInput): DatasetImportResult {
  const ctx: ImportContext = { issues: [] };

  const manifestRaw = parseJson(ctx, input.manifest, "manifest");
  const clubsRaw =
    input.clubs.format === "json"
      ? unwrapEntityList(
          ctx,
          parseJson(ctx, input.clubs.content, "clubs"),
          "clubs",
          "clubs",
        )
      : parseClubsCsv(ctx, input.clubs.content, "clubs");
  const playersRaw =
    input.players.format === "json"
      ? unwrapEntityList(
          ctx,
          parseJson(ctx, input.players.content, "players"),
          "players",
          "players",
        )
      : parsePlayersCsv(ctx, input.players.content, "players");

  if (hasErrors(ctx) || clubsRaw === null || playersRaw === null) {
    throw new DatasetImportError(ctx.issues);
  }

  const manifest = parseManifest(ctx, manifestRaw);
  const clubs = clubsRaw.map((raw, index) => parseClub(ctx, raw, `clubs[${index}]`));
  const players = playersRaw.map((raw, index) => parsePlayer(ctx, raw, `players[${index}]`));
  crossCheckDataset(ctx, manifest, clubs, players);

  if (hasErrors(ctx)) {
    throw new DatasetImportError(ctx.issues);
  }

  return {
    dataset: { manifest, clubs, players },
    warnings: ctx.issues.filter((issue) => issue.severity === "warning"),
  };
}
