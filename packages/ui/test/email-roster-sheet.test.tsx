// @vitest-environment jsdom
/**
 * Emailing a roster a job's link or feed (#580; the owner's pick through Impeccable, 2026-10-10):
 * choose a group, or make one from lines pasted or a CSV; tick who gets it; send; then each
 * person's outcome on their row (NFR-9).
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { EmailRosterSheet } from '../src/schedule/EmailRosterSheet';

afterEach(cleanup);

const GROUPS = [
  { id: 'g1', name: 'Year 9' },
  { id: 'g2', name: 'Choir' },
];
const PEOPLE = [
  { id: 'm1', name: 'Ana Horvat', email: 'ana@example.com' },
  {
    id: 'm2',
    name: 'Ben',
    email: 'ben@example.com',
    status: 'Bounced: Mailbox full',
    failed: true,
  },
  { id: 'm3', name: 'Cleo', email: null },
];

function open(overrides: Record<string, unknown> = {}) {
  const props = {
    visible: true,
    title: 'Email the link',
    groups: GROUPS,
    groupId: 'g1',
    onChooseGroup: vi.fn(),
    people: PEOPLE,
    chosen: new Set(['m1', 'm2']),
    onChosenChange: vi.fn(),
    making: false,
    onStartMaking: vi.fn(),
    newGroup: { name: '', people: '' },
    onNewGroupChange: vi.fn(),
    onPickFile: vi.fn(),
    onMake: vi.fn(),
    busy: false,
    error: null,
    sent: false,
    onSend: vi.fn(),
    onDismiss: vi.fn(),
    ...overrides,
  };
  renderBoard(<EmailRosterSheet {...props} />);
  return props;
}

describe('choosing who gets it', () => {
  it('lists the groups to choose from, and a new one', () => {
    const props = open();
    expect(screen.getByRole('radio', { name: 'Group, Year 9' }).getAttribute('aria-checked')).toBe(
      'true',
    );
    fireEvent.click(screen.getByRole('radio', { name: 'Group, Choir' }));
    expect(props.onChooseGroup).toHaveBeenCalledWith('g2');
    fireEvent.click(screen.getByRole('radio', { name: 'Group, New group' }));
    expect(props.onStartMaking).toHaveBeenCalled();
  });

  it('ticks people with an address, and says who has none', () => {
    const props = open();
    const ana = screen.getByRole('checkbox', { name: 'Ana Horvat, ana@example.com' });
    expect(ana.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(ana);
    expect(props.onChosenChange).toHaveBeenCalledWith(new Set(['m2']));
    expect(screen.queryByRole('checkbox', { name: /^Cleo/ })).toBeNull();
    expect(screen.getByText('No address')).toBeTruthy();
  });

  it('says what became of each person’s last email', () => {
    open();
    expect(screen.getByText('Bounced: Mailbox full')).toBeTruthy();
  });

  it('sends to the people ticked, and holds still while it does', () => {
    const props = open();
    fireEvent.click(screen.getByRole('button', { name: 'Email 2 people' }));
    expect(props.onSend).toHaveBeenCalled();
    cleanup();

    open({ busy: true });
    expect(screen.getByRole('button', { name: 'Sending…' }).getAttribute('aria-disabled')).toBe(
      'true',
    );
    cleanup();

    open({ chosen: new Set() });
    expect(
      screen.getByRole('button', { name: 'Email 0 people' }).getAttribute('aria-disabled'),
    ).toBe('true');
  });

  it('closes with Done once sent', () => {
    const props = open({ sent: true });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(props.onDismiss).toHaveBeenCalled();
  });

  it('says why the last attempt didn’t go', () => {
    open({ error: 'Kairos can send 100 emails a day for you, and today’s are used up.' });
    expect(
      screen.getByText('Kairos can send 100 emails a day for you, and today’s are used up.'),
    ).toBeTruthy();
  });
});

describe('making a group', () => {
  it('asks for a name and the people, pasted or from a file', () => {
    const props = open({ making: true, groupId: null, people: null });
    fireEvent.change(screen.getByLabelText('Group name'), { target: { value: 'Year 9' } });
    expect(props.onNewGroupChange).toHaveBeenLastCalledWith({ name: 'Year 9', people: '' });
    fireEvent.change(screen.getByLabelText('People, one a line: name, email'), {
      target: { value: 'Ana, ana@example.com' },
    });
    expect(props.onNewGroupChange).toHaveBeenLastCalledWith({
      name: '',
      people: 'Ana, ana@example.com',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Choose a .csv file' }));
    expect(props.onPickFile).toHaveBeenCalled();
  });

  it('makes it once it has a name and people', () => {
    open({ making: true, groupId: null, people: null });
    expect(
      screen.getByRole('button', { name: 'Make the group' }).getAttribute('aria-disabled'),
    ).toBe('true');
    cleanup();

    const props = open({
      making: true,
      groupId: null,
      people: null,
      newGroup: { name: 'Year 9', people: 'Ana, ana@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Make the group' }));
    expect(props.onMake).toHaveBeenCalled();
  });

  it('opens on making one when there is no group yet', () => {
    open({ groups: [], groupId: null, people: null, making: true });
    expect(
      screen.getByRole('radio', { name: 'Group, New group' }).getAttribute('aria-checked'),
    ).toBe('true');
  });
});
