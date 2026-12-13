import type { GeoJSONSource, MapLayerMouseEvent } from 'maplibre-gl';
import { useEffect, useMemo, useState } from 'react';
import { formatCount, formatDistance, formatMs } from '../../../ui/format';
import { STOPS_DOT_LAYER } from '../../../viz/map/cityLayers';
import { useSegmentLayer } from '../../../viz/map/hooks';
import { componentsAfter, mstPolylines } from '../../../viz/map/mstOverlay';
import { originOf } from '../../../viz/map/searchOverlay';
import { polylineSegments } from '../../../viz/map/segments';
import { hexColor } from '../../../viz/map/SegmentLayer';
import { PlayerControls } from '../../../viz/player/PlayerControls';
import { usePlayer } from '../../../viz/player/usePlayer';
import type { Stop } from '../../../data/stops';
import type { MstMetric, MstRuns } from '../../../workers/planner.worker';
import { plannerWorker } from '../../../workers/plannerClient';
import { usePlanner } from '../plannerContext';
import styles from './panel.module.css';

type Algorithm = 'kruskal' | 'prim';

const SELECTED_SOURCE = 'atlas-mst-selected';
const SELECTED_LAYER = 'atlas-mst-selected-dot';
const TREE = '#2f6fde';
const REJECTED = '#e4572e';

export function NetworkDesign() {
  const { map, city } = usePlanner();
  const { graph, stops } = city;

  const [selected, setSelected] = useState<number[]>(() => stops.map((_, i) => i));
  const [metric, setMetric] = useState<MstMetric>('straight');
  const [shown, setShown] = useState<Algorithm>('kruskal');
  // A result is kept with the points it was computed for, so a stale result is
  // always drawn against its own stations while a new one is on its way.
  const [result, setResult] = useState<{ runs: MstRuns; points: Stop[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const points = useMemo(() => selected.map((i) => stops[i]!), [selected, stops]);

  // Recompute shortly after the selection settles, so quick clicking doesn't
  // queue a dozen street-distance computations.
  useEffect(() => {
    if (points.length < 2) return;
    let live = true;
    const timer = setTimeout(() => {
      setBusy(true);
      plannerWorker()
        .then((w) => w.call('mst', { points: points.map(({ lat, lon, node }) => ({ lat, lon, node })), metric }))
        .then(
          (runs) => {
            if (!live) return;
            setResult({ runs, points });
            setError(null);
          },
          (err: unknown) => live && setError(err instanceof Error ? err.message : String(err)),
        )
        .finally(() => live && setBusy(false));
    }, 150);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [points, metric]);

  // Selected stations get a filled dot above the regular station markers.
  useEffect(() => {
    map.addSource(SELECTED_SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({
      id: SELECTED_LAYER,
      type: 'circle',
      source: SELECTED_SOURCE,
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 4, 15, 7],
        'circle-color': '#1c2430',
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 1.5,
      },
    });
    return () => {
      if (map.getLayer(SELECTED_LAYER)) map.removeLayer(SELECTED_LAYER);
      if (map.getSource(SELECTED_SOURCE)) map.removeSource(SELECTED_SOURCE);
    };
  }, [map]);

  useEffect(() => {
    map.getSource<GeoJSONSource>(SELECTED_SOURCE)?.setData({
      type: 'FeatureCollection',
      features: points.map((p) => ({
        type: 'Feature',
        properties: {},
        geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
      })),
    });
  }, [map, points]);

  // Clicking a station toggles it.
  useEffect(() => {
    const toggle = (e: MapLayerMouseEvent) => {
      const index = e.features?.[0]?.properties?.index as number | undefined;
      if (index === undefined) return;
      setSelected((sel) => (sel.includes(index) ? sel.filter((i) => i !== index) : [...sel, index]));
    };
    const pointer = () => (map.getCanvas().style.cursor = 'pointer');
    const reset = () => (map.getCanvas().style.cursor = '');
    for (const layer of [STOPS_DOT_LAYER, SELECTED_LAYER]) {
      map.on('click', layer, toggle);
      map.on('mouseenter', layer, pointer);
      map.on('mouseleave', layer, reset);
    }
    return () => {
      for (const layer of [STOPS_DOT_LAYER, SELECTED_LAYER]) {
        map.off('click', layer, toggle);
        map.off('mouseenter', layer, pointer);
        map.off('mouseleave', layer, reset);
      }
      reset();
    };
  }, [map]);

  const runs = points.length >= 2 ? (result?.runs ?? null) : null;
  const drawn = result?.points ?? points;
  const total = runs ? (shown === 'kruskal' ? runs.kruskal.considered.length : runs.prim.tree.length) : 0;
  const segments = useMemo(
    () => (runs ? polylineSegments(mstPolylines(runs, shown, drawn, graph), originOf(graph)) : null),
    [runs, shown, drawn, graph],
  );
  // A new segment buffer means a new run or algorithm: restart the animation.
  const player = usePlayer(total, segments, { baseSeconds: shown === 'kruskal' ? 7 : 5 });

  const layer = useSegmentLayer(map, 'atlas-mst', {
    width: 3,
    colors: [hexColor(TREE, 1), hexColor(REJECTED, 0)],
    fresh: [hexColor('#0b3d91', 1), hexColor(REJECTED, 0.9)],
  });

  const trail = shown === 'kruskal' ? Math.max(4, total * 0.02) : 1.5;
  useEffect(() => {
    layer?.setStyle({ trail });
    layer?.setData(segments, 0);
  }, [layer, segments, trail]);
  useEffect(() => {
    // Once playback ends, move past the fade so rejected links disappear and
    // the last tree links settle into the normal colour.
    layer?.setStep(player.step >= total ? total + trail : player.step);
  }, [layer, player.step, total, trail]);

  const components = useMemo(
    () => (runs ? componentsAfter(drawn.length, runs.kruskal.accepted) : null),
    [runs, drawn.length],
  );
  const step = Math.floor(player.step);

  const pickRandom = (count: number) => {
    const pool = stops.map((_, i) => i);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j]!, pool[i]!];
    }
    setSelected(pool.slice(0, count));
  };

  const pairs = (points.length * (points.length - 1)) / 2;

  return (
    <div className={styles.module}>
      <p className={styles.lead}>
        The cheapest way to connect a set of metro stations with links between them: a minimum spanning tree.
        Click stations on the map to add or remove them.
      </p>

      <section className={styles.block} aria-label="Stations">
        <div className={styles.row}>
          <span className={styles.inline}>
            <b>{points.length}</b> stations, {formatCount(pairs)} possible links
            {busy && <em className={styles.updating}> updating…</em>}
          </span>
          <div className={styles.buttonRow}>
            <button type="button" className={styles.button} onClick={() => setSelected(stops.map((_, i) => i))}>
              All
            </button>
            <button type="button" className={styles.button} onClick={() => pickRandom(12)}>
              Random 12
            </button>
            <button type="button" className={styles.button} onClick={() => setSelected([])}>
              Clear
            </button>
          </div>
        </div>
        <div className={styles.row}>
          <span className={styles.inline}>Link cost</span>
          <div className={styles.segmented} role="radiogroup" aria-label="Link cost">
            {(['straight', 'road'] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={metric === m}
                className={metric === m ? styles.on : undefined}
                onClick={() => setMetric(m)}
              >
                {m === 'straight' ? 'Straight line' : 'Along streets'}
              </button>
            ))}
          </div>
        </div>
      </section>

      {points.length < 2 && <p className={styles.muted}>Pick at least two stations.</p>}
      {error && <p className={styles.error}>{error}</p>}

      {runs && points.length >= 2 && (
        <section className={styles.block} aria-label="Results" aria-busy={busy}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Algorithm</th>
                <th className={styles.num} title="Kruskal: links looked at before the tree was complete. Prim: adjacency entries scanned.">
                  Examined
                </th>
                <th className={styles.num}>Total length</th>
                <th className={styles.num}>Runtime</th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ['kruskal', 'Kruskal', runs.kruskal.considered.length, runs.kruskal.total, runs.kruskal.timeMs],
                  ['prim', 'Prim', runs.prim.scanned, runs.prim.total, runs.prim.timeMs],
                ] as const
              ).map(([id, name, examined, length, ms]) => (
                <tr
                  key={id}
                  className={`${styles.clickable} ${id === shown ? styles.selected : ''}`}
                  onClick={() => setShown(id)}
                >
                  <td>
                    <label className={styles.pick}>
                      <input type="radio" name="shown-mst" checked={id === shown} onChange={() => setShown(id)} />
                      {name}
                    </label>
                  </td>
                  <td className={styles.num}>{formatCount(examined)}</td>
                  <td className={styles.num}>{formatDistance(length)}</td>
                  <td className={styles.num}>{formatMs(ms)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={styles.summary}>
            {Math.abs(runs.kruskal.total - runs.prim.total) < 1e-6 ? (
              <span className={styles.ok}>Both trees have the same total length.</span>
            ) : (
              <span className={styles.error}>The totals differ, which should not happen.</span>
            )}{' '}
            Kruskal stopped after {formatCount(runs.kruskal.considered.length)} of {formatCount(runs.w.length)} links; its
            union-find followed {formatCount(runs.kruskal.findSteps)} parent pointers in total.
            {metric === 'road' && <> Street distances took {formatMs(runs.distanceMs)} ({drawn.length} Dijkstra runs).</>}
          </p>
        </section>
      )}

      {runs && points.length >= 2 && (
        <section className={styles.block} aria-label="Animation">
          <PlayerControls player={player} unit={shown === 'kruskal' ? 'links considered' : 'links added'} />
          <p className={styles.muted}>
            {shown === 'kruskal' && components
              ? componentLabel(components[Math.min(step, components.length - 1)]!)
              : `Tree spans ${Math.min(step, total) + 1} of ${drawn.length} stations`}
          </p>
          <ul className={styles.legend}>
            <li>
              <i style={{ background: TREE }} /> tree link
            </li>
            {shown === 'kruskal' && (
              <li>
                <i style={{ background: REJECTED }} /> rejected: would close a cycle
              </li>
            )}
          </ul>
        </section>
      )}

      <section className={styles.notes}>
        <h3>Why both are right</h3>
        <p>
          Both rely on the <b>cut property</b>: split the stations into two groups any way you like, and the
          cheapest link crossing between the groups belongs to some minimum spanning tree. Adding it to a tree that
          lacks it closes a cycle, and that cycle must cross the split somewhere else; dropping that other crossing
          link leaves a spanning tree that is no heavier.
        </p>
        <p>
          <b>Kruskal</b> sorts every link and keeps the ones that join two different components, so a forest of
          small trees merges into one. A <b>union-find</b> structure answers &quot;same component?&quot; in
          near-constant time (union by size with path halving). Cost: O(m log m) for the sort.
        </p>
        <p>
          <b>Prim</b> grows a single tree, each time adding the cheapest link from the tree to a station outside
          it, using a priority queue keyed by that cheapest link. Cost: O(m log n). On a complete graph like this
          one, m = n(n−1)/2, so a heap-free O(n²) version would be asymptotically better.
        </p>
        <p className={styles.muted}>
          With street distances, links follow real streets but ignore one-way rules (a cable doesn&apos;t care
          about traffic direction). Streets shared by two links are counted twice, so this is the MST of the
          distance matrix, not the cheapest street network. It is within a factor 2 of that optimum, the Steiner
          tree, which is NP-hard to find.
        </p>
      </section>
    </div>
  );
}

function componentLabel(count: number): string {
  return count === 1 ? 'One component: the tree is complete' : `${count} separate components`;
}
