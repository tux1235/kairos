import { useEffect, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { Button } from '../components/Button';
import { ChoiceMark } from '../components/ChoiceMark';
import { Icon } from '../components/Icon';
import { Segmented } from '../components/Segmented';
import { Text } from '../components/Text';
import { NewFab } from '../calendar/NewFab';
import { TaskRow } from '../calendar/TaskRow';
import { UpButton } from '../calendar/UpButton';
import { ViewPills } from '../calendar/ViewPills';
import { useTheme } from '../theme';
import { blend, inks, radius, spacing } from '../tokens';
import type { Ink } from '../tokens';
import type { TutorialSlide } from './TutorialSheet';

/** The tabs with a tutorial (#609). Settings has none. */
export type TutorialTabName = 'calendar' | 'tasks' | 'schedule';

export interface TabTutorial {
  title: string;
  slides: readonly TutorialSlide[];
}

/**
 * What each tab's three slides teach (owner, 2026-10-17). Each says one thing a person needs on
 * their first visit, in the tab's own words, and leaves the rest to be found. The Calendar's
 * third slide says nothing of typing a sentence: that arrives with #720, and gets its line then.
 */
export const TAB_TUTORIALS: Record<TutorialTabName, TabTutorial> = {
  calendar: {
    title: 'Calendar',
    slides: [
      {
        heading: 'Swipe to turn the page',
        body: 'Swipe the board sideways for the next days or the last ones. Press the big date to come back to today.',
        scene: <PagingScene />,
      },
      {
        heading: 'Day, week, month or year',
        body: 'Pick a view from the pills. The arrow at the top goes up a level, from a week to its month and from a month to its year.',
        scene: <ViewsScene />,
      },
      {
        heading: 'New, and what the board shows',
        body: 'New adds an event. Show picks what is drawn: other people’s calendars, your free time, and how full the month is.',
        scene: <NewScene />,
      },
    ],
  },
  tasks: {
    title: 'Tasks',
    slides: [
      {
        heading: 'Add a task',
        body: 'Press + to add one. Give it a date, and a time if it has one, or leave it undated.',
        scene: <AddTaskScene />,
      },
      {
        heading: 'Tick it off, group it',
        body: 'Press the square when it’s done. New group gathers tasks your own way; done ones wait under Done.',
        scene: <GroupScene />,
      },
      {
        heading: 'On the calendar too',
        body: 'A task with a date shows on its day. Tasks added to an event in its editor move with the event.',
        scene: <BoardTasksScene />,
      },
    ],
  },
  schedule: {
    title: 'Schedule',
    slides: [
      {
        heading: 'Describe the job in five steps',
        body: 'When it runs, the sessions, the rooms and the rules. Check says what still needs fixing.',
        scene: <StepsScene />,
      },
      {
        heading: 'Ask people when they’re free',
        body: 'On Check, make a link and share it. People mark their busy times on their phone, with no account, and the answers come back here.',
        scene: <AvailabilityScene />,
      },
      {
        heading: 'Solve, compare, publish',
        body: 'Check the job to solve it. Compare the schedules it finds, then publish one as a calendar people subscribe to.',
        scene: <PublishScene />,
      },
    ],
  },
};

/**
 * A slide's picture: a still print of the tab's own parts, on the page's paper inside a hairline
 * frame. It is a picture, so nothing in it can be pressed or reached: no touch lands on it, and
 * on the web it is `inert`, which takes its buttons out of the keyboard's way as well.
 */
function TutorialScene({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { colour } = useTheme();
  const node = useRef<View>(null);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    (node.current as unknown as HTMLElement | null)?.setAttribute?.('inert', '');
  }, []);

  return (
    <View
      ref={node}
      pointerEvents="none"
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.scene,
        { backgroundColor: colour.background, borderColor: colour.border },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** An event as the board prints it: a flat screen of its ink, solid along the top, blended. */
function InkBlock({
  ink,
  title,
  time,
  style,
  children,
}: {
  ink: Ink;
  title: string;
  time?: string;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const { scheme } = useTheme();
  const drum = inks[scheme][ink];
  return (
    <View style={[styles.block, { borderTopColor: drum, mixBlendMode: blend[scheme] }, style]}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: drum, opacity: SCREEN[scheme] }]} />
      <View style={styles.blockLine}>
        <Text variant="caption" numberOfLines={1} style={styles.blockTitle}>
          {title}
        </Text>
        {children}
      </View>
      {time === undefined ? null : (
        <Text variant="caption" tone="muted" numeric style={styles.blockTime}>
          {time}
        </Text>
      )}
    </View>
  );
}

/** The board's flat tint, as `TimeGridView` lays it. */
const SCREEN = { light: 0.3, dark: 0.32 } as const;

function KeyRule() {
  const { colour } = useTheme();
  return <View style={[styles.keyRule, { backgroundColor: colour.borderStrong }]} />;
}

function PagingScene() {
  const { colour } = useTheme();
  const days = [
    { name: 'Mon', date: '19', block: { ink: 'blue', title: 'Lab', time: '09:00', top: 6 } },
    { name: 'Tue', date: '20', block: { ink: 'green', title: 'Gym', time: '12:00', top: 34 } },
    { name: 'Wed', date: '21', block: { ink: 'orange', title: 'Exam', time: '10:00', top: 18 } },
  ] as const;
  return (
    <TutorialScene>
      <View style={styles.posterRow}>
        <Icon name="left" ink={colour.textMuted} />
        <View style={styles.poster}>
          <Text variant="display" tone="accent" numeric maxScale={1} style={styles.numeral}>
            19
          </Text>
          <Text variant="title" maxScale={1.2}>
            Monday
          </Text>
        </View>
        <Icon name="right" ink={colour.textMuted} />
      </View>
      <KeyRule />
      <View style={styles.columns}>
        {days.map((day) => (
          <View key={day.name} style={[styles.column, { borderLeftColor: colour.border }]}>
            <Text variant="caption" tone={day.date === '19' ? 'default' : 'faint'} caps>
              {day.name}
            </Text>
            <InkBlock
              ink={day.block.ink}
              title={day.block.title}
              time={day.block.time}
              style={{ marginTop: day.block.top }}
            />
          </View>
        ))}
      </View>
    </TutorialScene>
  );
}

function ViewsScene() {
  const { colour } = useTheme();
  return (
    <TutorialScene style={styles.viewsScene}>
      <View style={styles.inset}>
        <UpButton name="Month" onPress={() => {}} />
      </View>
      <View style={styles.pills}>
        <ViewPills value="week" onChange={() => {}} />
      </View>
      <KeyRule />
      <View style={styles.weekdays}>
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, at) => (
          <View key={at} style={[styles.weekday, { borderLeftColor: colour.border }]}>
            <Text variant="caption" tone="faint">
              {day}
            </Text>
          </View>
        ))}
      </View>
    </TutorialScene>
  );
}

function NewScene() {
  return (
    <TutorialScene>
      <View style={styles.tools}>
        <Button label="Search" icon="search" variant="quiet" onPress={() => {}} />
        <Button label="Show" icon="layers" variant="quiet" onPress={() => {}} />
      </View>
      <KeyRule />
      <View style={styles.newBoard}>
        <InkBlock ink="violet" title="Team sync" time="14:00" style={styles.wide} />
      </View>
      <NewFab onPress={() => {}} />
    </TutorialScene>
  );
}

function AddTaskScene() {
  return (
    <TutorialScene>
      <View style={styles.tools}>
        <Button label="New group" variant="quiet" onPress={() => {}} />
        <Button label="New task" icon="plus" large onPress={() => {}} />
      </View>
      <View style={styles.list}>
        <TaskRow
          task={{ id: 'report', title: 'Lab report', dueMs: null, allDay: false, done: false }}
          detail="Tue 20 Oct"
          time="15:00"
          onToggle={() => {}}
          onPress={() => {}}
        />
      </View>
    </TutorialScene>
  );
}

function GroupScene() {
  return (
    <TutorialScene>
      <View style={styles.groupHead}>
        <Text variant="title">Work</Text>
        <Text variant="label" tone="faint" numeric>
          2
        </Text>
        <View style={styles.push} />
        <Button label="Edit" variant="plain" onPress={() => {}} />
      </View>
      <View style={styles.list}>
        <TaskRow
          task={{ id: 'slides', title: 'Send the slides', dueMs: null, allDay: true, done: true }}
          detail="Mon 19 Oct"
          onToggle={() => {}}
          onPress={() => {}}
        />
        <TaskRow
          task={{ id: 'room', title: 'Book a room', dueMs: null, allDay: true, done: false }}
          detail="Thu 22 Oct"
          onToggle={() => {}}
          onPress={() => {}}
        />
      </View>
    </TutorialScene>
  );
}

function BoardTasksScene() {
  return (
    <TutorialScene>
      <View style={styles.band}>
        <ChoiceMark kind="many" chosen={false} small />
        <Text variant="caption" style={styles.bandWord}>
          2 tasks
        </Text>
      </View>
      <KeyRule />
      <View style={styles.newBoard}>
        <InkBlock ink="teal" title="Chemistry lab" time="14:00" style={styles.wide}>
          <ChoiceMark kind="many" chosen={false} small />
        </InkBlock>
      </View>
    </TutorialScene>
  );
}

function StepsScene() {
  const { colour } = useTheme();
  const steps = ['When', 'Sessions', 'Rooms', 'Rules', 'Check'];
  return (
    <TutorialScene>
      <View style={styles.stepRule}>
        {steps.map((step, at) => (
          <View key={step} style={styles.stepCell}>
            <View
              style={[
                styles.stepBar,
                { backgroundColor: at <= 1 ? colour.borderStrong : colour.border },
              ]}
            />
            <Text
              variant="caption"
              tone={at <= 1 ? 'default' : 'faint'}
              maxScale={1.2}
              numberOfLines={1}
              style={styles.stepName}
            >
              {step}
            </Text>
          </View>
        ))}
      </View>
      <View style={styles.list}>
        <Text variant="heading">Maths paper 1</Text>
        <Text variant="caption" tone="muted" numeric>
          90 min · 24 people
        </Text>
      </View>
      <View style={[styles.stepFooter, { borderTopColor: colour.borderStrong }]}>
        <Button label="Back" variant="plain" onPress={() => {}} />
        <Button label="Next: Rooms" variant="primary" onPress={() => {}} />
      </View>
    </TutorialScene>
  );
}

function AvailabilityScene() {
  const { colour } = useTheme();
  const people = [
    { name: 'Ana', answer: 'Answered' },
    { name: 'Ben', answer: 'Not yet' },
    { name: 'Cleo', answer: 'Answered' },
  ];
  return (
    <TutorialScene>
      <View style={styles.inset}>
        <Button
          label="Share availability link"
          leading="export"
          variant="quiet"
          onPress={() => {}}
        />
      </View>
      <View style={styles.groupHead}>
        <Text variant="heading">People</Text>
        <View style={styles.push} />
        <Text variant="label" tone="faint" numeric>
          2 of 3 answered
        </Text>
      </View>
      {people.map((person) => (
        <View key={person.name} style={[styles.person, { borderTopColor: colour.border }]}>
          <Text variant="body">{person.name}</Text>
          <Text variant="body" tone={person.answer === 'Answered' ? 'default' : 'muted'}>
            {person.answer}
          </Text>
        </View>
      ))}
    </TutorialScene>
  );
}

function PublishScene() {
  const { colour } = useTheme();
  return (
    <TutorialScene>
      <View style={styles.inset}>
        <Segmented
          label="Schedule"
          options={[
            { value: 1, label: '1' },
            { value: 2, label: '2' },
            { value: 3, label: '3' },
          ]}
          value={1}
          onChange={() => {}}
        />
      </View>
      {[
        { title: 'Maths paper 1', when: 'Mon 09:00 · Hall' },
        { title: 'Physics', when: 'Tue 11:00 · Room 2' },
      ].map((session) => (
        <View key={session.title} style={[styles.person, { borderTopColor: colour.border }]}>
          <Text variant="body">{session.title}</Text>
          <Text variant="caption" tone="muted" numeric>
            {session.when}
          </Text>
        </View>
      ))}
      <View style={[styles.stepFooter, { borderTopColor: colour.borderStrong }]}>
        <Button label="Publish schedule 1" variant="primary" onPress={() => {}} />
      </View>
    </TutorialScene>
  );
}

const styles = StyleSheet.create({
  scene: {
    minHeight: 184,
    borderWidth: 1,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  viewsScene: { paddingTop: spacing.xs },
  inset: { flexDirection: 'row', paddingHorizontal: spacing.sm, paddingTop: spacing.sm },
  posterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.sm,
  },
  poster: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  numeral: { fontSize: 48, lineHeight: 50, letterSpacing: -2.5 },
  keyRule: { height: 2 },
  columns: { flexDirection: 'row', flex: 1 },
  column: {
    flex: 1,
    borderLeftWidth: 1,
    paddingHorizontal: 3,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
  },
  block: { borderTopWidth: 3, paddingHorizontal: 4, paddingVertical: 3, minHeight: 40 },
  blockLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  blockTitle: { fontWeight: '800', flexShrink: 1 },
  blockTime: { fontSize: 9.5, lineHeight: 12 },
  pills: { marginHorizontal: -spacing.sm, paddingBottom: spacing.sm },
  weekdays: { flexDirection: 'row', flex: 1 },
  weekday: { flex: 1, alignItems: 'center', borderLeftWidth: 1, paddingTop: spacing.xs },
  tools: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
  },
  newBoard: { flex: 1, padding: spacing.sm, paddingBottom: 72 },
  wide: { width: '62%' },
  list: { paddingHorizontal: spacing.sm, paddingBottom: spacing.sm },
  groupHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.sm,
    paddingLeft: spacing.sm,
    paddingRight: spacing.xs,
    paddingTop: spacing.sm,
  },
  push: { flex: 1 },
  band: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  bandWord: { fontWeight: '800' },
  stepRule: { flexDirection: 'row', gap: 3, padding: spacing.sm },
  stepCell: { flex: 1, minWidth: 0 },
  stepBar: { height: 3 },
  stepName: { marginTop: spacing.xs, fontWeight: '700' },
  stepFooter: {
    marginTop: 'auto',
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    borderTopWidth: 2,
    padding: spacing.sm,
  },
  person: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
    borderTopWidth: 1,
    marginHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
});
