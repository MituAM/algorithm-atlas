// Web Mercator in MapLibre's world units: x and y both run 0..1 across the map.

export function mercatorX(lon: number): number {
  return (lon + 180) / 360;
}

export function mercatorY(lat: number): number {
  const phi = (lat * Math.PI) / 180;
  return (1 - Math.log(Math.tan(Math.PI / 4 + phi / 2)) / Math.PI) / 2;
}

/**
 * Returns matrix · translate(ox, oy, 0) for a column-major 4×4 matrix.
 *
 * Vertex data is stored relative to (ox, oy) so it fits in float32 without
 * visible jitter; the large translation is folded into the matrix here, in
 * float64, before it is handed to the GPU.
 */
export function translateMatrix(m: ArrayLike<number>, ox: number, oy: number): Float32Array {
  const out = new Float32Array(16);
  for (let i = 0; i < 12; i++) out[i] = m[i]!;
  for (let r = 0; r < 4; r++) out[12 + r] = ox * m[r]! + oy * m[4 + r]! + m[12 + r]!;
  return out;
}
