import { useMemo, useState } from 'react';
import {
  checkElimination,
  eliminationNetwork,
  groupTotal,
  remainingGames,
  type Elimination,
  type League,
} from '../../../algorithms/reductions/baseball';
import { FlowNetworkView, type DiagramNode } from '../../../viz/flow/FlowNetworkView';
import { FlowStepper } from '../../../viz/flow/FlowStepper';
import { ReductionLayout } from '../ReductionLayout';
import shared from '../shared.module.css';
import styles from './BaseballPage.module.css';

const TEAMS = [
  { code: 'BV', name: 'Brașov' },
  { code: 'CJ', name: 'Cluj' },
  { code: 'IS', name: 'Iași' },
  { code: 'TM', name: 'Timișoara' },
  { code: 'CT', name: 'Constanța' },
  { code: 'CR', name: 'Craiova' },
];

const DEFAULT_LEAGUE: League = {
  wins: [73, 73, 71, 70, 62],
  games: [
    [0, 4, 3, 3, 2],
    [4, 0, 0, 6, 2],
    [3, 0, 0, 1, 0],
    [3, 6, 1, 0, 5],
    [2, 2, 0, 5, 0],
  ],
};

const MIN_TEAMS = 3;
const MAX_GAMES = 9;
const WIDTH = 600;

function layout(league: League, x: number, gameNodes: { a: number; b: number; node: number }[]) {
  const n = league.wins.length;
  const rows = Math.max(gameNodes.length, n - 1, 2);
  const height = rows * 52 + 30;
  const y = (i: number, count: number) => height / 2 + (i - (count - 1) / 2) * 52;
  const nodes: DiagramNode[] = [{ label: 's', name: 's', x: 36, y: height / 2, role: 'source' }];
  gameNodes.forEach((g, i) =>
    nodes.push({
      label: `${TEAMS[g.a]!.code}·${TEAMS[g.b]!.code}`,
      name: `${TEAMS[g.a]!.name}–${TEAMS[g.b]!.name} games`,
      x: 210,
      y: y(i, gameNodes.length),
    }),
  );
  let row = 0;
  for (let team = 0; team < n; team++) {
    if (team === x) nodes.push({ label: '', x: 0, y: 0, hidden: true });
    else nodes.push({ label: TEAMS[team]!.code, name: TEAMS[team]!.name, x: 400, y: y(row++, n - 1) });
  }
  nodes.push({ label: 't', name: 't', x: WIDTH - 36, y: height / 2, role: 'sink' });
  return { nodes, height };
}

export function BaseballPage() {
  const [league, setLeague] = useState<League>(DEFAULT_LEAGUE);
  const [team, setTeam] = useState(2);
  const n = league.wins.length;
  const x = Math.min(team, n - 1);

  const statuses = useMemo(() => league.wins.map((_, i) => checkElimination(league, i)), [league]);
  const analysis = useMemo(() => checkElimination(league, x, { trace: true, traceLevels: true }), [league, x]);

  const setWins = (i: number, w: number) =>
    setLeague({ ...league, wins: league.wins.map((v, j) => (j === i ? clamp(w, 0, 162) : v)) });
  const setGames = (i: number, j: number, g: number) => {
    const games = league.games.map((row) => row.slice());
    games[i]![j] = games[j]![i] = clamp(g, 0, MAX_GAMES);
    setLeague({ ...league, games });
  };
  const removeTeam = (i: number) => {
    setLeague({
      wins: league.wins.filter((_, j) => j !== i),
      games: league.games.filter((_, j) => j !== i).map((row) => row.filter((_, k) => k !== i)),
    });
    if (x >= i && x > 0) setTeam(x - 1);
  };
  const addTeam = () =>
    setLeague({
      wins: [...league.wins, Math.min(...league.wins)],
      games: [...league.games.map((row) => [...row, 2]), [...league.games.map(() => 2), 0]],
    });

  return (
    <ReductionLayout
      title="Baseball elimination"
      tagline="Halfway through the season, which teams can no longer finish first, whatever happens in the games still to be played?"
      problem={
        <>
          <p>
            Each team has a number of wins so far and a schedule of games left against the other teams. A team is{' '}
            <b>eliminated</b> if there is no way the remaining games can turn out that leaves it with at least as many
            wins as everyone else.
          </p>
          <p>
            Sometimes this is plain arithmetic: a team that can reach at most 70 wins is out if someone already has
            71. The interesting case is when that check passes but the team is out anyway, because the teams above it
            still play each other: those games produce wins that must go <i>somewhere</i>. Trying every outcome takes
            2<sup>games</sup> cases; a flow network answers the question for one team with a single maximum flow.
          </p>
        </>
      }
      model={<BaseballModel />}
      solve={
        <div className={`${shared.solve} ${shared.solveWide}`}>
          <div className={shared.inputColumn}>
            <div className={shared.presets}>
              <button
                type="button"
                onClick={() => {
                  setLeague(DEFAULT_LEAGUE);
                  setTeam(2);
                }}
              >
                Reset
              </button>
              <button type="button" disabled={n >= TEAMS.length} onClick={addTeam}>
                + team
              </button>
            </div>
            <p className={shared.hint}>
              Edit wins and the games left between each pair. Pick a team to see its network.
            </p>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <caption className="visually-hidden">Standings and remaining games</caption>
                <thead>
                  <tr>
                    <th />
                    <th>Wins</th>
                    {league.wins.map((_, j) => (
                      <th key={j} title={`Games left against ${TEAMS[j]!.name}`}>
                        v {TEAMS[j]!.code}
                      </th>
                    ))}
                    <th>Left</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {league.wins.map((w, i) => (
                    <tr key={i} className={i === x ? styles.selected : undefined}>
                      <th scope="row">
                        <label className={styles.pick}>
                          <input type="radio" name="team" checked={i === x} onChange={() => setTeam(i)} />
                          {TEAMS[i]!.name}
                        </label>
                      </th>
                      <td>
                        <input
                          className={styles.number}
                          type="number"
                          min={0}
                          value={w}
                          onChange={(e) => setWins(i, Number(e.target.value))}
                          aria-label={`Wins of ${TEAMS[i]!.name}`}
                        />
                      </td>
                      {league.wins.map((_, j) => (
                        <td key={j}>
                          {i === j ? (
                            <span className={styles.diag}>–</span>
                          ) : (
                            <input
                              className={styles.number}
                              type="number"
                              min={0}
                              max={MAX_GAMES}
                              value={league.games[i]![j]}
                              onChange={(e) => setGames(i, j, Number(e.target.value))}
                              aria-label={`Games left between ${TEAMS[i]!.name} and ${TEAMS[j]!.name}`}
                            />
                          )}
                        </td>
                      ))}
                      <td className={styles.num}>{remainingGames(league, i)}</td>
                      <td>
                        <Status status={statuses[i]!} />
                      </td>
                      <td>
                        {n > MIN_TEAMS && (
                          <button
                            type="button"
                            className={styles.remove}
                            onClick={() => removeTeam(i)}
                            aria-label={`Remove ${TEAMS[i]!.name}`}
                          >
                            ×
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Verdict league={league} x={x} analysis={analysis} />
          </div>
          <TeamNetwork league={league} x={x} analysis={analysis} />
        </div>
      }
      correctness={
        <>
          <p>
            Fix team x and assume it wins all its remaining games, reaching B = w<sub>x</sub> + r<sub>x</sub> (winning
            more can only help x). Let G be the number of games left among the other teams.
          </p>
          <ol>
            <li>
              <b>A good outcome gives a flow of value G.</b> If the games can be decided so that no team passes B, send
              each game&apos;s unit from s through its game node to the team that wins it. Every game edge is full, and
              team i receives its extra wins, at most B − w<sub>i</sub>, which is its edge&apos;s capacity.
            </li>
            <li>
              <b>A flow of value G gives a good outcome.</b> Capacities are integers, so a maximum flow can be taken
              integral. Each unit leaving a game node names that game&apos;s winner; team i collects at most B −
              w<sub>i</sub> wins, so nobody ends above B.
            </li>
            <li>
              <b>So x is eliminated exactly when the maximum flow is less than G.</b>
            </li>
          </ol>
          <p>
            <b>The certificate.</b> When x is out, let R be the teams on the source side of the minimum cut. The ∞
            edges force every game between two teams of R onto the source side too, and the cut&apos;s capacity is less
            than G. Working through which edges cross gives g(R) &gt; Σ<sub>i∈R</sub>(B − w<sub>i</sub>), that is,
            (w(R) + g(R)) / |R| &gt; B: the teams in R will win more games on average than x can reach, so one of them
            must finish above x. This is the sentence printed under the standings.
          </p>
        </>
      }
      complexity={
        <>
          <p>
            For n teams the network for one team has up to <b>(n−1)(n−2)/2 game nodes</b>, n − 1 team nodes and two
            terminals, so <b>O(n²) nodes and O(n²) edges</b>; the flow value is at most G, the number of games left.
          </p>
          <ul>
            <li>
              Dinic: O(V²E) = <b>O(n⁶)</b> per team in the worst case, polynomial in the number of teams and
              independent of how many games are left.
            </li>
            <li>
              Checking every team, as the status column does, takes n maximum flows. Brute force over outcomes would
              need up to Π(g<sub>ij</sub> + 1) cases.
            </li>
          </ul>
        </>
      }
    />
  );
}

function Status({ status }: { status: Elimination }) {
  if (!status.eliminated) return <span className={styles.alive}>in contention</span>;
  if (status.trivial !== null) {
    return <span className={styles.out}>out (behind {TEAMS[status.trivial]!.code})</span>;
  }
  return (
    <span className={styles.out} title={`Certificate: ${status.certificate.map((i) => TEAMS[i]!.name).join(', ')}`}>
      out (by flow)
    </span>
  );
}

function Verdict({ league, x, analysis }: { league: League; x: number; analysis: Elimination }) {
  const name = TEAMS[x]!.name;
  if (!analysis.eliminated) {
    return (
      <div className={shared.answer}>
        <div className={styles.verdictAlive}>{name} can still finish first.</div>
        <p>
          The flow routes all {analysis.network.needed} remaining games among the other teams without anyone passing{' '}
          {analysis.best} wins, {name}&apos;s best possible total.
        </p>
      </div>
    );
  }
  if (analysis.trivial !== null) {
    return (
      <div className={shared.answer}>
        <div className={styles.verdictOut}>{name} is eliminated.</div>
        <p>
          Plain arithmetic: {name} can reach at most {analysis.best} wins, and {TEAMS[analysis.trivial]!.name} already
          has {league.wins[analysis.trivial]}. No network needed.
        </p>
      </div>
    );
  }
  const group = analysis.certificate;
  const { wins, games } = groupTotal(league, group);
  const names = group.map((i) => TEAMS[i]!.name);
  return (
    <div className={shared.answer}>
      <div className={styles.verdictOut}>{name} is eliminated.</div>
      <p>
        Nobody is out of reach on wins alone, but {listNames(names)} have {wins} wins between them and still play{' '}
        {games} games against each other. That makes {wins + games} wins shared by {group.length} teams, an average of{' '}
        {((wins + games) / group.length).toFixed(1)}, so one of them must end above {name}&apos;s best of{' '}
        {analysis.best}.
      </p>
      <p className={styles.small}>
        Maximum flow {analysis.flow.value} &lt; {analysis.network.needed} games to assign.
      </p>
    </div>
  );
}

function TeamNetwork({ league, x, analysis }: { league: League; x: number; analysis: Elimination }) {
  if (analysis.eliminated && analysis.trivial !== null) {
    // Still draw the network shape so the page doesn't jump, but nothing to solve.
    const network = eliminationNetwork(league, x);
    const { nodes, height } = layout(league, x, network.gameNodes);
    const edges = network.net.capacity.map((cap, e) => ({ u: network.net.from(2 * e), v: network.net.to[2 * e]!, cap }));
    return (
      <div className={styles.trivial}>
        <p>
          {TEAMS[x]!.name} is out on wins alone, so there is nothing to solve. Some team edges below have capacity 0.
        </p>
        <FlowNetworkView
          nodes={nodes}
          edges={edges}
          width={WIDTH}
          height={height}
          mode="residual"
          radius={21}
          labels={(e) => edges[e]!.cap !== Infinity}
          title={`Elimination network for ${TEAMS[x]!.name}`}
        />
      </div>
    );
  }
  const { network, flow, sourceSide } = analysis;
  const { nodes, height } = layout(league, x, network.gameNodes);
  const certificate = analysis.eliminated ? new Set(analysis.certificate.map(network.teamNode)) : undefined;
  return (
    <FlowStepper
      net={network.net}
      result={flow}
      sink={network.t}
      sourceSide={sourceSide}
      nodes={nodes}
      width={WIDTH}
      height={height}
      title={`Elimination network for ${TEAMS[x]!.name}`}
      marked={certificate}
      labels={(e) => network.net.capacity[e] !== Infinity}
      radius={21}
      doneNote={
        analysis.eliminated ? (
          <p>
            Some games could not be assigned (s-edges not full). The ringed teams are the source side of the cut:
            the group in the certificate on the left.
          </p>
        ) : (
          <p>Every game edge from s is full: each game has a winner, and no team edge into t is over capacity.</p>
        )
      }
    />
  );
}

function BaseballModel() {
  const league: League = {
    wins: [5, 5, 5, 3],
    games: [
      [0, 2, 1, 1],
      [2, 0, 1, 1],
      [1, 1, 0, 1],
      [1, 1, 1, 0],
    ],
  };
  const network = eliminationNetwork(league, 3);
  const { nodes, height } = layout(league, 3, network.gameNodes);
  const edges = network.net.capacity.map((cap, e) => ({ u: network.net.from(2 * e), v: network.net.to[2 * e]!, cap }));
  return (
    <>
      <p>To test team x, assume it wins every game it has left, reaching B wins. Then build:</p>
      <ul>
        <li>
          a <b>game node</b> for each pair of other teams with games left, and an edge <b>s → game</b> with capacity
          the number of those games;
        </li>
        <li>
          edges <b>game → each of its two teams</b> with capacity ∞: every game&apos;s win goes to one of them;
        </li>
        <li>
          an edge <b>team i → t</b> with capacity B − w<sub>i</sub>, the most extra wins i can collect without passing
          x.
        </li>
      </ul>
      <p>x survives exactly when a flow can fill every s-edge, i.e. when the maximum flow equals the games left.</p>
      <figure className={shared.figure}>
        <FlowNetworkView
          nodes={nodes}
          edges={edges}
          width={WIDTH}
          height={height}
          mode="residual"
          radius={21}
          labels={(e) => edges[e]!.cap !== Infinity}
          title="Elimination network for one team in a four-team league"
        />
        <figcaption>
          Testing Timișoara in a four-team league: it has 3 wins and 3 games left, so B = 6. The other three have 5
          wins each and still play 4 games among themselves.
        </figcaption>
      </figure>
    </>
  );
}

function listNames(names: string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

function clamp(v: number, lo: number, hi: number): number {
  return Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : lo;
}
