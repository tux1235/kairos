import { afterAll, describe, expect, it } from 'vitest';
import type { ActiveSubscription } from '@kairos/db';
import { PLANS, entitlementsFor } from '../src/entitlements.js';
import { buildApp } from '../src/app.js';

const later = '2027-01-01T00:00:00.000Z';
const sooner = '2026-11-01T00:00:00.000Z';

function sub(fields: Partial<ActiveSubscription>): ActiveSubscription {
  return {
    plan: 'personal',
    source: 'app_store',
    renews_at: null,
    ends_at: null,
    group_id: null,
    ...fields,
  };
}

describe('the plan table (§9.2)', () => {
  it('gives Free two accounts, one active job and ten people a job', () => {
    expect(PLANS.free.limits).toEqual({
      connected_accounts: 2,
      active_jobs: 1,
      participants_per_job: 10,
    });
    expect(Object.values(PLANS.free.features).every((on) => !on)).toBe(true);
  });

  it('gives Personal and Lifetime the same: unlimited accounts and jobs, 25 people, D-4 and D-5', () => {
    expect(PLANS.lifetime).toEqual(PLANS.personal);
    expect(PLANS.personal.limits).toEqual({
      connected_accounts: null,
      active_jobs: null,
      participants_per_job: 25,
    });
    expect(PLANS.personal.features).toMatchObject({
      true_free_time: true,
      conflict_radar: true,
      custom_widgets: true,
      groups: false,
      published_feeds: false,
      priority_queue: false,
    });
  });

  it("gives Organisation everything here, and Institution Organisation's", () => {
    expect(PLANS.institution).toEqual(PLANS.organisation);
    expect(PLANS.organisation.limits).toEqual({
      connected_accounts: null,
      active_jobs: null,
      participants_per_job: null,
    });
    expect(Object.values(PLANS.organisation.features).every((on) => on)).toBe(true);
  });
});

describe('entitlementsFor', () => {
  it('is Free with no subscription', () => {
    expect(entitlementsFor([])).toEqual({
      tier: 'free',
      source: null,
      group_id: null,
      renews_at: null,
      ends_at: null,
      ...PLANS.free,
    });
  });

  it("answers the caller's own plan, with its renewal and end", () => {
    expect(entitlementsFor([sub({ renews_at: later, ends_at: later })])).toEqual({
      tier: 'personal',
      source: 'app_store',
      group_id: null,
      renews_at: later,
      ends_at: later,
      ...PLANS.personal,
    });
  });

  it("takes the best plan: a group's Organisation over one's own Personal", () => {
    const result = entitlementsFor([
      sub({ plan: 'personal' }),
      sub({ plan: 'organisation', source: 'stripe', group_id: 'g1', ends_at: later }),
    ]);
    expect(result).toMatchObject({ tier: 'organisation', group_id: 'g1', source: 'stripe' });
  });

  it('takes Lifetime over Personal, since it never ends', () => {
    const result = entitlementsFor([
      sub({ plan: 'personal', ends_at: later }),
      sub({ plan: 'lifetime', source: 'manual' }),
    ]);
    expect(result).toMatchObject({ tier: 'lifetime', ends_at: null });
  });

  it('of two on the same plan, takes the one that lasts longer', () => {
    const result = entitlementsFor([
      sub({ plan: 'organisation', group_id: 'g1', ends_at: sooner }),
      sub({ plan: 'organisation', group_id: 'g2', ends_at: later }),
    ]);
    expect(result).toMatchObject({ group_id: 'g2', ends_at: later });
  });
});

describe('GET /v1/me/entitlements', () => {
  const app = buildApp({ solverUrl: 'http://127.0.0.1:1' });
  const authApp = buildApp({
    solverUrl: 'http://127.0.0.1:1',
    supabaseUrl: 'http://127.0.0.1:1',
    supabaseAnonKey: 'test-anon-key',
  });

  afterAll(async () => {
    await app.close();
    await authApp.close();
  });

  it('answers Free for the dev seed user', async () => {
    const response = await app.inject({ method: 'GET', url: '/v1/me/entitlements' });
    expect(response.statusCode).toBe(200);
    expect(response.json().data).toEqual(entitlementsFor([]));
  });

  it('rejects a request without a bearer token', async () => {
    const response = await authApp.inject({ method: 'GET', url: '/v1/me/entitlements' });
    expect(response.statusCode).toBe(401);
  });
});
