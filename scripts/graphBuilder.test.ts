import { describe, expect, it } from 'vitest';
import { decodeRoadGraph, edgeCoordinates, encodeRoadGraph } from '../src/data/roadGraph.ts';
import { buildRoadGraph, douglasPeucker, type Coordinates, type OsmWay } from './graphBuilder.ts';

// A small grid of OSM nodes spaced ~100 m apart.
//
//   1 --- 2 --- 3
//   |           |
//   4 --- 5 --- 6        7 --- 8   (separate two-way street, not connected)
function coords(): Coordinates {
  const step = 0.0009;
  const pos: Record<number, [number, number]> = {
    1: [0, 0], 2: [0, 1], 3: [0, 2],
    4: [1, 0], 5: [1, 1], 6: [1, 2],
    7: [1, 5], 8: [1, 6],
  };
  return new Map(
    Object.entries(pos).map(([id, [r, c]]) => [
      Number(id),
      { lat: 44.43 - r * step, lon: 26.1 + c * step * 1.4 },
    ]),
  );
}

const residential = { highway: 'residential' };

describe('buildRoadGraph', () => {
  it('only keeps junctions and way ends as vertices', () => {
    const ways: OsmWay[] = [
      { id: 10, nodes: [1, 2, 3], tags: residential }, // 2 is only shape
      { id: 11, nodes: [3, 6], tags: residential },
      { id: 12, nodes: [6, 5, 4], tags: residential },
      { id: 13, nodes: [4, 1], tags: residential },
    ];
    const { graph, osmIds, stats } = buildRoadGraph(ways, coords(), { simplifyTolerance: 0 });
    expect(new Set(osmIds)).toEqual(new Set([1, 3, 6, 4]));
    expect(graph.targets.length).toBe(8); // four two-way segments
    expect(stats.shapePointsBeforeSimplify).toBe(2); // nodes 2 and 5
    expect(graph.shapeLat.length).toBe(0); // both lie on straight lines, so they simplify away
  });

  it('respects oneway and drops the parts that are not strongly connected', () => {
    const ways: OsmWay[] = [
      { id: 10, nodes: [1, 3], tags: { ...residential, oneway: 'yes' } },
      { id: 11, nodes: [3, 6], tags: { ...residential, oneway: 'yes' } },
      { id: 12, nodes: [6, 4], tags: { ...residential, oneway: 'yes' } },
      { id: 13, nodes: [4, 1], tags: { ...residential, oneway: 'yes' } },
      // dead-end oneway spur: 1 -> 2 can never return
      { id: 14, nodes: [1, 2], tags: { ...residential, oneway: 'yes' } },
      // isolated street elsewhere
      { id: 15, nodes: [7, 8], tags: residential },
    ];
    const { graph, osmIds } = buildRoadGraph(ways, coords(), { simplifyTolerance: 0 });
    expect(new Set(osmIds)).toEqual(new Set([1, 3, 6, 4]));
    expect(graph.targets.length).toBe(4);
  });

  it('produces edge geometry that starts and ends at its vertices', () => {
    const ways: OsmWay[] = [
      { id: 10, nodes: [1, 2, 3, 6, 5, 4, 1], tags: residential }, // closed ring
      { id: 11, nodes: [2, 5], tags: residential },
    ];
    const { graph } = buildRoadGraph(ways, coords(), { simplifyTolerance: 0 });
    const g = decodeRoadGraph(encodeRoadGraph(graph));
    for (let e = 0; e < g.edgeCount; e++) {
      const line = edgeCoordinates(g, e);
      const u = g.sources[e]!;
      const v = g.targets[e]!;
      expect(line[0]![0]).toBeCloseTo(g.lon[u]!, 6);
      expect(line[0]![1]).toBeCloseTo(g.lat[u]!, 6);
      expect(line.at(-1)![0]).toBeCloseTo(g.lon[v]!, 6);
      expect(line.at(-1)![1]).toBeCloseTo(g.lat[v]!, 6);
    }
  });
});

describe('douglasPeucker', () => {
  it('drops points within tolerance and keeps real corners', () => {
    const line = [
      { lat: 44.4, lon: 26.1 },
      { lat: 44.40001, lon: 26.101 }, // ~1 m off the straight line
      { lat: 44.4, lon: 26.102 },
      { lat: 44.41, lon: 26.102 }, // a corner ~1 km away
    ];
    const out = douglasPeucker(line, 5);
    expect(out).toEqual([line[0], line[2], line[3]]);
  });
});
