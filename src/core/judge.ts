// v0 rules judge (TODO item 5): pure, local, latency-free. Approves when the
// predictor's evidence clears the threshold, raised for destructive chains.
// Confidence also sets the salience target the display may spend, which is how
// the user gets calibration without ever seeing a confidence number.

import type { Goal } from './types';

export interface Verdict {
  approved: boolean;
  confidence: number;
  threshold: number;
  salienceTarget: number; // max intrusiveness rank the display may spend
}

export function judge(goal: Goal): Verdict {
  const threshold = goal.destructive ? 0.9 : 0.6;
  const approved = goal.confidence >= threshold;
  const salienceTarget = goal.confidence >= 0.75 ? 2 : 1;
  return { approved, confidence: goal.confidence, threshold, salienceTarget };
}
