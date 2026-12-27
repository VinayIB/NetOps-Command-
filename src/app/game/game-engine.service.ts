import { Injectable, OnDestroy, computed, signal } from '@angular/core';
import {
  FloatText,
  GameMode,
  GamePhase,
  LinkStatus,
  LogEntry,
  LogLevel,
  NetLink,
  NetNode,
  NodeStatus,
  Packet,
  PacketKind,
  RouteInsight,
  Threat,
} from './models';
import { RouteResult, WeightedEdge, shortestPath } from './routing';
import { KM_PER_UNIT, LINKS, MS_PER_HOP, MS_PER_KM, NODES } from './topology';

const REPAIR_TIME = 3.5; // seconds
const MAX_CREWS = 2;
const SCRUB_COOLDOWN = 8; // seconds
const OUTAGE_TIME = 6; // seconds
const LEVEL_EVERY = 25; // seconds
const SPEED: Record<PacketKind, number> = { data: 85, voice: 125 };
const HS_KEY = 'netops-command.highscore';

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const pick = <T>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];
const fmtTime = (s: number) =>
  `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/**
 * Real-time simulation of a backbone network.
 *
 * Internal state is kept in plain mutable structures for speed and published
 * to Angular signals once per animation frame, so the view updates with
 * fine-grained, zoneless change detection.
 */
@Injectable()
export class GameEngine implements OnDestroy {
  readonly nodes: readonly NetNode[] = NODES;
  readonly links: readonly NetLink[] = LINKS;

  private readonly nodeById = new Map(NODES.map((n) => [n.id, n]));
  private readonly linkById = new Map(LINKS.map((l) => [l.id, l]));
  private readonly linkByPair = new Map(LINKS.map((l) => [pairKey(l.a, l.b), l]));

  // ---- mutable simulation state ----
  private ls: Record<string, LinkStatus> = {};
  private ns: Record<string, NodeStatus> = {};
  private pk: Packet[] = [];
  private th: Threat[] = [];
  private fl: FloatText[] = [];
  private nextId = 1;
  private spawnT = 0;
  private cutT = 0;
  private threatT = 0;
  private raf = 0;
  private last = 0;

  // ---- public, signal-based view state ----
  readonly phase = signal<GamePhase>('idle');
  readonly mode = signal<GameMode>('arcade');
  readonly packets = signal<Packet[]>([]);
  readonly threats = signal<Threat[]>([]);
  readonly floats = signal<FloatText[]>([]);
  readonly linkStatus = signal<Record<string, LinkStatus>>({});
  readonly nodeStatus = signal<Record<string, NodeStatus>>({});
  readonly events = signal<LogEntry[]>([]);

  readonly score = signal(0);
  readonly health = signal(100);
  readonly level = signal(1);
  readonly elapsed = signal(0);
  readonly delivered = signal(0);
  readonly dropped = signal(0);
  readonly blocked = signal(0);
  readonly repaired = signal(0);
  readonly crewsFree = signal(MAX_CREWS);
  readonly scrubCooldown = signal(0);
  readonly highScore = signal(this.loadHighScore());
  readonly newHighScore = signal(false);

  readonly maxCrews = MAX_CREWS;
  readonly scrubCooldownMax = SCRUB_COOLDOWN;

  readonly sla = computed(() => {
    const total = this.delivered() + this.dropped();
    return total === 0 ? 100 : (this.delivered() / total) * 100;
  });
  readonly timeLabel = computed(() => fmtTime(this.elapsed()));
  readonly activeCuts = computed(
    () => Object.values(this.linkStatus()).filter((s) => s.state !== 'up').length,
  );

  // ---- sandbox route inspector ----
  readonly routeSrc = signal<string | null>(null);
  readonly routeDst = signal<string | null>(null);
  readonly routeInsight = computed<RouteInsight | null>(() => {
    const src = this.routeSrc();
    const dst = this.routeDst();
    this.linkStatus(); // re-evaluate on topology change
    this.nodeStatus();
    if (!src || !dst) return null;
    const r = this.route(src, dst, false);
    if (!r) return { reachable: false, names: [], linkIds: new Set(), hops: 0, km: 0, ms: 0 };
    const km = r.cost * KM_PER_UNIT;
    return {
      reachable: true,
      names: r.path.map((id) => this.nodeById.get(id)!.name),
      linkIds: new Set(r.links),
      hops: r.links.length,
      km,
      ms: km * MS_PER_KM + r.links.length * MS_PER_HOP,
    };
  });

  constructor() {
    this.reset();
  }

  // ================= lifecycle / controls =================

  start(mode: GameMode): void {
    this.mode.set(mode);
    this.reset();
    this.phase.set('running');
    this.log(
      mode === 'arcade'
        ? 'Shift started. All PoPs nominal — keep the SLA green.'
        : 'Sandbox online. Click two PoPs to trace a route, click fibre to cut it.',
      'info',
    );
    this.publish();
    this.ensureLoop();
  }

  togglePause(): void {
    if (this.phase() === 'running') this.phase.set('paused');
    else if (this.phase() === 'paused') {
      this.last = performance.now();
      this.phase.set('running');
    }
  }

  pause(): void {
    if (this.phase() === 'running') this.phase.set('paused');
  }

  restoreAll(): void {
    for (const s of Object.values(this.ls)) {
      s.state = 'up';
      s.progress = 0;
    }
    this.crewsFree.set(MAX_CREWS);
    this.log('All fibre restored.', 'ok');
    this.publish();
  }

  ngOnDestroy(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
  }

  // ================= player actions =================

  clickThreat(id: number): void {
    if (this.phase() !== 'running') return;
    const i = this.th.findIndex((t) => t.id === id);
    if (i < 0) return;
    const [t] = this.th.splice(i, 1);
    this.blocked.update((v) => v + 1);
    this.addScore(25, t.x, t.y, 'block');
    this.publish();
  }

  clickLink(id: string): void {
    if (this.phase() !== 'running') return;
    const s = this.ls[id];
    const l = this.linkById.get(id)!;
    const name = this.linkName(l);

    if (this.mode() === 'sandbox') {
      s.state = s.state === 'up' ? 'cut' : 'up';
      s.progress = 0;
      this.log(s.state === 'cut' ? `Fibre cut: ${name}` : `Fibre restored: ${name}`, s.state === 'cut' ? 'warn' : 'ok');
      this.publish();
      return;
    }

    if (s.state !== 'cut') return;
    if (this.crewsFree() > 0) {
      s.state = 'repairing';
      s.progress = 0;
      this.crewsFree.update((c) => c - 1);
      this.log(`Field crew dispatched to ${name}`, 'info');
    } else {
      this.float(l.mx, l.my - 14, 'No crews free', 'warn');
    }
    this.publish();
  }

  clickNode(id: string): void {
    if (this.phase() !== 'running') return;

    if (this.mode() === 'sandbox') {
      const src = this.routeSrc();
      if (!src || this.routeDst()) {
        this.routeSrc.set(id);
        this.routeDst.set(null);
      } else if (id !== src) {
        this.routeDst.set(id);
      }
      return;
    }

    // Arcade: traffic scrubbing centre — dumps DDoS load from a PoP.
    const s = this.ns[id];
    const n = this.nodeById.get(id)!;
    if (s.downFor > 0) return;
    if (this.scrubCooldown() > 0) {
      this.float(n.x, n.y - 22, 'Scrubber recharging', 'warn');
    } else if (s.load < 10) {
      this.float(n.x, n.y - 22, 'Load nominal', 'info');
    } else {
      s.load = Math.max(0, s.load - 65);
      this.scrubCooldown.set(SCRUB_COOLDOWN);
      this.float(n.x, n.y - 22, 'SCRUBBED', 'ok');
      this.log(`Traffic scrubbed at ${n.name}`, 'ok');
    }
    this.publish();
  }

  // ================= simulation =================

  private ensureLoop(): void {
    if (this.raf || typeof requestAnimationFrame === 'undefined') return;
    this.last = performance.now();
    const loop = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0, (ts - this.last) / 1000));
      this.last = ts;
      if (this.phase() === 'running') this.tick(dt);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private reset(): void {
    this.ls = Object.fromEntries(LINKS.map((l) => [l.id, { state: 'up', progress: 0 }]));
    this.ns = Object.fromEntries(NODES.map((n) => [n.id, { load: 0, downFor: 0 }]));
    this.pk = [];
    this.th = [];
    this.fl = [];
    this.spawnT = 0.3;
    this.cutT = 6;
    this.threatT = 8;
    this.score.set(0);
    this.health.set(100);
    this.level.set(1);
    this.elapsed.set(0);
    this.delivered.set(0);
    this.dropped.set(0);
    this.blocked.set(0);
    this.repaired.set(0);
    this.crewsFree.set(MAX_CREWS);
    this.scrubCooldown.set(0);
    this.newHighScore.set(false);
    this.events.set([]);
    this.routeSrc.set(null);
    this.routeDst.set(null);
    this.publish();
  }

  private tick(dt: number): void {
    const arcade = this.mode() === 'arcade';
    const elapsed = this.elapsed() + dt;
    this.elapsed.set(elapsed);

    const level = arcade ? 1 + Math.floor(elapsed / LEVEL_EVERY) : 1;
    if (level !== this.level()) {
      this.level.set(level);
      this.log(`Traffic surge — level ${level}. Threat activity rising.`, 'warn');
    }

    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnPacket();
      this.spawnT = Math.max(0.14, 0.45 - level * 0.035) * (0.6 + Math.random() * 0.8);
    }

    if (arcade) {
      this.cutT -= dt;
      if (this.cutT <= 0) {
        this.cutRandomLink(level);
        this.cutT = Math.max(3.5, 13 - level * 1.4) * (0.7 + Math.random() * 0.6);
      }
      this.threatT -= dt;
      if (this.threatT <= 0) {
        const burst = level >= 6 ? 3 : level >= 3 ? 2 : 1;
        for (let i = 0; i < burst; i++) this.spawnThreat(level);
        this.threatT = Math.max(1.4, 6 - level * 0.6) * (0.7 + Math.random() * 0.6);
      }
      if (this.scrubCooldown() > 0) this.scrubCooldown.set(Math.max(0, this.scrubCooldown() - dt));
    }

    this.updateRepairs(dt);
    this.updateNodes(dt);
    this.updatePackets(dt);
    if (arcade) this.updateThreats(dt);
    this.updateFloats(dt);

    if (arcade && this.health() <= 0) this.gameOver();
    this.publish();
  }

  private spawnPacket(): void {
    const up = NODES.filter((n) => this.ns[n.id].downFor <= 0);
    if (up.length < 2) return;
    // Core PoPs originate and terminate more traffic.
    const pool = up.flatMap((n) => (n.tier === 'core' ? [n, n] : [n]));
    const src = pick(pool);
    let dst = pick(pool);
    while (dst.id === src.id) dst = pick(pool);
    const kind: PacketKind = Math.random() < 0.3 ? 'voice' : 'data';
    const r = this.route(src.id, dst.id, true);
    if (!r) {
      this.drop(kind, src.x, src.y);
      return;
    }
    this.pk.push({
      id: this.nextId++, kind, src: src.id, dst: dst.id,
      path: r.path, seg: 0, t: 0, x: src.x, y: src.y,
    });
  }

  private cutRandomLink(level: number): void {
    const maxCuts = 2 + Math.floor(level / 2);
    if (Object.values(this.ls).filter((s) => s.state !== 'up').length >= maxCuts) return;
    const candidates = LINKS.filter((l) => this.ls[l.id].state === 'up');
    if (!candidates.length) return;
    const l = pick(candidates);
    this.ls[l.id].state = 'cut';
    this.float(l.mx, l.my - 14, 'FIBRE CUT', 'alert');
    this.log(`Fibre cut: ${this.linkName(l)} — dispatch a crew`, 'alert');
  }

  private spawnThreat(level: number): void {
    const targets = NODES.filter((n) => this.ns[n.id].downFor <= 0);
    if (!targets.length) return;
    const coreTargets = targets.filter((n) => n.tier === 'core');
    const target = Math.random() < 0.7 && coreTargets.length ? pick(coreTargets) : pick(targets);
    let x: number, y: number;
    switch (Math.floor(Math.random() * 4)) {
      case 0: x = -20; y = Math.random() * 760; break;
      case 1: x = 620; y = Math.random() * 760; break;
      case 2: x = Math.random() * 600; y = -20; break;
      default: x = Math.random() * 600; y = 780;
    }
    this.th.push({
      id: this.nextId++, x, y, target: target.id,
      speed: 38 + level * 6 + Math.random() * 12,
    });
  }

  private updateRepairs(dt: number): void {
    for (const l of LINKS) {
      const s = this.ls[l.id];
      if (s.state !== 'repairing') continue;
      s.progress += dt / REPAIR_TIME;
      if (s.progress >= 1) {
        s.state = 'up';
        s.progress = 0;
        this.crewsFree.update((c) => c + 1);
        this.repaired.update((v) => v + 1);
        this.addScore(50, l.mx, l.my - 14, 'ok');
        this.log(`Fibre restored: ${this.linkName(l)}`, 'ok');
      }
    }
  }

  private updateNodes(dt: number): void {
    for (const n of NODES) {
      const s = this.ns[n.id];
      s.load = Math.max(0, s.load - 9 * dt);
      if (s.downFor > 0) {
        s.downFor -= dt;
        if (s.downFor <= 0) {
          s.downFor = 0;
          s.load = 30;
          this.log(`${n.name} PoP back online`, 'ok');
        }
      }
    }
  }

  private updatePackets(dt: number): void {
    const keep: Packet[] = [];
    for (const p of this.pk) {
      let alive = true;
      let remaining = dt * SPEED[p.kind];
      while (remaining > 0) {
        const a = p.path[p.seg];
        const b = p.path[p.seg + 1];
        const link = this.linkByPair.get(pairKey(a, b));
        if (!link || !this.usable(link)) {
          this.drop(p.kind, p.x, p.y);
          alive = false;
          break;
        }
        const left = (1 - p.t) * link.length;
        if (remaining < left) {
          p.t += remaining / link.length;
          remaining = 0;
          break;
        }
        // Arrived at the next hop.
        remaining -= left;
        p.t = 0;
        if (b === p.dst) {
          this.deliver(p.kind);
          alive = false;
          break;
        }
        const ns = this.ns[b];
        ns.load = Math.min(ns.load + 1.2, Math.max(ns.load, 90));
        // Hop-by-hop forwarding: re-run SPF from here, so traffic adapts live.
        const r = this.route(b, p.dst, true);
        if (!r) {
          this.drop(p.kind, p.x, p.y);
          alive = false;
          break;
        }
        p.path = r.path;
        p.seg = 0;
      }
      if (alive) {
        const na = this.nodeById.get(p.path[p.seg])!;
        const nb = this.nodeById.get(p.path[p.seg + 1])!;
        p.x = na.x + (nb.x - na.x) * p.t;
        p.y = na.y + (nb.y - na.y) * p.t;
        keep.push(p);
      }
    }
    this.pk = keep;
  }

  private updateThreats(dt: number): void {
    const keep: Threat[] = [];
    for (const t of this.th) {
      const n = this.nodeById.get(t.target)!;
      const dx = n.x - t.x;
      const dy = n.y - t.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 10) {
        this.threatHit(n);
        continue;
      }
      const step = Math.min(dist, t.speed * dt);
      t.x += (dx / dist) * step;
      t.y += (dy / dist) * step;
      keep.push(t);
    }
    this.th = keep;
  }

  private threatHit(n: NetNode): void {
    const s = this.ns[n.id];
    if (s.downFor > 0) return;
    s.load += 38;
    this.health.update((h) => h - 4);
    this.float(n.x, n.y - 22, 'DDoS HIT', 'alert');
    if (s.load >= 100) {
      s.load = 100;
      s.downFor = OUTAGE_TIME;
      this.health.update((h) => h - 8);
      this.log(`${n.name} PoP overloaded — OFFLINE`, 'alert');
    } else {
      this.log(`DDoS hit ${n.name} — load ${Math.round(s.load)}%. Click PoP to scrub.`, 'warn');
    }
  }

  private updateFloats(dt: number): void {
    for (const f of this.fl) {
      f.age += dt;
      f.y -= 18 * dt;
    }
    this.fl = this.fl.filter((f) => f.age < 1.3);
  }

  private gameOver(): void {
    this.health.set(0);
    this.phase.set('over');
    this.log('SLA breached. Shift over.', 'alert');
    if (this.score() > this.highScore()) {
      this.highScore.set(this.score());
      this.newHighScore.set(true);
      try {
        localStorage.setItem(HS_KEY, String(this.score()));
      } catch {
        /* storage unavailable */
      }
    }
  }

  // ================= helpers =================

  private usable(l: NetLink): boolean {
    return (
      this.ls[l.id].state === 'up' && this.ns[l.a].downFor <= 0 && this.ns[l.b].downFor <= 0
    );
  }

  /** SPF over currently-healthy links. With `useLoad`, busy PoPs cost more (traffic engineering). */
  private route(from: string, to: string, useLoad: boolean): RouteResult | null {
    const edges: WeightedEdge[] = [];
    for (const l of LINKS) {
      if (!this.usable(l)) continue;
      const w = useLoad
        ? l.length * (1 + (this.ns[l.a].load + this.ns[l.b].load) / 150)
        : l.length;
      edges.push({ id: l.id, a: l.a, b: l.b, w });
    }
    return shortestPath(edges, from, to);
  }

  private deliver(kind: PacketKind): void {
    this.delivered.update((v) => v + 1);
    if (this.mode() === 'arcade') {
      this.score.update((s) => s + (kind === 'voice' ? 8 : 5));
      this.health.update((h) => Math.min(100, h + 0.12));
    }
  }

  private drop(kind: PacketKind, x: number, y: number): void {
    this.dropped.update((v) => v + 1);
    this.float(x, y - 8, '✕', 'drop');
    if (this.mode() === 'arcade') this.health.update((h) => h - (kind === 'voice' ? 3.5 : 2.5));
  }

  private addScore(points: number, x: number, y: number, cls: string): void {
    if (this.mode() === 'arcade') this.score.update((s) => s + points);
    this.float(x, y, `+${points}`, cls);
  }

  private float(x: number, y: number, text: string, cls: string): void {
    this.fl.push({ id: this.nextId++, x, y, text, cls, age: 0 });
  }

  private log(text: string, level: LogLevel): void {
    this.events.update((list) =>
      [{ id: this.nextId++, time: fmtTime(this.elapsed()), text, level }, ...list].slice(0, 8),
    );
  }

  private linkName(l: NetLink): string {
    return `${this.nodeById.get(l.a)!.name} ⇄ ${this.nodeById.get(l.b)!.name}`;
  }

  private publish(): void {
    this.packets.set(this.pk.slice());
    this.threats.set(this.th.slice());
    this.floats.set(this.fl.slice());
    this.linkStatus.set({ ...this.ls });
    this.nodeStatus.set({ ...this.ns });
  }

  private loadHighScore(): number {
    try {
      return Number(localStorage.getItem(HS_KEY)) || 0;
    } catch {
      return 0;
    }
  }
}
