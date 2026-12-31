/**
 * Club personalization chosen by the manager: kit colours, shirt pattern,
 * main sponsor and stadium name. Stored in the career save and applied to the
 * user's club only.
 */
import type { ClubRecord } from "../data/schema";
import { getClub } from "./dataset";
import type { LocalCareerSave } from "./storage";

export const KIT_PATTERNS = ["plain", "stripes", "hoops", "sash"] as const;
export type KitPattern = (typeof KIT_PATTERNS)[number];

export const KIT_PATTERN_LABELS: Record<KitPattern, string> = {
  plain: "Tinta unita",
  stripes: "Strisce verticali",
  hoops: "Fasce orizzontali",
  sash: "Fascia diagonale",
};

export interface KitCustomization {
  /** Shirt main colour (#rrggbb). */
  primary: string;
  /** Shirt stripe/band colour (#rrggbb). */
  secondary: string;
  pattern: KitPattern;
}

export interface ClubCustomization {
  /** Club the customization belongs to. */
  clubId: string;
  kit: KitCustomization;
  sponsor: string;
  stadium: string;
}

export const SPONSOR_MAX_LENGTH = 22;
export const STADIUM_MAX_LENGTH = 36;

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export function sanitizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return HEX_COLOR.test(trimmed) ? trimmed.toLowerCase() : fallback;
}

export function normalizeKitPattern(value: unknown): KitPattern {
  return typeof value === "string" &&
    (KIT_PATTERNS as readonly string[]).includes(value)
    ? (value as KitPattern)
    : "plain";
}

export function sanitizeCustomText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, maxLength);
}

/** Original colours, empty sponsor and documented stadium of a club. */
export function defaultCustomizationForClub(clubId: string): ClubCustomization {
  const club = getClub(clubId);
  return {
    clubId,
    kit: {
      primary: sanitizeHexColor(club?.documented.primaryColor, "#2c5122"),
      secondary: sanitizeHexColor(club?.documented.secondaryColor, "#f4f4ec"),
      pattern: "plain",
    },
    sponsor: "",
    stadium: club?.documented.stadium ?? "",
  };
}

/** Clean a customization sent by the editor and fill missing values. */
export function normalizeCustomization(
  clubId: string,
  input: Partial<ClubCustomization> | undefined,
): ClubCustomization {
  const defaults = defaultCustomizationForClub(clubId);
  const rawKit =
    input && typeof input.kit === "object" && input.kit !== null
      ? input.kit
      : undefined;
  return {
    clubId,
    kit: {
      primary: sanitizeHexColor(rawKit?.primary, defaults.kit.primary),
      secondary: sanitizeHexColor(rawKit?.secondary, defaults.kit.secondary),
      pattern: normalizeKitPattern(rawKit?.pattern),
    },
    sponsor: sanitizeCustomText(input?.sponsor, SPONSOR_MAX_LENGTH),
    stadium:
      sanitizeCustomText(input?.stadium, STADIUM_MAX_LENGTH) ||
      defaults.stadium,
  };
}

/** Fill the customization field for older saves; reset it after a club change. */
export function ensureCustomization(save: LocalCareerSave): LocalCareerSave {
  const raw = (save as Partial<LocalCareerSave>).customization;
  if (!raw || typeof raw !== "object" || raw.clubId !== save.clubId) {
    return { ...save, customization: defaultCustomizationForClub(save.clubId) };
  }
  return { ...save, customization: normalizeCustomization(save.clubId, raw) };
}

/** Effective customization of a save, also for saves not normalized yet. */
export function customizationOf(save: LocalCareerSave): ClubCustomization {
  const raw = save.customization;
  if (!raw || raw.clubId !== save.clubId) {
    return defaultCustomizationForClub(save.clubId);
  }
  return normalizeCustomization(save.clubId, raw);
}

/** Club record with the manager's kit colours and stadium applied. */
export function customizedClub(
  save: LocalCareerSave,
  clubId: string,
): ClubRecord | undefined {
  const club = getClub(clubId);
  if (!club) return undefined;
  if (clubId !== save.clubId) return club;
  const custom = customizationOf(save);
  return {
    ...club,
    documented: {
      ...club.documented,
      primaryColor: custom.kit.primary,
      secondaryColor: custom.kit.secondary,
      stadium: custom.stadium || club.documented.stadium,
    },
  };
}
