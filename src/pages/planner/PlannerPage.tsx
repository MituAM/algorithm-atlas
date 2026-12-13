import type { Map as MapLibreMap } from 'maplibre-gl';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { NavLink, useParams } from 'react-router';
import { loadCity, type CityData } from '../../data/loadCity';
import { formatCount } from '../../ui/format';
import { addNetworkLayer, addStopsLayer } from '../../viz/map/cityLayers';
import { MapView } from '../../viz/map/MapView';
import { MODULES } from './modules';
import { PlannerContext, type PlannerEnv } from './plannerContext';
import styles from './PlannerPage.module.css';

export default function PlannerPage() {
  const { module: moduleId } = useParams();
  const active = MODULES.find((m) => m.id === moduleId) ?? MODULES[0]!;

  const [city, setCity] = useState<CityData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [map, setMap] = useState<MapLibreMap | null>(null);

  useEffect(() => {
    let live = true;
    loadCity().then(
      (data) => live && setCity(data),
      (err: unknown) => live && setError(err instanceof Error ? err.message : String(err)),
    );
    return () => {
      live = false;
    };
  }, []);

  const onMapReady = useCallback((m: MapLibreMap) => {
    setMap(m);
    return () => setMap(null);
  }, []);

  useEffect(() => {
    if (!map || !city) return;
    const removeNetwork = addNetworkLayer(map, city.graph);
    const removeStops = addStopsLayer(map, city.stops);
    return () => {
      removeStops();
      removeNetwork();
    };
  }, [map, city]);

  const env = useMemo<PlannerEnv | null>(() => (map && city ? { map, city } : null), [map, city]);
  const Module = active.Component;

  return (
    <div className={styles.page}>
      <aside className={styles.panel}>
        <nav className={styles.tabs} aria-label="Planner modules">
          {MODULES.map((m) => (
            <NavLink
              key={m.id}
              to={`/planner/${m.id}`}
              className={m.id === active.id ? `${styles.tab} ${styles.tabOn}` : styles.tab}
            >
              {m.label}
            </NavLink>
          ))}
        </nav>
        <h1 className={styles.title}>{active.title}</h1>
        {error && <p className={styles.error}>Could not load the city data: {error}</p>}
        {!env && !error && <p className={styles.muted}>Loading the Bucharest road graph…</p>}
        {env && (
          <PlannerContext.Provider value={env}>
            <Module key={active.id} />
          </PlannerContext.Provider>
        )}
        {city && (
          <p className={styles.footnote}>
            Graph: {formatCount(city.graph.nodeCount)} intersections, {formatCount(city.graph.edgeCount)} directed
            road segments and {city.stops.length} metro stations, from OpenStreetMap.
          </p>
        )}
      </aside>
      <section className={styles.mapArea} aria-label="Map">
        <MapView onReady={onMapReady} />
      </section>
    </div>
  );
}
