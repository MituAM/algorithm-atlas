import { csrFromEdges, type Csr } from './csr';

export interface UndirectedView {
  graph: Csr & { weights: Float64Array };
  /** For each arc of the undirected graph, the directed edge it came from. */
  original: Uint32Array;
}

/**
 * Ignores edge direction: every directed edge u→v also becomes usable as v→u,
 * with the same weight. Two-way streets end up with parallel arcs, which is
 * harmless for shortest paths.
 */
export function undirectedView(g: Csr, weights: ArrayLike<number>): UndirectedView {
  const m = g.targets.length;
  const from = new Uint32Array(2 * m);
  const to = new Uint32Array(2 * m);
  for (let u = 0; u < g.nodeCount; u++) {
    for (let e = g.offsets[u]!; e < g.offsets[u + 1]!; e++) {
      from[e] = u;
      to[e] = g.targets[e]!;
      from[m + e] = g.targets[e]!;
      to[m + e] = u;
    }
  }
  const csr = csrFromEdges(g.nodeCount, from, to);
  const original = Uint32Array.from(csr.order, (i) => i % m);
  const w = Float64Array.from(original, (e) => weights[e]!);
  return { graph: { nodeCount: g.nodeCount, offsets: csr.offsets, targets: csr.targets, weights: w }, original };
}
