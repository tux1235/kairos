import { Pressable, StyleSheet, View } from 'react-native';
import type { AccessibilityActionEvent } from 'react-native';
import type { ReactNode } from 'react';
import { Text } from '../components/Text';
import { useTheme } from '../theme';
import { blend, inks, spacing } from '../tokens';

export interface PosterHeaderProps {
  /** The day of the month the board is on, two digits: `06`. */
  numeral: string;
  /** Its weekday: `Tuesday`. */
  title: string;
  /** What it belongs to: `October · week 41`. */
  meta: string;
  /** What the numeral says to a reader: `Tuesday 6 October`. */
  accessibilityLabel: string;
  /** Pressing the numeral goes back to today. Absent when the board is already on today. */
  onToday?: () => void;
  /** The swipe's two directions, offered to a screen reader as the numeral's adjustments. */
  onStep: (direction: -1 | 1) => void;
  /** What one step is called: `week`, `day`, `3 days`. */
  unit: string;
  /** The header's controls, at its trailing edge: Search and the layers button. */
  actions?: ReactNode;
}

/**
 * The day and week views' masthead, as the Overprint comp prints it (#507): the date as a poster
 * numeral in the spot pink, with a second drum of riso blue landed a hair off register behind it,
 * and the weekday and month beside it.
 *
 * **The numeral is the way back to today** (owner, 2026-10-05). The board pages by swiping; a
 * press on the numeral returns to today, and it is a button only when there is somewhere to
 * return to. A screen reader gets both: the numeral is adjustable, so its swipe up and down page
 * the board, and activating it goes to today.
 */
export function PosterHeader({
  numeral,
  title,
  meta,
  accessibilityLabel,
  onToday,
  onStep,
  unit,
  actions,
}: PosterHeaderProps) {
  const { colour, scheme } = useTheme();

  const onAction = (event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === 'increment') onStep(1);
    else if (event.nativeEvent.actionName === 'decrement') onStep(-1);
    else if (event.nativeEvent.actionName === 'activate') onToday?.();
  };

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="adjustable"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={onToday === undefined ? undefined : 'Goes back to today'}
        accessibilityActions={[
          { name: 'increment', label: `Next ${unit}` },
          { name: 'decrement', label: `Previous ${unit}` },
          ...(onToday === undefined ? [] : [{ name: 'activate', label: 'Today' }]),
        ]}
        onAccessibilityAction={onAction}
        disabled={onToday === undefined}
        onPress={onToday}
        testID="today"
        style={styles.numeral}
      >
        {/* The second drum: riso blue, slid right and down, blended into the stock. */}
        <Text
          aria-hidden
          numeric
          numberOfLines={1}
          allowFontScaling={false}
          style={[
            styles.figure,
            styles.registration,
            {
              color: inks[scheme].blue,
              opacity: scheme === 'dark' ? 0.95 : 0.9,
              mixBlendMode: blend[scheme],
            },
          ]}
        >
          {numeral}
        </Text>
        <Text
          numeric
          numberOfLines={1}
          allowFontScaling={false}
          style={[styles.figure, { color: colour.accent }]}
        >
          {numeral}
        </Text>
      </Pressable>
      <View style={styles.meta}>
        <Text variant="title" numberOfLines={1} style={styles.title}>
          {title}
        </Text>
        <Text variant="label" tone="muted" numberOfLines={1} style={styles.sub}>
          {meta}
        </Text>
      </View>
      {actions === undefined ? null : <View style={styles.actions}>{actions}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 12,
    paddingTop: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  numeral: { flexShrink: 0 },
  // The comps' poster numeral: 84dp, the heaviest cut at its largest optical size, set tight.
  //
  // Its line box is the face's own (ascent 0.93 + descent 0.27 = 1.2em), not the comp's 72:
  // a native line shorter than the face takes the difference from the top, which cut the tops
  // of the figures on the phone (#529). The negative margins are what is empty in that box above
  // the figures and below their baseline, so it sits as tight as the comp on every platform.
  //
  // It does not follow Text Size: at 84dp it is already poster size, a larger setting would push
  // it off the screen, and the day it names is said again in the weekday and meta beside it,
  // which do scale (NFR-6), and in its accessible name.
  figure: {
    fontSize: 84,
    lineHeight: 101,
    marginTop: -16,
    marginBottom: -18,
    fontWeight: '800',
    letterSpacing: -5,
  },
  registration: { position: 'absolute', left: 2.5, top: 2 },
  meta: { flexShrink: 1, paddingBottom: spacing.xs },
  title: { lineHeight: 24 },
  sub: { fontWeight: '600' },
  actions: {
    marginLeft: 'auto',
    flexDirection: 'row',
    alignSelf: 'flex-start',
    marginTop: 6,
    gap: 2,
  },
});
