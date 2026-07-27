// Command journal (TODO item 11): chain-atomic execution and undo as
// byproducts of the action system rather than features bolted on. A mid-chain
// failure rolls back the steps already applied and rethrows.

import type { PlannedAction } from './types';

export interface WorldModel {
  /** Captured before apply; used to revert. */
  snapshot(step: PlannedAction): unknown;
  apply(step: PlannedAction): void;
  revert(step: PlannedAction, memento: unknown): void;
}

interface ChainRecord {
  offerId: string;
  steps: { step: PlannedAction; memento: unknown }[];
}

export class Journal {
  private done: ChainRecord[] = [];

  executeChain(offerId: string, steps: PlannedAction[], world: WorldModel): void {
    const applied: { step: PlannedAction; memento: unknown }[] = [];
    try {
      for (const step of steps) {
        const memento = world.snapshot(step);
        world.apply(step);
        applied.push({ step, memento });
      }
    } catch (err) {
      for (let i = applied.length - 1; i >= 0; i--) {
        world.revert(applied[i].step, applied[i].memento);
      }
      throw err;
    }
    this.done.push({ offerId, steps: applied });
  }

  /** Reverses the most recently executed chain atomically. Returns its offer id. */
  undoLast(world: WorldModel): string | null {
    const rec = this.done.pop();
    if (!rec) return null;
    for (let i = rec.steps.length - 1; i >= 0; i--) {
      world.revert(rec.steps[i].step, rec.steps[i].memento);
    }
    return rec.offerId;
  }

  get depth(): number {
    return this.done.length;
  }
}
