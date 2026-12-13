import type { Map as MapLibreMap } from 'maplibre-gl';
import { createContext, useContext } from 'react';
import type { CityData } from '../../data/loadCity';

export interface PlannerEnv {
  map: MapLibreMap;
  city: CityData;
}

export const PlannerContext = createContext<PlannerEnv | null>(null);

/** Map and city data for a planner module; modules only render once both exist. */
export function usePlanner(): PlannerEnv {
  const env = useContext(PlannerContext);
  if (!env) throw new Error('usePlanner must be used inside the planner page');
  return env;
}
