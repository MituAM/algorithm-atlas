import { IndexedMinHeap } from '../graph/IndexedMinHeap';
import { checkNode, TraceRecorder, walkBack } from './common';
import {
  Side,
  type ReverseGraph,
  type SearchOptions,
  type SearchResult,
  type WeightedGraph,
} from './types';

/**
 * Bidirectional Dijkstra: one search forward from the source, one backward
 * from the target over reversed edges, always advancing the side whose queue
 * minimum is smaller.
 *
 * μ is the cost of the best source-target path seen so far, updated whenever an
 * edge reaches a node the other side has labelled. Once
 * topForward + topBackward >= μ, any path not yet seen would have to pass
 * through a node unsettled on both sides and so cost at least that sum; μ is
 * optimal. Note that the meeting node itself need not lie on the best path,
 * which is why μ is tracked over all labelled nodes rather than taking the
 * first node settled by both sides.
 */
export function bidirectionalDijkstra(
  g: WeightedGraph,
  rev: ReverseGraph,
  source: number,
  target: number,
  options: SearchOptions = {},
): SearchResult {
  checkNode(g, source, 'source');
  checkNode(g, target, 'target');
  const n = g.nodeCount;
  const trace = options.trace ? new TraceRecorder() : null;

  const fwd = makeSide(n);
  const bwd = makeSide(n);
  fwd.dist[source] = 0;
  fwd.heap.push(source, 0);
  bwd.dist[target] = 0;
  bwd.heap.push(target, 0);

  let best = source === target ? 0 : Infinity;
  let meet = source === target ? source : -1;
  let settled = 0;
  let relaxed = 0;

  while (fwd.heap.size > 0 && bwd.heap.size > 0) {
    if (fwd.heap.peekKey() + bwd.heap.peekKey() >= best) break;

    const forward = fwd.heap.peekKey() <= bwd.heap.peekKey();
    const [me, other] = forward ? [fwd, bwd] : [bwd, fwd];
    const u = me.heap.pop();
    me.done[u] = 1;
    settled++;
    trace?.push(u, forward ? Side.Forward : Side.Backward);

    const du = me.dist[u]!;
    const start = forward ? g.offsets[u]! : rev.offsets[u]!;
    const end = forward ? g.offsets[u + 1]! : rev.offsets[u + 1]!;
    for (let i = start; i < end; i++) {
      const v = forward ? g.targets[i]! : rev.sources[i]!;
      const e = forward ? i : rev.edge[i]!;
      if (me.done[v]) continue;
      relaxed++;
      const nd = du + g.weights[e]!;
      if (nd < me.dist[v]!) {
        me.dist[v] = nd;
        me.parentNode[v] = u;
        me.parentEdge[v] = e;
        me.heap.push(v, nd);
      }
      const through = me.dist[v]! + other.dist[v]!;
      if (through < best) {
        best = through;
        meet = v;
      }
    }
  }

  if (meet < 0) {
    return { distance: Infinity, path: [], pathEdges: [], settled, relaxed, trace: trace?.finish() };
  }

  // Forward half: source .. meet. Backward half: meet .. target, where the
  // backward parents point towards the target.
  const head = walkBack(meet, fwd.parentNode, fwd.parentEdge);
  const path = head.path;
  const pathEdges = head.pathEdges;
  for (let v = meet; bwd.parentNode[v]! >= 0; v = bwd.parentNode[v]!) {
    pathEdges.push(bwd.parentEdge[v]!);
    path.push(bwd.parentNode[v]!);
  }
  return { distance: best, path, pathEdges, settled, relaxed, trace: trace?.finish() };
}

function makeSide(n: number) {
  return {
    dist: new Float64Array(n).fill(Infinity),
    parentNode: new Int32Array(n).fill(-1),
    parentEdge: new Int32Array(n).fill(-1),
    done: new Uint8Array(n),
    heap: new IndexedMinHeap(n),
  };
}
