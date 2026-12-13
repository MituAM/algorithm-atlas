/**
 * Binary min-heap over the integers 0..capacity-1 with decrease-key.
 *
 * Positions are tracked per item, so `decrease` is O(log n) and an item is
 * never in the heap twice. That keeps "nodes settled" counts honest: every pop
 * is a real settle, not a stale duplicate being skipped.
 */
export class IndexedMinHeap {
  private readonly heap: Int32Array;
  private readonly pos: Int32Array;
  private readonly key: Float64Array;
  private count = 0;

  constructor(capacity: number) {
    this.heap = new Int32Array(capacity);
    this.pos = new Int32Array(capacity).fill(-1);
    this.key = new Float64Array(capacity);
  }

  get size(): number {
    return this.count;
  }

  has(item: number): boolean {
    return this.pos[item]! >= 0;
  }

  peekKey(): number {
    return this.count > 0 ? this.key[this.heap[0]!]! : Infinity;
  }

  /** Inserts the item, or lowers its key if it is already queued with a larger one. */
  push(item: number, key: number): void {
    const at = this.pos[item]!;
    if (at >= 0) {
      if (key < this.key[item]!) {
        this.key[item] = key;
        this.siftUp(at);
      }
      return;
    }
    this.key[item] = key;
    this.heap[this.count] = item;
    this.pos[item] = this.count;
    this.siftUp(this.count++);
  }

  pop(): number {
    if (this.count === 0) throw new Error('pop from an empty heap');
    const top = this.heap[0]!;
    const last = this.heap[--this.count]!;
    this.pos[top] = -1;
    if (this.count > 0) {
      this.heap[0] = last;
      this.pos[last] = 0;
      this.siftDown(0);
    }
    return top;
  }

  private siftUp(i: number): void {
    const item = this.heap[i]!;
    const k = this.key[item]!;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      const p = this.heap[parent]!;
      if (this.key[p]! <= k) break;
      this.heap[i] = p;
      this.pos[p] = i;
      i = parent;
    }
    this.heap[i] = item;
    this.pos[item] = i;
  }

  private siftDown(i: number): void {
    const item = this.heap[i]!;
    const k = this.key[item]!;
    const n = this.count;
    for (;;) {
      let child = 2 * i + 1;
      if (child >= n) break;
      const right = child + 1;
      if (right < n && this.key[this.heap[right]!]! < this.key[this.heap[child]!]!) child = right;
      const c = this.heap[child]!;
      if (this.key[c]! >= k) break;
      this.heap[i] = c;
      this.pos[c] = i;
      i = child;
    }
    this.heap[i] = item;
    this.pos[item] = i;
  }
}
