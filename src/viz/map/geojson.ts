import { EARTH_RADIUS_M } from '../../algorithms/graph/geo';

/** A circle of `radius` metres as a closed GeoJSON ring of [lon, lat] points. */
export function circleRing(lat: number, lon: number, radius: number, steps = 72): [number, number][] {
  const ring: [number, number][] = [];
  const dLat = (radius / EARTH_RADIUS_M) * (180 / Math.PI);
  const dLon = dLat / Math.cos((lat * Math.PI) / 180);
  for (let i = 0; i <= steps; i++) {
    const a = (2 * Math.PI * i) / steps;
    ring.push([lon + dLon * Math.cos(a), lat + dLat * Math.sin(a)]);
  }
  return ring;
}
