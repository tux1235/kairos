import { Pressable, StyleSheet, View } from 'react-native';
import { Field } from '../components/Field';
import { Segmented } from '../components/Segmented';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { useColour } from '../theme';
import { MIN_TARGET, spacing } from '../tokens';
import type { MonthDensity } from './MonthView';

/** The six views FR-4 names. The order is the grain: a day, then more of it, then a year. */
export type CalendarView = 'day' | 'three-day' | 'week' | 'month' | 'agenda' | 'year';

export const CALENDAR_VIEWS = [
  { value: 'day', label: 'Day' },
  { value: 'three-day', label: '3-day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'agenda', label: 'Agenda' },
  { value: 'year', label: 'Year' },
] as const satisfies readonly { value: CalendarView; label: string }[];

const DENSITY_OPTIONS = [
  { value: 'compact', label: 'Compact' },
  { value: 'full', label: 'Full' },
] as const satisfies readonly { value: MonthDensity; label: string }[];

/** Whether the board draws tasks that are done (#467). The Tasks tab always keeps them. */
export type DoneTasks = 'show' | 'hide';

const DONE_TASK_OPTIONS = [
  { value: 'show', label: 'Show' },
  { value: 'hide', label: 'Hide' },
] as const satisfies readonly { value: DoneTasks; label: string }[];

export interface ViewPickerProps {
  visible: boolean;
  value: CalendarView;
  onChange: (view: CalendarView) => void;
  /** Offered under Month, because it is a property of that view and of no other. */
  density: MonthDensity;
  onDensityChange: (density: MonthDensity) => void;
  /**
   * Whether done tasks are drawn (#467). Unlike density it is offered under every view, after
   * them, because it applies to the whole board: the band, the month and the agenda.
   */
  doneTasks?: DoneTasks;
  onDoneTasksChange?: (doneTasks: DoneTasks) => void;
  onDismiss: () => void;
  bottomInset?: number;
}

/**
 * Which view the board is showing — as a plane, not as a row of six cells.
 *
 * **Six named views do not fit a segmented control.** At 390dp a sixth of the control row is
 * about 55dp, and `AGENDA` in tracked caps does not go in it; abbreviating to `A` or reaching
 * for a glyph would carry a destination on a mark, which this world does not do. The three
 * candidates that keep every view visible at once — wrapping the control to two rows, scrolling
 * it, or demoting three views behind a `More` — each break something real: a segmented control
 * is one connected object and has no two-row shape, a switcher you must scroll no longer answers
 * "what else is there" at a glance, and a `More` bucket invents a hierarchy no user could state.
 *
 * So the row **discloses** its picker and does not hold it, which is the construction DESIGN.md
 * already commits to and the one the editor's date rows use. It costs a tap on every view change.
 * That is the real price, and it is paid where the product can afford it: switching views is a
 * decision, not a gesture, and the pager — the control actually used every few seconds — keeps
 * its whole row.
 *
 * **The live view is carried by the cord**, the 3dp accent line down the row's leading edge that
 * already means *today* on the board and *now* in the time grid. Shape rather than tint: a row
 * either has the cord or has not, which is a difference that survives a monochrome bench and a
 * colour-blind reader (NFR-6). `aria-selected` says it a third time.
 *
 * **Density is offered under Month and nowhere else.** FR-4 asks for an explicit "show
 * everything" mode, and the honest place for a property of one view is inside the control that
 * chooses that view — reachable at the moment the user is thinking about months, and costing no
 * room on a control row already measured as full. Changing it closes the plane, because the
 * whole point of the press is to see the month it produces.
 */
export function ViewPicker({
  visible,
  value,
  onChange,
  density,
  onDensityChange,
  doneTasks = 'show',
  onDoneTasksChange,
  onDismiss,
  bottomInset,
}: ViewPickerProps) {
  const colour = useColour();

  if (!visible) return null;

  return (
    <Sheet visible title="View" onDismiss={onDismiss} bottomInset={bottomInset}>
      {CALENDAR_VIEWS.map((option, index) => {
        const live = option.value === value;

        return (
          <View key={option.value}>
            <Pressable
              accessibilityRole="button"
              // `aria-selected` rather than `accessibilityState`: `react-native-web` maps the
              // shorthand and drops the object form, which is the same fork `Segmented` makes.
              aria-selected={live}
              onPress={() => onChange(option.value)}
              style={[
                styles.row,
                index > 0 && { borderTopWidth: 1, borderTopColor: colour.border },
              ]}
            >
              {({ pressed }) => (
                <>
                  <View
                    style={[styles.cord, live && { backgroundColor: colour.accent }]}
                    testID={live ? 'view-cord' : undefined}
                  />
                  <Text variant="body" tone={live ? 'accent' : 'default'} numberOfLines={1}>
                    {option.label}
                  </Text>
                  {pressed ? (
                    <View style={[styles.pressed, { borderColor: colour.borderStrong }]} />
                  ) : null}
                </>
              )}
            </Pressable>

            {live && option.value === 'month' ? (
              <View style={styles.density}>
                <Field label="Density" last>
                  <View style={styles.densityControl}>
                    <Segmented
                      label="Month density"
                      options={DENSITY_OPTIONS}
                      value={density}
                      onChange={onDensityChange}
                    />
                  </View>
                </Field>
                <Text variant="caption" tone="muted">
                  Full shows every event and scrolls. Compact keeps the month on one screen.
                </Text>
              </View>
            ) : null}
          </View>
        );
      })}

      {/* After the six views and under a hairline, not under one of them: done tasks are a
          property of the whole board, where density is a property of the month alone. Changing
          it closes the plane, as density does, to show the board it produces. */}
      {onDoneTasksChange === undefined ? null : (
        <View style={[styles.board, { borderTopColor: colour.border }]}>
          <Field label="Done tasks" last>
            <View style={styles.densityControl}>
              <Segmented
                label="Done tasks"
                options={DONE_TASK_OPTIONS}
                value={doneTasks}
                onChange={onDoneTasksChange}
              />
            </View>
          </Field>
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: MIN_TARGET,
    paddingVertical: spacing.sm,
  },
  // The cord: present on the live row, absent on the others. It keeps its width either way so
  // the six names stay on one left margin and the list does not shift as the choice moves.
  cord: { width: 3, alignSelf: 'stretch', minHeight: 20, backgroundColor: 'transparent' },
  // The board's own press: a rule laid over the row, so nothing on it moves 2dp under a finger.
  pressed: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderWidth: 2,
    pointerEvents: 'none',
  },
  // Indented past the cord's channel, so the control reads as belonging to the row above it
  // rather than as a seventh view.
  density: { paddingLeft: spacing.md, paddingBottom: spacing.sm, gap: spacing.xs },
  densityControl: { flex: 1 },
  board: { borderTopWidth: 1, marginTop: spacing.xs },
});
