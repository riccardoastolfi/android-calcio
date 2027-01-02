import { describe, expect, it } from "vitest";
import {
  formatSnapshotDate,
  isNewerDataVersion,
  parseDataVersion,
  type DataVersionInfo,
} from "./dataVersion";

const base: DataVersionInfo = {
  dataset: { snapshotDate: "2027-01-02" },
  market: { snapshotDate: "2026-12-19" },
};

describe("dataVersion", () => {
  it("detects a newer dataset or market snapshot", () => {
    expect(isNewerDataVersion(base, base)).toBe(false);
    expect(
      isNewerDataVersion(
        { dataset: { snapshotDate: "2027-01-09" }, market: base.market },
        base,
      ),
    ).toBe(true);
    expect(
      isNewerDataVersion(
        { dataset: base.dataset, market: { snapshotDate: "2027-01-05" } },
        base,
      ),
    ).toBe(true);
    expect(
      isNewerDataVersion(
        { dataset: { snapshotDate: "2026-12-31" }, market: base.market },
        base,
      ),
    ).toBe(false);
  });

  it("validates the version file shape", () => {
    expect(parseDataVersion(base)).toEqual(base);
    expect(
      parseDataVersion({
        generatedAt: "2027-01-02T10:00:00Z",
        dataset: { snapshotDate: "2027-01-02" },
        market: { snapshotDate: "2027-01-03" },
      }),
    ).toEqual({
      generatedAt: "2027-01-02T10:00:00Z",
      dataset: { snapshotDate: "2027-01-02" },
      market: { snapshotDate: "2027-01-03" },
    });
    expect(parseDataVersion(null)).toBeNull();
    expect(parseDataVersion({ dataset: { snapshotDate: "bad" }, market: base.market })).toBeNull();
    expect(parseDataVersion({ dataset: base.dataset })).toBeNull();
  });

  it("formats snapshot dates in Italian", () => {
    expect(formatSnapshotDate("2027-01-02")).toBe("2 gennaio 2027");
    expect(formatSnapshotDate("2026-12-18")).toBe("18 dicembre 2026");
    expect(formatSnapshotDate("not-a-date")).toBe("not-a-date");
  });
});
