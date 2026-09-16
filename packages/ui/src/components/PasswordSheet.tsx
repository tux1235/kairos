import { StyleSheet, View } from 'react-native';
import { Button } from './Button';
import { Field } from './Field';
import { Notice } from './Notice';
import { PasswordField } from './PasswordField';
import { Sheet } from './Sheet';
import { Text } from './Text';
import { spacing } from '../tokens';

export interface PasswordSheetProps {
  visible: boolean;
  onDismiss: () => void;
  /** The address the password is for, named so nobody sets one on the wrong account. */
  email: string;
  password: string;
  onPasswordChange: (password: string) => void;
  onSave: () => void;
  busy: boolean;
  error?: string | null;
  bottomInset?: number;
  topInset?: number;
}

/**
 * Setting or changing the signed-in account's password (ADR-007), from the Settings Account group.
 *
 * **One field, not two.** A second "confirm password" field guards against a typo nobody can see,
 * and `Show` lets the reader see it instead. The reset mail is the way back from a typo that
 * got through anyway, so a second field would cost every reader a keyboard's worth of typing to
 * protect against something already recoverable.
 *
 * **Its words hold for a first password and a change alike** — the title and the action say
 * `password` without `new` or `change`, and the caption says both cases at once. The Settings row
 * that opens it is what tells the two apart (`Set password` / `Change password`, from
 * `has_password()`), and it cannot always know: before that answers, it says `Set`.
 */
export function PasswordSheet({
  visible,
  onDismiss,
  email,
  password,
  onPasswordChange,
  onSave,
  busy,
  error = null,
  bottomInset,
  topInset,
}: PasswordSheetProps) {
  return (
    <Sheet
      visible={visible}
      title="Password"
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      topInset={topInset}
      footer={<Button label="Cancel" variant="quiet" onPress={onDismiss} />}
      notice={error !== null ? <Notice message={error} tone="failure" /> : undefined}
    >
      <Field label="New password" last>
        <PasswordField label="New password" value={password} onChange={onPasswordChange} choosing />
      </Field>
      <View style={styles.action}>
        <Button
          label="Save password"
          variant="quiet"
          disabled={busy || password === ''}
          onPress={onSave}
        />
      </View>
      <Text variant="caption" tone="muted" style={styles.note}>
        {`For ${email}. It replaces any password this account already has, and signing in by link or Google keeps working.`}
      </Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  action: { paddingTop: spacing.md },
  note: { paddingTop: spacing.md },
});
