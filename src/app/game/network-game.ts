import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { GameEngine } from './game-engine.service';
import { GameMode } from './models';

@Component({
  selector: 'app-network-game',
  imports: [DecimalPipe],
  templateUrl: './network-game.html',
  styleUrl: './network-game.scss',
  providers: [GameEngine],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown)': 'onKey($event)',
    '(document:visibilitychange)': 'onVisibility()',
  },
})
export class NetworkGame {
  protected readonly engine = inject(GameEngine);
  protected readonly crewSlots = Array.from({ length: this.engine.maxCrews });

  start(mode: GameMode): void {
    this.engine.start(mode);
  }

  protected nodeRadius(tier: string): number {
    return tier === 'core' ? 11 : 8;
  }

  protected loadColor(load: number): string {
    if (load >= 75) return 'var(--danger)';
    if (load >= 45) return 'var(--warn)';
    return 'var(--ok)';
  }

  protected loadDash(load: number, r: number): string {
    const c = 2 * Math.PI * r;
    return `${(Math.min(load, 100) / 100) * c} ${c}`;
  }

  protected repairDash(progress: number): string {
    const c = 2 * Math.PI * 9;
    return `${progress * c} ${c}`;
  }

  protected healthColor(h: number): string {
    if (h < 30) return 'var(--danger)';
    if (h < 60) return 'var(--warn)';
    return 'var(--ok)';
  }

  protected onKey(e: KeyboardEvent): void {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') this.engine.togglePause();
  }

  protected onVisibility(): void {
    if (document.hidden) this.engine.pause();
  }
}
