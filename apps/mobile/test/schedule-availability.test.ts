import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SolveRequest } from '@kairos/contracts';
import { encodeSlots } from '@kairos/ui';
import { buildSolveRequest, rosterOf, type JobDraft } from '../src/schedule-job';
import {
  answersOf,
  gridOf,
  makeAvailabilityLink,
  openLink,
  preferringPeople,
  readAvailability,
  withAvailability,
  type AvailabilityLink,
  type AvailabilityResponse,
  type SharedFreeBusy,
} from '../src/schedule-availability';

/** Monday 7 to Friday 11 September 2026, Zagreb; three people. */
const DRAFT: JobDraft = {
  timeZone: 'Europe/Zagreb',
  firstDay: '2026-09-07',
  lastDay: '2026-09-11',
  sessions: [
    { key: 's1', name: 'Maths', durationMin: 120, people: ['Ana Horvat', 'Ben'] },
    { key: 's2', name: 'Physics', durationMin: 90, people: ['Ben', 'Cleo'] },
  ],
  rooms: [],
  rules: [],
};
const ROSTER = rosterOf(DRAFT);

function request(): SolveRequest {
  const built = buildSolveRequest(DRAFT);
  if (!built.ok) throw new Error('the fixture draft should build');
  return built.request;
}

const LINK: AvailabilityLink = {
  id: 'link-1',
  job_id: 'job-1',
  token: 'tok',
  job_name: 'Availability, 7–11 Sept',
  window: { start: '08:00', end: '18:00' },
  slot_minutes: 30,
  expires_at: '2026-09-12T22:00:00Z',
  created_at: '2026-09-01T10:00:00Z',
  path: '/availability/tok',
  url: 'https://kairos.test/availability/tok',
};

const GRID = gridOf(request(), LINK);
/** Five days of 30-minute slots. */
const SLOTS = 5 * 48;
/** Monday 08:00–18:00 in Zagreb: slots 16 to 35. */
const MONDAY = encodeSlots(new Set(Array.from({ length: 20 }, (_, i) => 16 + i)), SLOTS);
const NOTHING = encodeSlots(new Set(), SLOTS);

function response(
  id: string,
  label: string,
  slots: string,
  avoid: string | null = null,
): AvailabilityResponse {
  return {
    id,
    link_id: 'link-1',
    respondent_label: label,
    slots,
    avoid,
    expires_at: LINK.expires_at,
    created_at: '2026-09-02T10:00:00Z',
    updated_at: '2026-09-02T10:00:00Z',
  };
}

const CLEO_SHARES: SharedFreeBusy = {
  user_id: 'user-9',
  display_name: 'Cleo',
  email: 'cleo@example.com',
  shared_at: '2026-09-02T11:00:00Z',
  busy: [{ start: '2026-09-08T07:00:00Z', end: '2026-09-08T09:00:00Z' }],
};

describe('answersOf', () => {
  it('reads a response by its label and a shared calendar by its owner’s name', () => {
    const answers = answersOf([response('r1', 'Ana Horvat', MONDAY)], [CLEO_SHARES]);

    expect(answers).toEqual([
      { key: 'response:r1', label: 'Ana Horvat', slots: MONDAY },
      {
        key: 'calendar:user-9',
        label: 'Cleo',
        busy: [
          {
            startMs: Date.parse('2026-09-08T07:00:00Z'),
            endMs: Date.parse('2026-09-08T09:00:00Z'),
          },
        ],
      },
    ]);
  });

  it('names a sharer with no display name by their address', () => {
    const [answer] = answersOf([], [{ ...CLEO_SHARES, display_name: null }]);
    expect(answer!.label).toBe('cleo@example.com');
  });
});

describe('readAvailability', () => {
  it('gives an answer to the person of that name, case and spacing aside', () => {
    const read = readAvailability(
      ROSTER,
      answersOf([response('r1', '  ana   HORVAT ', MONDAY)], []),
      {},
      GRID,
    );

    expect(Object.keys(read.answers)).toEqual(['p1']);
    expect(read.unmatched).toEqual([]);
  });

  it('lists an answer whose name is nobody’s in the job, and guesses nothing', () => {
    const read = readAvailability(
      ROSTER,
      answersOf([response('r1', 'Ana H', MONDAY)], []),
      {},
      GRID,
    );

    expect(read.answers).toEqual({});
    expect(read.unmatched.map((answer) => answer.label)).toEqual(['Ana H']);
  });

  it('gives it to whoever the coordinator said, or to nobody', () => {
    const answers = answersOf(
      [response('r1', 'Ana H', MONDAY), response('r2', 'A stranger', NOTHING)],
      [],
    );

    const read = readAvailability(
      ROSTER,
      answers,
      { 'response:r1': 'ana horvat', 'response:r2': null },
      GRID,
    );

    expect(Object.keys(read.answers)).toEqual(['p1']);
    expect(read.unmatched).toEqual([]);
  });

  it('asks again about an answer given to someone since taken out of the job', () => {
    const read = readAvailability(
      ROSTER,
      answersOf([response('r1', 'Ana H', MONDAY)], []),
      { 'response:r1': 'dora' },
      GRID,
    );

    expect(read.unmatched.map((answer) => answer.key)).toEqual(['response:r1']);
  });

  it('says an answer sent for other dates is out of date, rather than reading it', () => {
    const fourDays = encodeSlots(new Set([16]), 4 * 48);
    const read = readAvailability(
      ROSTER,
      answersOf([response('r1', 'Ben', fourDays)], []),
      {},
      GRID,
    );

    expect(read.answers).toEqual({});
    expect([...read.outOfDate]).toEqual(['p2']);
  });

  it('is not out of date where the person has also answered for these dates', () => {
    const fourDays = encodeSlots(new Set([16]), 4 * 48);
    const read = readAvailability(
      ROSTER,
      answersOf([response('r1', 'Ben', fourDays), response('r2', 'Ben', NOTHING)], []),
      {},
      GRID,
    );

    expect(Object.keys(read.answers)).toEqual(['p2']);
    expect(read.outOfDate.size).toBe(0);
  });
});

describe('withAvailability', () => {
  const read = readAvailability(
    ROSTER,
    answersOf([response('r1', 'Ana Horvat', MONDAY)], [CLEO_SHARES]),
    {},
    GRID,
  );
  const busyOf = (id: string) =>
    withAvailability(request(), read, GRID).participants.find((it) => it.id === id)!.busy;

  it('makes someone busy all Monday who marked it so (the issue’s manual check)', () => {
    // Midnight to 08:00 and 18:00 to midnight were never offered; 08:00–18:00 was marked.
    expect(busyOf('p1')[0]).toEqual({
      start: '2026-09-06T22:00:00.000Z',
      end: '2026-09-08T06:00:00.000Z',
    });
  });

  it('closes the hours outside the link’s window for someone who hasn’t answered', () => {
    expect(busyOf('p2')[0]).toEqual({
      start: '2026-09-06T22:00:00.000Z',
      end: '2026-09-07T06:00:00.000Z',
    });
    expect(busyOf('p2')).toHaveLength(6);
  });

  it('adds a shared calendar’s busy time', () => {
    // Tuesday 09:00–11:00 Zagreb, inside the window.
    expect(busyOf('p3')).toContainEqual({
      start: '2026-09-08T07:00:00.000Z',
      end: '2026-09-08T09:00:00.000Z',
    });
  });

  it('changes nothing else in the request', () => {
    const sent = withAvailability(request(), read, GRID);
    expect({ ...sent, participants: [] }).toEqual({ ...request(), participants: [] });
  });

  it('makes an optional person busy from their answer, with nobody required (#489)', () => {
    // The evening everyone is invited to and nobody must come to.
    const evening: JobDraft = {
      ...DRAFT,
      sessions: [
        {
          key: 's1',
          name: 'Evening',
          durationMin: 120,
          people: [],
          optional: ['Ana Horvat', 'Ben'],
        },
      ],
    };
    const built = buildSolveRequest(evening);
    if (!built.ok) throw new Error('an everyone-optional session should build');
    expect(built.request.sessions[0]).toMatchObject({
      participants: [],
      optional_participants: ['p1', 'p2'],
    });
    const sent = withAvailability(
      built.request,
      readAvailability(
        rosterOf(evening),
        answersOf([response('r1', 'Ana Horvat', MONDAY)], []),
        {},
        GRID,
      ),
      GRID,
    );
    expect(sent.participants.find((it) => it.id === 'p1')!.busy[0]).toEqual({
      start: '2026-09-06T22:00:00.000Z',
      end: '2026-09-08T06:00:00.000Z',
    });
  });
});

describe('preferred times (#383)', () => {
  /** Tuesday 08:00–10:00 in Zagreb: slots 64 to 67. */
  const TUESDAY_MORNING = encodeSlots(new Set([64, 65, 66, 67]), SLOTS);
  const read = readAvailability(
    ROSTER,
    answersOf(
      [response('r1', 'Ana Horvat', NOTHING, TUESDAY_MORNING), response('r2', 'Ben', NOTHING)],
      [],
    ),
    {},
    GRID,
  );

  it('sends a person’s rather-not times as preferences that avoid them', () => {
    const sent = withAvailability(request(), read, GRID);
    expect(sent.participants.find((it) => it.id === 'p1')!.preferences).toEqual([
      {
        interval: { start: '2026-09-08T06:00:00.000Z', end: '2026-09-08T08:00:00.000Z' },
        score: -1,
      },
    ]);
  });

  it('sends none for someone who marked no rather-not time', () => {
    const sent = withAvailability(request(), read, GRID);
    expect(sent.participants.find((it) => it.id === 'p2')).not.toHaveProperty('preferences');
  });

  it('names whose preferences there are, in the roster’s order', () => {
    expect(preferringPeople(ROSTER, read)).toEqual(['Ana Horvat']);
    expect(preferringPeople(ROSTER, readAvailability(ROSTER, [], {}, GRID))).toEqual([]);
  });
});

describe('openLink', () => {
  const now = Date.parse('2026-09-05T12:00:00Z');

  it('is the newest link still open', () => {
    const older = { ...LINK, id: 'link-0' };
    expect(openLink([LINK, older], now)?.id).toBe('link-1');
  });

  it('is none once every link has closed', () => {
    expect(openLink([{ ...LINK, expires_at: '2026-09-05T11:00:00Z' }], now)).toBeNull();
  });
});

describe('makeAvailabilityLink', () => {
  const API_URL = 'http://api.test';

  beforeEach(() => {
    process.env.EXPO_PUBLIC_API_URL = API_URL;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.EXPO_PUBLIC_API_URL;
  });

  it('asks for a link with its name and daily hours', async () => {
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) =>
        new Response(JSON.stringify({ data: LINK }), {
          status: 201,
          headers: { 'content-type': 'application/json' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    expect(await makeAvailabilityLink('token-1', 'job-1', '  Exams   week ', LINK.window)).toEqual({
      ok: true,
      job: LINK,
    });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`${API_URL}/v1/schedule-jobs/job-1/availability-links`);
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ name: 'Exams week', window: LINK.window });
  });
});
