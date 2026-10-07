/**
 * The Published list (#542, D-3): every live feed the coordinator has, found again after the app
 * has closed, each with its link, Copy, Share and Withdraw as on the job's result (#365).
 *
 * Reached from the Schedule tab's masthead and pushed over it, like the result. **One feed per
 * job**, as `GET /v1/published-schedules` (#503) answers: the version subscribers are reading,
 * under the name it was published with. Versions and ranks stay on the result screen, where the
 * job is; a feed here cannot be published again, only handed out or taken back.
 *
 * Withdrawing takes the feed off the list, since the list is of live feeds. When it is the feed
 * of the job just made, the form is told, so it stops saying making it again starts a new one.
 */
import { useEffect, useState } from 'react';
import { Platform, Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { PublishedFeed, Text, WithdrawFeedSheet, spacing, useColour } from '@kairos/ui';
import { useAuth } from '../../../src/auth/session';
import {
  feedUrl,
  listLiveFeeds,
  publishedAtLabel,
  withdrawFeed,
  type PublishedSchedule,
} from '../../../src/schedule-result';
import { useScheduleRun } from '../../../src/schedule-run';
import { SettingsPage, settingsStyles } from '../../../src/settings-page';

/** The live feeds: still being read, unreadable, read without a session, or newest first. */
type Feeds = PublishedSchedule[] | 'loading' | 'failed' | 'signed-out';

/** A share sheet exists on both phones, and in a browser only where it offers one. */
const CAN_SHARE =
  Platform.OS !== 'web' ||
  (typeof navigator !== 'undefined' && typeof navigator.share === 'function');

const STATE_SENTENCE = {
  loading: 'Reading what’s published…',
  failed: 'Couldn’t read what’s published. Check your connection and open it again.',
  'signed-out': 'Sign in to see what’s published.',
} as const;

export default function PublishedScreen() {
  const insets = useSafeAreaInsets();
  const colour = useColour();
  const auth = useAuth();
  const { run, setRun } = useScheduleRun();
  const [feeds, setFeeds] = useState<Feeds>('loading');
  /** The job whose feed the Withdraw sheet is asking about. */
  const [withdrawing, setWithdrawing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  /** The link last put on the clipboard: its Copy says so. */
  const [copiedLink, setCopiedLink] = useState<string | null>(null);

  const tokenOf = async (): Promise<string | null> => {
    try {
      return (await auth.client?.auth.getSession())?.data.session?.access_token ?? null;
    } catch {
      return null;
    }
  };

  useEffect(() => {
    let live = true;
    void (async () => {
      const token = await tokenOf();
      const answer = token === null ? null : await listLiveFeeds(token);
      if (!live) return;
      setFeeds(answer === null ? 'signed-out' : answer.ok ? answer.job : 'failed');
    })();
    return () => {
      live = false;
    };
    // Read once, on opening: `tokenOf` reads the client at call time.
  }, []);

  const withdraw = async () => {
    if (withdrawing === null) return;
    setBusy(true);
    setSheetError(null);
    const token = await tokenOf();
    const answer = token === null ? null : await withdrawFeed(token, withdrawing);
    setBusy(false);
    if (answer === null || !answer.ok) {
      setSheetError(
        answer === null
          ? 'Sign in to withdraw the feed.'
          : 'Couldn’t withdraw the feed. The link still works; try again.',
      );
      return;
    }
    const jobId = withdrawing;
    setFeeds((it) => (Array.isArray(it) ? it.filter((feed) => feed.job_id !== jobId) : it));
    if (run?.jobId === jobId && run.published === true) setRun({ ...run, published: false });
    setWithdrawing(null);
  };

  return (
    <SettingsPage
      title="Published"
      back
      backLabel="Schedule job"
      sheets={
        <WithdrawFeedSheet
          visible={withdrawing !== null}
          busy={busy}
          error={sheetError}
          onConfirm={() => void withdraw()}
          onDismiss={() => setWithdrawing(null)}
          bottomInset={insets.bottom}
          topInset={insets.top}
        />
      }
    >
      {!Array.isArray(feeds) ? (
        <Text
          variant="body"
          tone={feeds === 'failed' ? 'danger' : 'muted'}
          style={settingsStyles.lead}
          accessibilityLiveRegion="polite"
        >
          {STATE_SENTENCE[feeds]}
        </Text>
      ) : feeds.length === 0 ? (
        <Text
          variant="body"
          tone="muted"
          style={settingsStyles.lead}
          accessibilityLiveRegion="polite"
        >
          Nothing is published. Make a schedule, then publish it from its result.
        </Text>
      ) : (
        feeds.map((feed) => {
          const link = feedUrl(feed);
          return (
            <View
              key={feed.job_id}
              style={[settingsStyles.group, { borderTopColor: colour.border }]}
            >
              {/* The feed's name as the result's section heads are set: heavy, 21dp (#507). */}
              <View style={styles.head}>
                <Text variant="title" accessibilityRole="header" style={styles.headTitle}>
                  {feed.name ?? 'Kairos schedule'}
                </Text>
              </View>
              <PublishedFeed
                sentence={`Version ${feed.version} · published ${publishedAtLabel(feed.published_at)}`}
                url={link}
                versions={[]}
                note={null}
                copied={link !== null && copiedLink === link}
                onCopy={() => {
                  if (link === null) return;
                  void Clipboard.setStringAsync(link).then(() => setCopiedLink(link));
                }}
                onShare={
                  CAN_SHARE
                    ? () => {
                        if (link === null) return;
                        // iOS shares a link as a link; Android's sheet takes text only.
                        void Share.share(
                          Platform.OS === 'ios' ? { url: link } : { message: link },
                        ).catch(() => {});
                      }
                    : undefined
                }
                onWithdraw={() => {
                  setSheetError(null);
                  setWithdrawing(feed.job_id);
                }}
              />
            </View>
          );
        })
      )}
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  head: { paddingTop: spacing.md, paddingBottom: spacing.sm },
  headTitle: { fontSize: 21, letterSpacing: -0.6 },
});
