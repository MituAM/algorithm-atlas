import type { FlowTrace } from '../../algorithms/flow/maxflow';

/**
 * Discrete steps of a traced max-flow run:
 *   start → for each phase: its level graph, then each augmenting path → done.
 * A path step shows the residual graph *before* that path is applied; the
 * next step shows the result.
 */
export type FlowEvent =
  | { kind: 'start' }
  | { kind: 'levels'; phase: number }
  | { kind: 'path'; path: number; phase: number }
  | { kind: 'done' };

export function flowEvents(trace: FlowTrace): FlowEvent[] {
  const events: FlowEvent[] = [{ kind: 'start' }];
  const paths = trace.amount.length;
  for (let phase = 0; phase < trace.phaseStart.length; phase++) {
    if (trace.levels) events.push({ kind: 'levels', phase });
    const end = trace.phaseStart[phase + 1] ?? paths;
    for (let path = trace.phaseStart[phase]!; path < end; path++) events.push({ kind: 'path', path, phase });
  }
  events.push({ kind: 'done' });
  return events;
}

/** How many paths have been applied when `event` is on screen. */
export function pathsApplied(events: readonly FlowEvent[], index: number, totalPaths: number): number {
  const event = events[index];
  if (!event || event.kind === 'start') return 0;
  if (event.kind === 'done') return totalPaths;
  if (event.kind === 'path') return event.path;
  // A level graph is built after every earlier phase's paths.
  for (let i = index + 1; i < events.length; i++) {
    const next = events[i]!;
    if (next.kind === 'path') return next.path;
    if (next.kind === 'done') return totalPaths;
  }
  return totalPaths;
}

/** Flow on every edge after the first `count` paths. */
export function flowAfter(trace: FlowTrace, edgeCount: number, count: number): Float64Array {
  const flow = new Float64Array(edgeCount);
  for (let k = 0; k < count; k++) {
    for (let i = trace.offsets[k]!; i < trace.offsets[k + 1]!; i++) {
      const arc = trace.arcs[i]!;
      flow[arc >> 1]! += arc & 1 ? -trace.amount[k]! : trace.amount[k]!;
    }
  }
  return flow;
}

export function pathArcs(trace: FlowTrace, path: number): number[] {
  return Array.from(trace.arcs.subarray(trace.offsets[path], trace.offsets[path + 1]));
}
