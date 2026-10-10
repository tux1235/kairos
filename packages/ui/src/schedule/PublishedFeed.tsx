import { Pressable, StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { Text } from '../components/Text';
import { useColour } from '../theme';
import { spacing } from '../tokens';

/** One version of the feed, as the list reads it. */
export interface PublishedVersionRow {
  key: string;
  /** `Version 2 · Schedule 1`. */
  label: string;
  /** When it was published, and `withdrawn` once its link stopped working. */
  detail: string;
}

export interface PublishedFeedProps {
  /** What subscribers have now: `Schedule 2 is published · version 3 · Mon, 5 Oct, 14:05`. */
  sentence: string;
  /** The https link to give out, or `null` once the feed is withdrawn. */
  url: string | null;
  /** Every version, newest first. Listed only once there is more than one. */
  versions: readonly PublishedVersionRow[];
  /** The link was just copied. The button says so until the link changes. */
  copied: boolean;
  onCopy: () => void;
  /** Absent where the platform has no share sheet (a desktop browser). */
  onShare?: () => void;
  /** Email a group's roster the feed (#580). Absent where it can't be. */
  onEmail?: () => void;
  onWithdraw: () => void;
  /**
   * The sentence before Withdraw. By default it says making the job again keeps this feed;
   * `null` leaves it out, where no job is being made (the Published list, #542).
   */
  note?: string | null;
}

/**
 * A job's published feed (#365, D-3; owner, through Impeccable `shape`, 2026-10-04): what
 * subscribers have, the one link to give out, and the way to take it back.
 *
 * **The link is shown, not hidden behind its buttons**: it is the thing being handed out, and a
 * coordinator reading it aloud or checking it against a message should be able to. It is in ink
 * and wraps anywhere, since a token has no spaces to wrap at. **Pressing it shares it** (owner,
 * #593): on the iPhone it opened Apple Calendar to subscribe the coordinator's own phone, when
 * the coordinator means to hand it out. So it opens the share sheet, or copies where there is none. **Copy and
 * Share are quiet members**; the one primary action on the screen stays Publish, in the footer.
 *
 * **Versions are listed once there are two**, newest first, in hairline rows like the timetable's.
 * One version is the sentence above it, said twice. Rows are not targets: a version cannot be
 * reopened or served on its own from here.
 *
 * **Withdraw is a danger outline at the foot**, after a sentence saying making the job again
 * keeps this feed (#469) — the one thing about versions that is not visible from this screen.
 */
export function PublishedFeed({
  sentence,
  url,
  versions,
  copied,
  onCopy,
  onShare,
  onEmail,
  onWithdraw,
  note = 'Changing the job and making it again keeps this link. Subscribers get the new schedule once you publish it.',
}: PublishedFeedProps) {
  const colour = useColour();
  return (
    <View style={styles.frame}>
      <Text variant="body" numeric accessibilityLiveRegion="polite">
        {sentence}
      </Text>
      {url === null ? null : (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Feed link, ${url}`}
            accessibilityHint={onShare === undefined ? 'Copies it' : 'Opens the share sheet'}
            onPress={onShare ?? onCopy}
            style={({ pressed }) => pressed && { backgroundColor: colour.surfaceMuted }}
          >
            <Text variant="body">{url}</Text>
          </Pressable>
          <View style={styles.actions}>
            <Button label={copied ? 'Link copied' : 'Copy link'} variant="quiet" onPress={onCopy} />
            {onShare === undefined ? null : (
              <Button label="Share" variant="quiet" leading="export" onPress={onShare} />
            )}
            {onEmail === undefined ? null : (
              <Button label="Email a group" variant="quiet" onPress={onEmail} />
            )}
          </View>
        </>
      )}
      {versions.length < 2 ? null : (
        <View style={styles.versions}>
          <Text variant="label" caps tone="muted" style={styles.versionsHead}>
            Versions
          </Text>
          {versions.map((row, index) => (
            <View
              key={row.key}
              accessible
              accessibilityLabel={`${row.label}, ${row.detail}`}
              style={[
                styles.version,
                { borderTopColor: colour.border },
                index === 0 && styles.firstVersion,
              ]}
            >
              <Text variant="body" style={styles.versionLabel}>
                {row.label}
              </Text>
              <Text variant="body" tone="muted" numeric>
                {row.detail}
              </Text>
            </View>
          ))}
        </View>
      )}
      {url === null ? null : (
        <>
          {note === null ? null : (
            <Text variant="caption" tone="muted">
              {note}
            </Text>
          )}
          <View style={styles.actions}>
            <Button label="Withdraw the feed" variant="danger" onPress={onWithdraw} />
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { gap: spacing.sm, paddingBottom: spacing.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  versions: { paddingTop: spacing.sm },
  versionsHead: { paddingBottom: spacing.xs },
  version: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: spacing.md,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
  },
  firstVersion: { borderTopWidth: 0 },
  versionLabel: { flexShrink: 1 },
});
