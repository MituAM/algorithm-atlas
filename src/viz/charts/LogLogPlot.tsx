import { useEffect, useRef, useState } from 'react';
import styles from './LogLogPlot.module.css';

export interface PlotSeries {
  name: string;
  color: string;
  points: { n: number; ms: number }[];
  /** Predicted curve c · f(n), already fitted. */
  predicted?: (n: number) => number;
}

interface Props {
  series: PlotSeries[];
  /** Full range of sizes, so the axes don't jump while results come in. */
  sizes: number[];
  xLabel: string;
}

const M = { left: 70, right: 16, top: 14, bottom: 42 };

/**
 * Runtime against input size on log-log axes, with fitted predicted curves dashed.
 * The drawing uses the container's real width, so text keeps its size on phones.
 */
export function LogLogPlot(props: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.max(300, Math.round(entry.contentRect.width)));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={box}>
      <Plot {...props} W={width} H={Math.round(Math.min(380, Math.max(260, width * 0.58)))} />
    </div>
  );
}

function Plot({ series, sizes, xLabel, W, H }: Props & { W: number; H: number }) {
  const xs = sizes.length > 0 ? sizes : [1, 10];
  const x0 = Math.log10(Math.min(...xs));
  const x1 = Math.log10(Math.max(...xs));
  const all = series.flatMap((s) => s.points.map((p) => p.ms)).filter((v) => v > 0);
  const y0 = Math.floor(Math.log10(Math.min(0.01, ...all)));
  const y1 = Math.ceil(Math.log10(Math.max(10, ...all)));

  const px = (n: number) => M.left + ((Math.log10(n) - x0) / (x1 - x0 || 1)) * (W - M.left - M.right);
  const py = (ms: number) =>
    H - M.bottom - ((Math.log10(Math.max(ms, 10 ** y0)) - y0) / (y1 - y0 || 1)) * (H - M.top - M.bottom);

  const decadesY = Array.from({ length: y1 - y0 + 1 }, (_, i) => y0 + i);
  // Fewer x labels when narrow, always including the last size.
  const every = Math.ceil(xs.length / Math.max(3, Math.floor(W / 80)));
  const ticksX = xs.filter((_, i) => i % every === 0 || i === xs.length - 1);

  return (
    <svg className={styles.plot} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Running time against input size, log-log scale">
      {decadesY.map((d) => (
        <g key={`y${d}`}>
          <line x1={M.left} x2={W - M.right} y1={py(10 ** d)} y2={py(10 ** d)} className={styles.grid} />
          <text x={M.left - 8} y={py(10 ** d)} className={styles.tickY}>
            {formatMs(10 ** d)}
          </text>
        </g>
      ))}
      {ticksX.map((n) => (
        <g key={`x${n}`}>
          <line x1={px(n)} x2={px(n)} y1={M.top} y2={H - M.bottom} className={styles.gridMinor} />
          <text x={px(n)} y={H - M.bottom + 16} className={styles.tickX}>
            {formatSize(n)}
          </text>
        </g>
      ))}
      <text x={(M.left + W - M.right) / 2} y={H - 6} className={styles.axisLabel}>
        {xLabel} (log scale)
      </text>
      <text x={12} y={(M.top + H - M.bottom) / 2} className={styles.axisLabelY} transform={`rotate(-90 12 ${(M.top + H - M.bottom) / 2})`}>
        time per run (log scale)
      </text>

      {series.map((s) =>
        s.predicted && s.points.length > 0 ? (
          <path
            key={`p${s.name}`}
            d={xs.map((n, i) => `${i ? 'L' : 'M'}${px(n)},${py(s.predicted!(n))}`).join(' ')}
            className={styles.predicted}
            style={{ stroke: s.color }}
          />
        ) : null,
      )}
      {series.map((s) => (
        <g key={s.name} style={{ color: s.color }}>
          <path d={s.points.map((p, i) => `${i ? 'L' : 'M'}${px(p.n)},${py(p.ms)}`).join(' ')} className={styles.measured} />
          {s.points.map((p) => (
            <circle key={p.n} cx={px(p.n)} cy={py(p.ms)} r={3.5} className={styles.point}>
              <title>{`${s.name}: ${formatSize(p.n)} → ${formatMs(p.ms)}`}</title>
            </circle>
          ))}
        </g>
      ))}
    </svg>
  );
}

function formatSize(n: number): string {
  if (n >= 1_000_000) return `${n / 1_000_000}M`;
  if (n >= 1000) return `${Math.round(n / 1000)}k`;
  return String(n);
}

function formatMs(ms: number): string {
  if (ms >= 1000) return `${ms / 1000} s`;
  if (ms >= 1) return `${ms} ms`;
  return `${Math.round(ms * 1000)} µs`;
}
