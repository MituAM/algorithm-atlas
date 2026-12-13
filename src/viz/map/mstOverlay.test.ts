import { describe, expect, it } from 'vitest';
import { decodeRoadGraph, encodeRoadGraph } from '../../data/roadGraph';
import type { MstRuns } from '../../workers/planner.worker';
import { componentsAfter, MstKind, mstPolylines } from './mstOverlay';

const graph = decodeRoadGraph(
  encodeRoadGraph({
    lat: [44.4, 44.41],
    lon: [26.1, 26.11],
    offsets: [0, 1, 1],
    targets: [1],
    length: [1500],
    speed: [50],
    lanes: [1],
    roadClass: [3],
    shapeRef: [0],
    shapeStart: [0, 1],
    shapeLat: [44.405],
    shapeLon: [26.102],
  }),
);

// Three points, pairs (0,1), (0,2), (1,2). Kruskal takes 0 and 1, rejects nothing
// before finishing; a second scenario below adds a rejection.
const points = [
  { lat: 44.4, lon: 26.1 },
  { lat: 44.41, lon: 26.11 },
  { lat: 44.42, lon: 26.1 },
];

function runs(over: Partial<MstRuns> = {}): MstRuns {
  return {
    u: Uint32Array.from([0, 0, 1]),
    v: Uint32Array.from([1, 2, 2]),
    w: Float64Array.from([1, 3, 2]),
    distanceMs: 0,
    kruskal: {
      considered: Uint32Array.from([0, 2]),
      accepted: Uint8Array.from([1, 1]),
      total: 3,
      findSteps: 0,
      timeMs: 0,
    },
    prim: { tree: Uint32Array.from([0, 2]), total: 3, scanned: 6, timeMs: 0 },
    roads: null,
    ...over,
  };
}

describe('mstPolylines', () => {
  it('draws straight chords for Kruskal and marks rejected links', () => {
    const r = runs({
      kruskal: {
        considered: Uint32Array.from([0, 2, 1]),
        accepted: Uint8Array.from([1, 0, 1]),
        total: 4,
        findSteps: 0,
        timeMs: 0,
      },
    });
    const lines = mstPolylines(r, 'kruskal', points, graph);
    expect(lines.map((l) => [l.order, l.kind])).toEqual([
      [1, MstKind.Tree],
      [2, MstKind.Rejected],
      [3, MstKind.Tree],
    ]);
    expect(lines[0]!.coords).toEqual([
      [26.1, 44.4],
      [26.11, 44.41],
    ]);
  });

  it('follows the street path for tree links when roads are given', () => {
    const r = runs({ roads: { pair: Uint32Array.from([0]), offsets: Uint32Array.from([0, 1]), edges: Uint32Array.from([0]) } });
    const lines = mstPolylines(r, 'prim', points, graph);
    // Pair 0 uses road edge 0 (three points with its bend); pair 2 has no road, so a chord.
    expect(lines[0]!.coords).toHaveLength(3);
    expect(lines[1]!.coords).toHaveLength(2);
    expect(lines.map((l) => l.order)).toEqual([1, 2]);
  });
});

describe('componentsAfter', () => {
  it('drops by one for each accepted link', () => {
    expect(Array.from(componentsAfter(4, Uint8Array.from([1, 0, 1, 1])))).toEqual([4, 3, 3, 2, 1]);
  });
});
