import type { ComponentType } from 'react';
import { BudgetRouting } from './BudgetRouting';
import { ClosestPair } from './ClosestPair';
import { NetworkDesign } from './NetworkDesign';
import { Resilience } from './Resilience';
import { ShortestPaths } from './ShortestPaths';

export interface PlannerModule {
  id: string;
  label: string;
  title: string;
  Component: ComponentType;
}

export const MODULES: PlannerModule[] = [
  { id: 'paths', label: 'Shortest paths', title: 'Dijkstra, A* and bidirectional search', Component: ShortestPaths },
  { id: 'network', label: 'Network design', title: 'Minimum spanning tree: Kruskal and Prim', Component: NetworkDesign },
  { id: 'flow', label: 'Resilience', title: 'Max flow and min cut: where traffic gets stuck', Component: Resilience },
  { id: 'closest', label: 'Closest pair', title: 'Closest pair: divide and conquer', Component: ClosestPair },
  { id: 'budget', label: 'Budget routing', title: 'Fastest route on a budget: dynamic programming', Component: BudgetRouting },
];
