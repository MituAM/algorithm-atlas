import { haversine } from '../algorithms/graph/geo';
import type { RoadGraph } from './roadGraph';
import { RoadClass } from './roadModel';

/**
 * A made-up congestion charge for the budget-routing module. Bucharest has no
 * such scheme; it exists to give every road a second, integer cost.
 *
 * Inside a 2.2 km circle around Piața Universității, driving on the major
 * roads (trunk, primary, secondary) costs one credit per 100 m. Everything
 * else is free.
 */
export const CHARGE_ZONE = { lat: 44.4355, lon: 26.1025, radius: 2200 };
export const METRES_PER_CREDIT = 100;

export function isChargedClass(roadClass: number): boolean {
  return roadClass >= RoadClass.Trunk && roadClass <= RoadClass.Secondary;
}

/** Credits for driving each edge (0 for free edges). */
export function edgeCharges(graph: RoadGraph): Int32Array {
  const out = new Int32Array(graph.edgeCount);
  for (let e = 0; e < graph.edgeCount; e++) {
    if (!isChargedClass(graph.roadClass[e]!)) continue;
    const u = graph.sources[e]!;
    const v = graph.targets[e]!;
    const lat = (graph.lat[u]! + graph.lat[v]!) / 2;
    const lon = (graph.lon[u]! + graph.lon[v]!) / 2;
    if (haversine(lat, lon, CHARGE_ZONE.lat, CHARGE_ZONE.lon) > CHARGE_ZONE.radius) continue;
    out[e] = Math.max(1, Math.round(graph.length[e]! / METRES_PER_CREDIT));
  }
  return out;
}
