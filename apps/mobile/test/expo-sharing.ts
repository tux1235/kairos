/**
 * A stand-in for `expo-sharing`, aliased in by `vitest.config.ts`. The share sheet is the OS's
 * own; what a test can check is which file the app handed it, and as what. `payloads` is what
 * was shared into Kairos (#721).
 */
export const sharingState = {
  shared: [] as { url: string; options: unknown }[],
  /** Runs as the share sheet is asked for, to see what is on screen at that moment. */
  onShare: null as (() => void) | null,
  /** Makes the next share fail, the way iOS refuses one presented over a modal. */
  fails: false,
  payloads: [] as { value: string; shareType: string; mimeType?: string }[],
  reset() {
    this.shared = [];
    this.onShare = null;
    this.fails = false;
    this.payloads = [];
  },
};

export async function shareAsync(url: string, options?: unknown): Promise<void> {
  sharingState.onShare?.();
  if (sharingState.fails) throw new Error('share sheet refused');
  sharingState.shared.push({ url, options });
}

export function getSharedPayloads() {
  return sharingState.payloads;
}

export function clearSharedPayloads() {
  sharingState.payloads = [];
}
