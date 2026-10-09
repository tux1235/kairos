/**
 * A stand-in for `expo-task-manager`, aliased in by `vitest.config.ts` (#548). The task's body is
 * kept so a test can run it as the OS would.
 */
export const taskState = {
  tasks: {} as Record<string, () => Promise<unknown>>,
};

export function defineTask(name: string, task: () => Promise<unknown>): void {
  taskState.tasks[name] = task;
}
