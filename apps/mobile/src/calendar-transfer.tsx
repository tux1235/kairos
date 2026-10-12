/**
 * Settings → Calendar's import and export (#72, FR-10): the steps `TransferSheet` draws, and what
 * each press does to get to the next one.
 *
 * **Only a signed-in account's calendars can be moved,** because both halves are the server's
 * (`ics-transfer.ts`). A phone keeping an account's calendars after signing out (#106, `held`)
 * has calendars on the list and no session to send, so the screen does not offer it there.
 *
 * **One press on the calendar is the whole decision.** With one calendar there is no choosing
 * either, so `Export a calendar` exports it. (A warning step stood here while neither codec
 * carried a changed occurrence; #205 and #223 made them carry it, and the step went.) An import
 * always asks, because a new overlay calendar is always a second choice (#655).
 */
import { useCallback, useRef, useState } from 'react';
import { calendarColours, type TransferDirection, type TransferStep } from '@kairos/ui';
import { useAuth } from './auth/session';
import { useCalendarStore } from './calendar-store';
import { pickIcsFile, shareIcs, type PickedFile } from './ics-files';
import { exportCalendar, importCalendar } from './ics-transfer';
import { useNotices } from './notices';

/** How long an import into a calendar made a moment ago waits for the server to know it. */
const MADE_WAITS = 10;
const MADE_WAIT_MS = 1000;

interface Flow {
  direction: TransferDirection;
  /** The picked file, for an import. */
  file?: PickedFile;
  /** The calendar chosen, once it is. */
  calendarId?: string;
  step: TransferStep;
}

export interface CalendarTransfer {
  /** The open transfer, or `null` when the sheet is closed. */
  flow: Flow | null;
  startExport: () => void;
  startImport: () => Promise<void>;
  /** An import of a file Kairos was opened with, as if it had been picked (#633). */
  startImportFrom: (file: PickedFile) => void;
  choose: (calendarId: string) => void;
  /** Import into a new calendar, made an overlay (#655). */
  chooseNewOverlay: () => void;
  /** Try a failed transfer again. */
  proceed: () => void;
  dismiss: () => void;
  /** The sheet has left the screen, which is when an export's share sheet may open (#297). */
  closed: () => void;
}

export function useCalendarTransfer(): CalendarTransfer {
  const auth = useAuth();
  const store = useCalendarStore();
  const notices = useNotices();
  const [flow, setFlow] = useState<Flow | null>(null);
  /** An exported file waiting for the sheet to be gone before it is shared. */
  const exported = useRef<{ calendarName: string; ics: string } | null>(null);

  const nameOf = useCallback(
    (calendarId: string) => store.calendars.find((it) => it.id === calendarId)?.name ?? '',
    [store.calendars],
  );

  const run = useCallback(
    // `made`: a calendar this import just made (#655), named here because the store's list may
    // not hold it yet.
    async (open: Flow, calendarId: string, made?: string) => {
      const calendarName = made ?? nameOf(calendarId);
      setFlow({ ...open, calendarId, step: { kind: 'working', calendarName } });
      const session = await auth.client?.auth.getSession();
      const token = session?.data.session?.access_token ?? null;
      const failed = () => setFlow({ ...open, calendarId, step: { kind: 'failed', calendarName } });
      if (token === null) return failed();

      if (open.direction === 'export') {
        const result = await exportCalendar(token, calendarId);
        if (!result.ok) return failed();
        // The sheet goes first, and `closed` shares once it has: iOS will not present the share
        // sheet from a modal still on its way out, and says nothing when it refuses (#297).
        exported.current = { calendarName, ics: result.ics };
        setFlow(null);
        return;
      }

      // An event the device already held was updated in place by its UID, not imported (#223):
      // the server keeps its id, so the ids known before the call tell the two apart.
      const known = new Set(store.events.map((event) => event.id));
      let result = await importCalendar(token, calendarId, open.file?.text ?? '');
      // A calendar made a moment ago reaches the server on the sync queue, so the server may not
      // know it yet: wait for it rather than fail. Importing again is safe, by UID (#223).
      for (let wait = 0; made !== undefined && !result.ok && wait < MADE_WAITS; wait++) {
        await new Promise((resolve) => setTimeout(resolve, MADE_WAIT_MS));
        result = await importCalendar(token, calendarId, open.file?.text ?? '');
      }
      if (!result.ok) return failed();
      const updated = result.imported.filter((id) => known.has(id)).length;
      setFlow({
        ...open,
        calendarId,
        step: {
          kind: 'imported',
          calendarName,
          imported: result.imported.length - updated,
          updated,
          skipped: result.skipped.map((it) => it.reason),
        },
      });
    },
    [auth.client, nameOf, store.events],
  );

  const chooseIn = useCallback(
    (open: Flow, calendarId: string) => void run(open, calendarId),
    [run],
  );

  const begin = useCallback(
    (open: Flow) => {
      // An import always has a second choice, a new overlay calendar (#655), so it always asks.
      const only =
        open.direction === 'export' && store.calendars.length === 1
          ? store.calendars[0]
          : undefined;
      if (only !== undefined) chooseIn(open, only.id);
      else setFlow(open);
    },
    [chooseIn, store.calendars],
  );

  const startExport = useCallback(() => {
    begin({ direction: 'export', step: { kind: 'choose' } });
  }, [begin]);

  const startImport = useCallback(async () => {
    const file = await pickIcsFile();
    if (file !== null) begin({ direction: 'import', file, step: { kind: 'choose' } });
  }, [begin]);

  const startImportFrom = useCallback(
    (file: PickedFile) => begin({ direction: 'import', file, step: { kind: 'choose' } }),
    [begin],
  );

  const choose = useCallback(
    (calendarId: string) => {
      if (flow !== null) chooseIn(flow, calendarId);
    },
    [chooseIn, flow],
  );

  // #655: the file becomes a calendar of its own, an overlay, named after the file and in the
  // first colour no calendar has yet.
  const chooseNewOverlay = useCallback(() => {
    if (flow === null) return;
    const name = flow.file?.name.replace(/\.ics$/i, '').trim() || 'Imported';
    const taken = new Set(store.calendars.map((it) => it.colour.toUpperCase()));
    const colour = (
      calendarColours.find((it) => !taken.has(it.hex.toUpperCase())) ?? calendarColours[0]
    ).hex;
    const id = store.createCalendar(name, colour, true);
    if (id !== null) void run(flow, id, name);
  }, [flow, run, store]);

  const proceed = useCallback(() => {
    if (flow?.calendarId !== undefined) void run(flow, flow.calendarId);
  }, [flow, run]);

  const dismiss = useCallback(() => setFlow(null), []);

  const closed = useCallback(() => {
    const file = exported.current;
    exported.current = null;
    if (file === null) return;
    shareIcs(file.calendarName, file.ics).catch(() =>
      notices.say(
        `The share sheet didn’t open, so ${file.calendarName} wasn’t exported. Try exporting it again.`,
      ),
    );
  }, [notices]);

  return {
    flow,
    startExport,
    startImport,
    startImportFrom,
    choose,
    chooseNewOverlay,
    proceed,
    dismiss,
    closed,
  };
}
