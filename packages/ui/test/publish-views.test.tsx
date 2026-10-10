// @vitest-environment jsdom
/**
 * Publishing a schedule (#365, D-3): the sheet that publishes, the section that hands out the
 * feed's link, and the confirmation in front of withdrawing it. The calls and their order are the
 * job screen's (`apps/mobile/test/schedule-job-screen.test.tsx`); this is what each one says.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { PublishSheet } from '../src/schedule/PublishSheet';
import { PublishedFeed } from '../src/schedule/PublishedFeed';
import { WithdrawFeedSheet } from '../src/schedule/WithdrawFeedSheet';

afterEach(cleanup);

function openPublish(overrides: Partial<Parameters<typeof PublishSheet>[0]> = {}) {
  const props = {
    visible: true,
    rank: 2,
    replacing: null,
    name: '',
    onChangeName: vi.fn(),
    busy: false,
    error: null,
    onPublish: vi.fn(),
    onDismiss: vi.fn(),
    ...overrides,
  };
  renderBoard(<PublishSheet {...props} />);
  return props;
}

describe('PublishSheet', () => {
  it('says what a first publish sends out, and never people’s names', () => {
    const props = openPublish();
    expect(screen.getByText('Publish schedule 2')).toBeTruthy();
    expect(
      screen.getByText(
        'Every session goes into one feed, with its room; people’s names never do. Anyone with the link can subscribe in their own calendar app, without Kairos.',
      ),
    ).toBeTruthy();
    expect(screen.getByPlaceholderText('Kairos schedule')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Calendar name'), { target: { value: 'Exam week' } });
    expect(props.onChangeName).toHaveBeenCalledWith('Exam week');
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(props.onPublish).toHaveBeenCalled();
  });

  it('names a job’s only schedule without a rank', () => {
    openPublish({ rank: null });
    expect(screen.getByText('Publish this schedule')).toBeTruthy();
  });

  it('says subscribers’ events move when another rank replaces the live one', () => {
    openPublish({ rank: 2, replacing: 1 });
    expect(
      screen.getByText(
        'Everyone subscribed sees their events move to schedule 2. The link stays the same.',
      ),
    ).toBeTruthy();
  });

  it('holds still while publishing, and says why the last attempt failed', () => {
    openPublish({ busy: true, error: 'Couldn’t publish. Nothing was sent; try again.' });
    expect(screen.getByRole('button', { name: 'Publishing…' }).getAttribute('aria-disabled')).toBe(
      'true',
    );
    expect(screen.getByText('Couldn’t publish. Nothing was sent; try again.')).toBeTruthy();
  });
});

describe('PublishedFeed', () => {
  const ROWS = [
    { key: 'v2', label: 'Version 2 · Schedule 2', detail: 'Mon, 5 Oct, 14:05' },
    { key: 'v1', label: 'Version 1 · Schedule 1', detail: 'Mon, 5 Oct, 13:40' },
  ];

  function renderFeed(overrides: Partial<Parameters<typeof PublishedFeed>[0]> = {}) {
    const props = {
      sentence: 'Schedule 2 is published · version 2 · Mon, 5 Oct, 14:05',
      url: 'https://api.example/v1/feeds/tok.ics',
      versions: ROWS,
      copied: false,
      onCopy: vi.fn(),
      onShare: vi.fn(),
      onWithdraw: vi.fn(),
      ...overrides,
    };
    renderBoard(<PublishedFeed {...props} />);
    return props;
  }

  it('shows the link with Copy, Share and Withdraw, and lists the versions', () => {
    const props = renderFeed();
    expect(screen.getByText('https://api.example/v1/feeds/tok.ics')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw the feed' }));
    expect(props.onCopy).toHaveBeenCalled();
    expect(props.onShare).toHaveBeenCalled();
    expect(props.onWithdraw).toHaveBeenCalled();
    expect(screen.getByLabelText('Version 1 · Schedule 1, Mon, 5 Oct, 13:40')).toBeTruthy();
  });

  it('says the link was copied, and draws no Share where there is no share sheet', () => {
    renderFeed({ copied: true, onShare: undefined });
    expect(screen.getByRole('button', { name: 'Link copied' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
  });

  it('shares the link when it is pressed, and copies it where there is no share sheet (#593)', () => {
    const props = renderFeed();
    fireEvent.click(
      screen.getByRole('button', { name: 'Feed link, https://api.example/v1/feeds/tok.ics' }),
    );
    expect(props.onShare).toHaveBeenCalled();
    expect(props.onCopy).not.toHaveBeenCalled();
    cleanup();

    const desktop = renderFeed({ onShare: undefined });
    fireEvent.click(
      screen.getByRole('button', { name: 'Feed link, https://api.example/v1/feeds/tok.ics' }),
    );
    expect(desktop.onCopy).toHaveBeenCalled();
  });

  it('offers to email a group the feed where it can be (#580)', () => {
    const onEmail = vi.fn();
    renderFeed({ onEmail });
    fireEvent.click(screen.getByRole('button', { name: 'Email a group' }));
    expect(onEmail).toHaveBeenCalled();
    cleanup();

    renderFeed();
    expect(screen.queryByRole('button', { name: 'Email a group' })).toBeNull();
  });

  it('lists no versions while there is only one', () => {
    renderFeed({ versions: ROWS.slice(1) });
    expect(screen.queryByText('Versions')).toBeNull();
  });

  it('offers no link and no Withdraw once withdrawn, keeping the versions', () => {
    renderFeed({ sentence: 'The feed is withdrawn.', url: null });
    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Withdraw the feed' })).toBeNull();
    expect(screen.getByText('Versions')).toBeTruthy();
  });
});

describe('WithdrawFeedSheet', () => {
  it('says what withdrawing does before it is confirmed', () => {
    const onConfirm = vi.fn();
    renderBoard(
      <WithdrawFeedSheet
        visible
        busy={false}
        error={null}
        onConfirm={onConfirm}
        onDismiss={vi.fn()}
      />,
    );
    expect(screen.getByText(/^The link stops working for everyone who has it/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw' }));
    expect(onConfirm).toHaveBeenCalled();
  });
});
