# NetOps Command 🛰️

A real-time **network operations game** built with **Angular 20**, inspired by my work on BT's UK networking programmes.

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

---
*Fictional simulation for portfolio purposes. Not affiliated with BT.*
