import { describe, expect, it } from "vitest";
import { getClub } from "./dataset";
import { DERBY_PAIRS, isDerby, isUserDerby } from "./rivalries";

describe("rivalries", () => {
  it("recognises derbies in both home and away order", () => {
    expect(isDerby("inter", "milan")).toBe(true);
    expect(isDerby("milan", "inter")).toBe(true);
    expect(isUserDerby("inter", "milan")).toBe(true);
    expect(isDerby("inter", "roma")).toBe(false);
  });

  it("uses only real clubs of the dataset", () => {
    for (const [a, b] of DERBY_PAIRS) {
      expect(getClub(a), a).toBeDefined();
      expect(getClub(b), b).toBeDefined();
      expect(a).not.toBe(b);
    }
  });
});
