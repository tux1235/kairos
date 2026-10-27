import { Tabs, usePathname } from 'expo-router';
import Head from 'expo-router/head';
import { useCallback, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Grain, Icon, Text, blend, useTheme } from '@kairos/ui';
import type { IconName } from '@kairos/ui';
import { AppearanceProvider } from '../../src/appearance';
import { SettingsProvider } from '../../src/calendar-settings';
import { CalendarStoreProvider } from '../../src/calendar-store';
import { TaskStoreProvider } from '../../src/task-store';
import { RemindersProvider } from '../../src/reminder-scheduler';
import { HomeTimeZoneProvider } from '../../src/home-time-zone';
import { AuthProvider } from '../../src/auth/session';
import { AccountsProvider } from '../../src/accounts';
import { EntitlementsProvider } from '../../src/entitlements-store';
import { NoticeHost, NoticeProvider } from '../../src/notices';
import { pageTitle } from '../../src/page-title';
import { TabBar } from '../../src/tab-bar';
import { TutorialProvider } from '../../src/tutorials';
import { LiveActivityUpdates } from '../../src/live-activity-updates';
import { WidgetUpdates } from '../../src/widget-updates';

/**
 * The navigation shell (P1, restyled P2). Two destinations is the smallest structure that is
 * honestly a shell; P2 grows the calendar tab into the day/week/month/agenda views (FR-4). Search
 * (FR-7) has landed as a destination *of* that tab rather than a third one — the tab bar names
 * top-level sections, and search is somewhere the board sends you and takes you back from.
 *
 * `CalendarStoreProvider` sits above the tabs so the board and search read one calendar. Two
 * screens each calling `useCalendarEvents` would hold two copies of it, and an event edited from
 * a search result would leave the board drawing the old one.
 *
 * `AppearanceProvider` sits above everything, so the day and night benches are one switch away
 * for every screen — and so the switch is still where it was left after a restart (FR-15).
 * `SettingsProvider` is the rest of FR-15 on the same footing: the board reads the week start
 * and the working day, the Settings screen writes them, and one store is what keeps the two
 * screens showing the same calendar. Each of the three gates its children on a storage read, so
 * they land one after another rather than at once — three reads on a cold start that is loading
 * a bundle anyway, against a board that would otherwise be drawn on the wrong Monday first.
 *
 * `AccountsProvider` sits **inside `CalendarStoreProvider` and above the tabs** (#250). It was in
 * the Settings stack, which was right while the connected accounts were only a Settings screen —
 * but a calendar row carries `account_connection_id` and nothing else about its account, so
 * naming the account a calendar came from needs `/v1/connections` wherever a calendar is drawn,
 * and the event editor is on the board. Inside the calendar store because it reads that store's
 * calendars; it gates nothing and asks the server nothing at all until somebody is signed in.
 *
 * `TaskStoreProvider` sits **inside `CalendarStoreProvider`** because it follows that store's answer
 * about where the calendar lives (#467): a phone's tasks are kept wherever its events are, and the
 * board and the Tasks tab read one set of them. It gates nothing; the screens wait on its `ready`.
 *
 * `RemindersProvider` sits inside the calendar it schedules from (FR-6) and **gates nothing**:
 * it is the one provider here whose answer the board does not need. A missing alert is a
 * notification that does not arrive; a board waiting on the notification system is a calendar
 * nobody can read. It is above the tabs so that an event edited from search lays its alerts down
 * the same way one edited from the board does, and so Settings can read whether the OS will
 * deliver them at all.
 *
 * `NoticeProvider` sits **above all three stores**, because all three write and any of them can
 * fail (NFR-9). It draws nothing — a provider mounted above `AppearanceProvider` has no palette
 * to draw with — so the strip itself is `NoticeHost`, down in the shell where a theme exists.
 * Like `RemindersProvider` it gates nothing: a board that waited on the notice system before
 * drawing would be a calendar nobody can read because a *setting* failed to save.
 *
 * `HomeTimeZoneProvider` sits above all of them and gates nothing: it resolves the phone's own
 * zone synchronously, so there is no read to wait for. It is above the tabs because the board,
 * search, Settings and the reminder scheduler must read one zone — four resolutions would be
 * four chances to draw Monday while laying alerts down for Sunday.
 *
 * `AuthProvider` is outermost of all, and gates nothing either: signing in is optional (FR-1
 * keeps an anonymous local-only mode), so a shell that waited on a session would be a calendar
 * held up by a feature the reader may never use. It is *above* `HomeTimeZoneProvider` because
 * that is the direction the one dependency runs — the account's `home_tz` comes from the signed-in
 * profile, and the zone provider is what will read it.
 *
 * Each tab is a stroked mark over its label, as the comps draw them (#507), and the label is never
 * dropped, so the destination never depends on recognising a glyph (NFR-6). The live tab is in key
 * ink with a pink disc printed behind its mark, off register; the others are in the third ink. The
 * four labels grow with the text size together until the widest fills its tab, and stop there
 * together (`useTabLabelCap`, #491), so none is ever cut.
 *
 * `TutorialProvider` (#609) holds which tab tutorials this device has seen, for the three tabs and
 * for Settings' Show tutorials again. Like `RemindersProvider` it **gates nothing**: until the
 * device answers, no tutorial is due, and the board is drawn as it always was.
 *
 * `EntitlementsProvider` (#717) holds the caller's plan for the board's free time and radar, the
 * offers at a limit, and Settings › Plans. It **gates nothing** either: until it answers nothing
 * is known, and nothing known locks nothing (ADR-034).
 *
 * `WidgetUpdates` (#718) keeps the home-screen widgets on the calendar. It draws nothing and gates
 * nothing: a widget a little behind is still today's. `LiveActivityUpdates` (#719) does the same
 * for the Live Activity on an iPhone.
 *
 * The paper's grain is laid over the whole shell, above every tab and below every sheet.
 */
export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <HomeTimeZoneProvider>
          <NoticeProvider>
            <AppearanceProvider>
              <SettingsProvider>
                <CalendarStoreProvider>
                  <TaskStoreProvider>
                    <AccountsProvider>
                      <EntitlementsProvider>
                        <RemindersProvider>
                          <TutorialProvider>
                            <WidgetUpdates />
                            <LiveActivityUpdates />
                            <Shell />
                          </TutorialProvider>
                        </RemindersProvider>
                      </EntitlementsProvider>
                    </AccountsProvider>
                  </TaskStoreProvider>
                </CalendarStoreProvider>
              </SettingsProvider>
            </AppearanceProvider>
          </NoticeProvider>
        </HomeTimeZoneProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

function Shell() {
  const { colour, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const { cap, measurer, onRoom } = useTabLabelCap();
  const pathname = usePathname();

  return (
    <>
      {/* The browser tab names the page (WCAG 2.4.2, #727). Not on native: iOS's Head hands
          each page to Handoff, which alerts on every render without an origin. */}
      {Platform.OS === 'web' && (
        <Head>
          <title>{pageTitle(pathname)}</title>
        </Head>
      )}
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      {measurer}
      <Tabs
        // The site's navigation and each page's main content, on the web (#738).
        tabBar={(props) => <TabBar {...props} />}
        screenLayout={({ children }) => (
          <View role={Platform.OS === 'web' ? 'main' : undefined} style={styles.main}>
            {children}
          </View>
        )}
        screenOptions={({ route }) => ({
          // The board header is the first thing on screen: the navigator's own title was a
          // tracked-caps kicker sitting directly above it, saying what the tab bar already says.
          headerShown: false,
          tabBarActiveTintColor: colour.text,
          tabBarInactiveTintColor: colour.textFaint,
          // Selection is carried by the disc and the ink together, never by ink alone (NFR-6).
          tabBarIcon: ({ focused }) => (
            <TabMark
              name={TAB_MARKS[route.name] ?? 'calendar'}
              focused={focused}
              ink={focused ? colour.text : colour.textFaint}
            />
          ),
          // The label sits in a box as wide as its tab leaves it, and that box's width is the room
          // `useTabLabelCap` sizes the four against.
          tabBarLabel: ({ color, children }) => (
            <View
              style={styles.tabLabelRoom}
              onLayout={(event) => onRoom(event.nativeEvent.layout.width)}
            >
              <Text
                variant="caption"
                numberOfLines={1}
                maxScale={cap}
                style={[styles.tabLabel, { color }]}
              >
                {children}
              </Text>
            </View>
          ),
          tabBarStyle: {
            backgroundColor: colour.background,
            // The key plate's 2dp rule closes the board above the tabs, as in the comps.
            borderTopColor: colour.borderStrong,
            borderTopWidth: 2,
            paddingTop: 8,
            // The bar is sized here rather than left to the navigator's default, which does not
            // know about the mark's disc. The inset is added rather than assumed: the navigator
            // only pads for its own default.
            height: TAB_BAR_HEIGHT + insets.bottom,
            paddingBottom: insets.bottom,
          },
        })}
      >
        <Tabs.Screen name="index" options={{ title: TAB_TITLES.index }} />
        {/* Second (owner, through Impeccable `shape`, 2026-10-03, #467): daily use first —
            what's booked, then what's due — and coordination after. */}
        <Tabs.Screen name="tasks" options={{ title: TAB_TITLES.tasks }} />
        {/* Between the calendar and Settings (owner, 2026-09-28): a Schedule Job is the product's
            second task, and Settings stays last, where a person comes looking for it (#362). */}
        <Tabs.Screen name="schedule" options={{ title: TAB_TITLES.schedule }} />
        {/* Settings opens at its root every time (owner, 2026-10-10, #592): left on Calendar or
            Account, its stack is popped as the tab is left. Pressing the tab from inside
            Settings pops it already. */}
        <Tabs.Screen
          name="settings"
          options={{ title: TAB_TITLES.settings, popToTopOnBlur: true }}
        />
        {/* Search is a destination of the calendar tab, not a third tab: it is reached from the
            board's own title row and returns there. `href: null` is what registers the route
            without giving it a bar entry — the bar names top-level sections, and a screen you
            arrive at from one board is not one.

            The bar then stands down entirely while it is showing. Left up, it named two
            destinations with neither of them lit, because the screen on top belongs to no tab —
            so the one part of the shell whose job is to say where you are said nothing, which
            is worse than not being there. Search carries its own way out, and gets the height
            the bar was using. */}
        <Tabs.Screen name="search" options={{ href: null, tabBarStyle: { display: 'none' } }} />
        {/* Not a destination at all: it is where a magic link and an OAuth redirect land, and it
            draws nothing before sending the reader on to the board. Registered for the same
            reason Search is — a route the bar must not name — and without it the redirect meets
            expo-router's Unmatched Route screen instead. */}
        <Tabs.Screen
          name="auth/callback"
          options={{ href: null, tabBarStyle: { display: 'none' } }}
        />
      </Tabs>
      {/* Anchored to the bottom of the shell rather than placed in the column, because the tab
          bar is drawn *inside* the navigator: a sibling after it lands below the bar, off the
          bottom of the screen. Sitting outside the navigator is the point — a write can fail on
          any destination, and the strip has to be able to say so on whichever one is showing. */}
      <View style={[styles.notice, { bottom: TAB_BAR_HEIGHT + insets.bottom }]}>
        <NoticeHost />
      </View>
      <Grain />
    </>
  );
}

/** The bar's destinations, in order. Every one of them is measured by `useTabLabelCap`. */
const TAB_TITLES = {
  index: 'Calendar',
  tasks: 'Tasks',
  schedule: 'Schedule',
  settings: 'Settings',
} as const;

/** Each destination's mark. */
const TAB_MARKS: Record<string, IconName> = {
  index: 'calendar',
  tasks: 'tasks',
  schedule: 'schedule',
  settings: 'settings',
};

/** The bar without its safe-area inset: 2dp rule, 8dp air, a 24dp mark, 4dp, a label line, air. */
const TAB_BAR_HEIGHT = 64;

/**
 * A destination's mark. The live one has the spot pink printed behind it as a disc, slid right
 * off register and blended into the stock, the way a second drum lands a hair off the first.
 */
function TabMark({ name, focused, ink }: { name: IconName; focused: boolean; ink: string }) {
  const { colour, scheme } = useTheme();
  return (
    <View style={styles.mark}>
      {focused ? (
        <View
          aria-hidden
          style={[
            styles.disc,
            {
              backgroundColor: colour.accent,
              opacity: scheme === 'dark' ? 0.75 : 0.55,
              mixBlendMode: blend[scheme],
            },
          ]}
        />
      ) : null}
      <Icon name={name} ink={ink} size={24} />
    </View>
  );
}

/**
 * How far the tab labels may follow the text size (#491): the user's own scale, until the widest
 * label fills its tab, and no further. All four share the one cap, so they stay one size, and a
 * label is never cut. Uncapped, it is `Text`'s own `100 + fontScale`: never a cap, but a value that
 * changes with the scale, which is what makes React Native lay text out again (#421).
 *
 * Measured, not assumed: the face differs on each platform and a translated label is another
 * width (NFR-7). The `measurer` draws each title once, invisibly and uncapped, in the live label's
 * bold weight (the widest it is ever drawn). Its natural width at the current scale, against the
 * narrowest room a label is given (`onRoom`, read off the bar itself rather than worked out from
 * the screen, because the navigator keeps some of each tab for itself), gives the cap. Neither
 * measurement reads the cap, so it cannot chase itself.
 */
function useTabLabelCap(): {
  cap: number;
  measurer: ReactNode;
  onRoom: (width: number) => void;
} {
  const { fontScale } = useWindowDimensions();
  const [widths, setWidths] = useState<Record<string, number>>({});
  const [rooms, setRooms] = useState<number[]>([]);
  const titles = Object.values(TAB_TITLES);

  const room = Math.min(...rooms);
  const widest = Math.max(0, ...titles.map((title) => widths[title] ?? 0));
  // Never under 1: React Native ignores a cap below it, and at 1x the four fit with room to spare.
  const cap =
    widest > room
      ? Math.max(1, Math.floor((fontScale * room * 100) / widest) / 100)
      : 100 + fontScale;

  // One reading per tab, and a resize replaces them: the bar redraws every label when it does.
  const onRoom = useCallback(
    (width: number) => {
      setRooms((current) => {
        const next = [width, ...current].slice(0, titles.length);
        return next.every((value, index) => value === current[index]) ? current : next;
      });
    },
    [titles.length],
  );

  const measurer = (
    <View style={styles.measurer} pointerEvents="none" aria-hidden>
      {titles.map((title) => (
        <Text
          key={title}
          variant="caption"
          style={styles.measured}
          onLayout={(event) => {
            const measuredWidth = event.nativeEvent.layout.width;
            setWidths((current) =>
              current[title] === measuredWidth ? current : { ...current, [title]: measuredWidth },
            );
          }}
        >
          {title}
        </Text>
      ))}
    </View>
  );
  return { cap, measurer, onRoom };
}

const styles = StyleSheet.create({
  main: { flex: 1 },
  tabLabel: { fontSize: 11.5, fontWeight: '700', paddingTop: 4, textAlign: 'center' },
  mark: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  disc: { position: 'absolute', top: -3, left: 3, width: 30, height: 30, borderRadius: 15 },
  tabLabelRoom: { alignSelf: 'stretch', alignItems: 'center' },
  // Left and right rather than a width, so the strip spans the shell on every screen size, and
  // no height at all, so a sentence that wraps to two lines grows upward into the board rather
  // than clipping. It draws nothing when there is nothing to say.
  notice: { position: 'absolute', left: 0, right: 0 },
  // Off screen and invisible, but still laid out: `display: 'none'` would never be measured.
  measurer: { position: 'absolute', top: 0, left: -10000, opacity: 0 },
  measured: { alignSelf: 'flex-start', fontSize: 11.5, fontWeight: '700' },
});
