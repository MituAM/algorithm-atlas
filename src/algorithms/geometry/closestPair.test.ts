import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { closestPair, closestPairBrute, type Point } from './closestPair';

const pointSet = fc.array(
  fc.record({ x: fc.integer({ min: -50, max: 50 }), y: fc.integer({ min: -50, max: 50 }) }),
  { maxLength: 60 },
);

const distanceOf = (pts: Point[], [a, b]: [number, number]) => Math.hypot(pts[a]!.x - pts[b]!.x, pts[a]!.y - pts[b]!.y);

describe('closest pair', () => {
  it('finds the same distance as brute force, including duplicates and collinear points', () => {
    fc.assert(
      fc.property(pointSet, (pts) => {
        const dc = closestPair(pts);
        const brute = closestPairBrute(pts);
        expect(dc.distance).toBe(brute.distance);
        if (pts.length >= 2) {
          expect(dc.pair![0]).not.toBe(dc.pair![1]);
          expect(distanceOf(pts, dc.pair!)).toBe(dc.distance);
        } else {
          expect(dc.pair).toBeNull();
        }
      }),
    );
  });

  it('handles points that all share one x coordinate', () => {
    const pts = [5, 1, 9, 4, 12, 7].map((y) => ({ x: 3, y }));
    expect(closestPair(pts).distance).toBe(1);
  });

  it('does far fewer distance computations than brute force on large inputs', () => {
    let seed = 1;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const pts = Array.from({ length: 4000 }, () => ({ x: rand() * 1000, y: rand() * 1000 }));
    const dc = closestPair(pts);
    expect(dc.distance).toBe(closestPairBrute(pts).distance);
    // Base cases plus at most 7 strip comparisons per point per level.
    expect(dc.comparisons).toBeLessThan(8 * pts.length * Math.ceil(Math.log2(pts.length)));
    expect(dc.comparisons).toBeLessThan((pts.length * (pts.length - 1)) / 200);
  });

  it('checks each strip point against at most 7 later ones', () => {
    fc.assert(
      fc.property(pointSet, (pts) => {
        const { trace } = closestPair(pts, { trace: true });
        for (const e of trace!) {
          if (e.kind !== 'strip') continue;
          const perPoint = new Map<number, number>();
          for (const [a] of e.checks) perPoint.set(a, (perPoint.get(a) ?? 0) + 1);
          for (const count of perPoint.values()) expect(count).toBeLessThanOrEqual(7);
        }
      }),
    );
  });

  it('traces a recursion where every split is closed by a strip check', () => {
    fc.assert(
      fc.property(pointSet, (pts) => {
        const { trace } = closestPair(pts, { trace: true });
        const splits = trace!.filter((e) => e.kind === 'split').length;
        const strips = trace!.filter((e) => e.kind === 'strip').length;
        expect(strips).toBe(splits);
        // The root call finishes last, with the overall answer.
        const last = trace!.at(-1);
        if (pts.length >= 2 && last && last.kind !== 'split') {
          expect(last.distance).toBe(closestPairBrute(pts).distance);
        }
      }),
    );
  });
});
