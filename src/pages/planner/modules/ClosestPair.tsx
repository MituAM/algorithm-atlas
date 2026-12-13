import type { GeoJSONSource, MapMouseEvent } from 'maplibre-gl';
import { useEffect, useMemo, useState } from 'react';
import type { ClosestPairEvent } from '../../../algorithms/geometry/closestPair';
import { localProjection } from '../../../data/localProjection';
import { formatCount, formatDistance, formatMs } from '../../../ui/format';
import { setStopsVisible } from '../../../viz/map/cityLayers';
import { closestPairOverlay } from '../../../viz/map/closestPairOverlay';
import { PlayerControls } from '../../../viz/player/PlayerControls';
import { usePlayer } from '../../../viz/player/usePlayer';
import type { ClosestPairRuns } from '../../../workers/planner.worker';
import { plannerWorker } from '../../../workers/plannerClient';
import { usePlanner } from '../plannerContext';
import styles from './panel.module.css';

interface Site {
  lat: number;
  lon: number;
  label: string;
}

const POINTS_SOURCE = 'atlas-cp-points';
const STEP_SOURCE = 'atlas-cp-step';
const LAYERS = ['atlas-cp-box', 'atlas-cp-strip', 'atlas-cp-split', 'atlas-cp-check', 'atlas-cp-dot', 'atlas-cp-strip-dot', 'atlas-cp-best', 'atlas-cp-halo'];
const PROJ = localProjection(44.4355, 26.1025);
const MAX_POINTS = 2000;

const empty = { type: 'FeatureCollection' as const, features: [] };

export function ClosestPair() {
  const { map, city } = usePlanner();
  const { graph, stops } = city;
  const stations = useMemo<Site[]>(() => stops.map((s) => ({ lat: s.lat, lon: s.lon, label: s.name })), [stops]);

  const [sites, setSites] = useState<Site[]>(stations);
  const [result, setResult] = useState<{ runs: ClosestPairRuns; sites: Site[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const randomIntersections = (count: number) => {
    const picked = new Set<number>();
    while (picked.size < Math.min(count, graph.nodeCount)) picked.add(Math.floor(Math.random() * graph.nodeCount));
    setSites([...picked].map((v) => ({ lat: graph.lat[v]!, lon: graph.lon[v]!, label: `intersection ${v}` })));
  };

  useEffect(() => {
    if (sites.length < 2) return;
    let live = true;
    const timer = setTimeout(() => {
      const points = sites.map((s) => PROJ.toXY(s.lat, s.lon));
      plannerWorker()
        .then((w) => w.call('closestPair', { points }))
        .then(
          (runs) => {
            if (!live) return;
            setResult({ runs, sites });
            setError(null);
          },
          (err: unknown) => live && setError(err instanceof Error ? err.message : String(err)),
        );
    }, 120);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [sites]);

  // Layers: all points, plus a small source redrawn on every step.
  useEffect(() => {
    setStopsVisible(map, false);
    map.addSource(POINTS_SOURCE, { type: 'geojson', data: empty });
    map.addSource(STEP_SOURCE, { type: 'geojson', data: empty });
    const role = (r: string) => ['==', ['get', 'role'], r] as ['==', ['get', string], string];
    map.addLayer({ id: 'atlas-cp-box', type: 'line', source: STEP_SOURCE, filter: role('box'), paint: { 'line-color': '#1c2430', 'line-width': 1.2, 'line-dasharray': [2, 2] } });
    map.addLayer({ id: 'atlas-cp-strip', type: 'fill', source: STEP_SOURCE, filter: role('strip'), paint: { 'fill-color': '#f59e0b', 'fill-opacity': 0.16 } });
    map.addLayer({ id: 'atlas-cp-split', type: 'line', source: STEP_SOURCE, filter: role('split'), paint: { 'line-color': '#7c3aed', 'line-width': 2 } });
    map.addLayer({ id: 'atlas-cp-check', type: 'line', source: STEP_SOURCE, filter: role('check'), paint: { 'line-color': '#f59e0b', 'line-width': 1.6 } });
    map.addLayer({
      id: 'atlas-cp-dot',
      type: 'circle',
      source: POINTS_SOURCE,
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 3, 15, 6],
        'circle-color': '#ffffff',
        'circle-stroke-color': '#1c2430',
        'circle-stroke-width': 1.5,
      },
    });
    map.addLayer({
      id: 'atlas-cp-strip-dot',
      type: 'circle',
      source: STEP_SOURCE,
      filter: role('stripPoint'),
      paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 4, 15, 7], 'circle-color': '#f59e0b', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1 },
    });
    map.addLayer({ id: 'atlas-cp-best', type: 'line', source: STEP_SOURCE, filter: role('best'), paint: { 'line-color': '#e11d48', 'line-width': 4 } });
    // The answer can be a few metres long, so ring its endpoints to make it findable.
    map.addLayer({
      id: 'atlas-cp-halo',
      type: 'circle',
      source: STEP_SOURCE,
      filter: role('answer'),
      paint: { 'circle-radius': 16, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': '#e11d48', 'circle-stroke-width': 2.5 },
    });
    return () => {
      for (const id of [...LAYERS].reverse()) if (map.getLayer(id)) map.removeLayer(id);
      for (const id of [STEP_SOURCE, POINTS_SOURCE]) if (map.getSource(id)) map.removeSource(id);
      setStopsVisible(map, true);
    };
  }, [map]);

  useEffect(() => {
    map.getSource<GeoJSONSource>(POINTS_SOURCE)?.setData({
      type: 'FeatureCollection',
      features: sites.map((s) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [s.lon, s.lat] } })),
    });
  }, [map, sites]);

  // Clicking empty map adds a point.
  useEffect(() => {
    const onClick = (e: MapMouseEvent) =>
      setSites((prev) =>
        prev.length >= MAX_POINTS ? prev : [...prev, { lat: e.lngLat.lat, lon: e.lngLat.lng, label: `point ${prev.length + 1}` }],
      );
    map.on('click', onClick);
    return () => {
      map.off('click', onClick);
    };
  }, [map]);

  const runs = sites.length >= 2 ? (result?.runs ?? null) : null;
  const drawn = useMemo(() => result?.sites ?? [], [result]);
  const trace = runs?.trace ?? null;
  // Step k shows event k − 1; one extra step at the end shows the answer alone.
  const total = trace ? trace.length + 1 : 0;
  const player = usePlayer(total, trace, { baseSeconds: Math.min(40, Math.max(8, total * 0.06)) });
  const step = Math.min(Math.floor(player.step), total);
  const finished = runs !== null && step >= total;
  const event: ClosestPairEvent | null = trace && step > 0 && !finished ? trace[step - 1]! : null;

  const points = useMemo(() => drawn.map((s) => PROJ.toXY(s.lat, s.lon)), [drawn]);
  useEffect(() => {
    const data = runs ? closestPairOverlay(event, points, PROJ, finished ? { pair: runs.pair } : null) : empty;
    map.getSource<GeoJSONSource>(STEP_SOURCE)?.setData(data);
  }, [map, runs, event, points, finished]);

  const zoomToPair = () => {
    if (!runs?.pair) return;
    const [a, b] = runs.pair.map((i) => drawn[i]!);
    map.fitBounds(
      [
        [Math.min(a!.lon, b!.lon), Math.min(a!.lat, b!.lat)],
        [Math.max(a!.lon, b!.lon), Math.max(a!.lat, b!.lat)],
      ],
      { padding: 120, maxZoom: 17, duration: 600 },
    );
  };

  return (
    <div className={styles.module}>
      <p className={styles.lead}>
        Which two points are closest? Checking every pair costs n(n−1)/2 distances; divide and conquer needs
        O(n log n). Click the map to add points, or load a set below.
      </p>

      <section className={styles.block} aria-label="Points">
        <div className={styles.row}>
          <span className={styles.inline}>
            <b>{formatCount(sites.length)}</b> points
          </span>
          <div className={styles.buttonRow}>
            <button type="button" className={styles.button} onClick={() => setSites(stations)}>
              Metro stations
            </button>
            <button type="button" className={styles.button} onClick={() => randomIntersections(200)}>
              200 random
            </button>
            <button type="button" className={styles.button} onClick={() => randomIntersections(MAX_POINTS)}>
              2,000
            </button>
            <button type="button" className={styles.button} onClick={() => setSites([])}>
              Clear
            </button>
          </div>
        </div>
      </section>

      {sites.length < 2 && <p className={styles.muted}>Click the map to place at least two points.</p>}
      {error && <p className={styles.error}>{error}</p>}

      {runs && (
        <section className={styles.block} aria-label="Results">
          <div className={styles.bigStat}>
            <span>{runs.distance === Infinity ? '–' : formatDistance(runs.distance)}</span> apart
          </div>
          {runs.pair && (
            <p className={styles.summary}>
              {drawn[runs.pair[0]]!.label} and {drawn[runs.pair[1]]!.label}.{' '}
              <button type="button" className={styles.linkButton} onClick={zoomToPair}>
                Zoom to them
              </button>
            </p>
          )}
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Algorithm</th>
                <th className={styles.num}>Distances computed</th>
                <th className={styles.num}>Runtime</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  Divide and conquer<span className={styles.tag}>animated</span>
                </td>
                <td className={styles.num}>{formatCount(runs.divide.comparisons)}</td>
                <td className={styles.num}>{formatMs(runs.divide.timeMs)}</td>
              </tr>
              <tr>
                <td>
                  Brute force<span className={styles.tag}>timing only</span>
                </td>
                <td className={styles.num}>{formatCount(runs.brute.comparisons)}</td>
                <td className={styles.num}>{formatMs(runs.brute.timeMs)}</td>
              </tr>
            </tbody>
          </table>
        </section>
      )}

      {runs && (
        <section className={styles.block} aria-label="Animation">
          <PlayerControls player={player} unit="steps" />
          <p className={styles.muted} aria-live="polite">
            {finished ? 'Done: the red line is the closest pair.' : event ? describe(event) : 'Press play to watch the recursion.'}
          </p>
          <ul className={styles.legend}>
            <li>
              <i style={{ background: '#7c3aed' }} /> split line
            </li>
            <li>
              <i style={{ background: '#f59e0b', opacity: 0.5 }} /> strip of width 2δ
            </li>
            <li>
              <i style={{ background: '#f59e0b' }} /> distance computed
            </li>
            <li>
              <i style={{ background: '#e11d48' }} /> best pair
            </li>
          </ul>
        </section>
      )}

      <section className={styles.notes}>
        <h3>How it works</h3>
        <p>
          Sort the points by x. Split them at the median into a left and a right half, solve each half recursively,
          and let δ be the smaller of the two answers. The closest pair overall is either that one or a pair with
          one point on each side, and such a pair must lie in the <b>strip</b> of points within δ of the split line.
        </p>
        <p>
          The strip can hold many points, but scanned from bottom to top each one only needs comparing with the next{' '}
          <b>7</b>. The strip points less than δ above a given point fit in a 2δ × δ rectangle centred on the line.
          Each half of it is a δ × δ square whose points are at least δ apart (they belong to the same side), so it
          holds at most 4, and the rectangle at most 8: the point itself and 7 others. Keeping each half sorted by y as a by-product of the recursion (merging,
          as in merge sort) makes every level O(n), so T(n) = 2T(n/2) + O(n) = <b>O(n log n)</b>.
        </p>
        <p className={styles.muted}>
          Distances use a flat projection in metres centred on Bucharest; across the city it differs from the
          great-circle distance by less than 0.1%.
        </p>
      </section>
    </div>
  );
}

function describe(e: ClosestPairEvent): string {
  const depth = `depth ${e.depth}`;
  switch (e.kind) {
    case 'split':
      return `Split ${e.size} points at the median x into halves of ${Math.floor(e.size / 2)} and ${Math.ceil(e.size / 2)} (${depth}).`;
    case 'base': {
      const pairs = (e.size * (e.size - 1)) / 2;
      return `Base case (${depth}): ${e.size} points, so compare ${plural(pairs, 'pair')} directly. Best ${formatDistance(e.distance)}.`;
    }
    case 'strip':
      return (
        `Combine (${depth}): the halves' best is δ = ${formatDistance(e.delta)}. ` +
        `${plural(e.strip.length, 'point')} within δ of the line, ${plural(e.checks.length, 'distance')} checked; ` +
        `best now ${formatDistance(e.distance)}.`
      );
  }
}

function plural(n: number, word: string): string {
  return `${formatCount(n)} ${word}${n === 1 ? '' : 's'}`;
}
