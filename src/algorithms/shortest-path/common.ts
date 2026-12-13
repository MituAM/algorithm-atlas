import type { Csr } from '../graph/csr';
import type { ReverseGraph, SearchTrace } from './types';

/** Collects settled nodes into a growable typed array. */
export class TraceRecorder {
  private nodes = new Uint32Array(1024);
  private sides = new Uint8Array(1024);
  private length = 0;

  push(node: number, side: number): void {
    if (this.length === this.nodes.length) {
      const nodes = new Uint32Array(this.length * 2);
      const sides = new Uint8Array(this.length * 2);
      nodes.set(this.nodes);
      sides.set(this.sides);
      this.nodes = nodes;
      this.sides = sides;
    }
    this.nodes[this.length] = node;
    this.sides[this.length] = side;
    this.length++;
  }

  finish(): SearchTrace {
    return { settled: this.nodes.slice(0, this.length), side: this.sides.slice(0, this.length) };
  }
}

/** Walks parent pointers back from `target`, returning nodes and edges source-first. */
export function walkBack(
  target: number,
  parentNode: Int32Array,
  parentEdge: Int32Array,
): { path: number[]; pathEdges: number[] } {
  const path = [target];
  const pathEdges: number[] = [];
  let v = target;
  while (parentNode[v]! >= 0) {
    pathEdges.push(parentEdge[v]!);
    v = parentNode[v]!;
    path.push(v);
  }
  return { path: path.reverse(), pathEdges: pathEdges.reverse() };
}

export function reverseGraph(g: Csr): ReverseGraph {
  const n = g.nodeCount;
  const m = g.targets.length;
  const offsets = new Uint32Array(n + 1);
  for (let e = 0; e < m; e++) offsets[g.targets[e]! + 1]!++;
  for (let v = 0; v < n; v++) offsets[v + 1]! += offsets[v]!;

  const cursor = offsets.slice(0, n);
  const sources = new Uint32Array(m);
  const edge = new Uint32Array(m);
  for (let u = 0; u < n; u++) {
    for (let e = g.offsets[u]!; e < g.offsets[u + 1]!; e++) {
      const slot = cursor[g.targets[e]!]!++;
      sources[slot] = u;
      edge[slot] = e;
    }
  }
  return { offsets, sources, edge };
}

export function checkNode(g: Csr, v: number, name: string): void {
  if (!Number.isInteger(v) || v < 0 || v >= g.nodeCount) {
    throw new RangeError(`${name} ${v} is not a node of the graph`);
  }
}
