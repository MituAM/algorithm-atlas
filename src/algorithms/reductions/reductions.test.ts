import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { checkElimination, groupTotal, remainingGames, type League } from './baseball';
import { bestClosure, type ClosureInput } from './projectSelection';
import { segmentationScore, segmentGrid, type GridInput } from './segmentation';

describe('project selection (maximum-weight closure)', () => {
  const closure: fc.Arbitrary<ClosureInput> = fc.integer({ min: 1, max: 8 }).chain((n) =>
    fc.record({
      values: fc.array(fc.integer({ min: -10, max: 10 }), { minLength: n, maxLength: n }),
      requires: fc.array(fc.tuple(fc.nat(n - 1), fc.nat(n - 1)), { maxLength: 12 }),
    }),
  );

  const isClosed = (chosen: boolean[], requires: ClosureInput['requires']) =>
    requires.every(([a, b]) => !chosen[a] || chosen[b]);

  function bruteBest({ values, requires }: ClosureInput): number {
    let best = 0; // the empty set is always closed
    for (let mask = 0; mask < 1 << values.length; mask++) {
      const chosen = values.map((_, i) => (mask & (1 << i)) !== 0);
      if (!isClosed(chosen, requires)) continue;
      best = Math.max(best, values.reduce((s, v, i) => (chosen[i] ? s + v : s), 0));
    }
    return best;
  }

  it('returns a closed set with the brute-force best profit', () => {
    fc.assert(
      fc.property(closure, (input) => {
        const r = bestClosure(input);
        expect(isClosed(r.chosen, input.requires)).toBe(true);
        expect(r.profit).toBe(bruteBest(input));
        expect(r.profit).toBe(r.potential - r.flow.value);
      }),
    );
  });

  it('pays for a shared cost only when the projects using it cover it', () => {
    // Two projects worth 6 and 5 both need a tool costing 10; together they pay off.
    const both = bestClosure({ values: [6, 5, -10], requires: [[0, 2], [1, 2]] });
    expect(both.chosen).toEqual([true, true, true]);
    expect(both.profit).toBe(1);
    const one = bestClosure({ values: [6, -10], requires: [[0, 1]] });
    expect(one.chosen).toEqual([false, false]);
  });
});

describe('baseball elimination', () => {
  const league: fc.Arbitrary<League> = fc.integer({ min: 2, max: 5 }).chain((n) =>
    fc
      .tuple(
        fc.array(fc.integer({ min: 0, max: 8 }), { minLength: n, maxLength: n }),
        fc.array(fc.integer({ min: 0, max: 2 }), { minLength: (n * (n - 1)) / 2, maxLength: (n * (n - 1)) / 2 }),
      )
      .map(([wins, flat]) => {
        const games = Array.from({ length: n }, () => new Array<number>(n).fill(0));
        let k = 0;
        for (let i = 0; i < n; i++)
          for (let j = i + 1; j < n; j++) games[i]![j] = games[j]![i] = flat[k++]!;
        return { wins, games };
      }),
  );

  /** Tries every split of every remaining game not involving x; x wins all of its own. */
  function bruteEliminated({ wins, games }: League, x: number): boolean {
    const n = wins.length;
    const best = wins[x]! + remainingGames({ wins, games }, x);
    const pairs: [number, number][] = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (i !== x && j !== x) pairs.push([i, j]);
    const total = wins.slice();
    const tryPair = (k: number): boolean => {
      if (k === pairs.length) return total.every((w, i) => i === x || w <= best);
      const [a, b] = pairs[k]!;
      const g = games[a]![b]!;
      for (let aWins = 0; aWins <= g; aWins++) {
        total[a]! += aWins;
        total[b]! += g - aWins;
        const ok = tryPair(k + 1);
        total[a]! -= aWins;
        total[b]! -= g - aWins;
        if (ok) return true;
      }
      return false;
    };
    return !tryPair(0);
  }

  it('agrees with trying every outcome of the remaining games', () => {
    fc.assert(
      fc.property(league, fc.nat(), (lg, pick) => {
        const x = pick % lg.wins.length;
        expect(checkElimination(lg, x).eliminated).toBe(bruteEliminated(lg, x));
      }),
    );
  });

  it('gives a certificate group that must exceed x on average', () => {
    fc.assert(
      fc.property(league, fc.nat(), (lg, pick) => {
        const x = pick % lg.wins.length;
        const r = checkElimination(lg, x);
        if (!r.eliminated || r.trivial !== null) return;
        const { wins, games } = groupTotal(lg, r.certificate);
        expect(r.certificate.length).toBeGreaterThan(0);
        expect(wins + games).toBeGreaterThan(r.best * r.certificate.length);
      }),
    );
  });

  it('spots a team that is out even though nobody has more wins than it could reach', () => {
    // Team 3 can reach at most 3 + 3 = 6 wins, and nobody has more than 5 yet.
    // But teams 0, 1, 2 play 4 more games among themselves: they end with
    // 15 + 4 = 19 wins between them, more than 3 × 6, so one of them passes 6.
    const games = [
      [0, 2, 1, 1],
      [2, 0, 1, 1],
      [1, 1, 0, 1],
      [1, 1, 1, 0],
    ];
    const lg = { wins: [5, 5, 5, 3], games };
    const r = checkElimination(lg, 3);
    expect(r.eliminated).toBe(true);
    if (r.eliminated && r.trivial === null) expect(r.certificate.sort()).toEqual([0, 1, 2]);
  });
});

describe('grid segmentation', () => {
  const grid: fc.Arbitrary<GridInput> = fc
    .tuple(fc.integer({ min: 1, max: 3 }), fc.integer({ min: 1, max: 3 }))
    .chain(([width, height]) =>
      fc.record({
        width: fc.constant(width),
        height: fc.constant(height),
        fg: fc.array(fc.integer({ min: 0, max: 9 }), { minLength: width * height, maxLength: width * height }),
        bg: fc.array(fc.integer({ min: 0, max: 9 }), { minLength: width * height, maxLength: width * height }),
        penalty: fc.integer({ min: 0, max: 6 }),
      }),
    );

  it('finds the labelling with the best score among all 2^cells', () => {
    fc.assert(
      fc.property(grid, (input) => {
        const r = segmentGrid(input);
        const cells = input.width * input.height;
        let best = -Infinity;
        for (let mask = 0; mask < 1 << cells; mask++) {
          const labels = Array.from({ length: cells }, (_, i) => (mask >> i) & 1);
          best = Math.max(best, segmentationScore(input, labels).score);
        }
        expect(r.score).toBe(best);
        const total = input.fg.reduce((a, b) => a + b, 0) + input.bg.reduce((a, b) => a + b, 0);
        expect(r.score).toBe(total - r.flow.value);
      }),
    );
  });

  it('smooths away a single odd pixel once the penalty is high enough', () => {
    // 3x3 bright image with one dark centre pixel.
    const fg = [9, 9, 9, 9, 0, 9, 9, 9, 9];
    const bg = fg.map((v) => 9 - v);
    const low = segmentGrid({ width: 3, height: 3, fg, bg, penalty: 1 });
    expect(low.foreground[4]).toBe(0);
    const high = segmentGrid({ width: 3, height: 3, fg, bg, penalty: 3 });
    expect(Array.from(high.foreground)).toEqual(new Array(9).fill(1));
  });
});
