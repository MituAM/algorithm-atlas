import { useMemo, useState } from 'react';
import { maximumMatching, type BipartiteInput } from '../../../algorithms/reductions/bipartiteMatching';
import { FlowNetworkView, type DiagramNode } from '../../../viz/flow/FlowNetworkView';
import { FlowStepper } from '../../../viz/flow/FlowStepper';
import { ReductionLayout } from '../ReductionLayout';
import shared from '../shared.module.css';
import { key, MatchingEditor, PEOPLE, TASKS, type MatchingInstance } from './MatchingEditor';

function instance(people: number, tasks: number, pairs: [number, number][]): MatchingInstance {
  return { people, tasks, can: new Set(pairs.map(([p, t]) => key(p, t))) };
}

const PRESETS: { name: string; value: MatchingInstance }[] = [
  {
    // Dinic's first phase makes choices that later paths have to undo.
    name: 'Needs rerouting',
    value: instance(5, 5, [
      [0, 1], [1, 4], [2, 1], [2, 3], [3, 0], [3, 3], [4, 0], [4, 2], [4, 3], [4, 4],
    ]),
  },
  {
    name: "Hall's condition fails",
    value: instance(5, 5, [
      [0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [2, 1], [3, 2], [3, 3], [4, 3], [4, 4],
    ]),
  },
  {
    name: 'Everyone can do everything',
    value: instance(4, 4, Array.from({ length: 16 }, (_, k) => [k >> 2, k & 3] as [number, number])),
  },
];

const WIDTH = 600;
const ROW = 50;

/** Columns: s, people, tasks, t. */
function layout(people: number, tasks: number): { nodes: DiagramNode[]; height: number } {
  const rows = Math.max(people, tasks, 2);
  const height = rows * ROW + 30;
  const column = (count: number, x: number, label: (i: number) => DiagramNode) =>
    Array.from({ length: count }, (_, i) => ({
      ...label(i),
      x,
      y: height / 2 + (i - (count - 1) / 2) * ROW,
    }));
  const nodes: DiagramNode[] = [
    { label: 's', name: 's', x: 36, y: height / 2, role: 'source' },
    ...column(people, 210, (i) => ({ label: PEOPLE[i]!.slice(0, 1), name: PEOPLE[i]!, x: 0, y: 0 })),
    ...column(tasks, 400, (j) => ({ label: TASKS[j]!, name: TASKS[j]!, x: 0, y: 0 })),
    { label: 't', name: 't', x: WIDTH - 36, y: height / 2, role: 'sink' },
  ];
  return { nodes, height };
}

function randomInstance(): MatchingInstance {
  const people = 4 + Math.floor(Math.random() * 3);
  const tasks = 4 + Math.floor(Math.random() * 3);
  const pairs: [number, number][] = [];
  for (let p = 0; p < people; p++) for (let t = 0; t < tasks; t++) if (Math.random() < 0.35) pairs.push([p, t]);
  return instance(people, tasks, pairs);
}

export function MatchingPage() {
  const [value, setValue] = useState(PRESETS[0]!.value);

  const input = useMemo<BipartiteInput>(
    () => ({
      left: value.people,
      right: value.tasks,
      edges: [...value.can].map((k) => k.split('-').map(Number) as [number, number]).sort((a, b) => a[0] - b[0] || a[1] - b[1]),
    }),
    [value],
  );
  const result = useMemo(() => maximumMatching(input, { trace: true, traceLevels: true }), [input]);
  const { nodes, height } = useMemo(() => layout(value.people, value.tasks), [value.people, value.tasks]);

  const matchedTask = useMemo(() => new Map(result.pairs.map(([p, t]) => [p, t])), [result]);
  const answer = useMemo(
    () =>
      new Set(
        input.edges.flatMap(([p, t], k) => (matchedTask.get(p) === t ? [result.network.middleEdge[k]!] : [])),
      ),
    [input, matchedTask, result],
  );
  const cover = useMemo(
    () =>
      new Set([
        ...result.cover.left.map(result.network.leftNode),
        ...result.cover.right.map(result.network.rightNode),
      ]),
    [result],
  );
  const coverNames = [...result.cover.left.map((i) => PEOPLE[i]!), ...result.cover.right.map((j) => TASKS[j]!)];
  const unmatched = Array.from({ length: value.people }, (_, p) => p).filter((p) => !matchedTask.has(p));

  return (
    <ReductionLayout
      title="Bipartite matching"
      tagline="Assign people to tasks they are able to do, one task per person and one person per task, so that as many people as possible get one."
      problem={
        <>
          <p>
            We have a set of people, a set of tasks, and for each person the tasks they can do. A <b>matching</b> is a
            set of person–task pairs in which nobody and no task appears twice. We want a matching of maximum size.
          </p>
          <p>
            Picking greedily fails: give Ana the only task Bogdan can do and Bogdan is left out, even though another
            choice for Ana would have worked. The flow formulation fixes such choices automatically through residual
            arcs, which let a later path take a task away from someone and hand them a different one.
          </p>
        </>
      }
      model={<MatchingModel />}
      solve={
        <div className={shared.solve}>
          <div className={shared.inputColumn}>
            <div className={shared.presets}>
              {PRESETS.map((p) => (
                <button key={p.name} type="button" onClick={() => setValue(p.value)}>
                  {p.name}
                </button>
              ))}
              <button type="button" onClick={() => setValue(randomInstance())}>
                Random
              </button>
            </div>
            <p className={shared.hint}>Tick who can do what. The network and the answer update as you edit.</p>
            <MatchingEditor value={value} onChange={setValue} matchedTask={matchedTask} />
            <div className={shared.answer}>
              <div className={shared.big}>
                {result.pairs.length} <span>of {value.people} people placed</span>
              </div>
              <ul>
                {result.pairs.map(([p, t]) => (
                  <li key={p}>
                    {PEOPLE[p]} → <b>{TASKS[t]}</b>
                  </li>
                ))}
              </ul>
              {unmatched.length > 0 && <p>Left out: {unmatched.map((p) => PEOPLE[p]).join(', ')}.</p>}
            </div>
          </div>
          <FlowStepper
            net={result.network.net}
            result={result.flow}
            sink={result.network.t}
            sourceSide={result.sourceSide}
            nodes={nodes}
            width={WIDTH}
            height={height}
            title="Matching flow network"
            answer={answer}
            marked={cover}
            radius={17}
            labels={false}
            doneNote={
              <p>
                The ringed nodes ({coverNames.join(', ') || 'none'}) are a <b>vertex cover</b> read off the cut: every
                possible assignment touches one of them. Any matching uses each of them at most once, so no matching
                can have more than {coverNames.length} pairs, and this one has exactly that many (König&apos;s
                theorem).
              </p>
            }
          />
        </div>
      }
      correctness={
        <>
          <p>
            Write M for a matching and f for a flow in the network. We show the largest matching and the largest flow
            have the same size, and how to turn one into the other.
          </p>
          <ol>
            <li>
              <b>Matching → flow.</b> For each pair in M send one unit along s → person → task → t. Each person
              and each task is used at most once, so no edge gets more than its capacity 1, and flow is conserved at
              every person and task. The flow has value |M|.
            </li>
            <li>
              <b>Integral flow → matching.</b> All capacities are integers, so the augmenting-path algorithm only ever
              pushes whole units and ends with every edge carrying 0 or 1 (the integrality theorem). A person
              receives at most 1 unit from s, so by conservation at most one of their task edges carries flow; the
              same holds for each task towards t. The middle edges with flow 1 therefore form a matching whose size is
              the flow value.
            </li>
            <li>
              <b>Optimality.</b> By (1) the maximum flow is at least the maximum matching, and by (2) it is at most.
              So a maximum flow gives a maximum matching.
            </li>
          </ol>
          <p>
            The minimum cut also yields a certificate. With S the nodes reachable from s at the end, the people
            outside S and the tasks inside S cover every person–task edge, and there are exactly as many of them as
            the flow value. That is König&apos;s theorem: in bipartite graphs, maximum matching = minimum vertex
            cover. When the cover is mostly tasks, Hall&apos;s condition fails there: too many people compete for too
            few tasks.
          </p>
        </>
      }
      complexity={
        <>
          <p>
            For p people, t tasks and m possible pairs, the network has <b>p + t + 2 nodes</b> and{' '}
            <b>p + t + m edges</b>, all of capacity 1. The flow value is at most min(p, t).
          </p>
          <ul>
            <li>
              Any augmenting-path method needs at most min(p, t) augmentations of O(p + t + m) each:{' '}
              <b>O((p + t + m) · min(p, t))</b>.
            </li>
            <li>
              Dinic does better here. Every person has one unit coming in and every task one unit going out, so each
              blocking-flow phase is O(m) and only O(√(p + t)) phases are needed: <b>O(m √(p + t))</b>, the
              Hopcroft–Karp bound. Unlike on the road network, each phase typically finds many paths at once; compare
              the phase and path counts above the diagram.
            </li>
          </ul>
        </>
      }
    />
  );
}

/** A fixed three-by-three example showing how the network is built. */
function MatchingModel() {
  const people = 3;
  const tasks = 3;
  const example = maximumMatching({ left: people, right: tasks, edges: [[0, 0], [0, 1], [1, 1], [2, 1], [2, 2]] });
  const { nodes, height } = layout(people, tasks);
  const net = example.network.net;
  const edges = net.capacity.map((cap, e) => ({ u: net.from(2 * e), v: net.to[2 * e]!, cap }));
  return (
    <>
      <ul>
        <li>
          A source <b>s</b> with an edge of capacity 1 to every person: each person takes at most one task.
        </li>
        <li>
          An edge of capacity 1 from a person to every task they can do.
        </li>
        <li>
          An edge of capacity 1 from every task to the sink <b>t</b>: each task goes to at most one person.
        </li>
      </ul>
      <figure className={shared.figure}>
        <FlowNetworkView
          nodes={nodes}
          edges={edges}
          width={WIDTH}
          height={height}
          mode="residual"
          radius={17}
          title="The network for three people and three tasks; every edge has capacity 1"
        />
        <figcaption>Three people and three tasks. The number on each edge is its capacity.</figcaption>
      </figure>
    </>
  );
}
