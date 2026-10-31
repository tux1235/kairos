import { useSyncExternalStore } from 'react';
import { Dimensions, PixelRatio, Platform, StyleSheet, Text as RNText } from 'react-native';
import type { StyleProp, TextProps as RNTextProps, TextStyle } from 'react-native';
import { useColour } from '../theme';
import { CAPS_LETTER_SPACING, fontFamilyFor, typography } from '../tokens';
import type { Palette, TypographyVariant } from '../tokens';

export type TextTone =
  'default' | 'muted' | 'faint' | 'inverse' | 'accent' | 'onField' | 'onFieldMuted' | 'danger';

export interface TextProps extends RNTextProps {
  variant?: TypographyVariant;
  tone?: TextTone;
  /**
   * The signage treatment: tracked uppercase, the way a platform label is set. For labels that
   * name a thing — ALL-DAY, EUROPE/ZAGREB — never for content the user wrote.
   */
  caps?: boolean;
  /**
   * Tabular lining figures. **Every number that is a time on the board sets this.** Proportional
   * digits shift width as the minute changes, which makes a column of times wobble — the one
   * thing a timetable may never do.
   */
  numeric?: boolean;
  /**
   * The most this text grows with the system Text Size (#533). For type in a box sized by the
   * layout — a day's name, its date, an hour label — where growing past the box cuts it. The box
   * grows by the same capped scale. Unset, the text follows Text Size all the way (NFR-6).
   */
  maxScale?: number;
}

/**
 * Tabular figures, on every target.
 *
 * React Native reads `fontVariant`; `react-native-web` **silently drops it** and emits nothing,
 * so the web target would have kept proportional digits and the rule would have held on two
 * platforms out of three. `font-variant-numeric` is what survives the web style filter. One
 * component tree (ADR-004) still, with the platform difference handled where it belongs.
 */
const TABULAR: TextStyle = Platform.select({
  web: { fontVariantNumeric: 'tabular-nums' } as TextStyle,
  default: { fontVariant: ['tabular-nums'] },
});

function toneColour(palette: Palette, tone: TextTone): string {
  switch (tone) {
    case 'muted':
      return palette.textMuted;
    case 'faint':
      return palette.textFaint;
    case 'inverse':
      return palette.textInverse;
    case 'accent':
      return palette.accent;
    case 'onField':
      return palette.onField;
    case 'onFieldMuted':
      return palette.onFieldMuted;
    case 'danger':
      return palette.danger;
    default:
      return palette.text;
  }
}

/**
 * A `maxFontSizeMultiplier` that never caps anything (iOS's largest Text Size is 3.571×) but
 * changes whenever the system font scale does (#421).
 *
 * React Native 0.86 takes a Text Size change on board but lays nothing out again: `SurfaceHandler`
 * marks the text as needing measurement and leaves the root clean, so text already on screen keeps
 * its old size until some other change reaches the root. A changed prop on every text makes React
 * send that change itself, and no state is lost. Remove once React Native lays out on its own.
 *
 * The server snapshot is the same read: without one, any text in a statically rendered page throws
 * and the page arrives empty, to be drawn by script (#468's link page, the first that renders text
 * on the server).
 *
 * With `maxScale`, the cap is that scale once the system's passes it (#533); below it, the cap is
 * the same always-changing one, so the workaround still holds.
 */
export function useFontScaleMultiplierCap(maxScale?: number): number {
  return capFor(useFontScale(), maxScale);
}

function capFor(scale: number, maxScale?: number): number {
  return maxScale !== undefined && scale > maxScale ? maxScale : 100 + scale;
}

function useFontScale(): number {
  return useSyncExternalStore(subscribeToFontScale, readFontScale, readFontScale);
}

/**
 * The scale Android text is set at by hand, or `null` at 100%, where Android's own is the same.
 *
 * Android 14 and later grow type along a curve: the larger a size, the less it grows. React Native
 * 0.86 sends the font size and the line height through that curve apart, so a line set tight came
 * out shorter than its letters, and Android cut them through (#831, One UI's largest Text Size).
 * Set by hand, every text grows by the same straight Text Size as on iOS, its cap included. Text
 * that turns scaling off sizes itself (the poster numeral, the view pills) and is left alone.
 */
export function androidScale(
  fontScale: number,
  maxScale?: number,
  allowFontScaling = true,
): number | null {
  if (fontScale === 1 || !allowFontScaling) return null;
  return maxScale !== undefined && fontScale > maxScale ? maxScale : fontScale;
}

/**
 * Text on Android set at its scale by hand and drawn with font scaling off (#646, #831).
 *
 * React Native 0.86's Android text takes `maxFontSizeMultiplier` for the font size alone: the line
 * height and the tracking keep growing with the full Text Size, and the capped size is rounded up
 * to a whole pixel, past the cap. So a box sized for the cap was outgrown there: Year's dates read
 * `1..` at 125%, and the now flag `16:3.` at 200% (#647). Here the size is rounded down instead,
 * and the line and the tracking grow by the scale and no more, as they do on iOS.
 */
export function cappedOnAndroid(style: TextStyle, cap: number, density: number): TextStyle {
  const pinned: TextStyle = {};
  // A hundredth of a pixel under the whole one, so the round up lands on it and not past it.
  if (style.fontSize !== undefined)
    pinned.fontSize = (Math.floor(style.fontSize * cap * density) - 0.01) / density;
  if (style.lineHeight !== undefined) pinned.lineHeight = style.lineHeight * cap;
  if (style.letterSpacing !== undefined) pinned.letterSpacing = style.letterSpacing * cap;
  return pinned;
}

// One `Dimensions` listener for every text on screen, not one each: hundreds of them slowed every
// mount. A size change that keeps the scale returns the same snapshot, so nothing re-renders.
const fontScaleListeners = new Set<() => void>();
let fontScaleSubscription: { remove: () => void } | null = null;

function subscribeToFontScale(listener: () => void): () => void {
  fontScaleListeners.add(listener);
  fontScaleSubscription ??= Dimensions.addEventListener('change', () =>
    fontScaleListeners.forEach((notify) => notify()),
  );
  return () => {
    fontScaleListeners.delete(listener);
    if (fontScaleListeners.size === 0) {
      fontScaleSubscription?.remove();
      fontScaleSubscription = null;
    }
  };
}

function readFontScale(): number {
  return Dimensions.get('window').fontScale;
}

/**
 * Every string on screen goes through here, so the type scale stays a scale and the board stays
 * on one board.
 *
 * `allowFontScaling` is left at its default: system font scaling must keep working (NFR-6).
 */
export function Text({
  variant = 'body',
  tone = 'default',
  caps = false,
  numeric = false,
  maxScale,
  style,
  ...rest
}: TextProps) {
  const palette = useColour();
  const fontScale = useFontScale();
  const face = faceOf(variant, style);
  const set: StyleProp<TextStyle>[] = [
    typography[variant],
    { color: toneColour(palette, tone) },
    caps && { textTransform: 'uppercase', letterSpacing: CAPS_LETTER_SPACING },
    numeric && TABULAR,
    style,
  ];
  const scale =
    Platform.OS === 'android' ? androidScale(fontScale, maxScale, rest.allowFontScaling) : null;
  const pinned =
    scale === null ? null : cappedOnAndroid(StyleSheet.flatten(set), scale, PixelRatio.get());

  return (
    <RNText
      maxFontSizeMultiplier={capFor(fontScale, maxScale)}
      allowFontScaling={pinned ? false : undefined}
      style={[...set, pinned, face]}
      {...rest}
    />
  );
}

/**
 * The Bricolage cut for this text, from its variant and whatever size or weight the caller set.
 *
 * Each weight is its own family, so the weight goes into the family and `fontWeight` is reset:
 * Android would otherwise embolden an already bold cut a second time.
 */
export function faceOf(variant: TypographyVariant, style: TextProps['style']): TextStyle {
  const own = StyleSheet.flatten(style) ?? {};
  const base = typography[variant];
  return {
    fontFamily:
      own.fontFamily ??
      fontFamilyFor(own.fontWeight ?? base.fontWeight, own.fontSize ?? base.fontSize),
    fontWeight: 'normal',
  };
}
