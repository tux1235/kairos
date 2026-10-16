import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Defs, Line, Pattern, Rect } from 'react-native-svg';
import { civilAt } from '@kairos/core';
import { Button } from '../components/Button';
import { Text } from '../components/Text';
import { clockFormat } from '../calendar/clock';
import { useColour } from '../theme';
import { MIN_TARGET, radius, spacing } from '../tokens';
import {
  isCellBusy,
  isDayBusy,
  markCell,
  toggleMarkCell,
  toggleMarkDay,
  type AvailabilityCell,
  type Mark,
  type Marks,
  type AvailabilityDay,
  type AvailabilityLayout,
} from './availability-grid';

export interface AvailabilityGridProps {
  layout: AvailabilityLayout;
  busy: ReadonlySet<number>;
  onChange: (busy: ReadonlySet<number>) => void;
  /** The slots the respondent would rather not have (#383). Absent: none. */
  avoid?: ReadonlySet<number>;
  onAvoidChange?: (avoid: ReadonlySet<number>) => void;
  /** What a tap, a drag or a day's header paints. Busy unless the page says otherwise. */
  mark?: Mark;
  locale?: string;
}

const NO_SLOTS: ReadonlySet<number> = new Set();

const MARK_WORD: Record<Mark, string> = { busy: 'busy', avoid: 'rather not' };

/** The hour gutter, as the board's: sized against the heaviest thing in it. */
const GUTTER = 60;
/** One 30-minute row at its least: the drawing and the target are the same, at the target floor. */
const ROW = MIN_TARGET;

function dayDate(day: AvailabilityDay): Date {
  const civil = civilAt(day.dayNumber);
  return new Date(Date.UTC(civil.year, civil.month - 1, civil.day));
}

function rowLabel(minute: number, locale?: string): string {
  return clockFormat(locale, 'UTC').format(new Date(Date.UTC(1970, 0, 1, 0, minute)));
}

/**
 * The availability link's grid (#468, D-2; shaped through Impeccable, 2026-10-03).
 *
 * **Busy time is a rigid member.** A busy cell is a carbon plate (`borderStrong`), and busy cells
 * running down a column fuse into one member with end caps only where the run starts and ends,
 * so 09:00–11:00 reads as one rod and not four squares. The run is named `BUSY` at its start, so
 * the state never rests on the fill alone; a reader hears it in every cell's name. Free time is
 * bare: what the respondent leaves unmarked is the free time, and nothing needs drawing on it.
 * A slot that has already begun is slack (`surfaceMuted`) and not a target.
 *
 * **Three ways to mark, one result.** A tap toggles a cell; a day's header marks the whole day,
 * or clears it once it is all busy. With a mouse or a pen, a drag paints the opposite of the
 * first cell's state across every cell it passes. Touch never drags, because on a phone the
 * same gesture scrolls the page, and the tap is the single-pointer alternative WCAG 2.5.7 asks
 * for. The grid is **one tab stop** (`role="grid"`): arrow keys move, Enter or Space toggles,
 * and the focused cell carries the cord as a ring.
 *
 * **Rather not is cut, not printed** (#383; the owner's pick, 2026-10-10). A slot the respondent
 * would rather not have is the same member outlined in `borderStrong` and hatched, fused down a
 * run like busy time and named `RATHER NOT` at its start. What a tap paints is the page's `mark`;
 * a slot holds one mark, so painting one takes the other off.
 *
 * Weeks page when the horizon runs past one, in the viewer's own week (`weekStartsOn`).
 */
export function AvailabilityGrid({
  layout,
  busy,
  onChange,
  avoid = NO_SLOTS,
  onAvoidChange,
  mark = 'busy',
  locale,
}: AvailabilityGridProps) {
  const colour = useColour();
  const [weekIndex, setWeekIndex] = useState(0);
  const week = layout.weeks[weekIndex] ?? layout.weeks[0]!;
  const rows = useMemo(
    () => layout.rows.filter((minute) => week.days.some((day) => day.cells.has(minute))),
    [layout.rows, week],
  );

  const formats = useMemo(
    () => ({
      weekday: new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }),
      dayOfMonth: new Intl.DateTimeFormat(locale, { day: 'numeric', timeZone: 'UTC' }),
      month: new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' }),
      full: new Intl.DateTimeFormat(locale, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC',
      }),
      range: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }),
    }),
    [locale],
  );

  // The focused cell, by position, for the roving tab stop.
  const [focus, setFocus] = useState({ column: 0, row: 0 });
  // The cell showing the ring: keyboard focus only (`:focus-visible`), so a tap leaves none.
  const [ring, setRing] = useState<string | null>(null);
  const cellRefs = useRef(new Map<string, { focus: () => void } | null>());
  const keyOf = (column: number, row: number) => `${column}:${row}`;

  // A drag in progress (mouse or pen): whether it puts the mark on or takes it off.
  const drag = useRef<{ on: boolean } | null>(null);
  // The press that follows a mouse-painted cell is the same click, and must not undo it.
  const painted = useRef(false);
  const marks = useMemo<Marks>(() => ({ busy, avoid }), [busy, avoid]);
  const marksRef = useRef(marks);
  marksRef.current = marks;
  const apply = useCallback(
    (next: Marks) => {
      const now = marksRef.current;
      if (next.busy !== now.busy) onChange(next.busy);
      if (next.avoid !== now.avoid) onAvoidChange?.(next.avoid);
      marksRef.current = next;
    },
    [onChange, onAvoidChange],
  );

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const end = () => {
      drag.current = null;
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    return () => {
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
  }, []);

  const startDrag = useCallback(
    (cell: AvailabilityCell, pointerType: string) => {
      if (pointerType === 'touch' || cell.past) return;
      const on = !isCellBusy(marksRef.current[mark], cell);
      drag.current = { on };
      painted.current = true;
      apply(markCell(marksRef.current, cell, mark, on));
    },
    [apply, mark],
  );

  const continueDrag = useCallback(
    (cell: AvailabilityCell) => {
      if (!drag.current || cell.past) return;
      const next = markCell(marksRef.current, cell, mark, drag.current.on);
      if (next !== marksRef.current) apply(next);
    },
    [apply, mark],
  );

  /** The nearest cell in a direction that exists in this week, or the one we're on. */
  const step = (column: number, row: number, dColumn: number, dRow: number) => {
    let c = column + dColumn;
    let r = row + dRow;
    while (c >= 0 && c < week.days.length && r >= 0 && r < rows.length) {
      if (week.days[c]!.cells.has(rows[r]!)) return { column: c, row: r };
      c += dColumn;
      r += dRow;
    }
    return { column, row };
  };

  const onKeyDown = (event: { key: string; preventDefault: () => void }) => {
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    const next = step(focus.column, focus.row, move[0], move[1]);
    setFocus(next);
    cellRefs.current.get(keyOf(next.column, next.row))?.focus();
  };

  // A week change, or a focus left on a cell that no longer exists, starts at the first cell.
  const focusExists = week.days[focus.column]?.cells.has(rows[focus.row] ?? -1) ?? false;
  const roving = focusExists ? focus : firstCell(week.days, rows);

  const first = week.days[0]!;
  const last = week.days.at(-1)!;

  return (
    <View>
      {layout.weeks.length > 1 ? (
        <View style={styles.pager}>
          <Button
            variant="plain"
            icon="previous"
            label="Previous week"
            disabled={weekIndex === 0}
            onPress={() => setWeekIndex(weekIndex - 1)}
          />
          <Text variant="label" numeric style={styles.pagerLabel}>
            {`${formats.range.format(dayDate(first))} – ${formats.range.format(dayDate(last))}`}
          </Text>
          <Button
            variant="plain"
            icon="next"
            label="Next week"
            disabled={weekIndex === layout.weeks.length - 1}
            onPress={() => setWeekIndex(weekIndex + 1)}
          />
        </View>
      ) : null}

      <View style={[styles.head, { borderBottomColor: colour.borderStrong }]}>
        <View style={styles.gutter} />
        {week.days.map((day) => {
          const allMarked = isDayBusy(marks[mark], day);
          // What the header prints, then its month: a voice-control user says what they see
          // (`tap Mon 19`), so the name has to start with it (#736).
          const name = [formats.weekday, formats.dayOfMonth, formats.month]
            .map((format) => format.format(dayDate(day)))
            .join(' ');
          const open = [...day.cells.values()].some((cell) => !cell.past);
          return (
            <Pressable
              key={day.key}
              accessibilityRole="button"
              aria-pressed={allMarked}
              accessibilityLabel={
                allMarked
                  ? `${name}, clear the day`
                  : `${name}, mark the whole day ${MARK_WORD[mark]}`
              }
              disabled={!open}
              onPress={() => apply(toggleMarkDay(marks, day, mark))}
              style={({ pressed }) => [
                styles.dayHead,
                pressed && { backgroundColor: colour.surfaceMuted },
              ]}
            >
              <Text variant="caption" caps tone="muted" numberOfLines={1}>
                {formats.weekday.format(dayDate(day))}
              </Text>
              <Text variant="label" numeric>
                {formats.dayOfMonth.format(dayDate(day))}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View {...web({ role: 'grid', 'aria-label': "When you're busy", onKeyDown })}>
        {rows.map((minute, rowIndex) => {
          const onHour = minute % 60 === 0;
          return (
            <View
              key={minute}
              role="row"
              style={[
                styles.row,
                rowIndex > 0 && onHour && { borderTopWidth: 1, borderTopColor: colour.border },
              ]}
            >
              <View style={styles.gutter}>
                <Text variant="caption" numeric tone={onHour ? 'default' : 'muted'}>
                  {rowLabel(minute, locale)}
                </Text>
              </View>
              {week.days.map((day, column) => {
                const cell = day.cells.get(minute);
                const divider = column > 0 && {
                  borderLeftWidth: 1,
                  borderLeftColor: colour.border,
                };
                if (!cell) {
                  return (
                    <View
                      key={day.key}
                      {...web({ role: 'gridcell' })}
                      style={[styles.cell, divider]}
                    />
                  );
                }

                const isBusy = isCellBusy(busy, cell);
                // Busy wins where both are set, as the server reads them.
                const isAvoid = !isBusy && isCellBusy(avoid, cell);
                const marked: Mark | null = isBusy ? 'busy' : isAvoid ? 'avoid' : null;
                const markOf = (other: AvailabilityCell | undefined): Mark | null =>
                  other === undefined
                    ? null
                    : isCellBusy(busy, other)
                      ? 'busy'
                      : isCellBusy(avoid, other)
                        ? 'avoid'
                        : null;
                const above = day.cells.get(rows[rowIndex - 1] ?? -1);
                const below = day.cells.get(rows[rowIndex + 1] ?? -1);
                const joinsAbove = marked !== null && markOf(above) === marked;
                const joinsBelow = marked !== null && markOf(below) === marked;
                const name = `${formats.full.format(dayDate(day))}, ${rowLabel(minute, locale)} to ${rowLabel(minute + layout.slotMinutes, locale)}`;
                const state = cell.past ? 'past' : marked === null ? 'free' : MARK_WORD[marked];
                const isFocusStop = roving.column === column && roving.row === rowIndex;

                return (
                  <View key={day.key} {...web({ role: 'gridcell' })} style={[styles.cell, divider]}>
                    <Pressable
                      ref={(node) => {
                        cellRefs.current.set(keyOf(column, rowIndex), node as never);
                      }}
                      accessibilityRole="button"
                      aria-pressed={marked === mark}
                      accessibilityLabel={`${name}, ${state}`}
                      disabled={cell.past}
                      tabIndex={isFocusStop ? 0 : -1}
                      onFocus={(event) => {
                        setFocus({ column, row: rowIndex });
                        setRing(focusVisible(event) ? keyOf(column, rowIndex) : null);
                      }}
                      onBlur={() => setRing(null)}
                      onPress={() => {
                        if (painted.current) {
                          painted.current = false;
                          return;
                        }
                        apply(toggleMarkCell(marks, cell, mark));
                      }}
                      {...web({
                        onPointerDown: (e: { nativeEvent: { pointerType?: string } }) =>
                          startDrag(cell, e.nativeEvent.pointerType ?? 'touch'),
                        onPointerEnter: () => continueDrag(cell),
                      })}
                      style={[
                        styles.target,
                        cell.past && { backgroundColor: colour.surfaceMuted },
                        marked !== null && {
                          borderTopLeftRadius: joinsAbove ? 0 : radius.sm,
                          borderTopRightRadius: joinsAbove ? 0 : radius.sm,
                          borderBottomLeftRadius: joinsBelow ? 0 : radius.sm,
                          borderBottomRightRadius: joinsBelow ? 0 : radius.sm,
                          // A fused run reaches across the row's rule, so it reads as one member.
                          marginTop: joinsAbove ? -1 : 0,
                        },
                        isBusy && { backgroundColor: colour.borderStrong },
                        isAvoid && {
                          borderColor: colour.borderStrong,
                          borderLeftWidth: AVOID_RULE,
                          borderRightWidth: AVOID_RULE,
                          borderTopWidth: joinsAbove ? 0 : AVOID_RULE,
                          borderBottomWidth: joinsBelow ? 0 : AVOID_RULE,
                          overflow: 'hidden',
                        },
                      ]}
                    >
                      {isAvoid ? <Hatch ink={colour.border} /> : null}
                      {ring === keyOf(column, rowIndex) ? (
                        // Outside the cell, on the paper: key ink over a key-ink plate would be
                        // lost, and around it the ring is read against the ground.
                        <View
                          aria-hidden
                          pointerEvents="none"
                          style={[styles.ring, { borderColor: colour.text }]}
                        />
                      ) : null}
                      {isBusy && !joinsAbove ? (
                        <Text variant="caption" caps tone="inverse" numberOfLines={1}>
                          Busy
                        </Text>
                      ) : null}
                      {isAvoid && !joinsAbove ? (
                        // On a scrap of paper, so the hatch never runs through the letters. Two
                        // lines in a phone's narrow column, where one would cut it to RATH….
                        <Text
                          variant="caption"
                          caps
                          numberOfLines={2}
                          style={[styles.avoidLabel, { backgroundColor: colour.surface }]}
                        >
                          Rather not
                        </Text>
                      ) : null}
                    </Pressable>
                  </View>
                );
              })}
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** A rather-not plate's outline, the die-cut weight of a pill (`Segmented`). */
const AVOID_RULE = 1.5;

/** The hatch on a rather-not plate: hairlines at 45°, under the label. */
function Hatch({ ink }: { ink: string }) {
  return (
    <Svg aria-hidden pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Defs>
        <Pattern
          id="kairos-avoid-hatch"
          width={6}
          height={6}
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <Line x1={0} y1={0} x2={0} y2={6} stroke={ink} strokeWidth={1.5} />
        </Pattern>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#kairos-avoid-hatch)" />
    </Svg>
  );
}

/**
 * Props React Native's types don't know and `react-native-web` passes to the DOM: the grid's
 * ARIA roles, its key handler and the pointer events a drag is made of. Native ignores them.
 */
function web(props: Record<string, unknown>): object {
  return props;
}

/** Whether a focus came from the keyboard, where the browser can say; never on native. */
function focusVisible(event: { target?: unknown }): boolean {
  const target = event.target as { matches?: (selector: string) => boolean } | undefined;
  try {
    return Platform.OS === 'web' && (target?.matches?.(':focus-visible') ?? false);
  } catch {
    return true;
  }
}

function firstCell(days: AvailabilityDay[], rows: number[]): { column: number; row: number } {
  for (let row = 0; row < rows.length; row++) {
    for (let column = 0; column < days.length; column++) {
      if (days[column]!.cells.has(rows[row]!)) return { column, row };
    }
  }
  return { column: 0, row: 0 };
}

const styles = StyleSheet.create({
  pager: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  pagerLabel: { flexShrink: 1, textAlign: 'center' },
  head: { flexDirection: 'row', borderBottomWidth: 2 },
  dayHead: {
    flex: 1,
    minWidth: 0,
    minHeight: MIN_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
  },
  row: { flexDirection: 'row', minHeight: ROW },
  gutter: { width: GUTTER, justifyContent: 'center' },
  cell: { flex: 1, minWidth: 0, paddingHorizontal: 2 },
  target: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  avoidLabel: { paddingHorizontal: 1, borderRadius: 2, maxWidth: '100%', textAlign: 'center' },
  ring: {
    position: 'absolute',
    top: -3,
    bottom: -3,
    left: -3,
    right: -3,
    borderWidth: 2,
    borderRadius: radius.sm + 3,
    zIndex: 1,
  },
});
