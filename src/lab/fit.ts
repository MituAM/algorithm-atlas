export interface Sample {
  n: number;
  ms: number;
}

/** Times below this are too close to the timer's resolution to fit against. */
export const MIN_FIT_MS = 0.05;

/**
 * The constant c that makes c · f(n) best match the samples in log space,
 * i.e. the geometric mean of ms / f(n). Returns NaN with no usable samples.
 */
export function fitConstant(samples: readonly Sample[], f: (n: number) => number): number {
  const usable = samples.filter((s) => s.ms >= MIN_FIT_MS);
  if (usable.length === 0) return NaN;
  const meanLog = usable.reduce((sum, s) => sum + Math.log(s.ms / f(s.n)), 0) / usable.length;
  return Math.exp(meanLog);
}

/**
 * Least-squares slope of log(ms) against log(n): the empirical exponent k in
 * ms ≈ c · n^k. Needs at least two usable sizes.
 */
export function logLogSlope(samples: readonly Sample[]): number {
  const usable = samples.filter((s) => s.ms >= MIN_FIT_MS);
  if (usable.length < 2) return NaN;
  const xs = usable.map((s) => Math.log(s.n));
  const ys = usable.map((s) => Math.log(s.ms));
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i]! - mx) * (ys[i]! - my);
    den += (xs[i]! - mx) ** 2;
  }
  return den === 0 ? NaN : num / den;
}

/** The slope f itself has on a log-log plot over [lo, hi]: 2 for n², about 1.1 for n log n. */
export function predictedSlope(f: (n: number) => number, lo: number, hi: number): number {
  return Math.log(f(hi) / f(lo)) / Math.log(hi / lo);
}
