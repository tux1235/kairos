/**
 * Where the web target's tasks live: AsyncStorage, beside its events. The web build does not sync,
 * for the reason `calendar-events.web.ts` gives, so its tasks are the browser's own.
 *
 * The native sibling is `tasks.ts`. Metro picks between the two by the `.web` extension.
 */
export { useLocalTasks as useTasks } from './local-tasks';
