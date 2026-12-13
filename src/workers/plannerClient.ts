import { loadCity } from '../data/loadCity';
import type { PlannerApi } from './planner.worker';
import { WorkerClient } from './rpc';

let client: Promise<WorkerClient<PlannerApi>> | null = null;

/** The planner worker, started once and loaded with the city graph. */
export function plannerWorker(): Promise<WorkerClient<PlannerApi>> {
  client ??= (async () => {
    const city = await loadCity();
    const worker = new Worker(new URL('./planner.worker.ts', import.meta.url), { type: 'module' });
    const rpc = new WorkerClient<PlannerApi>(worker);
    // The page keeps its decoded view of the original, so hand the worker a copy.
    const copy = city.raw.slice(0);
    await rpc.call('init', copy, [copy]);
    return rpc;
  })().catch((err: unknown) => {
    client = null;
    throw err;
  });
  return client;
}
