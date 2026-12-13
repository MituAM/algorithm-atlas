import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FlowNetwork } from './FlowNetwork';
import { dinic, edmondsKarp, minCut, type MaxFlowResult } from './maxflow';

interface Instance {
  n: number;
  edges: [number, number, number][];
}

const instance: fc.Arbitrary<Instance> = fc
  .integer({ min: 2, max: 8 })
  .chain((n) =>
    fc.record({
      n: fc.constant(n),
      edges: fc.array(fc.tuple(fc.nat(n - 1), fc.nat(n - 1), fc.integer({ min: 0, max: 12 })), {
        maxLength: 20,
      }),
    }),
  );

function build({ n, edges }: Instance): FlowNetwork {
  const net = new FlowNetwork(n);
  for (const [u, v, c] of edges) net.addEdge(u, v, c);
  return net;
}

/** Minimum s-t cut by trying every split of the other nodes. */
function bruteMinCut({ n, edges }: Instance, s: number, t: number): number {
  const others = Array.from({ length: n }, (_, i) => i).filter((v) => v !== s && v !== t);
  let best = Infinity;
  for (let mask = 0; mask < 1 << others.length; mask++) {
    const side = new Set([s, ...others.filter((_, i) => mask & (1 << i))]);
    let cap = 0;
    for (const [u, v, c] of edges) if (side.has(u) && !side.has(v)) cap += c;
    best = Math.min(best, cap);
  }
  return best;
}

/** Capacity limits and conservation at every node except s and t. */
function expectValidFlow(net: FlowNetwork, s: number, t: number, value: number) {
  const balance = new Array<number>(net.nodeCount).fill(0);
  for (let e = 0; e < net.edgeCount; e++) {
    const f = net.flow(e);
    expect(f).toBeGreaterThanOrEqual(0);
    expect(f).toBeLessThanOrEqual(net.capacity[e]!);
    balance[net.from(2 * e)]! -= f;
    balance[net.to[2 * e]!]! += f;
  }
  // === rather than toBe: toBe tells -0 and 0 apart.
  balance.forEach((b, v) => {
    const expected = v === s ? -value : v === t ? value : 0;
    expect(b === expected, `balance at node ${v} is ${b}, expected ${expected}`).toBe(true);
  });
}

const cases = instance.chain((inst) =>
  fc
    .tuple(fc.nat(inst.n - 1), fc.nat(inst.n - 1))
    .filter(([s, t]) => s !== t)
    .map(([s, t]) => ({ inst, s, t })),
);

describe.each([
  ['Dinic', dinic],
  ['Edmonds-Karp', edmondsKarp],
] as const)('%s', (_name, solve: (net: FlowNetwork, s: number, t: number, o?: object) => MaxFlowResult) => {
  it('finds a valid flow whose value equals the brute-force minimum cut', () => {
    fc.assert(
      fc.property(cases, ({ inst, s, t }) => {
        const net = build(inst);
        const { value } = solve(net, s, t);
        expect(value).toBe(bruteMinCut(inst, s, t));
        expectValidFlow(net, s, t, value);
      }),
    );
  });

  it('leaves a residual cut whose capacity equals the flow (max-flow = min-cut)', () => {
    fc.assert(
      fc.property(cases, ({ inst, s, t }) => {
        const net = build(inst);
        const { value } = solve(net, s, t);
        const cut = minCut(net, s);
        expect(cut.sourceSide[s]).toBe(1);
        expect(cut.sourceSide[t]).toBe(0);
        expect(cut.capacity).toBe(value);
        for (const e of cut.edges) expect(net.flow(e)).toBe(net.capacity[e]);
      }),
    );
  });

  it('records paths whose amounts add up to the flow value', () => {
    fc.assert(
      fc.property(cases, ({ inst, s, t }) => {
        const net = build(inst);
        const r = solve(net, s, t, { trace: true });
        const trace = r.trace!;
        expect(trace.amount.reduce((a, b) => a + b, 0)).toBe(r.value);
        for (let k = 0; k < r.paths; k++) {
          const arcs = trace.arcs.subarray(trace.offsets[k], trace.offsets[k + 1]);
          expect(net.from(arcs[0]!)).toBe(s);
          expect(net.to[arcs.at(-1)!]).toBe(t);
          for (let i = 1; i < arcs.length; i++) expect(net.from(arcs[i]!)).toBe(net.to[arcs[i - 1]!]);
        }
      }),
    );
  });
});

describe('maxflow details', () => {
  it('needs the reverse arc to undo a bad first choice', () => {
    // Classic example: a greedy path s-a-b-t must be partly undone.
    const net = new FlowNetwork(4);
    const [s, a, b, t] = [0, 1, 2, 3];
    net.addEdge(s, a, 1);
    net.addEdge(s, b, 1);
    net.addEdge(a, b, 1);
    net.addEdge(a, t, 1);
    net.addEdge(b, t, 1);
    expect(dinic(net, s, t).value).toBe(2);
  });

  it('groups Dinic paths into phases with increasing sink level', () => {
    const net = new FlowNetwork(4);
    net.addEdge(0, 1, 2);
    net.addEdge(1, 3, 1);
    net.addEdge(1, 2, 1);
    net.addEdge(2, 3, 1);
    const r = dinic(net, 0, 3, { trace: true, traceLevels: true });
    expect(r.value).toBe(2);
    expect(r.phases).toBe(2);
    const [first, second] = r.trace!.levels!;
    expect(first![3]).toBe(2);
    expect(second![3]).toBe(3);
  });

  it('works with unlimited capacity on super-source edges', () => {
    const net = new FlowNetwork(4);
    net.addEdge(0, 1, Infinity);
    net.addEdge(1, 2, 5);
    net.addEdge(2, 3, Infinity);
    expect(dinic(net, 0, 3).value).toBe(5);
  });

  it('refuses a source-to-sink path with no finite edge', () => {
    const net = new FlowNetwork(2);
    net.addEdge(0, 1, Infinity);
    expect(() => dinic(net, 0, 1)).toThrow(/Unbounded/);
  });

  it('reset clears all flow', () => {
    const net = new FlowNetwork(2);
    net.addEdge(0, 1, 3);
    dinic(net, 0, 1);
    net.reset();
    expect(net.flow(0)).toBe(0);
    expect(dinic(net, 0, 1).value).toBe(3);
  });

  it('handles long paths without recursion', () => {
    const n = 50_000;
    const net = new FlowNetwork(n);
    for (let i = 0; i + 1 < n; i++) net.addEdge(i, i + 1, 7);
    expect(dinic(net, 0, n - 1).value).toBe(7);
  });
});
