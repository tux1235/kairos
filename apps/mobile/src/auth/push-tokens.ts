/**
 * This device's push token on the account (#581, D-3, ADR-031): what lets the API tell a phone
 * that a published schedule its calendar subscribes to has changed.
 *
 * Neither call throws. A phone with no token, or an API that cannot be reached, leaves the account
 * without push, which is what it had before; it is never a reason to stop a sign-in or sign-out.
 */
import { notifications } from '../notifications';
import { apiFetch } from './api';

/** How long sign-out waits to remove the token before going ahead anyway. */
const REMOVE_TIMEOUT_MS = 5_000;

/**
 * Register the device's token for the signed-in account, if notifications are allowed. Never
 * asks: the permission is the reminders' to ask for. Returns the token registered, or `null`.
 */
export async function registerPushToken(accessToken: string): Promise<string | null> {
  if (process.env.EXPO_PUBLIC_API_URL === undefined) return null;
  try {
    if ((await notifications.readPermission()) !== 'granted') return null;
    const device = await notifications.pushToken();
    if (device === null) return null;
    const response = await apiFetch('/v1/me/push-tokens', accessToken, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(device),
    });
    return response.ok ? device.token : null;
  } catch {
    return null;
  }
}

/** Remove a registered token, as the account it was registered under, before the session goes. */
export async function forgetPushToken(accessToken: string, pushToken: string): Promise<void> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), REMOVE_TIMEOUT_MS);
  try {
    await apiFetch(`/v1/me/push-tokens/${encodeURIComponent(pushToken)}`, accessToken, {
      method: 'DELETE',
      signal: abort.signal,
    });
  } catch {
    // Left on the account until the next sign-in on this phone, which takes it over (a token
    // another user had becomes the caller's).
  } finally {
    clearTimeout(timer);
  }
}
