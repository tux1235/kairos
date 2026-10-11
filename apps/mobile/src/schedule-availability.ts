/**
 * Availability for a Schedule Job, from the coordinator's side (#469, D-2): the job's link, who
 * has answered, and their busy time in the request.
 *
 * **One link per job** (owner, through Impeccable `shape`, 2026-10-09). Everyone is sent the same
 * link and types their own name on it, so an answer names its person only by that label. Kairos
 * users can share their calendars' busy time through the link instead (#458); they are named by
 * their account's display name.
 *
 * **An answer belongs to the person whose name it is**, compared as `personOf` compares names:
 * case and spacing aside, letter for letter. Nothing guesses that `Ivo K` is `Ivo Kovač`; such an
 * answer is listed as unmatched, and the coordinator says whose it is, or that it is nobody's in
 * this job. What they said is kept by the screen (`Matches`), by the person's name, since a
 * roster key is positional.
 *
 * **The link's daily window bounds the whole job.** Core's `aggregateAvailability` closes every
 * hour the grid never offered for everyone, answered or not (#462), so sessions are placed only
 * inside it once a job has a link.
 *
 * **An answer for other dates is not read.** The grid is the job's horizon as it is now; an answer
 * sent before the dates changed no longer fits it, and is said to be out of date rather than
 * placed on the wrong days.
 */
import { aggregateAvailability, decodeSlotBitmap, slotsToBusy } from '@kairos/core';
import type { SlotGrid } from '@kairos/core';
import type { SolveRequest } from '@kairos/contracts';
import { personOf, type RosterEntry } from './schedule-job';
import { callJobs, type JobCallOutcome } from './schedule-result';

/** `AvailabilityWindow` in `openapi.yaml`: `HH:MM` in the horizon's zone, `[start, end)`. */
export interface AvailabilityWindow {
  start: string;
  end: string;
}

/** `AvailabilityLink`, as the job's owner sees it. Mirrored by hand, like `ScheduleJob`. */
export interface AvailabilityLink {
  id: string;
  job_id: string;
  token: string;
  job_name: string;
  window: AvailabilityWindow;
  slot_minutes: number;
  expires_at: string;
  created_at: string;
  path: string;
  /** The whole link on the web origin; null where the API has none configured. */
  url: string | null;
}

/** `AvailabilityResponse`: a label and a bitmap, never the respondent's token. */
export interface AvailabilityResponse {
  id: string;
  link_id: string;
  respondent_label: string;
  slots: string;
  /** #571: the times they'd rather not have, on the same grid; `null` for none. */
  avoid?: string | null;
  expires_at: string;
  created_at: string;
  updated_at: string;
}

/** `SharedFreeBusy`: one Kairos user's busy time inside the horizon. */
export interface SharedFreeBusy {
  user_id: string;
  display_name: string | null;
  email: string;
  shared_at: string;
  busy: { start: string; end: string }[];
}

function jobPath(jobId: string, rest: string): string {
  return `/v1/schedule-jobs/${encodeURIComponent(jobId)}/${rest}`;
}

/** `POST …/availability-links`: it closes at the job's last day, the API's default. */
export function makeAvailabilityLink(
  token: string,
  jobId: string,
  name: string,
  window: AvailabilityWindow,
): Promise<JobCallOutcome<AvailabilityLink>> {
  return callJobs(token, jobPath(jobId, 'availability-links'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: name.replace(/\s+/g, ' ').trim(), window }),
  });
}

/** Newest first. */
export function listAvailabilityLinks(
  token: string,
  jobId: string,
): Promise<JobCallOutcome<AvailabilityLink[]>> {
  return callJobs(token, jobPath(jobId, 'availability-links'));
}

/** Every unexpired answer, oldest first. */
export function listAvailabilityResponses(
  token: string,
  jobId: string,
): Promise<JobCallOutcome<AvailabilityResponse[]>> {
  return callJobs(token, jobPath(jobId, 'availability-responses'));
}

export function listSharedFreeBusy(
  token: string,
  jobId: string,
): Promise<JobCallOutcome<SharedFreeBusy[]>> {
  return callJobs(token, jobPath(jobId, 'free-busy'));
}

/** The link people are sent: the newest one still open, or `null` when every one has closed. */
export function openLink(
  links: readonly AvailabilityLink[],
  nowMs: number,
): AvailabilityLink | null {
  return links.find((link) => Date.parse(link.expires_at) > nowMs) ?? null;
}

/** One answer: a response to the link, or a Kairos user's shared calendars. */
export interface Answer {
  /** `response:<id>` or `calendar:<user id>`; what a match is kept under. */
  key: string;
  /** The name it came with. */
  label: string;
  /** A response's bitmap on the link's grid. */
  slots?: string;
  /** A response's rather-not bitmap (#383), on the same grid. */
  avoid?: string;
  /** Shared busy time, UTC milliseconds. */
  busy?: { startMs: number; endMs: number }[];
}

export function answersOf(
  responses: readonly AvailabilityResponse[],
  shared: readonly SharedFreeBusy[],
): Answer[] {
  return [
    ...responses.map((response) => ({
      key: `response:${response.id}`,
      label: response.respondent_label,
      slots: response.slots,
      ...(response.avoid == null ? {} : { avoid: response.avoid }),
    })),
    ...shared.map((share) => ({
      key: `calendar:${share.user_id}`,
      label: share.display_name?.trim() || share.email,
      busy: share.busy.map((interval) => ({
        startMs: Date.parse(interval.start),
        endMs: Date.parse(interval.end),
      })),
    })),
  ];
}

/**
 * Whose each answer is, as the coordinator said: a person's `personOf` name, or `null` for nobody
 * in this job. An answer not in it is matched by its own name.
 */
export type Matches = Readonly<Record<string, string | null>>;

/** The grid the job's link offers, on the request's horizon. */
export function gridOf(request: Pick<SolveRequest, 'horizon'>, link: AvailabilityLink): SlotGrid {
  return {
    startMs: Date.parse(request.horizon.start),
    endMs: Date.parse(request.horizon.end),
    timeZone: request.horizon.tz,
    slotMinutes: link.slot_minutes,
    window: link.window,
  };
}

/** Whether a response still fits the job's dates. Shared busy time always does. */
function fits(grid: SlotGrid, answer: Answer): boolean {
  if (answer.slots === undefined) return true;
  try {
    decodeSlotBitmap(grid, answer.slots);
    return true;
  } catch {
    return false;
  }
}

export interface Availability {
  /** Each roster key's answers that fit the job's dates. Absent: nothing usable yet. */
  answers: Readonly<Record<string, Answer[]>>;
  /** Roster keys whose every answer was sent for other dates. */
  outOfDate: ReadonlySet<string>;
  /** Answers no person in the job has been found for, in the order they came. */
  unmatched: Answer[];
}

export function readAvailability(
  roster: readonly RosterEntry[],
  answers: readonly Answer[],
  matches: Matches,
  grid: SlotGrid,
): Availability {
  const byName = new Map(roster.map((person) => [personOf(person.name), person.key]));
  const usable: Record<string, Answer[]> = {};
  const stale = new Set<string>();
  const unmatched: Answer[] = [];
  for (const answer of answers) {
    const chosen = answer.key in matches ? matches[answer.key] : undefined;
    if (chosen === null) continue;
    const key = byName.get(chosen ?? personOf(answer.label));
    if (key === undefined) {
      unmatched.push(answer);
    } else if (fits(grid, answer)) {
      (usable[key] ??= []).push(answer);
    } else {
      stale.add(key);
    }
  }
  for (const key of Object.keys(usable)) stale.delete(key);
  return { answers: usable, outOfDate: stale, unmatched };
}

/**
 * The request with everyone's busy time from the link (#462): each person's answers, and the
 * hours outside the link's window closed for everyone.
 */
export function withAvailability(
  request: SolveRequest,
  availability: Availability,
  grid: SlotGrid,
): SolveRequest {
  const aggregated = aggregateAvailability(
    grid,
    request.participants.map((participant) => {
      const answers = availability.answers[participant.id] ?? [];
      return {
        id: participant.id,
        responses: answers.flatMap((answer) => (answer.slots === undefined ? [] : [answer.slots])),
        freeBusy: answers.flatMap((answer) => answer.busy ?? []),
      };
    }),
  );
  return {
    ...request,
    participants: request.participants.map((participant, index) => {
      const avoided = avoidedBy(availability.answers[participant.id] ?? [], grid);
      return {
        ...participant,
        busy: aggregated[index]!.busy.map(toInterval),
        // #383: what they'd rather not have, which `preferred_time_of_day` weighs. Busy time wins
        // where both are set, and the solver keeps busy time whatever this says.
        ...(avoided.length === 0
          ? {}
          : { preferences: avoided.map((it) => ({ interval: toInterval(it), score: -1 })) }),
      };
    }),
  };
}

function toInterval(interval: { startMs: number; endMs: number }) {
  return {
    start: new Date(interval.startMs).toISOString(),
    end: new Date(interval.endMs).toISOString(),
  };
}

/** Every slot a person's answers mark rather not, as one set of intervals. */
function avoidedBy(answers: readonly Answer[], grid: SlotGrid) {
  const slots = new Set<number>();
  for (const answer of answers) {
    if (answer.avoid === undefined) continue;
    for (const slot of decodeSlotBitmap(grid, answer.avoid)) slots.add(slot);
  }
  return slots.size === 0 ? [] : slotsToBusy(grid, slots);
}

/**
 * Whose rather-not times the job has (#383), by name in the roster's order: what Rules says the
 * preferred-times rule reads.
 */
export function preferringPeople(
  roster: readonly RosterEntry[],
  availability: Availability,
): string[] {
  return roster
    .filter((person) => availability.answers[person.key]?.some((it) => it.avoid !== undefined))
    .map((person) => person.name);
}
