import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { csrFromEdges } from './csr';
import { largestComponent, stronglyConnectedComponents } from './scc';

const randomDigraph = fc
  .integer({ min: 1, max: 12 })
  .chain((n) =>
    fc.tuple(
      fc.constant(n),
      fc.array(fc.tuple(fc.nat(n - 1), fc.nat(n - 1)), { maxLength: 3 * n }),
    ),
  );

function reachability(n: number, edges: [number, number][]): boolean[][] {
  const r = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => i === j));
  for (const [u, v] of edges) r[u]![v] = true;
  for (let k = 0; k < n; k++)
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) if (r[i]![k] && r[k]![j]) r[i]![j] = true;
  return r;
}

describe('stronglyConnectedComponents', () => {
  it('splits a graph with a one-way bridge between two cycles', () => {
    // 0 <-> 1 <-> 2 -> 3 <-> 4
    const from = [0, 1, 1, 2, 2, 3, 4];
    const to = [1, 0, 2, 1, 3, 4, 3];
    const { count, component } = stronglyConnectedComponents(csrFromEdges(5, from, to));
    expect(count).toBe(2);
    expect(component[0]).toBe(component[2]);
    expect(component[3]).toBe(component[4]);
    expect(component[0]).not.toBe(component[3]);
  });

  it('handles a long chain without overflowing the stack', () => {
    const n = 200_000;
    const from = Array.from({ length: n }, (_, i) => i);
    const to = Array.from({ length: n }, (_, i) => (i + 1) % n);
    const { count } = stronglyConnectedComponents(csrFromEdges(n, from, to));
    expect(count).toBe(1);
  });

  it('puts u and v together exactly when each reaches the other', () => {
    fc.assert(
      fc.property(randomDigraph, ([n, edges]) => {
        const g = csrFromEdges(
          n,
          edges.map((e) => e[0]),
          edges.map((e) => e[1]),
        );
        const { component } = stronglyConnectedComponents(g);
        const r = reachability(n, edges);
        for (let u = 0; u < n; u++)
          for (let v = 0; v < n; v++)
            expect(component[u] === component[v]).toBe(r[u]![v]! && r[v]![u]!);
      }),
    );
  });

  it('largestComponent picks the biggest one', () => {
    const from = [0, 1, 2, 3, 4];
    const to = [1, 0, 3, 4, 2];
    const comps = stronglyConnectedComponents(csrFromEdges(5, from, to));
    const big = largestComponent(comps);
    expect(comps.component[2]).toBe(big);
    expect(comps.component[0]).not.toBe(big);
  });
});
