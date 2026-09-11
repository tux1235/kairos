/**
 * Where the web target's events live: AsyncStorage, which on the web is `window.localStorage`.
 *
 * **The web build does not sync, and that is a decision rather than an omission.** PowerSync's
 * web SDK is a different package with a different SQLite (wa-sqlite compiled to WASM), needing
 * workers and cross-origin isolation that `apps/web` does not serve today — so wiring it up is
 * its own piece of work, not a line in this one. Until somebody does it, the web target is the
 * local calendar it has always been, and `settings.tsx` says so on screen rather than leaving a
 * dogfooder to discover it when their phone and their browser disagree.
 *
 * The native sibling is `calendar-events.ts`. Metro picks between the two by the `.web`
 * extension; nothing above `calendar-store.tsx` knows which one it got.
 */
export { useLocalCalendarEvents as useCalendarEvents } from './local-calendar-events';
