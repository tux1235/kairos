import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Button,
  CalendarEditSheet,
  CalendarList,
  DeleteCalendarSheet,
  Field,
  NewCalendarSheet,
  Segmented,
  SubscribeSheet,
  Switch,
  Text,
  TransferSheet,
  WorkingHoursPicker,
  formatWorkingHours,
  keptCalendarsNote,
  spacing,
  useColour,
} from '@kairos/ui';
import { useSettings } from '../../src/calendar-settings';
import { deletableCalendars, useCalendarStore } from '../../src/calendar-store';
import { useAuth } from '../../src/auth/session';
import { useAccounts } from '../../src/accounts';
import { calendarAccount } from '../../src/calendar-accounts';
import { useCalendarTransfer } from '../../src/calendar-transfer';
import { useFeedSubscription } from '../../src/feed-subscription';
import { SettingsPage, WEEK_START_OPTIONS, settingsStyles } from '../../src/settings-page';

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
        failure: it.feedFailed ? 'Didn’t refresh. Showing what it last had.' : null,
      })),
    [store.calendars, accounts.accounts],
  );
  // The wheels are a sheet rather than rows on this screen: two 220dp columns parked on a
  // settings list would push everything under them off a phone.
  const [pickingHours, setPickingHours] = useState(false);
  // #236: making a calendar is a sheet, not a row, because it asks two things at once and a
  // settings list has room for neither a text field nor the palette.
  const [naming, setNaming] = useState(false);
  // #239: only a calendar somebody made can go, and the sheet names how many events go with it.
  // What is not offered is said — here when nothing can go, in the sheet when something can.
  const { userId } = useAuth();
  const [deleting, setDeleting] = useState(false);
  const deletable = useMemo(
    () =>
      deletableCalendars(named, userId).map((it) => ({
        ...it,
        count: store.events.filter((event) => event.calendarId === it.id).length,
      })),
    [named, userId, store.events],
  );
  const kept = keptCalendarsNote(
    store.calendars.find((it) => it.id === userId)?.name ?? null,
    store.calendars.some((it) => it.connectionId !== undefined),
  );
  const transfer = useCalendarTransfer();
  const feed = useFeedSubscription();
  const signedIn = store.source === 'synced' || store.source === 'waiting';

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
                  }
            }
            onChange={(hex) => {
              if (editing !== null) store.updateCalendar(editing, { colour: hex });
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
            onSubscribe={(url) => void feed.subscribe(url)}
            onDismiss={feed.dismiss}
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
            visible={deleting}
            calendars={deletable}
            note={kept}
            onDelete={(id) => {
              store.deleteCalendar(id);
              setDeleting(false);
            }}
            onDismiss={() => setDeleting(false)}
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

        <Field label="Working hours">
          {/* The reading is the control, the way the editor's date rows are: this world puts
              no chevron beside a value it is already inviting you to press. */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={'Working hours, ' + formatWorkingHours(settings.workingHours)}
            onPress={() => setPickingHours(true)}
            style={settingsStyles.disclosure}
          >
            <Text variant="body" tone="accent" numeric numberOfLines={1}>
              {formatWorkingHours(settings.workingHours)}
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
        <Text variant="caption" tone="muted" style={settingsStyles.note}>
          ISO week numbers in a gutter beside the month. The month is the only view whose rows are
          weeks.
        </Text>
      </View>

      {store.calendars.length > 0 || signedIn ? (
        <View style={[settingsStyles.group, { borderTopColor: colour.border }]}>
          {store.calendars.length > 0 ? (
            <>
              <CalendarList
                calendars={named}
                onEdit={setEditing}
                onVisibleChange={(id, visible) => store.updateCalendar(id, { visible })}
              />
              {/* Hiding tidies the board; it does not silence anything, and that is the one thing
                  about it nobody could guess (owner, 2026-09-16). */}
              <Text variant="caption" tone="muted" style={settingsStyles.note}>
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

          {/* **Under the list it acts on** (#236, FR-2), as a button rather than a row, because a
              row inside `CalendarList` would be the one row in it that is not a calendar. Signed
              in only: a calendar is an account's row, and a signed-out phone has none to add to. */}
          {signedIn ? (
            <>
              <View style={styles.transfer}>
                <Button label="New calendar" variant="quiet" onPress={() => setNaming(true)} />
                {deletable.length > 0 ? (
                  <Button
                    label="Delete a calendar"
                    variant="quiet"
                    onPress={() => setDeleting(true)}
                  />
                ) : null}
              </View>
              {deletable.length === 0 && kept !== null ? (
                <Text variant="caption" tone="muted" style={styles.kept}>
                  {`A calendar you make can be deleted here. ${kept}`}
                </Text>
              ) : null}
            </>
          ) : null}
        </View>
      ) : null}

      {store.calendars.length > 0 && signedIn ? (
        <View style={[settingsStyles.group, { borderTopColor: colour.border }]}>
          <Text variant="body" tone="muted" style={settingsStyles.lead}>
            Move events in and out as .ics files, the format every calendar app reads, or subscribe
            to a published calendar by its address.
          </Text>
          <View style={styles.transfer}>
            <Button
              label="Import a file"
              variant="quiet"
              onPress={() => void transfer.startImport()}
            />
            <Button label="Export a calendar" variant="quiet" onPress={transfer.startExport} />
            <Button label="Subscribe to a calendar" variant="quiet" onPress={feed.start} />
          </View>
        </View>
      ) : null}
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  // `settingsStyles.lead` already puts a step of air under the sentence.
  transfer: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingBottom: spacing.md },
  // Under the button it explains the absence of, closing the group the way a note does.
  kept: { paddingBottom: spacing.md },
});
