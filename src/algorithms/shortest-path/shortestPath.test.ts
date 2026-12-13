import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { csrFromEdges } from '../graph/csr';
import { astar } from './astar';
import { bidirectionalDijkstra } from './bidirectional';
import { reverseGraph } from './common';
import { dijkstra, shortestPathTree } from './dijkstra';
import { undirectedView } from '../graph/undirected';
import type { SearchResult, WeightedGraph } from './types';

interface Instance {
  graph: WeightedGraph;
  x: number[];
  y: number[];
  edges: { from: number; to: number; w: number }[];
}

// Points in the plane; every edge costs at least the straight-line distance
// between its ends, like a road, so the Euclidean heuristic is consistent.
const instance: fc.Arbitrary<Instance> = fc
  .integer({ min: 1, max: 14 })
  .chain((n) =>
    fc.tuple(
      fc.array(fc.tuple(fc.integer({ min: 0, max: 100 }), fc.integer({ min: 0, max: 100 })), {
        minLength: n,
        maxLength: n,
      }),
      fc.array(fc.tuple(fc.nat(n - 1), fc.nat(n - 1), fc.integer({ min: 0, max: 50 })), {
        maxLength: 4 * n,
      }),
    ),
  )
  .map(([points, raw]) => {
    const x = points.map((p) => p[0]);
    const y = points.map((p) => p[1]);
    const edges = raw.map(([from, to, detour]) => ({
      from,
      to,
      w: Math.hypot(x[from]! - x[to]!, y[from]! - y[to]!) + detour,
    }));
    const csr = csrFromEdges(
      points.length,
      edges.map((e) => e.from),
      edges.map((e) => e.to),
    );
    const weights = Float64Array.from(csr.order, (i) => edges[i]!.w);
    return { graph: { ...csr, weights }, x, y, edges };
  });

function bellmanFord(n: number, edges: Instance['edges'], s: number): number[] {
  const d = new Array<number>(n).fill(Infinity);
  d[s] = 0;
  for (let round = 0; round < n; round++)
    for (const e of edges) if (d[e.from]! + e.w < d[e.to]!) d[e.to] = d[e.from]! + e.w;
  return d;
}

function expectValidPath(g: WeightedGraph, r: SearchResult, s: number, t: number): void {
  if (r.distance === Infinity) {
    expect(r.path).toEqual([]);
    return;
  }
  expect(r.path[0]).toBe(s);
  expect(r.path.at(-1)).toBe(t);
  expect(r.pathEdges.length).toBe(r.path.length - 1);
  let total = 0;
  r.pathEdges.forEach((e, i) => {
    expect(e).toBeGreaterThanOrEqual(g.offsets[r.path[i]!]!);
    expect(e).toBeLessThan(g.offsets[r.path[i]! + 1]!);
    expect(g.targets[e]).toBe(r.path[i + 1]);
    total += g.weights[e]!;
  });
  expect(total).toBeCloseTo(r.distance, 9);
}

const pair = (inst: Instance) =>
  fc.tuple(fc.constant(inst), fc.nat(inst.graph.nodeCount - 1), fc.nat(inst.graph.nodeCount - 1));
const cases = instance.chain(pair);

describe('shortest paths agree with Bellman-Ford', () => {
  it('Dijkstra', () => {
    fc.assert(
      fc.property(cases, ([inst, s, t]) => {
        const r = dijkstra(inst.graph, s, t);
        expect(r.distance).toBeCloseTo(bellmanFord(inst.graph.nodeCount, inst.edges, s)[t]!, 9);
        expectValidPath(inst.graph, r, s, t);
      }),
    );
  });

  it('A* with the straight-line heuristic', () => {
    fc.assert(
      fc.property(cases, ([inst, s, t]) => {
        const h = (v: number) => Math.hypot(inst.x[v]! - inst.x[t]!, inst.y[v]! - inst.y[t]!);
        const r = astar(inst.graph, s, t, h);
        expect(r.distance).toBeCloseTo(bellmanFord(inst.graph.nodeCount, inst.edges, s)[t]!, 9);
        expectValidPath(inst.graph, r, s, t);
      }),
    );
  });

  it('bidirectional Dijkstra', () => {
    fc.assert(
      fc.property(cases, ([inst, s, t]) => {
        const r = bidirectionalDijkstra(inst.graph, reverseGraph(inst.graph), s, t);
        expect(r.distance).toBeCloseTo(bellmanFord(inst.graph.nodeCount, inst.edges, s)[t]!, 9);
        expectValidPath(inst.graph, r, s, t);
      }),
    );
  });
});

describe('search effort', () => {
  it('A* with a consistent heuristic only settles nodes with d(s,v) + h(v) <= d(s,t), once each', () => {
    fc.assert(
      fc.property(cases, ([inst, s, t]) => {
        const h = (v: number) => Math.hypot(inst.x[v]! - inst.x[t]!, inst.y[v]! - inst.y[t]!);
        const a = astar(inst.graph, s, t, h, { trace: true });
        if (a.distance === Infinity) return;
        const d = bellmanFord(inst.graph.nodeCount, inst.edges, s);
        expect(new Set(a.trace!.settled).size).toBe(a.settled);
        for (const v of a.trace!.settled) expect(d[v]! + h(v)).toBeLessThanOrEqual(a.distance + 1e-9);
      }),
    );
  });

  it('Dijkstra settles every node closer than the target', () => {
    fc.assert(
      fc.property(cases, ([inst, s, t]) => {
        const r = dijkstra(inst.graph, s, t, { trace: true });
        const d = bellmanFord(inst.graph.nodeCount, inst.edges, s);
        const settled = new Set(r.trace!.settled);
        d.forEach((dv, v) => {
          if (dv < r.distance) expect(settled.has(v)).toBe(true);
        });
      }),
    );
  });

  it('a zero heuristic makes A* settle exactly what Dijkstra settles', () => {
    fc.assert(
      fc.property(cases, ([inst, s, t]) => {
        const a = astar(inst.graph, s, t, () => 0, { trace: true });
        const d = dijkstra(inst.graph, s, t, { trace: true });
        expect(a.distance).toBeCloseTo(d.distance, 9);
        expect(Array.from(a.trace!.settled)).toEqual(Array.from(d.trace!.settled));
      }),
    );
  });

  it('records which side settled each node in the bidirectional search', () => {
    // A path 0 - 1 - 2 - 3 - 4 with unit weights, both directions.
    const from = [0, 1, 1, 2, 2, 3, 3, 4];
    const to = [1, 0, 2, 1, 3, 2, 4, 3];
    const csr = csrFromEdges(5, from, to);
    const g = { ...csr, weights: new Float64Array(8).fill(1) };
    const r = bidirectionalDijkstra(g, reverseGraph(g), 0, 4, { trace: true });
    expect(r.distance).toBe(4);
    expect(r.path).toEqual([0, 1, 2, 3, 4]);
    const sides = new Set(r.trace!.side);
    expect(sides).toEqual(new Set([0, 1]));
    expect(r.settled).toBeLessThan(5); // stops before either side crosses the whole line
  });
});

describe('edge cases', () => {
  const csr = csrFromEdges(3, [0], [1]);
  const g = { ...csr, weights: [2] };

  it('returns distance 0 and a one-node path when source is the target', () => {
    for (const r of [
      dijkstra(g, 1, 1),
      astar(g, 1, 1, () => 0),
      bidirectionalDijkstra(g, reverseGraph(g), 1, 1),
    ]) {
      expect(r.distance).toBe(0);
      expect(r.path).toEqual([1]);
      expect(r.pathEdges).toEqual([]);
    }
  });

  it('reports unreachable targets', () => {
    for (const r of [
      dijkstra(g, 0, 2),
      astar(g, 0, 2, () => 0),
      bidirectionalDijkstra(g, reverseGraph(g), 0, 2),
    ]) {
      expect(r.distance).toBe(Infinity);
      expect(r.path).toEqual([]);
    }
  });

  it('rejects nodes outside the graph', () => {
    expect(() => dijkstra(g, 0, 7)).toThrow(RangeError);
  });
});

describe('shortestPathTree', () => {
  it('gives Bellman-Ford distances to every node', () => {
    fc.assert(
      fc.property(cases, ([inst, s]) => {
        const { dist, parentNode } = shortestPathTree(inst.graph, s);
        const expected = bellmanFord(inst.graph.nodeCount, inst.edges, s);
        expected.forEach((d, v) => {
          if (d === Infinity) expect(dist[v]).toBe(Infinity);
          else expect(dist[v]).toBeCloseTo(d, 9);
        });
        expect(parentNode[s]).toBe(-1);
      }),
    );
  });
});

describe('undirectedView', () => {
  it('makes every edge usable in both directions with its weight', () => {
    // 0 -> 1 (w 5) only; undirected, 1 reaches 0 at the same cost.
    const csr = csrFromEdges(2, [0], [1]);
    const { graph, original } = undirectedView(csr, [5]);
    const tree = shortestPathTree(graph, 1);
    expect(tree.dist[0]).toBe(5);
    expect(original[tree.parentEdge[0]!]).toBe(0);
  });
});
