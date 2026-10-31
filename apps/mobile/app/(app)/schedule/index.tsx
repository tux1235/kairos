/**
 * The Schedule tab: describe a Schedule Job and check it (#362, D-1, SSD §5.2).
 *
 * **Five steps, one at a time — When, Sessions, Rooms, Rules, Check** (owner, 2026-10-07, #538).
 * The one scrolling form of 2026-09-28 listed everything at once, and the owner found it
 * overwhelming; a coordinator is now walked through it. A rule of five short bars under the title
 * says where they are, and each bar is a tab, so any step is one press away. The pinned footer
 * goes Back and Next, and on Check it holds Check the job, under one sentence saying what the last
 * check found.
 *
 * Each conflict is still drawn on the row it concerns, in words and in `danger`, and its step's
 * head counts them. **A failed check opens the first step with something to fix**, its bar in
 * `danger` and its tab naming the count; the sentence names every step that has some. Check
 * recaps the job as rows that open their steps, over People, the roster the sessions read as.
 *
 * **Rules (#363) come after Sessions and Rooms**: they act on them.
 * Every rule is listed and turned on in place (`RuleList`); what a rule cannot send is marked on it.
 * What a rule covers (#382) is chosen on `CoverSheet`, from the job's own rooms, people and sessions.
 *
 * **People are pasted per session**, the way a school holds them — a list per subject — and the
 * People roster on Check is what that paste reads as, once each. It is where a misspelt name shows
 * up as a second person; nothing here guesses that two spellings are one.
 *
 * **Once Check says Feasible, the strip's one action is Make the schedule** (#364): the job is
 * queued (`POST /v1/schedule-jobs`) and its result screen, `job.tsx`, is pushed over this one.
 * Check is not offered beside it — the job has not changed, so it would say the same again.
 * A job already saved is edited and solved again in place (#469, ADR-029): the same id, so its
 * links, answers and feed stay with it, and a live feed keeps serving until the next publish.
 *
 * **Availability (#469, D-2; owner, through Impeccable `shape`, 2026-10-09)** is asked for from
 * People: one link for the whole job, made on `AvailabilityLinkSheet` and shared. Making it saves
 * the job as a draft first (`?solve=false`); from then on every edit is saved to it (`PATCH`).
 * Each person's row says whether they have answered. An answer is theirs when it carries their
 * name; one that names nobody in the job is listed under it, and `AnswerMatchSheet` says whose it
 * is. Check and Make the schedule send everyone's busy time (`schedule-availability.ts`).
 *
 * **Published** at the masthead's edge opens the list of live feeds (#542), `published.tsx`,
 * pushed over this one: the way back to a feed once the job that made it is gone from memory.
 *
 * **The tab opens on the last saved job** (#469), kept on this device with its names, since the
 * server holds only keys (`schedule-draft-store.ts`). New job starts again from nothing.
 * **The job is read in the home time zone**: there is no zone picker in Kairos to offer.
 *
 * The logic — the request, where each conflict goes, the call — is `src/schedule-job.ts`.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ScrollView } from 'react-native';
import {
  AppState,
  Platform,
  Pressable,
  RefreshControl,
  Share,
  StyleSheet,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import {
  AnswerMatchSheet,
  AvailabilityLinkSheet,
  EmailRosterSheet,
  Button,
  COVER_KIND,
  CoverSheet,
  DateWheel,
  Disclosure,
  Field,
  LinkList,
  MIN_TARGET,
  OfferSheet,
  RULES_OFF,
  RoomSheet,
  RuleList,
  SessionSheet,
  Text,
  TextField,
  civilDayLabel,
  coverOf,
  coverSentence,
  peopleOffer,
  rulesOn,
  spacing,
  timeOfDayLabel,
  useColour,
  withCover,
  headingLevel,
} from '@kairos/ui';
import type {
  AvailabilityLinkValue,
  CivilDate,
  Cover,
  CoverItem,
  CoverKind,
  CoverTarget,
  RoomSheetValue,
  RuleListValue,
  RulePriority,
  SessionSheetValue,
  TimeOfDay,
} from '@kairos/ui';
import { civilAt, civilDayNumber, civilKey, instantToZoned } from '@kairos/core';
import type { ConflictCode, SolveRequest, Weekday } from '@kairos/contracts';
import { useAuth } from '../../../src/auth/session';
import { useSettings } from '../../../src/calendar-settings';
import { useHomeTimeZone } from '../../../src/home-time-zone';
import {
  buildSolveRequest,
  jobHorizon,
  parseNames,
  personOf,
  placeConflicts,
  rosterOf,
  validateJob,
  type DraftProblem,
  type JobDraft,
  type Priority,
  type RuleDraft,
  type WizardStep,
} from '../../../src/schedule-job';
import {
  answersOf,
  gridOf,
  listAvailabilityLinks,
  listAvailabilityResponses,
  listSharedFreeBusy,
  makeAvailabilityLink,
  openLink,
  preferringPeople,
  readAvailability,
  withAvailability,
  type Answer,
  type Availability,
  type AvailabilityLink,
  type Matches,
} from '../../../src/schedule-availability';
import {
  clearScheduleDraft,
  readScheduleDraft,
  writeScheduleDraft,
} from '../../../src/schedule-draft-store';
import {
  editJob,
  nameBookOf,
  saveDraftJob,
  solveJob,
  submitJob,
} from '../../../src/schedule-result';
import { useScheduleRun } from '../../../src/schedule-run';
import { exceeds } from '../../../src/entitlements';
import { useEntitlements } from '../../../src/entitlements-store';
import { useRosterEmail } from '../../../src/roster-email-sheet';
import { SettingsPage, settingsStyles } from '../../../src/settings-page';
import { useTabTutorial } from '../../../src/tutorials';

interface JobState {
  /** The job's own name (#688): the link's and the published calendar's start from it. */
  name: string;
  firstDay: CivilDate;
  lastDay: CivilDate;
  sessions: { key: string; value: SessionSheetValue }[];
  rooms: { key: string; value: RoomSheetValue }[];
  rules: RuleListValue;
}

/** Something to fix, on the step and row it belongs to, in words. */
interface Mark {
  step: WizardStep;
  key?: string;
  sentence: string;
}

type Outcome =
  | { kind: 'idle' }
  | { kind: 'checking' }
  /** `unsent`: Make the schedule was pressed and the job did not reach the server. */
  | { kind: 'feasible'; unsent?: boolean }
  | { kind: 'submitting' }
  /** The solver has the saved job now (`409`), so it can't be changed or solved again yet. */
  | { kind: 'solving' }
  /** `checked` is false for what the draft could not even send. */
  | { kind: 'marked'; marks: Mark[]; checked: boolean }
  | { kind: 'signed-out' }
  | { kind: 'unconfigured' }
  | { kind: 'unavailable' };

type Editing<T> = { key: string | null; value: T } | null;

const NEW_SESSION: SessionSheetValue = {
  name: '',
  minutes: '',
  roomKind: '',
  people: '',
  optional: '',
  window: null,
};
const NEW_ROOM: RoomSheetValue = { name: '', kind: '', seats: '' };

/** The steps the job is described in (#538). People and the job as a whole are shown on Check. */
type Step = 'when' | 'sessions' | 'rooms' | 'rules' | 'check';

const STEPS: readonly { step: Step; title: string }[] = [
  { step: 'when', title: 'When' },
  { step: 'sessions', title: 'Sessions' },
  { step: 'rooms', title: 'Rooms' },
  { step: 'rules', title: 'Rules' },
  { step: 'check', title: 'Check' },
];

function stepOf(step: WizardStep): Step {
  return step === 'people' || step === 'job' ? 'check' : step;
}

/** Where a mark is read, as the failed check's sentence names it. */
const WHERE: Record<Exclude<WizardStep, 'job'>, string> = {
  when: 'When',
  sessions: 'Sessions',
  rooms: 'Rooms',
  rules: 'Rules',
  people: 'People',
};

/** `Sessions`, `Sessions and Rooms`, `When, Sessions and Rooms`. */
function listed(names: readonly string[]): string {
  return names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** A rule narrowed to nothing (#382), which the solver would read as everything. */
const COVERS_NOTHING: Record<CoverKind, string> = {
  rooms: 'Choose at least one room, or all rooms.',
  people: 'Choose at least one person, or everyone.',
  sessions: 'Choose at least one session, or all sessions.',
};

function problemSentence(problem: DraftProblem): string {
  if (problem.step === 'rules' && problem.field in COVERS_NOTHING) {
    return COVERS_NOTHING[problem.field as CoverKind];
  }
  switch (problem.field) {
    case 'dayOrder':
      return 'The last day can’t be before the first.';
    case 'sessions':
      return 'Add at least one session.';
    case 'durationMin':
      return 'Give it a length in whole minutes.';
    case 'kind':
      return 'Say what kind of room this is.';
    case 'capacity':
      return 'Give it at least one seat.';
    case 'hours':
      return 'Closing time must be after opening time.';
    case 'days':
      return 'Choose at least one day.';
    case 'minutes':
      return 'Give it in whole minutes.';
    case 'max':
      return 'Give a whole number.';
    default:
      // A zone, a day or a window time the wheels could not have produced.
      return 'This can’t be read. Set it again.';
  }
}

const CONFLICT_SENTENCE: Record<ConflictCode, string> = {
  session_outside_horizon: 'Doesn’t fit between the first and last day.',
  session_window_too_short: 'Its set time is shorter than the session.',
  unknown_resource: 'No room of this kind. Add one under Rooms, or clear the room kind.',
  participant_fully_busy: 'Busy for the whole of the job’s dates.',
  participant_over_limit: 'Has more sessions than a weekly limit allows in these dates.',
  unknown_participant: 'Kairos sent the solver a person it didn’t list. That is our mistake.',
  schema_invalid: 'Kairos sent the solver a job it couldn’t read. That is our mistake.',
  unknown_constraint: 'Kairos asked for a rule the solver doesn’t have. That is our mistake.',
};

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function clock(time: TimeOfDay): string {
  return `${pad(time.hour)}:${pad(time.minute)}`;
}

function naiveLocal(day: CivilDate, time: TimeOfDay): string {
  return `${civilKey(day.year, day.month, day.day)}T${clock(time)}`;
}

/** Counted from Sunday, as `RuleList` and `Date` count them. */
const WEEKDAY: readonly Weekday[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** A blank field is not zero: an empty gap would otherwise send no gap without a word. */
function typedNumber(value: string): number {
  return value.trim() === '' ? Number.NaN : Number(value);
}

/** A cover as the draft carries it (#382): absent for all of its kind, or the chosen keys. */
function covered<K extends string>(field: K, cover: Cover | undefined) {
  return cover == null ? {} : ({ [field]: [...cover] } as Record<K, string[]>);
}

function toRules(rules: RuleListValue): RuleDraft[] {
  const drafts: RuleDraft[] = [];
  const { covers } = rules;
  for (const set of rules.openingHours) {
    drafts.push({
      type: 'opening_hours',
      days: set.days.map((day) => WEEKDAY[day]!),
      start: clock(set.from),
      end: clock(set.to),
      ...covered('rooms', set.rooms),
    });
  }
  if (rules.gapMinutes !== null) {
    drafts.push({ type: 'min_gap_between_sessions', minutes: typedNumber(rules.gapMinutes) });
  }
  if (rules.shareRooms) {
    drafts.push({ type: 'resource_capacity', ...covered('rooms', covers.resource_capacity) });
  }
  const on = (priority: RulePriority): priority is Priority => priority !== 'off';
  if (on(rules.closeTogether)) {
    drafts.push({
      type: 'compactness',
      priority: rules.closeTogether,
      ...covered('people', covers.compactness),
    });
  }
  if (on(rules.perDay)) {
    drafts.push({
      type: 'max_sessions_per_day',
      max: typedNumber(rules.perDayMax),
      priority: rules.perDay,
      ...covered('people', covers.max_sessions_per_day),
    });
  }
  if (on(rules.evenLoad)) {
    drafts.push({
      type: 'fair_load',
      priority: rules.evenLoad,
      ...covered('people', covers.fair_load),
    });
  }
  if (on(rules.preferredTimes)) {
    drafts.push({
      type: 'preferred_time_of_day',
      priority: rules.preferredTimes,
      ...covered('people', covers.preferred_time_of_day),
    });
  }
  if (on(rules.shortSpan)) {
    drafts.push({
      type: 'minimise_span',
      priority: rules.shortSpan,
      ...covered('sessions', covers.minimise_span),
    });
  }
  return drafts;
}

function toDraft(job: JobState, timeZone: string): JobDraft {
  return {
    timeZone,
    firstDay: civilKey(job.firstDay.year, job.firstDay.month, job.firstDay.day),
    lastDay: civilKey(job.lastDay.year, job.lastDay.month, job.lastDay.day),
    sessions: job.sessions.map(({ key, value }) => ({
      key,
      name: value.name,
      durationMin: value.minutes.trim() === '' ? 0 : Number(value.minutes),
      people: parseNames(value.people),
      optional: parseNames(value.optional),
      roomKind: value.roomKind,
      window:
        value.window === null
          ? undefined
          : {
              start: naiveLocal(value.window.day, value.window.from),
              end: naiveLocal(value.window.day, value.window.to),
            },
    })),
    rooms: job.rooms.map(({ key, value }) => ({
      key,
      name: value.name,
      kind: value.kind,
      capacity: value.seats.trim() === '' ? 0 : Number(value.seats),
    })),
    rules: toRules(job.rules),
  };
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** Who the Optional paste names that the People paste doesn't: someone in both is required. */
function optionalCount(value: SessionSheetValue): number {
  const required = new Set(parseNames(value.people).map(personOf));
  return parseNames(value.optional).filter((name) => !required.has(personOf(name))).length;
}

function sessionReading(value: SessionSheetValue): string {
  const minutes = Number(value.minutes);
  const parts = [
    value.minutes.trim() !== '' && Number.isInteger(minutes) && minutes > 0
      ? `${minutes} min`
      : 'No length',
    plural(parseNames(value.people).length, 'person', 'people'),
  ];
  const optional = optionalCount(value);
  if (optional > 0) parts.push(`${optional} optional`);
  if (value.roomKind.trim()) parts.push(value.roomKind.trim());
  if (value.window !== null) {
    parts.push(
      `${civilDayLabel(value.window.day)} ${timeOfDayLabel(value.window.from)}–${timeOfDayLabel(value.window.to)}`,
    );
  }
  return parts.join(' · ');
}

/** Whether someone has answered the link, in words. */
function answerReading(key: string, availability: Availability): string {
  if (availability.answers[key] !== undefined) return 'Answered';
  return availability.outOfDate.has(key) ? 'Answered for other dates' : 'Not answered yet';
}

/** The same, as the row's last column says it. */
function answerWord(key: string, availability: Availability): string {
  if (availability.answers[key] !== undefined) return 'Answered';
  return availability.outOfDate.has(key) ? 'Other dates' : 'Not yet';
}

function today(timeZone: string): CivilDate {
  const { year, month, day } = instantToZoned(Date.now(), timeZone);
  return { year, month, day };
}

function addDays(date: CivilDate, days: number): CivilDate {
  const { year, month, day } = civilAt(civilDayNumber(date.year, date.month, date.day) + days);
  return { year, month, day };
}

function emptyJob(timeZone: string): JobState {
  const first = today(timeZone);
  return {
    name: '',
    firstDay: first,
    lastDay: addDays(first, 4),
    sessions: [],
    rooms: [],
    rules: RULES_OFF,
  };
}

/** How long after the last edit a saved job is saved to the server again (#469). */
const SAVE_AFTER_MS = 800;

/** A share sheet exists on both phones, and in a browser only where it offers one. */
function canShare(): boolean {
  return (
    Platform.OS !== 'web' ||
    (typeof navigator !== 'undefined' && typeof navigator.share === 'function')
  );
}

/** The highest number among a draft's row keys, so a restored draft's next row gets a new one. */
function highestKey(job: JobState): number {
  return Math.max(
    0,
    ...[...job.sessions, ...job.rooms].map(({ key }) => Number(key.slice(1)) || 0),
  );
}

function minutesOf(time: TimeOfDay): number {
  return time.hour * 60 + time.minute;
}

function shortDay(date: CivilDate): string {
  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(Date.UTC(date.year, date.month - 1, date.day));
}

/** A new link's first reading: the job's name or dates, and the hours its rooms open or a working day. */
function linkValueOf(job: JobState): AvailabilityLinkValue {
  const hours = job.rules.openingHours;
  return {
    name: job.name.trim() || `Availability, ${shortDay(job.firstDay)} – ${shortDay(job.lastDay)}`,
    from:
      hours.length === 0
        ? { hour: 8, minute: 0 }
        : hours.map((set) => set.from).reduce((a, b) => (minutesOf(b) < minutesOf(a) ? b : a)),
    to:
      hours.length === 0
        ? { hour: 20, minute: 0 }
        : hours.map((set) => set.to).reduce((a, b) => (minutesOf(b) > minutesOf(a) ? b : a)),
  };
}

export default function ScheduleScreen() {
  const colour = useColour();
  const insets = useSafeAreaInsets();
  const { entitlements } = useEntitlements();
  // #717: a roster past the plan's limit is offered a plan in place of being sent.
  const [offeringPeople, setOfferingPeople] = useState(false);
  const auth = useAuth();
  const timeZone = useHomeTimeZone();
  const { weekStartsOn } = useSettings();
  const { run, setRun } = useScheduleRun();
  // The Schedule tab's three slides (#609). The tab draws at once, so it is ready at once.
  const tutorial = useTabTutorial('schedule', true);

  const [job, setJob] = useState<JobState>(() => emptyJob(timeZone));
  const [outcome, setOutcome] = useState<Outcome>({ kind: 'idle' });
  const [step, setStep] = useState<Step>('when');
  const [picking, setPicking] = useState<'first' | 'last' | null>(null);
  const [session, setSession] = useState<Editing<SessionSheetValue>>(null);
  const [room, setRoom] = useState<Editing<RoomSheetValue>>(null);
  const [covering, setCovering] = useState<CoverTarget | null>(null);
  // The job as the server has it (#469): its id once saved, and its link and answers.
  const [saved, setSaved] = useState<string | null>(null);
  const [matches, setMatches] = useState<Matches>({});
  const [links, setLinks] = useState<AvailabilityLink[]>([]);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [asking, setAsking] = useState<AvailabilityLinkValue | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  /** What sharing the link last said, where there was no share sheet to say it. */
  const [linkSaid, setLinkSaid] = useState<string | null>(null);
  /** The link last put on the clipboard by Copy link (#630), so its button can say so. */
  const [copiedLink, setCopiedLink] = useState<string | null>(null);
  const [matching, setMatching] = useState<Answer | null>(null);
  /** The link just made, shared once its sheet has left the screen. */
  const shareNext = useRef<AvailabilityLink | null>(null);
  /** An edit not yet saved to the server. */
  const dirty = useRef(false);

  const nextKey = useRef(0);
  const newKey = (prefix: string) => `${prefix}${++nextKey.current}`;
  // A check answers for the job as it was sent. Any edit since makes its answer stale.
  const version = useRef(0);
  const scroll = useRef<ScrollView>(null);
  const dayRows = useRef<Partial<Record<'first' | 'last', View | null>>>({});

  const draft = useMemo(() => toDraft(job, timeZone), [job, timeZone]);
  const roster = useMemo(() => rosterOf(draft), [draft]);
  // What a rule can cover (#382). A person is kept by name, since their key is positional.
  const coverable = useMemo<Record<CoverKind, CoverItem[]>>(
    () => ({
      rooms: job.rooms.map(({ key, value }) => ({
        key,
        name: value.name.trim() || 'Untitled room',
        detail: value.kind.trim() || undefined,
      })),
      people: roster.map((person) => ({
        key: personOf(person.name),
        name: person.name,
        detail: plural(person.sessions, 'session', 'sessions'),
      })),
      sessions: job.sessions.map(({ key, value }) => ({
        key,
        name: value.name.trim() || 'Untitled session',
        detail: value.minutes.trim() === '' ? undefined : `${value.minutes.trim()} min`,
      })),
    }),
    [job.rooms, job.sessions, roster],
  );

  const edit = (change: (job: JobState) => JobState) => {
    version.current += 1;
    dirty.current = true;
    setJob(change);
    setOutcome({ kind: 'idle' });
  };

  // The last saved job, opened again (#469). Not over anything typed while it was being read.
  useEffect(() => {
    let live = true;
    void readScheduleDraft<JobState>().then((stored) => {
      if (!live || stored === null || version.current > 0) return;
      nextKey.current = highestKey(stored.job);
      // A rule added since it was saved (#383's preferred times) opens off; a job saved before
      // it had a name (#688) opens with none.
      setJob({
        ...stored.job,
        name: stored.job.name ?? '',
        rules: { ...RULES_OFF, ...stored.job.rules },
      });
      setSaved(stored.jobId);
      setMatches(stored.matches);
    });
    return () => {
      live = false;
    };
  }, []);

  // A saved job is kept on this device as it changes, names and matches with it.
  useEffect(() => {
    if (saved !== null) void writeScheduleDraft({ jobId: saved, job, matches });
  }, [saved, job, matches]);

  const built = useMemo(() => buildSolveRequest(draft), [draft]);
  // A last day before the first is said on When as soon as it is set, not once Check is pressed
  // (#699); the rest of what can't be sent waits for Check. Said once, though a check marks it too.
  const crossed: Mark[] =
    !built.ok && built.problems.some((problem) => problem.field === 'dayOrder')
      ? [{ step: 'when', sentence: problemSentence({ step: 'when', field: 'dayOrder' }) }]
      : [];
  const marks = [
    ...crossed,
    ...(outcome.kind === 'marked'
      ? outcome.marks.filter((mark) => !crossed.some((it) => it.sentence === mark.sentence))
      : []),
  ];
  const marksOn = (step: WizardStep) => marks.filter((mark) => mark.step === step);
  const markFor = (step: WizardStep, key: string) =>
    marks
      .filter((mark) => mark.step === step && mark.key === key)
      .map((mark) => mark.sentence)
      .join(' ') || undefined;

  const marksOnStep = (it: Step) => marks.filter((mark) => stepOf(mark.step) === it).length;

  /** Each step opens at its top, with no date wheel left open behind it. */
  const go = (next: Step) => {
    setStep(next);
    setPicking(null);
    scroll.current?.scrollTo({ y: 0, animated: false });
  };

  // An opened day wheel comes up to the top of the list, as the editor's lists do: left where it
  // docked, the last day's opened under the pinned footer, out of sight (#830).
  useEffect(() => {
    if (picking === null) return;
    const row = dayRows.current[picking];
    const list = scroll.current;
    // Public on React Native's ScrollView but missing from its types.
    const content = (list as { getInnerViewRef?: () => View | null } | null)?.getInnerViewRef?.();
    if (row == null || list == null || content == null) return;
    row.measureLayout(content, (_x, y) => list.scrollTo({ y, animated: true }));
  }, [picking]);

  /** What to fix, and the first step it is on. A mark on the job as a whole stays on Check. */
  const mark = (marks: Mark[], checked: boolean) => {
    setOutcome({ kind: 'marked', marks, checked });
    go(STEPS.find((it) => marks.some((one) => stepOf(one.step) === it.step))?.step ?? 'check');
  };

  /** The caller's token; none is the signed-out answer, which is what a failed read of it is. */
  const tokenOf = async (): Promise<string | null> => {
    try {
      return (await auth.client?.auth.getSession())?.data.session?.access_token ?? null;
    } catch {
      return null;
    }
  };

  // An edit to a saved job is saved to it too, once typing stops, so the link's page shows the
  // job's dates as they are. A draft that can't be sent yet waits for one that can.
  useEffect(() => {
    if (saved === null || !dirty.current) return;
    const timer = setTimeout(() => {
      // Saved meanwhile by Make the schedule, with everyone's busy time: a save of this draft
      // would put the job back without it.
      if (!dirty.current) return;
      const built = buildSolveRequest(draft);
      if (!built.ok) return;
      dirty.current = false;
      void (async () => {
        const token = await tokenOf();
        if (token !== null) await editJob(token, saved, built.request);
      })();
    }, SAVE_AFTER_MS);
    return () => clearTimeout(timer);
    // `tokenOf` reads the client at call time.
  }, [draft, saved]);

  // Who has answered, read again each time Check is opened: answers arrive over days. While it is
  // open, read again when the app comes back to the front and on a pull (#624): an answer sent
  // meanwhile otherwise waited for Check to be left and opened again.
  const [answersAsked, setAnswersAsked] = useState(0);
  const [pulled, setPulled] = useState(false);
  useEffect(() => {
    if (step !== 'check' || saved === null) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setAnswersAsked((it) => it + 1);
    });
    return () => subscription.remove();
  }, [step, saved]);
  useEffect(() => {
    if (step !== 'check' || saved === null) return;
    let live = true;
    void (async () => {
      try {
        const token = await tokenOf();
        if (token === null || !live) return;
        const [made, responses, shared] = await Promise.all([
          listAvailabilityLinks(token, saved),
          listAvailabilityResponses(token, saved),
          listSharedFreeBusy(token, saved),
        ]);
        if (!live) return;
        if (made.ok) setLinks(made.job);
        if (responses.ok && shared.ok) setAnswers(answersOf(responses.job, shared.job));
      } finally {
        // A pull's spinner stops however the read ended.
        if (live) setPulled(false);
      }
    })();
    return () => {
      live = false;
    };
    // `tokenOf` reads the client at call time.
  }, [step, saved, answersAsked]);

  const link = openLink(links, Date.now());
  // #580: the link emailed to a group's roster, each person their own.
  const rosterEmail = useRosterEmail(
    saved === null || link === null
      ? null
      : { jobId: saved, kind: 'availability_link', linkId: link.id },
  );
  // The job's days, not the whole request: an error in a session or a rule leaves the dates the
  // answers were given for, and Check still says who answered (#625).
  const horizon = useMemo(() => jobHorizon(draft), [draft]);
  const grid = useMemo(
    () => (link !== null && horizon !== null ? gridOf({ horizon }, link) : null),
    [link, horizon],
  );
  const availability = useMemo(
    () => (grid === null ? null : readAvailability(roster, answers, matches, grid)),
    [roster, answers, matches, grid],
  );
  /** The request with everyone's busy time from the link, once the job has one. */
  const withAnswers = (request: SolveRequest) =>
    link === null || availability === null
      ? request
      : withAvailability(request, availability, gridOf(request, link));

  /** Mark what the draft can't send, on its step and row. */
  const markUnsendable = (problems: DraftProblem[]) =>
    mark(
      problems.map((problem) => ({
        step: problem.step,
        key: problem.key,
        sentence: problemSentence(problem),
      })),
      false,
    );

  const check = async () => {
    if (!built.ok) {
      markUnsendable(built.problems);
      return;
    }
    const sent = version.current;
    setOutcome({ kind: 'checking' });
    const token = await tokenOf();
    if (sent !== version.current) return;
    if (token === null) {
      setOutcome({ kind: 'signed-out' });
      return;
    }
    const answer = await validateJob(token, withAnswers(built.request));
    if (sent !== version.current) return;
    if (!answer.ok) {
      setOutcome({ kind: answer.reason });
      return;
    }
    if (answer.result.feasible) {
      setOutcome({ kind: 'feasible' });
      return;
    }
    mark(
      placeConflicts(draft, answer.result.conflicts).map((placed) => ({
        step: placed.step,
        key: placed.key,
        sentence:
          placed.step === 'when'
            ? 'The last day is before the first.'
            : CONFLICT_SENTENCE[placed.code],
      })),
      true,
    );
  };

  /**
   * Queue the checked job and open its result. The request is the one Check was answered for. A
   * saved job is edited and solved again in place (#469); one never saved is saved by being made.
   */
  const make = async () => {
    if (!built.ok) return;
    if (exceeds(entitlements, 'participants_per_job', roster.length)) {
      setOfferingPeople(true);
      return;
    }
    const request = withAnswers(built.request);
    const sent = version.current;
    setOutcome({ kind: 'submitting' });
    const token = await tokenOf();
    if (sent !== version.current) return;
    if (token === null) {
      setOutcome({ kind: 'signed-out' });
      return;
    }
    let jobId = saved;
    if (jobId === null) {
      const answer = await submitJob(token, request);
      if (sent !== version.current) return;
      if (!answer.ok) {
        setOutcome({ kind: 'feasible', unsent: true });
        return;
      }
      jobId = answer.job.id;
      setSaved(jobId);
    } else {
      dirty.current = false;
      const edited = await editJob(token, jobId, request);
      const solved = edited.ok ? await solveJob(token, jobId) : edited;
      if (sent !== version.current) return;
      if (!solved.ok) {
        setOutcome(
          solved.reason === 'solving' ? { kind: 'solving' } : { kind: 'feasible', unsent: true },
        );
        return;
      }
    }
    const name = job.name.trim();
    setRun({ jobId, request, names: nameBookOf(draft), ...(name && { name }), solve: Date.now() });
    setOutcome({ kind: 'feasible' });
    router.push('/schedule/job');
  };

  /** Hand the link out: the share sheet where there is one, the clipboard where there isn't. */
  const shareLink = (made: AvailabilityLink) => {
    if (made.url === null) {
      setLinkSaid('This server has no web address for links yet.');
      return;
    }
    const url = made.url;
    if (canShare()) {
      // iOS shares a link as a link; Android's sheet takes text only.
      void Share.share(Platform.OS === 'ios' ? { url } : { message: url }).catch(() => {});
      return;
    }
    void Clipboard.setStringAsync(url).then(() => setLinkSaid(`Link copied: ${url}`));
  };

  /** Share the job's link, or ask what a new one needs. */
  const askForAvailability = () => {
    setLinkSaid(null);
    if (link !== null) {
      shareLink(link);
      return;
    }
    if (!built.ok) {
      markUnsendable(built.problems);
      return;
    }
    setLinkError(null);
    setAsking(linkValueOf(job));
  };

  /** Save the job if it isn't yet, then make its link. */
  const makeLink = async () => {
    if (asking === null || !built.ok) return;
    if (minutesOf(asking.to) <= minutesOf(asking.from)) {
      setLinkError('The daily hours must end after they start.');
      return;
    }
    setLinkBusy(true);
    setLinkError(null);
    const token = await tokenOf();
    if (token === null) {
      setLinkBusy(false);
      setLinkError('Sign in to ask for availability.');
      return;
    }
    let jobId = saved;
    if (jobId === null) {
      const answer = await saveDraftJob(token, built.request);
      jobId = answer.ok ? answer.job.id : null;
      if (jobId !== null) setSaved(jobId);
    } else {
      dirty.current = false;
      // Refused while the solver has it: the link is still made, on the job as last sent.
      await editJob(token, jobId, built.request);
    }
    const made =
      jobId === null
        ? null
        : await makeAvailabilityLink(token, jobId, asking.name.trim() || 'Availability', {
            start: clock(asking.from),
            end: clock(asking.to),
          });
    setLinkBusy(false);
    if (made === null || !made.ok) {
      setLinkError('Couldn’t make the link. Nothing was sent; try again.');
      return;
    }
    setLinks((it) => [made.job, ...it]);
    shareNext.current = made.job;
    setAsking(null);
  };

  /** Start again from nothing. The saved job stays on the server; this device lets it go. */
  const newJob = () => {
    void clearScheduleDraft();
    version.current += 1;
    dirty.current = false;
    nextKey.current = 0;
    setJob(emptyJob(timeZone));
    setSaved(null);
    setMatches({});
    setLinks([]);
    setAnswers([]);
    setLinkSaid(null);
    setOutcome({ kind: 'idle' });
    go('when');
  };

  const saveSession = () => {
    if (session === null) return;
    const key = session.key ?? newKey('s');
    edit((it) => ({
      ...it,
      sessions:
        session.key === null
          ? [...it.sessions, { key, value: session.value }]
          : it.sessions.map((row) => (row.key === key ? { key, value: session.value } : row)),
    }));
    setSession(null);
  };

  const saveRoom = () => {
    if (room === null) return;
    const key = room.key ?? newKey('r');
    edit((it) => ({
      ...it,
      rooms:
        room.key === null
          ? [...it.rooms, { key, value: room.value }]
          : it.rooms.map((row) => (row.key === key ? { key, value: room.value } : row)),
    }));
    setRoom(null);
  };

  const dayRow = (which: 'first' | 'last', label: string, last = false) => {
    const value = which === 'first' ? job.firstDay : job.lastDay;
    return (
      <View ref={(node) => void (dayRows.current[which] = node)}>
        <Field
          label={label}
          last={last}
          below={
            picking === which ? (
              <DateWheel
                label={label}
                value={value}
                onChange={(day) =>
                  edit((it) =>
                    which === 'first' ? { ...it, firstDay: day } : { ...it, lastDay: day },
                  )
                }
              />
            ) : undefined
          }
        >
          <Disclosure
            name={label}
            value={civilDayLabel(value)}
            open={picking === which}
            onPress={() => setPicking((open) => (open === which ? null : which))}
          />
        </Field>
      </View>
    );
  };

  const whenMarks = marksOn('when');
  const said = answer(outcome, job.sessions.length === 0, run?.published === true);
  const at = STEPS.findIndex((it) => it.step === step);
  const before = STEPS[at - 1];
  const after = STEPS[at + 1];
  const rulesReading = rulesOn(job.rules) > 0 ? `${rulesOn(job.rules)} on` : undefined;
  // Why Check is held is said on Check, beside it. What a check found is said on every step.
  const sentence = said === null || (outcome.kind === 'idle' && step !== 'check') ? null : said;

  return (
    <SettingsPage
      title="Schedule job"
      action={
        <Button
          label="Published"
          leading="feed"
          variant="quiet"
          accessibilityLabel="Published feeds"
          onPress={() => router.push('/schedule/published')}
        />
      }
      scrollRef={scroll}
      refreshControl={
        step !== 'check' || saved === null ? undefined : (
          // In key ink on the page's stock, as the board's own marks are, not the platform's blue.
          <RefreshControl
            tintColor={colour.text}
            colors={[colour.text]}
            progressBackgroundColor={colour.surface}
            refreshing={pulled}
            onRefresh={() => {
              setPulled(true);
              setAnswersAsked((it) => it + 1);
            }}
          />
        )
      }
      band={<StepRule current={step} marks={marksOnStep} onPress={go} />}
      footer={
        <View style={styles.foot}>
          <View accessibilityLiveRegion="polite">
            {sentence === null ? null : (
              <Text variant="body" tone={sentence.failed ? 'danger' : 'default'}>
                {sentence.sentence}
              </Text>
            )}
          </View>
          <View style={styles.strip}>
            {before === undefined ? null : (
              // The word's chevron on the gutter, as the Tasks tab's Clear is on the far one.
              <View style={styles.back}>
                <Button
                  label="Back"
                  leading="previous"
                  variant="plain"
                  onPress={() => go(before.step)}
                />
              </View>
            )}
            {/* The action keeps the trailing end, on a line of its own under Back when the two
                don't fit one (a 200% Text Size, #816), as a sheet's footer does (#647). */}
            <View style={styles.action}>
              {after !== undefined ? (
                <Button label={`Next: ${after.title}`} onPress={() => go(after.step)} />
              ) : outcome.kind === 'feasible' ||
                outcome.kind === 'submitting' ||
                outcome.kind === 'solving' ? (
                <Button
                  label={outcome.kind === 'submitting' ? 'Sending…' : 'Make the schedule'}
                  disabled={outcome.kind === 'submitting'}
                  onPress={() => void make()}
                />
              ) : (
                <Button
                  label={outcome.kind === 'checking' ? 'Checking…' : 'Check the job'}
                  disabled={job.sessions.length === 0 || outcome.kind === 'checking'}
                  onPress={() => void check()}
                />
              )}
            </View>
          </View>
        </View>
      }
      sheets={
        <>
          {tutorial.sheet}
          <SessionSheet
            visible={session !== null}
            isNew={session?.key === null}
            value={session?.value ?? NEW_SESSION}
            onChange={(value) => setSession((it) => (it === null ? it : { ...it, value }))}
            peopleCount={parseNames(session?.value.people ?? '').length}
            optionalCount={optionalCount(session?.value ?? NEW_SESSION)}
            firstDay={job.firstDay}
            onSave={saveSession}
            onDelete={() => {
              const key = session?.key;
              edit((it) => ({ ...it, sessions: it.sessions.filter((row) => row.key !== key) }));
              setSession(null);
            }}
            onDismiss={() => setSession(null)}
            bottomInset={insets.bottom}
            topInset={insets.top}
          />
          <RoomSheet
            visible={room !== null}
            isNew={room?.key === null}
            value={room?.value ?? NEW_ROOM}
            onChange={(value) => setRoom((it) => (it === null ? it : { ...it, value }))}
            onSave={saveRoom}
            onDelete={() => {
              const key = room?.key;
              edit((it) => ({ ...it, rooms: it.rooms.filter((row) => row.key !== key) }));
              setRoom(null);
            }}
            onDismiss={() => setRoom(null)}
            bottomInset={insets.bottom}
            topInset={insets.top}
          />
          <CoverSheet
            visible={covering !== null}
            kind={COVER_KIND[covering?.rule ?? 'resource_capacity']}
            sentence={covering === null ? '' : coverSentence(covering)}
            items={coverable[COVER_KIND[covering?.rule ?? 'resource_capacity']]}
            value={covering === null ? null : coverOf(job.rules, covering)}
            onChange={(cover) => {
              if (covering !== null) {
                edit((it) => ({ ...it, rules: withCover(it.rules, covering, cover) }));
              }
            }}
            onDismiss={() => setCovering(null)}
            bottomInset={insets.bottom}
            topInset={insets.top}
          />
          <AvailabilityLinkSheet
            visible={asking !== null}
            value={asking ?? linkValueOf(job)}
            onChange={(value) => setAsking((it) => (it === null ? it : value))}
            busy={linkBusy}
            error={linkError}
            onMake={() => void makeLink()}
            onDismiss={() => setAsking(null)}
            onClosed={() => {
              const made = shareNext.current;
              shareNext.current = null;
              if (made !== null) shareLink(made);
            }}
            bottomInset={insets.bottom}
            topInset={insets.top}
          />
          <EmailRosterSheet
            {...rosterEmail.sheet}
            title="Email the link"
            bottomInset={insets.bottom}
            topInset={insets.top}
          />
          <OfferSheet
            visible={offeringPeople}
            offer={peopleOffer(
              entitlements?.tier ?? 'free',
              entitlements?.limits.participants_per_job ?? 0,
            )}
            onSeePlans={() => {
              setOfferingPeople(false);
              router.push('/settings/plans');
            }}
            onDismiss={() => setOfferingPeople(false)}
            bottomInset={insets.bottom}
            topInset={insets.top}
          />
          <AnswerMatchSheet
            visible={matching !== null}
            label={matching?.label ?? ''}
            via={matching?.slots === undefined ? 'calendar' : 'link'}
            people={coverable.people}
            value={matching === null ? undefined : matches[matching.key]}
            onChoose={(person) => {
              if (matching !== null) setMatches((it) => ({ ...it, [matching.key]: person }));
              setMatching(null);
            }}
            onDismiss={() => setMatching(null)}
            bottomInset={insets.bottom}
            topInset={insets.top}
          />
        </>
      }
    >
      {step !== 'when' ? null : (
        <View style={settingsStyles.group}>
          <SectionHead title="When" count={whenMarks.length} />
          <Field label="Job name">
            <TextField
              label="Job name"
              value={job.name}
              // Not an edit: the server never has the name, and a check still holds.
              onChange={(name) => setJob((it) => ({ ...it, name }))}
              placeholder="Exam week"
            />
          </Field>
          {dayRow('first', 'First day')}
          {dayRow('last', 'Last day')}
          <Field label="Time zone" last>
            <View style={settingsStyles.disclosure}>
              <Text variant="body" numeric>
                {timeZone}
              </Text>
            </View>
          </Field>
          {whenMarks.map((mark) => (
            <Text key={mark.sentence} variant="body" tone="danger" style={settingsStyles.note}>
              {mark.sentence}
            </Text>
          ))}
          {saved === null ? null : (
            <>
              <Text variant="body" tone="muted" style={settingsStyles.note}>
                This is your saved job, kept on this device. New job starts again from nothing.
              </Text>
              <View style={settingsStyles.actions}>
                <Button label="New job" leading="plus" variant="quiet" onPress={newJob} />
              </View>
            </>
          )}
        </View>
      )}

      {step !== 'sessions' ? null : (
        <View style={settingsStyles.group}>
          <SectionHead
            title="Sessions"
            reading={job.sessions.length > 0 ? String(job.sessions.length) : undefined}
            count={marksOn('sessions').length}
          />
          {job.sessions.length === 0 ? (
            <Text variant="body" tone="muted" style={styles.lead}>
              Each exam, lesson or match to place, with who takes it.
            </Text>
          ) : (
            <LinkList
              label="Sessions"
              items={job.sessions.map(({ key, value }) => ({
                key,
                label: value.name.trim() || 'Untitled session',
                reading: sessionReading(value),
                problem: markFor('sessions', key),
                onPress: () => setSession({ key, value }),
              }))}
            />
          )}
          <View style={settingsStyles.actions}>
            <Button
              label="Add a session"
              variant="quiet"
              onPress={() => setSession({ key: null, value: NEW_SESSION })}
            />
          </View>
        </View>
      )}

      {step !== 'rooms' ? null : (
        <View style={settingsStyles.group}>
          <SectionHead
            title="Rooms"
            reading={job.rooms.length > 0 ? String(job.rooms.length) : undefined}
            count={marksOn('rooms').length}
          />
          {job.rooms.length === 0 ? (
            <Text variant="body" tone="muted" style={styles.lead}>
              A session that names a room kind needs a room of that kind.
            </Text>
          ) : (
            <LinkList
              label="Rooms"
              items={job.rooms.map(({ key, value }) => ({
                key,
                label: value.name.trim() || 'Untitled room',
                reading: [
                  value.kind.trim() || 'No kind',
                  value.seats.trim() === ''
                    ? 'No seats'
                    : plural(Number(value.seats), 'seat', 'seats'),
                ].join(' · '),
                problem: markFor('rooms', key),
                onPress: () => setRoom({ key, value }),
              }))}
            />
          )}
          <View style={settingsStyles.actions}>
            <Button
              label="Add a room"
              variant="quiet"
              onPress={() => setRoom({ key: null, value: NEW_ROOM })}
            />
          </View>
        </View>
      )}

      {step !== 'rules' ? null : (
        <View style={settingsStyles.group}>
          <SectionHead title="Rules" reading={rulesReading} count={marksOn('rules').length} />
          <RuleList
            value={job.rules}
            onChange={(rules) => edit((it) => ({ ...it, rules }))}
            problems={Object.fromEntries(
              [...new Set(marksOn('rules').map((mark) => mark.key!))].map((key) => [
                key,
                markFor('rules', key),
              ]),
            )}
            items={coverable}
            onOpenCover={setCovering}
            covering={covering}
            weekStartsOn={weekStartsOn}
            preferring={availability === null ? undefined : preferringPeople(roster, availability)}
          />
        </View>
      )}

      {step !== 'check' ? null : (
        <>
          <View style={settingsStyles.group}>
            <SectionHead title="Check" count={0} />
            <LinkList
              label="The job"
              items={STEPS.slice(0, -1).map((it) => {
                const count = marksOnStep(it.step);
                return {
                  key: it.step,
                  label: it.title,
                  reading: {
                    when: `${civilDayLabel(job.firstDay)} – ${civilDayLabel(job.lastDay)}`,
                    sessions:
                      job.sessions.length > 0
                        ? plural(job.sessions.length, 'session', 'sessions')
                        : 'None yet',
                    rooms:
                      job.rooms.length > 0 ? plural(job.rooms.length, 'room', 'rooms') : 'None',
                    rules: rulesReading ?? 'All off',
                    check: '',
                  }[it.step],
                  problem: count > 0 ? `${count} to fix` : undefined,
                  onPress: () => go(it.step),
                };
              })}
            />
          </View>

          {availability === null || availability.unmatched.length === 0 ? null : (
            <View style={settingsStyles.group}>
              <SectionHead
                title="Answers to match"
                reading={String(availability.unmatched.length)}
                count={0}
              />
              <Text variant="body" tone="muted" style={styles.lead}>
                These names aren’t anyone’s in the job. Say whose each answer is.
              </Text>
              <LinkList
                label="Answers to match"
                items={availability.unmatched.map((answer) => ({
                  key: answer.key,
                  label: answer.label,
                  reading: answer.slots === undefined ? 'Shared calendar' : 'Which person?',
                  onPress: () => setMatching(answer),
                }))}
              />
            </View>
          )}

          <View style={settingsStyles.group}>
            <SectionHead
              title="People"
              reading={
                roster.length === 0
                  ? undefined
                  : availability !== null
                    ? `${Object.keys(availability.answers).length} of ${roster.length} answered`
                    : `${plural(roster.length, 'person', 'people')} across ${plural(job.sessions.length, 'session', 'sessions')}`
              }
              count={marksOn('people').length}
            />
            {roster.length === 0 ? null : (
              <View style={styles.ask}>
                <Button
                  label={
                    link !== null
                      ? 'Share availability link'
                      : links.length > 0
                        ? 'Make a new availability link'
                        : 'Ask for availability'
                  }
                  leading={link !== null ? 'export' : undefined}
                  variant="quiet"
                  onPress={askForAvailability}
                />
                {/* Where Share opens a sheet, Copy beside it, as a feed has (#630). Where there is
                    no sheet, Share already copies. */}
                {link === null || link.url === null || !canShare() ? null : (
                  <Button
                    label={copiedLink === link.url ? 'Link copied' : 'Copy link'}
                    variant="quiet"
                    onPress={() => {
                      const url = link.url;
                      if (url === null) return;
                      void Clipboard.setStringAsync(url).then(() => setCopiedLink(url));
                    }}
                  />
                )}
                {link === null ? null : (
                  <Button label="Email a group" variant="quiet" onPress={rosterEmail.start} />
                )}
              </View>
            )}
            <View accessibilityLiveRegion="polite">
              {link === null && links.length > 0 ? (
                <Text variant="body" tone="muted" style={styles.lead}>
                  The link has closed, and its answers with it. A new link asks everyone again.
                </Text>
              ) : linkSaid !== null ? (
                <Text variant="body" tone="muted" selectable style={styles.lead}>
                  {linkSaid}
                </Text>
              ) : null}
            </View>
            {roster.length === 0 ? (
              <Text variant="body" tone="muted" style={styles.lead}>
                Everyone named in a session is listed here, once.
              </Text>
            ) : (
              roster.map((person, index) => {
                const problem = markFor('people', person.key);
                return (
                  <View
                    key={person.key}
                    accessible
                    accessibilityLabel={[
                      person.name,
                      plural(person.sessions, 'session', 'sessions'),
                      availability === null ? undefined : answerReading(person.key, availability),
                      problem,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                    style={[
                      styles.person,
                      index < roster.length - 1 && {
                        borderBottomWidth: 1,
                        borderBottomColor: colour.border,
                      },
                    ]}
                  >
                    <View style={styles.personLine}>
                      <Text variant="body" style={styles.personName}>
                        {person.name}
                      </Text>
                      <Text variant="body" tone="muted" numeric>
                        {plural(person.sessions, 'session', 'sessions')}
                      </Text>
                      {availability === null ? null : (
                        <Text
                          variant="body"
                          tone={
                            availability.answers[person.key] === undefined ? 'muted' : 'default'
                          }
                          style={styles.answer}
                        >
                          {answerWord(person.key, availability)}
                        </Text>
                      )}
                    </View>
                    {problem === undefined ? null : (
                      <Text variant="body" tone="danger">
                        {problem}
                      </Text>
                    )}
                  </View>
                );
              })
            )}
          </View>
        </>
      )}
    </SettingsPage>
  );
}

/**
 * A section's name, and what it holds. **What is wrong in it is said in words** — `2 to fix` — and
 * drawn in `danger`, so the ink is never the only channel (NFR-6).
 */
function SectionHead({
  title,
  reading,
  count,
}: {
  title: string;
  reading?: string;
  count: number;
}) {
  return (
    <View style={styles.head}>
      {/* The Tasks comp's group head: heavy, 21dp (#507). */}
      <Text
        variant="title"
        accessibilityRole="header"
        {...headingLevel(2)}
        style={styles.headTitle}
      >
        {title}
      </Text>
      {reading === undefined ? null : (
        <Text variant="body" tone="muted" numeric style={styles.headReading}>
          {reading}
        </Text>
      )}
      {count === 0 ? null : (
        <Text variant="body" tone="danger" numeric>
          {`${count} to fix`}
        </Text>
      )}
    </View>
  );
}

/**
 * Where the coordinator is (#538): a 3dp bar a step, in key ink up to the current one and on the
 * hairline after it, each over its name at the tab bar's 11.5/700. A step with something to fix is
 * in `danger`, and its spoken name says how many in words, so the ink is never the only channel
 * (NFR-6). Each bar is a tab: the target is the whole cell, at least 44dp tall.
 *
 * The names are capped at 1.2× (#533): five of them share a phone's width, and the step's own head
 * under them scales in full.
 */
function StepRule({
  current,
  marks,
  onPress,
}: {
  current: Step;
  marks: (step: Step) => number;
  onPress: (step: Step) => void;
}) {
  const colour = useColour();
  const at = STEPS.findIndex((it) => it.step === current);
  return (
    <View accessibilityRole="tablist" accessibilityLabel="Steps" style={styles.rule}>
      {STEPS.map((it, index) => {
        const count = marks(it.step);
        const selected = index === at;
        return (
          <Pressable
            key={it.step}
            accessibilityRole="tab"
            accessibilityLabel={[
              `${it.title}, step ${index + 1} of ${STEPS.length}`,
              count > 0 ? `${count} to fix` : null,
            ]
              .filter(Boolean)
              .join(', ')}
            // As `Segmented`: `react-native-web` drops `accessibilityState.selected`.
            aria-selected={selected}
            onPress={() => onPress(it.step)}
            style={styles.ruleCell}
          >
            <View
              style={[
                styles.bar,
                {
                  backgroundColor:
                    count > 0 ? colour.danger : index <= at ? colour.field : colour.border,
                },
              ]}
            />
            <Text
              variant="label"
              tone={count > 0 ? 'danger' : selected ? 'default' : 'muted'}
              numberOfLines={1}
              // 13 rather than 11, as Settings' and the rules' sentences are now (#629); capped at
              // 1.1× so the five still fit a 390dp phone's width whole.
              maxScale={1.1}
              style={styles.ruleName}
            >
              {it.title}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * What the last check says, in one sentence — the pinned strip's words beside Check. A failure is
 * in `danger` and says so in words; its row marks say what, and where.
 */
function answer(
  outcome: Outcome,
  empty: boolean,
  published: boolean,
): { sentence: string; failed: boolean } | null {
  switch (outcome.kind) {
    case 'feasible':
      return outcome.unsent
        ? {
            sentence: 'Couldn’t send the job. Nothing was lost; make it again.',
            failed: true,
          }
        : {
            sentence: published
              ? 'Feasible. Subscribers keep the published schedule until you publish the new one.'
              : 'Feasible: every session fits between the first and last day.',
            failed: false,
          };
    case 'submitting':
      return {
        sentence: 'Feasible: every session fits between the first and last day.',
        failed: false,
      };
    case 'marked': {
      const job = outcome.marks.filter((mark) => mark.step === 'job');
      if (job.length > 0)
        return { sentence: job.map((mark) => mark.sentence).join(' '), failed: true };
      const count = outcome.marks.length;
      const where = Object.entries(WHERE)
        .filter(([step]) => outcome.marks.some((mark) => mark.step === step))
        .map(([, name]) => name);
      return {
        sentence: outcome.checked
          ? `Not feasible: ${count} to fix, on ${listed(where)}.`
          : `${count} to fix before it can be checked.`,
        failed: true,
      };
    }
    case 'solving':
      return {
        sentence: 'The solver has this job now. Make it again once it finishes.',
        failed: false,
      };
    case 'signed-out':
      return { sentence: 'Sign in to check a job.', failed: false };
    case 'unconfigured':
      return { sentence: 'This build has no server to check a job with.', failed: false };
    case 'unavailable':
      return {
        sentence: 'Couldn’t reach the solver. Nothing was lost; check again.',
        failed: true,
      };
    case 'idle':
      return empty ? { sentence: 'Add a session to check the job.', failed: false } : null;
    default:
      return null;
  }
}

const styles = StyleSheet.create({
  headTitle: { fontSize: 21, letterSpacing: -0.6 },
  head: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    columnGap: spacing.sm,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  // The reading yields and wraps under Dynamic Type before the name does.
  headReading: { flexShrink: 1 },
  lead: { paddingBottom: spacing.sm },
  person: { paddingVertical: spacing.sm, gap: spacing.xs },
  personLine: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  personName: { flex: 1 },
  // A fixed column, so the answers read down the roster as one.
  answer: { minWidth: 72, textAlign: 'right' },
  // Above the roster, which may run to 200 rows.
  ask: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingBottom: spacing.sm },
  // The sentence over the row, so Back, the sentence and Check never share a phone's width.
  foot: { gap: spacing.xs },
  strip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: spacing.md,
    rowGap: spacing.xs,
  },
  action: { marginLeft: 'auto', maxWidth: '100%' },
  back: { marginLeft: -spacing.md },
  rule: { flexDirection: 'row', gap: 5, paddingHorizontal: spacing.md },
  ruleCell: { flex: 1, minWidth: 0, minHeight: MIN_TARGET, paddingTop: spacing.sm, gap: 5 },
  bar: { height: 3 },
  ruleName: { lineHeight: 16 },
});
