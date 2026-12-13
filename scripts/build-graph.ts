// Builds public/data/bucharest.graph.bin and public/data/stops.json from the
// Overpass responses cached by fetch-osm.ts.
//
//   npm run data:build

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { haversine } from '../src/algorithms/graph/geo.ts';
import { encodeRoadGraph } from '../src/data/roadGraph.ts';
import type { Stop } from '../src/data/stops.ts';
import { buildRoadGraph, type Coordinates, type OsmWay } from './graphBuilder.ts';
import { CACHE_DIR, OUTPUT_DIR } from './paths.ts';

interface OverpassElement {
  type: 'node' | 'way';
  id: number;
  lat?: number;
  lon?: number;
  nodes?: number[];
  tags?: Record<string, string>;
}

function readCache(name: string): OverpassElement[] {
  const raw = JSON.parse(readFileSync(join(CACHE_DIR, name), 'utf8')) as {
    elements: OverpassElement[];
  };
  return raw.elements;
}

const elements = readCache('roads.json');
const coords: Coordinates = new Map();
const ways: OsmWay[] = [];
for (const el of elements) {
  if (el.type === 'node') coords.set(el.id, { lat: el.lat!, lon: el.lon! });
  else ways.push({ id: el.id, nodes: el.nodes!, tags: el.tags ?? {} });
}

const { graph, stats } = buildRoadGraph(ways, coords, { simplifyTolerance: 2 });
const n = graph.lat.length;
const m = graph.targets.length;

// Metro stations, merged by name (interchanges have one node per line) and
// snapped to the closest graph vertex.
const byName = new Map<string, { lat: number; lon: number; count: number }>();
for (const el of readCache('stations.json')) {
  const name = el.tags?.name;
  if (!name) continue;
  const s = byName.get(name) ?? { lat: 0, lon: 0, count: 0 };
  s.lat += el.lat!;
  s.lon += el.lon!;
  s.count++;
  byName.set(name, s);
}
const stops: Stop[] = [...byName]
  .map(([name, s]) => {
    const lat = s.lat / s.count;
    const lon = s.lon / s.count;
    let node = 0;
    let best = Infinity;
    for (let v = 0; v < n; v++) {
      const d = haversine(lat, lon, graph.lat[v]!, graph.lon[v]!);
      if (d < best) [best, node] = [d, v];
    }
    return { name, lat: round6(lat), lon: round6(lon), node };
  })
  .sort((a, b) => a.name.localeCompare(b.name, 'ro'));

mkdirSync(OUTPUT_DIR, { recursive: true });
const bin = new Uint8Array(encodeRoadGraph(graph));
writeFileSync(join(OUTPUT_DIR, 'bucharest.graph.bin'), bin);
writeFileSync(join(OUTPUT_DIR, 'stops.json'), JSON.stringify(stops));

const kb = (bytes: number) => `${(bytes / 1024).toFixed(0)} KB`;
const totalKm = Array.from(graph.length).reduce((a, b) => a + b, 0) / 1000;
console.log(`ways used          ${stats.waysUsed}`);
console.log(`vertices           ${stats.verticesBeforeScc} -> ${n} after keeping the largest SCC`);
console.log(`directed edges     ${stats.edgesBeforeScc} -> ${m}`);
console.log(`shape points       ${stats.shapePointsBeforeSimplify} -> ${graph.shapeLat.length}`);
console.log(`directed road km   ${totalKm.toFixed(0)}`);
console.log(`metro stops        ${stops.length}`);
console.log(
  `graph file         ${kb(bin.length)} raw, ${kb(gzipSync(bin, { level: 9 }).length)} gzip, ` +
    `${kb(brotliCompressSync(bin).length)} brotli`,
);

function round6(x: number): number {
  return Math.round(x * 1e6) / 1e6;
}
