import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { IndexedMinHeap } from './IndexedMinHeap';

describe('IndexedMinHeap', () => {
  it('pops items in key order after arbitrary pushes and decreases', () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.nat(49), fc.integer({ min: 0, max: 1000 })), { maxLength: 200 }),
        (ops) => {
          const heap = new IndexedMinHeap(50);
          const best = new Map<number, number>();
          for (const [item, key] of ops) {
            heap.push(item, key);
            best.set(item, Math.min(best.get(item) ?? Infinity, key));
          }
          expect(heap.size).toBe(best.size);

          const popped: number[] = [];
          while (heap.size > 0) {
            const key = heap.peekKey();
            const item = heap.pop();
            expect(key).toBe(best.get(item));
            popped.push(key);
          }
          expect(popped).toEqual([...best.values()].sort((a, b) => a - b));
        },
      ),
    );
  });

  it('ignores a push with a larger key than the queued one', () => {
    const heap = new IndexedMinHeap(3);
    heap.push(1, 5);
    heap.push(1, 9);
    expect(heap.peekKey()).toBe(5);
    expect(heap.size).toBe(1);
  });

  it('lets an item be pushed again after it was popped', () => {
    const heap = new IndexedMinHeap(2);
    heap.push(0, 1);
    expect(heap.pop()).toBe(0);
    expect(heap.has(0)).toBe(false);
    heap.push(0, 3);
    expect(heap.pop()).toBe(0);
    expect(() => heap.pop()).toThrow();
  });
});
