import { createClient } from '@supabase/supabase-js';

/**
 * Mirrors what `0027`'s `my_subscriptions()` answers (#711, ADR-034): a subscription in force
 * that covers the signed-in caller, their own or a group's. Free is the absence of one.
 */
export type Plan = 'personal' | 'lifetime' | 'organisation' | 'institution';

export interface ActiveSubscription {
  plan: Plan;
  source: 'app_store' | 'play_store' | 'stripe' | 'manual';
  renews_at: string | null;
  ends_at: string | null;
  /** The group whose subscription this is, or null for the caller's own. */
  group_id: string | null;
}

export interface SubscriptionStore {
  listActiveSubscriptions(): Promise<ActiveSubscription[]>;
}

/** Scoped to one signed-in user's access token; `my_subscriptions()` reads `auth.uid()`. */
export function createSupabaseSubscriptionStore(
  url: string,
  anonKey: string,
  accessToken: string,
): SubscriptionStore {
  const client = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return {
    async listActiveSubscriptions() {
      const { data, error } = await client.rpc('my_subscriptions');
      if (error) throw new Error(error.message);
      return (data ?? []) as ActiveSubscription[];
    },
  };
}

/** The dev-mode counterpart: the seed user has whatever it is given, Free by default. */
export function createInMemorySubscriptionStore(
  subscriptions: ActiveSubscription[] = [],
): SubscriptionStore {
  return {
    async listActiveSubscriptions() {
      return subscriptions.map((row) => ({ ...row }));
    },
  };
}
