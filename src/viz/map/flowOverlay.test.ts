import { describe, expect, it } from 'vitest';
import { cutSides, FlowState, flowTimeline, PathKind, phaseAt } from './flowOverlay';

// Three road edges, capacities 2, 1, 2. Path 1 pushes 1 over edges 0 and 1
// (saturating 1); path 2 pushes 1 over edge 0, then back over edge 1
// (cancelling it), then over edge 2.
const runs = {
  capacity: Float64Array.from([2, 1, 2]),
  trace: {
    offsets: Uint32Array.from([0, 2, 5]),
    edges: Uint32Array.from([0, 1, 0, 1, 2]),
    backward: Uint8Array.from([0, 0, 0, 1, 0]),
    amount: Float64Array.from([1, 1]),
    phaseStart: Uint32Array.from([0, 1]),
  },
};

function intervalsOf(t: ReturnType<typeof flowTimeline>['states'], edge: number) {
  return t.edges.flatMap((e, i) => (e === edge ? [[t.order[i], t.until[i], t.kind[i]]] : []));
}

describe('flowTimeline', () => {
  it('tracks carrying, saturated and cancelled flow per edge', () => {
    const { states } = flowTimeline(runs);
    expect(intervalsOf(states, 0)).toEqual([
      [1, 2, FlowState.Carrying],
      [2, Infinity, FlowState.Saturated],
    ]);
    // Edge 1 is saturated by path 1, then emptied by path 2.
    expect(intervalsOf(states, 1)).toEqual([[1, 2, FlowState.Saturated]]);
    expect(intervalsOf(states, 2)).toEqual([[2, Infinity, FlowState.Carrying]]);
  });

  it('highlights each path for one step, marking cancellations', () => {
    const { paths } = flowTimeline(runs);
    expect(paths.order).toEqual([1, 1, 2, 2, 2]);
    expect(paths.until).toEqual([2, 2, 3, 3, 3]);
    expect(paths.kind).toEqual([0, 0, 0, PathKind.Cancel, 0]);
  });
});

describe('cutSides', () => {
  it('keeps only edges with both ends on one side', () => {
    const graph = {
      sources: Uint32Array.from([0, 1, 2]),
      targets: Uint32Array.from([1, 2, 3]),
      edgeCount: 3,
    };
    const sides = cutSides(graph, Uint8Array.from([1, 1, 0, 0]), 7);
    expect(sides.edges).toEqual([0, 2]);
    expect(sides.kind).toEqual([0, 1]);
    expect(sides.order).toEqual([7, 7]);
  });
});

describe('phaseAt', () => {
  it('finds the phase of the most recent path', () => {
    const starts = Uint32Array.from([0, 3, 4]);
    expect(phaseAt(starts, 0)).toBe(0);
    expect(phaseAt(starts, 3)).toBe(0); // paths 0..2 are phase 0
    expect(phaseAt(starts, 4)).toBe(1);
    expect(phaseAt(starts, 9)).toBe(2);
  });
});
