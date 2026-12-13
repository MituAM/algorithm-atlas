import styles from './charts.module.css';

interface Props {
  /** Fastest time in seconds for each budget 0..n-1 (Infinity: no route). */
  curve: Float64Array;
  budget: number;
  onPick: (budget: number) => void;
}

const W = 340;
const H = 170;
const M = { left: 38, right: 10, top: 10, bottom: 30 };

/** Fastest time against budget: a non-increasing staircase. Click to pick a budget. */
export function BudgetCurve({ curve, budget, onPick }: Props) {
  const maxB = Math.max(1, curve.length - 1);
  const finite = Array.from(curve).filter(Number.isFinite);
  if (finite.length === 0) return null;
  const lo = Math.min(...finite) / 60;
  const hi = Math.max(...finite) / 60;
  const pad = Math.max(0.5, (hi - lo) * 0.12);
  const y0 = lo - pad;
  const y1 = hi + pad;
  const x = (b: number) => M.left + (b / maxB) * (W - M.left - M.right);
  const y = (minutes: number) => H - M.bottom - ((minutes - y0) / (y1 - y0)) * (H - M.top - M.bottom);

  let d = '';
  for (let b = 0; b < curve.length; b++) {
    const t = curve[b]!;
    if (!Number.isFinite(t)) continue;
    const yy = y(t / 60);
    d += d === '' ? `M${x(b)},${yy}` : ` V${yy}`;
    d += ` H${x(Math.min(b + 1, maxB))}`;
  }
  const firstFeasible = curve.findIndex(Number.isFinite);
  const current = curve[Math.min(budget, curve.length - 1)]!;
  const ticksX = [0, Math.round(maxB / 2), maxB];
  const ticksY = [lo, (lo + hi) / 2, hi];

  return (
    <svg
      className={styles.chart}
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label="Fastest travel time for each budget"
      onClick={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const px = ((e.clientX - rect.left) / rect.width) * W;
        const b = Math.round(((px - M.left) / (W - M.left - M.right)) * maxB);
        onPick(Math.max(0, Math.min(maxB, b)));
      }}
    >
      {firstFeasible > 0 && (
        <rect x={x(0)} y={M.top} width={x(firstFeasible) - x(0)} height={H - M.top - M.bottom} className={styles.blocked} />
      )}
      {ticksY.map((t) => (
        <g key={`y${t}`}>
          <line x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} className={styles.grid} />
          <text x={M.left - 6} y={y(t)} className={styles.tickY}>
            {t.toFixed(1)}
          </text>
        </g>
      ))}
      {ticksX.map((b) => (
        <text key={`x${b}`} x={x(b)} y={H - M.bottom + 14} className={styles.tickX}>
          {b}
        </text>
      ))}
      <text x={(M.left + W - M.right) / 2} y={H - 3} className={styles.axisLabel}>
        budget (credits)
      </text>
      <text x={10} y={M.top + 2} className={styles.axisLabelY}>
        min
      </text>
      <path d={d} className={styles.curve} />
      <line x1={x(budget)} x2={x(budget)} y1={M.top} y2={H - M.bottom} className={styles.marker} />
      {Number.isFinite(current) && <circle cx={x(budget)} cy={y(current / 60)} r={4.5} className={styles.dot} />}
    </svg>
  );
}
