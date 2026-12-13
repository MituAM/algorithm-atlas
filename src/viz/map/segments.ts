import { edgeCoordinates, type RoadGraph } from '../../data/roadGraph';
import { mercatorX, mercatorY } from './mercator';

/** Stand-in for "never disappears" that survives the trip through float32. */
export const FOREVER = 3.0e38;

/** Straight pieces of road ready for the GPU, one instance per piece. */
export interface SegmentBuffer {
  originX: number;
  originY: number;
  /** x0, y0, x1, y1 per piece, Mercator units relative to the origin. */
  ends: Float32Array;
  /** Animation step at which the piece appears; -1 means always visible. */
  order: Float32Array;
  /** Step at which it disappears again; omitted means never. */
  until?: Float32Array;
  /** Palette index of the piece. */
  kind: Float32Array;
  count: number;
}

export interface EdgeStyle {
  order: number;
  kind: number;
  until?: number;
}

/**
 * Collects the polylines of the given edges into a SegmentBuffer.
 * `style(i)` gives the order and palette index of the i-th listed edge.
 */
export function buildSegments(
  graph: RoadGraph,
  edges: ArrayLike<number>,
  style: (i: number) => EdgeStyle,
  origin: { x: number; y: number },
): SegmentBuffer {
  let count = 0;
  for (let i = 0; i < edges.length; i++) count += piecesOf(graph, edges[i]!);

  const ends = new Float32Array(count * 4);
  const order = new Float32Array(count);
  const until = new Float32Array(count);
  const kind = new Float32Array(count);
  let k = 0;
  for (let i = 0; i < edges.length; i++) {
    const line = edgeCoordinates(graph, edges[i]!);
    const s = style(i);
    for (let p = 1; p < line.length; p++) {
      const [lon0, lat0] = line[p - 1]!;
      const [lon1, lat1] = line[p]!;
      ends[k * 4] = mercatorX(lon0) - origin.x;
      ends[k * 4 + 1] = mercatorY(lat0) - origin.y;
      ends[k * 4 + 2] = mercatorX(lon1) - origin.x;
      ends[k * 4 + 3] = mercatorY(lat1) - origin.y;
      order[k] = s.order;
      until[k] = Math.min(s.until ?? FOREVER, FOREVER);
      kind[k] = s.kind;
      k++;
    }
  }
  return { originX: origin.x, originY: origin.y, ends, order, until, kind, count };
}

function piecesOf(graph: RoadGraph, e: number): number {
  const segment = graph.shapeRef[e]! >>> 1;
  return graph.shapeStart[segment + 1]! - graph.shapeStart[segment]! + 1;
}

/** One directed edge per road segment, so two-way streets are not drawn twice. */
export function undirectedEdges(graph: RoadGraph): Uint32Array {
  const seen = new Uint8Array(graph.shapeStart.length - 1);
  const out: number[] = [];
  for (let e = 0; e < graph.edgeCount; e++) {
    const segment = graph.shapeRef[e]! >>> 1;
    if (!seen[segment]) {
      seen[segment] = 1;
      out.push(e);
    }
  }
  return Uint32Array.from(out);
}

/** Mercator centre of the graph's bounding box, used as the vertex origin. */
export function graphOrigin(graph: RoadGraph): { x: number; y: number } {
  let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
  for (let v = 0; v < graph.nodeCount; v++) {
    minLat = Math.min(minLat, graph.lat[v]!);
    maxLat = Math.max(maxLat, graph.lat[v]!);
    minLon = Math.min(minLon, graph.lon[v]!);
    maxLon = Math.max(maxLon, graph.lon[v]!);
  }
  return { x: mercatorX((minLon + maxLon) / 2), y: mercatorY((minLat + maxLat) / 2) };
}

export interface Polyline {
  /** [lon, lat] points. */
  coords: readonly (readonly [number, number])[];
  order: number;
  kind: number;
  until?: number;
}

/** Like buildSegments, for arbitrary lines that are not road-graph edges. */
export function polylineSegments(lines: readonly Polyline[], origin: { x: number; y: number }): SegmentBuffer {
  let count = 0;
  for (const line of lines) count += Math.max(0, line.coords.length - 1);
  const ends = new Float32Array(count * 4);
  const order = new Float32Array(count);
  const until = new Float32Array(count);
  const kind = new Float32Array(count);
  let k = 0;
  for (const line of lines) {
    for (let p = 1; p < line.coords.length; p++) {
      const [lon0, lat0] = line.coords[p - 1]!;
      const [lon1, lat1] = line.coords[p]!;
      ends.set(
        [
          mercatorX(lon0) - origin.x,
          mercatorY(lat0) - origin.y,
          mercatorX(lon1) - origin.x,
          mercatorY(lat1) - origin.y,
        ],
        k * 4,
      );
      order[k] = line.order;
      until[k] = Math.min(line.until ?? FOREVER, FOREVER);
      kind[k] = line.kind;
      k++;
    }
  }
  return { originX: origin.x, originY: origin.y, ends, order, until, kind, count };
}
