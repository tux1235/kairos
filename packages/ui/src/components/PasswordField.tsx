import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Icon } from './Icon';
import { TextField } from './TextField';
import { useColour } from '../theme';
import { MIN_TARGET } from '../tokens';

export interface PasswordFieldProps {
  /** The accessible name. The visible label is the `Field` row this sits in. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** A password being chosen rather than recalled, so the phone offers to generate one. */
  choosing?: boolean;
}

/**
 * A password, hidden, with an eye at the end of its box.
 *
 * **An eye inside the box, not `Show` beside it** (owner, P2 dogfood). The word took its width
 * from the box, so the password was shorter than the address above it on every form it sat in.
 * The eye says what a press will do — open while hidden, struck through while shown — and its
 * accessible name says it in words. It matters most while choosing a password on a phone keyboard,
 * where one mistyped character in a hidden field is an account nobody can get back into without
 * the reset mail.
 *
 * The reveal is held here, not by the caller: it is about this look at the field, and a sheet
 * that reopened with the password showing would be showing it to whoever picked the phone up.
 */
export function PasswordField({ label, value, onChange, choosing = false }: PasswordFieldProps) {
  const colour = useColour();
  const [revealed, setRevealed] = useState(false);

  return (
    <TextField
      label={label}
      kind={choosing ? 'new-password' : 'password'}
      revealed={revealed}
      value={value}
      onChange={onChange}
      trailing={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
          onPress={() => setRevealed((shown) => !shown)}
          style={styles.eye}
        >
          {({ pressed }) => (
            <Icon
              name={revealed ? 'eye-off' : 'eye'}
              ink={pressed ? colour.text : colour.textMuted}
            />
          )}
        </Pressable>
      }
    />
  );
}

const styles = StyleSheet.create({
  eye: { width: MIN_TARGET, height: MIN_TARGET, alignItems: 'center', justifyContent: 'center' },
});
