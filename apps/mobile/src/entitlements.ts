/**
 * What the caller's plan grants (#717, SSD §9.2), as the server answers it (ADR-034).
 *
 * **The device never decides an entitlement.** It reads `GET /v1/me/entitlements` and keeps the
 * last answer for the next launch offline. Everything the server runs it checks itself (#712);
 * what is locked here is what runs only on the device, free time (D-4) and the radar (D-5), plus
 * the offers at a limit, which say in advance what the server would refuse.
 *
 * **Nothing known locks nothing.** Signed out, offline with nothing kept, or a server without the
 * route: no offer shows and nothing is locked (owner, 2026-10-19, through `shape`). And while
 * `EXPO_PUBLIC_PAYWALL` isn't `on`, nothing is locked whatever the server says, because nobody can
 * buy a plan until #713 and #714 land.
 *
 * §9.3 is not here because it reads nothing: answering a link, subscribing to a feed and
 * exporting never call this module.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiFetch } from './auth/api';

/** Mirrors `Entitlements` in `openapi.yaml` by hand, as `UserProfile` does in `auth/api.ts`. */
export interface Entitlements {
  tier: Tier;
  source: 'app_store' | 'play_store' | 'stripe' | 'manual' | null;
  group_id: string | null;
  renews_at: string | null;
  ends_at: string | null;
  limits: Record<Limit, number | null>;
  features: Record<Feature, boolean>;
}

export type Tier = 'free' | 'personal' | 'lifetime' | 'organisation' | 'institution';
export type Limit = 'connected_accounts' | 'active_jobs' | 'participants_per_job';
export type Feature =
  | 'true_free_time'
  | 'conflict_radar'
  | 'custom_widgets'
  | 'groups'
  | 'published_feeds'
  | 'admin_console'
  | 'priority_queue';

const TIERS: readonly Tier[] = ['free', 'personal', 'lifetime', 'organisation', 'institution'];
const SOURCES = ['app_store', 'play_store', 'stripe', 'manual'] as const;
const LIMITS: readonly Limit[] = ['connected_accounts', 'active_jobs', 'participants_per_job'];
const FEATURES: readonly Feature[] = [
  'true_free_time',
  'conflict_radar',
  'custom_widgets',
  'groups',
  'published_feeds',
  'admin_console',
  'priority_queue',
];

/** Versioned for the same reason `kairos.settings.v1` is: a shape change is a new key. */
export const ENTITLEMENTS_KEY = 'kairos.entitlements.v1';

export type EntitlementsResult =
  | { ok: true; entitlements: Entitlements }
  /** No API in this build. Nothing was asked and nothing is wrong. */
  | { ok: false; reason: 'unconfigured' }
  | { ok: false; reason: 'unavailable' };

/** Whether the paywall locks anything in this build. Off until buying works (#713, #714). */
export function paywallOn(): boolean {
  return process.env.EXPO_PUBLIC_PAYWALL === 'on';
}

export async function fetchEntitlements(token: string): Promise<EntitlementsResult> {
  if (process.env.EXPO_PUBLIC_API_URL === undefined) return { ok: false, reason: 'unconfigured' };
  try {
    const response = await apiFetch('/v1/me/entitlements', token);
    if (!response.ok) return { ok: false, reason: 'unavailable' };
    const body = (await response.json()) as { data?: unknown };
    const entitlements = parseEntitlements(body.data);
    return entitlements === null
      ? { ok: false, reason: 'unavailable' }
      : { ok: true, entitlements };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

/**
 * The answer, checked field by field, or `null` when any of it is missing or strange.
 *
 * Unlike `parseSettings`, a missing field has no right default here: a guessed limit is a lock
 * the server never set, so a half-read answer is no answer, and no answer locks nothing.
 */
export function parseEntitlements(value: unknown): Entitlements | null {
  if (typeof value !== 'object' || value === null) return null;
  const it = value as Record<string, unknown>;
  const limits = it.limits as Record<string, unknown> | null | undefined;
  const features = it.features as Record<string, unknown> | null | undefined;
  const stringOrNull = (field: unknown) => field === null || typeof field === 'string';
  if (
    !TIERS.includes(it.tier as Tier) ||
    !(it.source === null || SOURCES.includes(it.source as (typeof SOURCES)[number])) ||
    !stringOrNull(it.group_id) ||
    !stringOrNull(it.renews_at) ||
    !stringOrNull(it.ends_at) ||
    typeof limits !== 'object' ||
    limits === null ||
    typeof features !== 'object' ||
    features === null ||
    !LIMITS.every((key) => limits[key] === null || Number.isInteger(limits[key])) ||
    !FEATURES.every((key) => typeof features[key] === 'boolean')
  ) {
    return null;
  }
  return {
    tier: it.tier as Tier,
    source: it.source as Entitlements['source'],
    group_id: it.group_id as string | null,
    renews_at: it.renews_at as string | null,
    ends_at: it.ends_at as string | null,
    limits: Object.fromEntries(LIMITS.map((key) => [key, limits[key]])) as Entitlements['limits'],
    features: Object.fromEntries(
      FEATURES.map((key) => [key, features[key]]),
    ) as Entitlements['features'],
  };
}

/** The last answer kept on this device, or `null`. Read by the background radar too. */
export async function readCachedEntitlements(): Promise<Entitlements | null> {
  try {
    const raw = await AsyncStorage.getItem(ENTITLEMENTS_KEY);
    return raw === null ? null : parseEntitlements(JSON.parse(raw));
  } catch {
    return null;
  }
}

export async function writeCachedEntitlements(entitlements: Entitlements): Promise<void> {
  try {
    await AsyncStorage.setItem(ENTITLEMENTS_KEY, JSON.stringify(entitlements));
  } catch {
    // Not kept: the next launch offline knows nothing, which locks nothing.
  }
}

/** Forgotten on sign-out, so the next person on this phone doesn't inherit a plan. */
export async function clearCachedEntitlements(): Promise<void> {
  try {
    await AsyncStorage.removeItem(ENTITLEMENTS_KEY);
  } catch {
    // As above.
  }
}

/** Whether a feature that runs on the device is locked (ADR-034). */
export function locks(entitlements: Entitlements | null, feature: Feature): boolean {
  return paywallOn() && entitlements !== null && !entitlements.features[feature];
}

/** Whether `count` goes past the plan's limit: a third account on Free, an 11th person. */
export function exceeds(entitlements: Entitlements | null, limit: Limit, count: number): boolean {
  const most = entitlements?.limits[limit] ?? null;
  return paywallOn() && most !== null && count > most;
}
