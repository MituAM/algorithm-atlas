import { FlowNetwork } from '../flow/FlowNetwork';
import { dinic, minCut, type MaxFlowOptions, type MaxFlowResult } from '../flow/maxflow';

/** Current wins and the games still to be played between each pair of teams. */
export interface League {
  wins: readonly number[];
  /** Symmetric matrix; games[i][i] is ignored. */
  games: readonly (readonly number[])[];
}

export function remainingGames(league: League, team: number): number {
  return league.games[team]!.reduce((sum, g, j) => (j === team ? sum : sum + g), 0);
}

export interface EliminationNetwork {
  net: FlowNetwork;
  s: number;
  t: number;
  /** One node per pair of other teams with games left. */
  gameNodes: { a: number; b: number; node: number }[];
  teamNode: (team: number) => number;
  /** Games left among the other teams: the flow needed to avoid elimination. */
  needed: number;
}

/**
 * The network for "can team x still finish first (ties allowed)?". Assume x
 * wins all of its remaining games, reaching best = wins[x] + remaining(x).
 *
 *   s → game{a,b}   capacity games[a][b]   (those games must be decided)
 *   game → a, game → b   capacity ∞        (each one goes to a or b)
 *   a → t           capacity best − wins[a] (a may win at most this many more)
 */
export function eliminationNetwork(league: League, x: number): EliminationNetwork {
  const n = league.wins.length;
  const best = league.wins[x]! + remainingGames(league, x);
  const others = Array.from({ length: n }, (_, i) => i).filter((i) => i !== x);

  const pairs: [number, number][] = [];
  for (let i = 0; i < others.length; i++)
    for (let j = i + 1; j < others.length; j++) {
      const a = others[i]!;
      const b = others[j]!;
      if (league.games[a]![b]! > 0) pairs.push([a, b]);
    }

  // Node layout: s, game nodes, one node per team (x's node stays unused), t.
  const s = 0;
  const firstTeam = 1 + pairs.length;
  const teamNode = (team: number) => firstTeam + team;
  const t = firstTeam + n;
  const net = new FlowNetwork(t + 1);

  let needed = 0;
  const gameNodes = pairs.map(([a, b], k) => {
    const node = 1 + k;
    net.addEdge(s, node, league.games[a]![b]!);
    needed += league.games[a]![b]!;
    return { a, b, node };
  });
  gameNodes.forEach(({ a, b, node }) => {
    net.addEdge(node, teamNode(a), Infinity);
    net.addEdge(node, teamNode(b), Infinity);
  });
  for (const a of others) net.addEdge(teamNode(a), t, Math.max(0, best - league.wins[a]!));

  return { net, s, t, gameNodes, teamNode, needed };
}

export type Elimination =
  | { eliminated: false; best: number; network: EliminationNetwork; flow: MaxFlowResult; sourceSide: Uint8Array }
  | { eliminated: true; best: number; trivial: number }
  | {
      eliminated: true;
      best: number;
      trivial: null;
      /** Teams R whose games among themselves force one of them past `best`. */
      certificate: number[];
      network: EliminationNetwork;
      flow: MaxFlowResult;
      sourceSide: Uint8Array;
    };

/**
 * x is eliminated exactly when the maximum flow is less than the number of
 * games left among the other teams: those games can't all be assigned
 * without some team passing x's best total.
 */
export function checkElimination(league: League, x: number, options: MaxFlowOptions = {}): Elimination {
  const best = league.wins[x]! + remainingGames(league, x);
  const leader = league.wins.findIndex((w, i) => i !== x && w > best);
  if (leader !== -1) return { eliminated: true, best, trivial: leader };

  const network = eliminationNetwork(league, x);
  const flow = dinic(network.net, network.s, network.t, options);
  const { sourceSide } = minCut(network.net, network.s);
  if (flow.value >= network.needed) return { eliminated: false, best, network, flow, sourceSide };

  // The teams on the source side of the cut: together they must win more
  // games than they are allowed to.
  const certificate = league.wins
    .map((_, i) => i)
    .filter((i) => i !== x && sourceSide[network.teamNode(i)] === 1);
  return { eliminated: true, best, trivial: null, certificate, network, flow, sourceSide };
}

/** Wins the teams in `group` have now plus the games they still play among themselves. */
export function groupTotal(league: League, group: readonly number[]): { wins: number; games: number } {
  let wins = 0;
  let games = 0;
  group.forEach((a, i) => {
    wins += league.wins[a]!;
    for (const b of group.slice(i + 1)) games += league.games[a]![b]!;
  });
  return { wins, games };
}
