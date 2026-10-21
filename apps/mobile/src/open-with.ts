/**
 * A calendar opened in Kairos from elsewhere (#633, FR-10): an `.ics` file from mail or Files, or
 * a `webcal:` link, which the phone offers Kairos for once the app says it reads them
 * (`app.json`: iOS's document type, Android's intent filters). `app/+native-intent.tsx` hands
 * each incoming address here before the router sees it.
 *
 * Both land on Settings → Calendar, where Import and Subscribe already live: a file starts an
 * import of itself, as if it had been picked there, and a link opens Subscribe with its address
 * filled in. Nothing is sent until the person chooses a calendar or presses Subscribe.
 */
import { File } from 'expo-file-system';
import type { PickedFile } from './ics-files';
import { newEventPath } from './new-event-link';
import { sharePath } from './shared-event';
import { widgetPath } from './widget-day';

const CALENDAR = '/settings/calendar';

/**
 * Where an incoming address goes: Import, Subscribe, the board for a widget's tap (#718), a new
 * event (#720) or a share (#721), or wherever it was going anyway.
 */
export function openedPath(path: string): string {
  if (/^webcal:\/\//i.test(path)) return `${CALENDAR}?subscribe=${encodeURIComponent(path)}`;
  if (/^(file|content):\/\//i.test(path)) return `${CALENDAR}?import=${encodeURIComponent(path)}`;
  return widgetPath(path) ?? newEventPath(path) ?? sharePath(path) ?? path;
}

/** The file's own name from its address. A content URI rarely carries one, so it gets a plain one. */
export function openedFileName(uri: string): string {
  const last = uri.split(/[?#]/)[0]!.split('/').pop() ?? '';
  let name = last;
  try {
    name = decodeURIComponent(last);
  } catch {
    // A malformed escape: the raw name is still a name.
  }
  return /\.ics$/i.test(name) ? name : 'Calendar file.ics';
}

/** The opened file as the picker would have given it, or `null` when it can't be read. */
export async function readOpenedFile(uri: string): Promise<PickedFile | null> {
  try {
    return { name: openedFileName(uri), text: await new File(uri).text() };
  } catch {
    return null;
  }
}
