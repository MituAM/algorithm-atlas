import type { GeoJSONSource } from 'maplibre-gl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ROAD_CLASS_NAMES } from '../../../data/roadModel';
import { nearestNode, placeLabel } from '../../../data/spatial';
import { formatCount, formatMs } from '../../../ui/format';
import { cutSides, flowTimeline, phaseAt, type TimedEdges } from '../../../viz/map/flowOverlay';
import { circleRing } from '../../../viz/map/geojson';
import { useMarker, useSegmentLayer } from '../../../viz/map/hooks';
import { originOf } from '../../../viz/map/searchOverlay';
import { buildSegments } from '../../../viz/map/segments';
import { hexColor } from '../../../viz/map/SegmentLayer';
import { PlayerControls } from '../../../viz/player/PlayerControls';
import { usePlayer } from '../../../viz/player/usePlayer';
import type { FlowAlgorithm, FlowRuns } from '../../../workers/planner.worker';
import { plannerWorker } from '../../../workers/plannerClient';
import { usePlanner } from '../plannerContext';
import styles from './panel.module.css';

const ZONES_SOURCE = 'atlas-flow-zones';
const SOURCE_COLOR = '#2f6fde';
const SINK_COLOR = '#e4572e';
// Blue and orange mean "A's side" and "B's side" (zones and final tint), so
// flow states get colours of their own.
const CARRYING = '#0e9f6e';
const SATURATED = '#7c3aed';
const CUT = '#e11d48';

export function Resilience() {
  const { map, city } = usePlanner();
  const { graph, stops } = city;
  const stopNode = (name: string) => stops.find((s) => s.name === name)?.node ?? 0;

  const [source, setSource] = useState(() => stopNode('Gara de Nord 1'));
  const [sink, setSink] = useState(() => stopNode('Titan'));
  const [radius, setRadius] = useState(1200);
  const [shown, setShown] = useState<FlowAlgorithm>('dinic');
  const [runs, setRuns] = useState<FlowRuns | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nextClick = useRef<'source' | 'sink'>('source');

  useEffect(() => {
    let live = true;
    const zone = (v: number) => ({ lat: graph.lat[v]!, lon: graph.lon[v]!, radius });
    const timer = setTimeout(() => {
      setBusy(true);
      plannerWorker()
        .then((w) => w.call('maxFlow', { source: zone(source), sink: zone(sink) }))
        .then(
          (result) => {
            if (!live) return;
            setRuns(result);
            setError(null);
          },
          (err: unknown) => {
            if (!live) return;
            setRuns(null);
            setError(err instanceof Error ? err.message : String(err));
          },
        )
        .finally(() => live && setBusy(false));
    }, 200);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [graph, source, sink, radius]);

  // Clicks move the source zone, then the sink zone, alternately.
  useEffect(() => {
    const onClick = (e: { lngLat: { lng: number; lat: number } }) => {
      const v = nearestNode(graph, e.lngLat.lat, e.lngLat.lng);
      if (nextClick.current === 'source') setSource(v);
      else setSink(v);
      nextClick.current = nextClick.current === 'source' ? 'sink' : 'source';
    };
    map.on('click', onClick);
    return () => {
      map.off('click', onClick);
    };
  }, [map, graph]);

  const sourcePos = useMemo<[number, number]>(() => [graph.lon[source]!, graph.lat[source]!], [graph, source]);
  const sinkPos = useMemo<[number, number]>(() => [graph.lon[sink]!, graph.lat[sink]!], [graph, sink]);
  useMarker(map, {
    label: 'A',
    className: `${styles.pin} ${styles.pinA}`,
    lngLat: sourcePos,
    onDragEnd: ({ lng, lat }) => setSource(nearestNode(graph, lat, lng)),
  });
  useMarker(map, {
    label: 'B',
    className: `${styles.pin} ${styles.pinB}`,
    lngLat: sinkPos,
    onDragEnd: ({ lng, lat }) => setSink(nearestNode(graph, lat, lng)),
  });

  // Zone circles.
  useEffect(() => {
    map.addSource(ZONES_SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    const color = ['match', ['get', 'role'], 'source', SOURCE_COLOR, SINK_COLOR] as unknown as string;
    map.addLayer({ id: 'atlas-flow-zone-fill', type: 'fill', source: ZONES_SOURCE, paint: { 'fill-color': color, 'fill-opacity': 0.08 } });
    map.addLayer({
      id: 'atlas-flow-zone-line',
      type: 'line',
      source: ZONES_SOURCE,
      paint: { 'line-color': color, 'line-width': 1.5, 'line-dasharray': [3, 2] },
    });
    return () => {
      for (const id of ['atlas-flow-zone-line', 'atlas-flow-zone-fill']) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(ZONES_SOURCE)) map.removeSource(ZONES_SOURCE);
    };
  }, [map]);

  useEffect(() => {
    const r = Math.max(radius, 60);
    map.getSource<GeoJSONSource>(ZONES_SOURCE)?.setData({
      type: 'FeatureCollection',
      features: [
        { role: 'source', pos: sourcePos },
        { role: 'sink', pos: sinkPos },
      ].map(({ role, pos }) => ({
        type: 'Feature',
        properties: { role },
        geometry: { type: 'Polygon', coordinates: [circleRing(pos[1], pos[0], r)] },
      })),
    });
  }, [map, sourcePos, sinkPos, radius]);

  const trace = runs?.traces[shown] ?? null;
  const total = trace?.amount.length ?? 0;
  const timeline = useMemo(
    () => (runs && trace ? flowTimeline({ trace, capacity: runs.capacity }) : null),
    [runs, trace],
  );
  const player = usePlayer(total, timeline, { baseSeconds: 8 });

  const sidesLayer = useSegmentLayer(map, 'atlas-flow-sides', {
    width: 1.4,
    colors: [hexColor(SOURCE_COLOR, 0.22), hexColor(SINK_COLOR, 0.35)],
  });
  const stateLayer = useSegmentLayer(map, 'atlas-flow-state', {
    width: 2.6,
    colors: [hexColor(CARRYING, 0.85), hexColor(SATURATED, 1)],
  });
  const pathLayer = useSegmentLayer(map, 'atlas-flow-path', {
    width: 3.6,
    colors: [hexColor('#111827', 1), hexColor('#f59e0b', 1)],
  });
  const cutCasing = useSegmentLayer(map, 'atlas-flow-cut-casing', { width: 10, colors: [hexColor('#ffffff', 0.95)] });
  const cutLayer = useSegmentLayer(map, 'atlas-flow-cut', { width: 6, colors: [hexColor(CUT, 1)] });

  const toSegments = useCallback(
    (t: TimedEdges) =>
      buildSegments(graph, t.edges, (i) => ({ order: t.order[i]!, until: t.until[i]!, kind: t.kind[i]! }), originOf(graph)),
    [graph],
  );

  useEffect(() => {
    if (!runs || !timeline) {
      for (const l of [sidesLayer, stateLayer, pathLayer, cutCasing, cutLayer]) l?.setData(null);
      return;
    }
    sidesLayer?.setData(toSegments(cutSides(graph, runs.sourceSide, total)), 0);
    stateLayer?.setData(toSegments(timeline.states), 0);
    pathLayer?.setData(toSegments(timeline.paths), 0);
    const cut = buildSegments(graph, runs.cutEdges, () => ({ order: total, kind: 0 }), originOf(graph));
    cutCasing?.setData(cut, 0);
    cutLayer?.setData(cut, 0);
  }, [runs, timeline, total, graph, toSegments, sidesLayer, stateLayer, pathLayer, cutCasing, cutLayer]);

  useEffect(() => {
    // At the end, step past the last path's highlight so only the result shows.
    const step = player.step >= total ? total + 1.5 : player.step;
    for (const l of [sidesLayer, stateLayer, pathLayer, cutCasing, cutLayer]) l?.setStep(step);
  }, [player.step, total, sidesLayer, stateLayer, pathLayer, cutCasing, cutLayer]);

  const flowSoFar = useMemo(() => {
    if (!trace) return null;
    const out = new Float64Array(trace.amount.length + 1);
    trace.amount.forEach((a, k) => (out[k + 1] = out[k]! + a));
    return out;
  }, [trace]);

  const step = Math.min(Math.floor(player.step), total);
  const cutByClass = useMemo(() => {
    if (!runs) return [];
    const counts = new Map<number, number>();
    for (const e of runs.cutEdges) counts.set(graph.roadClass[e]!, (counts.get(graph.roadClass[e]!) ?? 0) + 1);
    return [...counts].sort((a, b) => a[0] - b[0]).map(([cls, n]) => `${n} ${ROAD_CLASS_NAMES[cls]}`);
  }, [runs, graph]);

  const zoomToCut = () => {
    if (!runs || runs.cutEdges.length === 0) return;
    let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const edge of runs.cutEdges) {
      for (const v of [graph.sources[edge]!, graph.targets[edge]!]) {
        w = Math.min(w, graph.lon[v]!);
        e = Math.max(e, graph.lon[v]!);
        s = Math.min(s, graph.lat[v]!);
        n = Math.max(n, graph.lat[v]!);
      }
    }
    map.fitBounds([[w, s], [e, n]], { padding: 70, maxZoom: 16, duration: 600 });
  };

  return (
    <div className={styles.module}>
      <p className={styles.lead}>
        How many vehicles per hour can get from zone <b>A</b> to zone <b>B</b>, and which streets limit it? Every road
        gets a capacity from its lanes and class; a max-flow algorithm finds the flow and the minimum cut. Pick Dinic
        or Edmonds–Karp below to replay how it got there. Drag the pins or click the map to move the zones.
      </p>

      <section className={styles.block} aria-label="Zones">
        <div className={styles.endpoints}>
          <div>
            <span className={`${styles.badge} ${styles.badgeA}`}>A</span>
            {placeLabel(graph, stops, source)}
          </div>
          <div>
            <span className={`${styles.badge} ${styles.badgeB}`}>B</span>
            {placeLabel(graph, stops, sink)}
          </div>
          <button
            type="button"
            className={styles.swap}
            onClick={() => {
              setSource(sink);
              setSink(source);
            }}
            aria-label="Swap A and B"
            title="Swap A and B"
          >
            ⇅
          </button>
        </div>
        <label className={styles.slider}>
          <span>
            Zone radius <b>{radius === 0 ? 'single intersection' : `${(radius / 1000).toFixed(1)} km`}</b>
          </span>
          <input
            type="range"
            min={0}
            max={2500}
            step={100}
            value={radius}
            onChange={(e) => setRadius(Number(e.target.value))}
          />
        </label>
      </section>

      {error && <p className={styles.error}>{error}</p>}

      {runs && (
        <section className={styles.block} aria-label="Results" aria-busy={busy}>
          <div className={styles.bigStat}>
            <span>{formatCount(Math.round(runs.value))}</span> vehicles per hour
            {busy && <em className={styles.updating}> updating…</em>}
          </div>
          <p className={styles.summary}>
            from {formatCount(runs.sourceNodes)} intersections around A to {formatCount(runs.sinkNodes)} around B.
          </p>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Algorithm</th>
                <th className={styles.num}>Phases</th>
                <th className={styles.num}>Paths</th>
                <th className={styles.num}>Runtime</th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ['dinic', 'Dinic', runs.dinic.phases, runs.dinic.paths, runs.dinic.timeMs],
                  ['edmondsKarp', 'Edmonds–Karp', runs.edmondsKarp.paths, runs.edmondsKarp.paths, runs.edmondsKarp.timeMs],
                ] as const
              ).map(([id, name, phases, paths, ms]) => (
                <tr
                  key={id}
                  className={`${styles.clickable} ${id === shown ? styles.selected : ''}`}
                  onClick={() => setShown(id)}
                >
                  <td>
                    <label className={styles.pick}>
                      <input type="radio" name="shown-flow" checked={id === shown} onChange={() => setShown(id)} />
                      {name}
                    </label>
                  </td>
                  <td className={styles.num}>{formatCount(phases)}</td>
                  <td className={styles.num}>{formatCount(paths)}</td>
                  <td className={styles.num}>{formatMs(ms)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={styles.muted}>
            An Edmonds–Karp phase is one BFS and one path. A Dinic phase builds one level graph and may push along several
            paths before the next BFS.
          </p>
          <p className={styles.summary}>
            <b>Bottleneck:</b> {runs.cutEdges.length} road segments ({cutByClass.join(', ')}) with a combined capacity
            of {formatCount(Math.round(runs.cutCapacity))} vehicles per hour.{' '}
            {Math.abs(runs.cutCapacity - runs.value) < 1e-6 ? (
              <span className={styles.ok}>Equal to the maximum flow.</span>
            ) : (
              <span className={styles.error}>Not equal to the flow, which should not happen.</span>
            )}{' '}
            <button type="button" className={styles.linkButton} onClick={zoomToCut}>
              Zoom to the cut
            </button>
          </p>
        </section>
      )}

      {runs && flowSoFar && (
        <section className={styles.block} aria-label="Animation">
          <PlayerControls player={player} unit="augmenting paths" />
          <p className={styles.muted}>
            {step === 0
              ? 'No flow yet.'
              : `${
                  shown === 'dinic'
                    ? `Phase ${phaseAt(trace!.phaseStart, step) + 1} of ${runs.dinic.phases}`
                    : `Path ${step} of ${total}, each found by its own BFS`
                } · ${formatCount(Math.round(flowSoFar[step]!))} vehicles/hour routed so far`}
          </p>
          <ul className={styles.legend}>
            <li>
              <i style={{ background: CARRYING }} /> carries flow
            </li>
            <li>
              <i style={{ background: SATURATED }} /> at capacity
            </li>
            <li>
              <i style={{ background: '#111827' }} /> latest path
            </li>
            <li>
              <i style={{ background: '#f59e0b' }} /> path undoes earlier flow
            </li>
            <li>
              <i style={{ background: CUT }} /> minimum cut
            </li>
            <li>
              <i style={{ background: SOURCE_COLOR, opacity: 0.5 }} /> A&apos;s side
            </li>
            <li>
              <i style={{ background: SINK_COLOR, opacity: 0.5 }} /> B&apos;s side
            </li>
          </ul>
        </section>
      )}

      <section className={styles.notes}>
        <h3>Max-flow = min-cut</h3>
        <p>
          A <b>cut</b> splits the intersections into a side containing A and a side containing B; its capacity is the
          total capacity of the roads pointing from A&apos;s side to B&apos;s. Every vehicle that reaches B crosses
          such a road at least once, so <i>any</i> flow is at most <i>any</i> cut.
        </p>
        <p>
          When no augmenting path is left, take the intersections still reachable from A through roads with spare
          capacity (or through flow that could be pushed back). Every road leaving that set is full and every road
          entering it is empty, otherwise the set would be larger. So the flow equals the capacity of this cut, and
          both are optimal. The blue and orange tints at the end of the animation are exactly these two sides.
        </p>
        <h3>Dinic vs Edmonds–Karp</h3>
        <p>
          Edmonds–Karp augments along one shortest path per BFS: O(nm²). Dinic builds a BFS level graph and saturates
          all of its shortest paths in one blocking-flow phase; the sink gets strictly further away each phase, so
          there are at most n − 1 phases of O(nm) each: O(n²m).
        </p>
        <p>
          On this road network Dinic is usually <i>slower</i>. Phases hold only one or two paths each, so it pays for a
          level graph and a DFS where Edmonds–Karp does a single BFS that stops at the sink. Dinic&apos;s advantage
          needs many paths of equal length, as in the matching problems in the gallery or the dense networks in the
          Lab.
        </p>
        <p className={styles.muted}>
          Capacities are lanes × a rough per-lane flow for the road class (1,900 vehicles/hour on a motorway down to
          300 on a living street). The bottleneck is usually the ring of streets leaving the less connected zone.
        </p>
      </section>
    </div>
  );
}
