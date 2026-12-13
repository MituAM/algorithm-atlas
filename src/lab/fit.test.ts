import { describe, expect, it } from 'vitest';
import { fitConstant, logLogSlope, predictedSlope } from './fit';
import { seededRandom } from './random';

const sizes = [256, 512, 1024, 2048, 4096, 8192];

describe('curve fitting', () => {
  it('recovers the exponent and constant of a clean power law', () => {
    const samples = sizes.map((n) => ({ n, ms: 3e-6 * n * n }));
    expect(logLogSlope(samples)).toBeCloseTo(2, 9);
    expect(fitConstant(samples, (n) => n * n)).toBeCloseTo(3e-6, 12);
  });

  it('is robust to multiplicative noise', () => {
    const rand = seededRandom(5);
    const samples = sizes.map((n) => ({ n, ms: 0.001 * n * Math.log2(n) * (0.9 + 0.2 * rand()) }));
    expect(logLogSlope(samples)).toBeGreaterThan(1.0);
    expect(logLogSlope(samples)).toBeLessThan(1.3);
  });

  it('ignores samples below the timer resolution', () => {
    const samples = [
      { n: 10, ms: 0 },
      { n: 1000, ms: 1 },
      { n: 2000, ms: 4 },
    ];
    expect(logLogSlope(samples)).toBeCloseTo(2, 9);
    expect(logLogSlope([{ n: 10, ms: 0.01 }])).toBeNaN();
  });

  it('reports the apparent slope of n log n over a range', () => {
    const s = predictedSlope((n) => n * Math.log2(n), 256, 65536);
    expect(s).toBeGreaterThan(1.1);
    expect(s).toBeLessThan(1.15);
  });
});

describe('seededRandom', () => {
  it('repeats for the same seed and stays in [0, 1)', () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    for (let i = 0; i < 100; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
});
