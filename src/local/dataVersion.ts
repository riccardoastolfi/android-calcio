import { MARKET_SNAPSHOT_DATE } from "../data/market-2026-27/marketData";
import { DATASET_MANIFEST } from "./dataset";

/**
 * Version of the players database.
 *
 * The data ships with the app bundle. The build writes the same information to
 * `/data/players-version.json`; the "Aggiorna database" button compares that
 * online file with the bundled dates to detect a newer version.
 */
export interface DataVersionInfo {
  generatedAt?: string;
  dataset: { snapshotDate: string };
  market: { snapshotDate: string };
}

/** Version of the database bundled in this build. */
export const BUNDLED_DATA_VERSION: DataVersionInfo = {
  dataset: { snapshotDate: DATASET_MANIFEST.snapshotDate },
  market: { snapshotDate: MARKET_SNAPSHOT_DATE },
};

export const DATA_VERSION_URL = "/data/players-version.json";

/** True when the online version contains a more recent snapshot. */
export function isNewerDataVersion(
  remote: DataVersionInfo,
  local: DataVersionInfo = BUNDLED_DATA_VERSION,
): boolean {
  return (
    remote.dataset.snapshotDate > local.dataset.snapshotDate ||
    remote.market.snapshotDate > local.market.snapshotDate
  );
}

function isIsoDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/** Validate the JSON shape of `/data/players-version.json`. */
export function parseDataVersion(raw: unknown): DataVersionInfo | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const dataset = record.dataset as Record<string, unknown> | undefined;
  const market = record.market as Record<string, unknown> | undefined;
  if (!dataset || !market) return null;
  if (!isIsoDate(dataset.snapshotDate) || !isIsoDate(market.snapshotDate)) {
    return null;
  }
  return {
    generatedAt:
      typeof record.generatedAt === "string" ? record.generatedAt : undefined,
    dataset: { snapshotDate: dataset.snapshotDate },
    market: { snapshotDate: market.snapshotDate },
  };
}

/** Read the version of the database published with the current online app. */
export async function fetchLatestDataVersion(
  fetchImpl: typeof fetch = fetch,
): Promise<DataVersionInfo> {
  const response = await fetchImpl(`${DATA_VERSION_URL}?t=${Date.now()}`, {
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const parsed = parseDataVersion(await response.json());
  if (!parsed) {
    throw new Error("Formato versione dati non valido.");
  }
  return parsed;
}

/** Format an ISO date as Italian long date, for example "18 dicembre 2026". */
export function formatSnapshotDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  return new Intl.DateTimeFormat("it-IT", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}
