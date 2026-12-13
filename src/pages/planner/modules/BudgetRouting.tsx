import { useEffect, useMemo, useRef, useState } from 'react';
import { CHARGE_ZONE, edgeCharges } from '../../../data/congestion';
import { nearestNode, placeLabel } from '../../../data/spatial';
import { formatCount, formatMinutes, formatMs } from '../../../ui/format';
import { BudgetCurve } from '../../../viz/charts/BudgetCurve';
import { DpTable } from '../../../viz/charts/DpTable';
import { circleRing } from '../../../viz/map/geojson';
import { useMarker, useSegmentLayer } from '../../../viz/map/hooks';
import { originOf, pathSegments } from '../../../viz/map/searchOverlay';
import { buildSegments } from '../../../viz/map/segments';
import { hexColor } from '../../../viz/map/SegmentLayer';
import type { BudgetRuns } from '../../../workers/planner.worker';
import { plannerWorker } from '../../../workers/plannerClient';
import { usePlanner } from '../plannerContext';
import styles from './panel.module.css';

const ZONE_SOURCE = 'atlas-dp-zone';
const CHARGED = '#e11d48';
const FASTEST = '#7c3aed';

export function BudgetRouting() {
  const { map, city } = usePlanner();
  const { graph, stops } = city;
  const stopNode = (name: string) => stops.find((s) => s.name === name)?.node ?? 0;

  const [source, setSource] = useState(() => stopNode('Gara de Nord 1'));
  const [target, setTarget] = useState(() => stopNode('Titan'));
  const [budget, setBudget] = useState(10);
  const [runs, setRuns] = useState<BudgetRuns | null>(null);
  const [lastDpMs, setLastDpMs] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const nextClick = useRef<'source' | 'target'>('source');

  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      plannerWorker()
        .then((w) => w.call('budgetRoute', { source, target, budget }))
        .then(
          (result) => {
            if (!live) return;
            setRuns(result);
            if (result.timeMs > 0) setLastDpMs(result.timeMs);
            setError(null);
          },
          (err: unknown) => live && setError(err instanceof Error ? err.message : String(err)),
        );
    }, 60);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [source, target, budget]);

  // A new A or B gives a new range of budgets; keep the slider inside it.
  const maxBudget = runs?.maxBudget ?? 0;
  const shownBudget = Math.min(budget, maxBudget);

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

  // The charging zone and the roads inside it that cost credits.
  useEffect(() => {
    map.addSource(ZONE_SOURCE, {
      type: 'geojson',
      data: {
        type: 'Feature',
        properties: {},
        geometry: { type: 'Polygon', coordinates: [circleRing(CHARGE_ZONE.lat, CHARGE_ZONE.lon, CHARGE_ZONE.radius)] },
      },
    });
    map.addLayer({ id: 'atlas-dp-zone-fill', type: 'fill', source: ZONE_SOURCE, paint: { 'fill-color': CHARGED, 'fill-opacity': 0.05 } });
    map.addLayer({
      id: 'atlas-dp-zone-line',
      type: 'line',
      source: ZONE_SOURCE,
      paint: { 'line-color': CHARGED, 'line-width': 1.5, 'line-dasharray': [3, 2] },
    });
    return () => {
      for (const id of ['atlas-dp-zone-line', 'atlas-dp-zone-fill']) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(ZONE_SOURCE)) map.removeSource(ZONE_SOURCE);
    };
  }, [map]);

  const chargedLayer = useSegmentLayer(map, 'atlas-dp-charged', { width: 2, colors: [hexColor(CHARGED, 0.45)] });
  const fastestLayer = useSegmentLayer(map, 'atlas-dp-fastest', { width: 7, colors: [hexColor(FASTEST, 0.35)] });
  const casing = useSegmentLayer(map, 'atlas-dp-route-casing', { width: 7, colors: [hexColor('#ffffff', 0.95)] });
  const routeLayer = useSegmentLayer(map, 'atlas-dp-route', { width: 4, colors: [hexColor('#111827', 1)] });

  const charges = useMemo(() => edgeCharges(graph), [graph]);
  useEffect(() => {
    const edges: number[] = [];
    charges.forEach((c, e) => c > 0 && edges.push(e));
    chargedLayer?.setData(buildSegments(graph, edges, () => ({ order: -1, kind: 0 }), originOf(graph)));
  }, [chargedLayer, charges, graph]);

  // The unrestricted fastest route, drawn underneath for comparison.
  const fastestEdges = runs?.fastest.edges ?? null;
  useEffect(() => {
    fastestLayer?.setData(fastestEdges ? pathSegments(graph, fastestEdges, -1) : null);
  }, [fastestLayer, fastestEdges, graph]);
  useEffect(() => {
    const data = runs?.route ? pathSegments(graph, runs.route.edges, -1) : null;
    casing?.setData(data);
    routeLayer?.setData(data);
  }, [casing, routeLayer, runs, graph]);

  const route = runs?.route ?? null;
  const firstFeasible = runs ? runs.curve.findIndex(Number.isFinite) : -1;

  return (
    <div className={styles.module}>
      <p className={styles.lead}>
        A made-up congestion charge: inside the dashed circle, the big roads cost one credit per 100 m. What is the
        fastest way from <b>A</b> to <b>B</b> that pays at most a given number of credits?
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
        {runs && (
          <label className={styles.slider}>
            <span>
              Budget <b>{shownBudget} credits</b> (the fastest route pays {runs.fastest.charge})
            </span>
            <input
              type="range"
              min={0}
              max={maxBudget}
              value={shownBudget}
              onChange={(e) => setBudget(Number(e.target.value))}
              disabled={maxBudget === 0}
            />
          </label>
        )}
      </section>

      {error && <p className={styles.error}>{error}</p>}

      {runs && (
        <section className={styles.block} aria-label="Result">
          {route ? (
            <>
              <div className={styles.bigStat}>
                <span>{formatMinutes(route.time)}</span> paying {route.charge} credits
              </div>
              <p className={styles.summary}>
                The unrestricted fastest route takes {formatMinutes(runs.fastest.time)} and pays {runs.fastest.charge}.
                {runs.fastest.charge > route.charge &&
                  ` Staying within ${shownBudget} saves ${runs.fastest.charge - route.charge} credits for ${formatMinutes(
                    route.time - runs.fastest.time,
                  )} extra.`}
              </p>
            </>
          ) : (
            <p className={styles.error}>
              No route pays only {shownBudget} credits: A or B sits on a charged road. The cheapest route needs{' '}
              {firstFeasible} credits.
            </p>
          )}
          {maxBudget === 0 && <p className={styles.muted}>The fastest route avoids the zone, so the budget doesn&apos;t matter here.</p>}
          {maxBudget > 0 && (
            <>
              <h3 className={styles.subhead}>Fastest time for every budget</h3>
              <BudgetCurve curve={runs.curve} budget={shownBudget} onPick={setBudget} />
              <p className={styles.muted}>
                The last row of the DP table for B. It only steps down: more budget never makes the best route slower.
                Click to pick a budget.
              </p>
            </>
          )}
          {route && maxBudget > 0 && (
            <>
              <h3 className={styles.subhead}>The DP table along this route</h3>
              <DpTable values={runs.table} rows={maxBudget + 1} cols={route.nodes.length} layers={route.layers} />
              <p className={styles.muted}>
                Each column is one intersection on the route, each row a budget spent (0 at the bottom). A cell is
                coloured when that intersection can be reached having paid exactly that much, darker when sooner. The
                route (orange) moves up a row each time it drives a charged road.
              </p>
            </>
          )}
          <p className={styles.muted}>
            Table: {formatCount(runs.states)} states (nodes × {maxBudget + 1} budgets), {formatCount(runs.relaxations)}{' '}
            relaxations, filled in {formatMs(lastDpMs)} in the worker. Moving the slider reuses it.
          </p>
        </section>
      )}

      <ul className={styles.legend}>
        <li>
          <i style={{ background: '#111827' }} /> best route within budget
        </li>
        <li>
          <i style={{ background: FASTEST, opacity: 0.5 }} /> fastest route, ignoring cost
        </li>
        <li>
          <i style={{ background: CHARGED, opacity: 0.6 }} /> charged road
        </li>
      </ul>

      <section className={styles.notes}>
        <h3>The recurrence</h3>
        <p>
          Let T[c][v] be the fastest time to reach v having paid <i>exactly</i> c credits. A charged road u → v of price
          k moves from layer c − k to layer c; a free road stays in the same layer:
        </p>
        <p className={styles.formula}>
          T[c][v] = min( T[c−k][u] + t(u,v) for charged u→v,&nbsp; T[c][u] + t(u,v) for free u→v )
        </p>
        <p>
          Layers are filled from c = 0 upwards. Within a layer, the free roads form an ordinary shortest-path problem
          (they may even form cycles), so each layer is finished with a Dijkstra started from everything the lower
          layers delivered. The answer for budget X is min<sub>c ≤ X</sub> T[c][B], and the route is read back
          through parent pointers.
        </p>
        <h3>Cost</h3>
        <p>
          With budget X there are n(X + 1) states. Each layer costs one Dijkstra, so the time is{' '}
          <b>O(X · (m + n log n))</b> and the space <b>O(n · X)</b>.
        </p>
        <p>
          That is <b>pseudo-polynomial</b>: polynomial in the <i>value</i> of X, but X is written with only log X
          digits, so doubling the number of digits squares the work. This is the best one can hope for in general:
          shortest path under a budget is NP-hard, since a 0/1 knapsack instance can be written as a chain of
          two-way choices (take the item: pay its weight, save its value in time; skip it: free but slower).
        </p>
      </section>
    </div>
  );
}
