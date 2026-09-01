import { Platform, Text as RNText } from 'react-native';
import type { TextProps as RNTextProps, TextStyle } from 'react-native';
import { useColour } from '../theme';
import { CAPS_LETTER_SPACING, typography } from '../tokens';
import type { Palette, TypographyVariant } from '../tokens';

export type TextTone =
  'default' | 'muted' | 'inverse' | 'accent' | 'onField' | 'onFieldMuted' | 'danger';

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
  style,
  ...rest
}: TextProps) {
  const palette = useColour();

  return (
    <RNText
      style={[
        typography[variant],
        { color: toneColour(palette, tone) },
        caps && { textTransform: 'uppercase', letterSpacing: CAPS_LETTER_SPACING },
        numeric && TABULAR,
        style,
      ]}
      {...rest}
    />
  );
}
