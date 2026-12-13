import { IndexedMinHeap } from '../graph/IndexedMinHeap';
import { checkNode, TraceRecorder, walkBack } from './common';
import { Side, type SearchOptions, type SearchResult, type WeightedGraph } from './types';

/**
 * A* search: Dijkstra ordered by g(v) + h(v) instead of g(v).
 *
 * If h never overestimates the remaining cost (admissible), the first time the
 * target leaves the queue its cost is optimal. If h is also consistent,
 * h(u) <= w(u,v) + h(v), no node is ever reopened and A* settles a subset of
 * what Dijkstra settles. A straight-line heuristic on a road graph is
 * consistent because no road is shorter than the straight line between its ends.
 *
 * Reopening is still handled, so a merely admissible heuristic stays correct.
 */
export function astar(
  g: WeightedGraph,
  source: number,
  target: number,
  heuristic: (v: number) => number,
  options: SearchOptions = {},
): SearchResult {
  checkNode(g, source, 'source');
  checkNode(g, target, 'target');
  const n = g.nodeCount;
  const dist = new Float64Array(n).fill(Infinity);
  const h = new Float64Array(n).fill(NaN); // cached; the heuristic may be costly
  const parentNode = new Int32Array(n).fill(-1);
  const parentEdge = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const heap = new IndexedMinHeap(n);
  const trace = options.trace ? new TraceRecorder() : null;
  const estimate = (v: number) => (Number.isNaN(h[v]!) ? (h[v] = heuristic(v)) : h[v]!);

  let settled = 0;
  let relaxed = 0;
  dist[source] = 0;
  heap.push(source, estimate(source));

  while (heap.size > 0) {
    const u = heap.pop();
    closed[u] = 1;
    settled++;
    trace?.push(u, Side.Forward);
    if (u === target) break;

    const du = dist[u]!;
    for (let e = g.offsets[u]!; e < g.offsets[u + 1]!; e++) {
      const v = g.targets[e]!;
      relaxed++;
      const nd = du + g.weights[e]!;
      if (nd < dist[v]!) {
        dist[v] = nd;
        parentNode[v] = u;
        parentEdge[v] = e;
        closed[v] = 0; // reopen if needed (never happens with a consistent h)
        heap.push(v, nd + estimate(v));
      }
    }
  }

  const reached = closed[target] === 1;
  return {
    distance: reached ? dist[target]! : Infinity,
    ...(reached ? walkBack(target, parentNode, parentEdge) : { path: [], pathEdges: [] }),
    settled,
    relaxed,
    trace: trace?.finish(),
  };
}
