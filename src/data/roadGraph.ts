// Binary container for the city road graph.
//
// The graph is stored in CSR form (edges grouped by source node), which is the
// layout every algorithm in src/algorithms consumes directly. Road geometry is
// stored once per undirected segment; a directed edge points at its segment and
// says whether to walk the shape backwards.
//
// Layout (little endian, every 32-bit section 4-byte aligned):
//   header      u32 × 8   magic, version, n, m, segments, shapePoints, 0, 0
//   lat, lon    i32 × n   microdegrees
//   offsets     u32 × n+1
//   targets     u32 × m
//   length      f32 × m   metres
//   shapeRef    u32 × m   segment << 1 | reversed
//   shapeStart  u32 × segments+1
//   shapeLat    i32 × shapePoints   intermediate points only, microdegrees
//   shapeLon    i32 × shapePoints
//   speed       u8  × m   km/h
//   lanes       u8  × m   lanes in this direction
//   roadClass   u8  × m   see RoadClass

export const MAGIC = 0x534c5441; // "ATLS"
export const FORMAT_VERSION = 1;
const HEADER_WORDS = 8;
const MICRO = 1e6;

export interface RoadGraph {
  nodeCount: number;
  edgeCount: number;
  lat: Float64Array;
  lon: Float64Array;
  offsets: Uint32Array;
  targets: Uint32Array;
  /** Source node of each edge; derived on decode so it is not stored. */
  sources: Uint32Array;
  length: Float32Array;
  speed: Uint8Array;
  lanes: Uint8Array;
  roadClass: Uint8Array;
  shapeRef: Uint32Array;
  shapeStart: Uint32Array;
  shapeLat: Float64Array;
  shapeLon: Float64Array;
}

/** Input to the encoder: plain arrays, edges already sorted by source. */
export interface RoadGraphSource {
  lat: ArrayLike<number>;
  lon: ArrayLike<number>;
  offsets: ArrayLike<number>;
  targets: ArrayLike<number>;
  length: ArrayLike<number>;
  speed: ArrayLike<number>;
  lanes: ArrayLike<number>;
  roadClass: ArrayLike<number>;
  shapeRef: ArrayLike<number>;
  shapeStart: ArrayLike<number>;
  shapeLat: ArrayLike<number>;
  shapeLon: ArrayLike<number>;
}

export function encodeRoadGraph(g: RoadGraphSource): ArrayBuffer {
  const n = g.lat.length;
  const m = g.targets.length;
  const segments = g.shapeStart.length - 1;
  const points = g.shapeLat.length;

  const words = HEADER_WORDS + 2 * n + (n + 1) + 3 * m + (segments + 1) + 2 * points;
  const bytes = words * 4 + 3 * m;
  const buffer = new ArrayBuffer(Math.ceil(bytes / 4) * 4);

  let offset = 0;
  const take = <T extends Int32Array | Uint32Array | Float32Array | Uint8Array>(
    Ctor: { new (b: ArrayBuffer, o: number, l: number): T; BYTES_PER_ELEMENT: number },
    count: number,
  ): T => {
    const view = new Ctor(buffer, offset, count);
    offset += count * Ctor.BYTES_PER_ELEMENT;
    return view;
  };

  take(Uint32Array, HEADER_WORDS).set([MAGIC, FORMAT_VERSION, n, m, segments, points, 0, 0]);
  take(Int32Array, n).set(Array.from(g.lat, toMicro));
  take(Int32Array, n).set(Array.from(g.lon, toMicro));
  take(Uint32Array, n + 1).set(g.offsets);
  take(Uint32Array, m).set(g.targets);
  take(Float32Array, m).set(g.length);
  take(Uint32Array, m).set(g.shapeRef);
  take(Uint32Array, segments + 1).set(g.shapeStart);
  take(Int32Array, points).set(Array.from(g.shapeLat, toMicro));
  take(Int32Array, points).set(Array.from(g.shapeLon, toMicro));
  take(Uint8Array, m).set(g.speed);
  take(Uint8Array, m).set(g.lanes);
  take(Uint8Array, m).set(g.roadClass);
  return buffer;
}

export function decodeRoadGraph(buffer: ArrayBuffer): RoadGraph {
  if (buffer.byteLength < HEADER_WORDS * 4) throw new Error('Road graph file is truncated');
  const header = new Uint32Array(buffer, 0, HEADER_WORDS);
  if (header[0] !== MAGIC) throw new Error('Not a road graph file');
  if (header[1] !== FORMAT_VERSION) throw new Error(`Unsupported road graph version ${header[1]}`);
  const [n, m, segments, points] = [header[2]!, header[3]!, header[4]!, header[5]!];

  let offset = HEADER_WORDS * 4;
  const take = <T extends Int32Array | Uint32Array | Float32Array | Uint8Array>(
    Ctor: { new (b: ArrayBuffer, o: number, l: number): T; BYTES_PER_ELEMENT: number },
    count: number,
  ): T => {
    if (offset + count * Ctor.BYTES_PER_ELEMENT > buffer.byteLength) {
      throw new Error('Road graph file is truncated');
    }
    const view = new Ctor(buffer, offset, count);
    offset += count * Ctor.BYTES_PER_ELEMENT;
    return view;
  };

  const lat = fromMicro(take(Int32Array, n));
  const lon = fromMicro(take(Int32Array, n));
  const offsets = take(Uint32Array, n + 1);
  const targets = take(Uint32Array, m);
  const length = take(Float32Array, m);
  const shapeRef = take(Uint32Array, m);
  const shapeStart = take(Uint32Array, segments + 1);
  const shapeLat = fromMicro(take(Int32Array, points));
  const shapeLon = fromMicro(take(Int32Array, points));
  const speed = take(Uint8Array, m);
  const lanes = take(Uint8Array, m);
  const roadClass = take(Uint8Array, m);

  const sources = new Uint32Array(m);
  for (let u = 0; u < n; u++) sources.fill(u, offsets[u], offsets[u + 1]);

  return {
    nodeCount: n,
    edgeCount: m,
    lat,
    lon,
    offsets,
    targets,
    sources,
    length,
    speed,
    lanes,
    roadClass,
    shapeRef,
    shapeStart,
    shapeLat,
    shapeLon,
  };
}

/**
 * Full polyline of a directed edge as [lon, lat] pairs, from its source node to
 * its target node.
 */
export function edgeCoordinates(g: RoadGraph, e: number): [number, number][] {
  const ref = g.shapeRef[e]!;
  const segment = ref >>> 1;
  const reversed = (ref & 1) === 1;
  const from = g.shapeStart[segment]!;
  const to = g.shapeStart[segment + 1]!;

  const u = g.sources[e]!;
  const v = g.targets[e]!;
  const coords: [number, number][] = [[g.lon[u]!, g.lat[u]!]];
  if (reversed) {
    for (let i = to - 1; i >= from; i--) coords.push([g.shapeLon[i]!, g.shapeLat[i]!]);
  } else {
    for (let i = from; i < to; i++) coords.push([g.shapeLon[i]!, g.shapeLat[i]!]);
  }
  coords.push([g.lon[v]!, g.lat[v]!]);
  return coords;
}

function toMicro(deg: number): number {
  return Math.round(deg * MICRO);
}

function fromMicro(values: Int32Array): Float64Array {
  const out = new Float64Array(values.length);
  for (let i = 0; i < values.length; i++) out[i] = values[i]! / MICRO;
  return out;
}
