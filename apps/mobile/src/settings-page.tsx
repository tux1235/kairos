/**
 * The frame every Settings screen shares: the header, the scrolling list, and the row styles.
 * The Schedule tab (#362) stands in the same frame, without the way back.
 *
 * **The header is the board header, one level down.** A title closed by the 2dp `borderStrong`
 * rule, and on a section screen the way back above it — a quiet `Settings` with the chevron
 * leading, the same control the board uses to climb from a day to its week. It is the word and
 * not a glyph alone, because the chevron says which way and only the word says to what.
 *
 * The sheets a screen opens are passed as `sheets` rather than children, so they sit outside the
 * scroll and rise over the whole screen, header included, the way they did on the single screen.
 */
import type { ReactElement, ReactNode, RefObject } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import type { RefreshControlProps } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Masthead, MIN_TARGET, spacing, Text, useColour } from '@kairos/ui';
import type { WeekStart } from '@kairos/ui';
import type { ReminderPermission } from './reminders';

export interface SettingsPageProps {
  title: string;
  /** Beside a top-level page's name, in the spot pink: the Tasks tab's `7 open` (#507). */
  kicker?: string;
  /** Draws the way back to the Settings index. The index itself has nowhere to go back to. */
  back?: boolean;
  /** What the way back returns to, when it is not Settings: the Schedule job's form (#364). */
  backLabel?: string;
  /** A control at the far end of the title's row: the Tasks tab's `+` plate (#467). */
  action?: ReactNode;
  /** The masthead's `actionsAbove`: the action on a row above the name when it crowds it. */
  actionsAbove?: boolean;
  children: ReactNode;
  sheets?: ReactNode;
  /** Held under the header and above the list, out of its scroll: Schedule's step rule (#538). */
  band?: ReactNode;
  /** The list, for a screen that brings a row into view itself: Schedule's first conflict (#362). */
  scrollRef?: RefObject<ScrollView | null>;
  /**
   * Pinned under the list and closed above by the 2dp rule, the way a sheet's footer is: the
   * screen's one action, which must not sit below a list that can run to 200 rows (#362).
   */
  footer?: ReactNode;
  /** The list's pull to refresh: Schedule's Check, reading the link's answers again (#624). */
  refreshControl?: ReactElement<RefreshControlProps>;
}

export function SettingsPage({
  title,
  kicker,
  back = false,
  backLabel = 'Settings',
  action,
  actionsAbove,
  children,
  sheets,
  band,
  scrollRef,
  footer,
  refreshControl,
}: SettingsPageProps) {
  const colour = useColour();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.screen, { backgroundColor: colour.background }]}>
      <View
        style={[
          styles.header,
          { borderBottomColor: colour.borderStrong, paddingTop: insets.top + spacing.sm },
        ]}
      >
        {back ? (
          // One level down: the way back in the second ink, then the page's name at the
          // editor's heading size.
          <>
            <View style={styles.backRow}>
              <Button
                label={backLabel}
                leading="previous"
                variant="plain"
                accessibilityLabel={`Back to ${backLabel}`}
                onPress={() => router.back()}
              />
            </View>
            <View style={styles.titleRow}>
              <Text variant="title" accessibilityRole="header" style={styles.title}>
                {title}
              </Text>
              {action}
            </View>
          </>
        ) : (
          // A tab's own page: its name as the Tasks comp prints it (#507).
          <Masthead title={title} kicker={kicker} actions={action} actionsAbove={actionsAbove} />
        )}
      </View>
      {band}
      {/* The list scrolls. A section clears a 780dp phone today and does not at the top of the
          OS font scale, and Dynamic Type is a commitment rather than a best effort. */}
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={settingsStyles.content}
        refreshControl={refreshControl}
      >
        {children}
      </ScrollView>
      {footer === undefined ? null : (
        <View style={[styles.footer, { borderTopColor: colour.borderStrong }]}>{footer}</View>
      )}
      {sheets}
    </View>
  );
}

/** What the notifications permission reads as, on its own row and on the index. */
export const PERMISSION_READING: Record<ReminderPermission, string> = {
  granted: 'On this device',
  denied: 'Blocked',
  unsupported: 'Not in a browser',
  undetermined: 'Not allowed yet',
};

/**
 * The two days a week is started on, and the only two.
 *
 * `WeekStart` is `0 | 1` because the rest of the week is not a real-world calendar start — the
 * grid has said so since it was built, and offering a Saturday here would be a control the month
 * could not draw.
 */
export const WEEK_START_OPTIONS = [
  { value: 0, label: 'Sunday' },
  { value: 1, label: 'Monday' },
] as const satisfies readonly { value: WeekStart; label: string }[];

export const settingsStyles = StyleSheet.create({
  content: { paddingHorizontal: spacing.md, paddingBottom: spacing.lg },
  // A rule opens each group after the first. `borderTopColor: 'transparent'` on the first is the
  // group's own edge under the header's rule, which already closes it.
  group: { borderTopWidth: 1, borderTopColor: 'transparent', marginTop: spacing.sm },
  // The segmented control takes the row's whole value column: two cells sized to their labels
  // would put a 60dp control on a 390dp row and leave the rest of it unexplained.
  control: { flex: 1 },
  // The whole width of the row is the target, and it clears 44dp on its own.
  disclosure: { flex: 1, minHeight: MIN_TARGET, justifyContent: 'center' },
  // The address yields to the button beside it rather than pushing it off the row: an address is
  // long, and the way out of the account is the part that must stay reachable. The Password row's
  // sentence yields the same way, so `Change password` stays whole at a large Text Size (#585).
  account: { flexShrink: 1 },
  // The Password row's sentence and button share a line while both fit, and the button goes under
  // the sentence, still at the trailing edge, when they don't: squeezed beside it at 200%, the
  // sentence broke mid-word into a column four letters wide (#647).
  wraps: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
  },
  trailing: { marginLeft: 'auto' },
  note: { paddingBottom: spacing.sm },
  // A sentence standing for a section's state (Accounts, #165), and the one control under it.
  lead: { paddingVertical: spacing.md },
  actions: { flexDirection: 'row', paddingTop: spacing.sm },
});

const styles = StyleSheet.create({
  screen: { flex: 1 },
  // The masthead brings its own side padding; a sub-page's rows are padded here.
  header: { paddingBottom: 12, borderBottomWidth: 2, gap: spacing.xs },
  // Left-aligned and sized to its word, the way the board's back-up control is.
  backRow: { flexDirection: 'row', paddingHorizontal: spacing.xs },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  // The title yields to the action rather than pushing it off at a large font scale.
  title: { flex: 1, fontSize: 34, lineHeight: 40, letterSpacing: -1.4 },
  footer: {
    borderTopWidth: 2,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
});
