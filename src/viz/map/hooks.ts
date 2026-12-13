import { Marker, type Map as MapLibreMap } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { firstSymbolLayer } from './cityLayers';
import { SegmentLayer, type SegmentLayerStyle } from './SegmentLayer';

/** Adds a SegmentLayer for the lifetime of the calling component. */
export function useSegmentLayer(map: MapLibreMap, id: string, style: SegmentLayerStyle): SegmentLayer | null {
  const [layer, setLayer] = useState<SegmentLayer | null>(null);
  const styleRef = useRef(style);

  useEffect(() => {
    const created = new SegmentLayer(id, styleRef.current);
    map.addLayer(created, firstSymbolLayer(map));
    setLayer(created);
    return () => {
      if (map.getLayer(id)) map.removeLayer(id);
      setLayer(null);
    };
  }, [map, id]);

  return layer;
}

export interface MarkerOptions {
  label: string;
  className: string;
  lngLat: [number, number] | null;
  onDragEnd: (lngLat: { lng: number; lat: number }) => void;
}

/** A draggable lettered pin, kept in sync with `lngLat`. */
export function useMarker(map: MapLibreMap, { label, className, lngLat, onDragEnd }: MarkerOptions): void {
  const marker = useRef<Marker | null>(null);
  const dragEnd = useRef(onDragEnd);
  useEffect(() => {
    dragEnd.current = onDragEnd;
  });

  useEffect(() => {
    // MapLibre positions the marker with an inline transform on `el`, so any
    // styling that uses transform has to live on an inner element.
    const el = document.createElement('div');
    const pin = document.createElement('div');
    pin.className = className;
    pin.dataset.label = label;
    el.appendChild(pin);
    el.setAttribute('aria-label', `Point ${label}, draggable`);
    // The pin is a rotated square whose tip sits ~5 px below its box.
    const m = new Marker({ element: el, draggable: true, anchor: 'bottom', offset: [0, -5] });
    m.on('dragend', () => dragEnd.current(m.getLngLat()));
    marker.current = m;
    return () => {
      m.remove();
      marker.current = null;
    };
  }, [map, label, className]);

  useEffect(() => {
    const m = marker.current;
    if (!m) return;
    if (lngLat) m.setLngLat(lngLat).addTo(map);
    else m.remove();
  }, [map, lngLat]);
}
