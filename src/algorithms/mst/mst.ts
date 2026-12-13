import { IndexedMinHeap } from '../graph/IndexedMinHeap';
import { UnionFind } from './UnionFind';

/** An undirected graph given as an edge list. */
export interface EdgeList {
  nodeCount: number;
  u: ArrayLike<number>;
  v: ArrayLike<number>;
  w: ArrayLike<number>;
}

export interface KruskalResult {
  /** Tree edges, in the order they were accepted. */
  tree: number[];
  total: number;
  /** Every edge Kruskal looked at, in order; `accepted[i]` says whether `considered[i]` joined the tree. */
  considered: Uint32Array;
  accepted: Uint8Array;
  /** Parent pointers followed inside union-find, summed over all finds. */
  findSteps: number;
}

/**
 * Kruskal: scan edges by increasing weight and keep each one that joins two
 * different components. Correct by the cut property: the lightest edge
 * leaving any component is in some minimum spanning tree.
 *
 * O(m log m) for the sort, plus O(m α(n)) for union-find. Stops as soon as the
 * forest is a single tree. On a disconnected graph it returns a minimum
 * spanning forest.
 */
export function kruskal(g: EdgeList): KruskalResult {
  const m = g.u.length;
  const order = Array.from({ length: m }, (_, i) => i).sort((a, b) => g.w[a]! - g.w[b]! || a - b);
  const sets = new UnionFind(g.nodeCount);
  const considered: number[] = [];
  const accepted: number[] = [];
  const tree: number[] = [];
  let total = 0;

  for (const e of order) {
    if (sets.count <= 1) break;
    const joined = sets.union(g.u[e]!, g.v[e]!);
    considered.push(e);
    accepted.push(joined ? 1 : 0);
    if (joined) {
      tree.push(e);
      total += g.w[e]!;
    }
  }
  return {
    tree,
    total,
    considered: Uint32Array.from(considered),
    accepted: Uint8Array.from(accepted),
    findSteps: sets.steps,
  };
}

export interface PrimResult {
  /** Tree edges, in the order they were added. */
  tree: number[];
  total: number;
  /** Vertices in the order they joined the tree; roots of new components included. */
  visitOrder: Uint32Array;
  /** Number of edges examined. */
  scanned: number;
}

/**
 * Prim: grow one tree from `root`, always adding the lightest edge that leaves
 * it (the cut property again, applied to the cut around the tree).
 *
 * The queue holds each outside vertex once, keyed by its cheapest edge into the
 * tree, so this is O(m log n) with a binary heap. On a disconnected graph it
 * restarts from the next unvisited vertex and returns a spanning forest.
 */
export function prim(g: EdgeList, root = 0): PrimResult {
  const n = g.nodeCount;
  const m = g.u.length;

  // Adjacency in CSR form; each undirected edge appears once from each end.
  const offsets = new Uint32Array(n + 1);
  for (let e = 0; e < m; e++) {
    offsets[g.u[e]! + 1]!++;
    offsets[g.v[e]! + 1]!++;
  }
  for (let i = 0; i < n; i++) offsets[i + 1]! += offsets[i]!;
  const cursor = offsets.slice(0, n);
  const adjEdge = new Uint32Array(2 * m);
  for (let e = 0; e < m; e++) {
    adjEdge[cursor[g.u[e]!]!++] = e;
    adjEdge[cursor[g.v[e]!]!++] = e;
  }

  const inTree = new Uint8Array(n);
  const bestEdge = new Int32Array(n).fill(-1);
  const heap = new IndexedMinHeap(n);
  const tree: number[] = [];
  const visitOrder: number[] = [];
  let total = 0;
  let scanned = 0;

  const starts = n === 0 ? [] : [root, ...Array.from({ length: n }, (_, i) => i)];
  for (const start of starts) {
    if (inTree[start]) continue;
    heap.push(start, 0);

    while (heap.size > 0) {
      const x = heap.pop();
      inTree[x] = 1;
      visitOrder.push(x);
      if (bestEdge[x]! >= 0) {
        tree.push(bestEdge[x]!);
        total += g.w[bestEdge[x]!]!;
      }
      for (let i = offsets[x]!; i < offsets[x + 1]!; i++) {
        const e = adjEdge[i]!;
        const y = g.u[e] === x ? g.v[e]! : g.u[e]!;
        scanned++;
        if (inTree[y]) continue;
        const w = g.w[e]!;
        if (bestEdge[y] === -1 || w < g.w[bestEdge[y]!]!) {
          bestEdge[y] = e;
          heap.push(y, w);
        }
      }
    }
  }

  return { tree, total, visitOrder: Uint32Array.from(visitOrder), scanned };
}

/** All pairs of `count` points as an edge list, weighted by `weight(i, j)`. */
export function completeGraph(count: number, weight: (i: number, j: number) => number): EdgeList {
  const m = (count * (count - 1)) / 2;
  const u = new Uint32Array(m);
  const v = new Uint32Array(m);
  const w = new Float64Array(m);
  let e = 0;
  for (let i = 0; i < count; i++) {
    for (let j = i + 1; j < count; j++) {
      u[e] = i;
      v[e] = j;
      w[e] = weight(i, j);
      e++;
    }
  }
  return { nodeCount: count, u, v, w };
}
