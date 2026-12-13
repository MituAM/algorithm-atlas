import { useMemo } from 'react';
import type { MaxFlowResult } from '../../algorithms/flow/maxflow';
import { usePlayer, type Player } from '../player/usePlayer';
import { flowAfter, flowEvents, pathArcs, pathsApplied, type FlowEvent } from './replay';

export interface FlowReplay {
  player: Player;
  event: FlowEvent;
  /** Flow on every edge at the current step. */
  flow: Float64Array;
  /** BFS levels of the current phase, if the trace has them. */
  levels: Int32Array | null;
  /** Arcs of the augmenting path being shown. */
  path: number[] | null;
  done: boolean;
}

/**
 * Steps through a traced max-flow run. Starts on the final answer; playing
 * replays it from the beginning.
 */
export function useFlowReplay(result: MaxFlowResult, edgeCount: number, secondsPerStep = 1.1): FlowReplay {
  const trace = result.trace!;
  const events = useMemo(() => flowEvents(trace), [trace]);
  const player = usePlayer(events.length - 1, trace, {
    autoplay: false,
    baseSeconds: events.length * secondsPerStep,
  });
  const index = Math.min(Math.floor(player.step), events.length - 1);
  const event = events[index]!;
  const applied = pathsApplied(events, index, result.paths);
  const flow = useMemo(() => flowAfter(trace, edgeCount, applied), [trace, edgeCount, applied]);
  const phase = event.kind === 'levels' || event.kind === 'path' ? event.phase : -1;

  return {
    player,
    event,
    flow,
    levels: phase >= 0 ? (trace.levels?.[phase] ?? null) : null,
    path: event.kind === 'path' ? pathArcs(trace, event.path) : null,
    done: event.kind === 'done',
  };
}
