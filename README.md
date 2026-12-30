# NetOps Command 🛰️

A real-time **network operations game** built with **Angular 20**, inspired by my work on Telecom's UK networking programmes.

You're on shift in the Network Operations Centre (NOC). Traffic flows between 17 UK Points of Presence over 26 fibre links using live shortest-path routing. Fibre gets cut, DDoS floods hit the edge, and you have to keep the SLA green.

## Gameplay

| Action | How |
|---|---|
| **Route traffic** | Automatic. Packets re-run Dijkstra (SPF) at every hop, so they adapt to failures and load |
| **Repair fibre cuts** | Click a red ✂ link to send one of 2 field crews |
| **Block DDoS** | Click the red diamonds before they reach a PoP |
| **Scrub traffic** | Click an overloaded PoP to clear its load (has a cooldown) |
| **Pause** | `P` / `Esc` |

**Routing sandbox mode:** click two PoPs to see the shortest path, hop count, fibre distance and estimated latency. Cut links and watch the route reconverge.

## Engineering highlights

- **Angular 20**: standalone components, signals, `computed`, the new `@if` / `@for` / `@let` control flow
- **Zoneless change detection**: no zone.js. A `requestAnimationFrame` loop publishes state to signals once per frame
- **Heap-based Dijkstra** ([routing.ts](src/app/game/routing.ts)) with load-aware link weights, a simple form of traffic engineering
- **Pure SVG rendering**: every node, link and packet is data-bound
- **Unit tests** for the routing algorithm ([routing.spec.ts](src/app/game/routing.spec.ts))

## Project structure

```
src/app/
├── app.*                      Landing page (hero, how-to, tech, about)
└── game/
    ├── models.ts              Domain types (PoP, link, packet, threat…)
    ├── topology.ts            UK backbone data + latency constants
    ├── routing.ts             Dijkstra shortest path
    ├── game-engine.service.ts Simulation loop & game rules (signals)
    └── network-game.*         SVG map, HUD, overlays, side panel
```

## Run locally

```bash
npm install
npm start          # http://localhost:4200
npm test           # unit tests
npm run build      # production build in dist/
```

## Run in Docker

Multi-stage image: Node 22 builds the app, then `nginx:alpine` serves it (~75 MB). It includes SPA fallback, gzip, long-lived caching for hashed assets, security headers and a `/healthz` endpoint.

```bash
docker compose up -d --build     # http://localhost:8080
docker build --target test .     # run unit tests inside the container
docker compose logs -f
docker compose down
```

## CI/CD with GitHub Actions

| Workflow | Trigger | What it does |
|---|---|---|
| [`ci.yml`](.github/workflows/ci.yml) | push to `main`, PRs | **Build** (`npm ci` + production build) and **Unit tests** (Docker `test` stage, headless Chromium) run in parallel → **Docker image** build + container smoke test |
| [`deploy-pages.yml`](.github/workflows/deploy-pages.yml) | push to `main` | Builds and publishes to **GitHub Pages**, which is free hosting and needs no server |

**Turn on Pages once:** go to repo **Settings → Pages → Source: GitHub Actions**. The site will then be at `https://<user>.github.io/<repo>/`.

### Test the workflows locally (no GitHub needed)

[`act`](https://github.com/nektos/act) runs workflows in Docker containers that mimic GitHub's runners. The settings are in [`.actrc`](.actrc).

```bash
brew install act
act --list                                        # show jobs
act push -W .github/workflows/ci.yml              # full CI pipeline
act push -W .github/workflows/deploy-pages.yml   # Pages build (deploy job auto-skipped)
```

Steps that need GitHub's servers (artifact upload, Pages deploy) are skipped locally: step-level via the `ACT` env var, and job-level via the `"act": true` flag in [`.github/act/event.json`](.github/act/event.json).


---
*Fictional simulation for portfolio purposes. Not affiliated with Telecom.*
