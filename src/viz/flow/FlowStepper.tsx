import { useMemo, useState, type ReactNode } from 'react';
import type { FlowNetwork } from '../../algorithms/flow/FlowNetwork';
import type { MaxFlowResult } from '../../algorithms/flow/maxflow';
import { PlayerControls } from '../player/PlayerControls';
import { FlowNetworkView, formatCapacity, type DiagramEdge, type DiagramNode } from './FlowNetworkView';
import styles from './FlowStepper.module.css';
import { pathArcs, type FlowEvent } from './replay';
import { useFlowReplay } from './useFlowReplay';

export interface FlowStepperProps {
  /** The network after solving (its edges and capacities are read, not its flow). */
  net: FlowNetwork;
  result: MaxFlowResult;
  sink: number;
  sourceSide: Uint8Array;
  nodes: readonly DiagramNode[];
  width: number;
  height: number;
  title: string;
  /** Edges that make up the answer, drawn in green at the end. */
  answer?: ReadonlySet<number>;
  /** Nodes to ring at the end. */
  marked?: ReadonlySet<number>;
  /** Extra text for the final step: what the cut or flow means for this problem. */
  doneNote?: ReactNode;
  labels?: boolean | ((edge: number) => boolean);
  radius?: number;
}

export function FlowStepper(props: FlowStepperProps) {
  const { net, result, sourceSide, nodes } = props;
  const trace = result.trace!;
  const [mode, setMode] = useState<'flow' | 'residual'>('flow');

  const edges = useMemo<DiagramEdge[]>(
    () => net.capacity.map((cap, e) => ({ u: net.from(2 * e), v: net.to[2 * e]!, cap })),
    [net],
  );
  const { player, event, flow, levels, path, done } = useFlowReplay(result, net.edgeCount);

  return (
    <div className={styles.stepper}>
      <div className={styles.toolbar}>
        <div className={styles.segmented} role="radiogroup" aria-label="Show">
          {(['flow', 'residual'] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              className={mode === m ? styles.on : undefined}
              onClick={() => setMode(m)}
            >
              {m === 'flow' ? 'Flow / capacity' : 'Residual graph'}
            </button>
          ))}
        </div>
        <span className={styles.stats}>
          Dinic: {result.phases} {result.phases === 1 ? 'phase' : 'phases'}, {result.paths} augmenting{' '}
          {result.paths === 1 ? 'path' : 'paths'}
        </span>
      </div>

      <div className={styles.canvas}>
        <FlowNetworkView
          nodes={nodes}
          edges={edges}
          width={props.width}
          height={props.height}
          mode={mode}
          flow={flow}
          levels={levels}
          path={path}
          sourceSide={done ? sourceSide : null}
          highlight={done && mode === 'flow' ? props.answer : undefined}
          marked={done ? props.marked : undefined}
          labels={props.labels}
          radius={props.radius}
          title={props.title}
        />
      </div>

      <div className={styles.caption} aria-live="polite">
        <Caption event={event} trace={trace} net={net} nodes={nodes} result={result} mode={mode} sink={props.sink} />
        {done && props.doneNote}
      </div>

      <PlayerControls player={player} unit="steps" />
      <Legend mode={mode} />
    </div>
  );
}

function Caption({
  event,
  trace,
  net,
  nodes,
  result,
  mode,
  sink,
}: {
  event: FlowEvent;
  trace: NonNullable<MaxFlowResult['trace']>;
  net: FlowNetwork;
  nodes: readonly DiagramNode[];
  result: MaxFlowResult;
  mode: 'flow' | 'residual';
  sink: number;
}) {
  const name = (v: number) => nodes[v]?.name ?? nodes[v]?.label ?? String(v);
  switch (event.kind) {
    case 'start':
      return (
        <p>
          Every edge starts with zero flow. Dinic&apos;s algorithm repeats two moves: a BFS from s that labels each
          node with its distance in the residual graph, then pushing flow along shortest paths only.
        </p>
      );
    case 'levels': {
      const sinkLevel = trace.levels![event.phase]![sink]!;
      return (
        <p>
          <b>Phase {event.phase + 1}.</b> BFS from s gives every reachable node a level (the small numbers). The sink
          is {sinkLevel} arcs away. This phase may
          only use arcs that go exactly one level deeper
          {mode === 'flow' ? '; switch to the residual graph to see them.' : ', shown in blue.'}
        </p>
      );
    }
    case 'path': {
      const arcs = pathArcs(trace, event.path);
      const parts: ReactNode[] = [name(net.from(arcs[0]!))];
      let undo = false;
      for (const arc of arcs) {
        const backward = (arc & 1) === 1;
        undo ||= backward;
        parts.push(
          <span key={arc} className={backward ? styles.undo : undefined}>
            {backward ? ' ↩ ' : ' → '}
            {name(net.to[arc]!)}
          </span>,
        );
      }
      return (
        <p>
          <b>Augmenting path {event.path + 1}</b> (phase {event.phase + 1}): {parts}. It can carry{' '}
          {formatCapacity(trace.amount[event.path]!)}, the smallest spare capacity along it.
          {undo && (
            <>
              {' '}
              <span className={styles.undo}>↩</span> follows a residual arc backwards, cancelling flow sent earlier so
              it can be rerouted.
            </>
          )}
        </p>
      );
    }
    case 'done':
      return (
        <p>
          <b>Done: maximum flow {formatCapacity(result.value)}.</b> No path from s to t is left in the residual graph.
          The blue nodes are those s can still reach; every edge from blue to orange is full, so those edges are a
          minimum cut with the same capacity.
        </p>
      );
  }
}

function Legend({ mode }: { mode: 'flow' | 'residual' }) {
  const items =
    mode === 'flow'
      ? [
          ['var(--flow-idle)', 'unused'],
          ['var(--flow-partial)', 'carries flow'],
          ['var(--flow-full)', 'full'],
          ['var(--flow-answer)', 'answer'],
          ['var(--flow-path)', 'augmenting path'],
        ]
      : [
          ['var(--flow-residual)', 'spare capacity'],
          ['var(--flow-back)', 'flow that can be undone'],
          ['var(--flow-level)', 'usable this phase'],
          ['var(--flow-path)', 'augmenting path'],
        ];
  return (
    <ul className={styles.legend}>
      {items.map(([color, label]) => (
        <li key={label}>
          <i style={{ background: color }} />
          {label}
        </li>
      ))}
    </ul>
  );
}
