// The minimal case, proven headlessly (TODO item 15): a prefix produces an
// offer, accept collapses the remaining chain with the saved-action count
// logged, decline executes nothing, ignore is logged when the user acts past a
// standing offer, undo reverses atomically, and the stack's constraints land
// in the receipt.

import { beforeEach, describe, expect, it } from 'vitest';
import { Engine } from '../src/core/engine';
import { ScriptedPredictor, type WorldView } from '../src/core/predictor';
import type { WorldModel } from '../src/core/journal';
import type { ChannelSpec, ContextSnapshot, Offer, Overlay, PlannedAction } from '../src/core/types';
import { simulatedAction } from '../src/adapters/simulated';

class MemoryWorld implements WorldModel, WorldView {
  colors = new Map<string, string>();
  constructor(ids: string[], base = '#888') {
    for (const id of ids) this.colors.set(id, base);
  }
  siblingIds(): string[] {
    return [...this.colors.keys()];
  }
  colorOf(id: string): string {
    return this.colors.get(id) ?? '';
  }
  snapshot(step: PlannedAction): unknown {
    return this.colorOf(step.targetId);
  }
  apply(step: PlannedAction): void {
    if (step.type === 'recolor') this.colors.set(step.targetId, String(step.params.color));
  }
  revert(step: PlannedAction, memento: unknown): void {
    if (step.type === 'recolor') this.colors.set(step.targetId, String(memento ?? ''));
  }
}

const flatChannels: ChannelSpec[] = [
  { id: 'glow', rank: 1, available: true },
  { id: 'toast', rank: 2, available: true },
  { id: 'audio', rank: 3, available: false },
  { id: 'haptic', rank: 4, available: false },
];

const context: ContextSnapshot = {
  timeMs: 0,
  sessionMs: 1_000,
  mode: 'flat',
  handsBusy: false,
  pageVisible: true,
};

function build(ids: string[], overlays: Overlay[] = []) {
  const world = new MemoryWorld(ids);
  const offers: Offer[] = [];
  let tick = 0;
  const engine = new Engine({
    predictor: new ScriptedPredictor(),
    world,
    channels: () => flatChannels,
    overlays: () => overlays,
    grants: () => [],
    context: () => context,
    now: () => ++tick,
    onOffer: (o) => offers.push(o),
  });
  return { world, engine, offers };
}

describe('the minimal case', () => {
  let world: MemoryWorld;
  let engine: Engine;
  let offers: Offer[];

  function recolorByHand(id: string, color: string) {
    world.apply({ type: 'recolor', targetId: id, params: { color } });
    engine.handleAction(simulatedAction('recolor', id, { color }));
  }

  beforeEach(() => {
    ({ world, engine, offers } = build(['c1', 'c2', 'c3', 'c4', 'c5']));
  });

  it('a prefix produces an offer once evidence clears the judge', () => {
    recolorByHand('c1', 'red');
    recolorByHand('c2', 'red');
    expect(offers).toHaveLength(0); // 2/5 = 0.4 < 0.6

    recolorByHand('c3', 'red');
    expect(offers).toHaveLength(1); // 3/5 = 0.6
    const offer = offers[0];
    expect(offer.goal.remaining.map((s) => s.targetId).sort()).toEqual(['c4', 'c5']);
    expect(offer.plan.outcome).toBe('delivered');
    expect(offer.plan.channel).toBe('glow'); // confidence 0.6 < 0.75: periphery only
  });

  it('accept collapses the remaining chain and logs the saved actions', () => {
    recolorByHand('c1', 'red');
    recolorByHand('c2', 'red');
    recolorByHand('c3', 'red');
    engine.accept(offers[0].id);

    for (const id of ['c1', 'c2', 'c3', 'c4', 'c5']) {
      expect(world.colorOf(id)).toBe('red');
    }
    const executed = engine.telemetry.all().find((e) => e.kind === 'chain_executed');
    expect(executed && executed.kind === 'chain_executed' ? executed.actionsSaved : 0).toBe(2);
  });

  it('decline executes nothing', () => {
    recolorByHand('c1', 'red');
    recolorByHand('c2', 'red');
    recolorByHand('c3', 'red');
    engine.decline(offers[0].id);

    expect(world.colorOf('c4')).toBe('#888');
    expect(world.colorOf('c5')).toBe('#888');
    expect(engine.telemetry.all().some((e) => e.kind === 'offer_declined')).toBe(true);
    expect(engine.undoDepth).toBe(0);
  });

  it('acting past a standing offer logs an ignore', () => {
    recolorByHand('c1', 'red');
    recolorByHand('c2', 'red');
    recolorByHand('c3', 'red');
    expect(engine.activeOffer).not.toBeNull();

    engine.handleAction(simulatedAction('select', 'c4'));
    expect(engine.activeOffer).toBeNull();
    expect(engine.telemetry.all().some((e) => e.kind === 'offer_ignored')).toBe(true);
  });

  it('one undo reverses the entire accepted chain atomically', () => {
    recolorByHand('c1', 'red');
    recolorByHand('c2', 'red');
    recolorByHand('c3', 'red');
    engine.accept(offers[0].id);
    engine.undoLastChain();

    expect(world.colorOf('c4')).toBe('#888');
    expect(world.colorOf('c5')).toBe('#888');
    expect(world.colorOf('c3')).toBe('red'); // the user's own actions are not the chain
    expect(engine.telemetry.all().some((e) => e.kind === 'chain_undone')).toBe(true);
  });

  it('higher evidence earns the louder rung', () => {
    ({ world, engine, offers } = build(['c1', 'c2', 'c3', 'c4']));
    recolorByHand('c1', 'teal');
    recolorByHand('c2', 'teal');
    recolorByHand('c3', 'teal'); // 3/4 = 0.75
    expect(offers.at(-1)?.plan.channel).toBe('toast');
  });

  it('a quiet overlay caps delivery to the periphery and lands in the receipt', () => {
    const quiet: Overlay = { id: 'quiet', region: 'user', when: [], capRank: 1 };
    ({ world, engine, offers } = build(['c1', 'c2', 'c3', 'c4'], [quiet]));
    recolorByHand('c1', 'teal');
    recolorByHand('c2', 'teal');
    recolorByHand('c3', 'teal'); // 0.75 wants toast, quiet caps to glow
    const offer = offers.at(-1)!;
    expect(offer.plan.channel).toBe('glow');
    const receipt = engine.receipts.all().find((r) => r.offerId === offer.id)!;
    expect(receipt.constraints.some((c) => c.overlayId === 'quiet')).toBe(true);
  });

  it('closing every affordable channel suppresses with a receipted reason', () => {
    const wall: Overlay = { id: 'wall', region: 'user', when: [], close: ['glow', 'toast'] };
    ({ world, engine, offers } = build(['c1', 'c2', 'c3', 'c4', 'c5'], [wall]));
    recolorByHand('c1', 'red');
    recolorByHand('c2', 'red');
    recolorByHand('c3', 'red');
    expect(offers).toHaveLength(0);
    const receipt = engine.receipts.all().at(-1)!;
    expect(receipt.outcome).toBe('suppressed');
    expect(engine.telemetry.all().some((e) => e.kind === 'offer_suppressed')).toBe(true);
  });
});
