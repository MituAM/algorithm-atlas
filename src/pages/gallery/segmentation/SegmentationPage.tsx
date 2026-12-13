import { useMemo, useState } from 'react';
import { segmentGrid, type GridInput } from '../../../algorithms/reductions/segmentation';
import { FlowNetworkView, type DiagramNode } from '../../../viz/flow/FlowNetworkView';
import { GridFlowView } from '../../../viz/flow/GridFlowView';
import { useFlowReplay } from '../../../viz/flow/useFlowReplay';
import { PlayerControls } from '../../../viz/player/PlayerControls';
import { ReductionLayout } from '../ReductionLayout';
import shared from '../shared.module.css';
import styles from './SegmentationPage.module.css';

const COLS = 14;
const ROWS = 9;
const MAX = 9;

const BRUSHES = [
  { label: 'Bright', value: 9 },
  { label: 'Grey', value: 5 },
  { label: 'Dark', value: 0 },
];

/** Small seeded generator so the presets look the same on every visit. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function image(seed: number, inside: (x: number, y: number) => boolean, noise: number): number[] {
  const rand = rng(seed);
  return Array.from({ length: COLS * ROWS }, (_, i) => {
    const x = i % COLS;
    const y = Math.floor(i / COLS);
    const base = inside(x, y) ? 8 : 1;
    const flipped = rand() < noise ? MAX - base : base;
    const jitter = Math.round((rand() - 0.5) * 2);
    return Math.max(0, Math.min(MAX, flipped + jitter));
  });
}

const PRESETS = [
  { name: 'Noisy disc', make: () => image(7, (x, y) => (x - 6.5) ** 2 + ((y - 4) * 1.1) ** 2 < 11, 0.14) },
  {
    name: 'Two shapes',
    make: () => image(3, (x, y) => (x >= 1 && x <= 4 && y >= 1 && y <= 7) || (x - 10) ** 2 + (y - 4) ** 2 < 7, 0.1),
  },
  { name: 'Blank', make: () => new Array<number>(COLS * ROWS).fill(1) },
];

export function SegmentationPage() {
  const [brightness, setBrightness] = useState<number[]>(() => PRESETS[0]!.make());
  const [penalty, setPenalty] = useState(3);
  const [brush, setBrush] = useState(9);

  const input = useMemo<GridInput>(
    () => ({ width: COLS, height: ROWS, fg: brightness, bg: brightness.map((b) => MAX - b), penalty }),
    [brightness, penalty],
  );
  const result = useMemo(() => segmentGrid(input, { trace: true, traceLevels: true }), [input]);
  const replay = useFlowReplay(result.flow, result.net.edgeCount, 0.15);

  const foregroundCount = result.foreground.reduce((a, b) => a + b, 0);
  // Without the penalty every cell would just take its larger reward.
  const overruled = brightness.filter((b, i) => (b > MAX / 2 ? 1 : 0) !== result.foreground[i]).length;

  const paint = (cell: number) => {
    if (brightness[cell] === brush) return;
    setBrightness((prev) => prev.map((b, i) => (i === cell ? brush : b)));
  };

  return (
    <ReductionLayout
      title="Image segmentation"
      tagline="Separate an object from its background in a noisy picture by trading off how each pixel looks against keeping the outline short."
      problem={
        <>
          <p>
            Each pixel i of an image has a score f<sub>i</sub> for being labelled <b>foreground</b> and b
            <sub>i</sub> for <b>background</b>; here a bright pixel likes foreground (f = brightness, b = 9 −
            brightness). Labelling each pixel by its larger score alone turns every speck of noise into its own
            region, so we also charge a penalty p for every pair of neighbouring pixels that get different labels.
          </p>
          <p>
            We want the labelling that maximises Σ<sub>fg</sub> f<sub>i</sub> + Σ<sub>bg</sub> b<sub>i</sub> − p ·
            (number of split neighbour pairs). There are 2<sup>pixels</sup> labellings, 2<sup>126</sup> for the
            small grid below, yet a single minimum cut finds the best one.
          </p>
        </>
      }
      model={<SegmentationModel />}
      solve={
        <div className={styles.solve}>
          <div className={styles.controls}>
            <div className={shared.presets}>
              {PRESETS.map((p) => (
                <button key={p.name} type="button" onClick={() => setBrightness(p.make())}>
                  {p.name}
                </button>
              ))}
            </div>
            <div className={styles.brushes} role="radiogroup" aria-label="Brush">
              <span>Paint</span>
              {BRUSHES.map((b) => (
                <button
                  key={b.value}
                  type="button"
                  role="radio"
                  aria-checked={brush === b.value}
                  className={brush === b.value ? styles.brushOn : undefined}
                  onClick={() => setBrush(b.value)}
                >
                  <i style={{ background: `hsl(220 9% ${18 + (b.value / 9) * 74}%)` }} />
                  {b.label}
                </button>
              ))}
            </div>
            <label className={styles.slider}>
              <span>
                Smoothness penalty <b>p = {penalty}</b>
              </span>
              <input
                type="range"
                min={0}
                max={9}
                value={penalty}
                onChange={(e) => setPenalty(Number(e.target.value))}
              />
            </label>
            <div className={shared.answer}>
              <div className={shared.big}>
                {foregroundCount} <span>foreground cells</span>
              </div>
              <p>
                Outline length {result.boundary}, score {result.score} (= {MAX * COLS * ROWS} − minimum cut{' '}
                {result.flow.value}).{' '}
                {overruled > 0
                  ? `${overruled} cell${overruled === 1 ? ' was' : 's were'} overruled by ${overruled === 1 ? 'its' : 'their'} neighbours.`
                  : 'Every cell kept its own preference.'}
              </p>
              <p className={styles.small}>
                Dinic: {result.flow.phases} phases, {result.flow.paths} augmenting paths on {COLS * ROWS + 2} nodes.
              </p>
            </div>
          </div>
          <div className={styles.canvasColumn}>
            <p className={shared.hint}>Click or drag on the grid to paint. The segmentation updates as you go.</p>
            <div className={styles.canvas}>
              <GridFlowView
                cols={COLS}
                rows={ROWS}
                brightness={brightness}
                net={result.net}
                flow={replay.flow}
                path={replay.path}
                foreground={replay.done ? result.foreground : null}
                onPaint={paint}
                title="Segmentation grid; click or drag to paint"
              />
            </div>
            <p className={styles.caption} aria-live="polite">
              <GridCaption replay={replay} value={result.flow.value} />
            </p>
            <PlayerControls player={replay.player} unit="steps" />
            <ul className={styles.legend}>
              <li>
                <i className={styles.lgFg} /> foreground
              </li>
              <li>
                <i className={styles.lgCut} /> cut between neighbours
              </li>
              <li>
                <i className={styles.lgPath} /> augmenting path
              </li>
              <li>
                <i className={styles.lgFlow} /> flow to a neighbour
              </li>
              <li>
                <i className={styles.lgSource} /> s-edge full
              </li>
              <li>
                <i className={styles.lgSink} /> t-edge full
              </li>
            </ul>
          </div>
        </div>
      }
      correctness={
        <>
          <p>
            Let A be the cells on the source side of an s–t cut and B the rest. Count the edges that cross from the
            source side to the sink side:
          </p>
          <ul>
            <li>
              s → i for every i in B: total Σ<sub>B</sub> f<sub>i</sub>, the foreground reward given up;
            </li>
            <li>
              i → t for every i in A: total Σ<sub>A</sub> b<sub>i</sub>, the background reward given up;
            </li>
            <li>
              i → j for every neighbouring pair with i in A and j in B: p per split pair. (The opposite edge j → i
              points backwards across the cut and is not counted, which is why each pair is charged once.)
            </li>
          </ul>
          <p>
            So the cut costs c(A) = Σ<sub>B</sub> f + Σ<sub>A</sub> b + p · split(A), and the score of labelling A as
            foreground is Σ<sub>A</sub> f + Σ<sub>B</sub> b − p · split(A) = Σ<sub>all</sub>(f + b) − c(A). The first
            term is a constant, so <b>maximising the score is the same as minimising the cut</b>, and every labelling
            is some cut, so nothing is missed. Max-flow = min-cut then gives the cut, and the cells still reachable
            from s at the end are the foreground.
          </p>
          <p>
            The flow has a reading too: a unit sent s → i → … → j → t says &quot;i&apos;s wish to be foreground is
            cancelled out by j&apos;s wish to be background, through the cost of separating them&quot;.
          </p>
        </>
      }
      complexity={
        <>
          <p>
            For an image with N pixels the network has <b>N + 2 nodes</b> and at most <b>2N + 4N = 6N edges</b>{' '}
            (two terminal edges per pixel and two per neighbouring pair). The flow value is at most Σ f<sub>i</sub>
            , so 9N here.
          </p>
          <ul>
            <li>
              Dinic: O(N² · N) = <b>O(N³)</b> in the worst case; augmenting-path methods are pseudo-polynomial,
              O(N · Σf).
            </li>
            <li>
              Real images have millions of pixels. Vision libraries use the Boykov–Kolmogorov algorithm, which reuses
              search trees between augmentations and is much faster on grid graphs in practice, though its worst-case
              bound is worse.
            </li>
            <li>
              The construction needs the penalty to be the same whichever way a pair is split and non-negative (a
              &quot;submodular&quot; energy). With more than two labels the problem becomes NP-hard, and min-cut is
              used inside approximation schemes instead.
            </li>
          </ul>
        </>
      }
    />
  );
}

function GridCaption({ replay, value }: { replay: ReturnType<typeof useFlowReplay>; value: number }) {
  const { event, path } = replay;
  switch (event.kind) {
    case 'start':
      return <>No flow yet. Each cell has an edge from s worth its brightness and an edge to t worth 9 − brightness.</>;
    case 'levels':
      return (
        <>
          <b>Phase {event.phase + 1}:</b> BFS from s builds the level graph; this phase pushes flow along shortest
          residual paths only.
        </>
      );
    case 'path': {
      const across = Math.max(0, (path?.length ?? 2) - 2);
      return across === 0 ? (
        <>
          <b>Augmenting path {event.path + 1}</b> (phase {event.phase + 1}): s → one cell → t. Whatever a cell would
          gain from either label, it gets the smaller amount anyway, so the first phase cancels min(f, b) in every cell
          directly.
        </>
      ) : (
        <>
          <b>Augmenting path {event.path + 1}</b> (phase {event.phase + 1}): from s into a cell that leans foreground,
          across {across} neighbour edge{across === 1 ? '' : 's'}, out of a cell that leans background. It uses up
          smoothness penalty between them, which is what can flip a noisy cell.
        </>
      );
    }
    case 'done':
      return (
        <>
          <b>Done: minimum cut {value}.</b> The tinted cells are those s can still reach; the red line is where the cut
          separates neighbours.
        </>
      );
  }
}

/** The network for a 3 × 2 image, drawn in full. */
function SegmentationModel() {
  const cols = 3;
  const brightness = [8, 7, 2, 9, 3, 1];
  const r = segmentGrid({ width: cols, height: 2, fg: brightness, bg: brightness.map((b) => 9 - b), penalty: 2 });
  const nodes: DiagramNode[] = [
    { label: 's', x: 50, y: 130, role: 'source' },
    ...brightness.map((b, i) => ({
      label: String(b),
      name: `pixel ${i + 1}`,
      x: 220 + (i % cols) * 80,
      y: 85 + Math.floor(i / cols) * 90,
    })),
    { label: 't', x: 550, y: 130, role: 'sink' },
  ];
  const edges = r.net.capacity.map((cap, e) => ({ u: r.net.from(2 * e), v: r.net.to[2 * e]!, cap }));
  // Each neighbour pair is two opposite edges on the same line; label only the i < j one.
  const t = brightness.length + 1;
  const label = (e: number) => {
    const { u, v } = edges[e]!;
    return u === 0 || v === t || u < v;
  };
  return (
    <>
      <ul>
        <li>
          one node per pixel, plus a source <b>s</b> (&quot;foreground&quot;) and a sink <b>t</b>
          (&quot;background&quot;);
        </li>
        <li>
          <b>s → i</b> with capacity f<sub>i</sub> and <b>i → t</b> with capacity b<sub>i</sub>;
        </li>
        <li>
          <b>i → j and j → i</b> with capacity p for every pair of neighbouring pixels.
        </li>
      </ul>
      <p>A cut puts each pixel on the s side (foreground) or the t side (background).</p>
      <figure className={shared.figure}>
        <FlowNetworkView
          nodes={nodes}
          edges={edges}
          width={600}
          height={240}
          mode="residual"
          radius={16}
          labels={label}
          title="Segmentation network for a three by two image"
        />
        <figcaption>
          A 3 × 2 image; each node shows its pixel&apos;s brightness, the penalty is p = 2. Terminal edges carry f and b;
          the edges between neighbours carry p in both directions.
        </figcaption>
      </figure>
    </>
  );
}
