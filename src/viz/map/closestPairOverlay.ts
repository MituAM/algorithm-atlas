import type { Feature, FeatureCollection, Geometry } from 'geojson';
import type { Box, ClosestPairEvent, Point } from '../../algorithms/geometry/closestPair';
import type { LocalProjection } from '../../data/localProjection';

export type OverlayRole = 'box' | 'strip' | 'split' | 'check' | 'best' | 'stripPoint' | 'answer';

/**
 * What to draw for one event of the closest-pair run: the subproblem's
 * bounding box, the split line, the strip of width 2δ around it with the
 * points in it, the distances computed there, and the best pair so far.
 * `final` draws just the answer.
 */
export function closestPairOverlay(
  event: ClosestPairEvent | null,
  points: readonly Point[],
  proj: LocalProjection,
  final: { pair: [number, number] | null } | null,
): FeatureCollection {
  const features: Feature[] = [];
  const at = (x: number, y: number): [number, number] => {
    const { lat, lon } = proj.toLatLon(x, y);
    return [lon, lat];
  };
  const add = (role: OverlayRole, geometry: Geometry) => features.push({ type: 'Feature', properties: { role }, geometry });
  const segment = (role: OverlayRole, a: number, b: number) =>
    add(role, { type: 'LineString', coordinates: [at(points[a]!.x, points[a]!.y), at(points[b]!.x, points[b]!.y)] });

  if (final) {
    if (final.pair) {
      segment('best', final.pair[0], final.pair[1]);
      for (const i of final.pair) add('answer', { type: 'Point', coordinates: at(points[i]!.x, points[i]!.y) });
    }
    return { type: 'FeatureCollection', features };
  }
  if (!event) return { type: 'FeatureCollection', features };

  const [minX, minY, maxX, maxY] = pad(event.box);
  add('box', {
    type: 'Polygon',
    coordinates: [[at(minX, minY), at(maxX, minY), at(maxX, maxY), at(minX, maxY), at(minX, minY)]],
  });

  if (event.kind === 'split' || event.kind === 'strip') {
    add('split', { type: 'LineString', coordinates: [at(event.midX, minY), at(event.midX, maxY)] });
  }
  if (event.kind === 'strip') {
    if (Number.isFinite(event.delta)) {
      const left = Math.max(minX, event.midX - event.delta);
      const right = Math.min(maxX, event.midX + event.delta);
      add('strip', {
        type: 'Polygon',
        coordinates: [[at(left, minY), at(right, minY), at(right, maxY), at(left, maxY), at(left, minY)]],
      });
    }
    for (const [a, b] of event.checks) segment('check', a, b);
    for (const i of event.strip) add('stripPoint', { type: 'Point', coordinates: at(points[i]!.x, points[i]!.y) });
  }
  if (event.kind !== 'split' && event.pair) segment('best', event.pair[0], event.pair[1]);
  return { type: 'FeatureCollection', features };
}

/** A little margin so points on the edge of a box aren't drawn on its outline. */
function pad([minX, minY, maxX, maxY]: Box): Box {
  const m = 40;
  return [minX - m, minY - m, maxX + m, maxY + m];
}
