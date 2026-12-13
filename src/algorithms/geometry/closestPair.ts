export interface Point {
  x: number;
  y: number;
}

/** Bounding box of a subproblem: [minX, minY, maxX, maxY]. */
export type Box = [number, number, number, number];

/** Events of the divide-and-conquer run, in the order they happen. Indices refer to the input array. */
export type ClosestPairEvent =
  | { kind: 'split'; depth: number; size: number; midX: number; box: Box }
  | { kind: 'base'; depth: number; size: number; box: Box; pair: [number, number] | null; distance: number }
  | {
      kind: 'strip';
      depth: number;
      size: number;
      midX: number;
      box: Box;
      /** Best distance from the two halves, before looking across the line. */
      delta: number;
      /** Points within delta of the line, in y order. */
      strip: number[];
      /** Pairs whose distance was computed while scanning the strip. */
      checks: [number, number][];
      pair: [number, number] | null;
      distance: number;
    };

export interface ClosestPairResult {
  pair: [number, number] | null;
  distance: number;
  /** How many point-to-point distances were computed. */
  comparisons: number;
  trace?: ClosestPairEvent[];
}

const BASE_SIZE = 3;

/**
 * Closest pair of points by divide and conquer, O(n log n).
 *
 * Points are sorted by x once. Each call splits at the median x, solves both
 * halves, and then only has to look at pairs that straddle the split line and
 * are closer than δ, the best distance found in the halves. Those points lie in
 * a strip of width 2δ; scanned in y order, each one needs comparing with at
 * most 7 that follow it, because a δ × 2δ box can hold at most 8 points that
 * are pairwise at least δ apart. The y order is produced by merging the
 * halves' y orders (as in merge sort), so no call sorts.
 */
export function closestPair(points: readonly Point[], options: { trace?: boolean } = {}): ClosestPairResult {
  const n = points.length;
  if (n < 2) return { pair: null, distance: Infinity, comparisons: 0, trace: options.trace ? [] : undefined };

  const byX = Array.from({ length: n }, (_, i) => i).sort((a, b) => points[a]!.x - points[b]!.x || points[a]!.y - points[b]!.y);
  const trace: ClosestPairEvent[] | null = options.trace ? [] : null;
  let comparisons = 0;
  const dist = (a: number, b: number) => {
    comparisons++;
    return Math.hypot(points[a]!.x - points[b]!.x, points[a]!.y - points[b]!.y);
  };
  const scratch = new Array<number>(n);

  interface Best {
    pair: [number, number] | null;
    distance: number;
  }

  /** Solves byX[lo..hi) and leaves that range sorted by y. */
  const solve = (lo: number, hi: number, depth: number): Best => {
    const size = hi - lo;
    const box = trace ? boxOf(points, byX, lo, hi) : null;

    if (size <= BASE_SIZE) {
      let best: Best = { pair: null, distance: Infinity };
      for (let i = lo; i < hi; i++)
        for (let j = i + 1; j < hi; j++) {
          const d = dist(byX[i]!, byX[j]!);
          if (d < best.distance) best = { pair: [byX[i]!, byX[j]!], distance: d };
        }
      sortRangeByY(points, byX, lo, hi);
      trace?.push({ kind: 'base', depth, size, box: box!, pair: best.pair, distance: best.distance });
      return best;
    }

    const mid = (lo + hi) >> 1;
    const midX = points[byX[mid]!]!.x;
    trace?.push({ kind: 'split', depth, size, midX, box: box! });
    const left = solve(lo, mid, depth + 1);
    const right = solve(mid, hi, depth + 1);
    let best = left.distance <= right.distance ? left : right;
    const delta = best.distance;

    // Merge the two y-sorted halves back into byX[lo..hi).
    let i = lo;
    let j = mid;
    let k = lo;
    while (i < mid && j < hi) scratch[k++] = points[byX[i]!]!.y <= points[byX[j]!]!.y ? byX[i++]! : byX[j++]!;
    while (i < mid) scratch[k++] = byX[i++]!;
    while (j < hi) scratch[k++] = byX[j++]!;
    for (let m = lo; m < hi; m++) byX[m] = scratch[m]!;

    // Scan the strip of points within delta of the split line, in y order.
    const strip: number[] = [];
    for (let m = lo; m < hi; m++) if (Math.abs(points[byX[m]!]!.x - midX) < delta) strip.push(byX[m]!);
    const checks: [number, number][] = [];
    for (let a = 0; a < strip.length; a++) {
      for (let b = a + 1; b < strip.length; b++) {
        if (points[strip[b]!]!.y - points[strip[a]!]!.y >= best.distance) break;
        if (trace) checks.push([strip[a]!, strip[b]!]);
        const d = dist(strip[a]!, strip[b]!);
        if (d < best.distance) best = { pair: [strip[a]!, strip[b]!], distance: d };
      }
    }
    trace?.push({ kind: 'strip', depth, size, midX, box: box!, delta, strip, checks, pair: best.pair, distance: best.distance });
    return best;
  };

  const best = solve(0, n, 0);
  return { pair: best.pair, distance: best.distance, comparisons, trace: trace ?? undefined };
}

/** Every pair, O(n²): the baseline. */
export function closestPairBrute(points: readonly Point[]): ClosestPairResult {
  let pair: [number, number] | null = null;
  let distance = Infinity;
  let comparisons = 0;
  for (let i = 0; i < points.length; i++)
    for (let j = i + 1; j < points.length; j++) {
      comparisons++;
      const d = Math.hypot(points[i]!.x - points[j]!.x, points[i]!.y - points[j]!.y);
      if (d < distance) {
        distance = d;
        pair = [i, j];
      }
    }
  return { pair, distance, comparisons };
}

function sortRangeByY(points: readonly Point[], order: number[], lo: number, hi: number): void {
  // At most three elements: insertion sort.
  for (let i = lo + 1; i < hi; i++) {
    const v = order[i]!;
    let j = i - 1;
    while (j >= lo && points[order[j]!]!.y > points[v]!.y) {
      order[j + 1] = order[j]!;
      j--;
    }
    order[j + 1] = v;
  }
}

function boxOf(points: readonly Point[], order: number[], lo: number, hi: number): Box {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = lo; i < hi; i++) {
    const p = points[order[i]!]!;
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  return [minX, minY, maxX, maxY];
}
