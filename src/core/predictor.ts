// GoalModel interface plus the v0 scripted predictor (TODO item 4): the honest
// fallback that exercises the whole pipeline while data accumulates. Shaped so
// a trained model (ONNX in a Worker) can replace ScriptedPredictor later
// without touching the engine.

import type { ActionEvent, Goal } from './types';

export interface WorldView {
  siblingIds(): string[];
  colorOf(id: string): string;
}

export interface GoalModel {
  observe(action: ActionEvent, world: WorldView): Goal | null;
}

let goalSeq = 0;

/**
 * A streak of recolor actions with the same color across distinct siblings
 * predicts completion over the rest. Confidence = siblings already in that
 * color / total siblings.
 */
export class ScriptedPredictor implements GoalModel {
  observe(action: ActionEvent, world: WorldView): Goal | null {
    if (action.type !== 'recolor') return null;
    const color = String(action.params.color ?? '');
    if (!color) return null;

    const ids = world.siblingIds();
    if (ids.length === 0) return null;

    const done = ids.filter((id) => world.colorOf(id) === color);
    const remaining = ids.filter((id) => world.colorOf(id) !== color);
    if (remaining.length === 0) return null;

    return {
      id: `goal-${++goalSeq}`,
      label: `Recolor the remaining ${remaining.length} to ${color}`,
      remaining: remaining.map((id) => ({ type: 'recolor' as const, targetId: id, params: { color } })),
      confidence: done.length / ids.length,
      destructive: false,
    };
  }
}
