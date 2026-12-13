import { describe, expect, it } from 'vitest';
import { transferables } from './rpc';
import { medianTime } from './timing';

describe('transferables', () => {
  it('finds every typed-array buffer once, however deeply nested', () => {
    const shared = new Float64Array(4);
    const value = {
      a: new Uint32Array(2),
      list: [{ b: shared }, { c: shared.subarray(1) }],
      text: 'not a buffer',
      n: 3,
    };
    const found = transferables(value);
    expect(found).toHaveLength(2);
    expect(found).toContain(shared.buffer);
    expect(found).toContain(value.a.buffer);
  });

  it('returns nothing for plain values', () => {
    expect(transferables(null)).toEqual([]);
    expect(transferables([1, 'x', { y: 2 }])).toEqual([]);
  });
});

describe('medianTime', () => {
  it('runs at least the minimum number of times and returns a non-negative median', () => {
    let calls = 0;
    const t = medianTime(() => calls++, { minRuns: 5, maxRuns: 5, budgetMs: 0 });
    expect(calls).toBe(5);
    expect(t).toBeGreaterThanOrEqual(0);
  });
});
