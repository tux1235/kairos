/**
 * A submitted Schedule Job and what came back (#364, D-1, NFR-4): the calls, and the result in
 * the coordinator's words.
 *
 * **Names come from the draft, not the job.** A request carries keys (`s3`, `r1`, `p12`) and
 * nothing else, so `nameBookOf` reads them off the draft at the moment it is submitted. A job read
 * back later without its draft can say when, but not what or who — which is why the result screen
 * shows only the job just made.
 *
 * **The explanation is written here, not shown as the solver sent it.** `most_valuable_relaxation`
 * is a developer's sentence with keys and constraint names in it; the structured violations are
 * the truth, and each rule's reading is built from them in the form's own terms: the rule as the
 * Rules list names it, the person by name, a length in days and hours.
 *
 * What each violation's `magnitude` measures is the solver's (`services/solver/app/solve.py`):
 * `compactness` is the minutes from a person's first session to the end of their last,
 * `max_sessions_per_day` the sessions over the cap summed across the job, `fair_load` a person's
 * sessions on their busiest day, and `minimise_span` the minutes from the first session to the
 * end of the last. Only the ratios of penalties mean anything, so no number is shown as a score.
 */
import { civilAt, civilKey, localDayNumber } from '@kairos/core';
import type {
  JobStatus,
  SoftConstraint,
  SoftConstraintType,
  Solution,
  SolveRequest,
  Violation,
} from '@kairos/contracts';
import { apiFetch } from './auth/api';
import { PRIORITY_WEIGHT, rosterOf, type JobDraft, type Priority } from './schedule-job';

/** `ScheduleJob` in `openapi.yaml` (#360). Mirrored by hand until the client types are generated. */
export interface ScheduleJob {
  id: string;
  /** `draft` (#469): saved without solving, or edited since its last solve. */
  status: JobStatus | 'draft';
  /** #469: how many times the job has been queued, from 1. */
  revision?: number;
  /** 0–1: the share of the solver's time budget used, not work done. */
  progress: number;
  solver_version: string | null;
  /** Why the job is `infeasible` or `failed`, in a sentence fit to show; null otherwise. */
  error: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

/** `ScheduleJobDetail`: the job with its request and ranked solutions, best first. */
export interface ScheduleJobDetail extends ScheduleJob {
  spec: SolveRequest;
  solutions: Solution[];
}

/**
 * How long the solver takes at most, for the progress reading: 20 s for rank 1 and 10 s for each
 * of two alternatives (`services/solver/app/solve.py`; the API's `EXPECTED_SOLVE_MS`, #415).
 */
export const SOLVER_BUDGET_SECONDS = 40;

/** Every key a request carries, to the name the coordinator gave it. */
export interface NameBook {
  sessions: Record<string, string>;
  rooms: Record<string, string>;
  people: Record<string, string>;
}

export function nameBookOf(draft: JobDraft): NameBook {
  return {
    sessions: Object.fromEntries(
      draft.sessions.map((session) => [session.key, session.name.trim() || 'Untitled session']),
    ),
    rooms: Object.fromEntries(
      draft.rooms.map((room) => [room.key, room.name.trim() || 'Untitled room']),
    ),
    people: Object.fromEntries(rosterOf(draft).map((person) => [person.key, person.name])),
  };
}

export type JobCallOutcome<T> =
  | { ok: true; job: T }
  /** No API in this build. */
  | { ok: false; reason: 'unconfigured' }
  /** The API did not answer, or refused. */
  | { ok: false; reason: 'unavailable' };

export async function callJobs<T>(token: string, path: string, init?: RequestInit) {
  if (process.env.EXPO_PUBLIC_API_URL === undefined) {
    return { ok: false, reason: 'unconfigured' } as const;
  }
  try {
    const response = await apiFetch(path, token, init);
    if (!response.ok) return { ok: false, reason: 'unavailable' } as const;
    return { ok: true, job: ((await response.json()) as { data: T }).data } as const;
  } catch {
    return { ok: false, reason: 'unavailable' } as const;
  }
}

/** `POST /v1/schedule-jobs`: queued at once, answered `202`. Run `/validate` first. */
export function submitJob(
  token: string,
  request: SolveRequest,
): Promise<JobCallOutcome<ScheduleJob>> {
  return callJobs(token, '/v1/schedule-jobs', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(request),
  });
}

export function readJob(token: string, id: string): Promise<JobCallOutcome<ScheduleJobDetail>> {
  return callJobs(token, `/v1/schedule-jobs/${encodeURIComponent(id)}`);
}

/**
 * `POST /v1/schedule-jobs?solve=false` (#469): saved as a `draft`, answered `201`. Nothing runs;
 * the job has an id, so availability links can be made for it.
 */
export function saveDraftJob(
  token: string,
  request: SolveRequest,
): Promise<JobCallOutcome<ScheduleJob>> {
  return callJobs(token, '/v1/schedule-jobs?solve=false', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(request),
  });
}

/** Editing or solving a job can also be refused because the solver has it now (`409`). */
export type JobChangeOutcome = JobCallOutcome<ScheduleJob> | { ok: false; reason: 'solving' };

async function changeJob(
  token: string,
  path: string,
  init: RequestInit,
): Promise<JobChangeOutcome> {
  if (process.env.EXPO_PUBLIC_API_URL === undefined) return { ok: false, reason: 'unconfigured' };
  try {
    const response = await apiFetch(path, token, init);
    if (response.status === 409) return { ok: false, reason: 'solving' };
    if (!response.ok) return { ok: false, reason: 'unavailable' };
    return { ok: true, job: ((await response.json()) as { data: ScheduleJob }).data };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

/** `PATCH /v1/schedule-jobs/{id}` (#469, ADR-029): the request replaced whole; a draft again. */
export function editJob(token: string, id: string, spec: SolveRequest): Promise<JobChangeOutcome> {
  return changeJob(token, `/v1/schedule-jobs/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ spec }),
  });
}

/**
 * `POST /v1/schedule-jobs/{id}/solve` (#469): queued again under the same id, as its next
 * revision, so its links, answers and feed stay with it. Answered `202`.
 */
export function solveJob(token: string, id: string): Promise<JobChangeOutcome> {
  return changeJob(token, `/v1/schedule-jobs/${encodeURIComponent(id)}/solve`, { method: 'POST' });
}

/**
 * `PublishedSchedule` in `openapi.yaml` (#456, ADR-023): one version of the job's feed. Mirrored by
 * hand, like `ScheduleJob`. Versions count per job, so publishing another rank of the same job is
 * the next version behind the same token, and a subscriber's events move rather than double.
 */
export interface PublishedSchedule {
  id: string;
  job_id: string;
  /** The rank of the solution this version published. */
  rank: number;
  version: number;
  /** Whoever has it can read the feed; shown only to the coordinator. */
  ics_feed_token: string;
  /** What this version called the schedule (#503); `null` when it reads "Kairos schedule". */
  name?: string | null;
  published_at: string;
  /** When the feed was withdrawn; every version behind the token stops being served. */
  revoked_at: string | null;
  /** `/v1/feeds/<token>.ics`, on the API's base. */
  feed_path: string;
}

/**
 * `POST /v1/schedule-jobs/{id}/publish` (#365): the solution at `rank` becomes the job's next
 * version. The feed shows what the draft called each session and room, so they travel with it;
 * people's names never do, because the feed is public (ADR-023). A blank name is left out and the
 * feed reads the server's `Kairos schedule`.
 */
export function publishJob(
  token: string,
  jobId: string,
  rank: number,
  name: string,
  names: NameBook,
): Promise<JobCallOutcome<PublishedSchedule>> {
  const calendarName = name.replace(/\s+/g, ' ').trim();
  return callJobs(token, `/v1/schedule-jobs/${encodeURIComponent(jobId)}/publish`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      rank,
      ...(calendarName && { name: calendarName }),
      sessions: names.sessions,
      rooms: names.rooms,
    }),
  });
}

/** `GET /v1/schedule-jobs/{id}/published`: every version, newest first. */
export function listPublished(
  token: string,
  jobId: string,
): Promise<JobCallOutcome<PublishedSchedule[]>> {
  return callJobs(token, `/v1/schedule-jobs/${encodeURIComponent(jobId)}/published`);
}

/**
 * `GET /v1/published-schedules` (#503): each job's live version, most recently published first.
 * What the Published list (#542) finds again after the app has closed.
 */
export function listLiveFeeds(token: string): Promise<JobCallOutcome<PublishedSchedule[]>> {
  return callJobs(token, '/v1/published-schedules');
}

/** `DELETE /v1/schedule-jobs/{id}/feed`: the link stops answering. Answered `204`, no body. */
export async function withdrawFeed(
  token: string,
  jobId: string,
): Promise<{ ok: true } | Exclude<JobCallOutcome<never>, { ok: true }>> {
  if (process.env.EXPO_PUBLIC_API_URL === undefined) return { ok: false, reason: 'unconfigured' };
  try {
    const response = await apiFetch(`/v1/schedule-jobs/${encodeURIComponent(jobId)}/feed`, token, {
      method: 'DELETE',
    });
    return response.ok ? { ok: true } : { ok: false, reason: 'unavailable' };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

/**
 * The address a subscriber is given: https, which Google Calendar's "From URL" takes and every
 * chat app makes tappable. `null` in a build with no API.
 */
export function feedUrl(published: PublishedSchedule): string | null {
  const base = process.env.EXPO_PUBLIC_API_URL;
  return base === undefined ? null : new URL(published.feed_path, base).toString();
}

/** The version subscribers are reading, or `null` when nothing is published or it was withdrawn. */
export function liveVersion(versions: readonly PublishedSchedule[]): PublishedSchedule | null {
  const [newest] = versions;
  return newest !== undefined && newest.revoked_at === null ? newest : null;
}

/**
 * Whether `version` was published from the job's current solve (#469). A version doesn't say which
 * revision it came from, but one published from this solve was published after it finished; one
 * from an earlier solve, before. A schedule of the same rank is then a new schedule to publish.
 */
export function publishedFromThisSolve(
  version: PublishedSchedule,
  job: Pick<ScheduleJob, 'finished_at'>,
): boolean {
  return (
    job.finished_at === null || Date.parse(version.published_at) >= Date.parse(job.finished_at)
  );
}

/** When a version was published, in the coordinator's own zone: `Mon, 5 Oct, 14:05`. */
export function publishedAtLabel(iso: string, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
}

/** One placed session, named. */
export interface TimetableEntry {
  id: string;
  name: string;
  startMs: number;
  endMs: number;
  /** The room's name, when the session was given one. */
  room?: string;
  /** How many come: everyone required, and everyone invited the schedule doesn't leave out. */
  people: number;
  /** Who is invited but can't come (#489, `Assignment.absent`), by name. Absent when nobody. */
  absent?: string[];
}

export function timetableOf(
  solution: Solution,
  request: SolveRequest,
  names: NameBook,
): TimetableEntry[] {
  const sessions = new Map(request.sessions.map((session) => [session.id, session]));
  return solution.assignments
    .map((assignment): TimetableEntry => {
      const room =
        assignment.resource_id === undefined ? undefined : names.rooms[assignment.resource_id];
      const session = sessions.get(assignment.session_id);
      const absent = (assignment.absent ?? []).map((id) => names.people[id] ?? 'One person');
      return {
        id: assignment.session_id,
        name: names.sessions[assignment.session_id] ?? 'Untitled session',
        startMs: Date.parse(assignment.start),
        endMs: Date.parse(assignment.end),
        ...(room !== undefined && { room }),
        people:
          (session?.participants.length ?? 0) +
          (session?.optional_participants?.length ?? 0) -
          absent.length,
        ...(absent.length > 0 && { absent }),
      };
    })
    .sort((a, b) => a.startMs - b.startMs || a.name.localeCompare(b.name));
}

/**
 * Who can't come, as a sentence's subject: up to three by name, then a count, so a row and a
 * sentence stay one line's worth however many an evening for thirty leaves out.
 */
export function whoLabel(names: readonly string[]): string {
  if (names.length > 3) return `${names.length} people`;
  if (names.length < 2) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/**
 * Who the schedule leaves out (#489, ADR-027), for How it went: `null` when everyone invited
 * comes. One session missing anyone is named with who; several, the one that loses the most,
 * worked out from `Assignment.absent` rather than from the solver's English, which keys people.
 * A tie goes to the earlier session, as the timetable lists them.
 */
export function absenceReading(
  solution: Solution,
  request: SolveRequest,
  names: NameBook,
): string | null {
  const missing = timetableOf(solution, request, names).filter((entry) => entry.absent);
  const most = missing.reduce<TimetableEntry | undefined>(
    (best, entry) =>
      best === undefined || entry.absent!.length > best.absent!.length ? entry : best,
    undefined,
  );
  if (most === undefined) return null;
  const who = whoLabel(most.absent!);
  if (missing.length === 1) return `${who} can’t come to ${most.name}.`;
  return (
    `${most.name} loses the most people: ${who} can’t come. ` +
    `${missing.length} sessions are missing someone.`
  );
}

/** The days the schedule runs over, in the job's zone. Days are counted whole, first to last. */
export interface Span {
  days: number;
  /** `YYYY-MM-DD`. */
  firstDay: string;
  /** `YYYY-MM-DD`, inclusive. */
  lastDay: string;
}

function dayKey(dayNumber: number): string {
  const { year, month, day } = civilAt(dayNumber);
  return civilKey(year, month, day);
}

export function spanOf(entries: readonly TimetableEntry[], timeZone: string): Span | null {
  if (entries.length === 0) return null;
  const first = Math.min(...entries.map((entry) => localDayNumber(entry.startMs, timeZone)));
  // Half-open: a session ending at midnight ran on the day before.
  const last = Math.max(
    ...entries.map((entry) => localDayNumber(Math.max(entry.startMs, entry.endMs - 1), timeZone)),
  );
  return { days: last - first + 1, firstDay: dayKey(first), lastDay: dayKey(last) };
}

/** `Runs 9 days · Mon, Oct 5 – Tue, Oct 13`. A civil day is formatted in UTC, so it cannot move. */
export function spanReading(span: Span, locale?: string): string {
  const format = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  const label = (key: string) => format.format(new Date(`${key}T00:00:00Z`));
  return span.days === 1
    ? `Runs on 1 day · ${label(span.firstDay)}`
    : `Runs ${span.days} days · ${label(span.firstDay)} – ${label(span.lastDay)}`;
}

/** A length: `45 min`, `3 h 20 min`, `2 days 3 h` — minutes are dropped once it runs to days. */
export function lengthLabel(minutes: number): string {
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = Math.round(minutes % 60);
  if (days > 0) {
    return [`${days} ${days === 1 ? 'day' : 'days'}`, hours > 0 && `${hours} h`]
      .filter(Boolean)
      .join(' ');
  }
  return [hours > 0 && `${hours} h`, (mins > 0 || hours === 0) && `${mins} min`]
    .filter(Boolean)
    .join(' ');
}

/** One preference the job asked for, and how this schedule kept it. */
export interface RuleReading {
  rule: SoftConstraintType;
  /** As the Rules list names it. */
  name: string;
  priority: Priority;
  /** Kept for everyone it covers: nothing to loosen. */
  kept: boolean;
  outcome: string;
}

export interface SolutionReading {
  /** In the order the job asked for them. */
  rules: RuleReading[];
  /** The one change that would give the solver the most room, or `null` when nothing costs. */
  help: string | null;
  /** The job asked for preferences and the solver had no time to weigh them. */
  unweighed: boolean;
}

function priorityOf(weight: number): Priority {
  const [priority] = (Object.entries(PRIORITY_WEIGHT) as [Priority, number][]).reduce(
    (best, entry) => (Math.abs(entry[1] - weight) < Math.abs(best[1] - weight) ? entry : best),
  );
  return priority;
}

function people(count: number): string {
  return count === 1 ? '1 person' : `${count} people`;
}

function outcomeOf(
  constraint: SoftConstraint,
  violations: readonly Violation[],
  nameOf: (id: string | undefined) => string,
): { kept: boolean; outcome: string } {
  const byPerson = violations
    .filter((violation) => violation.subject_id !== undefined)
    .sort((a, b) => b.magnitude - a.magnitude);
  const worst = byPerson[0];
  switch (constraint.type) {
    case 'compactness': {
      if (worst === undefined || worst.magnitude === 0) {
        return { kept: true, outcome: 'No one has two sessions to keep together.' };
      }
      if (byPerson.length === 1) {
        return {
          kept: false,
          outcome: `${nameOf(worst.subject_id)}’s run over ${lengthLabel(worst.magnitude)} from first to last.`,
        };
      }
      const half = byPerson[Math.floor(byPerson.length / 2)]!.magnitude;
      return {
        kept: false,
        outcome:
          `${nameOf(worst.subject_id)}’s are furthest apart, ${lengthLabel(worst.magnitude)} from first to last. ` +
          `Half of the ${byPerson.length} people with more than one fit theirs within ${lengthLabel(half)}.`,
      };
    }
    case 'max_sessions_per_day': {
      const cap = constraint.params?.max ?? 1;
      const over = byPerson.filter((violation) => violation.magnitude > 0);
      if (worst === undefined || over.length === 0) {
        return { kept: true, outcome: `Kept for everyone: no one has more than ${cap} on a day.` };
      }
      const by = `${worst.magnitude} over, across the job.`;
      return {
        kept: false,
        outcome:
          over.length === 1
            ? `${nameOf(worst.subject_id)} has more than ${cap} on a day: ${by}`
            : `${people(over.length)} have more than ${cap} on a day. ${nameOf(worst.subject_id)} has the most: ${by}`,
      };
    }
    case 'fair_load': {
      if (worst === undefined || worst.magnitude <= 1) {
        return { kept: true, outcome: 'Kept for everyone: no one has two on one day.' };
      }
      const busiest = byPerson.filter((violation) => violation.magnitude === worst.magnitude);
      const next = byPerson.find((violation) => violation.magnitude < worst.magnitude);
      return {
        kept: false,
        outcome:
          busiest.length === 1
            ? `${nameOf(worst.subject_id)} alone has ${worst.magnitude} on one day.` +
              (next === undefined ? '' : ` Everyone else has at most ${next.magnitude}.`)
            : `${people(busiest.length)} have ${worst.magnitude} on their busiest day. No one has more.`,
      };
    }
    case 'minimise_span': {
      const span = violations[0]?.magnitude ?? 0;
      const which = constraint.applies_to === undefined ? 'The sessions' : 'The chosen sessions';
      return { kept: false, outcome: `${which} run ${lengthLabel(span)} from first to last.` };
    }
    case 'preferred_time_of_day': {
      // Not offered by the Rules list (#383), so never asked for today; read it all the same.
      const missed = byPerson.filter((violation) => violation.magnitude > 0);
      return missed.length === 0
        ? { kept: true, outcome: 'Kept for everyone.' }
        : {
            kept: false,
            outcome: `${people(missed.length)} ${missed.length === 1 ? 'has' : 'have'} a session at a time they asked to avoid.`,
          };
    }
  }
}

/**
 * One measure across every rank (#434), so ranks can be told apart before one is opened: how
 * long each runs, then one figure per Try-to rule the job asked for, in the rule's own unit.
 */
export interface ComparisonRow {
  key: 'runs' | SoftConstraintType;
  /** `Runs`, or the rule as the Rules list names it. */
  name: string;
  /** What the figures count (`people over 1`); `null` for Runs, whose figures say it. */
  measure: string | null;
  priority: Priority | null;
  /** One per solution, in the order given; `null` where the solver had no time to weigh it. */
  figures: (string | null)[];
  /** The one figure every rank shares, said once (`15 days in all three`); `null` otherwise. */
  same: string | null;
}

function measureOf(constraint: SoftConstraint): string {
  switch (constraint.type) {
    case 'compactness':
      return 'half within';
    case 'max_sessions_per_day':
      return `people over ${constraint.params?.max ?? 1}`;
    case 'fair_load':
      return 'most on one day';
    case 'minimise_span':
      return 'first to last';
    case 'preferred_time_of_day':
      return 'people at a time they avoid';
  }
}

/** The rule's one figure for a schedule, from the same violations its outcome is written from. */
function figureOf(type: SoftConstraintType, violations: readonly Violation[]): string {
  const byPerson = violations
    .filter((violation) => violation.subject_id !== undefined)
    .sort((a, b) => b.magnitude - a.magnitude);
  switch (type) {
    case 'compactness':
      return lengthLabel(byPerson[Math.floor(byPerson.length / 2)]?.magnitude ?? 0);
    case 'fair_load':
      return String(byPerson[0]?.magnitude ?? 0);
    case 'minimise_span':
      return lengthLabel(violations[0]?.magnitude ?? 0);
    case 'max_sessions_per_day':
    case 'preferred_time_of_day':
      return String(byPerson.filter((violation) => violation.magnitude > 0).length);
  }
}

function sameOf(figures: readonly (string | null)[]): string | null {
  const [first] = figures;
  if (figures.length < 2 || first == null || figures.some((figure) => figure !== first)) {
    return null;
  }
  return `${first} ${figures.length === 2 ? 'in both' : figures.length === 3 ? 'in all three' : `in all ${figures.length}`}`;
}

export function compareSolutions(
  solutions: readonly Solution[],
  request: SolveRequest,
  names: NameBook,
  ruleName: (rule: SoftConstraintType) => string,
): ComparisonRow[] {
  const runs = solutions.map((solution) => {
    const days = spanOf(timetableOf(solution, request, names), request.horizon.tz)?.days;
    return days === undefined ? null : `${days} ${days === 1 ? 'day' : 'days'}`;
  });
  const asked = request.soft ?? [];
  return [
    { key: 'runs', name: 'Runs', measure: null, priority: null, figures: runs, same: sameOf(runs) },
    ...asked.map((constraint): ComparisonRow => {
      const figures = solutions.map(({ explanation: { violations } }) =>
        // A solution with no violations at all was never weighed (see `explainSolution`).
        violations.length === 0
          ? null
          : figureOf(
              constraint.type,
              violations.filter((violation) => violation.constraint_type === constraint.type),
            ),
      );
      return {
        key: constraint.type,
        name: ruleName(constraint.type),
        measure: measureOf(constraint),
        priority: priorityOf(constraint.weight),
        figures,
        same: sameOf(figures),
      };
    }),
  ];
}

/** Which of its kind a rule covers, as the Covers row names it. */
const COVERS: Record<SoftConstraintType, string> = {
  compactness: 'people',
  max_sessions_per_day: 'people',
  fair_load: 'people',
  preferred_time_of_day: 'people',
  minimise_span: 'sessions',
};

export function explainSolution(
  solution: Solution,
  request: SolveRequest,
  names: NameBook,
  ruleName: (rule: SoftConstraintType) => string,
): SolutionReading {
  const asked = request.soft ?? [];
  const { violations } = solution.explanation;
  if (asked.length > 0 && violations.length === 0) {
    return { rules: [], help: null, unweighed: true };
  }
  const nameOf = (id: string | undefined) =>
    (id === undefined ? undefined : names.people[id]) ?? 'One person';

  const rules = asked.map((constraint): RuleReading => {
    const own = violations.filter((violation) => violation.constraint_type === constraint.type);
    return {
      rule: constraint.type,
      name: ruleName(constraint.type),
      priority: priorityOf(constraint.weight),
      ...outcomeOf(constraint, own, nameOf),
    };
  });

  const costliest = [...violations].sort((a, b) => b.penalty - a.penalty)[0];
  const asking = asked.find((constraint) => constraint.type === costliest?.constraint_type);
  if (costliest === undefined || costliest.penalty <= 0 || asking === undefined) {
    return { rules, help: null, unweighed: false };
  }
  // The solver's binding participant is the costliest violation's subject; a key the draft
  // cannot name is left out rather than shown.
  const who =
    costliest.subject_id !== undefined && names.people[costliest.subject_id] !== undefined
      ? `, and ${names.people[costliest.subject_id]} most of all`
      : '';
  const lower = priorityOf(asking.weight) === 'low' ? 'Turning it off' : 'Setting it lower';
  return {
    rules,
    help:
      `“${ruleName(costliest.constraint_type)}” costs this schedule the most${who}. ` +
      `${lower}, or covering fewer ${COVERS[costliest.constraint_type]}, gives the solver the most room.`,
    unweighed: false,
  };
}
