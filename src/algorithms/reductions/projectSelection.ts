import { FlowNetwork } from '../flow/FlowNetwork';
import { dinic, minCut, type MaxFlowOptions, type MaxFlowResult } from '../flow/maxflow';

/**
 * Items with a value (positive: revenue, negative: cost) and requirements
 * [a, b] meaning "choosing a forces choosing b". A feasible choice is a
 * closed set: it contains everything its members require.
 */
export interface ClosureInput {
  values: readonly number[];
  requires: readonly (readonly [number, number])[];
}

export interface ClosureResult {
  chosen: boolean[];
  /** Total value of the chosen items. */
  profit: number;
  /** Sum of all positive values: the profit if every cost were free. */
  potential: number;
  net: FlowNetwork;
  s: number;
  t: number;
  itemNode: (i: number) => number;
  flow: MaxFlowResult;
  sourceSide: Uint8Array;
}

/**
 * Maximum-weight closure by minimum cut.
 *
 *   s → i with capacity v(i)    for items worth v(i) > 0
 *   i → t with capacity −v(i)   for items costing −v(i) > 0
 *   a → b with capacity ∞       for "a requires b"
 *
 * A finite cut can't put a on the source side and b on the sink side, so the
 * source side of any finite cut is a closed set A, and the cut's capacity is
 * (revenue left out) + (costs taken on) = potential − value(A). Minimising the
 * cut maximises the profit.
 */
export function bestClosure(input: ClosureInput, options: MaxFlowOptions = {}): ClosureResult {
  const n = input.values.length;
  const s = 0;
  const t = n + 1;
  const itemNode = (i: number) => i + 1;
  const net = new FlowNetwork(n + 2);
  let potential = 0;

  input.values.forEach((v, i) => {
    if (v > 0) {
      net.addEdge(s, itemNode(i), v);
      potential += v;
    } else if (v < 0) {
      net.addEdge(itemNode(i), t, -v);
    }
  });
  for (const [a, b] of input.requires) {
    if (a < 0 || a >= n || b < 0 || b >= n) throw new RangeError(`Requirement (${a}, ${b}) is out of range`);
    net.addEdge(itemNode(a), itemNode(b), Infinity);
  }

  const flow = dinic(net, s, t, options);
  const { sourceSide } = minCut(net, s);
  const chosen = input.values.map((_, i) => sourceSide[itemNode(i)] === 1);
  const profit = input.values.reduce((sum, v, i) => (chosen[i] ? sum + v : sum), 0);
  return { chosen, profit, potential, net, s, t, itemNode, flow, sourceSide };
}
