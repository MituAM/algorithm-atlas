/**
 * Equirectangular projection to metres around a fixed origin. Over a city
 * the error against great-circle distance is well below 0.1%, and straight
 * lines in metres stay straight on the map.
 */
export interface LocalProjection {
  toXY(lat: number, lon: number): { x: number; y: number };
  toLatLon(x: number, y: number): { lat: number; lon: number };
}

const M_PER_DEG_LAT = 111_132;

export function localProjection(lat0: number, lon0: number): LocalProjection {
  const mPerDegLon = (Math.PI / 180) * 6_371_008.8 * Math.cos((lat0 * Math.PI) / 180);
  return {
    toXY: (lat, lon) => ({ x: (lon - lon0) * mPerDegLon, y: (lat - lat0) * M_PER_DEG_LAT }),
    toLatLon: (x, y) => ({ lat: lat0 + y / M_PER_DEG_LAT, lon: lon0 + x / mPerDegLon }),
  };
}
