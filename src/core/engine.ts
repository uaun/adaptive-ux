// The orchestrator: action stream -> predictor -> judge -> stack -> display ->
// offer lifecycle -> chain execution through the journal. Acceptance is the
// commit: nothing executes before it, and the acceptance is a single act that
// stands in for the entire remaining chain.

import type {
  ActionEvent,
  ChannelSpec,
  ContextSnapshot,
  Offer,
  Overlay,
  PierceGrant,
  Receipt,
} from './types';
import type { GoalModel, WorldView } from './predictor';
import type { WorldModel } from './journal';
import { Journal } from './journal';
import { judge } from './judge';
import { resolve } from './stack';
import { planDelivery } from './display';
import { ReceiptLog, TelemetryLog } from './log';

export const REGION_CORE = 'core';

export interface EngineDeps {
  predictor: GoalModel;
  world: WorldModel & WorldView;
  channels: () => ChannelSpec[];
  overlays: () => Overlay[];
  grants: () => PierceGrant[];
  context: () => ContextSnapshot;
  now?: () => number;
  onOffer?: (offer: Offer) => void;
  onOfferResolved?: (offerId: string, how: 'accepted' | 'declined' | 'ignored') => void;
}

let seq = 0;
const nextId = (p: string): string => `${p}-${++seq}`;

export class Engine {
  readonly receipts = new ReceiptLog();
  readonly telemetry = new TelemetryLog();
  private journal = new Journal();
  private active: Offer | null = null;

  constructor(private deps: EngineDeps) {}

  get activeOffer(): Offer | null {
    return this.active;
  }

  get undoDepth(): number {
    return this.journal.depth;
  }

  /** A user action arrived from any adapter. */
  handleAction(action: ActionEvent): void {
    const t = this.now();
    this.telemetry.add({ kind: 'action', t, action });

    // A standing offer that the user acts past is an ignore, not a decline.
    if (this.active) {
      const ignored = this.active;
      this.active = null;
      this.telemetry.add({ kind: 'offer_ignored', t, offerId: ignored.id });
      this.deps.onOfferResolved?.(ignored.id, 'ignored');
    }

    const goal = this.deps.predictor.observe(action, this.deps.world);
    if (!goal) return;

    const verdict = judge(goal);
    if (!verdict.approved) return;

    const res = resolve({
      channels: this.deps.channels(),
      overlays: this.deps.overlays(),
      grants: this.deps.grants(),
      context: this.deps.context(),
      offeringRegion: REGION_CORE,
    });
    const plan = planDelivery(res, verdict.salienceTarget);

    const offerId = nextId('offer');
    const receipt: Receipt = {
      id: nextId('receipt'),
      t,
      offerId,
      goalLabel: goal.label,
      outcome: plan.outcome,
      channel: plan.channel,
      salienceTarget: plan.salienceTarget,
      confidence: verdict.confidence,
      constraints: res.constraints,
    };
    this.receipts.add(receipt);

    if (plan.outcome === 'suppressed') {
      this.telemetry.add({
        kind: 'offer_suppressed',
        t,
        offerId,
        goalLabel: goal.label,
        reason: plan.reason ?? '',
      });
      return;
    }

    const offer: Offer = { id: offerId, goal, plan, receiptId: receipt.id };
    this.active = offer;
    this.telemetry.add({
      kind: 'offer_shown',
      t,
      offerId,
      goalLabel: goal.label,
      channel: plan.channel!,
    });
    this.deps.onOffer?.(offer);
  }

  /** The commit gate. Executes the remaining chain atomically. */
  accept(offerId: string): void {
    if (!this.active || this.active.id !== offerId) return;
    const offer = this.active;
    this.active = null;
    this.telemetry.add({ kind: 'offer_accepted', t: this.now(), offerId });
    this.journal.executeChain(offerId, offer.goal.remaining, this.deps.world);
    this.telemetry.add({
      kind: 'chain_executed',
      t: this.now(),
      offerId,
      actionsSaved: offer.goal.remaining.length,
    });
    this.deps.onOfferResolved?.(offerId, 'accepted');
  }

  decline(offerId: string): void {
    if (!this.active || this.active.id !== offerId) return;
    this.active = null;
    this.telemetry.add({ kind: 'offer_declined', t: this.now(), offerId });
    this.deps.onOfferResolved?.(offerId, 'declined');
  }

  /** One undo reverses an entire accepted chain (the regret signal). */
  undoLastChain(): void {
    const offerId = this.journal.undoLast(this.deps.world);
    if (offerId) {
      this.telemetry.add({ kind: 'chain_undone', t: this.now(), offerId });
    }
  }

  private now(): number {
    return this.deps.now ? this.deps.now() : Date.now();
  }
}
