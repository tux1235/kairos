import { Platform, StyleSheet, TextInput } from 'react-native';
import type { TextStyle } from 'react-native';
import { useColour } from '../theme';
import { typography } from '../tokens';

/**
 * Tabular figures, on every target — `Text`'s own fork, for the one input that holds digits.
 *
 * The Tabular Rule is written about times, and a one-time code is not one. The reason behind it
 * is the same though, and here it is sharper: the reader is copying a run of digits off a mail
 * and checking it against what they have typed, and proportional figures make `11111111` and
 * `1111111` the same length by eye.
 */
const TABULAR: TextStyle = Platform.select({
  web: { fontVariantNumeric: 'tabular-nums' } as TextStyle,
  default: { fontVariant: ['tabular-nums'] },
});

export interface TextFieldProps {
  /** The accessible name. The visible label is the `Field` row this sits in. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** Notes are the only multi-line field in the editor. */
  multiline?: boolean;
  /**
   * What is being typed, which decides the keyboard and the corrections applied to it.
   *
   * One prop rather than three passthroughs, because the three always move together and a caller
   * choosing them separately is a caller who can get two of them right. `email` turns off the
   * autocapitalisation and autocorrection a phone otherwise applies — an address is not a
   * sentence, and iOS capitalising the first letter of one produces a sign-in that fails with no
   * visible reason.
   *
   * `code` is a one-time sign-in code: a number pad rather than a keyboard, nothing corrected,
   * and `one-time-code` so the phone offers the digits it has just seen arrive rather than
   * making somebody hold them in their head while they switch apps. **Its length is not fixed** —
   * it is a project setting, and this one currently sends eight — so it is one field that takes a
   * numeric string, never a row of boxes sized to a guess.
   */
  kind?: 'text' | 'email' | 'code';
  /**
   * The value was committed: focus left the field, or the return key was pressed.
   *
   * Distinct from `onChange`, which fires per keystroke. Anything that rewrites the field, or
   * rewrites other fields from it — FR-12's parse is the one that does — belongs here, because
   * a half-typed sentence is not a sentence yet. Both events are wired because a single-line
   * input blurs on return on the device and does not always on the web; the caller is expected
   * to be indifferent to being told twice.
   */
  onCommit?: () => void;
}

/**
 * Text entry, set as a value on a form row rather than as a boxed input.
 *
 * The caret is the one browser surface this component cannot leave at its default: an unstyled
 * caret is the OS accent, which is a blue this world has its own opinion about. It takes the
 * cord, and it is the one place in the product where the accent is not
 * about *now* and the closest thing this world has to a live cursor.
 *
 * The placeholder is `textMuted`, a token asserted at 4.5:1 in `tokens.test.ts`, rather than the
 * platform's own grey — which is chosen against a white page and fails on the night bench.
 */
export function TextField({
  label,
  value,
  onChange,
  placeholder,
  multiline = false,
  kind = 'text',
  onCommit,
}: TextFieldProps) {
  const colour = useColour();

  return (
    <TextInput
      accessibilityLabel={label}
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={colour.textMuted}
      selectionColor={colour.accent}
      cursorColor={colour.accent}
      keyboardType={KEYBOARD[kind]}
      autoCapitalize={kind === 'text' ? 'sentences' : 'none'}
      autoCorrect={kind === 'text'}
      autoComplete={AUTOCOMPLETE[kind]}
      multiline={multiline}
      onBlur={onCommit}
      onSubmitEditing={onCommit}
      style={[
        styles.input,
        multiline && styles.multiline,
        kind === 'code' && TABULAR,
        { color: colour.text },
      ]}
    />
  );
}

const KEYBOARD = {
  text: 'default',
  email: 'email-address',
  code: 'number-pad',
} as const;

const AUTOCOMPLETE = {
  text: 'off',
  email: 'email',
  code: 'one-time-code',
} as const;

const styles = StyleSheet.create({
  input: {
    flex: 1,
    ...typography.body,
    // The row owns its vertical rhythm; the input clears the 44dp target inside it.
    minHeight: 44,
  },
  multiline: { minHeight: 88, textAlignVertical: 'top' },
});
