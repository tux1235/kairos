/**
 * A stand-in for `expo-document-picker`, aliased in by `vitest.config.ts`.
 *
 * The system picker is the OS's own screen — there is nothing under jsdom to open.
 * `documentPickerState.answer` is what the person picked, so a test can play the one who chose a
 * file and the one who closed the picker. The picked file's text is `expo-file-system`'s stub.
 */
export type DocumentPickerResult =
  { canceled: false; assets: { uri: string; name: string }[] } | { canceled: true; assets: null };

export const documentPickerState = {
  answer: { canceled: true, assets: null } as DocumentPickerResult,
  /** Every set of options the app opened the picker with. */
  opened: [] as unknown[],
  reset() {
    this.answer = { canceled: true, assets: null };
    this.opened = [];
  },
};

export async function getDocumentAsync(options: unknown): Promise<DocumentPickerResult> {
  documentPickerState.opened.push(options);
  return documentPickerState.answer;
}
