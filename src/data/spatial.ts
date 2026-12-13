import { haversine } from '../algorithms/graph/geo';
import type { RoadGraph } from './roadGraph';
import type { Stop } from './stops';

/**
 * Closest graph vertex to a point. A linear scan over 20k vertices takes well
 * under a millisecond, which is fine for clicks and drags.
 */
export function nearestNode(graph: RoadGraph, lat: number, lon: number): number {
  const kx = Math.cos((lat * Math.PI) / 180);
  let best = -1;
  let bestD = Infinity;
  for (let v = 0; v < graph.nodeCount; v++) {
    const dx = (graph.lon[v]! - lon) * kx;
    const dy = graph.lat[v]! - lat;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = v;
    }
  }
  return best;
}

export function nearestStop(stops: Stop[], lat: number, lon: number): { stop: Stop; metres: number } | null {
  let best: { stop: Stop; metres: number } | null = null;
  for (const stop of stops) {
    const metres = haversine(lat, lon, stop.lat, stop.lon);
    if (!best || metres < best.metres) best = { stop, metres };
  }
  return best;
}

/** Human label for a vertex: the nearest metro station and how far it is. */
export function placeLabel(graph: RoadGraph, stops: Stop[], node: number): string {
  const near = nearestStop(stops, graph.lat[node]!, graph.lon[node]!);
  if (!near) return `Intersection ${node}`;
  if (near.metres < 150) return near.stop.name;
  const distance = near.metres < 1000 ? `${Math.round(near.metres / 10) * 10} m` : `${(near.metres / 1000).toFixed(1)} km`;
  return `${distance} from ${near.stop.name}`;
}
