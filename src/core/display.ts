// v0 heuristic Adaptive Display policy (TODO items 3 and 6): deliver on the
// highest available rung at or below the salience target; otherwise suppress
// with a receipted reason. Absence never promotes upward; silence beats
// shouting. The closed loop is staged: this policy stays fixed while telemetry
// accumulates for the later learner.

import type { DeliveryPlan, Resolution } from './types';

export function planDelivery(res: Resolution, salienceTarget: number): DeliveryPlan {
  const candidates = res.allowed.filter((ch) => ch.rank <= salienceTarget);
  if (candidates.length === 0) {
    return {
      outcome: 'suppressed',
      salienceTarget,
      reason: 'no channel available at or below the salience target',
    };
  }
  const chosen = candidates.reduce((a, b) => (b.rank > a.rank ? b : a));
  return { outcome: 'delivered', channel: chosen.id, salienceTarget };
}
