import { useEffect, useRef } from 'react';
import styles from './charts.module.css';

interface Props {
  /** values[c * cols + i]: DP value (seconds) of layer c for the i-th route node; Infinity if unreachable. */
  values: Float64Array;
  rows: number;
  cols: number;
  /** Layer of the route at each column. */
  layers: Uint16Array;
}

/**
 * The slice of the DP table along the chosen route: one column per node on
 * the route, one row per budget layer (0 at the bottom). Darker cells are
 * reached sooner; the route is the orange staircase, climbing a row whenever
 * it pays.
 */
export function DpTable({ values, rows, cols, layers }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || cols === 0) return;
    const cw = Math.max(2, Math.floor(360 / cols));
    const ch = Math.max(2, Math.floor(200 / rows));
    canvas.width = cols * cw;
    canvas.height = rows * ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let lo = Infinity;
    let hi = -Infinity;
    for (const v of values) if (Number.isFinite(v)) [lo, hi] = [Math.min(lo, v), Math.max(hi, v)];
    const span = hi - lo || 1;

    ctx.fillStyle = '#f4f3ef';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let c = 0; c < rows; c++) {
      for (let i = 0; i < cols; i++) {
        const v = values[c * cols + i]!;
        if (!Number.isFinite(v)) continue;
        // Earlier arrival = darker blue.
        const t = (v - lo) / span;
        const light = 32 + t * 52;
        ctx.fillStyle = `hsl(218 55% ${light}%)`;
        ctx.fillRect(i * cw, (rows - 1 - c) * ch, cw, ch);
      }
    }
    ctx.fillStyle = '#f59e0b';
    for (let i = 0; i < cols; i++) ctx.fillRect(i * cw, (rows - 1 - layers[i]!) * ch, cw, ch);
  }, [values, rows, cols, layers]);

  return (
    <figure className={styles.table}>
      <div className={styles.tableBody}>
        <span className={styles.tableAxisY}>budget spent →</span>
        <canvas ref={ref} className={styles.canvas} role="img" aria-label="Dynamic programming table along the route" />
      </div>
      <figcaption>route from A to B →</figcaption>
    </figure>
  );
}
