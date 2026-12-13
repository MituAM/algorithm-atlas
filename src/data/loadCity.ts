import { decodeRoadGraph, type RoadGraph } from './roadGraph';
import type { Stop } from './stops';

export interface CityData {
  graph: RoadGraph;
  /** The undecoded file, so a copy can be posted to a worker. */
  raw: ArrayBuffer;
  stops: Stop[];
}

let pending: Promise<CityData> | null = null;

/** Loads the Bucharest graph and metro stops once per page load. */
export function loadCity(): Promise<CityData> {
  pending ??= fetchCity().catch((err: unknown) => {
    pending = null; // allow a retry after a network error
    throw err;
  });
  return pending;
}

async function fetchCity(): Promise<CityData> {
  const base = import.meta.env.BASE_URL;
  const [graphRes, stopsRes] = await Promise.all([
    fetch(`${base}data/bucharest.graph.bin`),
    fetch(`${base}data/stops.json`),
  ]);
  if (!graphRes.ok) throw new Error(`Road graph request failed (${graphRes.status})`);
  if (!stopsRes.ok) throw new Error(`Stops request failed (${stopsRes.status})`);
  const raw = await graphRes.arrayBuffer();
  return { graph: decodeRoadGraph(raw), raw, stops: (await stopsRes.json()) as Stop[] };
}
