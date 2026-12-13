// Downloads the raw OSM data for Bucharest from the Overpass API and caches it
// in scripts/.cache. Run once; build-graph.ts works from the cache offline.
//
//   npm run data:fetch            # skips files that are already cached
//   npm run data:fetch -- --force # re-downloads everything

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CACHE_DIR } from './paths.ts';

// The main instance often answers 502/504 under load, so fall back to a mirror.
const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];
const ATTEMPTS_PER_ENDPOINT = 2;
const RETRY_DELAY_MS = 20_000;

// Bucharest municipality (Wikidata Q19660). Using the admin area instead of a
// bounding box keeps the graph to the city proper and leaves out Ilfov.
const CITY_AREA = 'area["wikidata"="Q19660"]["boundary"="administrative"]->.city;';

const DRIVABLE =
  'motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|' +
  'tertiary|tertiary_link|unclassified|residential|living_street';

const QUERIES: Record<string, string> = {
  'roads.json': `
    [out:json][timeout:300];
    ${CITY_AREA}
    way["highway"~"^(${DRIVABLE})$"]
       ["access"!~"^(no|private)$"]
       ["motor_vehicle"!~"^(no|private)$"]
       ["area"!="yes"](area.city)->.roads;
    .roads out body qt;
    node(w.roads);
    out skel qt;`,
  'stations.json': `
    [out:json][timeout:120];
    ${CITY_AREA}
    node["railway"="station"]["station"="subway"](area.city);
    out body qt;`,
};

async function download(name: string, query: string): Promise<void> {
  const target = join(CACHE_DIR, name);
  if (existsSync(target) && !process.argv.includes('--force')) {
    console.log(`${name}: cached, skipping`);
    return;
  }
  const text = await queryOverpass(name, query);
  writeFileSync(target, text);
  console.log(`${name}: ${(text.length / 1e6).toFixed(1)} MB`);
}

async function queryOverpass(name: string, query: string): Promise<string> {
  for (const endpoint of ENDPOINTS) {
    for (let attempt = 1; attempt <= ATTEMPTS_PER_ENDPOINT; attempt++) {
      console.log(`${name}: querying ${new URL(endpoint).host} (attempt ${attempt})`);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'algorithm-atlas-data-script/0.1',
        },
        body: new URLSearchParams({ data: query }),
      });
      if (res.ok) return res.text();
      console.warn(`${name}: HTTP ${res.status}`);
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    }
  }
  throw new Error(`${name}: every Overpass endpoint failed`);
}

mkdirSync(CACHE_DIR, { recursive: true });
for (const [name, query] of Object.entries(QUERIES)) {
  await download(name, query);
}
