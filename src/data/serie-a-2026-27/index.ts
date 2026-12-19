import { importDataset, type DatasetImportInput, type DatasetImportResult } from "../import";
import type { FootballDataset } from "../schema";
import clubsJson from "./clubs.json";
import manifestJson from "./manifest.json";
import playersJson from "./players.json";

/** Bundled JSON snapshot of the 2026/27 Serie A dataset. */
export const serieA202627Source: DatasetImportInput = {
  manifest: JSON.stringify(manifestJson),
  clubs: { format: "json", content: JSON.stringify(clubsJson) },
  players: { format: "json", content: JSON.stringify(playersJson) },
};

const bundledResult = importDataset(serieA202627Source);

/** Validated dataset loaded at module evaluation. Throws if the bundled JSON is invalid. */
export const serieA202627Dataset: FootballDataset = bundledResult.dataset;

/** Non-fatal import warnings for the bundled dataset. */
export const serieA202627Warnings = bundledResult.warnings as DatasetImportResult["warnings"];

/** Re-run the import pipeline on the bundled JSON. */
export function loadSerieA202627(): DatasetImportResult {
  return importDataset(serieA202627Source);
}
