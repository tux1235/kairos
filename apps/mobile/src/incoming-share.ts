/**
 * What was shared into Kairos (#721), taken once: expo-sharing keeps it until it's cleared.
 * `incoming-share.web.ts` has none.
 */
import { clearSharedPayloads, getSharedPayloads, type SharePayload } from 'expo-sharing';

export function takeSharedPayloads(): SharePayload[] {
  const payloads = getSharedPayloads();
  if (payloads.length > 0) clearSharedPayloads();
  return payloads;
}
