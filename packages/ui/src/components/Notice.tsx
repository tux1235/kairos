import { StyleSheet, View } from 'react-native';
import { Button } from './Button';
import { Text } from './Text';
import { useColour } from '../theme';
import { spacing } from '../tokens';

/**
 * What the notice is saying, which decides its ink and how loudly a reader is told.
 *
 * `failure` is a **failed member** — `danger` ink, and never a filled red plate (The
 * Stated-Not-Amplified Rule). `quiet` is a thing that worked and might not have been wanted; it
 * takes ordinary ink, because a blue or red strip after a *successful* action would teach the
 * user to read colour as alarm and then be wrong most of the time.
 */
export type NoticeTone = 'failure' | 'quiet';

export interface NoticeAction {
  /** Named as the verb it performs — `Retry`, `Undo`. Set in tracked caps by the Button. */
  label: string;
  onPress: () => void;
}

export interface NoticeProps {
  /** A whole sentence, in the user's terms. Not an error code and not the exception's message. */
  message: string;
  /**
   * What is announced in place of `message`, when the two differ — the `Disclosure` row's
   * construction. The clash strip is the one that uses it: it collapses to a count so the strip
   * stays one line, and a count is a thing to look at rather than a thing to hear (#165).
   */
  spoken?: string;
  tone?: NoticeTone;
  /** The one thing that can be done about it. A notice with nothing to offer is not one. */
  action?: NoticeAction;
}

/**
 * A strip that says what just happened and offers the one action that answers it.
 *
 * **One component, two configurations**, which is what the debt register meant by designing the
 * NFR-9 write-failure banner and FR-12's parse undo once. They are the same shape — a sentence
 * and a verb, closed by a rod — and they differ only in ink and in who owns their lifetime:
 *
 * - The **failure** is hosted at the shell (`apps/mobile/src/notices.tsx`), persists until a
 *   retry succeeds, and is announced assertively, because unsaved data does not stop being
 *   unsaved while the user reads something else.
 * - The **undo** is hosted on the editor sheet, lives exactly as long as the change it can
 *   reverse is the last thing that happened, and is announced politely.
 *
 * **Lifetime is deliberately not a prop.** A `dismissAfterMs` would have to be right for both,
 * and the two hosts do not measure the same thing — one waits for a write to succeed, the other
 * for the draft to move on. Neither is a clock, so neither is in here.
 *
 * The top edge is closed with the 2dp `borderStrong` rod the board header and the sheet already
 * use, so the strip reads as a plane rather than as a card: there are no shadows in this world,
 * and a bordered box would be the barcode the event blocks were kept out of. It never dismisses
 * itself on a tap elsewhere, which is the toast behaviour NFR-9 exists to rule out.
 */
export function Notice({ message, spoken, tone = 'quiet', action }: NoticeProps) {
  const colour = useColour();
  const failure = tone === 'failure';

  return (
    <View
      // `alert` is for the failure alone. A polite live region announces the undo when the
      // reader reaches a pause; an assertive one interrupts, which is right for data at risk and
      // rude for a sentence that parsed the way it was meant to.
      accessibilityRole={failure ? 'alert' : undefined}
      accessibilityLiveRegion={failure ? 'assertive' : 'polite'}
      style={[
        styles.strip,
        { backgroundColor: colour.surface, borderTopColor: colour.borderStrong },
      ]}
    >
      {/* The message yields and the action does not: a control that shrinks below its label is
          a control nobody can read, and `flexShrink` defaults to 0 in React Native, so the text
          has to be told to take the loss. */}
      <Text
        variant="body"
        tone={failure ? 'danger' : 'default'}
        style={styles.message}
        accessibilityLabel={spoken}
      >
        {message}
      </Text>
      {action === undefined ? null : (
        <Button label={action.label} variant="quiet" onPress={action.onPress} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    borderTopWidth: 2,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  message: { flexShrink: 1 },
});
