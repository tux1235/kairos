import { useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text as NativeText, TextInput, View } from 'react-native';
import type { TextStyle } from 'react-native';
import { useColour } from '../theme';
import { MIN_TARGET, spacing, fontFamilyFor, typography } from '../tokens';
import { useFontScaleMultiplierCap } from './Text';

/**
 * Tabular figures, on every target — `Text`'s own fork, for the one input that holds digits.
 *
 * The Tabular Rule is written about times, and a one-time code is not one. The reason behind it
 * is the same though: the reader is copying a run of digits off a mail and checking it against
 * what they have typed.
 */
const TABULAR: TextStyle = Platform.select({
  web: { fontVariantNumeric: 'tabular-nums' } as TextStyle,
  default: { fontVariant: ['tabular-nums'] },
});

export interface CodeFieldProps {
  /** The accessible name. The visible label is the `Field` row this sits in. */
  label: string;
  value: string;
  /** Called with digits only, never more than `length` of them. */
  onChange: (value: string) => void;
  length: number;
  testID?: string;
}

/**
 * A one-time code, drawn as a row of slots.
 *
 * **One real field under drawn slots, not one field per digit.** The number pad, the phone's
 * `one-time-code` offer of the digits it just saw arrive, a paste of the whole code, and a screen
 * reader hearing one field all belong to a single input — split across eight they each break. So
 * the input lies over the row, invisible, and the slots underneath say what it holds.
 *
 * **Invisible is opacity, not a transparent text colour.** Android's keyboard draws the text it is
 * still composing in its own ink, so on the dogfood phone every digit showed twice — the slot's and
 * a black one behind it. An input at zero opacity draws nothing at all. iOS does not hit-test a view
 * that clear, so the row itself focuses the input on a tap.
 *
 * An empty slot is an underscore in muted ink, which is what marks the row out as somewhere to
 * type and how much of it there is. The next slot to fill takes the cord while the field has
 * focus: the input's own caret is hidden, and that underscore is the one place it could be.
 */
export function CodeField({ label, value, onChange, length, testID }: CodeFieldProps) {
  const colour = useColour();
  const [focused, setFocused] = useState(false);
  const input = useRef<TextInput>(null);
  const maxFontSizeMultiplier = useFontScaleMultiplierCap();

  return (
    <Pressable accessible={false} onPress={() => input.current?.focus()} style={styles.row}>
      <View testID={testID} aria-hidden style={styles.slots}>
        {Array.from({ length }, (_, index) => {
          const digit = value[index];
          const next = focused && index === value.length;
          return (
            <NativeText
              maxFontSizeMultiplier={maxFontSizeMultiplier}
              key={index}
              style={[
                styles.slot,
                TABULAR,
                {
                  color:
                    digit !== undefined ? colour.text : next ? colour.accent : colour.textMuted,
                },
              ]}
            >
              {digit ?? '_'}
            </NativeText>
          );
        })}
      </View>
      <TextInput
        ref={input}
        accessibilityLabel={label}
        value={value}
        onChangeText={(typed) => onChange(typed.replace(/\D/g, '').slice(0, length))}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        keyboardType="number-pad"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="one-time-code"
        caretHidden
        selectionColor="transparent"
        style={[StyleSheet.absoluteFill, styles.input]}
      />
    </Pressable>
  );
}

const TITLE_FACE = {
  fontFamily: fontFamilyFor(typography.title.fontWeight, typography.title.fontSize),
  fontWeight: 'normal',
} as const;

const styles = StyleSheet.create({
  row: { flex: 1, minHeight: MIN_TARGET, justifyContent: 'center' },
  slots: { flexDirection: 'row', gap: spacing.sm },
  slot: { ...typography.title, ...TITLE_FACE, flex: 1, maxWidth: 40, textAlign: 'center' },
  input: { opacity: 0, ...typography.title, ...TITLE_FACE },
});
