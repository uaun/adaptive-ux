// The locality invariant harness (TODO item 15), headless in Node/CI.
// Property tests over the stack resolver: determinism across environment,
// monotonicity in the default regime, revocation immediacy, the auction
// detector, and the reserved safety lane.

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { resolve, type ResolveInput } from '../src/core/stack';
import type {
  ChannelId,
  ChannelSpec,
  Condition,
  ContextSnapshot,
  Overlay,
  PierceGrant,
  Resolution,
} from '../src/core/types';

const CHANNEL_IDS: ChannelId[] = ['glow', 'toast', 'audio', 'haptic'];

const arbChannels = fc
  .tuple(fc.boolean(), fc.boolean(), fc.boolean(), fc.boolean())
  .map(([a, b, c, d]): ChannelSpec[] => [
    { id: 'glow', rank: 1, available: a },
    { id: 'toast', rank: 2, available: b },
    { id: 'audio', rank: 3, available: c },
    { id: 'haptic', rank: 4, available: d },
  ]);

const arbContext: fc.Arbitrary<ContextSnapshot> = fc.record({
  timeMs: fc.nat(1_000_000),
  sessionMs: fc.nat(1_000_000),
  mode: fc.constantFrom<'flat' | 'xr'>('flat', 'xr'),
  handsBusy: fc.boolean(),
  pageVisible: fc.boolean(),
});

const arbCondition: fc.Arbitrary<Condition> = fc.oneof(
  fc.record({ key: fc.constant<'mode'>('mode'), op: fc.constant<'eq'>('eq'), value: fc.constantFrom('flat', 'xr') }),
  fc.record({ key: fc.constant<'handsBusy'>('handsBusy'), op: fc.constant<'eq'>('eq'), value: fc.boolean() }),
  fc.record({ key: fc.constant<'pageVisible'>('pageVisible'), op: fc.constant<'eq'>('eq'), value: fc.boolean() }),
  fc.record({
    key: fc.constant<'sessionMs'>('sessionMs'),
    op: fc.constantFrom<'gt' | 'lt'>('gt', 'lt'),
    value: fc.nat(1_000_000),
  }),
);

const arbOverlayAt = (i: number): fc.Arbitrary<Overlay> =>
  fc.record({
    region: fc.constantFrom('designed', 'user', 'regionA', 'regionB'),
    when: fc.array(arbCondition, { maxLength: 2 }),
    capRank: fc.option(fc.constantFrom<1 | 2 | 3 | 4>(1, 2, 3, 4), { nil: undefined }),
    close: fc.subarray(CHANNEL_IDS),
  }).map((o) => ({ id: `ov-${i}`, ...o }));

const arbOverlays: fc.Arbitrary<Overlay[]> = fc
  .nat(5)
  .chain((n) => fc.tuple(...Array.from({ length: n }, (_, i) => arbOverlayAt(i))))
  .map((arr) => [...arr]);

const arbGrantFor = (regions: string[], overlayIds: string[]): fc.Arbitrary<PierceGrant[]> =>
  overlayIds.length === 0
    ? fc.constant([])
    : fc.array(
        fc.record({
          id: fc.nat(1000).map((n) => `grant-${n}`),
          regionId: fc.constantFrom(...regions),
          overlayId: fc.constantFrom(...overlayIds),
        }),
        { maxLength: 4 },
      );

function canonical(r: Resolution): string {
  return JSON.stringify({
    capRank: r.capRank,
    safety: r.safetyOverride,
    allowed: r.allowed.map((c) => c.id).sort(),
    constraints: r.constraints
      .map((c) => ({ o: c.overlayId, r: c.region, e: c.effect, p: c.piercedBy !== undefined }))
      .sort((x, y) => (x.o < y.o ? -1 : x.o > y.o ? 1 : 0)),
  });
}

describe('locality invariant harness', () => {
  it('determinism across environment: nothing outside the triple moves the result', () => {
    fc.assert(
      fc.property(
        arbChannels,
        arbOverlays,
        arbContext,
        fc.anything(),
        fc.anything(),
        (channels, overlays, context, extraneousA, extraneousB) => {
          const grants: PierceGrant[] = [];
          const base: ResolveInput = { channels, overlays, grants, context, offeringRegion: 'core' };
          const a = resolve({ ...base, extraneous: extraneousA });
          const b = resolve({ ...base, extraneous: extraneousB });
          const c = resolve({ ...base, extraneous: extraneousA });
          expect(canonical(a)).toBe(canonical(b));
          expect(canonical(a)).toBe(canonical(c));
        },
      ),
    );
  });

  it('monotonicity in the default regime: adding an ungranted overlay only subtracts', () => {
    fc.assert(
      fc.property(arbChannels, arbOverlays, arbOverlayAt(99), arbContext, (channels, overlays, extra, context) => {
        const grants: PierceGrant[] = []; // no grant references the added overlay
        const before = resolve({ channels, overlays, grants, context, offeringRegion: 'core' });
        const after = resolve({
          channels,
          overlays: [...overlays, extra],
          grants,
          context,
          offeringRegion: 'core',
        });
        const beforeIds = new Set(before.allowed.map((c) => c.id));
        for (const ch of after.allowed) {
          expect(beforeIds.has(ch.id)).toBe(true);
        }
      }),
    );
  });

  it('revocation immediacy: removing the grant re-blocks the pierced channel in the same act', () => {
    fc.assert(
      fc.property(
        fc.constantFrom<ChannelId>('toast', 'audio', 'haptic'),
        fc.boolean(),
        arbContext,
        (target, useClose, context) => {
          const channels: ChannelSpec[] = [
            { id: 'glow', rank: 1, available: true },
            { id: 'toast', rank: 2, available: true },
            { id: 'audio', rank: 3, available: true },
            { id: 'haptic', rank: 4, available: true },
          ];
          const rank = channels.find((c) => c.id === target)!.rank;
          const blocker: Overlay = useClose
            ? { id: 'blocker', region: 'user', when: [], close: [target] }
            : { id: 'blocker', region: 'user', when: [], capRank: (rank - 1) as 1 | 2 | 3 };
          const grant: PierceGrant = { id: 'g1', regionId: 'core', overlayId: 'blocker' };

          const withGrant = resolve({
            channels,
            overlays: [blocker],
            grants: [grant],
            context,
            offeringRegion: 'core',
          });
          const revoked = resolve({
            channels,
            overlays: [blocker],
            grants: [],
            context,
            offeringRegion: 'core',
          });

          expect(withGrant.allowed.some((c) => c.id === target)).toBe(true);
          expect(revoked.allowed.some((c) => c.id === target)).toBe(false);
        },
      ),
    );
  });

  it('auction detector: other regions\u2019 grants and stack order never change the outcome', () => {
    fc.assert(
      fc.property(
        arbChannels,
        arbOverlays,
        arbContext,
        fc.nat(10_000),
        (channels, overlays, context, seed) => {
          const regionsOther = ['regionA', 'regionB', 'user'];
          return fc.assert(
            fc.property(
              arbGrantFor(regionsOther, overlays.map((o) => o.id)),
              (otherGrants) => {
                const coreGrants: PierceGrant[] = [];
                const base = resolve({
                  channels,
                  overlays,
                  grants: coreGrants,
                  context,
                  offeringRegion: 'core',
                });
                const withOthers = resolve({
                  channels,
                  overlays,
                  grants: [...coreGrants, ...otherGrants.filter((g) => g.regionId !== 'core')],
                  context,
                  offeringRegion: 'core',
                });
                const shuffled = [...overlays].sort(
                  (a, b) => ((seed % 2 === 0 ? 1 : -1) * (a.id < b.id ? -1 : 1)),
                );
                const reordered = resolve({
                  channels,
                  overlays: shuffled,
                  grants: coreGrants,
                  context,
                  offeringRegion: 'core',
                });
                expect(canonical(withOthers)).toBe(canonical(base));
                expect(canonical(reordered)).toBe(canonical(base));
              },
            ),
            { numRuns: 5 },
          );
        },
      ),
      { numRuns: 40 },
    );
  });

  it('safety lane: a safety-critical delivery bypasses every overlay and grant', () => {
    fc.assert(
      fc.property(arbChannels, arbOverlays, arbContext, (channels, overlays, context) => {
        const res = resolve({
          channels,
          overlays,
          grants: [],
          context,
          offeringRegion: 'core',
          safetyCritical: true,
        });
        const available = channels.filter((c) => c.available).map((c) => c.id).sort();
        expect(res.safetyOverride).toBe(true);
        expect(res.constraints).toHaveLength(0);
        expect(res.allowed.map((c) => c.id).sort()).toEqual(available);
      }),
    );
  });
});
