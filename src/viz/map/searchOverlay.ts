import { reverseGraph } from '../../algorithms/shortest-path/common';
import type { ReverseGraph } from '../../algorithms/shortest-path/types';
import type { RoadGraph } from '../../data/roadGraph';
import { buildSegments, graphOrigin, type SegmentBuffer } from './segments';

const reverseCache = new WeakMap<RoadGraph, ReverseGraph>();
const originCache = new WeakMap<RoadGraph, { x: number; y: number }>();

export function originOf(graph: RoadGraph): { x: number; y: number } {
  let o = originCache.get(graph);
  if (!o) originCache.set(graph, (o = graphOrigin(graph)));
  return o;
}

/**
 * Turns a search trace into drawable road pieces. When the k-th node is settled
 * (step k + 1), the edges that search scans from it light up: out-edges for the
 * forward search, in-edges for the backward one.
 */
export function explorationSegments(
  graph: RoadGraph,
  settled: Uint32Array,
  sides: Uint8Array,
): SegmentBuffer {
  let rev = reverseCache.get(graph);
  if (!rev) reverseCache.set(graph, (rev = reverseGraph(graph)));

  const edges: number[] = [];
  const order: number[] = [];
  const kind: number[] = [];
  for (let k = 0; k < settled.length; k++) {
    const u = settled[k]!;
    const backward = sides[k] === 1;
    if (backward) {
      for (let i = rev.offsets[u]!; i < rev.offsets[u + 1]!; i++) {
        edges.push(rev.edge[i]!);
        order.push(k + 1);
        kind.push(1);
      }
    } else {
      for (let e = graph.offsets[u]!; e < graph.offsets[u + 1]!; e++) {
        edges.push(e);
        order.push(k + 1);
        kind.push(0);
      }
    }
  }
  return buildSegments(graph, edges, (i) => ({ order: order[i]!, kind: kind[i]! }), originOf(graph));
}

/** The final route, appearing once the animation reaches `appearAt`. */
export function pathSegments(graph: RoadGraph, pathEdges: ArrayLike<number>, appearAt: number): SegmentBuffer {
  return buildSegments(graph, pathEdges, () => ({ order: appearAt, kind: 0 }), originOf(graph));
}
