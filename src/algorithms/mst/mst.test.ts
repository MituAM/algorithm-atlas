import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { completeGraph, kruskal, prim, type EdgeList } from './mst';
import { UnionFind } from './UnionFind';

const smallGraph: fc.Arbitrary<EdgeList> = fc
  .integer({ min: 1, max: 7 })
  .chain((n) =>
    fc.tuple(
      fc.constant(n),
      fc.array(fc.tuple(fc.nat(n - 1), fc.nat(n - 1), fc.integer({ min: 1, max: 20 })), {
        maxLength: 11,
      }),
    ),
  )
  .map(([n, edges]) => ({
    nodeCount: n,
    u: edges.map((e) => e[0]),
    v: edges.map((e) => e[1]),
    w: edges.map((e) => e[2]),
  }));

function componentCount(g: EdgeList, edges: Iterable<number>): number {
  const uf = new UnionFind(g.nodeCount);
  for (const e of edges) uf.union(g.u[e]!, g.v[e]!);
  return uf.count;
}

/** Minimum spanning forest weight by trying every subset of edges. */
function bruteForce(g: EdgeList): number {
  const m = g.u.length;
  const target = componentCount(g, Array.from({ length: m }, (_, i) => i));
  const needed = g.nodeCount - target;
  let best = Infinity;
  for (let mask = 0; mask < 1 << m; mask++) {
    const chosen: number[] = [];
    for (let e = 0; e < m; e++) if (mask & (1 << e)) chosen.push(e);
    if (chosen.length !== needed) continue;
    if (componentCount(g, chosen) !== target) continue; // has a cycle
    best = Math.min(best, chosen.reduce((s, e) => s + g.w[e]!, 0));
  }
  return needed === 0 ? 0 : best;
}

function isSpanningForest(g: EdgeList, tree: number[]): boolean {
  const all = componentCount(g, Array.from({ length: g.u.length }, (_, i) => i));
  return tree.length === g.nodeCount - all && componentCount(g, tree) === all;
}

describe('UnionFind', () => {
  it('matches a naive labelling after random unions', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.nat(19), fc.nat(19)), { maxLength: 40 }), (pairs) => {
        const uf = new UnionFind(20);
        const label = Array.from({ length: 20 }, (_, i) => i);
        for (const [a, b] of pairs) {
          const merged = uf.union(a, b);
          expect(merged).toBe(label[a] !== label[b]);
          const from = label[b]!;
          const to = label[a]!;
          for (let i = 0; i < 20; i++) if (label[i] === from) label[i] = to;
        }
        for (let a = 0; a < 20; a++)
          for (let b = 0; b < 20; b++) expect(uf.connected(a, b)).toBe(label[a] === label[b]);
        expect(uf.count).toBe(new Set(label).size);
      }),
    );
  });
});

describe('minimum spanning trees', () => {
  it('Kruskal and Prim both find the brute-force optimum', () => {
    fc.assert(
      fc.property(smallGraph, (g) => {
        const best = bruteForce(g);
        const k = kruskal(g);
        const p = prim(g);
        expect(k.total).toBe(best);
        expect(p.total).toBe(best);
        expect(isSpanningForest(g, k.tree)).toBe(true);
        expect(isSpanningForest(g, p.tree)).toBe(true);
      }),
    );
  });

  it("Kruskal's trace lists edges by weight, accepting exactly the tree", () => {
    fc.assert(
      fc.property(smallGraph, (g) => {
        const { considered, accepted, tree } = kruskal(g);
        for (let i = 1; i < considered.length; i++) {
          expect(g.w[considered[i]!]!).toBeGreaterThanOrEqual(g.w[considered[i - 1]!]!);
        }
        const acceptedEdges = Array.from(considered).filter((_, i) => accepted[i] === 1);
        expect(acceptedEdges).toEqual(tree);
      }),
    );
  });

  it('Prim visits every vertex once and starts from the root', () => {
    fc.assert(
      fc.property(smallGraph, fc.nat(), (g, r) => {
        const root = r % g.nodeCount;
        const { visitOrder } = prim(g, root);
        expect(visitOrder[0]).toBe(root);
        expect(new Set(visitOrder).size).toBe(g.nodeCount);
      }),
    );
  });

  it('stops early once the tree is complete', () => {
    // Square with a heavy diagonal: the diagonal is never looked at.
    const g = { nodeCount: 4, u: [0, 1, 2, 3, 0], v: [1, 2, 3, 0, 2], w: [1, 2, 3, 4, 10] };
    const k = kruskal(g);
    expect(k.total).toBe(6);
    expect(Array.from(k.considered)).toEqual([0, 1, 2]);
  });

  it('handles the empty graph and a single vertex', () => {
    expect(kruskal({ nodeCount: 0, u: [], v: [], w: [] }).tree).toEqual([]);
    expect(prim({ nodeCount: 0, u: [], v: [], w: [] }).tree).toEqual([]);
    expect(prim({ nodeCount: 1, u: [], v: [], w: [] }).visitOrder).toEqual(Uint32Array.from([0]));
  });
});

describe('completeGraph', () => {
  it('lists each unordered pair once', () => {
    const g = completeGraph(5, (i, j) => i * 10 + j);
    expect(g.u.length).toBe(10);
    const pairs = new Set(Array.from(g.u, (u, e) => `${u}-${g.v[e]}`));
    expect(pairs.size).toBe(10);
    expect(g.w[0]).toBe(1); // pair (0, 1)
  });
});
