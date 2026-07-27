// The goal/action ontology (TODO item 2) and the schemas everything downstream
// computes over. TypeScript types are the source of truth; everything here is
// JSON-serializable by construction.

export type Modality = 'pointer' | 'touch' | 'keyboard' | 'controller' | 'hand' | 'simulated';

export type ActionType = 'select' | 'recolor' | 'duplicate' | 'delete';

/** Atomic action at the interactable level: identical shape from every adapter. */
export interface ActionEvent {
  id: string;
  t: number;
  type: ActionType;
  targetId: string;
  params: Record<string, string | number | boolean>;
  modality: Modality;
}

/** A step the system may perform on the user's behalf once a goal is accepted. */
export interface PlannedAction {
  type: ActionType;
  targetId: string;
  params: Record<string, string | number | boolean>;
}

export interface Goal {
  id: string;
  label: string;
  remaining: PlannedAction[];
  confidence: number; // 0..1, evidence-based
  destructive: boolean;
}

export type ChannelId = 'glow' | 'toast' | 'audio' | 'haptic';

export interface ChannelSpec {
  id: ChannelId;
  rank: 1 | 2 | 3 | 4; // intrusiveness, low to high (TODO item 6)
  available: boolean; // feature-detected per device (TODO item 1)
}

export interface ContextSnapshot {
  timeMs: number;
  sessionMs: number;
  mode: 'flat' | 'xr';
  handsBusy: boolean;
  pageVisible: boolean;
}

export type ConditionKey = keyof ContextSnapshot;

export interface Condition {
  key: ConditionKey;
  op: 'eq' | 'gt' | 'lt';
  value: number | boolean | string;
}

/**
 * Subtractive by construction (default regime): an overlay may cap rank and/or
 * close channels, never open or raise. Order in the stack carries no meaning
 * under most-restrictive-wins.
 */
export interface Overlay {
  id: string;
  region: string;
  when: Condition[]; // all must hold; empty = always active
  capRank?: 1 | 2 | 3 | 4;
  close?: ChannelId[];
}

/** A user-ratified pierce: the named region may bypass the named overlay. */
export interface PierceGrant {
  id: string;
  regionId: string;
  overlayId: string;
}

export interface AppliedConstraint {
  overlayId: string;
  region: string;
  effect: string;
  piercedBy?: string; // grant id, when a grant lifted this constraint
}

export interface Resolution {
  allowed: ChannelSpec[];
  capRank: number;
  constraints: AppliedConstraint[];
  safetyOverride: boolean;
}

export interface DeliveryPlan {
  outcome: 'delivered' | 'suppressed';
  channel?: ChannelId;
  salienceTarget: number;
  reason?: string;
}

/** Provenance record (TODO item 13): what a delivery or suppression must name. */
export interface Receipt {
  id: string;
  t: number;
  offerId: string;
  goalLabel: string;
  outcome: 'delivered' | 'suppressed';
  channel?: ChannelId;
  salienceTarget: number;
  confidence: number;
  constraints: AppliedConstraint[];
}

/** Event taxonomy fixed now even though the loop is staged (TODO item 10). */
export type TelemetryEvent =
  | { kind: 'action'; t: number; action: ActionEvent }
  | { kind: 'offer_shown'; t: number; offerId: string; goalLabel: string; channel: ChannelId }
  | { kind: 'offer_suppressed'; t: number; offerId: string; goalLabel: string; reason: string }
  | { kind: 'offer_accepted'; t: number; offerId: string }
  | { kind: 'offer_declined'; t: number; offerId: string }
  | { kind: 'offer_ignored'; t: number; offerId: string }
  | { kind: 'chain_executed'; t: number; offerId: string; actionsSaved: number }
  | { kind: 'chain_undone'; t: number; offerId: string };

export interface Offer {
  id: string;
  goal: Goal;
  plan: DeliveryPlan;
  receiptId: string;
}
