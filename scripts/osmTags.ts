// Interpretation of the OSM tags we care about. Kept separate from the graph
// builder so the rules can be tested one by one.

import { DEFAULT_LANES, DEFAULT_SPEED, RoadClass } from '../src/data/roadModel.ts';

export type Tags = Record<string, string | undefined>;
export type Direction = 'both' | 'forward' | 'backward';

const CLASS_BY_HIGHWAY: Record<string, RoadClass> = {
  motorway: RoadClass.Motorway,
  motorway_link: RoadClass.Motorway,
  trunk: RoadClass.Trunk,
  trunk_link: RoadClass.Trunk,
  primary: RoadClass.Primary,
  primary_link: RoadClass.Primary,
  secondary: RoadClass.Secondary,
  secondary_link: RoadClass.Secondary,
  tertiary: RoadClass.Tertiary,
  tertiary_link: RoadClass.Tertiary,
  unclassified: RoadClass.Unclassified,
  residential: RoadClass.Residential,
  living_street: RoadClass.LivingStreet,
};

export function roadClass(tags: Tags): RoadClass | null {
  return CLASS_BY_HIGHWAY[tags.highway ?? ''] ?? null;
}

/**
 * Which way traffic may travel along the way's node order. Returns null for
 * reversible/alternating ways, whose direction depends on the time of day.
 */
export function direction(tags: Tags): Direction | null {
  switch (tags.oneway) {
    case 'yes':
    case 'true':
    case '1':
      return 'forward';
    case '-1':
    case 'reverse':
      return 'backward';
    case 'no':
    case 'false':
    case '0':
      return 'both';
    case 'reversible':
    case 'alternating':
      return null;
  }
  if (tags.junction === 'roundabout' || tags.junction === 'circular') return 'forward';
  if (tags.highway === 'motorway' || tags.highway === 'motorway_link') return 'forward';
  return 'both';
}

const IMPLICIT_SPEED: Record<string, number> = {
  'RO:urban': 50,
  'RO:rural': 90,
  'RO:trunk': 100,
  'RO:motorway': 130,
  'RO:living_street': 20,
  walk: 5,
};

/** maxspeed in km/h, or null when the tag is missing or unusable. */
export function parseMaxspeed(value: string | undefined): number | null {
  if (!value) return null;
  const implicit = IMPLICIT_SPEED[value.trim()];
  if (implicit !== undefined) return implicit;
  // "50", "50 mph", and the occasional "50;30" (take the first value).
  const match = /^\s*(\d+(?:\.\d+)?)\s*(mph)?/.exec(value);
  if (!match) return null;
  const speed = Number(match[1]) * (match[2] ? 1.609 : 1);
  return speed >= 5 && speed <= 150 ? Math.round(speed) : null;
}

export function speedKmh(tags: Tags, cls: RoadClass): number {
  return parseMaxspeed(tags.maxspeed) ?? DEFAULT_SPEED[cls]!;
}

function positiveInt(value: string | undefined): number | null {
  if (!value || !/^\d+$/.test(value.trim())) return null;
  const n = Number(value);
  return n >= 1 ? Math.min(n, 8) : null;
}

/** Lanes available in each travel direction (0 where travel is not allowed). */
export function lanesPerDirection(
  tags: Tags,
  dir: Direction,
  cls: RoadClass,
): { forward: number; backward: number } {
  const fallback = DEFAULT_LANES[cls]!;
  const total = positiveInt(tags.lanes);
  const fwd = positiveInt(tags['lanes:forward']);
  const bwd = positiveInt(tags['lanes:backward']);

  if (dir === 'forward') return { forward: fwd ?? total ?? fallback, backward: 0 };
  if (dir === 'backward') return { forward: 0, backward: bwd ?? total ?? fallback };

  // A two-way "lanes" tag counts both directions together.
  const half = total === null ? fallback : Math.max(1, Math.floor(total / 2));
  return { forward: fwd ?? half, backward: bwd ?? half };
}
