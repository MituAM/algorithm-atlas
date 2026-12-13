import { edgeCoordinates, type RoadGraph } from '../../data/roadGraph';
import type { MstRuns } from '../../workers/planner.worker';
import type { Polyline } from './segments';

export const MstKind = { Tree: 0, Rejected: 1 } as const;

type Point = { lat: number; lon: number };

/**
 * Lines to draw for one MST run. Step k + 1 shows the k-th trace event:
 * for Kruskal every edge it considered (rejected ones as a brief red flash),
 * for Prim each edge as it joins the tree. With street distances, tree edges
 * follow the actual road path.
 */
export function mstPolylines(
  runs: MstRuns,
  algorithm: 'kruskal' | 'prim',
  points: readonly Point[],
  graph: RoadGraph,
): Polyline[] {
  const roadsOf = new Map<number, [number, number][][]>();
  if (runs.roads) {
    const { pair, offsets, edges } = runs.roads;
    pair.forEach((e, i) => {
      const lines: [number, number][][] = [];
      for (let k = offsets[i]!; k < offsets[i + 1]!; k++) lines.push(edgeCoordinates(graph, edges[k]!));
      roadsOf.set(e, lines);
    });
  }

  const chord = (e: number): [number, number][] => {
    const a = points[runs.u[e]!]!;
    const b = points[runs.v[e]!]!;
    return [
      [a.lon, a.lat],
      [b.lon, b.lat],
    ];
  };

  const treeLines = (e: number, order: number): Polyline[] => {
    const roads = roadsOf.get(e);
    if (!roads) return [{ coords: chord(e), order, kind: MstKind.Tree }];
    return roads.map((coords) => ({ coords, order, kind: MstKind.Tree }));
  };

  const out: Polyline[] = [];
  if (algorithm === 'kruskal') {
    const { considered, accepted } = runs.kruskal;
    considered.forEach((e, k) => {
      if (accepted[k]) out.push(...treeLines(e, k + 1));
      else out.push({ coords: chord(e), order: k + 1, kind: MstKind.Rejected });
    });
  } else {
    runs.prim.tree.forEach((e, k) => out.push(...treeLines(e, k + 1)));
  }
  return out;
}

/** Number of components after each Kruskal step: index s holds the count once s edges were considered. */
export function componentsAfter(pointCount: number, accepted: Uint8Array): Uint32Array {
  const out = new Uint32Array(accepted.length + 1);
  out[0] = pointCount;
  for (let k = 0; k < accepted.length; k++) out[k + 1] = out[k]! - accepted[k]!;
  return out;
}
