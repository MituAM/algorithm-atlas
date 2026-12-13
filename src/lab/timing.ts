/**
 * Time per run of `fn` in milliseconds, robust to a coarse timer.
 *
 * Browsers round performance.now() (to 0.1 ms or worse without cross-origin
 * isolation), so a fast function is run in batches that double in size until
 * one batch lasts at least `minBatchMs`; the result is the median of three
 * such batches divided by the batch size. A slow function (one warm-up run
 * already over `slowMs`) is measured once more and reported as is.
 */
export function timePerRun(fn: () => void, { minBatchMs = 25, slowMs = 250 } = {}): { ms: number; runs: number } {
  const warm = performance.now();
  fn(); // warm-up: lets the JIT compile before anything is measured
  const warmMs = performance.now() - warm;
  if (warmMs > slowMs) {
    const t0 = performance.now();
    fn();
    return { ms: performance.now() - t0, runs: 2 };
  }

  let batch = 1;
  for (;;) {
    const t0 = performance.now();
    for (let i = 0; i < batch; i++) fn();
    if (performance.now() - t0 >= minBatchMs || batch >= 1 << 20) break;
    batch *= 2;
  }
  const samples: number[] = [];
  for (let k = 0; k < 3; k++) {
    const t0 = performance.now();
    for (let i = 0; i < batch; i++) fn();
    samples.push((performance.now() - t0) / batch);
  }
  samples.sort((a, b) => a - b);
  return { ms: samples[1]!, runs: 1 + batch * 4 };
}
