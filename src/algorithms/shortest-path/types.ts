import type { Csr } from '../graph/csr';

export interface WeightedGraph extends Csr {
  /** Non-negative weight of each edge, indexed like `targets`. */
  weights: ArrayLike<number>;
}

/** The reverse graph: for each node, its incoming edges. */
export interface ReverseGraph {
  offsets: Uint32Array;
  /** Source node of each incoming edge. */
  sources: Uint32Array;
  /** Index of the same edge in the forward graph. */
  edge: Uint32Array;
}

export const Side = { Forward: 0, Backward: 1 } as const;
export type Side = (typeof Side)[keyof typeof Side];

/** Nodes in the order the search settled them, and which search settled each one. */
export interface SearchTrace {
  settled: Uint32Array;
  side: Uint8Array;
}

export interface SearchResult {
  /** Cost of the shortest path; Infinity if the target is unreachable. */
  distance: number;
  /** Nodes along the path, source first. Empty if unreachable. */
  path: number[];
  /** Forward-graph edge indices along the path. */
  pathEdges: number[];
  /** Number of times a node was taken off the priority queue. */
  settled: number;
  /** Number of edges examined. */
  relaxed: number;
  trace?: SearchTrace;
}

export interface SearchOptions {
  trace?: boolean;
}
