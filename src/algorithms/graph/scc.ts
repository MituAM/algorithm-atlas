import type { Csr } from './csr';

export interface Components {
  count: number;
  /** Component id of every node, 0..count-1. */
  component: Int32Array;
}

/**
 * Strongly connected components with Tarjan's algorithm, O(n + m).
 *
 * Written with an explicit stack: road graphs have long chains of nodes, and the
 * recursive version overflows the JS call stack on a city-sized input.
 */
export function stronglyConnectedComponents(g: Csr): Components {
  const n = g.nodeCount;
  const index = new Int32Array(n).fill(-1);
  const low = new Int32Array(n);
  const onStack = new Uint8Array(n);
  const component = new Int32Array(n).fill(-1);
  const nextEdge = new Uint32Array(n);

  const sccStack: number[] = [];
  const dfs: number[] = [];
  let counter = 0;
  let count = 0;

  for (let root = 0; root < n; root++) {
    if (index[root] !== -1) continue;
    visit(root);

    while (dfs.length > 0) {
      const v = dfs[dfs.length - 1]!;
      const e = nextEdge[v]!;
      if (e < g.offsets[v + 1]!) {
        nextEdge[v] = e + 1;
        const w = g.targets[e]!;
        if (index[w] === -1) {
          visit(w);
        } else if (onStack[w]) {
          low[v] = Math.min(low[v]!, index[w]!);
        }
        continue;
      }

      dfs.pop();
      if (low[v] === index[v]) {
        let w: number;
        do {
          w = sccStack.pop()!;
          onStack[w] = 0;
          component[w] = count;
        } while (w !== v);
        count++;
      }
      const parent = dfs[dfs.length - 1];
      if (parent !== undefined) low[parent] = Math.min(low[parent]!, low[v]!);
    }
  }

  return { count, component };

  function visit(v: number): void {
    index[v] = low[v] = counter++;
    nextEdge[v] = g.offsets[v]!;
    sccStack.push(v);
    onStack[v] = 1;
    dfs.push(v);
  }
}

/** Id of the component with the most nodes. */
export function largestComponent({ count, component }: Components): number {
  const sizes = new Uint32Array(count);
  for (const c of component) sizes[c]!++;
  let best = 0;
  for (let c = 1; c < count; c++) if (sizes[c]! > sizes[best]!) best = c;
  return best;
}
