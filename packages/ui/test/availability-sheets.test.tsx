// @vitest-environment jsdom
/**
 * The coordinator's side of an availability link (#469, D-2): making the job's one link, and
 * saying whose an answer is when its name is nobody's in the job. And a respondent's other way
 * to answer it (#525): sharing their calendar.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { AnswerMatchSheet } from '../src/schedule/AnswerMatchSheet';
import { AvailabilityLinkSheet } from '../src/schedule/AvailabilityLinkSheet';
import { ShareCalendarSheet } from '../src/availability/ShareCalendarSheet';

afterEach(cleanup);

const VALUE = {
  name: 'Availability, 7 Sept – 11 Sept',
  from: { hour: 8, minute: 0 },
  to: { hour: 20, minute: 0 },
};

function openLink(overrides: Record<string, unknown> = {}) {
  const props = {
    visible: true,
    value: VALUE,
    onChange: vi.fn(),
    busy: false,
    error: null,
    onMake: vi.fn(),
    onDismiss: vi.fn(),
    locale: 'en-GB',
    ...overrides,
  };
  renderBoard(<AvailabilityLinkSheet {...props} />);
  return props;
}

describe('AvailabilityLinkSheet', () => {
  it('says the link is for everyone, and that its hours bound the job', () => {
    openLink();
    expect(
      screen.getByText(
        'Everyone in the job gets the same link and marks when they’re busy, without an account. Sessions are placed only inside the daily hours below.',
      ),
    ).toBeTruthy();
  });

  it('arrives filled in: a name, and the hours as values that open', () => {
    openLink();
    expect(screen.getByLabelText('Link name')).toHaveProperty('value', VALUE.name);
    expect(screen.getByLabelText('Daily from, 08:00')).toBeTruthy();
    expect(screen.getByLabelText('Daily to, 20:00')).toBeTruthy();
  });

  it('makes the link, and holds still while it is being made', () => {
    const props = openLink();
    fireEvent.click(screen.getByRole('button', { name: 'Make the link' }));
    expect(props.onMake).toHaveBeenCalled();
    cleanup();

    openLink({ busy: true });
    expect(screen.getByRole('button', { name: 'Making…' }).getAttribute('aria-disabled')).toBe(
      'true',
    );
  });

  it('says why no link was made', () => {
    openLink({ error: 'Couldn’t make the link. Nothing was sent; try again.' });
    expect(screen.getByText('Couldn’t make the link. Nothing was sent; try again.')).toBeTruthy();
  });
});

const PEOPLE = [
  { key: 'ana', name: 'Ana', detail: '1 session' },
  { key: 'ben', name: 'Ben', detail: '2 sessions' },
];

function openMatch(overrides: Record<string, unknown> = {}) {
  const props = {
    visible: true,
    label: 'Benjamin',
    via: 'link' as const,
    people: PEOPLE,
    value: undefined,
    onChoose: vi.fn(),
    onDismiss: vi.fn(),
    ...overrides,
  };
  renderBoard(<AnswerMatchSheet {...props} />);
  return props;
}

describe('AnswerMatchSheet', () => {
  it('names the answer, then offers nobody before each person with their sessions', () => {
    openMatch();
    expect(
      screen.getByText('“Benjamin” answered the link. Which person in the job is it?'),
    ).toBeTruthy();
    expect(screen.getAllByRole('radio').map((row) => row.getAttribute('aria-label'))).toEqual([
      'Nobody in this job',
      'Ana, 1 session',
      'Ben, 2 sessions',
    ]);
  });

  it('chooses a person, or nobody', () => {
    const props = openMatch();
    fireEvent.click(screen.getByRole('radio', { name: 'Ben, 2 sessions' }));
    expect(props.onChoose).toHaveBeenLastCalledWith('ben');
    fireEvent.click(screen.getByRole('radio', { name: 'Nobody in this job' }));
    expect(props.onChoose).toHaveBeenLastCalledWith(null);
  });

  it('marks the person already chosen', () => {
    openMatch({ value: 'ana' });
    expect(screen.getByRole('radio', { name: 'Ana, 1 session' }).getAttribute('aria-checked')).toBe(
      'true',
    );
  });

  it('says a shared calendar by its owner’s name', () => {
    openMatch({ via: 'calendar', label: 'Cleo' });
    expect(
      screen.getByText('Cleo shared their calendars. Which person in the job is it?'),
    ).toBeTruthy();
  });
});

function openShare(overrides: Record<string, unknown> = {}) {
  const props = {
    visible: true,
    signedInAs: null,
    email: '',
    onEmailChange: vi.fn(),
    code: '',
    onCodeChange: vi.fn(),
    codeSent: false,
    busy: false,
    error: null,
    onSendCode: vi.fn(),
    onVerifyCode: vi.fn(),
    onGoogle: vi.fn(),
    onShare: vi.fn(),
    onDismiss: vi.fn(),
    ...overrides,
  };
  renderBoard(<ShareCalendarSheet {...props} />);
  return props;
}

describe('ShareCalendarSheet', () => {
  const disabled = (name: string) =>
    screen.getByRole('button', { name }).getAttribute('aria-disabled');

  it('says what is shared and what never is, before anything else', () => {
    openShare();
    expect(
      screen.getByText(
        'Whoever sent the link sees when you’re busy over these dates, from all your calendars except subscribed ones. Never what, where, notes or calendar names.',
      ),
    ).toBeTruthy();
  });

  it('signs a visitor in by a mailed code or Google, and offers no share yet', () => {
    const props = openShare({ email: 'priya@school.example' });
    expect(screen.queryByRole('button', { name: 'Share busy times' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Email me a code' }));
    expect(props.onSendCode).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));
    expect(props.onGoogle).toHaveBeenCalled();
  });

  it('holds the code until it is whole', () => {
    openShare({ email: 'a@b.c', codeSent: true, code: '1234' });
    expect(disabled('Continue with this code')).toBe('true');
    cleanup();
    const props = openShare({ email: 'a@b.c', codeSent: true, code: '12345678' });
    fireEvent.click(screen.getByRole('button', { name: 'Continue with this code' }));
    expect(props.onVerifyCode).toHaveBeenCalled();
  });

  it('signed in, says who, and shares on one confirm', () => {
    const props = openShare({ signedInAs: 'priya@school.example' });
    expect(screen.getByText(/^Signed in as priya@school.example\./)).toBeTruthy();
    expect(screen.queryByLabelText('Email address')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Share busy times' }));
    expect(props.onShare).toHaveBeenCalled();
  });
});
