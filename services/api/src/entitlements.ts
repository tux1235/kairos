import type { ActiveSubscription, Plan } from '@kairos/db';

/**
 * What each tier in SSD §9.2 grants (#711, ADR-034): the one table every check reads, on the
 * server (#712's limits, #724's queue) and, through `GET /v1/me/entitlements`, on the device.
 * A limit of `null` is unlimited. Lifetime is Personal bought once; Institution is
 * Organisation plus what isn't built yet (SSO, data residency).
 *
 * §9.3 is not here because it is never checked: answering a link, subscribing to a feed and
 * exporting read no entitlement.
 */
export type Tier = 'free' | Plan;

export interface PlanEntitlements {
  limits: {
    connected_accounts: number | null;
    active_jobs: number | null;
    participants_per_job: number | null;
  };
  features: {
    /** D-4, on the device (ADR-034). */
    true_free_time: boolean;
    /** D-5, on the device (ADR-034). */
    conflict_radar: boolean;
    custom_widgets: boolean;
    groups: boolean;
    published_feeds: boolean;
    admin_console: boolean;
    priority_queue: boolean;
  };
}

const free: PlanEntitlements = {
  limits: { connected_accounts: 2, active_jobs: 1, participants_per_job: 10 },
  features: {
    true_free_time: false,
    conflict_radar: false,
    custom_widgets: false,
    groups: false,
    published_feeds: false,
    admin_console: false,
    priority_queue: false,
  },
};

const personal: PlanEntitlements = {
  limits: { connected_accounts: null, active_jobs: null, participants_per_job: 25 },
  features: { ...free.features, true_free_time: true, conflict_radar: true, custom_widgets: true },
};

const organisation: PlanEntitlements = {
  limits: { connected_accounts: null, active_jobs: null, participants_per_job: null },
  features: {
    true_free_time: true,
    conflict_radar: true,
    custom_widgets: true,
    groups: true,
    published_feeds: true,
    admin_console: true,
    priority_queue: true,
  },
};

export const PLANS: Record<Tier, PlanEntitlements> = {
  free,
  personal,
  lifetime: personal,
  organisation,
  institution: organisation,
};

/** Best first: a caller with several subscriptions gets the best plan among them. */
const RANK: Tier[] = ['institution', 'organisation', 'lifetime', 'personal'];

export interface Entitlements extends PlanEntitlements {
  tier: Tier;
  source: ActiveSubscription['source'] | null;
  group_id: string | null;
  renews_at: string | null;
  ends_at: string | null;
}

/** The caller's entitlements from the subscriptions in force that cover them. Of two on the
 * same plan, the one that lasts longer (no end lasts longest). */
export function entitlementsFor(subscriptions: ActiveSubscription[]): Entitlements {
  const lasts = (row: ActiveSubscription) =>
    row.ends_at === null ? Infinity : Date.parse(row.ends_at);
  const best = [...subscriptions].sort(
    (a, b) => RANK.indexOf(a.plan) - RANK.indexOf(b.plan) || lasts(b) - lasts(a),
  )[0];
  if (best === undefined) {
    return { tier: 'free', source: null, group_id: null, renews_at: null, ends_at: null, ...free };
  }
  return {
    tier: best.plan,
    source: best.source,
    group_id: best.group_id,
    renews_at: best.renews_at,
    ends_at: best.ends_at,
    ...PLANS[best.plan],
  };
}

export type Limit = keyof PlanEntitlements['limits'];

/** #712: whether `count` goes past the plan's `limit` (`null` never does). */
export function exceeds(entitlements: PlanEntitlements, limit: Limit, count: number): boolean {
  const most = entitlements.limits[limit];
  return most !== null && count > most;
}

const TIER_NAMES: Record<Tier, string> = {
  free: 'Free',
  personal: 'Personal',
  lifetime: 'Lifetime',
  organisation: 'Organisation',
  institution: 'Institution',
};

const LIMIT_NAMES: Record<Limit, (most: number) => string> = {
  connected_accounts: (most) => `${most} connected accounts`,
  active_jobs: (most) => `${most} job${most === 1 ? '' : 's'} solved at a time`,
  participants_per_job: (most) => `${most} people a job`,
};

/** #712: the refusal's sentence, e.g. "Free plan: 10 people a job". Only for a limit that has a
 * number, which is the only kind that refuses. */
export function limitDetail(entitlements: Entitlements, limit: Limit): string {
  return `${TIER_NAMES[entitlements.tier]} plan: ${LIMIT_NAMES[limit](entitlements.limits[limit] ?? 0)}`;
}

/** #712: the people a job's request names. Its `participants` lists everyone a session invites,
 * optional or not; anything else the solver refuses on its own (SSD §6.5). */
export function participantCount(spec: unknown): number {
  const participants = (spec as { participants?: unknown } | null)?.participants;
  return Array.isArray(participants) ? participants.length : 0;
}
