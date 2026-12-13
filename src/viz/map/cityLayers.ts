import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import type { RoadGraph } from '../../data/roadGraph';
import { RoadClass } from '../../data/roadModel';
import type { Stop } from '../../data/stops';
import { buildSegments, graphOrigin, undirectedEdges } from './segments';
import { hexColor, SegmentLayer } from './SegmentLayer';

export const NETWORK_LAYER = 'atlas-network';
export const STOPS_SOURCE = 'atlas-stops';
export const STOPS_DOT_LAYER = 'atlas-stops-dot';

/** Faint drawing of the routing graph so it reads as "the data", not the basemap. */
export function addNetworkLayer(map: MapLibreMap, graph: RoadGraph): () => void {
  const edges = undirectedEdges(graph);
  const segments = buildSegments(
    graph,
    edges,
    (i) => {
      const cls = graph.roadClass[edges[i]!]!;
      const kind = cls <= RoadClass.Primary ? 0 : cls <= RoadClass.Tertiary ? 1 : 2;
      return { order: -1, kind };
    },
    graphOrigin(graph),
  );
  const ink = '#3b4656';
  const layer = new SegmentLayer(NETWORK_LAYER, {
    width: 1.1,
    colors: [hexColor(ink, 0.5), hexColor(ink, 0.32), hexColor(ink, 0.18)],
  });
  layer.setData(segments);
  map.addLayer(layer, firstSymbolLayer(map));
  return () => {
    if (map.getLayer(NETWORK_LAYER)) map.removeLayer(NETWORK_LAYER);
  };
}

export function addStopsLayer(map: MapLibreMap, stops: Stop[]): () => void {
  map.addSource(STOPS_SOURCE, {
    type: 'geojson',
    data: {
      type: 'FeatureCollection',
      features: stops.map((s, index) => ({
        type: 'Feature',
        properties: { name: s.name, index },
        geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
      })),
    },
  });
  map.addLayer({
    id: 'atlas-stops-dot',
    type: 'circle',
    source: STOPS_SOURCE,
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 2.5, 15, 5],
      'circle-color': '#ffffff',
      'circle-stroke-color': '#1c2430',
      'circle-stroke-width': 1.5,
    },
  });
  map.addLayer({
    id: 'atlas-stops-label',
    type: 'symbol',
    source: STOPS_SOURCE,
    minzoom: 13,
    layout: {
      'text-field': ['get', 'name'],
      'text-font': ['Noto Sans Regular'],
      'text-size': 11,
      'text-offset': [0, 1],
      'text-anchor': 'top',
      'text-optional': true,
    },
    paint: {
      'text-color': '#1c2430',
      'text-halo-color': '#ffffff',
      'text-halo-width': 1.2,
    },
  });
  return () => {
    for (const id of ['atlas-stops-label', 'atlas-stops-dot']) if (map.getLayer(id)) map.removeLayer(id);
    if (map.getSource(STOPS_SOURCE)) map.removeSource(STOPS_SOURCE);
  };
}

export function setStopsVisible(map: MapLibreMap, visible: boolean): void {
  for (const id of ['atlas-stops-dot', 'atlas-stops-label']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
  }
}

export function stopsSource(map: MapLibreMap): GeoJSONSource | undefined {
  return map.getSource<GeoJSONSource>(STOPS_SOURCE);
}

/** Id of the first label layer, so our lines go under the basemap's labels. */
export function firstSymbolLayer(map: MapLibreMap): string | undefined {
  return map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
}
