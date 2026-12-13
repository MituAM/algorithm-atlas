// Modelling assumptions that turn OSM road tags into numbers the algorithms use.
// They are deliberately simple and documented in the README; the point of the
// app is the algorithms, not traffic engineering.

export const RoadClass = {
  Motorway: 0,
  Trunk: 1,
  Primary: 2,
  Secondary: 3,
  Tertiary: 4,
  Unclassified: 5,
  Residential: 6,
  LivingStreet: 7,
} as const;
export type RoadClass = (typeof RoadClass)[keyof typeof RoadClass];

export const ROAD_CLASS_NAMES: readonly string[] = [
  'motorway',
  'trunk',
  'primary',
  'secondary',
  'tertiary',
  'unclassified',
  'residential',
  'living street',
];

/** Speed used when a way has no usable maxspeed tag (km/h, Romanian urban limits). */
export const DEFAULT_SPEED: readonly number[] = [100, 70, 50, 50, 50, 40, 30, 20];

/** Lanes per direction when the way has no lanes tag. */
export const DEFAULT_LANES: readonly number[] = [2, 2, 2, 1, 1, 1, 1, 1];

/**
 * Rough saturation flow per lane in vehicles/hour. Urban arterials lose a lot to
 * signals, which is why primary roads sit well below the motorway figure.
 */
export const LANE_CAPACITY: readonly number[] = [1900, 1700, 1400, 1100, 900, 700, 500, 300];

export function edgeCapacity(roadClass: number, lanes: number): number {
  return (LANE_CAPACITY[roadClass] ?? 300) * Math.max(1, lanes);
}

/** Travel time in seconds for an edge of the given length (m) and speed (km/h). */
export function travelTime(lengthM: number, speedKmh: number): number {
  return lengthM / (speedKmh / 3.6);
}
