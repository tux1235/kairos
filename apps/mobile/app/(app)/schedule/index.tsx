/**
 * The Schedule tab: describe a Schedule Job and check it (#362, D-1, SSD §5.2).
 *
 * **One scrolling form in four ruled sections — When, Sessions, Rooms, People — with Check in a
 * strip pinned under it** (owner, through Impeccable `shape`, 2026-09-28). It is a sit-down task,
 * and a conflict is best read against the whole job rather than on a step three screens back.
 * Each conflict is drawn on the row it concerns, in words and in `danger`, and its section's head
 * counts them; after a failed check the list is brought to the first one.
 *
 * Check was first drawn at the foot of the form, as shaped. At 200 students that put it 200 rows
 * down, behind a roster nobody needs to read to press it — so it is pinned, beside one sentence
 * saying what the last check found, and People, the longest and the only derived section, is last.
 *
 * **Rules (#363) sit between Rooms and People**: they act on the sessions and rooms above them.
 * Every rule is listed and turned on in place (`RuleList`); what a rule cannot send is marked on it.
 * What a rule covers (#382) is chosen on `CoverSheet`, from the job's own rooms, people and sessions.
 *
 * **People are pasted per session**, the way a school holds them — a list per subject — and the
 * People section is the roster that paste reads as, once each. It is where a misspelt name shows
 * up as a second person; nothing here guesses that two spellings are one.
 *
 * **Once Check says Feasible, the strip's one action is Make the schedule** (#364): the job is
 * queued (`POST /v1/schedule-jobs`) and its result screen, `job.tsx`, is pushed over this one.
 * Check is not offered beside it — the job has not changed, so it would say the same again.
 * Once the last job made has a live feed (#365), the strip says making it again starts a new one.
 *
 * **The draft lives in this screen's memory** until #360 gives jobs somewhere to be saved.
 * **The job is read in the home time zone**: there is no zone picker in Kairos to offer.
 *
 * The logic — the request, where each conflict goes, the call — is `src/schedule-job.ts`.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ScrollView } from 'react-native';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import {
  Button,
  COVER_KIND,
  CoverSheet,
  DateWheel,
  Disclosure,
  Field,
  LinkList,
  RULES_OFF,
  RoomSheet,
  RuleList,
  SessionSheet,
  Text,
  civilDayLabel,
  coverOf,
  coverSentence,
  rulesOn,
  spacing,
  timeOfDayLabel,
  useColour,
  withCover,
} from '@kairos/ui';
import type {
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
import type { ConflictCode, Weekday } from '@kairos/contracts';
import { useAuth } from '../../../src/auth/session';
import { useSettings } from '../../../src/calendar-settings';
import { useHomeTimeZone } from '../../../src/home-time-zone';
import {
  buildSolveRequest,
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
import { nameBookOf, submitJob } from '../../../src/schedule-result';
import { useScheduleRun } from '../../../src/schedule-run';
import { SettingsPage, settingsStyles } from '../../../src/settings-page';

interface JobState {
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
  window: null,
};
const NEW_ROOM: RoomSheetValue = { name: '', kind: '', seats: '' };

const STEP_ORDER: readonly WizardStep[] = ['when', 'sessions', 'rooms', 'rules', 'people', 'job'];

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

function sessionReading(value: SessionSheetValue): string {
  const minutes = Number(value.minutes);
  const parts = [
    value.minutes.trim() !== '' && Number.isInteger(minutes) && minutes > 0
      ? `${minutes} min`
      : 'No length',
    plural(parseNames(value.people).length, 'person', 'people'),
  ];
  if (value.roomKind.trim()) parts.push(value.roomKind.trim());
  if (value.window !== null) {
    parts.push(
      `${civilDayLabel(value.window.day)} ${timeOfDayLabel(value.window.from)}–${timeOfDayLabel(value.window.to)}`,
    );
  }
  return parts.join(' · ');
}

function today(timeZone: string): CivilDate {
  const { year, month, day } = instantToZoned(Date.now(), timeZone);
  return { year, month, day };
}

function addDays(date: CivilDate, days: number): CivilDate {
  const { year, month, day } = civilAt(civilDayNumber(date.year, date.month, date.day) + days);
  return { year, month, day };
}

export default function ScheduleScreen() {
  const colour = useColour();
  const insets = useSafeAreaInsets();
  const auth = useAuth();
  const timeZone = useHomeTimeZone();
  const { weekStartsOn } = useSettings();
  const { run, setRun } = useScheduleRun();

  const [job, setJob] = useState<JobState>(() => {
    const first = today(timeZone);
    return {
      firstDay: first,
      lastDay: addDays(first, 4),
      sessions: [],
      rooms: [],
      rules: RULES_OFF,
    };
  });
  const [outcome, setOutcome] = useState<Outcome>({ kind: 'idle' });
  const [picking, setPicking] = useState<'first' | 'last' | null>(null);
  const [session, setSession] = useState<Editing<SessionSheetValue>>(null);
  const [room, setRoom] = useState<Editing<RoomSheetValue>>(null);
  const [covering, setCovering] = useState<CoverTarget | null>(null);

  const nextKey = useRef(0);
  const newKey = (prefix: string) => `${prefix}${++nextKey.current}`;
  // A check answers for the job as it was sent. Any edit since makes its answer stale.
  const version = useRef(0);
  const scroll = useRef<ScrollView>(null);
  const sectionTop = useRef<Partial<Record<WizardStep, number>>>({});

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
    setJob(change);
    setOutcome({ kind: 'idle' });
  };

  const marks = outcome.kind === 'marked' ? outcome.marks : [];
  const marksOn = (step: WizardStep) => marks.filter((mark) => mark.step === step);
  const markFor = (step: WizardStep, key: string) =>
    marks
      .filter((mark) => mark.step === step && mark.key === key)
      .map((mark) => mark.sentence)
      .join(' ') || undefined;

  // Bring the first thing to fix into view. Check is at the foot, so a mark on the job as a whole
  // is already where the reader is.
  useEffect(() => {
    if (outcome.kind !== 'marked') return;
    const first = STEP_ORDER.find((step) => outcome.marks.some((mark) => mark.step === step));
    const y = first === undefined ? undefined : sectionTop.current[first];
    if (first !== 'job' && y !== undefined) scroll.current?.scrollTo({ y, animated: true });
  }, [outcome]);

  /** The caller's token; none is the signed-out answer, which is what a failed read of it is. */
  const tokenOf = async (): Promise<string | null> => {
    try {
      return (await auth.client?.auth.getSession())?.data.session?.access_token ?? null;
    } catch {
      return null;
    }
  };

  const check = async () => {
    const built = buildSolveRequest(draft);
    if (!built.ok) {
      setOutcome({
        kind: 'marked',
        checked: false,
        marks: built.problems.map((problem) => ({
          step: problem.step,
          key: problem.key,
          sentence: problemSentence(problem),
        })),
      });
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
    const answer = await validateJob(token, built.request);
    if (sent !== version.current) return;
    if (!answer.ok) {
      setOutcome({ kind: answer.reason });
      return;
    }
    if (answer.result.feasible) {
      setOutcome({ kind: 'feasible' });
      return;
    }
    setOutcome({
      kind: 'marked',
      checked: true,
      marks: placeConflicts(draft, answer.result.conflicts).map((placed) => ({
        step: placed.step,
        key: placed.key,
        sentence:
          placed.step === 'when'
            ? 'The last day is before the first.'
            : CONFLICT_SENTENCE[placed.code],
      })),
    });
  };

  /** Queue the checked job and open its result. The request is the one Check was answered for. */
  const make = async () => {
    const built = buildSolveRequest(draft);
    if (!built.ok) return;
    const sent = version.current;
    setOutcome({ kind: 'submitting' });
    const token = await tokenOf();
    if (sent !== version.current) return;
    if (token === null) {
      setOutcome({ kind: 'signed-out' });
      return;
    }
    const answer = await submitJob(token, built.request);
    if (sent !== version.current) return;
    if (!answer.ok) {
      setOutcome({ kind: 'feasible', unsent: true });
      return;
    }
    setRun({ jobId: answer.job.id, request: built.request, names: nameBookOf(draft) });
    setOutcome({ kind: 'feasible' });
    router.push('/schedule/job');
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

  const section = (step: WizardStep) => ({
    onLayout: (event: { nativeEvent: { layout: { y: number } } }) => {
      sectionTop.current[step] = event.nativeEvent.layout.y;
    },
  });

  const dayRow = (which: 'first' | 'last', label: string, last = false) => {
    const value = which === 'first' ? job.firstDay : job.lastDay;
    return (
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
    );
  };

  const whenMarks = marksOn('when');
  const said = answer(outcome, job.sessions.length === 0, run?.published === true);

  return (
    <SettingsPage
      title="Schedule job"
      scrollRef={scroll}
      footer={
        <View style={styles.strip}>
          <Text
            variant="body"
            tone={said === null ? 'muted' : said.failed ? 'danger' : 'default'}
            accessibilityLiveRegion="polite"
            style={styles.answer}
          >
            {said?.sentence ?? ''}
          </Text>
          {outcome.kind === 'feasible' || outcome.kind === 'submitting' ? (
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
      }
      sheets={
        <>
          <SessionSheet
            visible={session !== null}
            isNew={session?.key === null}
            value={session?.value ?? NEW_SESSION}
            onChange={(value) => setSession((it) => (it === null ? it : { ...it, value }))}
            peopleCount={parseNames(session?.value.people ?? '').length}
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
        </>
      }
    >
      <View style={settingsStyles.group} {...section('when')}>
        <SectionHead title="When" count={whenMarks.length} />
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
      </View>

      <View
        style={[settingsStyles.group, { borderTopColor: colour.border }]}
        {...section('sessions')}
      >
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

      <View style={[settingsStyles.group, { borderTopColor: colour.border }]} {...section('rooms')}>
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

      <View style={[settingsStyles.group, { borderTopColor: colour.border }]} {...section('rules')}>
        <SectionHead
          title="Rules"
          reading={rulesOn(job.rules) > 0 ? `${rulesOn(job.rules)} on` : undefined}
          count={marksOn('rules').length}
        />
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
        />
      </View>

      <View
        style={[settingsStyles.group, { borderTopColor: colour.border }]}
        {...section('people')}
      >
        <SectionHead
          title="People"
          reading={
            roster.length > 0
              ? `${plural(roster.length, 'person', 'people')} across ${plural(job.sessions.length, 'session', 'sessions')}`
              : undefined
          }
          count={marksOn('people').length}
        />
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
      <Text variant="title" accessibilityRole="header" style={styles.headTitle}>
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
              ? 'Feasible. Making it again starts a new feed and link.'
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
      return {
        sentence: outcome.checked
          ? `Not feasible: ${count} to fix, marked in the list.`
          : `${count} to fix before it can be checked.`,
        failed: true,
      };
    }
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
  strip: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  // The sentence yields and wraps; Check keeps its whole label.
  answer: { flex: 1 },
});
