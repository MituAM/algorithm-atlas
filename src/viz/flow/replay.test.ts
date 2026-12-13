import { describe, expect, it } from 'vitest';
import { FlowNetwork } from '../../algorithms/flow/FlowNetwork';
import { dinic } from '../../algorithms/flow/maxflow';
import { flowAfter, flowEvents, pathArcs, pathsApplied } from './replay';

function diamond() {
  // s=0, a=1, b=2, t=3 with a cross edge; Dinic needs two phases here.
  const net = new FlowNetwork(4);
  net.addEdge(0, 1, 2); // 0
  net.addEdge(1, 3, 1); // 1
  net.addEdge(1, 2, 1); // 2
  net.addEdge(2, 3, 1); // 3
  net.addEdge(0, 2, 1); // 4
  return net;
}

describe('flow replay', () => {
  it('lists start, each phase with its paths, and done', () => {
    const net = diamond();
    const { trace } = dinic(net, 0, 3, { trace: true, traceLevels: true });
    const events = flowEvents(trace!);
    expect(events[0]).toEqual({ kind: 'start' });
    expect(events.at(-1)).toEqual({ kind: 'done' });
    expect(events.filter((e) => e.kind === 'levels')).toHaveLength(trace!.phaseStart.length);
    expect(events.filter((e) => e.kind === 'path')).toHaveLength(trace!.amount.length);
  });

  it('counts applied paths for every event', () => {
    const net = diamond();
    const { trace, paths } = dinic(net, 0, 3, { trace: true, traceLevels: true });
    const events = flowEvents(trace!);
    const applied = events.map((_, i) => pathsApplied(events, i, paths));
    expect(applied[0]).toBe(0);
    expect(applied.at(-1)).toBe(paths);
    // Non-decreasing, and a path step shows the state before that path.
    for (let i = 1; i < applied.length; i++) expect(applied[i]!).toBeGreaterThanOrEqual(applied[i - 1]!);
    events.forEach((e, i) => {
      if (e.kind === 'path') expect(applied[i]).toBe(e.path);
    });
  });

  it('rebuilds the final flow from the trace', () => {
    const net = diamond();
    const { trace, paths } = dinic(net, 0, 3, { trace: true });
    const flow = flowAfter(trace!, net.edgeCount, paths);
    for (let e = 0; e < net.edgeCount; e++) expect(flow[e]).toBe(net.flow(e));
    expect(pathArcs(trace!, 0)[0]! >> 1).toBeLessThan(net.edgeCount);
  });
});
