# Algorithm Atlas

Graph algorithms running on the real road network of Bucharest: shortest paths, minimum spanning trees,
max-flow/min-cut, divide and conquer and dynamic programming, each animated step by step, explained, and tested
against brute force.

**Live demo: [atlas.algotricks.com](https://atlas.algotricks.com)**

[![CI](https://github.com/MituAM/algorithm-atlas/actions/workflows/ci.yml/badge.svg)](https://github.com/MituAM/algorithm-atlas/actions/workflows/ci.yml)

![Bidirectional Dijkstra searching from Gara de Nord and from Titan at the same time](public/og.jpg)

## What's inside

**Route planner** — one map of Bucharest (20,105 intersections, 41,444 directed road segments), five modules:

| Module | Algorithms | Cost |
| --- | --- | --- |
| Shortest paths | Dijkstra, A* (straight-line heuristic), bidirectional Dijkstra; animated frontier, play/pause/step/speed | O((n + m) log n) |
| Network design | Kruskal with union-find, Prim; metro stations linked in straight lines or along streets | O(m log m), O(m log n) |
| Resilience | Dinic max-flow on lane-based road capacities between two zones; min cut highlighted; Edmonds–Karp for comparison | O(n² m) |
| Closest pair | Divide and conquer with the strip check, against brute force | O(n log n) vs O(n²) |
| Budget routing | DP over (budget, node): fastest route under an (invented) congestion charge; DP table and time-vs-budget curve | O(B (m + n log n)), pseudo-polynomial |

**Reductions gallery** — four problems turned into flow networks, each on a page with the same outline:
problem → network → editable example solved step by step (residual graph, level graph, augmenting paths) →
correctness argument → complexity.

- Bipartite matching (max-flow, with König's vertex cover read off the cut)
- Project selection (maximum-weight closure via min cut)
- Baseball elimination (max-flow, with the certificate group when a team is out)
- Image segmentation (min cut on a grid you paint)

**Lab** — pick a pair of algorithms, run both on inputs that double in size, and compare the measured log-log
slopes with the predicted O(·). Closest pair, bipartite matching (Edmonds–Karp vs Dinic), grid shortest paths
(Dijkstra vs A*) and MST (Kruskal vs Prim).

## Architecture

```
scripts/            Data pipeline: OSM download (Overpass) and graph builder
public/data/        bucharest.graph.bin (365 KB brotli), stops.json
src/
  algorithms/       Framework-free TypeScript. Each algorithm returns its result plus a trace.
    graph/          CSR graph, indexed binary heap, Tarjan SCC, undirected view
    shortest-path/  Dijkstra, A*, bidirectional Dijkstra, shortest-path tree
    mst/            Kruskal, Prim, union-find
    flow/           Residual network, Dinic, Edmonds–Karp, min cut
    geometry/       Closest pair (divide and conquer, brute force)
    dp/             Budget-constrained shortest path
    reductions/     Matching, project selection, baseball elimination, segmentation
  data/             Binary graph format, road model (speeds, capacities), congestion charge
  workers/          Planner and Lab Web Workers, typed RPC over postMessage
  viz/              Rendering only, driven by traces: WebGL map layer, SVG flow diagrams, charts, player
  lab/              Benchmark definitions, timing, curve fitting
  pages/            Home, planner modules, gallery pages, Lab
e2e/                Playwright smoke tests against the production build
deploy/             nginx config, installer, deploy script
```

A few decisions worth knowing about:

- **Traces, not callbacks.** Algorithms don't know they are being drawn. They return what they did (settled
  nodes, augmenting paths, recursion events) and the visualisations replay that. For city-scale runs the trace is
  a typed array, so a search that settles 16,000 nodes costs a few hundred kilobytes, not 16,000 objects.
- **Workers for anything city-sized.** Graph searches, flows, the DP table and benchmarks run off the main thread;
  the page never blocks. Gallery examples are tiny and solve on the main thread in microseconds.
- **A custom WebGL layer for the map.** Every explored road piece is one instance in a single draw call, tagged
  with the step at which it appears (and optionally disappears). Animating means changing one uniform per frame,
  so scrubbing through 40,000 edges is free.
- **Compact data.** The graph ships as one binary file in CSR layout (edges grouped by source), which is exactly
  what the algorithms consume; road geometry is stored once per segment and shared by both directions.

## Data and licences

- **Road network and metro stations:** © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright),
  available under the [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/). The files in
  `public/data/` are a derived database and are distributed under the ODbL.
- **Map tiles:** [OpenFreeMap](https://openfreemap.org) (OpenMapTiles schema, OSM data). Free, no key; attribution
  is shown on the map.
- **Modelling assumptions** (see `src/data/roadModel.ts` and `src/data/congestion.ts`):
  - Speeds come from `maxspeed` tags, otherwise Romanian urban defaults per road class.
  - Capacities are lanes × a rough per-lane flow for the road class (1,900 vehicles/hour on a motorway down to 300
    on a living street).
  - The congestion charge is invented: inside 2.2 km of Piața Universității, trunk, primary and secondary roads
    cost one credit per 100 m. Bucharest has no such scheme.
- **Code:** MIT, see [LICENSE](LICENSE).

The pipeline keeps car-accessible roads inside the municipal boundary, splits ways at junctions, keeps the largest
strongly connected component (so every intersection can reach every other one), and simplifies road shapes with
Douglas–Peucker.

## Running locally

Requires Node 22 or newer.

```sh
npm install
npm run dev          # http://localhost:5173
```

Other scripts:

```sh
npm test             # unit and property-based tests (Vitest + fast-check)
npm run e2e          # builds, serves the production bundle and runs Playwright smoke tests
npm run lint
npm run typecheck
npm run data:fetch   # download fresh OSM data into scripts/.cache (needs network)
npm run data:build   # rebuild public/data/ from the cache
```

The first `npm run e2e` needs a browser: `npx playwright install chromium`.

## Testing

- **Property-based tests against brute force** for every algorithm on random small inputs: shortest paths vs
  Bellman–Ford, MST vs enumerating spanning forests, max-flow vs every s–t cut, closest pair vs all pairs, the
  budget DP vs every simple path, and each reduction vs exhaustive search (subsets, game outcomes, labellings).
  Plus invariants: A* never reopens a node with a consistent heuristic, every closest-pair strip point is compared
  with at most 7 others, König's cover has the matching's size, the min cut is saturated.
- **Browser smoke tests** (Playwright) for every page on desktop and a phone viewport, against the production
  build, failing on any console error.
- CI runs lint, typecheck, unit tests and the smoke tests on every push.

## Performance and accessibility

Lighthouse (mobile, simulated slow 4G) on the landing page: performance 93–96, accessibility 100, best practices
100, SEO 100. The map library loads only with the route planner.

One finding from getting there: on Windows the system UI font is a variable font, and each font weight a page
uses has to be instantiated on first use. Five weights plus a variable monospace font cost about 400 ms of
main-thread time on first load; the app now uses two weights and a non-variable monospace stack.

## Building and deploying

```sh
npm run build        # outputs dist/
```

`dist/` is a static site: upload it anywhere that can serve files and fall back to `index.html` for unknown
paths (the app uses client-side routes).

**Hosting under a subdirectory.** The base path is set at build time:

```sh
VITE_BASE=/atlas/ npm run build     # for https://example.com/atlas/
```

(On Git Bash for Windows, prefix with `MSYS_NO_PATHCONV=1` so the path isn't rewritten.)

**The live site** runs on a Debian server with nginx, exposed through a Cloudflare Tunnel:

1. `deploy/deploy.sh <ssh-host>` builds the site and copies it, the nginx config and the installer to the server.
2. On the server, as root: `bash ~/algorithm-atlas-deploy/install.sh`. It installs the site as a new release
   under `/var/www/algorithm-atlas/releases/`, switches the `current` symlink atomically, installs the nginx site
   (listening on `127.0.0.1:8081`) and reloads nginx. The last three releases are kept; rolling back is
   re-pointing `current`.
3. Once, in the tunnel's `config.yml`, route the hostname to nginx (above the catch-all rule):
   ```yaml
   - hostname: atlas.algotricks.com
     service: http://127.0.0.1:8081
   ```
   then `cloudflared tunnel route dns <tunnel-name> atlas.algotricks.com` and restart `cloudflared`.

The nginx config (`deploy/nginx/`) sets immutable caching for hashed assets, a one-day edge cache for the graph
data, a 60-second edge cache for the HTML shell, gzip for the binary graph, the module MIME type for MapLibre's
`.mjs` worker, and a strict Content-Security-Policy that allows only this origin and OpenFreeMap.
