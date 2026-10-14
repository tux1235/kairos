/**
 * The Schedule Job wizard's logic (#362, D-1): the coordinator's draft becomes a `SolveRequest`
 * (`packages/contracts/solver.schema.json`), which `POST /v1/schedule-jobs/validate` checks.
 *
 * **The builder refuses only what the contract would reject.** Everything the contract accepts
 * but the solver would not — a window outside the dates, a room kind nobody supplied, a last day
 * before the first — is emitted as it is, so `/validate` reports it. The rules live in the solver
 * (SSD §6.5); a second copy here is how the two drift apart.
 *
 * **Every time is a wall-clock time in the job's own zone**, resolved to a UTC instant here and
 * never sent naive (SSD §6.4). The dates run from midnight of the first day to midnight after the
 * last, so a job that crosses a clock change is an hour longer or shorter than whole days.
 *
 * **Ids are keys, not the names people type**: two sessions may share a name, and a conflict's
 * `subject_id` has to lead back to exactly one row. Sessions and rooms carry the draft's own keys;
 * people are pasted per session (`parseNames`) and keyed by `rosterOf`.
 *
 * **Rules are the constraint editor's (#363)**, each type at most once except opening hours, which
 * two rooms may keep differently (#382). A rule covers the whole job unless it names which rooms,
 * people or sessions it covers: the one kind the solver reads for that rule (`applies_to`). The
 * solver keeps people and rooms from being double-booked and
 * sessions inside their windows whether asked or not, so `no_double_booking` and `session_window`
 * are never sent — there is nothing to switch. `preferred_time_of_day` reads people's preferences,
 * the times they'd rather not have from the availability link (#383). A preference's weight is a
 * priority, not a number anyone types (`PRIORITY_WEIGHT`).
 */
import {
  civilAt,
  civilDayNumber,
  offsetMsAt,
  parseNaiveLocal,
  zonedToInstant,
  type ZonedFields,
} from '@kairos/core';
import type {
  Conflict,
  ConflictCode,
  HardConstraint,
  Session,
  SoftConstraint,
  SolveRequest,
  ValidateResult,
  Weekday,
} from '@kairos/contracts';
import { apiFetch } from './auth/api';

export interface SessionDraft {
  key: string;
  name: string;
  durationMin: number;
  /** Who takes it, as `parseNames` read the paste. */
  people: string[];
  /**
   * Who is invited but need not come (#489, ADR-027), read the same way. Someone also in `people`
   * is required: that list wins, and the request names them once.
   */
  optional?: string[];
  /** Matched against a room's `kind`. Blank means the session needs no room. */
  roomKind?: string;
  /** Naive local date-times (`YYYY-MM-DDTHH:mm`) in the job's zone. */
  window?: { start: string; end: string };
}

export interface RoomDraft {
  key: string;
  name: string;
  kind: string;
  capacity: number;
}

export type Priority = 'low' | 'medium' | 'high';

/**
 * A preference's weight in the solver's objective. Only the ratios mean anything, and each step is
 * three times the one below, so one `high` outweighs two `medium`s.
 */
export const PRIORITY_WEIGHT: Readonly<Record<Priority, number>> = { low: 1, medium: 3, high: 9 };

export const WEEK: readonly Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

/**
 * One rule of the job (#363). A job holds each type at most once, except `opening_hours`.
 *
 * **What a rule covers (#382)** is absent for all of its kind, or a list: room and session keys,
 * or people as named, since a person's key is positional (`rosterOf`) and cannot be kept. An
 * empty list, or one naming only rows since deleted, covers nothing and is refused: the solver
 * reads no `applies_to` as everything.
 */
export type RuleDraft =
  /** Rooms are open only inside [start, end) on `days`; `HH:MM` in the job's zone. */
  | { type: 'opening_hours'; days: Weekday[]; start: string; end: string; rooms?: string[] }
  /** Between every person's sessions: the solver does not read `applies_to` for it. */
  | { type: 'min_gap_between_sessions'; minutes: number }
  /** A room may hold several sessions at once, up to its seats. */
  | { type: 'resource_capacity'; rooms?: string[] }
  | { type: 'max_sessions_per_day'; max: number; priority: Priority; people?: string[] }
  | {
      type: 'compactness' | 'fair_load' | 'preferred_time_of_day';
      priority: Priority;
      people?: string[];
    }
  | { type: 'minimise_span'; priority: Priority; sessions?: string[] };

export type RuleType = RuleDraft['type'];

export interface JobDraft {
  /** IANA zone every date and time in the draft is read in. */
  timeZone: string;
  /** `YYYY-MM-DD`. */
  firstDay: string;
  /** `YYYY-MM-DD`, inclusive. */
  lastDay: string;
  sessions: SessionDraft[];
  rooms: RoomDraft[];
  rules: RuleDraft[];
}

function tidy(name: string): string {
  return name.replace(/\s+/g, ' ').trim();
}

/** Names that differ only in case or spacing are one person; different spellings are not. */
export function personOf(name: string): string {
  return tidy(name).toLocaleLowerCase();
}

/** One line per name, spaces tidied, blanks dropped. A comma stays: `Kovač, Ana` is one name. */
export function parseNames(text: string): string[] {
  const byPerson = new Map<string, string>();
  for (const name of text.split(/\r?\n/).map(tidy)) {
    if (name && !byPerson.has(personOf(name))) byPerson.set(personOf(name), name);
  }
  return [...byPerson.values()];
}

export interface RosterEntry {
  /** The participant's id in the request. */
  key: string;
  /** As first typed. */
  name: string;
  sessions: number;
}

/**
 * Everyone named in any session, once each, in the order they first appear. Keys are positional,
 * so they hold only for the draft they were read from — which is all a check result describes.
 */
export function rosterOf(draft: JobDraft): RosterEntry[] {
  const byPerson = new Map<string, RosterEntry>();
  for (const session of draft.sessions) {
    const counted = new Set<string>();
    for (const name of [...session.people, ...(session.optional ?? [])]) {
      const person = personOf(name);
      if (counted.has(person)) continue;
      counted.add(person);
      const entry = byPerson.get(person);
      if (entry) entry.sessions += 1;
      else byPerson.set(person, { key: `p${byPerson.size + 1}`, name: tidy(name), sessions: 1 });
    }
  }
  return [...byPerson.values()];
}

/** Where the wizard shows something: one of its steps, or the job as a whole. */
export type WizardStep = 'when' | 'sessions' | 'people' | 'rooms' | 'rules' | 'job';

/**
 * The key a rule's problems carry: its type, and for opening hours which set, counted from 0 in
 * the order the rules list them (`opening_hours.1`).
 */
export function ruleKey(type: RuleType, set = 0): string {
  return type === 'opening_hours' ? `${type}.${set}` : type;
}

/** A draft field the contract cannot carry as it stands. `key` names the row, when there is one. */
export interface DraftProblem {
  step: WizardStep;
  key?: string;
  field: string;
}

export type BuildResult =
  { ok: true; request: SolveRequest } | { ok: false; problems: DraftProblem[] };

const CIVIL_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Fields that name a real moment on the calendar — no 30 February, no 25:00. */
function realFields(fields: ZonedFields): boolean {
  const asUtc = new Date(
    Date.UTC(fields.year, fields.month - 1, fields.day, fields.hour, fields.minute),
  );
  return (
    asUtc.getUTCFullYear() === fields.year &&
    asUtc.getUTCMonth() === fields.month - 1 &&
    asUtc.getUTCDate() === fields.day &&
    asUtc.getUTCHours() === fields.hour &&
    asUtc.getUTCMinutes() === fields.minute
  );
}

function parseDay(value: string): ZonedFields | undefined {
  const match = CIVIL_DAY.exec(value);
  if (!match) return undefined;
  const fields = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: 0,
    minute: 0,
    second: 0,
  };
  return realFields(fields) ? fields : undefined;
}

/** Whether one civil day falls before another (#687). */
function endsBefore(last: ZonedFields, first: ZonedFields): boolean {
  return (
    civilDayNumber(last.year, last.month, last.day) <
    civilDayNumber(first.year, first.month, first.day)
  );
}

function parseLocal(value: string): ZonedFields | undefined {
  try {
    const fields = parseNaiveLocal(value);
    return realFields(fields) ? fields : undefined;
  } catch {
    return undefined;
  }
}

function knownZone(timeZone: string): boolean {
  try {
    offsetMsAt(0, timeZone);
    return true;
  } catch {
    return false;
  }
}

function positiveInteger(value: number): boolean {
  return Number.isInteger(value) && value > 0;
}

function wholeNumber(value: number): boolean {
  return Number.isInteger(value) && value >= 0;
}

const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * The rules as the contract carries them, or what it would reject. An `opening_hours` whose end is
 * not after its start is one: the schema cannot compare the two, so `/validate` reports it as
 * Kairos's own `schema_invalid`, which would blame us for the coordinator's hours.
 */
/** The job's own ids for what a rule may cover. */
interface Coverable {
  rooms: ReadonlySet<string>;
  sessions: ReadonlySet<string>;
  /** `personOf(name)` to the participant's key. */
  people: ReadonlyMap<string, string>;
}

function buildRules(rules: RuleDraft[], problems: DraftProblem[], coverable: Coverable) {
  const hard: HardConstraint[] = [];
  const soft: SoftConstraint[] = [];
  let sets = 0;
  for (const rule of rules) {
    const key = ruleKey(rule.type, rule.type === 'opening_hours' ? sets++ : 0);
    const problem = (field: string) => problems.push({ step: 'rules', key, field });
    /** `applies_to`, to spread into the constraint: nothing for all, or the ids still in the job. */
    const covers = (field: keyof Coverable, listed: string[] | undefined) => {
      if (listed === undefined) return {};
      const ids = listed.flatMap((it) => {
        const id =
          field === 'people'
            ? coverable.people.get(personOf(it))
            : coverable[field].has(it)
              ? it
              : undefined;
        return id === undefined ? [] : [id];
      });
      if (ids.length === 0) problem(field);
      return { applies_to: [...new Set(ids)] };
    };
    switch (rule.type) {
      case 'opening_hours':
        if (!CLOCK_TIME.test(rule.start) || !CLOCK_TIME.test(rule.end) || rule.end <= rule.start) {
          problem('hours');
        }
        if (rule.days.length === 0) problem('days');
        hard.push({
          type: rule.type,
          ...covers('rooms', rule.rooms),
          params: {
            days: WEEK.filter((day) => rule.days.includes(day)),
            start: rule.start,
            end: rule.end,
          },
        });
        break;
      case 'min_gap_between_sessions':
        if (!wholeNumber(rule.minutes)) problem('minutes');
        hard.push({ type: rule.type, params: { min_gap_min: rule.minutes } });
        break;
      case 'resource_capacity':
        hard.push({ type: rule.type, ...covers('rooms', rule.rooms) });
        break;
      case 'max_sessions_per_day':
        if (!wholeNumber(rule.max)) problem('max');
        soft.push({
          type: rule.type,
          weight: PRIORITY_WEIGHT[rule.priority],
          ...covers('people', rule.people),
          params: { max: rule.max },
        });
        break;
      case 'minimise_span':
        soft.push({
          type: rule.type,
          weight: PRIORITY_WEIGHT[rule.priority],
          ...covers('sessions', rule.sessions),
        });
        break;
      default:
        soft.push({
          type: rule.type,
          weight: PRIORITY_WEIGHT[rule.priority],
          ...covers('people', rule.people),
        });
    }
  }
  return { hard, soft };
}

function instant(fields: ZonedFields, timeZone: string): string {
  return new Date(zonedToInstant(fields, timeZone)).toISOString();
}

/**
 * The job's days in its zone, from its first midnight to the one after its last day, or `null`
 * when the dates or the zone can't be read, or the last day is before the first (#687). A job
 * with an error elsewhere still has its days, and the availability link's answers are read
 * against them (#625).
 */
export function jobHorizon(draft: JobDraft): SolveRequest['horizon'] | null {
  const firstDay = parseDay(draft.firstDay);
  const lastDay = parseDay(draft.lastDay);
  if (!knownZone(draft.timeZone) || firstDay === undefined || lastDay === undefined) return null;
  if (endsBefore(lastDay, firstDay)) return null;
  const dayAfterLast = civilAt(civilDayNumber(lastDay.year, lastDay.month, lastDay.day) + 1);
  return {
    start: instant(firstDay, draft.timeZone),
    end: instant({ ...dayAfterLast, hour: 0, minute: 0, second: 0 }, draft.timeZone),
    tz: draft.timeZone,
  };
}

export function buildSolveRequest(draft: JobDraft): BuildResult {
  const problems: DraftProblem[] = [];
  const zoneOk = knownZone(draft.timeZone);
  if (!zoneOk) problems.push({ step: 'when', field: 'timeZone' });

  const firstDay = parseDay(draft.firstDay);
  if (firstDay === undefined) problems.push({ step: 'when', field: 'firstDay' });
  const lastDay = parseDay(draft.lastDay);
  if (lastDay === undefined) problems.push({ step: 'when', field: 'lastDay' });
  if (firstDay !== undefined && lastDay !== undefined && endsBefore(lastDay, firstDay)) {
    problems.push({ step: 'when', field: 'dayOrder' });
  }

  if (draft.sessions.length === 0) problems.push({ step: 'sessions', field: 'sessions' });
  const roster = rosterOf(draft);
  const keyOf = new Map(roster.map((person) => [personOf(person.name), person.key]));
  const sessions: Session[] = [];
  for (const draftSession of draft.sessions) {
    if (!positiveInteger(draftSession.durationMin)) {
      problems.push({ step: 'sessions', key: draftSession.key, field: 'durationMin' });
    }
    const session: Session = {
      id: draftSession.key,
      duration_min: draftSession.durationMin,
      // A name twice in one session is still one person, not two sessions for the solver to
      // keep apart from each other.
      participants: [...new Set(draftSession.people.map((name) => keyOf.get(personOf(name))!))],
    };
    const required = new Set(session.participants);
    const optional = [
      ...new Set((draftSession.optional ?? []).map((name) => keyOf.get(personOf(name))!)),
    ].filter((key) => !required.has(key));
    if (optional.length > 0) session.optional_participants = optional;
    const roomKind = draftSession.roomKind?.trim();
    if (roomKind) session.resource_class = roomKind;
    if (draftSession.window !== undefined) {
      const start = parseLocal(draftSession.window.start);
      const end = parseLocal(draftSession.window.end);
      if (start === undefined || end === undefined) {
        problems.push({ step: 'sessions', key: draftSession.key, field: 'window' });
      } else if (zoneOk) {
        session.window = {
          start: instant(start, draft.timeZone),
          end: instant(end, draft.timeZone),
        };
      }
    }
    sessions.push(session);
  }

  for (const room of draft.rooms) {
    if (!room.kind.trim()) problems.push({ step: 'rooms', key: room.key, field: 'kind' });
    if (!positiveInteger(room.capacity)) {
      problems.push({ step: 'rooms', key: room.key, field: 'capacity' });
    }
  }

  const { hard, soft } = buildRules(draft.rules, problems, {
    rooms: new Set(draft.rooms.map((room) => room.key)),
    sessions: new Set(draft.sessions.map((it) => it.key)),
    people: keyOf,
  });

  if (problems.length > 0 || firstDay === undefined || lastDay === undefined) {
    return { ok: false, problems };
  }

  return {
    ok: true,
    request: {
      horizon: jobHorizon(draft)!,
      sessions,
      participants: roster.map((person) => ({ id: person.key, busy: [] })),
      resources: draft.rooms.map((room) => ({
        id: room.key,
        class: room.kind.trim(),
        capacity: room.capacity,
      })),
      ...(hard.length > 0 && { hard }),
      ...(soft.length > 0 && { soft }),
      // No choice is offered (#489): attendance outranks every Try-to rule under all three
      // objectives (ADR-027), so `max_attendance` would only drop `balanced`'s levelling of each
      // person's busiest day, which nobody asked to lose.
      objective: 'balanced',
    },
  };
}

/** A `/validate` conflict, put on the step and row it concerns. */
export interface PlacedConflict {
  step: WizardStep;
  key?: string;
  code: ConflictCode;
}

const SESSION_CODES: ReadonlySet<ConflictCode> = new Set([
  'session_outside_horizon',
  'session_window_too_short',
  'unknown_resource',
]);

/**
 * Which step each conflict belongs on, in the solver's order. A `subject_id` is a draft key; the
 * one conflict the solver sends without one that the coordinator can fix is dates that end
 * before they start. Anything else without a home — a schema failure, an unknown constraint —
 * is Kairos's own fault, not a step's, and goes on the job as a whole.
 */
export function placeConflicts(draft: JobDraft, conflicts: Conflict[]): PlacedConflict[] {
  const sessionKeys = new Set(draft.sessions.map((session) => session.key));
  const participantKeys = new Set(rosterOf(draft).map((person) => person.key));
  return conflicts.map(({ code, subject_id: subject }): PlacedConflict => {
    if (SESSION_CODES.has(code) && subject !== undefined && sessionKeys.has(subject)) {
      return { step: 'sessions', key: subject, code };
    }
    if (code === 'session_outside_horizon' && subject === undefined) {
      return { step: 'when', code };
    }
    if (
      code === 'participant_fully_busy' &&
      subject !== undefined &&
      participantKeys.has(subject)
    ) {
      return { step: 'people', key: subject, code };
    }
    return { step: 'job', code };
  });
}

export type ValidateOutcome =
  | { ok: true; result: ValidateResult }
  /** No API in this build. Nothing was asked and nothing is wrong. */
  | { ok: false; reason: 'unconfigured' }
  /** The API, or the solver behind it, did not answer. */
  | { ok: false; reason: 'unavailable' };

export async function validateJob(token: string, request: SolveRequest): Promise<ValidateOutcome> {
  if (process.env.EXPO_PUBLIC_API_URL === undefined) return { ok: false, reason: 'unconfigured' };
  try {
    const response = await apiFetch('/v1/schedule-jobs/validate', token, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request),
    });
    if (!response.ok) return { ok: false, reason: 'unavailable' };
    return { ok: true, result: (await response.json()) as ValidateResult };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}
