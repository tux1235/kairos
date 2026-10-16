import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import type { AccessibilityActionEvent } from 'react-native';
import type { ReactNode } from 'react';
import { Text } from '../components/Text';
import { useTheme } from '../theme';
import { blend, inks, spacing, typography } from '../tokens';
import { MastheadHeading } from './MastheadHeading';

export interface PosterHeaderProps {
  /** The day of the month the board is on, two digits: `06`. */
  numeral: string;
  /** Its weekday: `Tuesday`. */
  title: string;
  /**
   * The weekday's short form, `Tue`, set instead when the long one doesn't fit beside the
   * header's controls: a 360dp phone on a Wednesday (#471). Absent, the long one is cut.
   */
  shortTitle?: string;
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
  /**
   * The header's controls: Search, the layers button, the radar and the pager's arrows. They take
   * a row of their own above the numeral, as on the month (owner, 2026-10-10, #589), so the
   * weekday and its meta keep the width beside it.
   */
  actions?: ReactNode;
  /** The way up a level (`Week` from a day), at the leading end of the controls' row (#589). */
  up?: ReactNode;
}

/**
 * Which weekday the poster sets, and at what scale, from the natural widths of its long and short
 * forms and the room the controls leave (#471). The long name whole when it fits; else the short
 * one; else the short one set smaller, so a 320dp phone still reads `Thu` rather than `T…`. Never
 * below 20dp: under that the face changes cut (`fontFamilyFor`), and the smaller cut is wider than
 * the one measured. Before anything is measured, the long name, whole.
 */
export function posterTitleFit(
  long: number,
  short: number,
  room: number,
): { short: boolean; scale: number } {
  if (long <= 0 || room <= 0 || long <= room) return { short: false, scale: 1 };
  const scale = short > 0 ? room / short : 1;
  return { short: true, scale: Math.max(TITLE_MIN_SCALE, Math.min(1, scale)) };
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
  shortTitle,
  meta,
  accessibilityLabel,
  onToday,
  onStep,
  unit,
  actions,
  up,
}: PosterHeaderProps) {
  const { colour, scheme } = useTheme();
  // The weekday's natural widths, long and short, and the room the controls leave it: measured,
  // since the room depends on the type's size and how many controls there are. Kept with the
  // name they were measured for, so a new day is set whole and measured again.
  const [natural, setNatural] = useState({ title, long: 0, short: 0 });
  const [room, setRoom] = useState(0);
  const measured = natural.title === title && shortTitle !== undefined;
  const fit = measured
    ? posterTitleFit(natural.long, natural.short, room)
    : { short: false, scale: 1 };
  const shown = fit.short && shortTitle !== undefined ? shortTitle : title;

  const onAction = (event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === 'increment') onStep(1);
    else if (event.nativeEvent.actionName === 'decrement') onStep(-1);
    else if (event.nativeEvent.actionName === 'activate') onToday?.();
  };

  return (
    <View style={styles.header}>
      {actions === undefined && up === undefined ? null : (
        <View style={styles.above}>
          {up}
          <View style={styles.actions}>{actions}</View>
        </View>
      )}
      <View style={styles.row}>
        <MastheadHeading label={accessibilityLabel} style={styles.numeral}>
          <Pressable
            accessibilityRole={
              // react-native-web draws `adjustable` as a slider, which must carry a value it has
              // none of (#730). On the web it is what the month's masthead is: the way back to
              // today, inside the board's heading, or only the heading's print. Its swipes are a
              // touch reader's; the web has arrows.
              Platform.OS !== 'web' ? 'adjustable' : onToday === undefined ? undefined : 'button'
            }
            accessibilityLabel={
              Platform.OS === 'web' && onToday === undefined ? undefined : accessibilityLabel
            }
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
              numberOfLines={FIGURE_LINES}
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
              numberOfLines={FIGURE_LINES}
              allowFontScaling={false}
              style={[styles.figure, { color: colour.accent }]}
            >
              {numeral}
            </Text>
          </Pressable>
        </MastheadHeading>
        <View style={styles.meta} onLayout={(event) => setRoom(event.nativeEvent.layout.width)}>
          {shortTitle === undefined ? null : (
            // Both names on lines of their own, out of sight, to read their natural widths.
            <View aria-hidden pointerEvents="none" style={styles.measure}>
              <Text
                variant="title"
                numberOfLines={1}
                style={[styles.title, styles.natural]}
                onLayout={(event) => {
                  const long = event.nativeEvent.layout.width;
                  setNatural((it) => ({ title, long, short: it.title === title ? it.short : 0 }));
                }}
              >
                {title}
              </Text>
              <Text
                variant="title"
                numberOfLines={1}
                style={[styles.title, styles.natural]}
                onLayout={(event) => {
                  const short = event.nativeEvent.layout.width;
                  setNatural((it) => ({ title, long: it.title === title ? it.long : 0, short }));
                }}
              >
                {shortTitle}
              </Text>
            </View>
          )}
          <Text
            variant="title"
            numberOfLines={1}
            style={[
              styles.title,
              fit.scale < 1 && {
                fontSize: typography.title.fontSize * fit.scale,
                lineHeight: TITLE_LINE * fit.scale,
              },
            ]}
          >
            {shown}
          </Text>
          <Text variant="label" tone="muted" numberOfLines={2} style={styles.sub}>
            {unbrokenParts(meta)}
          </Text>
        </View>
      </View>
    </View>
  );
}

/**
 * The meta line with its parts kept whole: it breaks only after a `·`, so a larger Text Size
 * takes the time zone onto a second line instead of cutting it to `E…` (#647).
 */
export function unbrokenParts(meta: string): string {
  return meta
    .split(' · ')
    .map((part) => part.replace(/ /g, NO_BREAK))
    .join(`${NO_BREAK}· `);
}

/** A space a line never breaks at. */
const NO_BREAK = String.fromCharCode(0xa0);

/** The weekday's line, at full size. */
const TITLE_LINE = 24;
/** 20dp of the title's 22: the smallest size still set in the title cut. */
const TITLE_MIN_SCALE = 20 / 22;

/**
 * One line on native. Not on the web, where `numberOfLines` is `max-width: 100%`: the figure's
 * margin makes its box 5dp narrower than its print, so a capped print never fits and ended in an
 * ellipsis, `11` as `1..` (#632). Two figures with no space between them never wrap.
 */
const FIGURE_LINES = Platform.OS === 'web' ? undefined : 1;

const styles = StyleSheet.create({
  header: { paddingTop: spacing.xs, paddingHorizontal: spacing.md },
  // The way up at the leading end, the controls at the trailing one, as the month's row above.
  above: { flexDirection: 'row', alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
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
  //
  // The −5 tracking ends the print 5dp inside the last figure's advance, and the figures' ink
  // stops only 1.2–3.4dp short of it, so iOS, which draws no text outside its frame, cut the last
  // figure's right edge (#585). Padding as wide as the tracking gives the ink its room back; the
  // margin takes it out of the layout again.
  figure: {
    fontSize: 84,
    lineHeight: 101,
    marginTop: -16,
    marginBottom: -18,
    paddingRight: 5,
    marginRight: -5,
    fontWeight: '800',
    letterSpacing: -5,
  },
  registration: { position: 'absolute', left: 2.5, top: 2 },
  // The room beside the numeral: what the weekday is measured against.
  meta: { flex: 1, minWidth: 0, paddingBottom: spacing.xs },
  measure: { position: 'absolute', left: 0, top: 0, width: 1000, opacity: 0 },
  natural: { alignSelf: 'flex-start' },
  title: { lineHeight: TITLE_LINE },
  sub: { fontWeight: '600' },
  actions: { marginLeft: 'auto', flexDirection: 'row', gap: 2 },
});
