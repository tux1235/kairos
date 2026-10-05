import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Head from 'expo-router/head';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  AvailabilityGrid,
  Button,
  Text,
  TextField,
  Grain,
  ThemeProvider,
  busySummary,
  decodeSlots,
  encodeSlots,
  layoutAvailability,
  spacing,
  type AvailabilityLink,
  type WeekStart,
} from '@kairos/ui';
import { fetchLink, fetchSavedResponse, sendResponse } from '../../src/availability-link';
import { SettingsPage } from '../../src/settings-page';

/**
 * The availability link (#468, D-2): somebody with no account marks when they're busy, types
 * their name and sends it, in under a minute on a phone. Shaped through Impeccable with the
 * owner, 2026-10-03; DESIGN.md's "The availability link" holds the reasoning.
 *
 * **Outside the tab shell and its providers** (`app/_layout.tsx`): no tab bar, no database, no
 * sync, no session. It brings only what it draws with — the theme, following the phone's own
 * light or dark, since there is no stored preference to read — and the safe area.
 *
 * It stands in the Settings frame, as the Schedule tab does: the job's name as the title over
 * the 2dp rule, the grid scrolling, and the name and Send pinned in the strip under it, so the
 * one action is never behind the grid.
 */
export default function AvailabilityRoute() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <Head>
          {/* A link page exists only behind its token: nothing to index, and the preview names
              no job, so the job's name never reaches a link-unfurling service (ADR-021). */}
          <title>Kairos</title>
          <meta name="robots" content="noindex, nofollow" />
          <meta property="og:title" content="Kairos" />
          <meta property="og:description" content="Mark the times you're busy." />
        </Head>
        <AvailabilityPage />
        <Grain />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

type Phase =
  | { kind: 'loading' }
  | { kind: 'closed' }
  | { kind: 'unavailable' }
  | { kind: 'ready'; link: AvailabilityLink; editing: boolean }
  | { kind: 'sent'; link: AvailabilityLink };

/** The locale's first day of the week, where the engine says; Monday where it doesn't. */
function localeWeekStart(locale: string): WeekStart {
  try {
    const info = new Intl.Locale(locale) as Intl.Locale & {
      getWeekInfo?: () => { firstDay: number };
      weekInfo?: { firstDay: number };
    };
    return (info.getWeekInfo?.() ?? info.weekInfo)?.firstDay === 7 ? 0 : 1;
  } catch {
    return 1;
  }
}

function duration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

export function AvailabilityPage() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<ReadonlySet<number>>(new Set());
  const [nameMissing, setNameMissing] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);

  const viewer = useMemo(() => {
    const options = Intl.DateTimeFormat().resolvedOptions();
    return { timeZone: options.timeZone, locale: options.locale };
  }, []);

  const link = phase.kind === 'ready' || phase.kind === 'sent' ? phase.link : null;
  const layout = useMemo(
    () =>
      link && layoutAvailability(link, viewer.timeZone, localeWeekStart(viewer.locale), Date.now()),
    [link, viewer],
  );

  useEffect(() => {
    let live = true;
    void (async () => {
      const found = await fetchLink(token);
      if (!live) return;
      if (!found.ok) {
        setPhase({ kind: found.reason });
        return;
      }
      const saved = await fetchSavedResponse(token);
      if (!live) return;
      if (saved) {
        const { horizon, slotMinutes } = found.link;
        const slotCount = Math.floor(
          (Date.parse(horizon.end) - Date.parse(horizon.start)) / (slotMinutes * 60_000),
        );
        setName(saved.label);
        setBusy(decodeSlots(saved.slots, slotCount));
      }
      setPhase({ kind: 'ready', link: found.link, editing: saved !== null });
    })();
    return () => {
      live = false;
    };
  }, [token]);

  if (phase.kind === 'loading' || phase.kind === 'closed' || phase.kind === 'unavailable') {
    const message = {
      loading: 'Opening the link…',
      closed: 'This link has closed. Ask whoever sent it for a new one.',
      unavailable:
        "Kairos can't be reached right now. Check your connection and open the link again.",
    }[phase.kind];
    return (
      <SettingsPage title="Kairos">
        <Text
          tone={phase.kind === 'loading' ? 'muted' : 'default'}
          style={styles.lead}
          accessibilityLiveRegion="polite"
        >
          {message}
        </Text>
      </SettingsPage>
    );
  }

  const { link: shown } = phase;
  const days = layout!.weeks.flatMap((week) => week.days);
  const dayFormat = new Intl.DateTimeFormat(viewer.locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  const dayName = (key: string) => dayFormat.format(new Date(`${key}T00:00:00Z`));
  const dates =
    days.length === 1
      ? dayName(days[0]!.key)
      : `${dayName(days[0]!.key)} – ${dayName(days.at(-1)!.key)}`;

  if (phase.kind === 'sent') {
    const summary = busySummary(busy, layout!);
    return (
      <SettingsPage title={shown.jobName}>
        <View style={styles.sent} accessibilityLiveRegion="polite">
          <Text variant="heading">{`Sent. Thanks, ${name.trim()}.`}</Text>
          <Text tone="muted">
            {summary.minutes === 0
              ? 'Free at every time shown.'
              : `Busy for ${duration(summary.minutes)} on ${summary.days} ${summary.days === 1 ? 'day' : 'days'}.`}
          </Text>
          <View style={styles.actions}>
            <Button
              label="Change my answer"
              variant="quiet"
              onPress={() => setPhase({ kind: 'ready', link: shown, editing: true })}
            />
          </View>
        </View>
      </SettingsPage>
    );
  }

  const send = async () => {
    if (name.trim() === '') {
      setNameMissing(true);
      return;
    }
    setSending(true);
    setSendFailed(false);
    const result = await sendResponse(token, {
      label: name.trim(),
      slots: encodeSlots(busy, layout!.slotCount),
    });
    setSending(false);
    if (result.ok) setPhase({ kind: 'sent', link: shown });
    else if (result.reason === 'closed') setPhase({ kind: 'closed' });
    else setSendFailed(true);
  };

  return (
    <SettingsPage
      title={shown.jobName}
      footer={
        <View style={styles.strip}>
          <View style={styles.nameRow}>
            <View style={styles.name}>
              <TextField
                label="Your name"
                placeholder="Your name"
                kind="names"
                value={name}
                onChange={(value) => {
                  setName(value);
                  if (value.trim() !== '') setNameMissing(false);
                }}
              />
            </View>
            <Button
              label={sending ? 'Sending…' : phase.editing ? 'Save changes' : 'Send'}
              disabled={sending}
              onPress={() => void send()}
            />
          </View>
          {nameMissing ? (
            <Text tone="danger" accessibilityLiveRegion="polite">
              Add your name so they know who this is.
            </Text>
          ) : null}
          {sendFailed ? (
            <Text tone="danger" accessibilityLiveRegion="polite">
              That didn't send. Your times are still here; try again.
            </Text>
          ) : null}
        </View>
      }
    >
      <View style={styles.intro}>
        <Text tone="muted" numeric>
          {dates}
        </Text>
        <Text>Tap the times you're busy. Everything else counts as free.</Text>
        {viewer.timeZone !== shown.horizon.tz ? (
          <Text tone="muted">
            {`Times are in your zone, ${viewer.timeZone}. The job is in ${shown.horizon.tz}.`}
          </Text>
        ) : null}
      </View>
      <AvailabilityGrid layout={layout!} busy={busy} onChange={setBusy} locale={viewer.locale} />
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  lead: { paddingVertical: spacing.md },
  intro: { paddingVertical: spacing.md, gap: spacing.xs },
  sent: { paddingVertical: spacing.md, gap: spacing.sm },
  actions: { flexDirection: 'row', paddingTop: spacing.sm },
  strip: { gap: spacing.xs },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  name: { flex: 1 },
});
