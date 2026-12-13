/** Minimal adjacency structure shared by the graph algorithms. */
export interface Csr {
  nodeCount: number;
  /** offsets[u]..offsets[u+1] index the out-edges of u. Length nodeCount + 1. */
  offsets: ArrayLike<number>;
  targets: ArrayLike<number>;
}

export interface CsrBuild extends Csr {
  offsets: Uint32Array;
  targets: Uint32Array;
  /** order[i] is the index (in the input lists) of the edge stored at CSR slot i. */
  order: Uint32Array;
}

/** Groups an edge list by source node, keeping input order within each node. */
export function csrFromEdges(
  nodeCount: number,
  from: ArrayLike<number>,
  to: ArrayLike<number>,
): CsrBuild {
  const m = from.length;
  const offsets = new Uint32Array(nodeCount + 1);
  for (let i = 0; i < m; i++) offsets[from[i]! + 1]!++;
  for (let u = 0; u < nodeCount; u++) offsets[u + 1]! += offsets[u]!;

  const cursor = offsets.slice(0, nodeCount);
  const targets = new Uint32Array(m);
  const order = new Uint32Array(m);
  for (let i = 0; i < m; i++) {
    const slot = cursor[from[i]!]!++;
    targets[slot] = to[i]!;
    order[slot] = i;
  }
  return { nodeCount, offsets, targets, order };
}
