import { IndexedMinHeap } from '../graph/IndexedMinHeap';
import { checkNode, TraceRecorder, walkBack } from './common';
import { Side, type SearchOptions, type SearchResult, type WeightedGraph } from './types';

/**
 * Dijkstra's algorithm from `source`, stopping as soon as `target` is settled.
 *
 * Invariant: when a node leaves the queue its tentative distance is final,
 * because every other path to it must leave the settled set through an edge
 * whose far end is at least as far away (weights are non-negative).
 *
 * O((n + m) log n) with a binary heap.
 */
export function dijkstra(
  g: WeightedGraph,
  source: number,
  target: number,
  options: SearchOptions = {},
): SearchResult {
  checkNode(g, source, 'source');
  checkNode(g, target, 'target');
  const n = g.nodeCount;
  const dist = new Float64Array(n).fill(Infinity);
  const parentNode = new Int32Array(n).fill(-1);
  const parentEdge = new Int32Array(n).fill(-1);
  const done = new Uint8Array(n);
  const heap = new IndexedMinHeap(n);
  const trace = options.trace ? new TraceRecorder() : null;

  let settled = 0;
  let relaxed = 0;
  dist[source] = 0;
  heap.push(source, 0);

  while (heap.size > 0) {
    const u = heap.pop();
    done[u] = 1;
    settled++;
    trace?.push(u, Side.Forward);
    if (u === target) break;

    const du = dist[u]!;
    for (let e = g.offsets[u]!; e < g.offsets[u + 1]!; e++) {
      const v = g.targets[e]!;
      if (done[v]) continue;
      relaxed++;
      const nd = du + g.weights[e]!;
      if (nd < dist[v]!) {
        dist[v] = nd;
        parentNode[v] = u;
        parentEdge[v] = e;
        heap.push(v, nd);
      }
    }
  }

  const reached = done[target] === 1;
  return {
    distance: reached ? dist[target]! : Infinity,
    ...(reached ? walkBack(target, parentNode, parentEdge) : { path: [], pathEdges: [] }),
    settled,
    relaxed,
    trace: trace?.finish(),
  };
}

export interface ShortestPathTree {
  dist: Float64Array;
  parentNode: Int32Array;
  parentEdge: Int32Array;
}

/** Dijkstra without a target: distances and parent pointers for every node. */
export function shortestPathTree(g: WeightedGraph, source: number): ShortestPathTree {
  checkNode(g, source, 'source');
  const n = g.nodeCount;
  const dist = new Float64Array(n).fill(Infinity);
  const parentNode = new Int32Array(n).fill(-1);
  const parentEdge = new Int32Array(n).fill(-1);
  const done = new Uint8Array(n);
  const heap = new IndexedMinHeap(n);
  dist[source] = 0;
  heap.push(source, 0);

  while (heap.size > 0) {
    const u = heap.pop();
    done[u] = 1;
    const du = dist[u]!;
    for (let e = g.offsets[u]!; e < g.offsets[u + 1]!; e++) {
      const v = g.targets[e]!;
      if (done[v]) continue;
      const nd = du + g.weights[e]!;
      if (nd < dist[v]!) {
        dist[v] = nd;
        parentNode[v] = u;
        parentEdge[v] = e;
        heap.push(v, nd);
      }
    }
  }
  return { dist, parentNode, parentEdge };
}
