import { FlowNetwork } from '../algorithms/flow/FlowNetwork';
import { dinic, edmondsKarp } from '../algorithms/flow/maxflow';
import { closestPair, closestPairBrute, type Point } from '../algorithms/geometry/closestPair';
import { csrFromEdges } from '../algorithms/graph/csr';
import { kruskal, prim, type EdgeList } from '../algorithms/mst/mst';
import { matchingNetwork } from '../algorithms/reductions/bipartiteMatching';
import { astar } from '../algorithms/shortest-path/astar';
import { dijkstra } from '../algorithms/shortest-path/dijkstra';
import type { WeightedGraph } from '../algorithms/shortest-path/types';

export interface Contender<I> {
  id: string;
  name: string;
  /** Running time as written in the text, e.g. "O(n²)". */
  bigO: string;
  /** The same bound as a function of the size parameter, for the predicted curve. */
  predicted: (n: number) => number;
  /** Runs the algorithm once; must leave `input` reusable. */
  run: (input: I) => void;
}

export interface Experiment<I = unknown> {
  id: string;
  title: string;
  summary: string;
  /** What n counts, e.g. "points". */
  sizeLabel: string;
  sizes: number[];
  makeInput: (n: number, rand: () => number) => I;
  contenders: [Contender<I>, Contender<I>];
  /** A sentence on what to look for in the plot. */
  takeaway: string;
}

const log2 = (n: number) => Math.log2(Math.max(2, n));
const powersOfTwo = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => 2 ** (from + i));

function define<I>(e: Experiment<I>): Experiment {
  return e as unknown as Experiment;
}

const closestPairExperiment = define<Point[]>({
  id: 'closest-pair',
  title: 'Closest pair of points',
  summary: 'n points uniform in a square. Brute force checks every pair; divide and conquer splits at the median x.',
  sizeLabel: 'points',
  sizes: powersOfTwo(7, 16),
  makeInput: (n, rand) => Array.from({ length: n }, () => ({ x: rand() * 10_000, y: rand() * 10_000 })),
  contenders: [
    {
      id: 'brute',
      name: 'Brute force',
      bigO: 'O(n²)',
      predicted: (n) => n * n,
      run: (pts) => closestPairBrute(pts),
    },
    {
      id: 'divide',
      name: 'Divide and conquer',
      bigO: 'O(n log n)',
      predicted: (n) => n * log2(n),
      run: (pts) => closestPair(pts),
    },
  ],
  takeaway:
    'The brute-force line climbs with slope 2 and leaves the chart within a few doublings; divide and conquer stays close to slope 1.',
});

interface FlowInput {
  net: FlowNetwork;
  s: number;
  t: number;
}

const maxFlowExperiment = define<FlowInput>({
  id: 'max-flow',
  title: 'Maximum bipartite matching',
  summary:
    'n/2 people and n/2 tasks, each person able to do 3 random tasks, solved as a unit-capacity max-flow problem.',
  sizeLabel: 'people + tasks',
  sizes: powersOfTwo(7, 15),
  makeInput: (n, rand) => {
    const half = n >> 1;
    const edges: [number, number][] = [];
    for (let i = 0; i < half; i++) {
      const picked = new Set<number>();
      while (picked.size < Math.min(3, half)) picked.add(Math.floor(rand() * half));
      for (const j of picked) edges.push([i, j]);
    }
    const { net, s, t } = matchingNetwork({ left: half, right: half, edges });
    return { net, s, t };
  },
  contenders: [
    {
      id: 'edmonds-karp',
      name: 'Edmonds–Karp',
      bigO: 'O(V·E) here',
      predicted: (n) => n * n,
      run: ({ net, s, t }) => {
        net.reset();
        edmondsKarp(net, s, t);
      },
    },
    {
      id: 'dinic',
      name: 'Dinic',
      bigO: 'O(E·√V)',
      predicted: (n) => n * Math.sqrt(n),
      run: ({ net, s, t }) => {
        net.reset();
        dinic(net, s, t);
      },
    },
  ],
  takeaway:
    'With unit capacities the flow is at most n/2, so Edmonds–Karp does up to n/2 searches of the whole graph. Dinic finds many augmenting paths per phase and needs only O(√n) phases; on the road network it was slower, here it pulls away. Its measured slope stays below the worst-case 1.5: random graphs are easier than the worst case.',
});

interface GridInput {
  graph: WeightedGraph;
  x: Float64Array;
  y: Float64Array;
  s: number;
  t: number;
}

const shortestPathExperiment = define<GridInput>({
  id: 'shortest-path',
  title: 'Shortest path on a grid',
  summary:
    'A √n × √n grid; each edge costs its length times a random factor between 1 and 1.3, roughly how much longer roads are than straight lines. Route across the middle, from 1/8 to 7/8 of the width.',
  sizeLabel: 'nodes',
  sizes: powersOfTwo(8, 18),
  makeInput: (n, rand) => {
    const side = Math.max(2, Math.round(Math.sqrt(n)));
    const count = side * side;
    const from: number[] = [];
    const to: number[] = [];
    const w: number[] = [];
    const x = new Float64Array(count);
    const y = new Float64Array(count);
    for (let i = 0; i < count; i++) {
      x[i] = i % side;
      y[i] = Math.floor(i / side);
    }
    const link = (a: number, b: number) => {
      const cost = 1 + 0.3 * rand();
      from.push(a, b);
      to.push(b, a);
      w.push(cost, cost);
    };
    for (let i = 0; i < count; i++) {
      if (x[i]! + 1 < side) link(i, i + 1);
      if (y[i]! + 1 < side) link(i, i + side);
    }
    const csr = csrFromEdges(count, from, to);
    const weights = Float64Array.from(csr.order, (k) => w[k]!);
    const mid = Math.floor(side / 2) * side;
    return { graph: { ...csr, weights }, x, y, s: mid + Math.floor(side / 8), t: mid + Math.floor((7 * side) / 8) };
  },
  contenders: [
    {
      id: 'dijkstra',
      name: 'Dijkstra',
      bigO: 'O(n log n)',
      predicted: (n) => n * log2(n),
      run: ({ graph, s, t }) => dijkstra(graph, s, t),
    },
    {
      id: 'astar',
      name: 'A* (straight line)',
      bigO: 'O(n log n)',
      predicted: (n) => n * log2(n),
      run: ({ graph, x, y, s, t }) => astar(graph, s, t, (v) => Math.hypot(x[v]! - x[t]!, y[v]! - y[t]!)),
    },
  ],
  takeaway:
    'Same slope, different height. Both settle a fixed fraction of the grid as it grows; the heuristic makes that fraction about 7 times smaller for A*, which comes out 2–3 times faster after paying for the heuristic. Routed corner to corner instead, both settle every node and A* is slower: the target is the farthest point, so there is nothing to prune.',
});

const mstExperiment = define<EdgeList>({
  id: 'mst',
  title: 'Minimum spanning tree',
  summary: 'A random connected graph with n nodes and 4n edges (a random spanning tree plus random extra edges).',
  sizeLabel: 'nodes',
  sizes: powersOfTwo(8, 17),
  makeInput: (n, rand) => {
    const m = 4 * n;
    const u = new Uint32Array(m);
    const v = new Uint32Array(m);
    const w = new Float64Array(m);
    for (let e = 0; e < m; e++) {
      // The first n − 1 edges link each node to an earlier one, so the graph is connected.
      const a = e + 1 < n ? e + 1 : Math.floor(rand() * n);
      const b = e + 1 < n ? Math.floor(rand() * (e + 1)) : Math.floor(rand() * n);
      u[e] = a;
      v[e] = b;
      w[e] = rand();
    }
    return { nodeCount: n, u, v, w };
  },
  contenders: [
    {
      id: 'kruskal',
      name: 'Kruskal',
      bigO: 'O(m log m)',
      predicted: (n) => 4 * n * log2(4 * n),
      run: (g) => kruskal(g),
    },
    {
      id: 'prim',
      name: 'Prim',
      bigO: 'O(m log n)',
      predicted: (n) => 4 * n * log2(n),
      run: (g) => prim(g),
    },
  ],
  takeaway:
    'Same asymptotics, so close to parallel lines, but Prim runs 2–3 times faster here. Kruskal starts by comparison-sorting all 4n edges; Prim touches each edge once and only does heap work when an edge improves a key, which on random weights is rare.',
});

export const EXPERIMENTS: Experiment[] = [closestPairExperiment, maxFlowExperiment, shortestPathExperiment, mstExperiment];

export function findExperiment(id: string): Experiment {
  const e = EXPERIMENTS.find((x) => x.id === id);
  if (!e) throw new Error(`Unknown experiment "${id}"`);
  return e;
}
