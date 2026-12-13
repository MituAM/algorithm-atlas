import { FlowNetwork } from '../flow/FlowNetwork';
import { dinic, minCut, type MaxFlowOptions, type MaxFlowResult } from '../flow/maxflow';

/**
 * A grid of cells, each with a reward for being foreground (fg) and for being
 * background (bg), and a penalty for every pair of side-by-side cells that end
 * up on different sides.
 */
export interface GridInput {
  width: number;
  height: number;
  fg: readonly number[];
  bg: readonly number[];
  penalty: number;
}

export interface Segmentation {
  /** 1 for foreground cells. */
  foreground: Uint8Array;
  /** fg of the foreground + bg of the background − penalty × boundary length. */
  score: number;
  /** Number of neighbouring pairs split between the two sides. */
  boundary: number;
  net: FlowNetwork;
  s: number;
  t: number;
  flow: MaxFlowResult;
  sourceSide: Uint8Array;
}

/** Index pairs of horizontally and vertically adjacent cells. */
export function gridNeighbours(width: number, height: number): [number, number][] {
  const out: [number, number][] = [];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (x + 1 < width) out.push([i, i + 1]);
      if (y + 1 < height) out.push([i, i + width]);
    }
  return out;
}

export function segmentationScore(input: GridInput, foreground: ArrayLike<number>): { score: number; boundary: number } {
  let score = 0;
  for (let i = 0; i < input.fg.length; i++) score += foreground[i] ? input.fg[i]! : input.bg[i]!;
  let boundary = 0;
  for (const [i, j] of gridNeighbours(input.width, input.height)) if (foreground[i] !== foreground[j]) boundary++;
  return { score: score - input.penalty * boundary, boundary };
}

/**
 * Best foreground/background labelling by minimum cut.
 *
 *   s → cell  capacity fg(cell)   (paid if the cell ends up background)
 *   cell → t  capacity bg(cell)   (paid if the cell ends up foreground)
 *   cell ↔ neighbour, capacity penalty each way (paid once if they are split)
 *
 * With A the source side, the cut costs fg(B) + bg(A) + penalty × |boundary|,
 * which is Σ(fg + bg) minus the score of labelling A as foreground. So the
 * minimum cut is the best labelling. Node of cell i is i + 1.
 */
export function segmentGrid(input: GridInput, options: MaxFlowOptions = {}): Segmentation {
  const cells = input.width * input.height;
  if (input.fg.length !== cells || input.bg.length !== cells) throw new RangeError('fg and bg need one value per cell');
  const s = 0;
  const t = cells + 1;
  const net = new FlowNetwork(cells + 2);
  for (let i = 0; i < cells; i++) {
    if (input.fg[i]! > 0) net.addEdge(s, i + 1, input.fg[i]!);
    if (input.bg[i]! > 0) net.addEdge(i + 1, t, input.bg[i]!);
  }
  if (input.penalty > 0) {
    for (const [i, j] of gridNeighbours(input.width, input.height)) {
      net.addEdge(i + 1, j + 1, input.penalty);
      net.addEdge(j + 1, i + 1, input.penalty);
    }
  }

  const flow = dinic(net, s, t, options);
  const { sourceSide } = minCut(net, s);
  const foreground = Uint8Array.from({ length: cells }, (_, i) => sourceSide[i + 1]!);
  return { foreground, ...segmentationScore(input, foreground), net, s, t, flow, sourceSide };
}
