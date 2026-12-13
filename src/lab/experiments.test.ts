import { describe, expect, it } from 'vitest';
import { EXPERIMENTS, findExperiment } from './experiments';
import { seededRandom } from './random';

describe('lab experiments', () => {
  it.each(EXPERIMENTS.map((e) => [e.id, e] as const))('%s: both contenders run on the smallest inputs', (_id, e) => {
    for (const n of e.sizes.slice(0, 2)) {
      const input = e.makeInput(n, seededRandom(1));
      for (const c of e.contenders) {
        expect(() => c.run(input)).not.toThrow();
        expect(() => c.run(input)).not.toThrow(); // inputs must be reusable between runs
      }
    }
  });

  it('builds the same input for the same seed', () => {
    const e = findExperiment('closest-pair');
    expect(e.makeInput(64, seededRandom(9))).toEqual(e.makeInput(64, seededRandom(9)));
  });

  it('sizes increase and predicted curves grow', () => {
    for (const e of EXPERIMENTS) {
      for (let i = 1; i < e.sizes.length; i++) expect(e.sizes[i]!).toBeGreaterThan(e.sizes[i - 1]!);
      for (const c of e.contenders) expect(c.predicted(e.sizes.at(-1)!)).toBeGreaterThan(c.predicted(e.sizes[0]!));
    }
  });

  it('rejects unknown experiment ids', () => {
    expect(() => findExperiment('nope')).toThrow();
  });
});
