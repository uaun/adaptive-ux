// DomView: the same world with no WebGL, no canvas, no GPU. Five elements in a
// row, CSS perspective for depth, hit-testing by the elements themselves. It
// cannot enter XR, and it is not a lesser test of the system: everything the
// prototype actually proves (prediction, the judge gate, the stack, delivery,
// acceptance as commit, chain-atomic undo, receipts) is core behavior that this
// view exercises identically.

import type { Modality, PlannedAction } from '../core/types';
import type { HostView } from './view';

export const BASE_COLOR = '#8a8f98';

export class DomView implements HostView {
  readonly kind = 'DOM fallback';
  readonly supportsXR = false;

  private root = document.createElement('div');
  private els = new Map<string, HTMLButtonElement>();
  private colors = new Map<string, string>();
  private ghostTargets = new Set<string>();
  private ghostColor = '#ffffff';
  private pickCb: ((id: string, modality: Modality) => void) | null = null;

  constructor(count = 5) {
    this.root.className = 'dom-stage';
    const row = document.createElement('div');
    row.className = 'dom-row';
    this.root.appendChild(row);

    for (let i = 0; i < count; i++) {
      const id = `cube-${i + 1}`;
      const el = document.createElement('button');
      el.className = 'dom-cube';
      el.type = 'button';
      el.dataset.id = id;
      el.setAttribute('aria-label', `Cube ${i + 1}`);
      el.style.setProperty('--face', BASE_COLOR);
      el.addEventListener('pointerdown', (e) => {
        this.pickCb?.(id, e.pointerType === 'touch' ? 'touch' : 'pointer');
      });
      row.appendChild(el);
      this.els.set(id, el);
      this.colors.set(id, BASE_COLOR);
    }
  }

  mount(container: HTMLElement): void {
    container.appendChild(this.root);
  }

  onPick(cb: (id: string, modality: Modality) => void): void {
    this.pickCb = cb;
  }
  onModeChange(): void {
    // No XR here; the mode never leaves flat.
  }

  start(onFrame: () => void, reducedMotion: boolean): void {
    this.root.classList.toggle('reduced', reducedMotion);
    const loop = (): void => {
      onFrame();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  size(): { w: number; h: number } {
    return { w: this.root.clientWidth, h: this.root.clientHeight };
  }

  siblingIds(): string[] {
    return [...this.els.keys()];
  }
  colorOf(id: string): string {
    return this.colors.get(id) ?? '';
  }
  snapshot(step: PlannedAction): unknown {
    return this.colorOf(step.targetId);
  }
  apply(step: PlannedAction): void {
    if (step.type === 'recolor') this.setColor(step.targetId, String(step.params.color));
  }
  revert(step: PlannedAction, memento: unknown): void {
    if (step.type === 'recolor') this.setColor(step.targetId, String(memento ?? BASE_COLOR));
  }

  setColor(id: string, color: string): void {
    const el = this.els.get(id);
    if (!el) return;
    el.style.setProperty('--face', color);
    this.colors.set(id, color);
  }

  setGhost(targetIds: string[], color: string): void {
    this.clearGhost();
    this.ghostColor = color;
    this.ghostTargets = new Set(targetIds);
    for (const id of this.ghostTargets) {
      const el = this.els.get(id);
      if (!el) continue;
      el.style.setProperty('--ghost', this.ghostColor);
      el.classList.add('ghost');
    }
  }
  clearGhost(): void {
    for (const id of this.ghostTargets) {
      this.els.get(id)?.classList.remove('ghost');
    }
    this.ghostTargets.clear();
  }
}
