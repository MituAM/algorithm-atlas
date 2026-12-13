import type { FlowNetwork } from './FlowNetwork';

/**
 * Augmenting paths in the order they were applied. Path k uses the arcs
 * arcs[offsets[k]..offsets[k+1]] (source to sink) and carries amount[k].
 * Phases group paths found on the same level graph (Dinic) or are one path
 * each (Edmonds-Karp).
 */
export interface FlowTrace {
  offsets: Uint32Array;
  arcs: Uint32Array;
  amount: Float64Array;
  /** Index of the first path of each phase. */
  phaseStart: Uint32Array;
  /** BFS level of every node at the start of each phase, if requested. */
  levels?: Int32Array[];
}

export interface MaxFlowResult {
  value: number;
  phases: number;
  paths: number;
  trace?: FlowTrace;
}

export interface MaxFlowOptions {
  trace?: boolean;
  /** Also record the level graph of every phase (for small networks). */
  traceLevels?: boolean;
}

class TraceBuilder {
  offsets = [0];
  arcs: number[] = [];
  amount: number[] = [];
  phaseStart: number[] = [];
  levels: Int32Array[] = [];

  path(arcs: readonly number[], amount: number) {
    this.arcs.push(...arcs);
    this.offsets.push(this.arcs.length);
    this.amount.push(amount);
  }

  finish(withLevels: boolean): FlowTrace {
    return {
      offsets: Uint32Array.from(this.offsets),
      arcs: Uint32Array.from(this.arcs),
      amount: Float64Array.from(this.amount),
      phaseStart: Uint32Array.from(this.phaseStart),
      levels: withLevels ? this.levels : undefined,
    };
  }
}

function check(net: FlowNetwork, s: number, t: number) {
  if (s === t) throw new RangeError('Source and sink must differ');
  for (const v of [s, t]) {
    if (!Number.isInteger(v) || v < 0 || v >= net.nodeCount) throw new RangeError(`${v} is not a node`);
  }
}

function augment(net: FlowNetwork, arcs: readonly number[]): number {
  let bottleneck = Infinity;
  for (const a of arcs) bottleneck = Math.min(bottleneck, net.residual[a]!);
  if (bottleneck === Infinity) {
    throw new RangeError('Unbounded flow: there is a source-to-sink path of unlimited capacity');
  }
  for (const a of arcs) {
    net.residual[a]! -= bottleneck;
    net.residual[a ^ 1]! += bottleneck;
  }
  return bottleneck;
}

/**
 * Dinic's algorithm. Each phase builds the BFS level graph of the residual
 * network and saturates it with a blocking flow, found by DFS with a
 * current-arc pointer per node so dead ends are never retried in the same
 * phase. The sink's level strictly increases between phases, so there are at
 * most n - 1 phases, each O(nm): O(n²m) overall, and much faster on road-like
 * graphs in practice.
 *
 * Mutates `net` (its residual capacities hold the final flow).
 */
export function dinic(net: FlowNetwork, s: number, t: number, options: MaxFlowOptions = {}): MaxFlowResult {
  check(net, s, t);
  const n = net.nodeCount;
  const level = new Int32Array(n);
  const current = new Int32Array(n);
  const queue = new Int32Array(n);
  const trace = options.trace ? new TraceBuilder() : null;
  let value = 0;
  let phases = 0;
  let paths = 0;

  const bfs = (): boolean => {
    level.fill(-1);
    level[s] = 0;
    let headQ = 0;
    let tailQ = 0;
    queue[tailQ++] = s;
    while (headQ < tailQ) {
      const u = queue[headQ++]!;
      // Nodes at the sink's level or deeper can't be on a shortest path to it.
      if (level[t] !== -1 && level[u]! >= level[t]!) break;
      for (let a = net.head[u]!; a !== -1; a = net.next[a]!) {
        const v = net.to[a]!;
        if (level[v] === -1 && net.residual[a]! > 0) {
          level[v] = level[u]! + 1;
          queue[tailQ++] = v;
        }
      }
    }
    return level[t] !== -1;
  };

  while (bfs()) {
    phases++;
    trace?.phaseStart.push(paths);
    if (options.traceLevels) trace?.levels.push(level.slice());
    current.set(net.head);

    // Repeated DFS from s in the level graph; `stack` holds the arcs of the
    // partial path. On a dead end the node is cut out of the level graph.
    const stack: number[] = [];
    let v = s;
    for (;;) {
      if (v === t) {
        const amount = augment(net, stack);
        value += amount;
        paths++;
        trace?.path(stack, amount);
        stack.length = 0;
        v = s;
        continue;
      }
      let a = current[v]!;
      while (a !== -1 && !(net.residual[a]! > 0 && level[net.to[a]!] === level[v]! + 1)) a = net.next[a]!;
      current[v] = a;
      if (a !== -1) {
        stack.push(a);
        v = net.to[a]!;
        continue;
      }
      // Dead end: retreat and skip the arc that led here.
      level[v] = -1;
      if (stack.length === 0) break;
      const back = stack.pop()!;
      v = net.from(back);
      current[v] = net.next[current[v]!]!;
    }
  }

  return { value, phases, paths, trace: trace?.finish(!!options.traceLevels) };
}

/**
 * Edmonds-Karp: Ford-Fulkerson with the shortest (fewest-arc) augmenting path,
 * found by BFS. O(nm²): at most O(nm) augmentations of O(m) each. Kept as the
 * textbook baseline to compare Dinic against.
 */
export function edmondsKarp(net: FlowNetwork, s: number, t: number, options: MaxFlowOptions = {}): MaxFlowResult {
  check(net, s, t);
  const n = net.nodeCount;
  const via = new Int32Array(n);
  const queue = new Int32Array(n);
  const trace = options.trace ? new TraceBuilder() : null;
  let value = 0;
  let paths = 0;

  for (;;) {
    via.fill(-1);
    via[s] = -2;
    let headQ = 0;
    let tailQ = 0;
    queue[tailQ++] = s;
    while (headQ < tailQ && via[t] === -1) {
      const u = queue[headQ++]!;
      for (let a = net.head[u]!; a !== -1; a = net.next[a]!) {
        const v = net.to[a]!;
        if (via[v] === -1 && net.residual[a]! > 0) {
          via[v] = a;
          queue[tailQ++] = v;
        }
      }
    }
    if (via[t] === -1) break;

    const arcs: number[] = [];
    for (let v = t; v !== s; v = net.from(via[v]!)) arcs.push(via[v]!);
    arcs.reverse();
    const amount = augment(net, arcs);
    trace?.phaseStart.push(paths);
    trace?.path(arcs, amount);
    value += amount;
    paths++;
  }
  return { value, phases: paths, paths, trace: trace?.finish(false) };
}

export interface MinCut {
  /** 1 for nodes still reachable from s in the residual graph. */
  sourceSide: Uint8Array;
  /** Edges from the source side to the sink side; all saturated. */
  edges: number[];
  capacity: number;
}

/**
 * After a maximum flow, the nodes reachable from s through arcs with spare
 * capacity form the source side of a minimum cut.
 */
export function minCut(net: FlowNetwork, s: number): MinCut {
  const sourceSide = new Uint8Array(net.nodeCount);
  const queue = [s];
  sourceSide[s] = 1;
  while (queue.length > 0) {
    const u = queue.pop()!;
    for (let a = net.head[u]!; a !== -1; a = net.next[a]!) {
      const v = net.to[a]!;
      if (!sourceSide[v] && net.residual[a]! > 0) {
        sourceSide[v] = 1;
        queue.push(v);
      }
    }
  }
  const edges: number[] = [];
  let capacity = 0;
  for (let e = 0; e < net.edgeCount; e++) {
    if (sourceSide[net.from(2 * e)] && !sourceSide[net.to[2 * e]!]) {
      edges.push(e);
      capacity += net.capacity[e]!;
    }
  }
  return { sourceSide, edges, capacity };
}
