/**
 * Deterministic pseudo-random number generator.
 * The same seed and the same call order always produce the same sequence,
 * which keeps match simulations reproducible in tests and replays.
 */

export interface Rng {
  /** Uniform float in [0, 1). */
  next(): number;
  /** Uniform integer in [min, max], both inclusive. */
  int(min: number, max: number): number;
  /** Uniform float in [min, max]. */
  range(min: number, max: number): number;
  /** True with probability p (p is clamped to [0, 1]). */
  chance(p: number): boolean;
  /** Uniform pick. Throws on an empty list. */
  pick<T>(items: readonly T[]): T;
  /** Pick one item with relative weights. Zero weights are never picked. */
  weighted<T>(items: readonly T[], weights: readonly number[]): T;
  /** Fisher-Yates shuffle into a new array. */
  shuffle<T>(items: readonly T[]): T[];
  /** Standard normal sample (Box-Muller). */
  normal(mean?: number, stdDev?: number): number;
  /** Independent child stream, stable for the same label. */
  fork(label: string): Rng;
}

function hashSeed(input: string): number[] {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < input.length; i += 1) {
    const k = input.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  return [
    (h1 ^ h2 ^ h3 ^ h4) >>> 0,
    (h2 ^ h1) >>> 0,
    (h3 ^ h1) >>> 0,
    (h4 ^ h1) >>> 0,
  ];
}

function normalizeSeed(seed: string | number): string {
  return typeof seed === "number" ? `n:${seed}` : seed;
}

export function createRng(seed: string | number): Rng {
  const seedString = normalizeSeed(seed);
  const state = hashSeed(seedString);
  let [a, b, c, d] = state;

  const next = (): number => {
    a >>>= 0;
    b >>>= 0;
    c >>>= 0;
    d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };

  // Warm up so similar seeds diverge immediately.
  for (let i = 0; i < 12; i += 1) next();

  const int = (min: number, max: number): number => {
    const lo = Math.ceil(Math.min(min, max));
    const hi = Math.floor(Math.max(min, max));
    return lo + Math.floor(next() * (hi - lo + 1));
  };

  const range = (min: number, max: number): number => min + next() * (max - min);

  const chance = (p: number): boolean => next() < p;

  const pick = <T>(items: readonly T[]): T => {
    if (items.length === 0) throw new Error("rng.pick: empty list");
    return items[Math.floor(next() * items.length)] as T;
  };

  const weighted = <T>(items: readonly T[], weights: readonly number[]): T => {
    if (items.length === 0) throw new Error("rng.weighted: empty list");
    let total = 0;
    for (let i = 0; i < items.length; i += 1) {
      total += Math.max(0, weights[i] ?? 0);
    }
    if (total <= 0) return pick(items);
    let roll = next() * total;
    for (let i = 0; i < items.length; i += 1) {
      roll -= Math.max(0, weights[i] ?? 0);
      if (roll < 0) return items[i] as T;
    }
    return items[items.length - 1] as T;
  };

  const shuffle = <T>(items: readonly T[]): T[] => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(next() * (i + 1));
      const tmp = copy[i] as T;
      copy[i] = copy[j] as T;
      copy[j] = tmp;
    }
    return copy;
  };

  const normal = (mean = 0, stdDev = 1): number => {
    const u1 = Math.max(next(), Number.EPSILON);
    const u2 = next();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    return mean + z * stdDev;
  };

  const fork = (label: string): Rng => createRng(`${seedString}::${label}`);

  return { next, int, range, chance, pick, weighted, shuffle, normal, fork };
}
