import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { csrFromEdges } from '../graph/csr';
import { bestByBudget, budgetTable, routeWithin, type ChargedGraph } from './budgetPath';

interface Instance {
  graph: ChargedGraph;
  edges: { from: number; to: number; time: number; charge: number }[];
}

const instance: fc.Arbitrary<Instance> = fc
  .integer({ min: 1, max: 7 })
  .chain((n) =>
    fc.tuple(
      fc.constant(n),
      fc.array(
        fc.tuple(fc.nat(n - 1), fc.nat(n - 1), fc.integer({ min: 1, max: 20 }), fc.integer({ min: 0, max: 4 })),
        { maxLength: 14 },
      ),
    ),
  )
  .map(([n, raw]) => {
    const edges = raw.map(([from, to, time, charge]) => ({ from, to, time, charge }));
    const csr = csrFromEdges(
      n,
      edges.map((e) => e.from),
      edges.map((e) => e.to),
    );
    return {
      edges,
      graph: {
        ...csr,
        time: Float64Array.from(csr.order, (i) => edges[i]!.time),
        charge: Int32Array.from(csr.order, (i) => edges[i]!.charge),
      },
    };
  });

/**
 * Fastest time within the budget by trying every simple path. With
 * non-negative times and charges a cycle never helps, so simple paths suffice.
 */
function brute({ edges }: Instance, s: number, t: number, budget: number): number {
  let best = Infinity;
  const seen = new Set([s]);
  const walk = (v: number, time: number, charge: number) => {
    if (charge > budget) return;
    if (v === t) best = Math.min(best, time);
    for (const e of edges) {
      if (e.from !== v || seen.has(e.to)) continue;
      seen.add(e.to);
      walk(e.to, time + e.time, charge + e.charge);
      seen.delete(e.to);
    }
  };
  walk(s, 0, 0);
  return best;
}

const cases = instance.chain((inst) =>
  fc.tuple(
    fc.constant(inst),
    fc.nat(inst.graph.nodeCount - 1),
    fc.nat(inst.graph.nodeCount - 1),
    fc.integer({ min: 0, max: 10 }),
  ),
);

describe('budget-constrained fastest path (DP over budget and node)', () => {
  it('matches exhaustive search over simple paths for every budget', () => {
    fc.assert(
      fc.property(cases, ([inst, s, t, budget]) => {
        const table = budgetTable(inst.graph, s, budget);
        const curve = bestByBudget(table, t);
        for (let b = 0; b <= budget; b++) expect(curve[b]).toBe(brute(inst, s, t, b));
      }),
    );
  });

  it('reconstructs a route whose time and charge add up and respect the budget', () => {
    fc.assert(
      fc.property(cases, ([inst, s, t, budget]) => {
        const table = budgetTable(inst.graph, s, budget);
        const route = routeWithin(inst.graph, table, t, budget);
        const expected = brute(inst, s, t, budget);
        if (expected === Infinity) {
          expect(route).toBeNull();
          return;
        }
        expect(route).not.toBeNull();
        const { time, charge, edges, states } = route!;
        expect(time).toBe(expected);
        expect(charge).toBeLessThanOrEqual(budget);
        expect(edges.reduce((sum, e) => sum + inst.graph.time[e]!, 0)).toBe(time);
        expect(edges.reduce((sum, e) => sum + inst.graph.charge[e]!, 0)).toBe(charge);
        expect(states[0]).toEqual({ layer: 0, node: s });
        expect(states.at(-1)!.node).toBe(t);
        // Layers never go down along the route.
        for (let i = 1; i < states.length; i++) expect(states[i]!.layer).toBeGreaterThanOrEqual(states[i - 1]!.layer);
      }),
    );
  });

  it('gets no faster as the budget shrinks', () => {
    fc.assert(
      fc.property(cases, ([inst, s, t, budget]) => {
        const curve = bestByBudget(budgetTable(inst.graph, s, budget), t);
        for (let b = 1; b < curve.length; b++) expect(curve[b]!).toBeLessThanOrEqual(curve[b - 1]!);
      }),
    );
  });

  it('trades time for money on a two-route example', () => {
    // 0 -> 1 directly: fast (5) but costs 3. Detour 0 -> 2 -> 1: slow (12) but free.
    const csr = csrFromEdges(3, [0, 0, 2], [1, 2, 1]);
    const g = { ...csr, time: [5, 6, 6], charge: [3, 0, 0] };
    const table = budgetTable(g, 0, 4);
    expect(Array.from(bestByBudget(table, 1))).toEqual([12, 12, 12, 5, 5]);
    expect(routeWithin(g, table, 1, 2)!.edges).toHaveLength(2);
    expect(routeWithin(g, table, 1, 3)!.charge).toBe(3);
  });

  it('rejects fractional charges and negative budgets', () => {
    const csr = csrFromEdges(2, [0], [1]);
    expect(() => budgetTable({ ...csr, time: [1], charge: [0.5] }, 0, 3)).toThrow(RangeError);
    expect(() => budgetTable({ ...csr, time: [1], charge: [1] }, 0, -1)).toThrow(RangeError);
  });
});
