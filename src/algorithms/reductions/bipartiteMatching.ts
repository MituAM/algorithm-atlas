import { FlowNetwork } from '../flow/FlowNetwork';
import { dinic, minCut, type MaxFlowOptions, type MaxFlowResult } from '../flow/maxflow';

/** A bipartite graph: `left` and `right` vertices, edges as [left, right] pairs. */
export interface BipartiteInput {
  left: number;
  right: number;
  edges: readonly (readonly [number, number])[];
}

/**
 * Node numbering of the matching network:
 *   0 = s, 1..left = left vertices, then right vertices, last = t.
 * Edge ids: first the left edges s→a (one per left vertex), then one per
 * input edge a→b in input order, then the right edges b→t.
 */
export interface MatchingNetwork {
  net: FlowNetwork;
  s: number;
  t: number;
  leftNode: (i: number) => number;
  rightNode: (j: number) => number;
  /** Flow edge id of each input edge. */
  middleEdge: number[];
}

export function matchingNetwork({ left, right, edges }: BipartiteInput): MatchingNetwork {
  const s = 0;
  const t = left + right + 1;
  const leftNode = (i: number) => 1 + i;
  const rightNode = (j: number) => 1 + left + j;
  const net = new FlowNetwork(left + right + 2);
  for (let i = 0; i < left; i++) net.addEdge(s, leftNode(i), 1);
  const middleEdge = edges.map(([i, j]) => {
    if (i < 0 || i >= left || j < 0 || j >= right) throw new RangeError(`Edge (${i}, ${j}) is out of range`);
    return net.addEdge(leftNode(i), rightNode(j), 1);
  });
  for (let j = 0; j < right; j++) net.addEdge(rightNode(j), t, 1);
  return { net, s, t, leftNode, rightNode, middleEdge };
}

export interface MatchingResult {
  /** Matched pairs as [left, right]. */
  pairs: [number, number][];
  /** A minimum vertex cover (König), read off the minimum cut. */
  cover: { left: number[]; right: number[] };
  network: MatchingNetwork;
  flow: MaxFlowResult;
  sourceSide: Uint8Array;
}

/**
 * Maximum bipartite matching as a maximum flow.
 *
 * With integer capacities the flow found is integral, so every edge carries 0
 * or 1, and the middle edges with flow 1 form a matching: a left vertex
 * receives at most 1 unit from s and a right vertex can pass at most 1 to t.
 */
export function maximumMatching(input: BipartiteInput, options: MaxFlowOptions = {}): MatchingResult {
  const network = matchingNetwork(input);
  const { net, s, t, leftNode, rightNode, middleEdge } = network;
  const flow = dinic(net, s, t, options);
  const pairs = input.edges
    .filter((_, k) => net.flow(middleEdge[k]!) > 0)
    .map(([i, j]) => [i, j] as [number, number]);

  // König: with S the source side of the min cut, the left vertices not in S
  // and the right vertices in S cover every edge, and there are exactly
  // max-flow of them.
  const { sourceSide } = minCut(net, s);
  const cover = {
    left: Array.from({ length: input.left }, (_, i) => i).filter((i) => !sourceSide[leftNode(i)]),
    right: Array.from({ length: input.right }, (_, j) => j).filter((j) => sourceSide[rightNode(j)]),
  };
  return { pairs, cover, network, flow, sourceSide };
}
