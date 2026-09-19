/**
 * A stand-in for `expo-sharing`, aliased in by `vitest.config.ts`. The share sheet is the OS's
 * own; what a test can check is which file the app handed it, and as what.
 */
export const sharingState = {
  shared: [] as { url: string; options: unknown }[],
  reset() {
    this.shared = [];
  },
};

export async function shareAsync(url: string, options?: unknown): Promise<void> {
  sharingState.shared.push({ url, options });
}
