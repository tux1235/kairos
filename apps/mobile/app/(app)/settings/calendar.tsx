import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import {
  Button,
  CalendarEditSheet,
  CalendarList,
  DeleteCalendarSheet,
  Field,
  FreeTimePicker,
  NewCalendarSheet,
  Segmented,
  SubscribeSheet,
  Switch,
  Text,
  TransferSheet,
  WorkingHoursPicker,
  describeFreeTime,
  formatWorkingHours,
  keptCalendarsNote,
  spacing,
  useColour,
  headingLevel,
} from '@kairos/ui';
import { useSettings } from '../../../src/calendar-settings';
import { deletableCalendars, useCalendarStore } from '../../../src/calendar-store';
import { useAuth } from '../../../src/auth/session';
import { useAccounts } from '../../../src/accounts';
import { calendarAccount, calendarProvider } from '../../../src/calendar-accounts';
import { useCalendarTransfer } from '../../../src/calendar-transfer';
import { useFeedSubscription } from '../../../src/feed-subscription';
import { SettingsPage, WEEK_START_OPTIONS, settingsStyles } from '../../../src/settings-page';
import { useNotices } from '../../../src/notices';
import { readOpenedFile } from '../../../src/open-with';

/**
 * The calendar's own shape (FR-15): the settings that change what the board draws, and the
 * account's calendars — what each is drawn in and whether it is drawn at all (FR-13).
 *
 * **The calendars group is there only when there are calendars.** A signed-out phone and the web
 * target have the device's own calendar and no calendar rows (`CalendarStore.calendars`), so there
 * is nothing to colour or hide, and a group saying so would be a row about a feature they cannot
 * use (owner, 2026-09-16).
 *
 * **Import and export sit under the calendars (#72, FR-10)**, as two buttons rather than a fourth
 * control on every row, which at 390dp has no room for one. Both go through the server, so they
 * are offered only while signed in — not on a phone keeping an account's calendars after signing
 * out (`held`), which has the rows and no session to send.
 *
 * **What is not here.** Month density is a setting and lives on the view plane under Month — one
 * stored value with one disclosure, beside the control that chooses the view it belongs to.
 */
export default function CalendarSettings() {
  const insets = useSafeAreaInsets();
  const colour = useColour();
  const settings = useSettings();
  const store = useCalendarStore();
  // The calendar whose edit sheet is open, by id, so a replicated change reaches the open sheet.
  const [editing, setEditing] = useState<string | null>(null);
  const editingCalendar = store.calendars.find((it) => it.id === editing) ?? null;
  const allHidden = store.calendars.length > 0 && store.calendars.every((it) => !it.visible);
  // #250: each calendar carries the account it came from, which the list draws — and puts on the
  // row's own controls — **only** where two calendars share a name. Two `Show Work` switches and
  // two identical colour buttons are `Disconnect Google` twice, the defect #211 fixed on Accounts.
  const accounts = useAccounts();
  const named = useMemo(
    () =>
      store.calendars.map((it) => ({
        ...it,
        account: calendarAccount(it, accounts.accounts),
        provider: calendarProvider(it, accounts.accounts),
        failure: it.feedFailed ? 'Didn’t refresh. Showing what it last had.' : null,
      })),
    [store.calendars, accounts.accounts],
  );
  // The wheels are a sheet rather than rows on this screen: two 220dp columns parked on a
  // settings list would push everything under them off a phone.
  const [pickingHours, setPickingHours] = useState(false);
  // Free time's three values (#471), on a sheet of their own for the working day's reason.
  const [pickingFreeTime, setPickingFreeTime] = useState(false);
  // #236: making a calendar is a sheet, not a row, because it asks two things at once and a
  // settings list has room for neither a text field nor the palette.
  const [naming, setNaming] = useState(false);
  // #239: only a calendar somebody made can go, and the sheet names how many events go with it.
  // Since #385 its row's X asks; what has no X is said under the list.
  const { userId, status } = useAuth();
  const [deleting, setDeleting] = useState<string | null>(null);
  const deletable = useMemo(
    () =>
      deletableCalendars(named, userId).map((it) => ({
        ...it,
        count: store.events.filter((event) => event.calendarId === it.id).length,
      })),
    [named, userId, store.events],
  );
  const deletableIds = useMemo(() => new Set(deletable.map((it) => it.id)), [deletable]);
  const kept = keptCalendarsNote(
    store.calendars.find((it) => it.id === userId)?.name ?? null,
    store.calendars.some((it) => it.connectionId !== undefined),
  );
  const transfer = useCalendarTransfer();
  const feed = useFeedSubscription();
  const signedIn = store.source === 'synced' || store.source === 'waiting';
  const notices = useNotices();

  // #633: a calendar file or a feed's link opened in Kairos from elsewhere lands here
  // (`src/open-with.ts`). Once the session is known, and once per address: a file starts its
  // import as if picked, a link opens Subscribe filled in. Nothing is sent before a press.
  const opened = useLocalSearchParams<{ import?: string; subscribe?: string }>();
  const handled = useRef<string | null>(null);
  useEffect(() => {
    const address = opened.import ?? opened.subscribe;
    if (address === undefined || handled.current === address || status === 'loading') return;
    handled.current = address;
    router.setParams({ import: undefined, subscribe: undefined });
    if (!signedIn) {
      notices.say(
        'Sign in to add a calendar to Kairos. Import and Subscribe are here once you have.',
      );
      return;
    }
    if (opened.subscribe !== undefined) {
      feed.start(opened.subscribe);
      return;
    }
    void readOpenedFile(address).then((file) => {
      if (file === null) {
        notices.say('Kairos couldn’t read that file. Open it again, or import it from here.');
      } else {
        transfer.startImportFrom(file);
      }
    });
  }, [opened.import, opened.subscribe, status, signedIn, notices, feed, transfer]);

  return (
    <SettingsPage
      title="Calendar"
      back
      sheets={
        <>
          <WorkingHoursPicker
            visible={pickingHours}
            value={settings.workingHours}
            onChange={settings.setWorkingHours}
            onDismiss={() => setPickingHours(false)}
            bottomInset={insets.bottom}
          />
          <FreeTimePicker
            visible={pickingFreeTime}
            value={settings.freeTime}
            onChange={settings.setFreeTime}
            onDismiss={() => setPickingFreeTime(false)}
            bottomInset={insets.bottom}
          />
          <CalendarEditSheet
            key={editing ?? 'none'}
            calendar={
              editingCalendar === null
                ? null
                : {
                    ...editingCalendar,
                    // #385: the ones that can be deleted are the ones made here — a feed's name
                    // is set once, at subscribe, so a new one holds.
                    renamable: deletable.some((it) => it.id === editingCalendar.id),
                    overlay: editingCalendar.overlay === true,
                  }
            }
            onChange={(hex) => {
              if (editing !== null) store.updateCalendar(editing, { colour: hex });
            }}
            onOverlayChange={(overlay) => {
              if (editing !== null) store.updateCalendar(editing, { overlay });
            }}
            onRename={(name) => {
              if (editing !== null) store.updateCalendar(editing, { name });
            }}
            onDismiss={() => setEditing(null)}
            bottomInset={insets.bottom}
          />
          <SubscribeSheet
            visible={feed.open}
            busy={feed.busy}
            error={feed.error}
            onSubscribe={(url, overlay) => void feed.subscribe(url, overlay)}
            onDismiss={feed.dismiss}
            initialUrl={feed.initialUrl}
            bottomInset={insets.bottom}
            topInset={insets.top}
          />
          <NewCalendarSheet
            visible={naming}
            existingNames={store.calendars.map((it) => it.name)}
            onCreate={(name, hex) => {
              store.createCalendar(name, hex);
              setNaming(false);
            }}
            onDismiss={() => setNaming(false)}
            bottomInset={insets.bottom}
            topInset={insets.top}
          />
          <DeleteCalendarSheet
            calendar={deletable.find((it) => it.id === deleting) ?? null}
            onDelete={(id) => {
              store.deleteCalendar(id);
              setDeleting(null);
            }}
            onDismiss={() => setDeleting(null)}
            bottomInset={insets.bottom}
            topInset={insets.top}
          />
          <TransferSheet
            visible={transfer.flow !== null}
            direction={transfer.flow?.direction ?? 'export'}
            fileName={transfer.flow?.file?.name}
            // An import only into one Kairos may write to (#295), the editor's rule since #236.
            calendars={
              transfer.flow?.direction === 'import'
                ? store.calendars.filter((it) => it.writable)
                : store.calendars
            }
            step={transfer.flow?.step ?? { kind: 'choose' }}
            onChoose={transfer.choose}
            onChooseNewOverlay={transfer.chooseNewOverlay}
            onRetry={transfer.proceed}
            onDismiss={transfer.dismiss}
            onClosed={transfer.closed}
            bottomInset={insets.bottom}
            topInset={insets.top}
          />
        </>
      }
    >
      <View style={settingsStyles.group}>
        <Field label="First day of week">
          <View style={settingsStyles.control}>
            <Segmented
              label="First day of week"
              options={WEEK_START_OPTIONS}
              value={settings.weekStartsOn}
              onChange={settings.setWeekStartsOn}
            />
          </View>
        </Field>

        {/* #683: off, the hours row goes and the switch's own row says what off does, inside its
            rule. The hours are kept, so turning it on again gives back the day chosen before. */}
        <Field
          label="Working hours"
          below={
            settings.workingHoursOn ? undefined : (
              <Text variant="note" tone="muted">
                Free time and Find a time use the whole day.
              </Text>
            )
          }
        >
          <Switch
            label="Working hours"
            value={settings.workingHoursOn}
            onChange={settings.setWorkingHoursOn}
          />
        </Field>

        {settings.workingHoursOn ? (
          <Field label="Hours">
            {/* The reading is the control, the way the editor's date rows are: this world puts
                no chevron beside a value it is already inviting you to press. */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={'Working hours, ' + formatWorkingHours(settings.workingHours)}
              onPress={() => setPickingHours(true)}
              style={settingsStyles.disclosure}
            >
              <Text variant="body" tone="default" numeric numberOfLines={1}>
                {formatWorkingHours(settings.workingHours)}
              </Text>
            </Pressable>
          </Field>
        ) : null}

        <Field label="Free time">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={'Free time, ' + describeFreeTime(settings.freeTime)}
            onPress={() => setPickingFreeTime(true)}
            style={settingsStyles.disclosure}
          >
            <Text variant="body" tone="default" numeric numberOfLines={2}>
              {describeFreeTime(settings.freeTime)}
            </Text>
          </Pressable>
        </Field>

        <Field label="Week numbers" last>
          <Switch
            label="Week numbers"
            value={settings.weekNumbers}
            onChange={settings.setWeekNumbers}
          />
        </Field>
        <Text variant="note" tone="muted" style={settingsStyles.note}>
          ISO week numbers in a gutter beside the month. The month is the only view whose rows are
          weeks.
        </Text>
      </View>

      {store.calendars.length > 0 || signedIn ? (
        <View style={[settingsStyles.group, { borderTopColor: colour.border }]}>
          {/* **The + is on the head of what it adds to** (#385), where `New calendar` was a button
              under the list (#236). Signed in only: a calendar is an account's row, and a
              signed-out phone has none to add to. */}
          <View style={styles.head}>
            <Text
              variant="title"
              accessibilityRole="header"
              {...headingLevel(2)}
              style={styles.headTitle}
            >
              Calendars
            </Text>
            {signedIn ? (
              <Button
                label="New calendar"
                icon="plus"
                variant="quiet"
                onPress={() => setNaming(true)}
              />
            ) : null}
          </View>
          {store.calendars.length > 0 ? (
            <>
              <CalendarList
                calendars={named}
                onEdit={setEditing}
                onVisibleChange={(id, visible) => store.updateCalendar(id, { visible })}
                deletable={signedIn ? deletableIds : undefined}
                onDelete={setDeleting}
              />
              {/* Hiding tidies the board; it does not silence anything, and that is the one thing
                  about it nobody could guess (owner, 2026-09-16). */}
              <Text variant="note" tone="muted" style={settingsStyles.note}>
                {allHidden
                  ? 'Every calendar is hidden, so the board is empty. Their alerts still arrive.'
                  : 'Hidden calendars leave the board and search, and still send their alerts.'}
              </Text>
            </>
          ) : (
            <Text variant="body" tone="muted" style={settingsStyles.lead}>
              This account has no calendars yet. Make one, or connect an account in Accounts.
            </Text>
          )}

          {/* The rows without an X, said as a rule rather than left to read as a bug (#239). */}
          {signedIn && kept !== null ? (
            <Text variant="note" tone="muted" style={styles.kept}>
              {`A calendar you make can be deleted from its row. ${kept}`}
            </Text>
          ) : null}
        </View>
      ) : null}

      {store.calendars.length > 0 && signedIn ? (
        <View style={[settingsStyles.group, { borderTopColor: colour.border }]}>
          <Text variant="body" tone="muted" style={settingsStyles.lead}>
            Move events in and out as .ics files, the format every calendar app reads, or subscribe
            to a published calendar by its address.
          </Text>
          {/* A mark before each word (#385): the mark is what the eye scans, and the word is
              still needed, because three arrows of files are otherwise three guesses. The ear
              hears the whole action. */}
          <View style={styles.transfer}>
            <Button
              label="Import"
              leading="import"
              variant="quiet"
              accessibilityLabel="Import a file"
              onPress={() => void transfer.startImport()}
            />
            <Button
              label="Export"
              leading="export"
              variant="quiet"
              accessibilityLabel="Export a calendar"
              onPress={transfer.startExport}
            />
            <Button
              label="Subscribe"
              leading="feed"
              variant="quiet"
              accessibilityLabel="Subscribe to a calendar"
              onPress={() => feed.start()}
            />
          </View>
        </View>
      ) : null}
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  // `settingsStyles.lead` already puts a step of air under the sentence.
  transfer: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingBottom: spacing.md },
  // Under the list whose missing X's it explains, closing the group the way a note does.
  kept: { paddingBottom: spacing.md },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: spacing.sm,
  },
  // The name yields; the + keeps its size at the end.
  headTitle: { flex: 1, fontSize: 21, letterSpacing: -0.6 },
});
