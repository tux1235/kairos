import { openedPath } from '../src/open-with';

/**
 * Every address the system opens Kairos with passes here before the router sees it (expo-router's
 * native intent). A calendar file or a `webcal:` link goes to Settings → Calendar (#633); the
 * app's own links pass through untouched.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  return openedPath(path);
}
