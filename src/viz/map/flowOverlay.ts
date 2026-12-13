import type { RoadFlowTrace } from '../../workers/planner.worker';

export const FlowState = { Carrying: 0, Saturated: 1 } as const;
export const PathKind = { Forward: 0, Cancel: 1 } as const;
export const SideKind = { Source: 0, Sink: 1 } as const;

/** Road edges with draw timing; `kind` indexes the layer's palette. */
export interface TimedEdges {
  edges: number[];
  order: number[];
  until: number[];
  kind: number[];
}

function timed(): TimedEdges {
  return { edges: [], order: [], until: [], kind: [] };
}

function push(t: TimedEdges, edge: number, order: number, until: number, kind: number) {
  t.edges.push(edge);
  t.order.push(order);
  t.until.push(until);
  t.kind.push(kind);
}

/**
 * Replays Dinic's augmenting paths. Step k means "k paths applied"; an edge is
 * shown carrying flow or saturated for exactly the steps where that is true,
 * so cancelled flow disappears again. Each path is highlighted during the step
 * right after it was applied.
 */
export function flowTimeline(runs: { trace: RoadFlowTrace; capacity: Float64Array }): {
  states: TimedEdges;
  paths: TimedEdges;
} {
  const { offsets, edges, backward, amount } = runs.trace;
  const capacity = runs.capacity;
  const flow = new Float64Array(capacity.length);
  const state = new Int8Array(capacity.length).fill(-1);
  const since = new Float64Array(capacity.length);
  const states = timed();
  const paths = timed();
  const pathCount = amount.length;

  for (let k = 0; k < pathCount; k++) {
    const step = k + 1;
    for (let i = offsets[k]!; i < offsets[k + 1]!; i++) {
      const e = edges[i]!;
      const cancel = backward[i] === 1;
      flow[e]! += cancel ? -amount[k]! : amount[k]!;
      push(paths, e, step, step + 1, cancel ? PathKind.Cancel : PathKind.Forward);

      const next = flow[e]! <= 1e-9 ? -1 : flow[e]! >= capacity[e]! - 1e-9 ? FlowState.Saturated : FlowState.Carrying;
      if (next !== state[e]) {
        if (state[e] !== -1) push(states, e, since[e]!, step, state[e]!);
        state[e] = next;
        since[e] = step;
      }
    }
  }
  for (let e = 0; e < capacity.length; e++) {
    if (state[e] !== -1) push(states, e, since[e]!, Infinity, state[e]!);
  }
  return { states, paths };
}

/**
 * Final picture: every road with both ends on the same side of the cut,
 * tinted by side, appearing once all paths are applied.
 */
export function cutSides(
  graph: { sources: Uint32Array; targets: Uint32Array; edgeCount: number },
  sourceSide: Uint8Array,
  appearAt: number,
): TimedEdges {
  const out = timed();
  for (let e = 0; e < graph.edgeCount; e++) {
    const a = sourceSide[graph.sources[e]!];
    const b = sourceSide[graph.targets[e]!];
    if (a === b) push(out, e, appearAt, Infinity, a ? SideKind.Source : SideKind.Sink);
  }
  return out;
}

/** Index of the phase that path `step - 1` belongs to (0-based). */
export function phaseAt(phaseStart: Uint32Array, step: number): number {
  let lo = 0;
  let hi = phaseStart.length - 1;
  const path = Math.max(0, step - 1);
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (phaseStart[mid]! <= path) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
