import { describe, expect, it } from 'vitest';
import { haversine } from '../algorithms/graph/geo';
import { localProjection } from './localProjection';

describe('localProjection', () => {
  const proj = localProjection(44.43, 26.1);

  it('round-trips coordinates', () => {
    const { x, y } = proj.toXY(44.47, 26.05);
    const back = proj.toLatLon(x, y);
    expect(back.lat).toBeCloseTo(44.47, 9);
    expect(back.lon).toBeCloseTo(26.05, 9);
  });

  it('matches great-circle distance across the city to within 0.1%', () => {
    const a = proj.toXY(44.36, 26.02);
    const b = proj.toXY(44.51, 26.22);
    const flat = Math.hypot(a.x - b.x, a.y - b.y);
    const sphere = haversine(44.36, 26.02, 44.51, 26.22);
    expect(Math.abs(flat - sphere) / sphere).toBeLessThan(0.001);
  });
});
