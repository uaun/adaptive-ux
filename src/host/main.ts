// Host entry: adapters at the edges, the headless core in the middle, and the
// view as a port. WebglView draws with three.js and can enter XR; DomView draws
// with no WebGL at all. The core cannot tell which is mounted.

import { Engine } from '../core/engine';
import { ScriptedPredictor } from '../core/predictor';
import type { ActionEvent, ChannelSpec, ContextSnapshot, Modality, Offer, Overlay } from '../core/types';
import type { HostView } from './view';
import { BASE_COLOR, WebglView } from './world';
import { DomView } from './domview';

const $ = <T extends HTMLElement>(sel: string): T => document.querySelector(sel) as T;

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const sessionStart = Date.now();
let lastPointerActivity = 0;
let mode: 'flat' | 'xr' = 'flat';
let actionSeq = 0;

// Boot reporting: the page must be able to say which layer failed, on a phone,
// with no devtools. Silence is the one outcome that teaches nothing.
const bootEl = document.getElementById('boot');
function setBoot(text: string, ok: boolean): void {
  if (!bootEl) return;
  bootEl.textContent = text;
  bootEl.classList.toggle('ok', ok);
}
setBoot('Script running, starting renderer\u2026', true);

// View selection --------------------------------------------------------------
// The browser is asked why it refused, since "unavailable" alone is not
// actionable: statusMessage names the driver, the blocklist, or the setting.
function probeWebgl(): { ok: boolean; reason: string } {
  try {
    const probe = document.createElement('canvas');
    let reason = '';
    probe.addEventListener('webglcontextcreationerror', (e) => {
      reason = (e as WebGLContextEvent).statusMessage || reason;
    });
    const gl = probe.getContext('webgl2') ?? probe.getContext('webgl');
    if (gl) {
      const lose = (gl as WebGLRenderingContext).getExtension('WEBGL_lose_context');
      lose?.loseContext();
      return { ok: true, reason: '' };
    }
    return { ok: false, reason: reason || 'the browser gave no reason' };
  } catch (err) {
    return { ok: false, reason: String(err) };
  }
}

const probe = probeWebgl();
let view: HostView;
let fallbackNote = '';
if (probe.ok) {
  try {
    view = new WebglView(5);
  } catch (err) {
    view = new DomView(5);
    fallbackNote = `WebGL failed to start (${String(err)}). Running the DOM view.`;
  }
} else {
  view = new DomView(5);
  fallbackNote = `No WebGL here (${probe.reason}). Running the DOM view: everything except immersive XR works.`;
}
document.body.classList.toggle('no-webgl', !view.supportsXR);
view.mount($('#stage'));
view.onModeChange((m) => (mode = m));

// Channel registry: feature-detected, ladder as data (TODO items 1, 6) --------
const channels = (): ChannelSpec[] => [
  { id: 'glow', rank: 1, available: true },
  { id: 'toast', rank: 2, available: mode === 'flat' },
  { id: 'audio', rank: 3, available: false }, // deferred in v0
  { id: 'haptic', rank: 4, available: false }, // no actuator on this tier
];

// Stack: one toggleable user overlay demonstrates most-restrictive-wins -------
const quietOverlay: Overlay = { id: 'quiet', region: 'user', when: [], capRank: 1 };
let overlays: Overlay[] = [];
$('#quiet').addEventListener('change', (e) => {
  overlays = (e.target as HTMLInputElement).checked ? [quietOverlay] : [];
});

// Sensed context v0 (TODO item 7) --------------------------------------------
const context = (): ContextSnapshot => ({
  timeMs: Date.now(),
  sessionMs: Date.now() - sessionStart,
  mode,
  handsBusy: Date.now() - lastPointerActivity < 400,
  pageVisible: document.visibilityState === 'visible',
});

// Engine ---------------------------------------------------------------------
const engine = new Engine({
  predictor: new ScriptedPredictor(),
  world: view,
  channels,
  overlays: () => overlays,
  grants: () => [],
  context,
  onOffer: showOffer,
  onOfferResolved: hideOffer,
});

// Palette --------------------------------------------------------------------
let currentColor = '#ffb000';
document.querySelectorAll<HTMLButtonElement>('.swatch').forEach((btn) => {
  btn.style.setProperty('--c', btn.dataset.color!);
  btn.addEventListener('click', () => {
    currentColor = btn.dataset.color!;
    document.querySelectorAll('.swatch').forEach((b) => b.classList.toggle('current', b === btn));
  });
});
document.querySelector('.swatch')?.classList.add('current');

// Input: the view reports interactable ids; this layer never learns how they
// were hit. Selecting a cube that is part of a standing offer accepts it.
function emit(type: ActionEvent['type'], targetId: string, params: ActionEvent['params'], modality: Modality): void {
  const action: ActionEvent = { id: `a-${++actionSeq}`, t: Date.now(), type, targetId, params, modality };
  if (type === 'recolor') view.apply({ type, targetId, params }); // the user's own act
  engine.handleAction(action);
  refreshStatus();
}

addEventListener('pointerdown', () => (lastPointerActivity = Date.now()), true);

view.onPick((id, modality) => {
  const offer = engine.activeOffer;
  if (offer && offer.goal.remaining.some((s) => s.targetId === id)) {
    engine.accept(offer.id);
    refreshStatus();
    return;
  }
  emit('recolor', id, { color: currentColor }, modality);
});

// Offer surfaces (TODO items 6, 9): glow ring is the periphery; the card is
// the toast rung. On a glow delivery the card stays minimal ("quiet" class).
const ring = $('#ring');
const card = $('#offer');
const offerLabel = $('#offer-label');
const offerMeta = $('#offer-meta');

function showOffer(offer: Offer): void {
  view.setGhost(
    offer.goal.remaining.map((s) => s.targetId),
    String(offer.goal.remaining[0]?.params.color ?? '#ffffff'),
  );
  ring.classList.add('on');
  card.classList.remove('hidden');
  card.classList.toggle('quiet', offer.plan.channel === 'glow');
  offerLabel.textContent = offer.goal.label;
  offerMeta.textContent = `Saves ${offer.goal.remaining.length} actions \u00b7 via ${offer.plan.channel}`;
  card.dataset.offerId = offer.id;
  refreshStatus();
}

function hideOffer(): void {
  view.clearGhost();
  ring.classList.remove('on');
  card.classList.add('hidden');
  delete card.dataset.offerId;
  refreshStatus();
}

$('#accept').addEventListener('click', () => {
  if (card.dataset.offerId) engine.accept(card.dataset.offerId);
});
$('#dismiss').addEventListener('click', () => {
  if (card.dataset.offerId) engine.decline(card.dataset.offerId);
});
addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && card.dataset.offerId) engine.accept(card.dataset.offerId);
});

// Utility row -----------------------------------------------------------------
$('#undo').addEventListener('click', () => {
  engine.undoLastChain();
  refreshStatus();
});
$('#reset').addEventListener('click', () => {
  for (const id of view.siblingIds()) view.setColor(id, BASE_COLOR);
  refreshStatus();
});
$('#export').addEventListener('click', () => {
  const blob = new Blob([engine.telemetry.exportJson()], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'adaptive-ux-telemetry.json';
  a.click();
  URL.revokeObjectURL(a.href);
});

// Receipts panel (TODO item 13) ----------------------------------------------
const receiptsPanel = $('#receipts');
$('#toggle-receipts').addEventListener('click', () => {
  receiptsPanel.classList.toggle('hidden');
  renderReceipts();
});
function renderReceipts(): void {
  if (receiptsPanel.classList.contains('hidden')) return;
  const rows = engine.receipts
    .all()
    .slice(-12)
    .reverse()
    .map((r) => {
      const bounds = r.constraints.length
        ? r.constraints
            .map((c) => `${c.overlayId}${c.piercedBy ? ' (pierced)' : ''}: ${c.effect}`)
            .join('; ')
        : 'no constraints bound';
      const via = r.outcome === 'delivered' ? `via ${r.channel}` : 'suppressed';
      return `<li><strong>${r.goalLabel}</strong><br>${via} \u00b7 target ${r.salienceTarget} \u00b7 confidence ${r.confidence.toFixed(2)}<br><span>${bounds}</span></li>`;
    })
    .join('');
  $('#receipt-list').innerHTML = rows || '<li>No offers yet.</li>';
}

function refreshStatus(): void {
  $('#undo-depth').textContent = String(engine.undoDepth);
  renderReceipts();
}

// Frame loop ------------------------------------------------------------------
let frames = 0;
function reportRender(): void {
  const { w, h } = view.size();
  if (w === 0 || h === 0) {
    setBoot(`Drawing, but the view has no size on screen (${w}\u00d7${h}). A layout issue is hiding it.`, false);
    return;
  }
  const prefix = fallbackNote ? `${fallbackNote} ` : '';
  setBoot(
    `${prefix}Render ok \u00b7 ${view.kind} \u00b7 ${w}\u00d7${h} \u00b7 ${view.siblingIds().length} cubes \u00b7 frame ${frames}`,
    true,
  );
}

view.start(() => {
  frames++;
  if (frames === 1 || frames % 120 === 0) reportRender();
}, reducedMotion);

// If no frame has run within two seconds, say so rather than sitting blank.
setTimeout(() => {
  if (frames === 0) setBoot('View mounted but no frame has drawn. The draw loop never ran.', false);
}, 2000);

refreshStatus();
