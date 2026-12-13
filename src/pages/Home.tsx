import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import styles from './Home.module.css';

const REPO = 'https://github.com/MituAM/algorithm-atlas';

const MODULES = [
  {
    to: '/planner/paths',
    title: 'Shortest paths',
    topic: 'Graphs',
    text: 'Dijkstra, A* and bidirectional Dijkstra race across the city. Watch each search frontier grow, node by node.',
    algorithms: 'O((n + m) log n)',
  },
  {
    to: '/planner/network',
    title: 'Network design',
    topic: 'Greedy',
    text: 'Connect metro stations as cheaply as possible with Kruskal (and its union-find) and Prim, in straight lines or along streets.',
    algorithms: 'O(m log m)',
  },
  {
    to: '/planner/flow',
    title: 'Resilience',
    topic: 'Network flow',
    text: 'How many cars per hour can get from one district to another? Dinic finds the max flow; the min cut shows the bottleneck.',
    algorithms: 'O(n² m)',
  },
  {
    to: '/planner/closest',
    title: 'Closest pair',
    topic: 'Divide & conquer',
    text: 'Split at the median, recurse, check a thin strip. Two thousand points in a millisecond, against two million brute-force checks.',
    algorithms: 'O(n log n)',
  },
  {
    to: '/planner/budget',
    title: 'Budget routing',
    topic: 'Dynamic programming',
    text: 'The fastest route that pays at most X under a congestion charge: a DP over (budget, node) and why it is pseudo-polynomial.',
    algorithms: 'O(X (m + n log n))',
  },
  {
    to: '/gallery',
    title: 'Reductions gallery',
    topic: 'Max-flow / min-cut',
    text: 'Matching, project selection, baseball elimination and image segmentation, each turned into a flow network you can edit.',
    algorithms: '4 problems',
  },
  {
    to: '/lab',
    title: 'Lab',
    topic: 'Benchmarks',
    text: 'Run pairs of algorithms on growing inputs and compare their measured slopes with the predicted O(·) on a log-log plot.',
    algorithms: '4 experiments',
  },
];

export function Home() {
  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <div className={styles.heroText}>
          <p className={styles.kicker}>Algorithm design, on a real city</p>
          <h1>Algorithm Atlas</h1>
          <p className={styles.lead}>
            Classic graph algorithms running on the road network of Bucharest: 20,105 intersections and 41,444 road
            segments from OpenStreetMap. Every algorithm is animated step by step, explained with its correctness
            argument and cost, and tested against brute force.
          </p>
          <div className={styles.actions}>
            <Link to="/planner" className={styles.primary}>
              Open the route planner
            </Link>
            <Link to="/gallery" className={styles.secondary}>
              Reductions gallery
            </Link>
            <Link to="/lab" className={styles.secondary}>
              Lab
            </Link>
          </div>
        </div>
        <DeferredHeroGraph />
      </section>

      <section aria-labelledby="inside" className={styles.belowFold}>
        <h2 id="inside" className={styles.sectionTitle}>
          What&apos;s inside
        </h2>
        <ul className={styles.grid}>
          {MODULES.map((m) => (
            <li key={m.to}>
              <Link to={m.to} className={styles.card}>
                <span className={styles.topic}>{m.topic}</span>
                <h3>{m.title}</h3>
                <p>{m.text}</p>
                <span className={styles.cost}>{m.algorithms}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className={`${styles.built} ${styles.belowFold}`} aria-labelledby="built">
        <h2 id="built" className={styles.sectionTitle}>
          How it&apos;s built
        </h2>
        <div className={styles.columns}>
          <div>
            <h3>Algorithms</h3>
            <p>
              Plain TypeScript with no framework code, each returning its result and a trace of what it did. The
              visualisations only replay traces.
            </p>
          </div>
          <div>
            <h3>Never blocks the page</h3>
            <p>
              City-scale work and benchmarks run in Web Workers. A custom WebGL map layer draws tens of thousands of
              explored roads and animates them by changing a single number per frame.
            </p>
          </div>
          <div>
            <h3>Tested</h3>
            <p>
              Property-based tests compare every algorithm with brute force on random small inputs; browser smoke
              tests run every page on desktop and mobile against the production build.
            </p>
          </div>
          <div>
            <h3>Real data</h3>
            <p>
              A script downloads Bucharest&apos;s roads from OpenStreetMap, keeps the largest strongly connected
              component and packs it into a 365 KB binary file.
            </p>
          </div>
        </div>
      </section>

      <footer className={styles.footer}>
        <p>
          Road data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, ODbL. Map tiles
          by <a href="https://openfreemap.org">OpenFreeMap</a>. The congestion charge in the budget module is invented.
        </p>
        <p>
          <a href={REPO}>Source code on GitHub</a>
        </p>
      </footer>
    </div>
  );
}

/**
 * The hero graph is decoration, so it mounts after the first paint. Rendered
 * in the same task as the page it turned the first layout into one long task
 * (Lighthouse "total blocking time"); the placeholder keeps its space so
 * nothing shifts when it appears.
 */
function DeferredHeroGraph() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let timer = 0;
    const frame = requestAnimationFrame(() => {
      timer = window.setTimeout(() => setReady(true), 0);
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, []);
  return ready ? <HeroGraph /> : <div className={styles.heroPlaceholder} aria-hidden="true" />;
}

/** A small road-like graph where a search spreads from A and a route lights up to B. */
function HeroGraph() {
  const nodes: [number, number][] = [
    [40, 210], [110, 150], [120, 260], [200, 90], [210, 200], [220, 300],
    [300, 140], [310, 250], [390, 80], [400, 190], [410, 300], [480, 150],
  ];
  const edges: [number, number][] = [
    [0, 1], [0, 2], [1, 3], [1, 4], [2, 4], [2, 5], [3, 6], [4, 6], [4, 7], [5, 7],
    [6, 8], [6, 9], [7, 9], [7, 10], [8, 11], [9, 11], [10, 11], [3, 8], [5, 10],
  ];
  const route = [0, 1, 4, 6, 9, 11];
  const routeEdges = new Set(route.slice(1).map((v, i) => `${route[i]}-${v}`));
  // Distance from A in hops, to stagger the "explored" animation.
  const hops = [0, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4];

  return (
    <svg className={styles.heroGraph} viewBox="0 0 520 380" role="img" aria-label="A search spreading through a small road network">
      {edges.map(([a, b]) => {
        const onRoute = routeEdges.has(`${a}-${b}`);
        const [x1, y1] = nodes[a]!;
        const [x2, y2] = nodes[b]!;
        return (
          <g key={`${a}-${b}`}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} className={styles.road} />
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              className={onRoute ? styles.routeLine : styles.explored}
              style={{
                // The search spreads hop by hop; the route is traced once it reaches B.
                animationDelay: onRoute
                  ? `${2.4 + route.indexOf(a) * 0.18}s`
                  : `${Math.min(hops[a]!, hops[b]!) * 0.45}s`,
              }}
              pathLength={1}
            />
          </g>
        );
      })}
      {nodes.map(([x, y], i) => (
        <circle
          key={i}
          cx={x}
          cy={y}
          r={i === 0 || i === 11 ? 11 : 6}
          className={i === 0 ? styles.nodeA : i === 11 ? styles.nodeB : styles.node}
          style={{ animationDelay: `${hops[i]! * 0.45}s` }}
        />
      ))}
      <text x={40} y={210} className={styles.nodeLabel}>
        A
      </text>
      <text x={480} y={150} className={styles.nodeLabel}>
        B
      </text>
    </svg>
  );
}
