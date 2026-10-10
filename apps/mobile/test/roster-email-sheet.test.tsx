// @vitest-environment jsdom
/**
 * The phone's side of emailing a roster (#580): `useRosterEmail` reads the coordinator's groups
 * and the chosen roster, makes a group from what was pasted, sends, and puts each email's outcome
 * on its person's row.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmailRosterSheet, ThemeProvider } from '@kairos/ui';
import { useRosterEmail } from '../src/roster-email-sheet';

vi.mock('../src/auth/session', () => ({
  useAuth: () => ({
    client: {
      auth: { getSession: async () => ({ data: { session: { access_token: 'tok' } } }) },
    },
  }),
}));

const API_URL = 'http://api.test';

interface Server {
  groups: { id: string; name: string; created_at: string }[];
  members: Record<string, unknown[]>;
  invitations: unknown[];
  sendStatus: number;
  requests: { method: string; path: string; body: unknown }[];
}
let server: Server;

const member = (id: string, name: string, email: string | null) => ({
  id,
  user_id: null,
  name,
  email,
  role: 'member',
  attributes: {},
});

const emailed = (membership: string, status: string, error: string | null = null) => ({
  id: `i-${membership}-${status}`,
  group_id: 'g1',
  membership_id: membership,
  job_id: 'job-1',
  email: `${membership}@example.com`,
  kind: 'availability_link',
  url: 'https://kairos.test/availability/tok',
  status,
  error,
  created_at: '2026-10-10T10:00:00Z',
  updated_at: '2026-10-10T10:00:00Z',
});

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = API_URL;
  server = {
    groups: [{ id: 'g1', name: 'Year 9', created_at: '2026-10-01T10:00:00Z' }],
    members: {
      g1: [
        member('m1', 'Ana Horvat', 'ana@example.com'),
        member('m2', 'Ben', 'ben@example.com'),
        member('m3', 'Cleo', null),
      ],
    },
    invitations: [emailed('m2', 'bounced', 'Mailbox full')],
    sendStatus: 201,
    requests: [],
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const path = new URL(url).pathname;
      const method = init.method ?? 'GET';
      const body = init.body === undefined ? undefined : JSON.parse(String(init.body));
      server.requests.push({ method, path, body });
      if (path === '/v1/groups' && method === 'GET') return Response.json({ data: server.groups });
      if (path === '/v1/groups' && method === 'POST') {
        const made = { id: 'g2', name: (body as { name: string }).name, created_at: 'now' };
        server.groups.push(made);
        server.members.g2 = [];
        return Response.json({ data: made }, { status: 201 });
      }
      const roster = /^\/v1\/groups\/(\w+)\/roster$/.exec(path);
      if (roster) {
        server.members[roster[1]!] = [member('m9', 'Dan', 'dan@example.com')];
        return Response.json({ data: { imported: [], skipped: [] } }, { status: 201 });
      }
      const members = /^\/v1\/groups\/(\w+)\/members$/.exec(path);
      if (members) return Response.json({ data: server.members[members[1]!] ?? [] });
      if (path.endsWith('/invitations') && method === 'GET') {
        return Response.json({ data: server.invitations });
      }
      if (path.endsWith('/invitations') && method === 'POST') {
        if (server.sendStatus !== 201) return new Response(null, { status: server.sendStatus });
        const ids = (body as { member_ids: string[] }).member_ids;
        return Response.json({ data: ids.map((id) => emailed(id, 'sent')) }, { status: 201 });
      }
      return new Response(null, { status: 404 });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete process.env.EXPO_PUBLIC_API_URL;
});

function Harness() {
  const roster = useRosterEmail({ jobId: 'job-1', kind: 'availability_link', linkId: 'link-1' });
  return (
    <ThemeProvider initial="light" systemScheme="light">
      <button onClick={roster.start}>Email a group</button>
      <EmailRosterSheet {...roster.sheet} title="Email the link" />
    </ThemeProvider>
  );
}

async function openSheet() {
  render(<Harness />);
  fireEvent.click(screen.getByText('Email a group'));
  await act(async () => {});
  await waitFor(() => expect(screen.getByRole('checkbox', { name: /^Ana Horvat/ })).toBeTruthy());
}

describe('useRosterEmail', () => {
  it('opens on the first group, with each person’s last outcome for this job', async () => {
    await openSheet();
    expect(screen.getByRole('radio', { name: 'Group, Year 9' }).getAttribute('aria-checked')).toBe(
      'true',
    );
    expect(screen.getByText('Bounced: Mailbox full')).toBeTruthy();
    expect(
      screen
        .getByRole('checkbox', { name: 'Ana Horvat, ana@example.com' })
        .getAttribute('aria-checked'),
    ).toBe('true');
    expect(screen.getByText('No address')).toBeTruthy();
  });

  it('sends the link to those ticked, and says each one’s outcome', async () => {
    await openSheet();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ben, ben@example.com' }));
    fireEvent.click(screen.getByRole('button', { name: 'Email 1 person' }));
    await act(async () => {});
    expect(server.requests.at(-1)).toEqual({
      method: 'POST',
      path: '/v1/groups/g1/invitations',
      body: { job_id: 'job-1', kind: 'availability_link', link_id: 'link-1', member_ids: ['m1'] },
    });
    expect(await screen.findByText('Sent')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Done' })).toBeTruthy();
  });

  it('says when today’s emails are used up', async () => {
    server.sendStatus = 429;
    await openSheet();
    fireEvent.click(screen.getByRole('button', { name: 'Email 2 people' }));
    expect(
      await screen.findByText(
        'Kairos can send 100 emails a day for you, and today’s are used up. Try again tomorrow.',
      ),
    ).toBeTruthy();
  });

  it('makes a group from pasted lines, then lists its roster', async () => {
    await openSheet();
    fireEvent.click(screen.getByRole('radio', { name: 'Group, New group' }));
    fireEvent.change(screen.getByLabelText('Group name'), { target: { value: 'Choir' } });
    fireEvent.change(screen.getByLabelText('People, one a line: name, email'), {
      target: { value: 'Dan, dan@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Make the group' }));
    await act(async () => {});
    expect(server.requests).toContainEqual({
      method: 'POST',
      path: '/v1/groups/g2/roster',
      body: { csv: 'name,email\nDan,dan@example.com\n' },
    });
    expect(await screen.findByRole('checkbox', { name: 'Dan, dan@example.com' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Group, Choir' }).getAttribute('aria-checked')).toBe(
      'true',
    );
  });

  it('opens on making one when the coordinator has no group yet', async () => {
    server.groups = [];
    render(<Harness />);
    fireEvent.click(screen.getByText('Email a group'));
    await act(async () => {});
    expect(await screen.findByRole('radio', { name: 'Group, New group' })).toBeTruthy();
    expect(screen.getByLabelText('Group name')).toBeTruthy();
  });
});
