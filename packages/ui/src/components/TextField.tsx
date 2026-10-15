import { useState } from 'react';
import type { ReactNode } from 'react';
import { Platform, StyleSheet, TextInput, View } from 'react-native';
import type { TextStyle } from 'react-native';
import { useColour } from '../theme';
import { useFontScaleMultiplierCap } from './Text';
import { MIN_TARGET, radius, spacing, fontFamilyFor, typography } from '../tokens';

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
   * visible reason. A one-time code is `CodeField`, not a kind of this.
   *
   * `password` and `new-password` are the same field to the reader and different ones to the
   * phone's password manager, which offers a saved password for the first and a generated one for
   * the second. Both are hidden unless `revealed`.
   *
   * `number` is a whole number on the number pad, and nothing else: the pad has no letters, but a
   * hardware keyboard, a paste or the web does, so anything not a digit is dropped as it is typed
   * (owner, 2026-09-30). `names` is people's names, one per line (#362):
   * each word capitalised and nothing corrected, because a phone "fixing" `Kovač` is a different
   * person to the solver.
   */
  kind?: 'text' | 'email' | 'password' | 'new-password' | 'number' | 'names';
  /** Shows a password field's characters. Ignored by every other kind. */
  revealed?: boolean;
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
  /**
   * The return key was pressed, and only that: a field whose blur means "leave it", as a pop-up's
   * closing does (#694), where `onCommit` would act on the way out.
   */
  onSubmit?: () => void;
  /** Focused as it mounts: a pop-up that is only this field (#694). */
  autoFocus?: boolean;
  /**
   * A 44dp control drawn inside the box at its end: the password's eye. The text stops short of
   * it, so a long value never runs underneath.
   */
  trailing?: ReactNode;
  /**
   * `boxed` (the default) outlines the field. `flat` prints it straight on the paper with a key
   * rule under it while it is typed into: a value inside a tile or a list row, where the tile or
   * row already says where it is. `title` is `flat` at the editor's 34dp heading size, `note` at its
   * notes tile's 13dp in the second ink (#507).
   */
  appearance?: 'boxed' | 'flat' | 'title' | 'note';
}

/**
 * Text entry, drawn as a box on its form row.
 *
 * **Why a box, in a world that divides by rules** (owner, device pass run 6, both platforms). It
 * was bare text on the row, and on a phone nobody could tell where a field started — a password,
 * which has no placeholder, was nothing at all to aim at. So the input is outlined, 1.5dp in
 * `textMuted`: `border` is a hairline that divides and sits near 1.6:1, where a boundary that
 * identifies a control needs 3:1 (asserted in `tokens.test.ts`). The radius is `md`, the one the
 * wheels' box already has, which also keeps it from reading as a button — a member's end cap is
 * the pill.
 *
 * **Focus is key ink.** While it is typed into, the outline turns `text` at 2dp, the padding
 * giving up the extra half dp so the text does not move. The caret is the spot pink rather than
 * the OS accent, a blue this world has its own opinion about.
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
  revealed = false,
  onCommit,
  onSubmit,
  autoFocus,
  trailing,
  appearance = 'boxed',
}: TextFieldProps) {
  const colour = useColour();
  const [focused, setFocused] = useState(false);
  const maxFontSizeMultiplier = useFontScaleMultiplierCap();
  // A title wraps onto its own lines instead of scrolling sideways, so a long one is read from its
  // first word (#674). Return still ends it, and a pasted line break becomes a space. Not on the
  // web: its multi-line input doesn't grow with its text, and a browser shows a blurred field's
  // start already.
  const wraps = appearance === 'title' && Platform.OS !== 'web';

  const input = (
    <TextInput
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      accessibilityLabel={label}
      value={value}
      onChangeText={
        kind === 'number'
          ? (text) => onChange(text.replace(/\D/g, ''))
          : wraps
            ? (text) => onChange(text.replace(/\s*\n+\s*/g, ' '))
            : onChange
      }
      placeholder={placeholder}
      placeholderTextColor={colour.textMuted}
      selectionColor={colour.accent}
      cursorColor={colour.accent}
      keyboardType={KEYBOARD[kind]}
      autoCapitalize={kind === 'text' ? 'sentences' : kind === 'names' ? 'words' : 'none'}
      autoCorrect={kind === 'text'}
      autoComplete={AUTOCOMPLETE[kind]}
      secureTextEntry={(kind === 'password' || kind === 'new-password') && !revealed}
      multiline={multiline || wraps}
      submitBehavior={wraps ? 'blurAndSubmit' : undefined}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        onCommit?.();
      }}
      onSubmitEditing={() => {
        onCommit?.();
        onSubmit?.();
      }}
      autoFocus={autoFocus}
      style={[
        styles.input,
        multiline && appearance === 'boxed' && styles.multiline,
        NO_BROWSER_RING,
        appearance === 'boxed' && focused && (multiline ? styles.focusedMultiline : styles.focused),
        appearance === 'boxed'
          ? { color: colour.text, borderColor: focused ? colour.text : colour.textMuted }
          : [
              styles.flat,
              appearance === 'title' && styles.title,
              wraps && styles.titleWrapped,
              // Android clips a tracked placeholder to its first letter (`U`, #588); typed text
              // with the same tracking draws whole. So the placeholder is set untracked.
              appearance === 'title' && value === '' && styles.untracked,
              appearance === 'note' && styles.note,
              {
                color: appearance === 'note' ? colour.textMuted : colour.text,
                borderBottomColor: focused ? colour.text : 'transparent',
              },
            ],
        trailing !== undefined && styles.beforeTrailing,
      ]}
    />
  );

  if (trailing === undefined) return input;
  return (
    <View style={styles.withTrailing}>
      {input}
      <View style={styles.trailing}>{trailing}</View>
    </View>
  );
}

/** The browser draws its own focus ring over the outline drawn here; the cord replaces it. */
const NO_BROWSER_RING: TextStyle = Platform.select({
  web: { outlineStyle: 'none' } as unknown as TextStyle,
  default: {},
});

const KEYBOARD = {
  text: 'default',
  email: 'email-address',
  password: 'default',
  'new-password': 'default',
  number: 'number-pad',
  names: 'default',
} as const;

const AUTOCOMPLETE = {
  text: 'off',
  email: 'email',
  password: 'current-password',
  'new-password': 'new-password',
  number: 'off',
  names: 'off',
} as const;

const styles = StyleSheet.create({
  input: {
    flex: 1,
    ...typography.body,
    fontFamily: fontFamilyFor(typography.body.fontWeight, typography.body.fontSize),
    fontWeight: 'normal',
    // The row owns its vertical rhythm; the input clears the target floor inside it.
    minHeight: MIN_TARGET,
    borderWidth: 1.5,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
  },
  multiline: { minHeight: 88, textAlignVertical: 'top', paddingVertical: spacing.sm },
  focused: { borderWidth: 2, paddingHorizontal: spacing.md - 0.5 },
  focusedMultiline: {
    borderWidth: 2,
    paddingHorizontal: spacing.md - 0.5,
    paddingVertical: spacing.sm - 1,
  },
  // No box: a rule appears under it while it is typed into, and the padding the box needed goes.
  flat: {
    borderWidth: 0,
    borderBottomWidth: 2,
    borderRadius: 0,
    paddingHorizontal: 0,
    minHeight: 28,
    fontWeight: 'normal',
    fontFamily: fontFamilyFor('700', 15),
  },
  title: {
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -1.4,
    fontFamily: fontFamilyFor('800', 34),
  },
  // Up to four lines and its rule; a title longer than that scrolls inside the field. Sized by its
  // text: beside `flex: 1` native layout takes a basis of 0, which left the field at its floor,
  // less than one line, and iOS showed a strip from the title's middle (#693).
  titleWrapped: { flex: 0, flexBasis: 'auto', maxHeight: 4 * 40 + 2, textAlignVertical: 'top' },
  untracked: { letterSpacing: 0 },
  note: { fontSize: 13, lineHeight: 16, minHeight: 28, fontFamily: fontFamilyFor('600', 13) },
  withTrailing: { flex: 1, flexDirection: 'row' },
  // After the focused padding, so the cord's extra dp never lets the text under the control.
  beforeTrailing: { paddingRight: MIN_TARGET },
  trailing: { position: 'absolute', top: 0, right: 0, bottom: 0, justifyContent: 'center' },
});
