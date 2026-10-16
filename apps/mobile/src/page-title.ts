/**
 * What the browser tab says on each route of the signed-in web app (WCAG 2.4.2, #727).
 *
 * Each name is the one the page prints as its own title. A Settings page says it is one, since
 * `Calendar` alone would name the board. The link page and `/unsubscribe` set their own.
 */
const PAGES: Record<string, string> = {
  '/': 'Calendar',
  '/tasks': 'Tasks',
  '/search': 'Search',
  '/schedule': 'Schedule job',
  '/schedule/job': 'The schedule',
  '/schedule/published': 'Published',
  '/settings': 'Settings',
  '/settings/account': 'Account · Settings',
  '/settings/accounts': 'Accounts · Settings',
  '/settings/calendar': 'Calendar · Settings',
  '/settings/notifications': 'Notifications · Settings',
  '/settings/system': 'System · Settings',
};

/** The document title for `pathname`: the page and the app, or the app alone off the map. */
export function pageTitle(pathname: string): string {
  const page = PAGES[pathname.replace(/\/+$/, '') || '/'];
  return page === undefined ? 'Kairos' : `${page} · Kairos`;
}
