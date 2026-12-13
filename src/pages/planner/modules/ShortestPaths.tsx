import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { nearestNode, placeLabel } from '../../../data/spatial';
import { travelTime } from '../../../data/roadModel';
import { formatCount, formatDistance, formatDuration, formatMs } from '../../../ui/format';
import { useMarker, useSegmentLayer } from '../../../viz/map/hooks';
import { explorationSegments, pathSegments } from '../../../viz/map/searchOverlay';
import { hexColor } from '../../../viz/map/SegmentLayer';
import { PlayerControls } from '../../../viz/player/PlayerControls';
import { usePlayer } from '../../../viz/player/usePlayer';
import type { Metric, PathAlgorithm, PathRun } from '../../../workers/planner.worker';
import { plannerWorker } from '../../../workers/plannerClient';
import { usePlanner } from '../plannerContext';
import styles from './panel.module.css';

const PRESETS = [
  { from: 'Gara de Nord 1', to: 'Titan' },
  { from: 'Pipera', to: 'Berceni' },
  { from: 'Preciziei', to: 'Pantelimon' },
  { from: 'Universitate', to: 'Piața Romană' },
];

const ALGORITHMS: Record<PathAlgorithm, { name: string; short: string }> = {
  dijkstra: { name: 'Dijkstra', short: 'Dijkstra' },
  astar: { name: 'A* (straight-line heuristic)', short: 'A*' },
  bidirectional: { name: 'Bidirectional Dijkstra', short: 'Bidirectional' },
};

const FORWARD = '#2f6fde';
const BACKWARD = '#e4572e';

export function ShortestPaths() {
  const { map, city } = usePlanner();
  const { graph, stops } = city;
  const stopNode = (name: string) => stops.find((s) => s.name === name)?.node ?? 0;

  const [source, setSource] = useState(() => stopNode(PRESETS[0]!.from));
  const [target, setTarget] = useState(() => stopNode(PRESETS[0]!.to));
  const [metric, setMetric] = useState<Metric>('distance');
  const [shown, setShown] = useState<PathAlgorithm>('dijkstra');
  const [runs, setRuns] = useState<PathRun[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const nextClick = useRef<'source' | 'target'>('source');

  useEffect(() => {
    let live = true;
    plannerWorker()
      .then((w) => w.call('shortestPaths', { source, target, metric }))
      .then(
        (result) => {
          if (!live) return;
          setRuns(result);
          setError(null);
        },
        (err: unknown) => live && setError(err instanceof Error ? err.message : String(err)),
      );
    return () => {
      live = false;
    };
  }, [source, target, metric]);

  // Clicks on the map move A, then B, then A again.
  useEffect(() => {
    const onClick = (e: { lngLat: { lng: number; lat: number } }) => {
      const v = nearestNode(graph, e.lngLat.lat, e.lngLat.lng);
      if (nextClick.current === 'source') setSource(v);
      else setTarget(v);
      nextClick.current = nextClick.current === 'source' ? 'target' : 'source';
    };
    map.on('click', onClick);
    return () => {
      map.off('click', onClick);
    };
  }, [map, graph]);

  const sourcePos = useMemo<[number, number]>(() => [graph.lon[source]!, graph.lat[source]!], [graph, source]);
  const targetPos = useMemo<[number, number]>(() => [graph.lon[target]!, graph.lat[target]!], [graph, target]);
  useMarker(map, {
    label: 'A',
    className: `${styles.pin} ${styles.pinA}`,
    lngLat: sourcePos,
    onDragEnd: ({ lng, lat }) => setSource(nearestNode(graph, lat, lng)),
  });
  useMarker(map, {
    label: 'B',
    className: `${styles.pin} ${styles.pinB}`,
    lngLat: targetPos,
    onDragEnd: ({ lng, lat }) => setTarget(nearestNode(graph, lat, lng)),
  });

  const run = runs?.find((r) => r.algorithm === shown) ?? null;
  const total = run?.traceNodes.length ?? 0;
  const player = usePlayer(total, run);

  const explored = useSegmentLayer(map, 'atlas-sp-explored', {
    width: 1.8,
    colors: [hexColor(FORWARD, 0.45), hexColor(BACKWARD, 0.45)],
    fresh: [hexColor('#0b3d91', 1), hexColor('#9a2a0a', 1)],
  });
  const casing = useSegmentLayer(map, 'atlas-sp-route-casing', {
    width: 7,
    colors: [hexColor('#ffffff', 0.95)],
  });
  const route = useSegmentLayer(map, 'atlas-sp-route', { width: 4, colors: [hexColor('#111827', 1)] });

  const exploredData = useMemo(
    () => (run ? explorationSegments(graph, run.traceNodes, run.traceSides) : null),
    [graph, run],
  );
  const routeData = useMemo(() => (run ? pathSegments(graph, run.pathEdges, total) : null), [graph, run, total]);

  useEffect(() => {
    explored?.setStyle({ trail: Math.max(25, total * 0.04) });
    explored?.setData(exploredData, 0);
  }, [explored, exploredData, total]);
  useEffect(() => {
    casing?.setData(routeData, 0);
    route?.setData(routeData, 0);
  }, [casing, route, routeData]);
  useEffect(() => {
    explored?.setStep(player.step);
    casing?.setStep(player.step);
    route?.setStep(player.step);
  }, [explored, casing, route, player.step]);

  const frame = useCallback(
    (s: number, t: number, duration = 600) => {
      map.fitBounds(
        [
          [Math.min(graph.lon[s]!, graph.lon[t]!), Math.min(graph.lat[s]!, graph.lat[t]!)],
          [Math.max(graph.lon[s]!, graph.lon[t]!), Math.max(graph.lat[s]!, graph.lat[t]!)],
        ],
        { padding: 80, maxZoom: 15, duration },
      );
    },
    [map, graph],
  );

  // Open on the default route rather than the whole region.
  const initial = useRef({ source, target });
  useEffect(() => {
    frame(initial.current.source, initial.current.target, 0);
  }, [frame]);

  const choosePreset = (index: number) => {
    const p = PRESETS[index]!;
    const s = stopNode(p.from);
    const t = stopNode(p.to);
    setSource(s);
    setTarget(t);
    nextClick.current = 'source';
    frame(s, t);
  };

  const summary = run ? routeSummary(graph, run.pathEdges) : null;
  const costs = runs?.map((r) => r.cost) ?? [];
  const agree = costs.every((c) => Math.abs(c - costs[0]!) <= 1e-6 * Math.max(1, costs[0]!));
  const fewest = runs ? Math.min(...runs.map((r) => r.settled)) : 0;

  return (
    <div className={styles.module}>
      <p className={styles.lead}>
        Three searches for the same route. Drag <b>A</b> and <b>B</b> or click the map; each search runs
        in a background thread on the full graph and the map replays the order in which it settled nodes.
      </p>

      <section className={styles.block} aria-label="Route">
        <div className={styles.endpoints}>
          <div>
            <span className={`${styles.badge} ${styles.badgeA}`}>A</span>
            {placeLabel(graph, stops, source)}
          </div>
          <div>
            <span className={`${styles.badge} ${styles.badgeB}`}>B</span>
            {placeLabel(graph, stops, target)}
          </div>
          <button
            type="button"
            className={styles.swap}
            onClick={() => {
              setSource(target);
              setTarget(source);
            }}
            aria-label="Swap A and B"
            title="Swap A and B"
          >
            ⇅
          </button>
        </div>
        <div className={styles.row}>
          <label className={styles.inline}>
            Try
            <select
              defaultValue=""
              onChange={(e) => {
                if (e.target.value !== '') choosePreset(Number(e.target.value));
                e.target.value = '';
              }}
            >
              <option value="" disabled>
                a preset route…
              </option>
              {PRESETS.map((p, i) => (
                <option key={p.from + p.to} value={i}>
                  {p.from} → {p.to}
                </option>
              ))}
            </select>
          </label>
          <div className={styles.segmented} role="radiogroup" aria-label="Optimise for">
            {(['distance', 'time'] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={metric === m}
                className={metric === m ? styles.on : undefined}
                onClick={() => setMetric(m)}
              >
                {m === 'distance' ? 'Shortest' : 'Fastest'}
              </button>
            ))}
          </div>
        </div>
      </section>

      {error && <p className={styles.error}>{error}</p>}

      {runs && (
        <section className={styles.block} aria-label="Results">
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Algorithm</th>
                <th className={styles.num}>Settled</th>
                <th className={styles.num} title="Edges examined">Edges</th>
                <th className={styles.num}>Runtime</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => (
                <tr
                  key={r.algorithm}
                  className={`${styles.clickable} ${r.algorithm === shown ? styles.selected : ''}`}
                  onClick={() => setShown(r.algorithm)}
                >
                  <td>
                    <label className={styles.pick}>
                      <input
                        type="radio"
                        name="shown-algorithm"
                        checked={r.algorithm === shown}
                        onChange={() => setShown(r.algorithm)}
                      />
                      {ALGORITHMS[r.algorithm].short}
                    </label>
                  </td>
                  <td className={styles.num}>
                    {formatCount(r.settled)}
                    {r.settled === fewest && <span className={styles.best}> ★</span>}
                  </td>
                  <td className={styles.num}>{formatCount(r.relaxed)}</td>
                  <td className={styles.num}>{formatMs(r.timeMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {summary && (
            <p className={styles.summary}>
              Route: <b>{formatDistance(summary.metres)}</b>, about <b>{formatDuration(summary.seconds)}</b> at the
              speed limit.{' '}
              {agree ? (
                <span className={styles.ok}>All three found the same cost.</span>
              ) : (
                <span className={styles.error}>The costs differ, which should not happen.</span>
              )}
            </p>
          )}
          {summary === null && run && run.cost === Infinity && <p>B cannot be reached from A.</p>}
        </section>
      )}

      {run && (
        <section className={styles.block} aria-label="Animation">
          <PlayerControls player={player} unit="nodes settled" />
          <ul className={styles.legend}>
            <li>
              <i style={{ background: FORWARD }} /> scanned from A
            </li>
            {shown === 'bidirectional' && (
              <li>
                <i style={{ background: BACKWARD }} /> scanned from B
              </li>
            )}
            <li>
              <i style={{ background: '#111827' }} /> {metric === 'distance' ? 'shortest' : 'fastest'} route
            </li>
          </ul>
        </section>
      )}

      <section className={styles.notes}>
        <h3>How they differ</h3>
        <p>
          <b>Dijkstra</b> settles nodes in order of distance from A, so it grows a roughly circular region
          until it reaches B. With a binary heap it runs in O((n + m) log n).
        </p>
        <p>
          <b>A*</b> orders the queue by distance so far plus a lower bound on what remains: the straight-line
          distance to B, or for the fastest route that distance at the network&apos;s top speed. No road is
          shorter than the straight line between its ends, so the bound is <i>consistent</i>, nodes are never
          reopened, and the search leans towards B. The worst case is the same as Dijkstra; the gain is in
          practice. The time bound is much looser, which is why A* helps less for fastest routes.
        </p>
        <p>
          <b>Bidirectional Dijkstra</b> searches from A forwards and from B backwards over reversed edges and
          stops when the two queue minimums add up to at least the best A→B path seen so far. Two discs of
          radius r/2 cover about half the area of one disc of radius r.
        </p>
        <p className={styles.muted}>
          Settled counts and runtimes depend on the route; try a short one and a cross-city one. Runtimes are
          the median of several runs without tracing, measured in the worker.
        </p>
      </section>
    </div>
  );
}

function routeSummary(
  graph: { length: Float32Array; speed: Uint8Array },
  edges: Uint32Array,
): { metres: number; seconds: number } | null {
  if (edges.length === 0) return null;
  let metres = 0;
  let seconds = 0;
  for (const e of edges) {
    metres += graph.length[e]!;
    seconds += travelTime(graph.length[e]!, graph.speed[e]!);
  }
  return { metres, seconds };
}
