import { describe, expect, it } from 'vitest';
import { closestPair } from '../../algorithms/geometry/closestPair';
import { localProjection } from '../../data/localProjection';
import { closestPairOverlay } from './closestPairOverlay';

const proj = localProjection(44.43, 26.1);
const points = [
  { x: 0, y: 0 },
  { x: 900, y: 100 },
  { x: 950, y: 160 },
  { x: 2000, y: -300 },
  { x: 2500, y: 800 },
];

const roles = (fc: ReturnType<typeof closestPairOverlay>) => fc.features.map((f) => f.properties!.role as string);

describe('closestPairOverlay', () => {
  const { trace } = closestPair(points, { trace: true });

  it('draws box and split line for a split', () => {
    const split = trace!.find((e) => e.kind === 'split')!;
    expect(roles(closestPairOverlay(split, points, proj, null))).toEqual(['box', 'split']);
  });

  it('draws the strip, its points, every computed distance and the best pair for a merge', () => {
    const strip = trace!.find((e) => e.kind === 'strip')!;
    if (strip.kind !== 'strip') throw new Error('expected a strip event');
    const r = roles(closestPairOverlay(strip, points, proj, null));
    expect(r.filter((x) => x === 'check')).toHaveLength(strip.checks.length);
    expect(r.filter((x) => x === 'stripPoint')).toHaveLength(strip.strip.length);
    expect(r).toContain('best');
    expect(r).toContain('split');
  });

  it('shows only the answer at the end', () => {
    const fc = closestPairOverlay(null, points, proj, { pair: [1, 2] });
    expect(roles(fc)).toEqual(['best', 'answer', 'answer']);
  });
});
