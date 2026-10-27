/**
 * What was shared into Kairos (#721), taken once: expo-sharing keeps it until it's cleared.
 * `incoming-share.web.ts` has none.
 */
import { clearSharedPayloads, getSharedPayloads, type SharePayload } from 'expo-sharing';

export function takeSharedPayloads(): SharePayload[] {
  // This build has no share extension and no App Group (#788), so expo-sharing throws.
  let payloads: SharePayload[];
  try {
    payloads = getSharedPayloads();
  } catch {
    return [];
  }
  if (payloads.length > 0) clearSharedPayloads();
  return payloads;
}
