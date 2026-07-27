// SimulatedAdapter (TODO item 3): scripted action events for the harness and
// demos, and the stand-in tier for BCI and EMG until real devices arrive over
// Web Bluetooth / WebHID as just another adapter.

import type { ActionEvent, ActionType } from '../core/types';

let n = 0;

export function simulatedAction(
  type: ActionType,
  targetId: string,
  params: Record<string, string | number | boolean> = {},
  t = 0,
): ActionEvent {
  return { id: `sim-${++n}`, t, type, targetId, params, modality: 'simulated' };
}
