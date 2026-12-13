import { useRef, type PointerEvent } from 'react';
import type { FlowNetwork } from '../../algorithms/flow/FlowNetwork';
import styles from './GridFlowView.module.css';

export interface GridFlowViewProps {
  cols: number;
  rows: number;
  /** Brightness of each cell, 0 (dark) to 9 (bright). */
  brightness: readonly number[];
  /** Network whose node i + 1 is cell i, s = 0, t = cells + 1. */
  net: FlowNetwork;
  flow: Float64Array;
  /** Arcs of the augmenting path being shown. */
  path: readonly number[] | null;
  /** Final foreground labels, shown when the run is done. */
  foreground: Uint8Array | null;
  /** Called with a cell index while the user paints. */
  onPaint?: (cell: number) => void;
  title: string;
}

const CELL = 34;
const PAD = 22;
const EPS = 1e-9;

/**
 * The segmentation network drawn on its own grid: cells are nodes, flow
 * between neighbours is drawn across their shared border, and the terminal
 * edges show as markers in each cell (blue: everything s sent here is used;
 * orange: the cell's edge to t is full).
 */
export function GridFlowView(props: GridFlowViewProps) {
  const { cols, rows, brightness, net, flow, path, foreground, onPaint } = props;
  const svgRef = useRef<SVGSVGElement>(null);
  const painting = useRef(false);
  const cells = cols * rows;
  const t = cells + 1;
  const width = cols * CELL + 2 * PAD;
  const height = rows * CELL + 2 * PAD;
  const cx = (i: number) => PAD + (i % cols) * CELL + CELL / 2;
  const cy = (i: number) => PAD + Math.floor(i / cols) * CELL + CELL / 2;

  const paintAt = (e: PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg || !onPaint) return;
    const ctm = svg.getScreenCTM();
    if (!ctm) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    const col = Math.floor((p.x - PAD) / CELL);
    const row = Math.floor((p.y - PAD) / CELL);
    if (col >= 0 && col < cols && row >= 0 && row < rows) onPaint(row * cols + col);
  };

  // Net flow between neighbours, and which terminal edges are full.
  const across: { from: number; to: number; full: boolean }[] = [];
  const sourceFull = new Uint8Array(cells);
  const sinkFull = new Uint8Array(cells);
  for (let e = 0; e < net.edgeCount; e++) {
    const u = net.from(2 * e);
    const v = net.to[2 * e]!;
    const f = flow[e] ?? 0;
    if (u === 0) {
      if (f >= net.capacity[e]! - EPS) sourceFull[v - 1] = 1;
    } else if (v === t) {
      if (f >= net.capacity[e]! - EPS) sinkFull[u - 1] = 1;
    } else if (u < v) {
      // segmentGrid adds each neighbour pair as i→j (i < j) then j→i, so the
      // partner of this edge is e + 1. Report the net direction once.
      const netFlow = f - (flow[e + 1] ?? 0);
      if (Math.abs(netFlow) > EPS) {
        across.push({
          from: netFlow > 0 ? u - 1 : v - 1,
          to: netFlow > 0 ? v - 1 : u - 1,
          full: Math.abs(netFlow) >= net.capacity[e]! - EPS,
        });
      }
    }
  }

  // Augmenting path as a list of cell centres, with s and t at the ends.
  let pathPoints: [number, number][] = [];
  if (path && path.length > 0) {
    const cellsOnPath = [net.to[path[0]!]! - 1, ...path.slice(1, -1).map((arc) => net.to[arc]! - 1)];
    pathPoints = cellsOnPath.map((c) => [cx(c), cy(c)]);
  }

  // Boundary of the final segmentation.
  const boundary: string[] = [];
  if (foreground) {
    for (let i = 0; i < cells; i++) {
      const x = i % cols;
      const y = Math.floor(i / cols);
      if (x + 1 < cols && foreground[i] !== foreground[i + 1]) {
        const bx = PAD + (x + 1) * CELL;
        boundary.push(`M${bx},${PAD + y * CELL} V${PAD + (y + 1) * CELL}`);
      }
      if (y + 1 < rows && foreground[i] !== foreground[i + cols]) {
        const by = PAD + (y + 1) * CELL;
        boundary.push(`M${PAD + x * CELL},${by} H${PAD + (x + 1) * CELL}`);
      }
    }
  }

  return (
    <svg
      ref={svgRef}
      className={`${styles.svg} ${onPaint ? styles.paintable : ''}`}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={props.title}
      onPointerDown={(e) => {
        if (!onPaint) return;
        painting.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        paintAt(e);
      }}
      onPointerMove={(e) => painting.current && paintAt(e)}
      onPointerUp={() => (painting.current = false)}
      onPointerCancel={() => (painting.current = false)}
    >
      {brightness.map((b, i) => (
        <rect
          key={i}
          x={PAD + (i % cols) * CELL}
          y={PAD + Math.floor(i / cols) * CELL}
          width={CELL}
          height={CELL}
          fill={shade(b)}
          className={styles.cell}
        />
      ))}

      {foreground &&
        Array.from(foreground).map((fg, i) =>
          fg ? (
            <rect
              key={`fg${i}`}
              x={PAD + (i % cols) * CELL}
              y={PAD + Math.floor(i / cols) * CELL}
              width={CELL}
              height={CELL}
              className={styles.foreground}
            />
          ) : null,
        )}

      {!foreground &&
        Array.from({ length: cells }, (_, i) => (
          <g key={`m${i}`}>
            {sourceFull[i] ? <circle cx={cx(i) - 7} cy={cy(i) - 7} r={3.2} className={styles.sourceMark} /> : null}
            {sinkFull[i] ? <circle cx={cx(i) + 7} cy={cy(i) + 7} r={3.2} className={styles.sinkMark} /> : null}
          </g>
        ))}

      {/* Once the cut is drawn, the saturated neighbour flows would only repeat it. */}
      {!foreground && across.map(({ from, to, full }, k) => (
        <line
          key={`a${k}`}
          x1={cx(from)}
          y1={cy(from)}
          x2={(cx(from) + cx(to)) / 2 + (cx(to) - cx(from)) * 0.18}
          y2={(cy(from) + cy(to)) / 2 + (cy(to) - cy(from)) * 0.18}
          className={full ? styles.acrossFull : styles.across}
        />
      ))}

      {pathPoints.length > 0 && (
        <g className={styles.path}>
          <polyline points={pathPoints.map((p) => p.join(',')).join(' ')} />
          {/* s enters at the first cell's top-left corner, t leaves at the last cell's bottom-right. */}
          <circle cx={pathPoints[0]![0] - 9} cy={pathPoints[0]![1] - 9} r={7} className={styles.pathStart} />
          <text x={pathPoints[0]![0] - 9} y={pathPoints[0]![1] - 9} className={styles.pathLabel}>
            s
          </text>
          <circle cx={pathPoints.at(-1)![0] + 9} cy={pathPoints.at(-1)![1] + 9} r={7} className={styles.pathEnd} />
          <text x={pathPoints.at(-1)![0] + 9} y={pathPoints.at(-1)![1] + 9} className={styles.pathLabel}>
            t
          </text>
        </g>
      )}

      {boundary.length > 0 && <path d={boundary.join(' ')} className={styles.boundary} />}
    </svg>
  );
}

/** Brightness 0..9 to a grey between ink and paper. */
function shade(b: number): string {
  const l = 18 + (b / 9) * 74;
  return `hsl(220 9% ${l}%)`;
}
