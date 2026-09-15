import { useState } from 'react';
import { Button } from './Button';
import { TextField } from './TextField';

export interface PasswordFieldProps {
  /** The accessible name. The visible label is the `Field` row this sits in. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** A password being chosen rather than recalled, so the phone offers to generate one. */
  choosing?: boolean;
}

/**
 * A password, hidden, with `Show` at the end of its row.
 *
 * **A word, not an eye.** This world has no icon set and does not want one; `Show` and `Hide`
 * say the state the field will move to, the way every other quiet control here names its action.
 * It matters most while choosing a password on a phone keyboard, where one mistyped character
 * in a hidden field is an account nobody can get back into without the reset mail.
 *
 * The reveal is held here, not by the caller: it is about this look at the field, and a sheet
 * that reopened with the password showing would be showing it to whoever picked the phone up.
 */
export function PasswordField({ label, value, onChange, choosing = false }: PasswordFieldProps) {
  const [revealed, setRevealed] = useState(false);

  return (
    <>
      <TextField
        label={label}
        kind={choosing ? 'new-password' : 'password'}
        revealed={revealed}
        value={value}
        onChange={onChange}
      />
      <Button
        label={revealed ? 'Hide' : 'Show'}
        variant="quiet"
        onPress={() => setRevealed((shown) => !shown)}
      />
    </>
  );
}
