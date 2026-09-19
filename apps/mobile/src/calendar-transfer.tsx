/**
 * Settings → Calendar's import and export (#72, FR-10): the steps `TransferSheet` draws, and what
 * each press does to get to the next one.
 *
 * **Only a signed-in account's calendars can be moved,** because both halves are the server's
 * (`ics-transfer.ts`). A phone keeping an account's calendars after signing out (#106, `held`)
 * has calendars on the list and no session to send, so the screen does not offer it there.
 *
 * **A transfer with nothing to lose skips the warning**: one press on the calendar is the whole
 * decision. With one calendar there is no choosing either, so `Export a calendar` exports it.
 */
import { useCallback, useState } from 'react';
import type { TransferDirection, TransferStep } from '@kairos/ui';
import { useAuth } from './auth/session';
import { useCalendarStore } from './calendar-store';
import { pickIcsFile, shareIcs, type PickedFile } from './ics-files';
import { exportCalendar, exportLosses, importCalendar, importLosses } from './ics-transfer';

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
  choose: (calendarId: string) => void;
  /** Go ahead after the warning, or try a failed transfer again. */
  proceed: () => void;
  dismiss: () => void;
}

export function useCalendarTransfer(): CalendarTransfer {
  const auth = useAuth();
  const store = useCalendarStore();
  const [flow, setFlow] = useState<Flow | null>(null);

  const nameOf = useCallback(
    (calendarId: string) => store.calendars.find((it) => it.id === calendarId)?.name ?? '',
    [store.calendars],
  );

  const run = useCallback(
    async (open: Flow, calendarId: string) => {
      const calendarName = nameOf(calendarId);
      setFlow({ ...open, calendarId, step: { kind: 'working', calendarName } });
      const session = await auth.client?.auth.getSession();
      const token = session?.data.session?.access_token ?? null;
      const failed = () => setFlow({ ...open, calendarId, step: { kind: 'failed', calendarName } });
      if (token === null) return failed();

      if (open.direction === 'export') {
        const result = await exportCalendar(token, calendarId);
        if (!result.ok) return failed();
        // The sheet goes first, so the system's share sheet is not opened under a modal.
        setFlow(null);
        await shareIcs(calendarName, result.ics);
        return;
      }

      const result = await importCalendar(token, calendarId, open.file?.text ?? '');
      if (!result.ok) return failed();
      setFlow({
        ...open,
        calendarId,
        step: {
          kind: 'imported',
          calendarName,
          imported: result.imported,
          skipped: result.skipped.map((it) => it.reason),
        },
      });
    },
    [auth.client, nameOf],
  );

  const chooseIn = useCallback(
    (open: Flow, calendarId: string) => {
      const losses =
        open.direction === 'export'
          ? exportLosses(store.events, calendarId)
          : importLosses(open.file?.text ?? '');
      if (losses.cancelled + losses.moved === 0) return void run(open, calendarId);
      setFlow({
        ...open,
        calendarId,
        step: { kind: 'confirm', calendarName: nameOf(calendarId), losses },
      });
    },
    [nameOf, run, store.events],
  );

  const begin = useCallback(
    (open: Flow) => {
      const only = store.calendars.length === 1 ? store.calendars[0] : undefined;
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

  const choose = useCallback(
    (calendarId: string) => {
      if (flow !== null) chooseIn(flow, calendarId);
    },
    [chooseIn, flow],
  );

  const proceed = useCallback(() => {
    if (flow?.calendarId !== undefined) void run(flow, flow.calendarId);
  }, [flow, run]);

  const dismiss = useCallback(() => setFlow(null), []);

  return { flow, startExport, startImport, choose, proceed, dismiss };
}
