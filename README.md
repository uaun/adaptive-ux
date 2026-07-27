# AdaptiveUXRepo

First-pass, minimal-case implementation of the Adaptive UX / Adaptive Display system on the web stack: one three.js host, flat on any 2D input device, immersive on any WebXR browser, with a headless TypeScript core that never learns what hardware produced an action.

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
