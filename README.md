# AdaptiveUXRepo

First-pass, minimal-case implementation of the Adaptive UX / Adaptive Display system on the web stack: one three.js host, flat on any 2D input device, immersive on any WebXR browser, with a headless TypeScript core that never learns what hardware produced an action.

## Intent

Adaptive UX is a goal-based user-experience optimization system. It watches the chain of actions a user has begun, infers the multi-action goal that chain is heading toward, and then helps the user arrive at that goal with less physical effort exerted and less time spent. The inference is meant to run across every input tier the same way, touchscreen and keyboard and mouse in two dimensions, controllers and hands and gaze in VR, AR, and XR, and eventually EMG and BCI, because the ontology it computes over is defined at the level of interactable intent rather than at the level of the device that produced it. A pinch, a click, a tap, and a muscle signal all become the same atomic action, which is what makes a goal model portable across tiers instead of being rebuilt per platform. The system has two modes over that inference. In the first, it surfaces the shortest remaining path to a predicted goal and lets the user walk it deliberately. In the second, it denotes the steps it would perform on the user's behalf, immediately and without the user performing them, and offers to collapse the rest of the chain into a single act.

The second mode is where the risk lives, since a wrong auto-execution costs more than a wrong suggestion, and the answer is that nothing executes without acceptance. A judge system sits between prediction and offer, scoring not only the model's confidence but the reversibility and cost asymmetry of the chain being proposed, and refusing to offer at all when the evidence does not clear the bar the chain deserves. Acceptance is the commit gate, and its purpose is to convert execution risk into attention cost, which is a far cheaper currency to spend and a far easier one to refund. The long-range ambition, the piece that makes this more than a macro recorder, is a model trained on a large corpus of two-dimensional and three-dimensional goals paired with the action-sets that satisfy them, running continuously so that the user is persistently within one acceptance of something worth having. In that state the interface stops being a surface the user operates step by step and becomes a surface that keeps proposing the ends the user was already moving toward, with the intervening steps optimized out.

Adaptive Display is the companion system that decides how such an offer arrives. Its governing insight is that notification noise is not a function of how many offers a system makes, it is a function of the mismatch between an offer's intrusiveness and the moment it lands in. A perfectly timed haptic pulse is not noise and a poorly timed ambient glow can be. So modality selection is treated as an implicit priority language: channels carry natural intrusiveness budgets, an ambient visual cue being nearly free to ignore, spatial audio costing a little more, haptic costing more still, and the channel a system chooses tells the user what the system thinks the offer is worth. Correlating that channel choice with the judge's confidence and the chain's value calibrates the user's trust over time without ever exposing a confidence number, and it keeps marginal predictions in the periphery where they belong. The selection draws on personal conditions, environmental conditions sensed from the session (gaze, head pose, hand occupancy, ambient noise, and in the EMG and BCI tiers something approaching a direct read of cognitive load), and the user's own history of how they have responded to each channel in each kind of moment.

That history layer is a closed loop rather than a fixed mapping, because tolerance is conditional in ways a static table cannot express, the user who welcomes haptic in the morning and resents it after hours being the ordinary case rather than the exotic one. A learning loop that free-runs, however, is a loop that will eventually trade away something the user considered non-negotiable, so the loop is disciplined by a stack of conditional overlay filters that the user authors and stacks. The overlays are designed bounds. They hold the invariants the learner may never trade away and they cap how wrong any exploratory delivery can be, which is what makes exploration acceptable at all. Documented as an end-user rule language for attention, with a condition, effect, and scope grammar, they are meant to read as guarantees rather than preferences: a rule the user sets is a promise the system keeps, and the cost of over-restriction is made legible to the user through rule debt rather than hidden as silence. Rules arrive and change through a ratification loop, so the system may never quietly widen its own permissions.

Conflicts inside the stack default to most-restrictive-wins, which is the semantics that makes a rule a guarantee. A mode switch enables a dynamic regime where disagreements resolve instead by fixed precedence, by most-restrictive-wins, or by arbitrary user-defined conditionals about the ordering itself, and that switch is scoped at every level, globally, per user, per application, and per subset of the stack, so one region can run computed ordering while everything else stays in the plain intersection. At composite boundaries the system is a federation rather than a market: a region resolves internally and speaks outward with one voice. Two relaxations keep that boundary from becoming opaque. Provenance is transparent at rule grain, so a delivery or a suppression can always name exactly what bound it, and pierce rights are user-ratified, enumerated, receipted, and revocable, so a region may bypass a named constraint only because the user granted it and only for as long as the user leaves the grant standing. Regions can never petition for those grants and the system's own meta-offers get no exemption from delivery discipline, which together are what stop the mechanism from degenerating into an attention auction. The whole arrangement rests on a locality invariant stated as a testable property: a rule's outcome is a function of that rule, the context, and the user's grant list, and of nothing else.

## The minimal case it proves

A row of five cubes. The user recolors them one by one. When the evidence clears the judge (3 of 5 in the same color), the goal model predicts the completion, the stack resolves which channels the offer may use, Adaptive Display delivers on the highest affordable rung (peripheral glow at 0.6 confidence, toast at 0.75), and the offer stands: **accepting is the commit**. Accept collapses the remaining chain atomically through the command journal; decline executes nothing; acting past the offer logs an ignore; one undo reverses the whole chain; every delivery and suppression writes a receipt naming what bound it.

## Run it

```
npm install
npm test               # 13 tests: the invariant harness + the end-to-end minimal case
npm run dev            # flat mode at the printed URL; WebXR needs HTTPS or localhost
npm run build
npm run build:single   # one self-contained dist-single/index.html, runs from file://
```

The single-file target inlines the whole bundle into one HTML file that opens straight from the filesystem, useful for sideloading onto a phone or handing someone a demo with no server and no node. It is deliberately not the development default: the dev server gives instant reload and per-module source maps, the real test surface is the headless harness in Node, and file:// is an environment the project will never ship to. The roadmap leans on origin and secure-context semantics (WebXR sessions, Workers for inference, IndexedDB, Web Bluetooth and WebHID) that file:// lacks or fakes differently per browser, so treating it as the reference environment would quietly test a different platform posture than the one documented.

## Layout

```
src/core/       headless, pure, platform-free
  types.ts      the ontology and every schema (TS as source of truth, JSON-serializable)
  predictor.ts  GoalModel interface + v0 scripted predictor
  judge.ts      rules judge: thresholds + salience target
  stack.ts      overlay resolver: most-restrictive-wins, pierce grants, safety lane
  display.ts    heuristic delivery policy: highest rung at or below target, else suppress
  journal.ts    command journal: chain-atomic execute and undo
  log.ts        receipts + telemetry, local-first, JSON export
  engine.ts     the orchestrator and offer lifecycle
src/adapters/   the platform edge
  simulated.ts  scripted actions; stand-in tier for BCI/EMG; drives the harness
src/host/       the demo world
  world.ts      five cubes as WorldModel/WorldView; ghost preview
  main.ts       renderer, pointer/keyboard/XR adapters, offer surfaces, receipts panel
test/
  invariants.test.ts  determinism, monotonicity, revocation immediacy, auction detector, safety lane (fast-check)
  engine.test.ts      the minimal case end to end, headless
```

## Notes

The invariant harness is the reason the core is headless: the locality property (a rule's outcome is a function of rule, context, and the user's grant list alone) runs as fast-check properties in Node, no headset in the loop. XR interaction is a deliberately thin slice: controller select recolors, and selecting a pulsing cube while an offer stands accepts it; the offer card and receipts panel are flat-mode DOM in v0.
