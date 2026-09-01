import { StyleSheet, TextInput } from 'react-native';
import { useColour } from '../theme';
import { typography } from '../tokens';

export interface TextFieldProps {
  /** The accessible name. The visible label is the `Field` row this sits in. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** Notes are the only multi-line field in the editor. */
  multiline?: boolean;
}

/**
 * Text entry, set as a value on a form row rather than as a boxed input.
 *
 * The caret is the one browser surface this component cannot leave at its default: an unstyled
 * caret is the OS accent — blue on both platforms — which is the one colour Station Time does
 * not contain. It takes the station red, the only place in the product where the accent is not
 * about *now* and the closest thing this world has to a live cursor.
 *
 * The placeholder is `textMuted`, a token asserted at 4.5:1 in `tokens.test.ts`, rather than the
 * platform's own grey — which is chosen against a white page and fails on the night board.
 */
export function TextField({
  label,
  value,
  onChange,
  placeholder,
  multiline = false,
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
      multiline={multiline}
      style={[styles.input, multiline && styles.multiline, { color: colour.text }]}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    flex: 1,
    ...typography.body,
    // The row owns its vertical rhythm; the input clears the 44dp target inside it.
    minHeight: 44,
  },
  multiline: { minHeight: 88, textAlignVertical: 'top' },
});
