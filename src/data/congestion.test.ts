import { describe, expect, it } from 'vitest';
import { CHARGE_ZONE, edgeCharges } from './congestion';
import { decodeRoadGraph, encodeRoadGraph } from './roadGraph';
import { RoadClass } from './roadModel';

// Three edges: a primary road in the zone, the same road far away, and a residential street in the zone.
const graph = decodeRoadGraph(
  encodeRoadGraph({
    lat: [CHARGE_ZONE.lat, CHARGE_ZONE.lat + 0.004, 44.6, 44.604],
    lon: [CHARGE_ZONE.lon, CHARGE_ZONE.lon, 26.3, 26.3],
    offsets: [0, 2, 2, 3, 3],
    targets: [1, 1, 3],
    length: [440, 440, 440],
    speed: [50, 30, 50],
    lanes: [2, 1, 2],
    roadClass: [RoadClass.Primary, RoadClass.Residential, RoadClass.Primary],
    shapeRef: [0, 2, 4],
    shapeStart: [0, 0, 0, 0],
    shapeLat: [],
    shapeLon: [],
  }),
);

describe('congestion charge', () => {
  it('charges only major roads inside the zone, one credit per 100 m', () => {
    expect(Array.from(edgeCharges(graph))).toEqual([4, 0, 0]);
  });
});
