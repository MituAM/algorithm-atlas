import { useMemo, useState } from 'react';
import { bestClosure } from '../../../algorithms/reductions/projectSelection';
import { FlowNetworkView, type DiagramNode } from '../../../viz/flow/FlowNetworkView';
import { FlowStepper } from '../../../viz/flow/FlowStepper';
import grid from '../gridEditor.module.css';
import { ReductionLayout } from '../ReductionLayout';
import shared from '../shared.module.css';
import styles from './ProjectPage.module.css';

interface Item {
  code: string;
  name: string;
  /** Revenue for projects, cost for resources (both entered as positive numbers). */
  amount: number;
}

interface Plan {
  projects: Item[];
  resources: Item[];
  /** "projectIndex-resourceIndex" keys. */
  needs: ReadonlySet<string>;
}

const key = (p: number, r: number) => `${p}-${r}`;

const DEFAULT_PLAN: Plan = {
  projects: [
    { code: 'Web', name: 'Website', amount: 12 },
    { code: 'App', name: 'Mobile app', amount: 15 },
    { code: 'BI', name: 'Analytics', amount: 8 },
    { code: 'Bot', name: 'Chatbot', amount: 12 },
    { code: 'VR', name: 'VR demo', amount: 6 },
  ],
  resources: [
    { code: 'Cloud', name: 'Cloud hosting', amount: 8 },
    { code: 'UX', name: 'UX designer', amount: 6 },
    { code: 'Sec', name: 'Security audit', amount: 5 },
    { code: 'Data', name: 'Data warehouse', amount: 9 },
    { code: 'GPU', name: 'GPU servers', amount: 6 },
    { code: 'Kit', name: 'VR headsets', amount: 8 },
  ],
  needs: new Set([
    key(0, 0), key(0, 1),
    key(1, 0), key(1, 1), key(1, 2),
    key(2, 0), key(2, 3),
    key(3, 3), key(3, 4),
    key(4, 4), key(4, 5),
  ]),
};

const EXTRA_PROJECTS: Item[] = [
  { code: 'Game', name: 'Mobile game', amount: 10 },
  { code: 'API', name: 'Public API', amount: 7 },
  { code: 'Shop', name: 'Online shop', amount: 11 },
];
const EXTRA_RESOURCES: Item[] = [
  { code: 'Ops', name: 'On-call team', amount: 7 },
  { code: 'Lic', name: 'Licences', amount: 4 },
];

const MAX_AMOUNT = 30;
const WIDTH = 600;
const ROW = 50;

function layout(plan: Plan): { nodes: DiagramNode[]; height: number } {
  const rows = Math.max(plan.projects.length, plan.resources.length, 2);
  const height = rows * ROW + 30;
  const column = (items: Item[], x: number) =>
    items.map((it, i) => ({ label: it.code, name: it.name, x, y: height / 2 + (i - (items.length - 1) / 2) * ROW }));
  return {
    height,
    nodes: [
      { label: 's', name: 's', x: 36, y: height / 2, role: 'source' },
      ...column(plan.projects, 220),
      ...column(plan.resources, 390),
      { label: 't', name: 't', x: WIDTH - 36, y: height / 2, role: 'sink' },
    ],
  };
}

export function ProjectPage() {
  const [plan, setPlan] = useState<Plan>(DEFAULT_PLAN);
  const P = plan.projects.length;

  const input = useMemo(() => {
    const values = [...plan.projects.map((p) => p.amount), ...plan.resources.map((r) => -r.amount)];
    const requires = [...plan.needs].map((k) => {
      const [p, r] = k.split('-').map(Number) as [number, number];
      return [p, P + r] as [number, number];
    });
    return { values, requires };
  }, [plan, P]);

  const result = useMemo(() => bestClosure(input, { trace: true, traceLevels: true }), [input]);
  const { nodes, height } = useMemo(() => layout(plan), [plan]);
  const net = result.net;

  // Middle edges inside the chosen set are the answer; ∞ labels would only clutter.
  const answer = useMemo(() => {
    const out = new Set<number>();
    for (let e = 0; e < net.edgeCount; e++) {
      const u = net.from(2 * e);
      const v = net.to[2 * e]!;
      if (net.capacity[e] === Infinity && result.sourceSide[u] && result.sourceSide[v]) out.add(e);
    }
    return out;
  }, [net, result]);
  const finiteLabels = (e: number) => net.capacity[e] !== Infinity;

  const chosenProjects = plan.projects.filter((_, i) => result.chosen[i]);
  const chosenResources = plan.resources.filter((_, i) => result.chosen[P + i]);

  const setAmount = (kind: 'projects' | 'resources', i: number, amount: number) =>
    setPlan({
      ...plan,
      [kind]: plan[kind].map((it, j) => (j === i ? { ...it, amount: Math.max(0, Math.min(MAX_AMOUNT, amount)) } : it)),
    });

  const toggle = (p: number, r: number) => {
    const needs = new Set(plan.needs);
    if (needs.has(key(p, r))) needs.delete(key(p, r));
    else needs.add(key(p, r));
    setPlan({ ...plan, needs });
  };

  const removeProject = (p: number) =>
    setPlan({
      ...plan,
      projects: plan.projects.filter((_, i) => i !== p),
      needs: remap(plan.needs, (a, b) => (a === p ? null : [a > p ? a - 1 : a, b])),
    });
  const removeResource = (r: number) =>
    setPlan({
      ...plan,
      resources: plan.resources.filter((_, i) => i !== r),
      needs: remap(plan.needs, (a, b) => (b === r ? null : [a, b > r ? b - 1 : b])),
    });

  const unusedProject = EXTRA_PROJECTS.find((x) => !plan.projects.some((p) => p.code === x.code));
  const unusedResource = EXTRA_RESOURCES.find((x) => !plan.resources.some((r) => r.code === x.code));

  return (
    <ReductionLayout
      title="Project selection"
      tagline="Choose which projects to take on when they share expensive prerequisites, so that revenue minus costs is as large as possible."
      problem={
        <>
          <p>
            A company can take on projects that bring in revenue, but each project needs certain resources (hosting,
            a designer, an audit…) that cost money once, however many projects use them. Which projects should it
            pick?
          </p>
          <p>
            The difficulty is the sharing. A project that loses money on its own can become worthwhile once another
            project has already paid for most of what it needs, and with n projects there are 2ⁿ combinations to
            consider. In general terms: items have values, some items require others, and we want the most valuable{' '}
            <b>closed</b> set, one that contains everything its members require (a <i>maximum-weight closure</i>).
          </p>
        </>
      }
      model={<ProjectModel />}
      solve={
        <div className={`${shared.solve} ${shared.solveWide}`}>
          <div className={shared.inputColumn}>
            <div className={shared.presets}>
              <button type="button" onClick={() => setPlan(DEFAULT_PLAN)}>
                Reset
              </button>
              <button
                type="button"
                onClick={() => setPlan({ ...plan, resources: plan.resources.map((r) => ({ ...r, amount: r.amount + 4 })) })}
              >
                Costs +4
              </button>
              <button
                type="button"
                onClick={() => setPlan({ ...plan, projects: plan.projects.map((p) => ({ ...p, amount: p.amount + 4 })) })}
              >
                Revenue +4
              </button>
            </div>
            <p className={shared.hint}>Edit amounts and tick which resources each project needs.</p>
            <div className={grid.editor}>
              <table className={grid.grid}>
                <caption className="visually-hidden">Projects, resources and which resources each project needs</caption>
                <thead>
                  <tr>
                    <th />
                    <th className={styles.amountHead}>Revenue</th>
                    {plan.resources.map((r, j) => (
                      <th key={r.code} scope="col">
                        <span title={r.name}>{r.code}</span>
                        <input
                          className={styles.amount}
                          type="number"
                          min={0}
                          max={MAX_AMOUNT}
                          value={r.amount}
                          onChange={(e) => setAmount('resources', j, Number(e.target.value))}
                          aria-label={`Cost of ${r.name}`}
                        />
                        {plan.resources.length > 1 && (
                          <button type="button" className={grid.remove} onClick={() => removeResource(j)} aria-label={`Remove ${r.name}`}>
                            ×
                          </button>
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {plan.projects.map((p, i) => (
                    <tr key={p.code}>
                      <th scope="row" title={p.name}>
                        {plan.projects.length > 1 && (
                          <button type="button" className={grid.remove} onClick={() => removeProject(i)} aria-label={`Remove ${p.name}`}>
                            ×
                          </button>
                        )}
                        {p.name}
                      </th>
                      <td>
                        <input
                          className={styles.amount}
                          type="number"
                          min={0}
                          max={MAX_AMOUNT}
                          value={p.amount}
                          onChange={(e) => setAmount('projects', i, Number(e.target.value))}
                          aria-label={`Revenue of ${p.name}`}
                        />
                      </td>
                      {plan.resources.map((r, j) => {
                        const on = plan.needs.has(key(i, j));
                        const used = on && result.chosen[i];
                        return (
                          <td key={r.code}>
                            <label className={`${grid.cell} ${on ? grid.on : ''} ${used ? grid.matched : ''}`}>
                              <input type="checkbox" checked={on} onChange={() => toggle(i, j)} aria-label={`${p.name} needs ${r.name}`} />
                            </label>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className={grid.actions}>
                <button
                  type="button"
                  disabled={!unusedProject}
                  onClick={() => unusedProject && setPlan({ ...plan, projects: [...plan.projects, unusedProject] })}
                >
                  + project
                </button>
                <button
                  type="button"
                  disabled={!unusedResource}
                  onClick={() => unusedResource && setPlan({ ...plan, resources: [...plan.resources, unusedResource] })}
                >
                  + resource
                </button>
              </div>
            </div>
            <div className={shared.answer}>
              <div className={shared.big}>
                {result.profit} <span>profit</span>
              </div>
              <p>
                Take on <b>{chosenProjects.map((p) => p.name).join(', ') || 'nothing'}</b>
                {chosenResources.length > 0 && <> and pay for {chosenResources.map((r) => r.name).join(', ')}</>}.
              </p>
              <p className={styles.sum}>
                {result.potential} revenue on offer − {result.flow.value} minimum cut = {result.profit}
              </p>
            </div>
          </div>
          <FlowStepper
            net={net}
            result={result.flow}
            sink={result.t}
            sourceSide={result.sourceSide}
            nodes={nodes}
            width={WIDTH}
            height={height}
            title="Project selection flow network"
            answer={answer}
            labels={finiteLabels}
            radius={19}
            doneNote={
              <p>
                The blue items are the plan. The cut consists of the s-edges of projects left out (revenue given up)
                and the t-edges of resources bought (costs paid); no ∞ edge can be cut, so every chosen project has
                all its resources.
              </p>
            }
          />
        </div>
      }
      correctness={
        <>
          <p>
            Let W be the sum of all project revenues. For a set A of items on the source side, write c(A) for the
            capacity of the cut (A ∪ {'{'}s{'}'}, rest).
          </p>
          <ol>
            <li>
              <b>Finite cuts are exactly the closed sets.</b> If a project in A needs a resource outside A, its ∞
              edge crosses the cut and c(A) = ∞. Conversely, if A is closed no ∞ edge leaves A, and taking A to be all
              items (or none) shows a finite cut exists.
            </li>
            <li>
              <b>The capacity of a finite cut is W minus the profit of A.</b> The edges crossing it are s → p for
              projects p not in A (their revenue is lost) and r → t for resources r in A (their cost is paid). So
              c(A) = revenue(outside A) + cost(A) = W − (revenue(A) − cost(A)) = W − profit(A).
            </li>
            <li>
              <b>So a minimum cut gives a most profitable closed set.</b> W is fixed, and by max-flow = min-cut the
              maximum flow value equals the minimum c(A). The source side of the cut found after the flow is optimal.
            </li>
          </ol>
          <p>
            Note what the flow means here: each unit routed from a project to t is revenue that is used up paying
            for a resource. A project is worth taking when it has revenue left over, which is exactly when s can still
            reach it in the residual graph.
          </p>
        </>
      }
      complexity={
        <>
          <p>
            With n items and m requirements the network has <b>n + 2 nodes</b> and at most <b>n + m edges</b>. Unlike
            the matching network, capacities are arbitrary integers here.
          </p>
          <ul>
            <li>
              Dinic: <b>O(n² (n + m))</b> in the worst case, independent of the amounts.
            </li>
            <li>
              Plain Ford–Fulkerson with arbitrary paths: O((n + m) · W), which is only <i>pseudo-polynomial</i>,
              since W grows with the size of the numbers and not with the number of items.
            </li>
            <li>The general problem (any item may require any other) is solved the same way; the page restricts edits to projects needing resources to keep the editor simple.</li>
          </ul>
        </>
      }
    />
  );
}

function remap(keys: ReadonlySet<string>, map: (a: number, b: number) => [number, number] | null): Set<string> {
  const out = new Set<string>();
  for (const k of keys) {
    const [a, b] = k.split('-').map(Number) as [number, number];
    const next = map(a, b);
    if (next) out.add(key(...next));
  }
  return out;
}

/** Two projects sharing a resource, drawn with capacities. */
function ProjectModel() {
  const plan: Plan = {
    projects: [
      { code: 'P1', name: 'Project 1', amount: 6 },
      { code: 'P2', name: 'Project 2', amount: 5 },
    ],
    resources: [
      { code: 'R1', name: 'Resource 1', amount: 1 },
      { code: 'R2', name: 'Resource 2', amount: 9 },
    ],
    needs: new Set([key(0, 0), key(0, 1), key(1, 1)]),
  };
  const r = bestClosure({ values: [6, 5, -1, -9], requires: [[0, 2], [0, 3], [1, 3]] });
  const { nodes, height } = layout(plan);
  const edges = r.net.capacity.map((cap, e) => ({ u: r.net.from(2 * e), v: r.net.to[2 * e]!, cap }));
  return (
    <>
      <ul>
        <li>
          An edge <b>s → project</b> with capacity equal to the project&apos;s revenue.
        </li>
        <li>
          An edge <b>resource → t</b> with capacity equal to the resource&apos;s cost.
        </li>
        <li>
          An edge <b>project → resource</b> with capacity ∞ for every requirement.
        </li>
      </ul>
      <p>
        The source side of a minimum cut is the set of items to choose, and the profit is the total revenue minus the
        cut.
      </p>
      <figure className={shared.figure}>
        <FlowNetworkView nodes={nodes} edges={edges} width={WIDTH} height={height} mode="residual" radius={19} title="Project selection network for two projects and two resources" />
        <figcaption>
          P1 (worth 6) needs R1 (cost 1) and R2 (cost 9); P2 (worth 5) needs R2. Alone each loses money (6 − 1 − 9 = −4
          and 5 − 9 = −4), but together they share R2 and make 6 + 5 − 1 − 9 = +1.
        </figcaption>
      </figure>
    </>
  );
}
