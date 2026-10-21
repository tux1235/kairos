/** Nothing is shared into the web app (#721): expo-sharing receives on the phones only. */
import type { SharePayload } from 'expo-sharing';

export function takeSharedPayloads(): SharePayload[] {
  return [];
}
