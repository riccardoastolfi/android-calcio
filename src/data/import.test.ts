import { describe, expect, it } from "vitest";
import clubsCsv from "../../data/serie-a-2026-27/clubs.csv?raw";
import playersCsv from "../../data/serie-a-2026-27/players.csv?raw";
import {
  DatasetImportError,
  importDataset,
  type DatasetImportInput,
  type ImportIssue,
} from "./import";
import { DEFAULT_FIELD_POLICY, PLAYER_CSV_COLUMNS } from "./schema";
import { serieA202627Source } from "./serie-a-2026-27";

function csvSource(): DatasetImportInput {
  return {
    manifest: serieA202627Source.manifest,
    clubs: { format: "csv", content: clubsCsv },
    players: { format: "csv", content: playersCsv },
  };
}

interface RawDataset {
  manifest: {
    schemaVersion: number;
    competition: { id: string; teamCount: number; [key: string]: unknown };
    fieldPolicy: Array<{ entity: string; status: string; fields: string[] }>;
    sources: Array<Record<string, unknown>>;
    [key: string]: unknown;
  };
  clubs: Array<Record<string, any>>;
  players: Array<Record<string, any>>;
}

function rawFromSource(): RawDataset {
  return {
    manifest: JSON.parse(serieA202627Source.manifest) as RawDataset["manifest"],
    clubs: JSON.parse(serieA202627Source.clubs.content) as RawDataset["clubs"],
    players: JSON.parse(serieA202627Source.players.content) as RawDataset["players"],
  };
}

function mutateSource(mutator: (raw: RawDataset) => void): DatasetImportInput {
  const raw = rawFromSource();
  mutator(raw);
  return {
    manifest: JSON.stringify(raw.manifest),
    clubs: { format: "json", content: JSON.stringify(raw.clubs) },
    players: { format: "json", content: JSON.stringify(raw.players) },
  };
}

function captureImportError(input: DatasetImportInput): DatasetImportError {
  try {
    importDataset(input);
  } catch (error) {
    if (error instanceof DatasetImportError) return error;
    throw error;
  }
  throw new Error("Expected importDataset to throw DatasetImportError");
}

function errorIssues(error: DatasetImportError): ImportIssue[] {
  return error.issues.filter((issue) => issue.severity === "error");
}

function errorCodes(error: DatasetImportError): string[] {
  return errorIssues(error).map((issue) => issue.code);
}

describe("importDataset - bundled Serie A 2026/27 dataset", () => {
  it("loads the expected clubs, players, sources and licenses", () => {
    const { dataset, warnings } = importDataset(serieA202627Source);
    expect(dataset.manifest.schemaVersion).toBe(1);
    expect(dataset.manifest.datasetId).toBe("serie-a-2026-27");
    expect(dataset.manifest.season).toBe("2026/27");
    expect(dataset.manifest.competition.id).toBe("serie-a");
    expect(dataset.manifest.competition.teamCount).toBe(20);
    expect(dataset.clubs).toHaveLength(20);
    // The bundled database is refreshed from Wikipedia; only a sane size and
    // unique ids are required here so automatic updates do not break tests.
    expect(dataset.players.length).toBeGreaterThanOrEqual(500);
    expect(new Set(dataset.clubs.map((club) => club.id)).size).toBe(20);
    expect(new Set(dataset.players.map((player) => player.id)).size).toBe(
      dataset.players.length,
    );
    expect(dataset.manifest.sources.length).toBe(44);
    expect(dataset.manifest.licenses.map((license) => license.id)).toEqual([
      "CC-BY-SA-4.0",
      "CC0-1.0",
    ]);
    expect(dataset.manifest.datasetLicense.id).toBe("CC-BY-SA-4.0");
    expect(dataset.manifest.datasetLicense.attribution).toContain("Wikipedia contributors");
    expect(dataset.manifest.datasetLicense.attribution).toContain("Wikidata contributors");

    const sourceIds = new Set(dataset.manifest.sources.map((source) => source.id));
    const clubIds = new Set(dataset.clubs.map((club) => club.id));
    for (const club of dataset.clubs) {
      expect(club.documented.leagueId).toBe("serie-a");
      expect(club.documented.season).toBe("2026/27");
      for (const sourceId of club.sourceIds) expect(sourceIds.has(sourceId)).toBe(true);
    }
    for (const player of dataset.players) {
      expect(clubIds.has(player.clubId)).toBe(true);
      for (const sourceId of player.sourceIds) expect(sourceIds.has(sourceId)).toBe(true);
      for (const value of Object.values(player.estimated.attributes)) {
        expect(Number.isInteger(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(1);
        expect(value).toBeLessThanOrEqual(20);
      }
      for (const value of Object.values(player.estimated.hidden)) {
        expect(Number.isInteger(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(1);
        expect(value).toBeLessThanOrEqual(20);
      }
      expect(player.estimated.currentAbility).toBeGreaterThanOrEqual(1);
      expect(player.estimated.currentAbility).toBeLessThanOrEqual(20);
      expect(player.estimated.alternateRoles).not.toContain(player.estimated.role);
    }

    for (const warning of warnings) {
      expect(warning.code).toBe("duplicate-shirt-number");
    }
  });

  it("keeps documented facts separate from estimates", () => {
    const { dataset } = importDataset(serieA202627Source);
    expect(dataset.manifest.fieldPolicy).toEqual(DEFAULT_FIELD_POLICY);

    const player = dataset.players.find(
      (candidate) => candidate.estimated.method === "heuristic-v2",
    );
    expect(player).toBeDefined();
    if (!player) return;
    expect(Object.keys(player).sort()).toEqual(
      ["clubId", "documented", "estimated", "id", "sourceIds"].sort(),
    );
    expect(Object.keys(player.documented).sort()).toEqual(
      [
        "birthDate",
        "foot",
        "name",
        "nationalityCode",
        "positionGroup",
        "positions",
        "shirtNumber",
      ].sort(),
    );
    expect(Object.keys(player.estimated).sort()).toEqual(
      ["alternateRoles", "attributes", "currentAbility", "hidden", "method", "role"].sort(),
    );

    const club = dataset.clubs[0];
    expect(Object.keys(club.documented)).toContain("stadiumCapacity");
    expect(Object.keys(club.documented)).not.toContain("reputation");
    expect(Object.keys(club.estimated).sort()).toEqual(
      ["method", "reputation", "squadStrength"].sort(),
    );
  });

  it("computes identical results from JSON and CSV inputs", () => {
    const fromJson = importDataset(serieA202627Source);
    const fromCsv = importDataset(csvSource());
    expect(fromCsv.dataset).toEqual(fromJson.dataset);
    expect(fromCsv.warnings).toEqual(fromJson.warnings);
  });

  it("accepts top-level JSON wrappers with a named array", () => {
    const wrapped: DatasetImportInput = {
      manifest: serieA202627Source.manifest,
      clubs: {
        format: "json",
        content: JSON.stringify({ clubs: JSON.parse(serieA202627Source.clubs.content) }),
      },
      players: {
        format: "json",
        content: JSON.stringify({ players: JSON.parse(serieA202627Source.players.content) }),
      },
    };
    const { dataset } = importDataset(wrapped);
    expect(dataset.clubs).toHaveLength(20);
    expect(dataset.players.length).toBeGreaterThanOrEqual(500);
  });

  it("uses the expected CSV header columns", () => {
    const header = playersCsv.split(/\r?\n/, 1)[0].split(",");
    expect(header).toEqual([...PLAYER_CSV_COLUMNS]);
  });
});

describe("importDataset - validation errors", () => {
  it("rejects invalid manifest JSON", () => {
    const error = captureImportError({ ...serieA202627Source, manifest: "{" });
    expect(errorCodes(error)).toContain("invalid-json");
    expect(errorIssues(error)[0].path).toBe("manifest");
  });

  it("rejects unsupported schema versions", () => {
    const error = captureImportError(
      mutateSource((raw) => {
        raw.manifest.schemaVersion = 2;
      }),
    );
    expect(errorCodes(error)).toContain("out-of-range");
    expect(errorIssues(error).some((issue) => issue.path === "manifest.schemaVersion")).toBe(true);
  });

  it("rejects estimated fields placed in documented data and missing estimated fields", () => {
    const error = captureImportError(
      mutateSource((raw) => {
        raw.players[0].documented.currentAbility = raw.players[0].estimated.currentAbility;
        delete raw.players[0].estimated.currentAbility;
      }),
    );
    const issues = errorIssues(error);
    expect(
      issues.some(
        (issue) =>
          issue.code === "unexpected-field" &&
          issue.path === "players[0].documented.currentAbility",
      ),
    ).toBe(true);
    expect(
      issues.some(
        (issue) =>
          issue.code === "missing-field" && issue.path === "players[0].estimated.currentAbility",
      ),
    ).toBe(true);
  });

  it("rejects attributes outside the 1-20 range", () => {
    const error = captureImportError(
      mutateSource((raw) => {
        raw.players[10].estimated.attributes.pace = 21;
      }),
    );
    const issues = errorIssues(error);
    expect(issues.some((issue) => issue.code === "out-of-range")).toBe(true);
    expect(
      issues.some((issue) => issue.path === "players[10].estimated.attributes.pace"),
    ).toBe(true);
  });

  it("rejects unknown club ids and duplicate player ids", () => {
    const error = captureImportError(
      mutateSource((raw) => {
        raw.players[0].clubId = "nowhere";
        raw.players[2].id = raw.players[1].id;
      }),
    );
    expect(errorCodes(error)).toContain("unknown-club");
    expect(errorCodes(error)).toContain("duplicate-id");
  });

  it("rejects a team count mismatch with the manifest", () => {
    const error = captureImportError(
      mutateSource((raw) => {
        raw.manifest.competition.teamCount = 21;
      }),
    );
    expect(errorCodes(error)).toContain("team-count-mismatch");
  });

  it("rejects unknown source ids", () => {
    const error = captureImportError(
      mutateSource((raw) => {
        raw.clubs[0].sourceIds.push("missing-source");
      }),
    );
    expect(errorCodes(error)).toContain("unknown-source");
  });

  it("rejects field policy fields that differ from the schema", () => {
    const error = captureImportError(
      mutateSource((raw) => {
        raw.manifest.fieldPolicy[0].fields.push("overall");
      }),
    );
    expect(errorCodes(error)).toContain("field-policy-mismatch");
  });

  it("rejects unknown licenses", () => {
    const error = captureImportError(
      mutateSource((raw) => {
        raw.manifest.sources[0].licenseId = "unknown-license";
      }),
    );
    expect(errorCodes(error)).toContain("unknown-license");
  });

  it("rejects inconsistent position groups, roles and dates", () => {
    const error = captureImportError(
      mutateSource((raw) => {
        raw.players[0].documented.positionGroup = "MID";
        raw.players[1].estimated.role = "SW";
        raw.players[2].documented.birthDate = "2001-02-30";
      }),
    );
    expect(errorCodes(error)).toContain("position-group-mismatch");
    expect(errorCodes(error)).toContain("invalid-enum");
    expect(errorCodes(error)).toContain("invalid-date");
  });

  it("rejects CSV files with missing or unknown header columns", () => {
    const error = captureImportError({
      manifest: serieA202627Source.manifest,
      clubs: { format: "csv", content: clubsCsv.replace("est_reputation", "est_rep") },
      players: { format: "csv", content: playersCsv },
    });
    expect(errorCodes(error)).toContain("missing-column");
    expect(errorCodes(error)).toContain("unexpected-column");
  });

  it("rejects CSV rows with the wrong number of columns", () => {
    const lines = clubsCsv.split(/\r?\n/);
    const broken = [lines[0], `${lines[1]},extra`, ...lines.slice(2)].join("\n");
    const error = captureImportError({
      manifest: serieA202627Source.manifest,
      clubs: { format: "csv", content: broken },
      players: { format: "csv", content: playersCsv },
    });
    expect(errorCodes(error)).toContain("csv-column-count");
  });

  it("rejects non-numeric CSV numbers", () => {
    const error = captureImportError({
      manifest: serieA202627Source.manifest,
      clubs: { format: "csv", content: clubsCsv.replace(",23439,", ",abc,") },
      players: { format: "csv", content: playersCsv },
    });
    expect(errorCodes(error)).toContain("expected-number");
  });
});

describe("importDataset - warnings", () => {
  it("warns when squadStrength differs from mean currentAbility", () => {
    const input = mutateSource((raw) => {
      raw.manifest.competition.teamCount = 2;
      raw.clubs = raw.clubs.slice(0, 2);
      const clubIds = new Set(raw.clubs.map((club) => club.id));
      raw.players = raw.players.filter(
        (player) => clubIds.has(player.clubId) && player.clubId === "atalanta",
      );
      raw.clubs[0].estimated.squadStrength = 20;
    });
    const { dataset, warnings } = importDataset(input);
    expect(dataset.clubs).toHaveLength(2);
    const codes = warnings.map((warning) => warning.code);
    expect(codes).toContain("squad-strength-mismatch");
    expect(warnings.every((warning) => warning.severity === "warning")).toBe(true);
  });

  it("warns when a club has fewer than 11 players", () => {
    const input = mutateSource((raw) => {
      raw.manifest.competition.teamCount = 2;
      raw.clubs = raw.clubs.slice(0, 2);
      const atalanta = raw.players.find((player) => player.clubId === "atalanta");
      const bologna = raw.players.find((player) => player.clubId === "bologna");
      if (!atalanta || !bologna) throw new Error("fixture players missing");
      raw.players = [atalanta, bologna];
    });
    const { warnings } = importDataset(input);
    const smallSquadWarnings = warnings.filter((warning) => warning.code === "squad-too-small");
    expect(smallSquadWarnings).toHaveLength(2);
  });
});
