import type { Csr } from '../graph/csr';
import { IndexedMinHeap } from '../graph/IndexedMinHeap';

/** A graph where every edge has a travel time and a non-negative integer charge. */
export interface ChargedGraph extends Csr {
  time: ArrayLike<number>;
  charge: ArrayLike<number>;
}

export interface BudgetTable {
  nodeCount: number;
  /** Largest budget the table covers. */
  maxBudget: number;
  /**
   * time[c * n + v]: fastest time to reach v having paid exactly c.
   * Infinity where that is impossible.
   */
  time: Float64Array;
  /** Edge used to reach state (c, v), or -1 at the source. */
  parentEdge: Int32Array;
  /** Number of edge relaxations performed. */
  relaxations: number;
}

/**
 * Resource-constrained shortest path by dynamic programming over (budget, node).
 *
 *   T[c][v] = min(  min over charged edges u→v with charge k ≤ c of  T[c−k][u] + time,
 *                   min over free edges u→v of                       T[c][u]   + time )
 *
 * Charged edges only point to higher layers, so layers can be filled in
 * increasing c. Within a layer free edges form an ordinary shortest-path
 * problem, solved by Dijkstra seeded with everything the lower layers
 * delivered. Time O(B (m + n log n)), space O(nB): polynomial in the value
 * of B, not in its number of digits, so the algorithm is pseudo-polynomial.
 */
export function budgetTable(g: ChargedGraph, source: number, maxBudget: number): BudgetTable {
  const n = g.nodeCount;
  if (!Number.isInteger(maxBudget) || maxBudget < 0) throw new RangeError('Budget must be a non-negative integer');
  for (let e = 0; e < g.targets.length; e++) {
    if (!Number.isInteger(g.charge[e]) || g.charge[e]! < 0) throw new RangeError(`Edge ${e} has an invalid charge`);
  }

  const layers = maxBudget + 1;
  const time = new Float64Array(layers * n).fill(Infinity);
  const parentEdge = new Int32Array(layers * n).fill(-1);
  const sources = new Int32Array(g.targets.length);
  for (let u = 0; u < n; u++) for (let e = g.offsets[u]!; e < g.offsets[u + 1]!; e++) sources[e] = u;
  const charged: number[] = [];
  for (let e = 0; e < g.targets.length; e++) if (g.charge[e]! > 0) charged.push(e);

  const heap = new IndexedMinHeap(n);
  const done = new Uint8Array(n);
  let relaxations = 0;
  time[source] = 0;

  for (let c = 0; c < layers; c++) {
    const base = c * n;

    // Arrivals from lower layers over charged edges.
    for (const e of charged) {
      const k = g.charge[e]!;
      if (k > c) continue;
      const from = (c - k) * n + sources[e]!;
      if (time[from] === Infinity) continue;
      relaxations++;
      const v = g.targets[e]!;
      const t = time[from]! + g.time[e]!;
      if (t < time[base + v]!) {
        time[base + v] = t;
        parentEdge[base + v] = e;
      }
    }

    // Free edges inside the layer: Dijkstra from every node reached so far.
    done.fill(0);
    for (let v = 0; v < n; v++) if (time[base + v]! < Infinity) heap.push(v, time[base + v]!);
    while (heap.size > 0) {
      const u = heap.pop();
      done[u] = 1;
      const tu = time[base + u]!;
      for (let e = g.offsets[u]!; e < g.offsets[u + 1]!; e++) {
        if (g.charge[e] !== 0) continue;
        const v = g.targets[e]!;
        if (done[v]) continue;
        relaxations++;
        const t = tu + g.time[e]!;
        if (t < time[base + v]!) {
          time[base + v] = t;
          parentEdge[base + v] = e;
          heap.push(v, t);
        }
      }
    }
  }
  return { nodeCount: n, maxBudget, time, parentEdge, relaxations };
}

/** Fastest time to `target` for every budget 0..maxBudget (paying at most that much). */
export function bestByBudget(table: BudgetTable, target: number): Float64Array {
  const out = new Float64Array(table.maxBudget + 1);
  let best = Infinity;
  for (let c = 0; c <= table.maxBudget; c++) {
    best = Math.min(best, table.time[c * table.nodeCount + target]!);
    out[c] = best;
  }
  return out;
}

export interface BudgetRoute {
  time: number;
  /** What the route actually pays (at most the budget). */
  charge: number;
  edges: number[];
  /** (layer, node) states along the route, source first. */
  states: { layer: number; node: number }[];
}

/** Reads the fastest route paying at most `budget` out of the table; null if none exists. */
export function routeWithin(g: ChargedGraph, table: BudgetTable, target: number, budget: number): BudgetRoute | null {
  const n = table.nodeCount;
  const limit = Math.min(budget, table.maxBudget);
  let layer = -1;
  for (let c = 0; c <= limit; c++) {
    if (table.time[c * n + target]! < (layer < 0 ? Infinity : table.time[layer * n + target]!)) layer = c;
  }
  if (layer < 0) return null;

  const time = table.time[layer * n + target]!;
  const edges: number[] = [];
  const states = [{ layer, node: target }];
  let v = target;
  let c = layer;
  for (let e = table.parentEdge[c * n + v]!; e >= 0; e = table.parentEdge[c * n + v]!) {
    edges.push(e);
    c -= g.charge[e]!;
    v = sourceOf(g, e);
    states.push({ layer: c, node: v });
  }
  return { time, charge: layer, edges: edges.reverse(), states: states.reverse() };
}

function sourceOf(g: Csr, e: number): number {
  // Binary search over CSR offsets.
  let lo = 0;
  let hi = g.nodeCount - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (g.offsets[mid]! <= e) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
