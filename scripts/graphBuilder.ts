// Turns OSM ways into the routing graph shipped with the app.
//
// 1. A node becomes a graph vertex when it is a way endpoint or is shared by
//    more than one way; everything in between is just road shape.
// 2. Each stretch between two vertices is a segment, giving one or two directed
//    edges depending on oneway rules.
// 3. Only the largest strongly connected component is kept, so every vertex
//    can reach every other one. This drops parking-lot islands and ways that
//    were clipped at the city boundary.
// 4. Segment shapes are simplified with Douglas-Peucker.

import { csrFromEdges } from '../src/algorithms/graph/csr.ts';
import { haversine } from '../src/algorithms/graph/geo.ts';
import { largestComponent, stronglyConnectedComponents } from '../src/algorithms/graph/scc.ts';
import type { RoadGraphSource } from '../src/data/roadGraph.ts';
import { direction, lanesPerDirection, roadClass, speedKmh, type Tags } from './osmTags.ts';

export interface OsmWay {
  id: number;
  nodes: number[];
  tags: Tags;
}

export type Coordinates = Map<number, { lat: number; lon: number }>;

export interface BuildOptions {
  /** Douglas-Peucker tolerance for road shapes, in metres. */
  simplifyTolerance: number;
}

export interface BuildResult {
  graph: RoadGraphSource;
  /** OSM id of every vertex, in graph order. */
  osmIds: number[];
  stats: {
    waysUsed: number;
    verticesBeforeScc: number;
    edgesBeforeScc: number;
    shapePointsBeforeSimplify: number;
  };
}

interface Segment {
  from: number; // OSM node id
  to: number;
  points: { lat: number; lon: number }[]; // full polyline including both ends
  length: number;
}

interface DirectedEdge {
  from: number; // vertex index
  to: number;
  segment: number;
  reversed: boolean;
  length: number;
  speed: number;
  lanes: number;
  roadClass: number;
}

export function buildRoadGraph(
  ways: OsmWay[],
  coords: Coordinates,
  options: BuildOptions,
): BuildResult {
  const usable = ways.filter(
    (w) =>
      w.nodes.length >= 2 &&
      roadClass(w.tags) !== null &&
      direction(w.tags) !== null &&
      w.nodes.every((id) => coords.has(id)),
  );

  const uses = new Map<number, number>();
  for (const way of usable) {
    way.nodes.forEach((id, i) => {
      const isEnd = i === 0 || i === way.nodes.length - 1;
      uses.set(id, (uses.get(id) ?? 0) + (isEnd ? 2 : 1));
    });
  }
  const isVertex = (id: number) => (uses.get(id) ?? 0) >= 2;

  const vertexIndex = new Map<number, number>();
  const vertexOf = (id: number) => {
    let v = vertexIndex.get(id);
    if (v === undefined) {
      v = vertexIndex.size;
      vertexIndex.set(id, v);
    }
    return v;
  };

  const segments: Segment[] = [];
  const edges: DirectedEdge[] = [];

  for (const way of usable) {
    const cls = roadClass(way.tags)!;
    const dir = direction(way.tags)!;
    const speed = speedKmh(way.tags, cls);
    const lanes = lanesPerDirection(way.tags, dir, cls);

    for (const seg of splitAtVertices(way.nodes, coords, isVertex)) {
      if (seg.from === seg.to) continue; // a loop back to the same junction carries no routing information
      const index = segments.push(seg) - 1;
      const u = vertexOf(seg.from);
      const v = vertexOf(seg.to);
      const base = { segment: index, length: seg.length, speed, roadClass: cls };
      if (lanes.forward > 0) edges.push({ ...base, from: u, to: v, reversed: false, lanes: lanes.forward });
      if (lanes.backward > 0) edges.push({ ...base, from: v, to: u, reversed: true, lanes: lanes.backward });
    }
  }

  const verticesBeforeScc = vertexIndex.size;
  const osmIdOf: number[] = new Array(verticesBeforeScc);
  for (const [id, v] of vertexIndex) osmIdOf[v] = id;

  // Keep the largest strongly connected component.
  const fullCsr = csrFromEdges(
    verticesBeforeScc,
    edges.map((e) => e.from),
    edges.map((e) => e.to),
  );
  const comps = stronglyConnectedComponents(fullCsr);
  const keep = largestComponent(comps);

  const newVertex = new Int32Array(verticesBeforeScc).fill(-1);
  const osmIds: number[] = [];
  for (let v = 0; v < verticesBeforeScc; v++) {
    if (comps.component[v] === keep) {
      newVertex[v] = osmIds.length;
      osmIds.push(osmIdOf[v]!);
    }
  }
  const kept = edges.filter((e) => newVertex[e.from] !== -1 && newVertex[e.to] !== -1);

  // Renumber the segments that survived and simplify their shapes.
  const newSegment = new Map<number, number>();
  const shapeStart = [0];
  const shapeLat: number[] = [];
  const shapeLon: number[] = [];
  let shapePointsBeforeSimplify = 0;
  for (const e of kept) {
    if (newSegment.has(e.segment)) continue;
    newSegment.set(e.segment, newSegment.size);
    const points = segments[e.segment]!.points;
    shapePointsBeforeSimplify += points.length - 2;
    const simplified = douglasPeucker(points, options.simplifyTolerance);
    for (const p of simplified.slice(1, -1)) {
      shapeLat.push(p.lat);
      shapeLon.push(p.lon);
    }
    shapeStart.push(shapeLat.length);
  }

  const csr = csrFromEdges(
    osmIds.length,
    kept.map((e) => newVertex[e.from]!),
    kept.map((e) => newVertex[e.to]!),
  );
  const ordered = Array.from(csr.order, (i) => kept[i]!);

  const graph: RoadGraphSource = {
    lat: osmIds.map((id) => coords.get(id)!.lat),
    lon: osmIds.map((id) => coords.get(id)!.lon),
    offsets: csr.offsets,
    targets: csr.targets,
    length: ordered.map((e) => e.length),
    speed: ordered.map((e) => e.speed),
    lanes: ordered.map((e) => e.lanes),
    roadClass: ordered.map((e) => e.roadClass),
    shapeRef: ordered.map((e) => (newSegment.get(e.segment)! << 1) | (e.reversed ? 1 : 0)),
    shapeStart,
    shapeLat,
    shapeLon,
  };

  return {
    graph,
    osmIds,
    stats: {
      waysUsed: usable.length,
      verticesBeforeScc,
      edgesBeforeScc: edges.length,
      shapePointsBeforeSimplify,
    },
  };
}

function splitAtVertices(
  nodes: number[],
  coords: Coordinates,
  isVertex: (id: number) => boolean,
): Segment[] {
  const result: Segment[] = [];
  let start = 0;
  let length = 0;
  for (let i = 1; i < nodes.length; i++) {
    const a = coords.get(nodes[i - 1]!)!;
    const b = coords.get(nodes[i]!)!;
    length += haversine(a.lat, a.lon, b.lat, b.lon);
    if (isVertex(nodes[i]!)) {
      result.push({
        from: nodes[start]!,
        to: nodes[i]!,
        points: nodes.slice(start, i + 1).map((id) => coords.get(id)!),
        length,
      });
      start = i;
      length = 0;
    }
  }
  return result;
}

type Point = { lat: number; lon: number };

/** Douglas-Peucker on a local equirectangular projection; tolerance in metres. */
export function douglasPeucker(points: Point[], tolerance: number): Point[] {
  if (points.length <= 2) return points;
  const lat0 = (points[0]!.lat * Math.PI) / 180;
  const mPerDegLat = 111_320;
  const mPerDegLon = 111_320 * Math.cos(lat0);
  const xy = points.map((p) => [p.lon * mPerDegLon, p.lat * mPerDegLat] as const);

  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [lo, hi] = stack.pop()!;
    let worst = -1;
    let worstDist = tolerance;
    for (let i = lo + 1; i < hi; i++) {
      const d = distanceToSegment(xy[i]!, xy[lo]!, xy[hi]!);
      if (d > worstDist) {
        worst = i;
        worstDist = d;
      }
    }
    if (worst !== -1) {
      keep[worst] = 1;
      stack.push([lo, worst], [worst, hi]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

function distanceToSegment(
  p: readonly [number, number],
  a: readonly [number, number],
  b: readonly [number, number],
): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}
