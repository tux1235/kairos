import { Text as RNText, StyleSheet } from 'react-native';
import type { TextProps as RNTextProps } from 'react-native';
import { colour, typography } from '../tokens';
import type { TypographyVariant } from '../tokens';

export type TextTone = 'default' | 'muted' | 'inverse' | 'accent' | 'danger';

export interface TextProps extends RNTextProps {
  variant?: TypographyVariant;
  tone?: TextTone;
}

const tones: Record<TextTone, string> = {
  default: colour.text,
  muted: colour.textMuted,
  inverse: colour.textInverse,
  accent: colour.accent,
  danger: colour.danger,
};

/**
 * Every string on screen goes through here, so the type scale stays a scale.
 *
 * `allowFontScaling` is left at its default: system font scaling must keep working (NFR-6).
 */
export function Text({ variant = 'body', tone = 'default', style, ...rest }: TextProps) {
  return <RNText style={[typography[variant], { color: tones[tone] }, style]} {...rest} />;
}

export const textStyles = StyleSheet.create(typography);
