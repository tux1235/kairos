/**
 * What the paywall says (#717, SSD §9.2): each plan's name, what it adds, and the offer at each
 * limit.
 *
 * **What a plan grants is the server's** (`services/api/src/entitlements.ts`'s `PLANS`,
 * ADR-034); this is only how it is said. The numbers the server sends are read where they reach
 * the device (`accountsOffer(limit)`), but the plans list describes plans the caller isn't on,
 * which the server doesn't send, so its figures are written out here. **When `PLANS` changes,
 * change these with it.**
 *
 * Only what is built is listed. Custom widgets, priority parsing, calendar sets, the admin
 * console and the priority queue are in §9.2 but not in the app yet; a plan that promises them
 * would be selling something nobody can use.
 */
export type Tier = 'free' | 'personal' | 'lifetime' | 'organisation' | 'institution';

/** The plans the list shows. Lifetime waits for its launch window; Institution is quoted. */
export type ListedPlan = 'free' | 'personal' | 'organisation';

export const TIER_NAME: Record<Tier, string> = {
  free: 'Free',
  personal: 'Personal',
  lifetime: 'Lifetime',
  organisation: 'Organisation',
  institution: 'Institution',
};

export const LISTED_PLANS: readonly { plan: ListedPlan; adds: readonly string[] }[] = [
  {
    plan: 'free',
    adds: [
      'The whole calendar, every view, offline',
      'Two connected accounts',
      'One Schedule Job at a time, up to 10 people',
      'Answering links, subscribing to feeds and exporting, always',
    ],
  },
  {
    plan: 'personal',
    adds: [
      'As many connected accounts as you have',
      'Free time and the conflict radar',
      'As many Schedule Jobs as you like, up to 25 people each',
    ],
  },
  {
    plan: 'organisation',
    adds: [
      'Everything in Personal',
      'Groups and published schedules',
      'No limit on people in a job',
      'For teams and schools, from 10 members',
    ],
  },
];

/** The listed plan a tier is: Lifetime is Personal bought once, Institution is Organisation. */
export function listedPlanOf(tier: Tier): ListedPlan {
  if (tier === 'lifetime') return 'personal';
  if (tier === 'institution') return 'organisation';
  return tier;
}

/** What meeting a limit says: what was met, and the plan that lifts it. */
export interface Offer {
  title: string;
  sentence: string;
}

export function accountsOffer(limit: number): Offer {
  return {
    title: `More than ${limit} accounts`,
    sentence: `Free connects ${limit} calendar accounts. Personal connects as many as you have.`,
  };
}

/** Past Free's limit Personal lifts it; past Personal's, Organisation. */
export function peopleOffer(tier: Tier, limit: number): Offer {
  return {
    title: `More than ${limit} people`,
    sentence:
      tier === 'free'
        ? `Free schedules up to ${limit} people in a job. Personal takes up to 25, and Organisation has no limit.`
        : `${TIER_NAME[tier]} schedules up to ${limit} people in a job. Organisation, for teams and schools, has no limit.`,
  };
}

export const FREE_TIME_OFFER: Offer = {
  title: 'Free time is Personal',
  sentence:
    'Free time screens the hours that aren’t free: outside your working day, travel, buffers and rests. It finds a time for an event too, and comes with Personal.',
};

export const RADAR_OFFER: Offer = {
  title: 'The radar is Personal',
  sentence:
    'The radar looks ahead for clashes and for trips there isn’t time for, and tells you before you open Kairos. It comes with Personal.',
};

/** The caller's plan in one reading, for Settings' row: `Personal · renews 3 Nov`. */
export function planReading(
  plan: { tier: Tier; renews_at: string | null; ends_at: string | null; group_id: string | null },
  timeZone: string,
  locale?: string,
): string {
  const name = TIER_NAME[plan.tier];
  const day = (iso: string) =>
    new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone }).format(
      new Date(iso),
    );
  if (plan.renews_at !== null) return `${name} · renews ${day(plan.renews_at)}`;
  if (plan.ends_at !== null) return `${name} · ends ${day(plan.ends_at)}`;
  if (plan.group_id !== null) return `${name} · through a group`;
  return name;
}
