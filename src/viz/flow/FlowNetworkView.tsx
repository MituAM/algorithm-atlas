import { useId, type ReactElement } from 'react';
import styles from './FlowNetworkView.module.css';

export interface DiagramNode {
  /** Short text drawn on the diagram. */
  label: string;
  /** Full name used in captions; defaults to the label. */
  name?: string;
  x: number;
  y: number;
  /** Where the label goes relative to the circle. */
  labelSide?: 'inside' | 'left' | 'right' | 'below';
  role?: 'source' | 'sink';
  /** Present in the network but not drawn (it has no edges). */
  hidden?: boolean;
}

export interface DiagramEdge {
  u: number;
  v: number;
  cap: number;
}

export interface FlowNetworkViewProps {
  nodes: readonly DiagramNode[];
  edges: readonly DiagramEdge[];
  width: number;
  height: number;
  mode: 'flow' | 'residual';
  /** Flow per edge; null draws the bare network. */
  flow?: Float64Array | null;
  /** BFS levels of the current phase; arcs that go one level deeper are emphasised. */
  levels?: Int32Array | null;
  /** Residual arcs of the augmenting path being shown (arc = 2e or 2e + 1). */
  path?: readonly number[] | null;
  /** 1 for nodes on the source side of the final cut. */
  sourceSide?: Uint8Array | null;
  /** Edges to draw as part of the answer (e.g. matched pairs). */
  highlight?: ReadonlySet<number>;
  /** Nodes to ring (e.g. a vertex cover). */
  marked?: ReadonlySet<number>;
  /** Show capacity / flow numbers on edges: all, none, or those passing a filter. */
  labels?: boolean | ((edge: number) => boolean);
  radius?: number;
  title: string;
}

const EPS = 1e-9;

/** Edge colourings; each has a CSS class and an arrowhead marker of the same name. */
const TONES = ['idle', 'partial', 'full', 'answer', 'residual', 'back', 'level', 'dim'] as const;
type Tone = (typeof TONES)[number];

export function formatCapacity(c: number): string {
  if (c === Infinity) return '∞';
  return Number.isInteger(c) ? String(c) : c.toFixed(1);
}

export function FlowNetworkView(props: FlowNetworkViewProps) {
  const { nodes, edges, width, height, mode, flow, levels, path, sourceSide, highlight, marked, title } = props;
  const r = props.radius ?? 15;
  const labelOption = props.labels ?? edges.length <= 40;
  const showLabel = (e: number) => (typeof labelOption === 'function' ? labelOption(e) : labelOption);
  const id = useId().replace(/:/g, '');
  const marker = (name: string) => `url(#${id}-${name})`;

  const f = (e: number) => flow?.[e] ?? 0;
  const pathArcs = new Set(path ?? []);
  const inLevelGraph = (from: number, to: number) =>
    levels ? levels[from]! >= 0 && levels[to] === levels[from]! + 1 : false;

  const arcs: ReactElement[] = [];
  const onTop: ReactElement[] = [];

  edges.forEach((edge, e) => {
    const a = nodes[edge.u]!;
    const b = nodes[edge.v]!;
    const fe = f(e);
    const spare = edge.cap - fe;

    if (mode === 'flow') {
      const tone: Tone = highlight?.has(e) ? 'answer' : fe <= EPS ? 'idle' : spare <= EPS ? 'full' : 'partial';
      const geom = straight(a, b, r);
      arcs.push(
        <g key={`e${e}`} className={styles[tone]}>
          <path d={geom.d} markerEnd={marker(tone)} />
          {showLabel(e) && (
            <text x={geom.mx} y={geom.my} className={styles.edgeLabel}>
              {formatCapacity(fe)}/{formatCapacity(edge.cap)}
            </text>
          )}
        </g>,
      );
    } else {
      if (spare > EPS) {
        const active = inLevelGraph(edge.u, edge.v);
        const tone: Tone = levels ? (active ? 'level' : 'dim') : 'residual';
        const geom = straight(a, b, r);
        arcs.push(
          <g key={`f${e}`} className={styles[tone]}>
            <path d={geom.d} markerEnd={marker(tone)} />
            {showLabel(e) && (
              <text x={geom.mx} y={geom.my} className={styles.edgeLabel}>
                {formatCapacity(spare)}
              </text>
            )}
          </g>,
        );
      }
      if (fe > EPS) {
        const active = inLevelGraph(edge.v, edge.u);
        const tone: Tone = levels && !active ? 'dim' : 'back';
        const geom = curved(b, a, r);
        arcs.push(
          <g key={`b${e}`} className={styles[tone]}>
            <path d={geom.d} markerEnd={marker(tone)} />
            {showLabel(e) && (
              <text x={geom.mx} y={geom.my} className={styles.edgeLabel}>
                {formatCapacity(fe)}
              </text>
            )}
          </g>,
        );
      }
    }

    for (const arc of [2 * e, 2 * e + 1]) {
      if (!pathArcs.has(arc)) continue;
      const geom = arc & 1 ? curved(b, a, r) : straight(a, b, r);
      onTop.push(
        <path key={`p${arc}`} d={geom.d} className={styles.path} markerEnd={marker('path')} />,
      );
    }
  });

  return (
    <svg
      className={styles.svg}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={title}
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        {[...TONES, 'path' as const].map((name) => (
          <marker
            key={name}
            id={`${id}-${name}`}
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            markerUnits="userSpaceOnUse"
            orient="auto-start-reverse"
          >
            <path d="M0,0 L10,5 L0,10 z" className={styles[`m_${name}`]} />
          </marker>
        ))}
      </defs>

      <g className={styles.edges}>{arcs}</g>
      <g>{onTop}</g>

      {nodes.map((n, v) => {
        if (n.hidden) return null;
        const side = sourceSide ? (sourceSide[v] ? styles.sSide : styles.tSide) : '';
        const role = n.role === 'source' ? styles.source : n.role === 'sink' ? styles.sink : '';
        const level = levels?.[v];
        return (
          <g key={v} className={`${styles.node} ${role} ${side}`}>
            {marked?.has(v) && <circle cx={n.x} cy={n.y} r={r + 5} className={styles.mark} />}
            <circle cx={n.x} cy={n.y} r={r} />
            <NodeLabel node={n} r={r} />
            {level !== undefined && level >= 0 && (
              <text x={n.x} y={n.y - r - 6} className={styles.levelBadge}>
                {level}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function NodeLabel({ node, r }: { node: DiagramNode; r: number }) {
  const side = node.labelSide ?? 'inside';
  if (side === 'inside') {
    return (
      <text x={node.x} y={node.y} className={styles.inside}>
        {node.label}
      </text>
    );
  }
  const dx = side === 'left' ? -(r + 6) : side === 'right' ? r + 6 : 0;
  const dy = side === 'below' ? r + 14 : 0;
  const anchor = side === 'left' ? 'end' : side === 'right' ? 'start' : 'middle';
  return (
    <text x={node.x + dx} y={node.y + dy} className={styles.outside} textAnchor={anchor}>
      {node.label}
    </text>
  );
}

type Point = { x: number; y: number };

/** Straight arrow from the rim of a to the rim of b. */
function straight(a: Point, b: Point, r: number) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const x1 = a.x + ux * r;
  const y1 = a.y + uy * r;
  const x2 = b.x - ux * (r + 1);
  const y2 = b.y - uy * (r + 1);
  return { d: `M${x1},${y1} L${x2},${y2}`, mx: (x1 + x2) / 2, my: (y1 + y2) / 2 };
}

/** Arrow from a to b bowed to one side, so it doesn't sit on the opposite arc. */
function curved(a: Point, b: Point, r: number) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const bow = Math.min(22, len * 0.18);
  const cx = (a.x + b.x) / 2 + nx * bow;
  const cy = (a.y + b.y) / 2 + ny * bow;
  const start = towards(a, { x: cx, y: cy }, r);
  const end = towards(b, { x: cx, y: cy }, r + 1);
  // The midpoint of a quadratic Bézier is halfway between the chord midpoint and the control point.
  return {
    d: `M${start.x},${start.y} Q${cx},${cy} ${end.x},${end.y}`,
    mx: ((start.x + end.x) / 2 + cx) / 2,
    my: ((start.y + end.y) / 2 + cy) / 2,
  };
}

function towards(from: Point, to: Point, distance: number): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: from.x + (dx / len) * distance, y: from.y + (dy / len) * distance };
}
