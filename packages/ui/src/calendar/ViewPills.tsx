import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { useColour } from '../theme';
import { MIN_TARGET, radius, spacing } from '../tokens';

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
  return (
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
                  style={{ color: live ? colour.onField : colour.outlineInk }}
                >
                  {option.label}
                </Text>
              </View>
            )}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: 5, paddingHorizontal: spacing.md },
  target: { minHeight: MIN_TARGET, justifyContent: 'center' },
  // 7dp a side rather than the comp's 9: at 9 the six came to 406dp, and Year sat past a 390dp
  // iPhone's edge at the default Text Size (#585). Larger Text Size still scrolls the row.
  pill: {
    minHeight: PILL_HEIGHT,
    paddingHorizontal: 7,
    borderWidth: 1.5,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
