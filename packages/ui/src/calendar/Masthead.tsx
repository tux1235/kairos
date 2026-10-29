import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import type { LayoutChangeEvent } from 'react-native';
import type { ReactNode } from 'react';
import { Text } from '../components/Text';
import { fonts, spacing, typography } from '../tokens';
import { MastheadHeading } from './MastheadHeading';
import type { TextStyle } from 'react-native';

export interface MastheadProps {
  /** The page's name, printed large: `October`, `Tasks`. */
  title: string;
  /** Beside it, in the spot pink: the year, a count. */
  kicker?: string;
  /** What a reader hears for the two together, when they read differently: `October 2026`. */
  accessibilityLabel?: string;
  /** At the trailing edge: the pager's arrows, a `+`. */
  actions?: ReactNode;
  /**
   * Pressing the name goes back to today, as the poster numeral does on the day views. Absent
   * when the page is already today's, or has no today (Tasks).
   */
  onToday?: () => void;
  /**
   * The controls on a row of their own above the name when they don't fit beside it (owner,
   * 2026-10-06): the month's five (Search, layers, the radar and the two arrows) leave a 390dp
   * phone no room for its name at display size beside them. Where the name at full size, its
   * kicker and the controls fit the width (a computer's window), they sit beside it, level with
   * its top, as on the day views (#563).
   */
  actionsAbove?: boolean;
  /**
   * The way up a level (`Year` from the month, #589), at the leading end of the row above the
   * name. It takes that row whether the controls share it or sit beside the name.
   */
  up?: ReactNode;
}

/** Between the name and its kicker, and the words and the controls. */
const GAP = 10;

/** The smallest the name is set when it has to give way, as a share of the display size. */
const MIN_SCALE = 0.55;

/** Left over when the name is set to its room, so a fraction of a point can't break a line. */
const SPARE = 1;

/** Wide enough that nothing measured inside it is ever wrapped. */
const MEASURE_WIDTH = 10000;

/**
 * How the name fits its room, from its natural width at display size and its widest word's: the
 * scale it is set at, and whether it wraps. It gives way down to `MIN_SCALE`; a name still too
 * long there (a job's name on the availability page, #468) wraps between its words at that size
 * rather than being cut. A word too wide for the room even at `MIN_SCALE` is set smaller until it
 * fits whole: a name never breaks inside a word (#586). Before anything is measured it is set whole.
 */
export function mastheadFit(
  natural: number,
  word: number,
  room: number,
): { scale: number; wraps: boolean } {
  if (natural <= 0 || word <= 0 || room <= 0) return { scale: 1, wraps: false };
  const fits = room - SPARE;
  const scale = fits / natural;
  return scale < MIN_SCALE
    ? { scale: Math.min(MIN_SCALE, fits / word), wraps: true }
    : { scale: Math.min(1, scale), wraps: false };
}

/**
 * The name's type at a scale: size, leading and tracking scaled together, and always the display
 * cut it was measured in. Below 48dp `fontFamilyFor` would pick the title cut, which is wider,
 * so a name set at 0.7 came out about 10% wider than its room and was cut (#629).
 */
export function mastheadNameStyle(scale: number, wraps: boolean): TextStyle {
  return {
    fontFamily: fonts.display800,
    fontSize: typography.display.fontSize * scale,
    lineHeight: Math.round((wraps ? typography.display.lineHeight : 54) * scale),
    letterSpacing: typography.display.letterSpacing * scale,
  };
}

/**
 * What the name's tracking takes off the end of its print, at a scale (#673). The tracking ends
 * the print that far inside the last letter's advance, and iOS draws no text outside its frame, so
 * the last letter's right edge was cut (`Tasks`' final `s`, as the numeral's figure in #585). The
 * name's room is padded by as much, so the ink has its room back. The padding stays in the layout:
 * taken out again by a margin, the `s` reached into the gap and touched the kicker on the iPhone
 * (#700), so the name is fitted with it.
 */
export function mastheadTrail(scale: number): number {
  return Math.abs(typography.display.letterSpacing) * scale;
}

/**
 * Whether the controls fit beside the name (#563): the name at its natural, full-size width, its
 * kicker and the gaps, and the controls, inside the masthead's content width. Not before all of it
 * is measured, so a phone never draws them beside the name first.
 */
export function mastheadControlsBeside(
  natural: number,
  kicker: number | null,
  controls: number,
  content: number,
): boolean {
  if (natural <= 0 || controls <= 0 || content <= 0) return false;
  return natural + (kicker === null ? 0 : kicker + GAP) + GAP + controls <= content;
}

/**
 * A page's masthead, as the Month and Tasks comps print it (#507): its name in the heaviest cut
 * at display size, a kicker beside it in the spot pink, and the page's own controls at the
 * trailing edge.
 *
 * Where the controls are many, they take a row of their own above the name when they don't fit
 * beside it (`actionsAbove`), so the name keeps its full size. **A name still too long gives way** rather than being cut: its
 * natural width is measured and it is set smaller by exactly as much as its room needs
 * (`September` on a 320dp phone). Past `MIN_SCALE` it wraps between its words, smaller still only
 * when a word is too wide for the room whole.
 */
export function Masthead({
  title,
  kicker,
  accessibilityLabel,
  actions,
  onToday,
  actionsAbove = false,
  up,
}: MastheadProps) {
  // The name's natural width and its widest word's, kept with the name they were measured for: a
  // new name is set whole and measured again.
  const [measured, setMeasured] = useState({ title, width: 0, word: 0 });
  const [area, setArea] = useState(0);
  const [kickerWidth, setKickerWidth] = useState(0);
  // The masthead's own width and the controls', for whether they fit beside the name.
  const [width, setWidth] = useState(0);
  const [actionsWidth, setActionsWidth] = useState(0);
  // What the name may take: the words' area less the kicker and the gap before it.
  const room = area - (kicker === undefined ? 0 : kickerWidth + GAP);
  // Each with the trail its tracking leaves past the print, which the name's room keeps (#700).
  const inked = (width: number) =>
    measured.title === title && width > 0 ? width + mastheadTrail(1) : 0;
  const natural = inked(measured.width);
  const { scale, wraps } = mastheadFit(natural, inked(measured.word), room);
  const measure = (key: 'width' | 'word') => (event: LayoutChangeEvent) => {
    const { width: measuredWidth } = event.nativeEvent.layout;
    setMeasured((it) => ({
      ...(it.title === title ? it : { title, width: 0, word: 0 }),
      [key]: measuredWidth,
    }));
  };
  const above =
    actionsAbove &&
    !mastheadControlsBeside(
      natural,
      kicker === undefined ? null : kickerWidth,
      actionsWidth,
      width - 2 * spacing.md,
    );
  const onActionsLayout = (event: LayoutChangeEvent) =>
    setActionsWidth(event.nativeEvent.layout.width);

  return (
    <View style={styles.masthead} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {/* The name measured at display size where nothing constrains it, out of sight and outside
          the heading: laid out in its room, it measures at most the room's width, and iOS splits a
          word wider than that (#586). Once whole, and once a word to a line for the widest word. */}
      <View aria-hidden pointerEvents="none" style={styles.clip}>
        <View style={styles.measure} testID="masthead-measure">
          <Text variant="display" onLayout={measure('width')}>
            {title}
          </Text>
          <Text variant="display" onLayout={measure('word')}>
            {title.split(/\s+/).join('\n')}
          </Text>
        </View>
      </View>
      {(above && actions !== undefined) || up !== undefined ? (
        <View style={styles.aboveRow}>
          {up}
          {above && actions !== undefined ? (
            <View style={styles.above} onLayout={onActionsLayout}>
              {actions}
            </View>
          ) : null}
        </View>
      ) : null}
      <View style={styles.row}>
        <MastheadHeading label={accessibilityLabel} style={styles.heading}>
          <Pressable
            // On the web the heading is `MastheadHeading`'s, around this (#738).
            accessibilityRole={
              onToday !== undefined ? 'button' : Platform.OS === 'web' ? undefined : 'header'
            }
            accessibilityLabel={
              Platform.OS === 'web' && onToday === undefined ? undefined : accessibilityLabel
            }
            accessibilityHint={onToday === undefined ? undefined : 'Goes back to today'}
            disabled={onToday === undefined}
            onPress={onToday}
            testID="today"
            style={styles.words}
            onLayout={(event) => setArea(event.nativeEvent.layout.width)}
          >
            {/* Set smaller until its natural width fits the room. Wrapped, it takes the room's
              width, with the display token's looser leading between its lines. */}
            <View style={[styles.titleRoom, { paddingRight: mastheadTrail(scale) }]}>
              <Text
                variant="display"
                style={[
                  wraps ? styles.titleWrapped : styles.title,
                  mastheadNameStyle(scale, wraps),
                ]}
              >
                {title}
              </Text>
            </View>
            {kicker === undefined ? null : (
              <Text
                variant="title"
                tone="accent"
                numeric
                numberOfLines={1}
                style={styles.kicker}
                onLayout={(event) => setKickerWidth(event.nativeEvent.layout.width)}
              >
                {kicker}
              </Text>
            )}
          </Pressable>
        </MastheadHeading>
        {above || actions === undefined ? null : (
          <View style={styles.actions} onLayout={onActionsLayout}>
            {actions}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  masthead: { paddingTop: spacing.xs, paddingHorizontal: spacing.md },
  // The way up at the leading end, the controls at the trailing one.
  aboveRow: { flexDirection: 'row', alignItems: 'center' },
  // Shrink-wrapped at the trailing edge, so its width is the controls' own, as beside the name.
  above: { flexDirection: 'row', marginLeft: 'auto', gap: 2 },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: GAP },
  // The kicker on the name's baseline, wrapped on its first line's. A fixed lift from the bottom
  // set it 2.7dp low on the iPhone, where the name's line is shorter than its face and loses the
  // difference from the top, and high on the web, which shares it out (#700).
  words: { flexDirection: 'row', alignItems: 'baseline', gap: GAP, flex: 1, minWidth: 0 },
  // The web's heading around `words`, taking the room they took in the row.
  heading: { flex: 1, minWidth: 0 },
  titleRoom: { flexShrink: 1, minWidth: 0, overflow: 'hidden', flexDirection: 'row' },
  clip: { position: 'absolute', width: 0, height: 0, overflow: 'hidden' },
  measure: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: MEASURE_WIDTH,
    alignItems: 'flex-start',
  },
  title: { flexShrink: 0 },
  titleWrapped: { flexShrink: 1, minWidth: 0 },
  kicker: { fontSize: 20, letterSpacing: -0.5, flexShrink: 0 },
  actions: { flexDirection: 'row', gap: 2, flexShrink: 0, alignSelf: 'flex-start', marginTop: 6 },
});
