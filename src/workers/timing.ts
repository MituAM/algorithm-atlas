/**
 * Median wall time of `fn` in milliseconds. Runs at least `minRuns` times and
 * keeps going (up to `maxRuns`) until `budgetMs` has been spent, so fast
 * functions get enough samples for performance.now()'s coarse resolution.
 */
export function medianTime(
  fn: () => void,
  { minRuns = 3, maxRuns = 25, budgetMs = 60 } = {},
): number {
  const samples: number[] = [];
  const start = performance.now();
  while (
    samples.length < minRuns ||
    (samples.length < maxRuns && performance.now() - start < budgetMs)
  ) {
    const t0 = performance.now();
    fn();
    samples.push(performance.now() - t0);
  }
  samples.sort((a, b) => a - b);
  return samples[samples.length >> 1]!;
}
