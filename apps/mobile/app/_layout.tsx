import { Slot } from 'expo-router';

/**
 * The root: two worlds that share nothing above this line (#468, ADR-021).
 *
 * `(app)` is the calendar — the tab shell and every provider it needs (`(app)/_layout.tsx`).
 * `availability/[token]` is a page for somebody with no account, who answers one link and
 * leaves: mounting the shell's providers under it would open the calendar's database, start
 * sync and ask for a session on a phone that has none of those things. So the root draws only
 * the route that matched, and each world brings its own providers. A route group changes no
 * URL, so every calendar route is where it was.
 */
export default function RootLayout() {
  return <Slot />;
}
