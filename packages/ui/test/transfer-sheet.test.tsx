// @vitest-environment jsdom
/**
 * Moving a calendar in or out as an `.ics` file (#72, FR-10).
 *
 * What is asserted is the sheet's promise: it never exports or imports on a press that did not
 * name what it does, a transfer that loses something says so first, and an import's result is
 * stated in the sheet, reasons included. The wiring to the server and the files is
 * `apps/mobile/test/calendar-transfer.test.tsx`'s.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { TransferSheet } from '../src/calendar/TransferSheet';
import type { TransferSheetProps } from '../src/calendar/TransferSheet';

afterEach(cleanup);

const CALENDARS = [
  { id: 'c1', name: 'Personal', colour: '#1A4FD6' },
  { id: 'c2', name: 'Work', colour: '#2E7D32' },
];

function renderSheet(overrides: Partial<TransferSheetProps> = {}) {
  const props: TransferSheetProps = {
    visible: true,
    direction: 'export',
    calendars: CALENDARS,
    step: { kind: 'choose' },
    onChoose: vi.fn(),
    onConfirm: vi.fn(),
    onRetry: vi.fn(),
    onDismiss: vi.fn(),
    ...overrides,
  };
  renderBoard(<TransferSheet {...props} />);
  return props;
}

describe('TransferSheet — choosing a calendar', () => {
  it('offers each calendar as the press that picks it', () => {
    const props = renderSheet();

    fireEvent.click(screen.getByRole('button', { name: 'Export, Work' }));
    expect(props.onChoose).toHaveBeenCalledWith('c2');
  });

  it('names the file being imported, and asks where it goes', () => {
    renderSheet({ direction: 'import', fileName: 'term.ics' });

    expect(screen.getByText('term.ics')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Import into, Personal' })).toBeTruthy();
  });

  it('leaves with Cancel and nothing chosen', () => {
    const props = renderSheet();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(props.onDismiss).toHaveBeenCalledTimes(1);
    expect(props.onChoose).not.toHaveBeenCalled();
  });
});

describe('TransferSheet — before a transfer that loses something', () => {
  it('says what an export leaves out, and the action names the calendar', () => {
    const props = renderSheet({
      step: { kind: 'confirm', calendarName: 'Work', losses: { cancelled: 2, moved: 1 } },
    });

    expect(screen.getByText(/2 cancelled occurrences and 1 moved occurrence/)).toBeTruthy();
    expect(screen.getByText(/as ordinary occurrences of their series/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Export Work' }));
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
  });

  it('says what an import gets wrong: cancelled ones return, moved ones show twice', () => {
    renderSheet({
      direction: 'import',
      fileName: 'term.ics',
      step: { kind: 'confirm', calendarName: 'Work', losses: { cancelled: 1, moved: 3 } },
    });

    expect(screen.getByText(/cancels 1 occurrence and moves 3/)).toBeTruthy();
    expect(screen.getByText(/cancelled ones will come back/)).toBeTruthy();
    expect(screen.getByText(/moved ones will show twice/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Import into Work' })).toBeTruthy();
  });

  it('names only the kind of loss there is', () => {
    renderSheet({
      step: { kind: 'confirm', calendarName: 'Work', losses: { cancelled: 0, moved: 2 } },
    });

    expect(screen.getByText(/has 2 moved occurrences\./)).toBeTruthy();
    expect(screen.queryByText(/cancelled/)).toBeNull();
  });
});

describe('TransferSheet — working, failing and done', () => {
  it('holds the action while the server works, so it cannot be pressed twice', () => {
    const props = renderSheet({
      direction: 'import',
      step: { kind: 'working', calendarName: 'Work' },
    });

    expect(screen.getByText('Importing into Work…')).toBeTruthy();
    const action = screen.getByRole('button', { name: 'Importing…' });
    fireEvent.click(action);
    expect(props.onConfirm).not.toHaveBeenCalled();
    expect(props.onRetry).not.toHaveBeenCalled();
  });

  it('states a failure with nothing done, and offers to try again', () => {
    const props = renderSheet({ step: { kind: 'failed', calendarName: 'Work' } });

    expect(
      screen.getByText(/can’t reach your account right now, so nothing was exported/),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(props.onRetry).toHaveBeenCalledTimes(1);
  });

  it('reports what came in and what was skipped, with each reason and its count', () => {
    const props = renderSheet({
      direction: 'import',
      step: {
        kind: 'imported',
        calendarName: 'Work',
        imported: 42,
        skipped: ['missing DTEND', 'missing SUMMARY', 'missing DTEND'],
      },
    });

    expect(screen.getByText('42 events imported into Work.')).toBeTruthy();
    expect(screen.getByText('3 couldn’t be read:')).toBeTruthy();
    expect(screen.getByText('missing DTEND (2)')).toBeTruthy();
    expect(screen.getByText('missing SUMMARY')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(props.onDismiss).toHaveBeenCalledTimes(1);
  });

  it('says one event, and says so when a file had none', () => {
    renderSheet({
      direction: 'import',
      step: { kind: 'imported', calendarName: 'Work', imported: 1, skipped: [] },
    });
    expect(screen.getByText('1 event imported into Work.')).toBeTruthy();
    cleanup();

    renderSheet({
      direction: 'import',
      step: { kind: 'imported', calendarName: 'Work', imported: 0, skipped: [] },
    });
    expect(screen.getByText('The file had no events in it, so nothing was imported.')).toBeTruthy();
  });
});
