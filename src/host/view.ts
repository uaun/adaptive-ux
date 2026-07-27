// The view is a port, the same way input is. The core never learns what
// hardware produced an action; it also never learns what draws. Two
// implementations satisfy this: WebglView (three.js, and the only one that can
// enter XR) and DomView (no WebGL at all).

import type { Modality, PlannedAction } from '../core/types';
import type { WorldModel } from '../core/journal';
import type { WorldView } from '../core/predictor';

export interface HostView extends WorldModel, WorldView {
  /** Short label for the boot readout, e.g. "WebGL2" or "DOM fallback". */
  readonly kind: string;
  /** Can this view ever present immersive XR? */
  readonly supportsXR: boolean;
  mount(container: HTMLElement): void;
  setColor(id: string, color: string): void;
  setGhost(targetIds: string[], color: string): void;
  clearGhost(): void;
  /** The view reports interactable ids; hit-testing is its own business. */
  onPick(cb: (id: string, modality: Modality) => void): void;
  onModeChange(cb: (mode: 'flat' | 'xr') => void): void;
  /** Begins the draw loop. onFrame fires once per drawn frame. */
  start(onFrame: () => void, reducedMotion: boolean): void;
  /** Rendered pixel size on screen, for the boot readout. */
  size(): { w: number; h: number };
}

export type { PlannedAction };
