/**
 * A stand-in for `expo-background-task`, aliased in by `vitest.config.ts` (#548): what was asked
 * of the OS, and what it answers about background work.
 */
export enum BackgroundTaskStatus {
  Restricted = 1,
  Available = 2,
}

export enum BackgroundTaskResult {
  Success = 1,
  Failed = 2,
}

export const backgroundTaskState = {
  status: BackgroundTaskStatus.Available,
  registered: [] as { name: string; options?: { minimumInterval?: number } }[],
  reset() {
    this.status = BackgroundTaskStatus.Available;
    this.registered = [];
  },
};

export async function getStatusAsync(): Promise<BackgroundTaskStatus> {
  return backgroundTaskState.status;
}

export async function registerTaskAsync(
  name: string,
  options?: { minimumInterval?: number },
): Promise<void> {
  backgroundTaskState.registered.push({ name, options });
}
