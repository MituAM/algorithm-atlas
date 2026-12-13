import { useEffect, useMemo, useRef, useState } from 'react';
import { EXPERIMENTS, type Experiment } from '../../lab/experiments';
import { fitConstant, logLogSlope, predictedSlope, type Sample } from '../../lab/fit';
import { formatCount, formatMs } from '../../ui/format';
import { LogLogPlot, type PlotSeries } from '../../viz/charts/LogLogPlot';
import type { LabApi } from '../../workers/lab.worker';
import { WorkerClient } from '../../workers/rpc';
import styles from './LabPage.module.css';

const COLORS = ['#e4572e', '#2f6fde'];
/** Once one run takes this long, larger sizes are skipped for that algorithm. */
const CUTOFF_MS = 1500;

type Status = 'idle' | 'running' | 'done' | 'stopped';

function startWorker(): WorkerClient<LabApi> {
  return new WorkerClient<LabApi>(new Worker(new URL('../../workers/lab.worker.ts', import.meta.url), { type: 'module' }));
}

export default function LabPage() {
  const [experimentId, setExperimentId] = useState(EXPERIMENTS[0]!.id);
  const experiment = EXPERIMENTS.find((e) => e.id === experimentId)!;
  const [results, setResults] = useState<Sample[][]>([[], []]);
  const [status, setStatus] = useState<Status>('idle');
  const [current, setCurrent] = useState<{ n: number; contender: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const worker = useRef<WorkerClient<LabApi> | null>(null);
  const runId = useRef(0);

  useEffect(
    () => () => {
      worker.current?.terminate();
      worker.current = null;
    },
    [],
  );

  const stop = () => {
    runId.current++;
    worker.current?.terminate(); // instant, even mid-measurement
    worker.current = null;
    setCurrent(null);
    setStatus((s) => (s === 'running' ? 'stopped' : s));
  };

  const run = async (e: Experiment) => {
    stop();
    const id = runId.current;
    worker.current = startWorker();
    const client = worker.current;
    const collected: Sample[][] = [[], []];
    const cutOff = [false, false];
    setResults([[], []]);
    setError(null);
    setStatus('running');

    try {
      for (const n of e.sizes) {
        for (const k of [0, 1]) {
          if (cutOff[k]) continue;
          setCurrent({ n, contender: k });
          const { ms } = await client.call('measure', { experiment: e.id, contender: k, n });
          if (id !== runId.current) return;
          collected[k] = [...collected[k]!, { n, ms }];
          setResults([collected[0]!, collected[1]!]);
          if (ms > CUTOFF_MS) cutOff[k] = true;
        }
        if (cutOff[0] && cutOff[1]) break;
      }
      setStatus('done');
    } catch (err) {
      if (id !== runId.current) return; // terminated on purpose
      setError(err instanceof Error ? err.message : String(err));
      setStatus('stopped');
    } finally {
      if (id === runId.current) setCurrent(null);
    }
  };

  const series = useMemo<PlotSeries[]>(
    () =>
      experiment.contenders.map((c, k) => {
        const points = results[k]!;
        const scale = fitConstant(points, c.predicted);
        return {
          name: c.name,
          color: COLORS[k]!,
          points,
          predicted: Number.isFinite(scale) ? (n: number) => scale * c.predicted(n) : undefined,
        };
      }),
    [experiment, results],
  );

  const pick = (id: string) => {
    stop();
    setExperimentId(id);
    setResults([[], []]);
    setStatus('idle');
  };

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1>Lab</h1>
        <p className={styles.lead}>
          Big-O claims, measured. Pick a pair of algorithms, run both on inputs that double in size, and compare
          their running times with the growth their analysis predicts. Everything runs in a background thread, so
          the page stays responsive.
        </p>
      </header>

      <div className={styles.picker} role="tablist" aria-label="Experiment">
        {EXPERIMENTS.map((e) => (
          <button
            key={e.id}
            type="button"
            role="tab"
            aria-selected={e.id === experimentId}
            className={e.id === experimentId ? styles.on : undefined}
            onClick={() => pick(e.id)}
          >
            <b>{e.title}</b>
            <span>
              {e.contenders[0].name} vs {e.contenders[1].name}
            </span>
          </button>
        ))}
      </div>

      <section className={styles.experiment}>
        <div className={styles.side}>
          <h2>{experiment.title}</h2>
          <p>{experiment.summary}</p>
          <ul className={styles.contenders}>
            {experiment.contenders.map((c, k) => (
              <li key={c.id}>
                <i style={{ background: COLORS[k] }} />
                <span>
                  <b>{c.name}</b> {c.bigO}
                </span>
                <Slope samples={results[k]!} predicted={c.predicted} sizes={experiment.sizes} />
              </li>
            ))}
          </ul>
          <div className={styles.controls}>
            {status === 'running' ? (
              <button type="button" className={styles.stop} onClick={stop}>
                Stop
              </button>
            ) : (
              <button type="button" className={styles.run} onClick={() => run(experiment)}>
                {status === 'idle' ? 'Run experiment' : 'Run again'}
              </button>
            )}
            <span className={styles.status} aria-live="polite">
              {status === 'running' && current
                ? `Measuring ${experiment.contenders[current.contender as 0 | 1].name} on ${formatCount(current.n)} ${experiment.sizeLabel}…`
                : status === 'done'
                  ? 'Done.'
                  : status === 'stopped'
                    ? 'Stopped.'
                    : `Sizes ${formatCount(experiment.sizes[0]!)} to ${formatCount(experiment.sizes.at(-1)!)}.`}
            </span>
          </div>
          {error && <p className={styles.error}>{error}</p>}
          {(status === 'done' || results[0]!.length > 3) && <p className={styles.takeaway}>{experiment.takeaway}</p>}
        </div>

        <div className={styles.chart}>
          <LogLogPlot series={series} sizes={experiment.sizes} xLabel={experiment.sizeLabel} />
          <p className={styles.chartNote}>
            Dots: measured time per run. Dashed: the predicted growth, scaled to fit the measurements. On log-log axes
            n<sup>k</sup> is a straight line of slope k.
          </p>
          <ResultsTable experiment={experiment} results={results} />
        </div>
      </section>

      <section className={styles.method}>
        <h2>How the measurements are taken</h2>
        <ul>
          <li>
            Each size gets a fresh input from a seeded generator, built before the clock starts; both algorithms see
            the same input.
          </li>
          <li>
            One warm-up run lets the JavaScript engine compile the hot code. Then the algorithm runs in batches that
            double until a batch takes at least 25 ms, and the median of three batches is divided by the batch size.
            Browsers round <code>performance.now()</code> to 0.1 ms or coarser, so timing single fast runs would
            measure the clock, not the algorithm.
          </li>
          <li>
            Once a single run takes more than {CUTOFF_MS / 1000} s, that algorithm skips the larger sizes, which is
            where the quadratic contenders drop out.
          </li>
          <li>
            The predicted curve is c · f(n) with c the geometric mean of time / f(n) over the measured sizes; the
            slope is a least-squares fit of log time against log n. Times under 50 µs are left out of both fits. The
            predicted slope is the one f itself has over the same range: n log n looks like slope ≈ 1.1, not 1.
          </li>
          <li>
            Numbers depend on the machine, the browser and what else is running. The slopes are the part worth
            reading.
          </li>
        </ul>
      </section>
    </div>
  );
}

function Slope({ samples, predicted, sizes }: { samples: Sample[]; predicted: (n: number) => number; sizes: number[] }) {
  const slope = logLogSlope(samples);
  if (!Number.isFinite(slope)) return <span className={styles.slope}>slope –</span>;
  const lo = samples.find((s) => s.ms >= 0.05)?.n ?? sizes[0]!;
  const hi = samples.at(-1)!.n;
  return (
    <span className={styles.slope}>
      slope {slope.toFixed(2)} <small>(predicted {predictedSlope(predicted, lo, hi).toFixed(2)})</small>
    </span>
  );
}

function ResultsTable({ experiment, results }: { experiment: Experiment; results: Sample[][] }) {
  const rows = experiment.sizes.filter((n) => results.some((r) => r.some((s) => s.n === n)));
  if (rows.length === 0) return null;
  const at = (k: number, n: number) => results[k]!.find((s) => s.n === n)?.ms;
  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th>{experiment.sizeLabel}</th>
          {experiment.contenders.map((c) => (
            <th key={c.id}>{c.name}</th>
          ))}
          <th>ratio</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((n) => {
          const a = at(0, n);
          const b = at(1, n);
          return (
            <tr key={n}>
              <td>{formatCount(n)}</td>
              <td>{a === undefined ? '–' : formatMs(a)}</td>
              <td>{b === undefined ? '–' : formatMs(b)}</td>
              <td>{a !== undefined && b !== undefined && b > 0 ? `${(a / b).toFixed(1)}×` : '–'}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
