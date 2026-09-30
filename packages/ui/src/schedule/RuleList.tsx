import { useState } from 'react';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Chevron } from '../components/Button';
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
import { radius, spacing } from '../tokens';
import { timeOfDayLabel } from './schedule-labels';

export type RulePriority = 'off' | 'low' | 'medium' | 'high';

/** A rule's name as the solver contract spells its type, which is how a problem finds its row. */
export type RuleName =
  | 'opening_hours'
  | 'min_gap_between_sessions'
  | 'resource_capacity'
  | 'compactness'
  | 'max_sessions_per_day'
  | 'fair_load'
  | 'minimise_span';

/** A job's rules as the list edits them: what was chosen and typed, not yet read. */
export interface RuleListValue {
  /** `null` is off. Days count from Sunday as 0, the way `Date` and the week start do. */
  openingHours: { days: number[]; from: TimeOfDay; to: TimeOfDay } | null;
  /** As typed. `null` is off. */
  gapMinutes: string | null;
  shareRooms: boolean;
  closeTogether: RulePriority;
  perDay: RulePriority;
  /** As typed, and kept while the preference is off so turning it back on finds it. */
  perDayMax: string;
  evenLoad: RulePriority;
  shortSpan: RulePriority;
}

export const RULES_OFF: RuleListValue = {
  openingHours: null,
  gapMinutes: null,
  shareRooms: false,
  closeTogether: 'off',
  perDay: 'off',
  perDayMax: '1',
  evenLoad: 'off',
  shortSpan: 'off',
};

/** How many rules are on: the reading beside the section's name. */
export function rulesOn(value: RuleListValue): number {
  return [
    value.openingHours !== null,
    value.gapMinutes !== null,
    value.shareRooms,
    value.closeTogether !== 'off',
    value.perDay !== 'off',
    value.evenLoad !== 'off',
    value.shortSpan !== 'off',
  ].filter(Boolean).length;
}

export interface RuleListProps {
  value: RuleListValue;
  onChange: (value: RuleListValue) => void;
  /** What is wrong with a rule, in a sentence, keyed by the rule. */
  problems?: Partial<Record<RuleName, string>>;
  /** The user's first day of the week, which the opening days are drawn from. */
  weekStartsOn: WeekStart;
  locale?: string;
}

type Preference = 'closeTogether' | 'perDay' | 'evenLoad' | 'shortSpan';

const PREFERENCES: readonly { key: Preference; rule: RuleName; sentence: string }[] = [
  {
    key: 'closeTogether',
    rule: 'compactness',
    sentence: 'Keep each person’s sessions close together',
  },
  { key: 'perDay', rule: 'max_sessions_per_day', sentence: 'Limit each person’s sessions a day' },
  { key: 'evenLoad', rule: 'fair_load', sentence: 'Even out each person’s busiest day' },
  { key: 'shortSpan', rule: 'minimise_span', sentence: 'Keep the whole schedule short' },
];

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

type Opened = 'opens' | 'closes' | Preference | null;

/**
 * A Schedule Job's rules (#363, D-1, shaped through Impeccable with the owner, 2026-09-30).
 *
 * **Every rule is listed, and turned on in place.** A job holds each rule once and each covers the
 * whole job, so the set is fixed and short; listing all of it teaches what the solver can do,
 * where an "Add a rule" step would hide it behind a choice of type. A rule's settings open under
 * its row, as the editor's choice rows do (#350).
 *
 * **Two groups, in the product's own terms**: what must hold (hard constraints, a switch each) and
 * what the solver should try to do (soft constraints, a priority each). **A weight is a priority,
 * Off · Low · Medium · High, never a number** — only the ratios between weights mean anything,
 * so a field for one would ask for a magic number. The priorities open as `RepeatList`'s rings,
 * with Off as the list's zero under the rod.
 *
 * **It says what it binds.** Opening hours close rooms, so a session without one is not held to
 * them; a room's seats count only while rooms are shared; and what the solver keeps whether asked
 * or not closes the list, rather than being offered as switches that would change nothing.
 */
export function RuleList({ value, onChange, problems = {}, weekStartsOn, locale }: RuleListProps) {
  const colour = useColour();
  const [opened, setOpened] = useState<Opened>(null);
  const toggle = (which: Exclude<Opened, null>) =>
    setOpened((open) => (open === which ? null : which));
  const hours = value.openingHours;

  return (
    <View>
      <GroupHead title="Must hold" />
      <RuleBlock problem={problems.opening_hours}>
        <SwitchRow
          sentence={OPENING}
          problem={problems.opening_hours}
          value={hours !== null}
          onChange={(on) => {
            if (!on) setOpened(null);
            onChange({ ...value, openingHours: on ? SCHOOL_HOURS : null });
          }}
        />
        {hours === null ? null : (
          <Settings>
            <DayCells
              days={hours.days}
              weekStartsOn={weekStartsOn}
              locale={locale}
              onChange={(days) => onChange({ ...value, openingHours: { ...hours, days } })}
            />
            <Field
              label="Opens"
              below={
                opened === 'opens' ? (
                  <TimeWheel
                    label="Opening time"
                    value={hours.from}
                    onChange={(from) => onChange({ ...value, openingHours: { ...hours, from } })}
                    locale={locale}
                  />
                ) : undefined
              }
            >
              <Disclosure
                name="Opening time"
                value={timeOfDayLabel(hours.from, locale)}
                open={opened === 'opens'}
                onPress={() => toggle('opens')}
              />
            </Field>
            <Field
              label="Closes"
              last
              below={
                opened === 'closes' ? (
                  <TimeWheel
                    label="Closing time"
                    value={hours.to}
                    onChange={(to) => onChange({ ...value, openingHours: { ...hours, to } })}
                    locale={locale}
                  />
                ) : undefined
              }
            >
              <Disclosure
                name="Closing time"
                value={timeOfDayLabel(hours.to, locale)}
                open={opened === 'closes'}
                onPress={() => toggle('closes')}
              />
            </Field>
            <Text variant="caption" tone="muted">
              Applies to rooms. A session that needs no room isn’t limited.
            </Text>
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
        <Text variant="caption" tone="muted" style={styles.note}>
          A room can hold several sessions at once, up to its seats. Off, it holds one at a time,
          whatever its seats.
        </Text>
      </RuleBlock>

      <View style={[styles.group, { borderTopColor: colour.border }]}>
        <GroupHead title="Try to" />
        <Text variant="caption" tone="muted" style={styles.lead}>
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
              {key === 'perDay' && priority !== 'off' ? (
                <Settings>
                  <Field label="At most" last>
                    <TextField
                      label="At most, sessions a day"
                      kind="number"
                      value={value.perDayMax}
                      onChange={(perDayMax) => onChange({ ...value, perDayMax })}
                      placeholder="1"
                    />
                  </Field>
                </Settings>
              ) : null}
            </RuleBlock>
          );
        })}
      </View>

      <Text variant="caption" tone="muted" style={styles.kept}>
        Always kept: nobody and no room is in two places at once, and a session with a set time
        stays inside it.
      </Text>
    </View>
  );
}

function GroupHead({ title }: { title: string }) {
  return (
    <Text variant="label" tone="muted" caps accessibilityRole="header" style={styles.groupHead}>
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
        <Chevron direction={open ? 'up' : 'down'} ink={colour.accent} />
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
    minHeight: 44,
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
    minHeight: 44,
    borderWidth: 1,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
