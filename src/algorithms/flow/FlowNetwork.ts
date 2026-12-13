/**
 * A directed network with capacities, stored as a residual graph.
 *
 * Every edge added with `addEdge` becomes two arcs: the forward arc 2e with the
 * edge's capacity, and the reverse arc 2e + 1 with capacity 0. Pushing x units
 * along an arc lowers its residual capacity by x and raises its partner's by x,
 * so `arc ^ 1` is always the opposite direction and `arc >> 1` the edge id.
 */
export class FlowNetwork {
  readonly nodeCount: number;
  /** First arc leaving each node, or -1. */
  readonly head: Int32Array;
  next: number[] = [];
  to: number[] = [];
  /** Residual capacity of each arc. */
  residual: number[] = [];
  /** Original capacity of each edge. */
  capacity: number[] = [];

  constructor(nodeCount: number) {
    this.nodeCount = nodeCount;
    this.head = new Int32Array(nodeCount).fill(-1);
  }

  get edgeCount(): number {
    return this.capacity.length;
  }

  /** Adds an edge u → v and returns its id. Capacity may be Infinity. */
  addEdge(u: number, v: number, capacity: number): number {
    if (!(capacity >= 0)) throw new RangeError(`Capacity must be non-negative, got ${capacity}`);
    const e = this.capacity.length;
    this.capacity.push(capacity);
    this.pushArc(u, v, capacity);
    this.pushArc(v, u, 0);
    return e;
  }

  from(arc: number): number {
    return this.to[arc ^ 1]!;
  }

  /** Flow currently on edge e. */
  flow(e: number): number {
    return this.residual[2 * e + 1]!;
  }

  /** Puts every edge back to zero flow. */
  reset(): void {
    for (let e = 0; e < this.capacity.length; e++) {
      this.residual[2 * e] = this.capacity[e]!;
      this.residual[2 * e + 1] = 0;
    }
  }

  private pushArc(u: number, v: number, capacity: number): void {
    const arc = this.to.length;
    this.to.push(v);
    this.residual.push(capacity);
    this.next.push(this.head[u]!);
    this.head[u] = arc;
  }
}
