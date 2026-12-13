import { Map as MapLibreMap, NavigationControl, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { useEffect, useRef } from 'react';
import styles from './MapView.module.css';

// OpenFreeMap: free vector tiles, no key. MapLibre picks up its attribution
// from the style; ours covers the road graph we ship.
const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
const GRAPH_ATTRIBUTION =
  'Road graph: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>, ODbL';

// MapLibre looks for its worker next to its own module, which is not where the
// bundler puts it. Point it at the emitted file instead.
setWorkerUrl(workerUrl);

const BUCHAREST ={ center: [26.1025, 44.4355] as [number, number], zoom: 11.3 };

interface MapViewProps {
  /** Called once the style has loaded; the returned function runs on teardown. */
  onReady: (map: MapLibreMap) => void | (() => void);
}

export function MapView({ onReady }: MapViewProps) {
  const container = useRef<HTMLDivElement>(null);
  const onReadyRef = useRef(onReady);
  useEffect(() => {
    onReadyRef.current = onReady;
  });

  useEffect(() => {
    const map = new MapLibreMap({
      container: container.current!,
      style: STYLE_URL,
      center: BUCHAREST.center,
      zoom: BUCHAREST.zoom,
      minZoom: 9,
      maxZoom: 18,
      maxBounds: [
        [25.6, 44.15],
        [26.6, 44.7],
      ],
      attributionControl: { compact: true, customAttribution: GRAPH_ATTRIBUTION },
      dragRotate: false,
      pitchWithRotate: false,
    });
    map.touchZoomRotate.disableRotation();
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right');

    if (import.meta.env.DEV) (window as unknown as { __atlasMap?: MapLibreMap }).__atlasMap = map;

    let teardown: void | (() => void);
    map.on('load', () => {
      teardown = onReadyRef.current(map);
    });
    return () => {
      teardown?.();
      map.remove();
    };
  }, []);

  return <div ref={container} className={styles.map} />;
}
