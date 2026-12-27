import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  viewChild,
} from '@angular/core';
import { NetworkGame } from './game/network-game';
import { GameMode } from './game/models';

@Component({
  selector: 'app-root',
  imports: [NetworkGame],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  private readonly game = viewChild.required(NetworkGame);
  private readonly playSection = viewChild.required<ElementRef<HTMLElement>>('play');

  protected readonly year = new Date().getFullYear();

  protected readonly howTo = [
    { icon: '📡', title: 'Route traffic', text: 'Data and voice packets travel between PoPs on the shortest healthy path, re-computed at every hop.' },
    { icon: '✂️', title: 'Repair fibre cuts', text: 'Cut links flash red. Click to dispatch one of two field crews — choose wisely when cuts stack up.' },
    { icon: '🛡️', title: 'Block DDoS floods', text: 'Red diamonds converge on PoPs from the internet edge. Click them before they overload a node.' },
    { icon: '🧹', title: 'Scrub hot PoPs', text: 'Click an overloaded PoP to divert traffic through the scrubbing centre. It needs time to recharge.' },
  ];

  protected readonly tech = [
    { title: 'Angular 20 · Signals', text: 'Standalone components, signal-based state, computed values and the new @if / @for / @let control flow.' },
    { title: 'Zoneless change detection', text: 'No zone.js. A requestAnimationFrame loop publishes state to signals once per frame — 60 fps with OnPush.' },
    { title: 'Dijkstra / SPF routing', text: 'Heap-based shortest path, the same idea behind OSPF & IS-IS. Load-aware weights give simple traffic engineering.' },
    { title: 'Pure SVG rendering', text: 'Scalable, accessible vector map; every node, link and packet is data-bound — no canvas or game engine.' },
    { title: 'Domain-driven model', text: 'PoPs, fibre links, field crews and scrubbing centres mirror real network operations concepts.' },
    { title: 'Unit tested', text: 'Routing algorithm covered by Jasmine specs: reconvergence, partitions and bidirectional links.' },
  ];

  constructor() {
    // Deep links: ?play=arcade or ?play=sandbox start the game straight away.
    afterNextRender(() => {
      const play = new URLSearchParams(location.search).get('play');
      if (play === 'arcade' || play === 'sandbox') this.launch(play);
    });
  }

  protected launch(mode: GameMode): void {
    this.playSection().nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
    this.game().start(mode);
  }
}
