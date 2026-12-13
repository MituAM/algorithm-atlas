/**
 * Disjoint sets over 0..n-1 with union by size and path halving.
 * A sequence of m operations costs O(m α(n)), where α is the inverse
 * Ackermann function: at most 4 for any n that fits in memory.
 */
export class UnionFind {
  private readonly parent: Int32Array;
  private readonly size: Int32Array;
  private sets: number;
  /** Number of parent pointers followed, for showing how cheap finds are. */
  steps = 0;

  constructor(n: number) {
    this.parent = Int32Array.from({ length: n }, (_, i) => i);
    this.size = new Int32Array(n).fill(1);
    this.sets = n;
  }

  get count(): number {
    return this.sets;
  }

  find(x: number): number {
    while (this.parent[x] !== x) {
      const grandparent = this.parent[this.parent[x]!]!;
      this.parent[x] = grandparent; // path halving
      x = grandparent;
      this.steps++;
    }
    return x;
  }

  /** Merges the sets of a and b; returns false if they were already together. */
  union(a: number, b: number): boolean {
    let ra = this.find(a);
    let rb = this.find(b);
    if (ra === rb) return false;
    if (this.size[ra]! < this.size[rb]!) [ra, rb] = [rb, ra];
    this.parent[rb] = ra;
    this.size[ra]! += this.size[rb]!;
    this.sets--;
    return true;
  }

  connected(a: number, b: number): boolean {
    return this.find(a) === this.find(b);
  }
}
