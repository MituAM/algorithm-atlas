import { describe, expect, it } from 'vitest';
import { decodeRoadGraph, edgeCoordinates, encodeRoadGraph, type RoadGraphSource } from './roadGraph';

// Edges in CSR order: 0->1, 1->2, 1->0, 2->0. Edge 2 (1->0) reuses segment 0 reversed.
const sample: RoadGraphSource = {
  lat: [44.4, 44.41, 44.42],
  lon: [26.1, 26.11, 26.1],
  offsets: [0, 1, 3, 4],
  targets: [1, 2, 0, 0],
  length: [1200.5, 900, 1200.5, 2000],
  speed: [50, 30, 50, 50],
  lanes: [2, 1, 2, 1],
  roadClass: [2, 6, 2, 3],
  shapeRef: [0 << 1, 1 << 1, (0 << 1) | 1, 2 << 1],
  shapeStart: [0, 2, 2, 3],
  shapeLat: [44.403, 44.406, 44.415],
  shapeLon: [26.102, 26.105, 26.104],
};

describe('road graph binary format', () => {
  it('round-trips every field', () => {
    const g = decodeRoadGraph(encodeRoadGraph(sample));
    expect(g.nodeCount).toBe(3);
    expect(g.edgeCount).toBe(4);
    expect(Array.from(g.lat)).toEqual(sample.lat);
    expect(Array.from(g.lon)).toEqual(sample.lon);
    expect(Array.from(g.targets)).toEqual(sample.targets);
    expect(Array.from(g.sources)).toEqual([0, 1, 1, 2]);
    expect(g.length[0]).toBeCloseTo(1200.5, 3);
    expect(Array.from(g.speed)).toEqual(sample.speed);
    expect(Array.from(g.lanes)).toEqual(sample.lanes);
    expect(Array.from(g.roadClass)).toEqual(sample.roadClass);
  });

  it('walks shared geometry backwards for the reverse edge', () => {
    const g = decodeRoadGraph(encodeRoadGraph(sample));
    expect(edgeCoordinates(g, 0)).toEqual([
      [26.1, 44.4],
      [26.102, 44.403],
      [26.105, 44.406],
      [26.11, 44.41],
    ]);
    expect(edgeCoordinates(g, 2)).toEqual([
      [26.11, 44.41],
      [26.105, 44.406],
      [26.102, 44.403],
      [26.1, 44.4],
    ]);
    expect(edgeCoordinates(g, 1)).toEqual([
      [26.11, 44.41],
      [26.1, 44.42],
    ]);
  });

  it('rejects files that are not road graphs', () => {
    expect(() => decodeRoadGraph(new ArrayBuffer(64))).toThrow(/Not a road graph/);
    const truncated = encodeRoadGraph(sample).slice(0, 60);
    expect(() => decodeRoadGraph(truncated)).toThrow(/truncated/);
  });
});
