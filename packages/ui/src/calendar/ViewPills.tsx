import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from '../components/Text';
import { useColour } from '../theme';
import { MIN_TARGET, radius, spacing, typography } from '../tokens';

/** The six views FR-4 names. */
export type CalendarView = 'day' | 'three-day' | 'week' | 'month' | 'agenda' | 'year';

/** The views in the order the board offers them, with the names it gives them. */
export const CALENDAR_VIEWS = [
  { value: 'day', label: 'Day' },
  { value: 'three-day', label: '3 days' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'agenda', label: 'Agenda' },
  { value: 'year', label: 'Year' },
] as const satisfies readonly { value: CalendarView; label: string }[];

export interface ViewPillsProps {
  value: CalendarView;
  onChange: (view: CalendarView) => void;
}

/** The drawn pill's height, as the comps draw it: smaller than its touch target. */
const PILL_HEIGHT = 30;
const PILL_PADDING = 7;
const PILL_EDGE = 1.5;
const PILL_GAP = 5;
/** The smallest the words are set to keep all six in view; past it the row scrolls. */
const MIN_PILL_SCALE = 0.85;

/**
 * The scale the pills' words are set at (#626): Text Size, until the six no longer fit the row,
 * then exactly as large as the row allows, as the board's day names stop growing at 1.4×. Never
 * under `MIN_PILL_SCALE`, where the row scrolls rather than set the words too small to read.
 * `natural` is the six words' width at 1×, `room` what the row leaves them. Before anything is
 * measured, Text Size as it is.
 */
export function pillScale(natural: number, room: number, fontScale: number): number {
  if (natural <= 0 || room <= 0) return fontScale;
  return Math.max(MIN_PILL_SCALE, Math.min(fontScale, room / natural));
}

/**
 * The board's view switcher, as the comps draw it (#507): all six views in a row of die-cut
 * pills under the header, the live one printed solid in key ink. Every view is one press away and
 * none is behind a menu. On a phone too narrow for all six the row scrolls sideways rather than
 * wrapping, so the board below never moves.
 *
 * Each pill is drawn at 30dp inside a target of the platform floor (The Target Is Not The Drawing
 * Rule). Selection is the fill **and** `aria-selected`, never colour alone (NFR-6).
 */
export function ViewPills({ value, onChange }: ViewPillsProps) {
  const colour = useColour();
  const { fontScale } = useWindowDimensions();
  // Each word's width at 1×, measured out of sight, and the row's own width.
  const [widths, setWidths] = useState<Record<string, number>>({});
  const [width, setWidth] = useState(0);
  const natural = CALENDAR_VIEWS.every((it) => widths[it.value] !== undefined)
    ? CALENDAR_VIEWS.reduce((sum, it) => sum + widths[it.value]!, 0)
    : 0;
  const room =
    width -
    2 * spacing.md -
    (CALENDAR_VIEWS.length - 1) * PILL_GAP -
    CALENDAR_VIEWS.length * 2 * (PILL_PADDING + PILL_EDGE);
  const scale = pillScale(natural, room, fontScale);
  const word = {
    fontSize: typography.label.fontSize * scale,
    lineHeight: typography.label.lineHeight * scale,
  };
  return (
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <View aria-hidden pointerEvents="none" style={styles.clip}>
        <View style={styles.measure}>
          {CALENDAR_VIEWS.map((option) => (
            <Text
              key={option.value}
              variant="label"
              allowFontScaling={false}
              style={styles.natural}
              onLayout={(event) => {
                const measured = event.nativeEvent.layout.width;
                setWidths((it) =>
                  it[option.value] === measured ? it : { ...it, [option.value]: measured },
                );
              }}
            >
              {option.label}
            </Text>
          ))}
        </View>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityRole="tablist"
        accessibilityLabel="Calendar view"
        contentContainerStyle={styles.row}
      >
        {CALENDAR_VIEWS.map((option) => {
          const live = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="tab"
              // `aria-selected` rather than `accessibilityState`: `react-native-web` drops the
              // object form's `selected`, which would leave the live view unannounced on the web.
              aria-selected={live}
              onPress={() => onChange(option.value)}
              style={styles.target}
            >
              {({ pressed }) => (
                <View
                  style={[
                    styles.pill,
                    {
                      borderColor: live ? colour.field : colour.outline,
                      backgroundColor: live
                        ? pressed
                          ? colour.fieldPressed
                          : colour.field
                        : pressed
                          ? colour.surfaceMuted
                          : 'transparent',
                    },
                  ]}
                >
                  <Text
                    variant="label"
                    numberOfLines={1}
                    allowFontScaling={false}
                    style={[word, { color: live ? colour.onField : colour.outlineInk }]}
                  >
                    {option.label}
                  </Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: PILL_GAP, paddingHorizontal: spacing.md },
  // The words measured where nothing constrains them, as the masthead measures its name.
  clip: { position: 'absolute', width: 0, height: 0, overflow: 'hidden' },
  measure: { position: 'absolute', left: 0, top: 0, width: 1000 },
  natural: { alignSelf: 'flex-start' },
  target: { minHeight: MIN_TARGET, justifyContent: 'center' },
  // 7dp a side rather than the comp's 9: at 9 the six came to 406dp, and Year sat past a 390dp
  // iPhone's edge at the default Text Size (#585). The words now give way to the row (#626).
  pill: {
    minHeight: PILL_HEIGHT,
    paddingHorizontal: PILL_PADDING,
    borderWidth: PILL_EDGE,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
