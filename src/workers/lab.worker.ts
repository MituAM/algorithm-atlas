import { findExperiment } from '../lab/experiments';
import { seededRandom } from '../lab/random';
import { timePerRun } from '../lab/timing';
import { exposeApi } from './rpc';

const api = {
  /** Builds the input for size n (not timed) and times one contender on it. */
  measure({ experiment, contender, n }: { experiment: string; contender: number; n: number }): {
    ms: number;
    runs: number;
  } {
    const e = findExperiment(experiment);
    const c = e.contenders[contender];
    if (!c) throw new Error(`Experiment ${experiment} has no contender ${contender}`);
    // Seeded by n, so both contenders see the same input and reruns repeat.
    const input = e.makeInput(n, seededRandom(n));
    return timePerRun(() => c.run(input));
  },
};

export type LabApi = typeof api;

exposeApi(api);
