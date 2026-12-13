import type { ComponentType } from 'react';
import { BaseballPage } from './baseball/BaseballPage';
import { MatchingPage } from './matching/MatchingPage';
import { ProjectPage } from './projects/ProjectPage';
import { SegmentationPage } from './segmentation/SegmentationPage';

export interface GalleryProblem {
  slug: string;
  title: string;
  summary: string;
  /** What the problem reduces to. */
  via: string;
  Component: ComponentType;
}

export const PROBLEMS: GalleryProblem[] = [
  {
    slug: 'bipartite-matching',
    title: 'Bipartite matching',
    summary: 'Give as many people as possible a task they can do, one task each.',
    via: 'max-flow with unit capacities',
    Component: MatchingPage,
  },
  {
    slug: 'project-selection',
    title: 'Project selection',
    summary: 'Pick the projects worth doing when they share costly prerequisites.',
    via: 'minimum cut (maximum-weight closure)',
    Component: ProjectPage,
  },
  {
    slug: 'baseball-elimination',
    title: 'Baseball elimination',
    summary: 'Tell which teams can no longer finish first, whatever the remaining results.',
    via: 'max-flow: can all remaining games be assigned?',
    Component: BaseballPage,
  },
  {
    slug: 'image-segmentation',
    title: 'Image segmentation',
    summary: 'Paint a noisy picture and split it into object and background.',
    via: 'minimum cut on a grid',
    Component: SegmentationPage,
  },
];
