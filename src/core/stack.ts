// The overlay stack resolver. Pure function of exactly the locality triple
// (rules, context, grant list) plus the channel registry and offering region.
// The `extraneous` field exists so the harness can prove the resolver ignores
// everything outside the triple (the auction detector).

import type {
  AppliedConstraint,
  ChannelSpec,
  Condition,
  ContextSnapshot,
  Overlay,
  PierceGrant,
  Resolution,
} from './types';

function holds(c: Condition, ctx: ContextSnapshot): boolean {
  const v = ctx[c.key];
  switch (c.op) {
    case 'eq':
      return v === c.value;
    case 'gt':
      return typeof v === 'number' && typeof c.value === 'number' && v > c.value;
    case 'lt':
      return typeof v === 'number' && typeof c.value === 'number' && v < c.value;
  }
}

function describe(o: Overlay): string {
  const parts: string[] = [];
  if (o.capRank !== undefined) parts.push(`cap<=${o.capRank}`);
  if (o.close && o.close.length) parts.push(`close ${[...o.close].sort().join(',')}`);
  return parts.join(' ') || 'no-op';
}

export interface ResolveInput {
  channels: ChannelSpec[];
  overlays: Overlay[];
  grants: PierceGrant[];
  context: ContextSnapshot;
  offeringRegion: string;
  /** Reserved above-everything lane (TODO item 12). Bypasses every overlay and grant. */
  safetyCritical?: boolean;
  /** Anything else the surrounding world holds. Must not affect the result. */
  extraneous?: unknown;
}

export function resolve(input: ResolveInput): Resolution {
  const { channels, overlays, grants, context, offeringRegion } = input;

  if (input.safetyCritical) {
    return {
      allowed: channels.filter((ch) => ch.available),
      capRank: 4,
      constraints: [],
      safetyOverride: true,
    };
  }

  const active = overlays.filter((o) => o.when.every((c) => holds(c, context)));

  const constraints: AppliedConstraint[] = [];
  let capRank = 4;
  const closed = new Set<string>();

  for (const o of active) {
    const grant = grants.find((g) => g.regionId === offeringRegion && g.overlayId === o.id);
    if (grant) {
      // The named region bypasses the named overlay; the receipt still names both.
      constraints.push({ overlayId: o.id, region: o.region, effect: describe(o), piercedBy: grant.id });
      continue;
    }
    constraints.push({ overlayId: o.id, region: o.region, effect: describe(o) });
    if (o.capRank !== undefined) capRank = Math.min(capRank, o.capRank);
    for (const ch of o.close ?? []) closed.add(ch);
  }

  const allowed = channels.filter((ch) => ch.available && ch.rank <= capRank && !closed.has(ch.id));

  return { allowed, capRank, constraints, safetyOverride: false };
}
