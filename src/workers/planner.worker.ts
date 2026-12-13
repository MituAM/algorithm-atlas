import { haversine } from '../algorithms/graph/geo';
import { astar } from '../algorithms/shortest-path/astar';
import { bidirectionalDijkstra } from '../algorithms/shortest-path/bidirectional';
import { reverseGraph } from '../algorithms/shortest-path/common';
import { dijkstra, shortestPathTree } from '../algorithms/shortest-path/dijkstra';
import { undirectedView, type UndirectedView } from '../algorithms/graph/undirected';
import { completeGraph, kruskal, prim } from '../algorithms/mst/mst';
import type { ReverseGraph, SearchResult, WeightedGraph } from '../algorithms/shortest-path/types';
import { decodeRoadGraph, type RoadGraph } from '../data/roadGraph';
import { edgeCapacity, travelTime } from '../data/roadModel';
import { edgeCharges } from '../data/congestion';
import { bestByBudget, budgetTable, routeWithin, type BudgetTable, type ChargedGraph } from '../algorithms/dp/budgetPath';
import { FlowNetwork } from '../algorithms/flow/FlowNetwork';
import {
  closestPair,
  closestPairBrute,
  type ClosestPairEvent,
  type Point,
} from '../algorithms/geometry/closestPair';
import { dinic, edmondsKarp, minCut, type FlowTrace } from '../algorithms/flow/maxflow';
import { exposeApi } from './rpc';
import { medianTime } from './timing';

export type Metric = 'distance' | 'time';
export type PathAlgorithm = 'dijkstra' | 'astar' | 'bidirectional';

export type MstMetric = 'straight' | 'road';

export interface MstPoint {
  lat: number;
  lon: number;
  /** Nearest road-graph vertex, used for street distances. */
  node: number;
}

export interface MstRuns {
  /** The complete graph on the points: pair e joins points u[e] and v[e] at cost w[e] metres. */
  u: Uint32Array;
  v: Uint32Array;
  w: Float64Array;
  /** Time spent building the street-distance matrix (0 for straight lines). */
  distanceMs: number;
  kruskal: {
    considered: Uint32Array;
    accepted: Uint8Array;
    total: number;
    findSteps: number;
    timeMs: number;
  };
  prim: { tree: Uint32Array; total: number; scanned: number; timeMs: number };
  /** Street geometry of every tree pair, in 'road' mode: road edges of pair[i] are edges[offsets[i]..offsets[i+1]]. */
  roads: { pair: Uint32Array; offsets: Uint32Array; edges: Uint32Array } | null;
}

export interface FlowZone {
  lat: number;
  lon: number;
  /** Metres; 0 means just the nearest intersection. */
  radius: number;
}

export type FlowAlgorithm = 'dinic' | 'edmondsKarp';

/**
 * Augmenting paths restricted to road edges: path k is
 * edges[offsets[k]..offsets[k+1]], with backward[i] = 1 where the path used an
 * edge against its direction (cancelling earlier flow). For Edmonds-Karp every
 * path is its own phase.
 */
export interface RoadFlowTrace {
  offsets: Uint32Array;
  edges: Uint32Array;
  backward: Uint8Array;
  amount: Float64Array;
  phaseStart: Uint32Array;
}

export interface FlowRuns {
  /** Vehicles per hour. */
  value: number;
  sourceNodes: number;
  sinkNodes: number;
  dinic: { phases: number; paths: number; timeMs: number };
  edmondsKarp: { paths: number; timeMs: number };
  capacity: Float64Array;
  cutEdges: Uint32Array;
  cutCapacity: number;
  /** 1 for road nodes on the source side of the minimum cut. */
  sourceSide: Uint8Array;
  traces: Record<FlowAlgorithm, RoadFlowTrace>;
}

export interface ClosestPairRuns {
  pair: [number, number] | null;
  distance: number;
  divide: { comparisons: number; timeMs: number };
  brute: { comparisons: number; timeMs: number };
  trace: ClosestPairEvent[];
}

export interface BudgetRuns {
  /** Largest budget worth considering: the charge of the unrestricted fastest route (capped). */
  maxBudget: number;
  fastest: { time: number; charge: number; edges: Uint32Array };
  /** Fastest time (s) for every budget 0..maxBudget. */
  curve: Float64Array;
  /** Route for the requested budget, or null if B can't be reached. */
  route: {
    time: number;
    charge: number;
    edges: Uint32Array;
    /** Node and budget layer of each state along the route. */
    nodes: Uint32Array;
    layers: Uint16Array;
  } | null;
  /** DP values for the route's nodes: table[c * nodes.length + i] = T[c][nodes[i]] in seconds. */
  table: Float64Array;
  states: number;
  relaxations: number;
  /** Time to fill the DP table (0 when it came from the cache). */
  timeMs: number;
}

export interface PathRun {
  algorithm: PathAlgorithm;
  /** Metres or seconds, depending on the metric. */
  cost: number;
  pathEdges: Uint32Array;
  settled: number;
  relaxed: number;
  /** Median runtime without tracing, in milliseconds. */
  timeMs: number;
  traceNodes: Uint32Array;
  traceSides: Uint8Array;
}

interface Loaded {
  graph: RoadGraph;
  reverse: ReverseGraph;
  byMetric: Record<Metric, WeightedGraph>;
  /** Fastest speed anywhere in the graph, m/s; bounds the time heuristic. */
  maxSpeed: number;
  /** Street graph without one-way rules, built on first use. */
  undirected: UndirectedView | null;
  /** Travel time and congestion charge per edge, built on first use. */
  charged: ChargedGraph | null;
}

/** The last DP table, reused while only the budget changes. */
let budgetCache: { source: number; target: number; maxBudget: number; table: BudgetTable } | null = null;

/** Budgets above this are not explored; the slider stops here. */
const MAX_BUDGET = 80;

let loaded: Loaded | null = null;

// Edge lengths were measured on unrounded OSM coordinates, while the node
// coordinates we compare against are rounded to 1e-6 degrees. Shaving 0.1% off
// the straight-line estimate keeps it below every real road length.
const HEURISTIC_SLACK = 0.999;

const api = {
  init(buffer: ArrayBuffer): { nodes: number; edges: number } {
    const graph = decodeRoadGraph(buffer);
    const time = new Float64Array(graph.edgeCount);
    let maxKmh = 0;
    for (let e = 0; e < graph.edgeCount; e++) {
      time[e] = travelTime(graph.length[e]!, graph.speed[e]!);
      maxKmh = Math.max(maxKmh, graph.speed[e]!);
    }
    loaded = {
      graph,
      reverse: reverseGraph(graph),
      byMetric: {
        distance: { ...graph, weights: graph.length },
        time: { ...graph, weights: time },
      },
      maxSpeed: maxKmh / 3.6,
      undirected: null,
      charged: null,
    };
    budgetCache = null;
    return { nodes: graph.nodeCount, edges: graph.edgeCount };
  },

  shortestPaths({ source, target, metric }: { source: number; target: number; metric: Metric }): PathRun[] {
    const { graph, reverse, byMetric, maxSpeed } = requireGraph();
    const g = byMetric[metric];
    const tLat = graph.lat[target]!;
    const tLon = graph.lon[target]!;
    const scale = HEURISTIC_SLACK / (metric === 'distance' ? 1 : maxSpeed);
    const h = (v: number) => haversine(graph.lat[v]!, graph.lon[v]!, tLat, tLon) * scale;

    const runners: Record<PathAlgorithm, (trace: boolean) => SearchResult> = {
      dijkstra: (trace) => dijkstra(g, source, target, { trace }),
      astar: (trace) => astar(g, source, target, h, { trace }),
      bidirectional: (trace) => bidirectionalDijkstra(g, reverse, source, target, { trace }),
    };

    return (Object.keys(runners) as PathAlgorithm[]).map((algorithm) => {
      const run = runners[algorithm];
      const timeMs = medianTime(() => run(false));
      const result = run(true);
      return {
        algorithm,
        cost: result.distance,
        pathEdges: Uint32Array.from(result.pathEdges),
        settled: result.settled,
        relaxed: result.relaxed,
        timeMs,
        traceNodes: result.trace!.settled,
        traceSides: result.trace!.side,
      };
    });
  },

  mst({ points, metric }: { points: MstPoint[]; metric: MstMetric }): MstRuns {
    const env = requireGraph();
    let distanceMs = 0;
    let weight: (i: number, j: number) => number;
    let route: ((i: number, j: number) => number[]) | null = null;

    if (metric === 'straight') {
      weight = (i, j) => haversine(points[i]!.lat, points[i]!.lon, points[j]!.lat, points[j]!.lon);
    } else {
      const t0 = performance.now();
      const streets = streetDistances(env, points);
      distanceMs = performance.now() - t0;
      weight = streets.distance;
      route = streets.route;
    }

    const g = completeGraph(points.length, weight);
    const k = kruskal(g);
    const p = prim(g);
    const kruskalMs = medianTime(() => kruskal(g));
    const primMs = medianTime(() => prim(g));

    let roads: MstRuns['roads'] = null;
    if (route) {
      const pairs = [...new Set([...k.tree, ...p.tree])];
      const offsets = [0];
      const edges: number[] = [];
      for (const e of pairs) {
        edges.push(...route(g.u[e]!, g.v[e]!));
        offsets.push(edges.length);
      }
      roads = {
        pair: Uint32Array.from(pairs),
        offsets: Uint32Array.from(offsets),
        edges: Uint32Array.from(edges),
      };
    }

    return {
      u: g.u as Uint32Array,
      v: g.v as Uint32Array,
      w: g.w as Float64Array,
      distanceMs,
      kruskal: {
        considered: k.considered,
        accepted: k.accepted,
        total: k.total,
        findSteps: k.findSteps,
        timeMs: kruskalMs,
      },
      prim: { tree: Uint32Array.from(p.tree), total: p.total, scanned: p.scanned, timeMs: primMs },
      roads,
    };
  },

  maxFlow({ source, sink }: { source: FlowZone; sink: FlowZone }): FlowRuns {
    const { graph } = requireGraph();
    const n = graph.nodeCount;
    const m = graph.edgeCount;
    const sources = zoneNodes(graph, source);
    const sinks = zoneNodes(graph, sink);
    if (sources.some((v) => sinks.includes(v))) {
      throw new Error('The two zones overlap. Move them apart or make them smaller.');
    }

    // Road edge e becomes flow edge e; super-source n and super-sink n + 1
    // connect to the zones with unlimited capacity.
    const capacity = new Float64Array(m);
    const net = new FlowNetwork(n + 2);
    for (let e = 0; e < m; e++) {
      capacity[e] = edgeCapacity(graph.roadClass[e]!, graph.lanes[e]!);
      net.addEdge(graph.sources[e]!, graph.targets[e]!, capacity[e]!);
    }
    const S = n;
    const T = n + 1;
    for (const v of sources) net.addEdge(S, v, Infinity);
    for (const v of sinks) net.addEdge(v, T, Infinity);

    const dinicMs = medianTime(() => {
      net.reset();
      dinic(net, S, T);
    }, { minRuns: 2, maxRuns: 9, budgetMs: 150 });
    const ekMs = medianTime(() => {
      net.reset();
      edmondsKarp(net, S, T);
    }, { minRuns: 1, maxRuns: 5, budgetMs: 300 });
    net.reset();
    const ek = edmondsKarp(net, S, T, { trace: true });
    net.reset();
    const result = dinic(net, S, T, { trace: true });
    // The nodes reachable from s in the residual graph are the same for every
    // maximum flow, so this one cut is the answer for both algorithms.
    const cut = minCut(net, S);

    return {
      value: result.value,
      sourceNodes: sources.length,
      sinkNodes: sinks.length,
      dinic: { phases: result.phases, paths: result.paths, timeMs: dinicMs },
      edmondsKarp: { paths: ek.paths, timeMs: ekMs },
      capacity,
      cutEdges: Uint32Array.from(cut.edges.filter((e) => e < m)),
      cutCapacity: cut.capacity,
      sourceSide: cut.sourceSide.slice(0, n),
      traces: { dinic: roadTrace(result.trace!, m), edmondsKarp: roadTrace(ek.trace!, m) },
    };
  },

  /** Points are in metres (a local projection), so this needs no graph. */
  closestPair({ points }: { points: Point[] }): ClosestPairRuns {
    const traced = closestPair(points, { trace: true });
    const brute = closestPairBrute(points);
    if (brute.distance !== traced.distance) throw new Error('Divide and conquer disagrees with brute force');
    return {
      pair: traced.pair,
      distance: traced.distance,
      divide: { comparisons: traced.comparisons, timeMs: medianTime(() => closestPair(points)) },
      brute: { comparisons: brute.comparisons, timeMs: medianTime(() => closestPairBrute(points)) },
      trace: traced.trace!,
    };
  },

  budgetRoute({ source, target, budget }: { source: number; target: number; budget: number }): BudgetRuns {
    const env = requireGraph();
    env.charged ??= { ...env.graph, time: env.byMetric.time.weights, charge: edgeCharges(env.graph) };
    const g = env.charged;

    let timeMs = 0;
    if (!budgetCache || budgetCache.source !== source || budgetCache.target !== target) {
      const fastest = dijkstra(env.byMetric.time, source, target);
      const fastestCharge = fastest.pathEdges.reduce((sum, e) => sum + g.charge[e]!, 0);
      const maxBudget = Math.min(MAX_BUDGET, fastestCharge);
      const t0 = performance.now();
      const table = budgetTable(g, source, maxBudget);
      timeMs = performance.now() - t0;
      budgetCache = { source, target, maxBudget, table };
    }
    const { table, maxBudget } = budgetCache;
    const unrestricted = dijkstra(env.byMetric.time, source, target);
    const route = routeWithin(g, table, target, Math.max(0, Math.min(budget, maxBudget)));

    const n = env.graph.nodeCount;
    const nodes = route ? Uint32Array.from(route.states, (st) => st.node) : new Uint32Array(0);
    const values = new Float64Array((maxBudget + 1) * nodes.length);
    for (let c = 0; c <= maxBudget; c++)
      for (let i = 0; i < nodes.length; i++) values[c * nodes.length + i] = table.time[c * n + nodes[i]!]!;

    return {
      maxBudget,
      fastest: {
        time: unrestricted.distance,
        charge: unrestricted.pathEdges.reduce((sum, e) => sum + g.charge[e]!, 0),
        edges: Uint32Array.from(unrestricted.pathEdges),
      },
      curve: bestByBudget(table, target),
      route: route && {
        time: route.time,
        charge: route.charge,
        edges: Uint32Array.from(route.edges),
        nodes,
        layers: Uint16Array.from(route.states, (st) => st.layer),
      },
      table: values,
      states: n * (maxBudget + 1),
      relaxations: table.relaxations,
      timeMs,
    };
  },
};

function streetDistances(env: Loaded, points: MstPoint[]) {
  env.undirected ??= undirectedView(env.graph, env.graph.length);
  const view = env.undirected;
  const trees = points.map((p) => shortestPathTree(view.graph, p.node));
  const distance = (i: number, j: number) => trees[i]!.dist[points[j]!.node]!;

  /** Road edges from point i to point j, read off i's shortest-path tree. */
  const route = (i: number, j: number): number[] => {
    const { parentNode, parentEdge } = trees[i]!;
    const edges: number[] = [];
    for (let x = points[j]!.node; parentNode[x]! >= 0; x = parentNode[x]!) {
      edges.push(view.original[parentEdge[x]!]!);
    }
    return edges;
  };
  return { distance, route };
}

/** Drops the super-source and super-sink arcs (edge ids >= m) from a flow trace. */
function roadTrace(trace: FlowTrace, m: number): RoadFlowTrace {
  const offsets = [0];
  const edges: number[] = [];
  const backward: number[] = [];
  for (let k = 0; k < trace.amount.length; k++) {
    for (let i = trace.offsets[k]!; i < trace.offsets[k + 1]!; i++) {
      const arc = trace.arcs[i]!;
      if (arc >> 1 >= m) continue;
      edges.push(arc >> 1);
      backward.push(arc & 1);
    }
    offsets.push(edges.length);
  }
  return {
    offsets: Uint32Array.from(offsets),
    edges: Uint32Array.from(edges),
    backward: Uint8Array.from(backward),
    amount: trace.amount,
    phaseStart: trace.phaseStart,
  };
}

/** Intersections within the zone's radius; always at least the nearest one. */
function zoneNodes(graph: RoadGraph, zone: FlowZone): number[] {
  const inside: number[] = [];
  let nearest = 0;
  let nearestD = Infinity;
  for (let v = 0; v < graph.nodeCount; v++) {
    const d = haversine(zone.lat, zone.lon, graph.lat[v]!, graph.lon[v]!);
    if (d <= zone.radius) inside.push(v);
    if (d < nearestD) [nearest, nearestD] = [v, d];
  }
  return inside.length > 0 ? inside : [nearest];
}

function requireGraph(): Loaded {
  if (!loaded) throw new Error('Planner worker used before init');
  return loaded;
}

export type PlannerApi = typeof api;

exposeApi(api);
