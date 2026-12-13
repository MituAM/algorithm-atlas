/** A metro station, snapped to the nearest road-graph vertex. */
export interface Stop {
  name: string;
  lat: number;
  lon: number;
  node: number;
}
