/**
 * A stand-in for `expo-clipboard`, aliased in by `vitest.config.ts`. The clipboard is the OS's
 * own; what a test can check is what the app put on it.
 */
export const clipboardState = {
  copied: [] as string[],
  reset() {
    this.copied = [];
  },
};

export async function setStringAsync(text: string): Promise<boolean> {
  clipboardState.copied.push(text);
  return true;
}
