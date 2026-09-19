/**
 * The phone's side of an `.ics` transfer (#72): a file picked from the system's picker, and a
 * file handed to the system's share sheet. Everything the server does is `ics-transfer.ts`'s.
 */
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

export interface PickedFile {
  /** The file's own name, as the picker gives it. */
  name: string;
  text: string;
}

/** `null` when the picker was closed with nothing chosen. */
export async function pickIcsFile(): Promise<PickedFile | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: 'text/calendar',
    copyToCacheDirectory: true,
  });
  const asset = result.canceled ? undefined : result.assets[0];
  if (asset === undefined) return null;
  return { name: asset.name, text: await new File(asset.uri).text() };
}

/**
 * Writes `ics` to the cache as `<calendar name>.ics` and opens the share sheet on it — which is
 * where the person chooses Drive, mail or another calendar app, rather than Kairos guessing one.
 */
export async function shareIcs(calendarName: string, ics: string): Promise<void> {
  const file = new File(Paths.cache, `${icsFileName(calendarName)}.ics`);
  file.create({ overwrite: true });
  file.write(ics);
  await Sharing.shareAsync(file.uri, { mimeType: 'text/calendar', UTI: 'com.apple.ical.ics' });
}

/** A calendar's name made safe as a file name: no path separators or reserved characters. */
export function icsFileName(calendarName: string): string {
  const safe = calendarName.replace(/[\\/:*?"<>|]+/g, ' ').trim();
  return safe === '' ? 'calendar' : safe;
}
