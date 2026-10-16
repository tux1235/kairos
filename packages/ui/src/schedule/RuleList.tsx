import { useState } from 'react';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Chevron } from '../components/Button';
import { ChoiceMark } from '../components/ChoiceMark';
import { Field } from '../components/Field';
import { Switch } from '../components/Switch';
import { Text } from '../components/Text';
import { TextField } from '../components/TextField';
import { WHEEL_ITEM_HEIGHT } from '../components/wheel-geometry';
import { TimeWheel } from '../calendar/DateTimeWheels';
import { Disclosure } from '../calendar/EventEditor';
import type { TimeOfDay } from '../calendar/event-draft';
import type { WeekStart } from '../calendar/month-grid';
import { useColour } from '../theme';
import { MIN_TARGET, radius, spacing } from '../tokens';
import { timeOfDayLabel } from './schedule-labels';
import { headingLevel } from '../components/heading-level';

export type RulePriority = 'off' | 'low' | 'medium' | 'high';

/** Who or what a rule covers (#382): `null` for all of its kind, or the chosen items' keys. */
export type Cover = readonly string[] | null;

/** The one kind of thing the solver reads a rule's `applies_to` as. */
export type CoverKind = 'rooms' | 'people' | 'sessions';

/** Something a rule can cover, as the Covers sheet lists it. */
export interface CoverItem {
  key: string;
  name: string;
  /** Beside the name, in muted ink: a room's kind, a session's length, a person's sessions. */
  detail?: string;
}

/** The rules that can be narrowed and hold once. Opening hours repeat, so each set has its own. */
export type CoverRule =
  | 'resource_capacity'
  | 'compactness'
  | 'max_sessions_per_day'
  | 'fair_load'
  | 'minimise_span'
  | 'preferred_time_of_day';

/** Whose cover a `CoverSheet` edits: one rule's, or one set of opening hours'. */
export type CoverTarget = { rule: CoverRule } | { rule: 'opening_hours'; set: number };

/** One set of opening hours. Days count from Sunday as 0, the way `Date` and the week start do. */
export interface OpeningHours {
  days: number[];
  from: TimeOfDay;
  to: TimeOfDay;
  rooms: Cover;
}

/** A job's rules as the list edits them: what was chosen and typed, not yet read. */
export interface RuleListValue {
  /** Empty is off. The first set starts over every room; each one added, over none yet. */
  openingHours: OpeningHours[];
  /** As typed. `null` is off. */
  gapMinutes: string | null;
  shareRooms: boolean;
  closeTogether: RulePriority;
  perDay: RulePriority;
  /** As typed, and kept while the preference is off so turning it back on finds it. */
  perDayMax: string;
  evenLoad: RulePriority;
  shortSpan: RulePriority;
  /** People's rather-not times from the link (#383). */
  preferredTimes: RulePriority;
  /** What each rule covers. Absent is all of its kind. */
  covers: Partial<Record<CoverRule, Cover>>;
}

export const RULES_OFF: RuleListValue = {
  openingHours: [],
  gapMinutes: null,
  shareRooms: false,
  closeTogether: 'off',
  perDay: 'off',
  perDayMax: '1',
  evenLoad: 'off',
  shortSpan: 'off',
  preferredTimes: 'off',
  covers: {},
};

export const COVER_KIND: Readonly<Record<CoverTarget['rule'], CoverKind>> = {
  opening_hours: 'rooms',
  resource_capacity: 'rooms',
  compactness: 'people',
  max_sessions_per_day: 'people',
  fair_load: 'people',
  minimise_span: 'sessions',
  preferred_time_of_day: 'people',
};

export function coverOf(value: RuleListValue, target: CoverTarget): Cover {
  return target.rule === 'opening_hours'
    ? (value.openingHours[target.set]?.rooms ?? null)
    : (value.covers[target.rule] ?? null);
}

export function withCover(value: RuleListValue, target: CoverTarget, cover: Cover): RuleListValue {
  return target.rule === 'opening_hours'
    ? {
        ...value,
        openingHours: value.openingHours.map((set, index) =>
          index === target.set ? { ...set, rooms: cover } : set,
        ),
      }
    : { ...value, covers: { ...value.covers, [target.rule]: cover } };
}

const ALL: Record<CoverKind, string> = {
  rooms: 'All rooms',
  people: 'Everyone',
  sessions: 'All sessions',
};

const KIND_LABEL: Record<CoverKind, string> = {
  rooms: 'Rooms',
  people: 'People',
  sessions: 'Sessions',
};

/**
 * A cover in words: `All rooms`, `Hall A`, `Hall A, Lab`, `3 rooms`. Keys no longer in the job
 * are not counted, so a deleted room leaves the reading when it leaves the list.
 */
export function coverReading(kind: CoverKind, cover: Cover, items: readonly CoverItem[]): string {
  if (cover === null) return ALL[kind];
  const chosen = items.filter((item) => cover.includes(item.key));
  if (chosen.length === 0) return 'None chosen';
  if (chosen.length <= 2) return chosen.map((item) => item.name).join(', ');
  return `${chosen.length} ${kind}`;
}

/** The rule a cover belongs to, in the list's own words: the Covers sheet's lead. */
export function coverSentence(target: CoverTarget): string {
  switch (target.rule) {
    case 'opening_hours':
      return OPENING;
    case 'resource_capacity':
      return SHARE;
    default:
      return PREFERENCES.find((it) => it.rule === target.rule)!.sentence;
  }
}

/** How many rules are on: the reading beside the section's name. */
export function rulesOn(value: RuleListValue): number {
  return [
    value.openingHours.length > 0,
    value.gapMinutes !== null,
    value.shareRooms,
    value.closeTogether !== 'off',
    value.perDay !== 'off',
    value.evenLoad !== 'off',
    value.shortSpan !== 'off',
    value.preferredTimes !== 'off',
  ].filter(Boolean).length;
}

export interface RuleListProps {
  value: RuleListValue;
  onChange: (value: RuleListValue) => void;
  /**
   * What is wrong with a rule, in a sentence, keyed by the rule: its name, or for a set of
   * opening hours `opening_hours.` and the set's place from 0 (`opening_hours.1`).
   */
  problems?: Partial<Record<string, string>>;
  /** What a rule can cover (#382), each kind in the job's own order. */
  items: Readonly<Record<CoverKind, readonly CoverItem[]>>;
  /** A Covers row was pressed. The caller opens `CoverSheet` on it. */
  onOpenCover: (target: CoverTarget) => void;
  /** The cover whose sheet is open, so its row reads as open. */
  covering?: CoverTarget | null;
  /** The user's first day of the week, which the opening days are drawn from. */
  weekStartsOn: WeekStart;
  /**
   * Who has marked times they'd rather not have, by name (#383): what the preferred-times rule
   * reads, said under it once it is on.
   */
  preferring?: readonly string[];
  locale?: string;
}

type Preference = 'closeTogether' | 'perDay' | 'evenLoad' | 'shortSpan' | 'preferredTimes';

const PREFERENCES: readonly {
  key: Preference;
  rule: Exclude<CoverRule, 'resource_capacity'>;
  sentence: string;
}[] = [
  {
    key: 'closeTogether',
    rule: 'compactness',
    sentence: 'Keep each person’s sessions close together',
  },
  { key: 'perDay', rule: 'max_sessions_per_day', sentence: 'Limit each person’s sessions a day' },
  { key: 'evenLoad', rule: 'fair_load', sentence: 'Even out each person’s busiest day' },
  { key: 'shortSpan', rule: 'minimise_span', sentence: 'Keep the whole schedule short' },
  {
    key: 'preferredTimes',
    rule: 'preferred_time_of_day',
    sentence: 'Respect people’s preferred times',
  },
];

const NO_ONE: readonly string[] = [];

/** Whose rather-not times the preferred-times rule weighs, in a sentence (#383). */
function preferringSentence(names: readonly string[]): string {
  if (names.length === 0) {
    return 'Nobody has marked a time they’d rather not have yet, so this has nothing to weigh.';
  }
  const who =
    names.length === 1
      ? names[0]
      : names.length === 2
        ? `${names[0]} and ${names[1]}`
        : `${names.length} people`;
  return `Weighs the times ${who} would rather not have, from their answers.`;
}

const PRIORITIES: readonly RulePriority[] = ['off', 'low', 'medium', 'high'];

const PRIORITY_LABEL: Record<RulePriority, string> = {
  off: 'Off',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
};

const OPENING = 'Rooms open only at set hours';
const GAP = 'A gap between a person’s sessions';
const SHARE = 'Rooms hold several sessions, up to their seats';

/** A school day, the likeliest hours a coordinator is about to set. */
const SCHOOL_HOURS = {
  days: [1, 2, 3, 4, 5],
  from: { hour: 8, minute: 0 },
  to: { hour: 16, minute: 0 },
};

/** A wheel open under a set of hours (`opens.1`), or a preference's priorities. */
type Opened = `opens.${number}` | `closes.${number}` | Preference | null;

/**
 * A Schedule Job's rules (#363, D-1, shaped through Impeccable with the owner, 2026-09-30).
 *
 * **Every rule is listed, and turned on in place.** The set is fixed and short; listing all of it
 * teaches what the solver can do, where an "Add a rule" step would hide it behind a choice of
 * type. A rule's settings open under its row, as the editor's choice rows do (#350).
 *
 * **Two groups, in the product's own terms**: what must hold (hard constraints, a switch each) and
 * what the solver should try to do (soft constraints, a priority each). **A weight is a priority,
 * Off · Low · Medium · High, never a number** — only the ratios between weights mean anything,
 * so a field for one would ask for a magic number. The priorities open as `RepeatList`'s rings,
 * with Off as the list's zero under the rod.
 *
 * **A rule covers all of its kind until narrowed** (#382, shaped with the owner, 2026-09-30). Once
 * on, it gains a Covers row naming the one kind the solver reads for it — rooms, people or
 * sessions — which opens `CoverSheet`. The gap has none, and says it covers everyone. **Only
 * opening hours repeat**, because two rooms keeping different hours is the likely first need:
 * each set added starts over no rooms, so it has to be pointed at one, and a room in two sets is
 * said to be open only when both are, which is what the solver does with it.
 *
 * **It says what it binds.** Opening hours close rooms, so a session without one is not held to
 * them; a room's seats count only while rooms are shared; and what the solver keeps whether asked
 * or not closes the list, rather than being offered as switches that would change nothing.
 */
export function RuleList({
  value,
  onChange,
  problems = {},
  items,
  onOpenCover,
  covering = null,
  weekStartsOn,
  preferring = NO_ONE,
  locale,
}: RuleListProps) {
  const colour = useColour();
  const [opened, setOpened] = useState<Opened>(null);
  const toggle = (which: Exclude<Opened, null>) =>
    setOpened((open) => (open === which ? null : which));
  const sets = value.openingHours;
  const setHours = (index: number, change: Partial<OpeningHours>) =>
    onChange({
      ...value,
      openingHours: sets.map((set, at) => (at === index ? { ...set, ...change } : set)),
    });
  const isCovering = (target: CoverTarget) =>
    covering !== null &&
    covering.rule === target.rule &&
    (target.rule !== 'opening_hours' ||
      (covering.rule === 'opening_hours' && covering.set === target.set));
  const coverRow = (target: CoverTarget, name: string, onRemove?: () => void, last = true) => {
    const kind = COVER_KIND[target.rule];
    return (
      <CoverRow
        kind={kind}
        name={name}
        reading={coverReading(kind, coverOf(value, target), items[kind])}
        open={isCovering(target)}
        onPress={() => onOpenCover(target)}
        onRemove={onRemove}
        last={last}
      />
    );
  };
  const twice = roomsInTwoSets(sets, items.rooms);

  return (
    <View>
      <GroupHead title="Must hold" />
      <RuleBlock>
        <SwitchRow
          sentence={OPENING}
          value={sets.length > 0}
          onChange={(on) => {
            setOpened(null);
            onChange({ ...value, openingHours: on ? [{ ...SCHOOL_HOURS, rooms: null }] : [] });
          }}
        />
        {sets.map((hours, index) => {
          const problem = problems[`opening_hours.${index}`];
          const opens = `opens.${index}` as const;
          const closes = `closes.${index}` as const;
          return (
            <View key={index} style={index > 0 && [styles.set, { borderTopColor: colour.border }]}>
              <Settings>
                {coverRow(
                  { rule: 'opening_hours', set: index },
                  index === 0 ? `${OPENING}, rooms` : `Hours ${index + 1}, rooms`,
                  index === 0
                    ? undefined
                    : () => {
                        setOpened(null);
                        onChange({ ...value, openingHours: sets.filter((_, at) => at !== index) });
                      },
                  false,
                )}
                <DayCells
                  days={hours.days}
                  weekStartsOn={weekStartsOn}
                  locale={locale}
                  onChange={(days) => setHours(index, { days })}
                />
                <Field
                  label="Opens"
                  below={
                    opened === opens ? (
                      <TimeWheel
                        label="Opening time"
                        value={hours.from}
                        onChange={(from) => setHours(index, { from })}
                        locale={locale}
                      />
                    ) : undefined
                  }
                >
                  <Disclosure
                    name="Opening time"
                    value={timeOfDayLabel(hours.from, locale)}
                    open={opened === opens}
                    onPress={() => toggle(opens)}
                  />
                </Field>
                <Field
                  label="Closes"
                  last
                  below={
                    opened === closes ? (
                      <TimeWheel
                        label="Closing time"
                        value={hours.to}
                        onChange={(to) => setHours(index, { to })}
                        locale={locale}
                      />
                    ) : undefined
                  }
                >
                  <Disclosure
                    name="Closing time"
                    value={timeOfDayLabel(hours.to, locale)}
                    open={opened === closes}
                    onPress={() => toggle(closes)}
                  />
                </Field>
                {problem === undefined ? null : (
                  <Text variant="body" tone="danger">
                    {problem}
                  </Text>
                )}
              </Settings>
            </View>
          );
        })}
        {sets.length === 0 ? null : (
          <Settings>
            {twice === null ? null : (
              <Text variant="note" tone="muted">
                {twice}
              </Text>
            )}
            <Text variant="note" tone="muted">
              Applies to rooms. A session that needs no room isn’t limited.
            </Text>
            <View style={styles.add}>
              <Button
                label="Hours for other rooms"
                leading="plus"
                variant="quiet"
                onPress={() =>
                  onChange({ ...value, openingHours: [...sets, { ...SCHOOL_HOURS, rooms: [] }] })
                }
              />
            </View>
          </Settings>
        )}
      </RuleBlock>

      <RuleBlock problem={problems.min_gap_between_sessions}>
        <SwitchRow
          sentence={GAP}
          problem={problems.min_gap_between_sessions}
          value={value.gapMinutes !== null}
          onChange={(on) => onChange({ ...value, gapMinutes: on ? '30' : null })}
        />
        {value.gapMinutes === null ? null : (
          <Settings>
            <Field label="Minutes" last>
              <TextField
                label="Gap in minutes"
                kind="number"
                value={value.gapMinutes}
                onChange={(gapMinutes) => onChange({ ...value, gapMinutes })}
                placeholder="30"
              />
            </Field>
            <Text variant="note" tone="muted">
              Covers everyone.
            </Text>
          </Settings>
        )}
      </RuleBlock>

      <RuleBlock problem={problems.resource_capacity} last>
        <SwitchRow
          sentence={SHARE}
          problem={problems.resource_capacity}
          value={value.shareRooms}
          onChange={(shareRooms) => onChange({ ...value, shareRooms })}
        />
        {value.shareRooms ? (
          <Settings>{coverRow({ rule: 'resource_capacity' }, `${SHARE}, rooms`)}</Settings>
        ) : null}
        <Text variant="note" tone="muted" style={styles.note}>
          A room can hold several sessions at once, up to its seats. Off, it holds one at a time,
          whatever its seats.
        </Text>
      </RuleBlock>

      <View style={[styles.group, { borderTopColor: colour.border }]}>
        <GroupHead title="Try to" />
        <Text variant="note" tone="muted" style={styles.lead}>
          The solver trades these off. A higher priority wins over a lower one.
        </Text>
        {PREFERENCES.map(({ key, rule, sentence }, index) => {
          const priority = value[key];
          const problem = problems[rule];
          return (
            <RuleBlock key={key} problem={problem} last={index === PREFERENCES.length - 1}>
              <PriorityRow
                sentence={sentence}
                priority={priority}
                problem={problem}
                open={opened === key}
                onPress={() => toggle(key)}
              />
              {opened === key ? (
                <Settings>
                  <PriorityList
                    label={sentence}
                    value={priority}
                    onChange={(chosen) => {
                      setOpened(null);
                      onChange({ ...value, [key]: chosen });
                    }}
                  />
                </Settings>
              ) : null}
              {priority === 'off' ? null : (
                <Settings>
                  {key === 'perDay' ? (
                    <Field label="At most">
                      <TextField
                        label="At most, sessions a day"
                        kind="number"
                        value={value.perDayMax}
                        onChange={(perDayMax) => onChange({ ...value, perDayMax })}
                        placeholder="1"
                      />
                    </Field>
                  ) : null}
                  {key === 'preferredTimes' ? (
                    <Text variant="note" tone="muted">
                      {preferringSentence(preferring)}
                    </Text>
                  ) : null}
                  {coverRow({ rule }, `${sentence}, ${COVER_KIND[rule]}`)}
                </Settings>
              )}
            </RuleBlock>
          );
        })}
      </View>

      <Text variant="note" tone="muted" style={styles.kept}>
        Always kept: nobody and no room is in two places at once, and a session with a set time
        stays inside it.
      </Text>
    </View>
  );
}

/**
 * The rooms more than one set of hours covers, in a sentence, or `null`. The solver closes a room
 * outside each of its sets, so it is open only where they all agree — worth saying, since two
 * sets read as two ways in.
 */
function roomsInTwoSets(sets: readonly OpeningHours[], rooms: readonly CoverItem[]): string | null {
  if (sets.length < 2) return null;
  const counted = rooms
    .map((room) => ({
      name: room.name,
      count: sets.filter((set) => set.rooms === null || set.rooms.includes(room.key)).length,
    }))
    .filter((room) => room.count > 1);
  if (counted.length === 0) return null;
  if (counted.length === 1) {
    const [{ name, count }] = counted as [{ name: string; count: number }];
    return count === 2
      ? `${name} is in two sets of hours, so it’s open only when both are.`
      : `${name} is in ${count} sets of hours, so it’s open only when all of them are.`;
  }
  const names = counted.map((room) => room.name);
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)} are each in more than one set of hours, so each is open only when all its sets are.`;
}

/**
 * What a rule covers, read in the cord, opening `CoverSheet` (#382). Named by its kind in tracked
 * caps, since the label names a thing; the reading is the job's own names. A set of hours after
 * the first ends in an X that removes it.
 */
function CoverRow({
  kind,
  name,
  reading,
  open,
  onPress,
  onRemove,
  last,
}: {
  kind: CoverKind;
  name: string;
  reading: string;
  open: boolean;
  onPress: () => void;
  onRemove?: () => void;
  /** Closing its rule's settings, which the rule's own hairline already ends. */
  last: boolean;
}) {
  return (
    <Field label={KIND_LABEL[kind]} last={last}>
      <Disclosure name={name} value={reading} open={open} onPress={onPress} />
      {onRemove === undefined ? null : (
        <Button
          label={`Remove these hours, ${reading}`}
          icon="close"
          variant="danger"
          onPress={onRemove}
        />
      )}
    </Field>
  );
}

function GroupHead({ title }: { title: string }) {
  return (
    <Text
      variant="label"
      tone="muted"
      caps
      accessibilityRole="header"
      {...headingLevel(3)}
      style={styles.groupHead}
    >
      {title}
    </Text>
  );
}

/** One rule, its settings, and what is wrong with it, closed by a hairline as a `Field` is. */
function RuleBlock({
  problem,
  last = false,
  children,
}: {
  problem?: string;
  last?: boolean;
  children: ReactNode;
}) {
  const colour = useColour();
  return (
    <View
      style={[styles.block, !last && { borderBottomWidth: 1, borderBottomColor: colour.border }]}
    >
      {children}
      {problem === undefined ? null : (
        <Text variant="body" tone="danger">
          {problem}
        </Text>
      )}
    </View>
  );
}

/** A rule's settings, set in a step so they read as the rule's and not as rules of their own. */
function Settings({ children }: { children: ReactNode }) {
  return <View style={styles.settings}>{children}</View>;
}

/** The rule in words, and the switch that turns it on. The sentence wraps; the switch keeps its size. */
function SwitchRow({
  sentence,
  problem,
  value,
  onChange,
}: {
  sentence: string;
  problem?: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.row}>
      <Text variant="body" style={styles.sentence}>
        {sentence}
      </Text>
      <Switch
        label={problem === undefined ? sentence : `${sentence}, ${problem}`}
        value={value}
        onChange={onChange}
      />
    </View>
  );
}

/**
 * A preference in words, and its priority read in the cord with `Disclosure`'s chevron. The whole
 * row is the target: the sentence is what a reader aims at, not the word at its end.
 */
function PriorityRow({
  sentence,
  priority,
  problem,
  open,
  onPress,
}: {
  sentence: string;
  priority: RulePriority;
  problem?: string;
  open: boolean;
  onPress: () => void;
}) {
  const colour = useColour();
  const spoken = `${sentence}, priority ${PRIORITY_LABEL[priority]}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={problem === undefined ? spoken : `${spoken}, ${problem}`}
      accessibilityState={{ expanded: open }}
      aria-expanded={open}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colour.surfaceMuted }]}
    >
      <Text variant="body" style={styles.sentence}>
        {sentence}
      </Text>
      <View style={styles.reading}>
        <Text
          variant="body"
          tone={priority === 'off' ? 'muted' : 'accent'}
          numberOfLines={1}
          style={open ? styles.open : null}
        >
          {PRIORITY_LABEL[priority]}
        </Text>
        <Chevron direction={open ? 'up' : 'down'} ink={colour.text} />
      </View>
    </Pressable>
  );
}

/** `RepeatList`'s construction: one answer of four, Off the zero under the rod. */
function PriorityList({
  label,
  value,
  onChange,
}: {
  label: string;
  value: RulePriority;
  onChange: (value: RulePriority) => void;
}) {
  const colour = useColour();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={`${label}, priority`}
      style={[styles.list, { backgroundColor: colour.surface, borderColor: colour.border }]}
    >
      {PRIORITIES.map((priority, index) => {
        const chosen = priority === value;
        return (
          <Pressable
            key={priority}
            accessibilityRole="radio"
            aria-checked={chosen}
            accessibilityLabel={PRIORITY_LABEL[priority]}
            onPress={() => onChange(priority)}
            style={({ pressed }) => [
              styles.choice,
              index === 0
                ? { borderBottomWidth: 2, borderBottomColor: colour.borderStrong }
                : index > 1 && { borderTopWidth: 1, borderTopColor: colour.border },
              pressed && { backgroundColor: colour.surfaceMuted },
            ]}
          >
            <ChoiceMark kind="one" chosen={chosen} />
            <Text
              variant="body"
              numberOfLines={1}
              style={[styles.choiceText, chosen && styles.open]}
            >
              {PRIORITY_LABEL[priority]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * The days rooms open, a cell each in the user's own week. A day that is open is a loaded member,
 * `field` under `onField` ink; a closed one is the same shape outlined — so the ground and the
 * outline both say it, and `checked` says it to the ear. Named in full to a reader, since `T` or
 * `Tue` is a thing to look at.
 */
function DayCells({
  days,
  weekStartsOn,
  locale,
  onChange,
}: {
  days: number[];
  weekStartsOn: WeekStart;
  locale?: string;
  onChange: (days: number[]) => void;
}) {
  const colour = useColour();
  const week = Array.from({ length: 7 }, (_, index) => (weekStartsOn + index) % 7);
  return (
    <View style={styles.days}>
      {week.map((day) => {
        const on = days.includes(day);
        return (
          <Pressable
            key={day}
            accessibilityRole="checkbox"
            aria-checked={on}
            accessibilityState={{ checked: on }}
            accessibilityLabel={weekdayName(day, 'long', locale)}
            onPress={() =>
              onChange(on ? days.filter((it) => it !== day) : [...days, day].sort((a, b) => a - b))
            }
            style={({ pressed }) => [
              styles.day,
              on
                ? {
                    backgroundColor: pressed ? colour.fieldPressed : colour.field,
                    borderColor: 'transparent',
                  }
                : {
                    borderColor: colour.textMuted,
                    backgroundColor: pressed ? colour.surfaceMuted : 'transparent',
                  },
            ]}
          >
            <Text variant="body" tone={on ? 'onField' : 'default'} numberOfLines={1}>
              {weekdayName(day, 'short', locale)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** 4 January 2026 was a Sunday, so day `n` of the week is the `n`th day after it. */
function weekdayName(day: number, width: 'long' | 'short', locale?: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: width, timeZone: 'UTC' }).format(
    new Date(Date.UTC(2026, 0, 4 + day)),
  );
}

const styles = StyleSheet.create({
  group: { borderTopWidth: 1, marginTop: spacing.sm },
  groupHead: { paddingTop: spacing.md, paddingBottom: spacing.xs },
  lead: { paddingBottom: spacing.xs },
  block: { paddingVertical: spacing.xs, gap: spacing.xs },
  row: {
    minHeight: MIN_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  // The sentence yields and wraps under Dynamic Type; the control keeps its size.
  sentence: { flex: 1 },
  reading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingRight: spacing.xs,
  },
  open: { fontWeight: '700' },
  settings: { paddingLeft: spacing.md, paddingBottom: spacing.xs, gap: spacing.xs },
  note: { paddingBottom: spacing.xs },
  kept: { paddingTop: spacing.md, paddingBottom: spacing.sm },
  // A set of hours after the first starts under a hairline, so each reads as its own.
  set: { borderTopWidth: 1, paddingTop: spacing.xs },
  add: { alignItems: 'flex-start' },
  list: { borderWidth: 1, borderRadius: radius.sm, overflow: 'hidden' },
  choice: {
    minHeight: WHEEL_ITEM_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  choiceText: { flexShrink: 1 },
  days: { flexDirection: 'row', gap: spacing.xs, paddingVertical: spacing.xs },
  // A day is a member sized to its word: on a phone the seven share the row, and on a wide screen
  // they stop growing rather than becoming 170dp bars.
  day: {
    flex: 1,
    maxWidth: 64,
    minHeight: MIN_TARGET,
    borderWidth: 1,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
