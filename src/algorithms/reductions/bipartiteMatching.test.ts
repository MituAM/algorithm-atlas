import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { maximumMatching, type BipartiteInput } from './bipartiteMatching';

const bipartite: fc.Arbitrary<BipartiteInput> = fc
  .tuple(fc.integer({ min: 0, max: 6 }), fc.integer({ min: 0, max: 6 }))
  .chain(([left, right]) =>
    fc.record({
      left: fc.constant(left),
      right: fc.constant(right),
      edges:
        left === 0 || right === 0
          ? fc.constant([] as [number, number][])
          : fc.uniqueArray(fc.tuple(fc.nat(left - 1), fc.nat(right - 1)), {
              selector: ([a, b]) => `${a}-${b}`,
              maxLength: 16,
            }),
    }),
  );

/** Largest matching by trying, for each left vertex in turn, every option. */
function bruteMatching({ left, edges }: BipartiteInput): number {
  const usedRight = new Set<number>();
  const best = (i: number): number => {
    if (i === left) return 0;
    let result = best(i + 1); // leave i unmatched
    for (const [a, b] of edges) {
      if (a !== i || usedRight.has(b)) continue;
      usedRight.add(b);
      result = Math.max(result, 1 + best(i + 1));
      usedRight.delete(b);
    }
    return result;
  };
  return best(0);
}

describe('maximum bipartite matching via max-flow', () => {
  it('matches the brute-force optimum and returns a valid matching', () => {
    fc.assert(
      fc.property(bipartite, (input) => {
        const { pairs, flow } = maximumMatching(input);
        expect(pairs.length).toBe(bruteMatching(input));
        expect(flow.value).toBe(pairs.length);
        expect(new Set(pairs.map((p) => p[0])).size).toBe(pairs.length);
        expect(new Set(pairs.map((p) => p[1])).size).toBe(pairs.length);
        const edgeSet = new Set(input.edges.map(([a, b]) => `${a}-${b}`));
        for (const [a, b] of pairs) expect(edgeSet.has(`${a}-${b}`)).toBe(true);
      }),
    );
  });

  it("reads a minimum vertex cover off the cut (König's theorem)", () => {
    fc.assert(
      fc.property(bipartite, (input) => {
        const { pairs, cover } = maximumMatching(input);
        expect(cover.left.length + cover.right.length).toBe(pairs.length);
        const l = new Set(cover.left);
        const r = new Set(cover.right);
        for (const [a, b] of input.edges) expect(l.has(a) || r.has(b)).toBe(true);
      }),
    );
  });

  it('finds that three people limited to two tasks can fill only two', () => {
    // Hall's condition fails: people 0..2 all know only tasks 0 and 1.
    const input = {
      left: 3,
      right: 3,
      edges: [
        [0, 0],
        [0, 1],
        [1, 0],
        [1, 1],
        [2, 0],
        [2, 1],
      ] as [number, number][],
    };
    const { pairs, cover } = maximumMatching(input);
    expect(pairs).toHaveLength(2);
    expect(cover).toEqual({ left: [], right: [0, 1] });
  });

  it('rejects edges that point outside the graph', () => {
    expect(() => maximumMatching({ left: 1, right: 1, edges: [[0, 3]] })).toThrow(RangeError);
  });
});
