import { describe, expect, it } from 'vitest';
import { decodeRoadGraph, encodeRoadGraph } from '../../data/roadGraph';
import { mercatorX, mercatorY, translateMatrix } from './mercator';
import { explorationSegments, pathSegments } from './searchOverlay';
import { buildSegments, polylineSegments, undirectedEdges } from './segments';

// 0 <-> 1 (segment 0 with one shape point), 1 -> 2 (segment 1, straight).
const graph = decodeRoadGraph(
  encodeRoadGraph({
    lat: [44.40, 44.41, 44.42],
    lon: [26.10, 26.11, 26.12],
    offsets: [0, 1, 3, 3],
    targets: [1, 0, 2],
    length: [1500, 1500, 1400],
    speed: [50, 50, 30],
    lanes: [1, 1, 1],
    roadClass: [3, 3, 6],
    shapeRef: [0 << 1, (0 << 1) | 1, 1 << 1],
    shapeStart: [0, 1, 1],
    shapeLat: [44.405],
    shapeLon: [26.102],
  }),
);
const origin = { x: mercatorX(26.1), y: mercatorY(44.4) };

describe('segment buffers', () => {
  it('emits one piece per straight stretch of each edge', () => {
    const buf = buildSegments(graph, [0, 2], (i) => ({ order: i + 1, kind: i }), origin);
    expect(buf.count).toBe(3); // edge 0 has a bend, edge 2 is straight
    expect(Array.from(buf.order)).toEqual([1, 1, 2]);
    expect(Array.from(buf.kind)).toEqual([0, 0, 1]);
    // First piece starts at node 0, which is the origin.
    expect(buf.ends[0]).toBeCloseTo(0, 9);
    expect(buf.ends[1]).toBeCloseTo(0, 9);
  });

  it('draws each road segment once for the base network', () => {
    expect(Array.from(undirectedEdges(graph))).toEqual([0, 2]);
  });

  it('lights up out-edges forwards and in-edges backwards', () => {
    // Forward search settles node 1 first; backward search settles node 1 next.
    const buf = explorationSegments(graph, Uint32Array.from([1, 1]), Uint8Array.from([0, 1]));
    // Out-edges of 1: edges 1 (2 pieces) and 2 (1 piece) at step 1.
    // In-edges of 1: edge 0 (2 pieces) at step 2, kind 1.
    expect(Array.from(buf.order)).toEqual([1, 1, 1, 2, 2]);
    expect(Array.from(buf.kind)).toEqual([0, 0, 0, 1, 1]);
  });

  it('makes the route appear at the last step', () => {
    const buf = pathSegments(graph, [0, 2], 42);
    expect(new Set(buf.order)).toEqual(new Set([42]));
  });
});

describe('mercator helpers', () => {
  it('maps the antimeridian and the equator to the expected world units', () => {
    expect(mercatorX(-180)).toBe(0);
    expect(mercatorX(180)).toBe(1);
    expect(mercatorY(0)).toBeCloseTo(0.5, 12);
  });

  it('folds an origin offset into the matrix', () => {
    // A matrix that scales x by 2 and y by 3.
    const m = [2, 0, 0, 0, 0, 3, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const t = translateMatrix(m, 0.5, 0.25);
    // m · translate(0.5, 0.25) maps (0, 0) to (1, 0.75).
    expect(t[12]).toBeCloseTo(1, 6);
    expect(t[13]).toBeCloseTo(0.75, 6);
    expect(t[0]).toBe(2);
  });
});

describe('polylineSegments', () => {
  it('splits each line into straight pieces with its order and kind', () => {
    const buf = polylineSegments(
      [
        { coords: [[26.1, 44.4], [26.11, 44.41], [26.12, 44.4]], order: 3, kind: 1 },
        { coords: [[26.1, 44.4]], order: 1, kind: 0 }, // a single point draws nothing
      ],
      origin,
    );
    expect(buf.count).toBe(2);
    expect(Array.from(buf.order)).toEqual([3, 3]);
    expect(Array.from(buf.kind)).toEqual([1, 1]);
  });
});
