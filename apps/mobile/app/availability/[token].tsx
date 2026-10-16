import { useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Head from 'expo-router/head';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  AvailabilityGrid,
  Button,
  ShareCalendarSheet,
  Text,
  TextField,
  Grain,
  ThemeProvider,
  busySummary,
  decodeSlots,
  encodeSlots,
  layoutAvailability,
  Segmented,
  spacing,
  type AvailabilityLink,
  type Mark,
  type WeekStart,
} from '@kairos/ui';
import {
  fetchLink,
  fetchSavedResponse,
  readSharing,
  sendResponse,
  shareCalendar,
  stopSharing,
  type SharingResult,
} from '../../src/availability-link';
import {
  canSignIn,
  emailSignInHere,
  finishSignIn,
  forgetSession,
  linkSession,
  signInWithGoogleHere,
  verifyCodeHere,
  type LinkSession,
} from '../../src/availability-sign-in';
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
 *
 * **A Kairos user can share their calendar instead (#525; owner, through Impeccable `shape`,
 * 2026-10-09).** Under the intro, above the grid, a quiet `Use Kairos?` line opens
 * `ShareCalendarSheet`: what is shared, then a sign-in on the sheet (a mailed code, or Google,
 * which leaves and comes back to this link), then one confirm. Once shared, the line says so and
 * offers Stop sharing. The grid stays the first path and works exactly as before, signed in or not.
 * Only the bearer is needed: the server computes the busy time (#458), so nothing of the app's
 * shell starts here (`src/availability-sign-in.ts`).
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
        {/* The page's main content, on the web (#738): it has no shell around it to say so. */}
        <View role={Platform.OS === 'web' ? 'main' : undefined} style={styles.main}>
          <AvailabilityPage />
        </View>
        <Grain />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

/** Why a share, a read of it or a stop didn't go through, for the sheet or the line. */
const SHARING_FAILED = "Kairos can't be reached right now. Try again.";

/** Supabase's refusal to mail a code to an address with no account. */
function noAccount(message: string): boolean {
  return /signups? not allowed|user not found/i.test(message);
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

/** What a tap on the grid paints (#383): the owner's two-way switch, 2026-10-10. */
const MARKS: readonly { value: Mark; label: string }[] = [
  { value: 'busy', label: 'Busy' },
  { value: 'avoid', label: 'Rather not' },
];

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
  // Times they could do but would rather not (#383), and which of the two a tap paints.
  const [avoid, setAvoid] = useState<ReadonlySet<number>>(new Set());
  const [mark, setMark] = useState<Mark>('busy');
  const [nameMissing, setNameMissing] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  // Sharing one's calendar instead (#525).
  const [session, setSession] = useState<LinkSession | null>(null);
  const [sharing, setSharing] = useState<boolean | null>(null);
  const [asking, setAsking] = useState(false);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [working, setWorking] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [lineError, setLineError] = useState<string | null>(null);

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
        if (saved.avoid !== undefined) setAvoid(decodeSlots(saved.avoid, slotCount));
      }
      setPhase({ kind: 'ready', link: found.link, editing: saved !== null });
      if (!canSignIn()) return;
      // Back from Google: the code is spent here, and the sheet opens again on the confirm.
      const finished = await finishSignIn();
      if (!live) return;
      if (finished.kind !== 'none') {
        setShareError(finished.kind === 'refused' ? finished.message : null);
        setAsking(true);
      }
      const current = await linkSession();
      if (!live) return;
      setSession(current);
      if (current !== null) settle(await readSharing(token, current.accessToken));
    })();
    return () => {
      live = false;
    };
    // `settle` only sets state.
  }, [token]);

  /** What the server said about sharing, put on the page. */
  function settle(result: SharingResult, failed: (sentence: string) => void = setLineError) {
    if (result.ok) {
      setSharing(result.sharing);
      return true;
    }
    if (result.reason === 'closed') setPhase({ kind: 'closed' });
    else if (result.reason === 'signed-out') {
      void forgetSession();
      setSession(null);
      setSharing(null);
      failed('Your sign-in has expired. Sign in again to share.');
    } else failed(SHARING_FAILED);
    return false;
  }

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
    const avoided = busySummary(avoid, layout!).minutes;
    return (
      <SettingsPage title={shown.jobName}>
        <View style={styles.sent} accessibilityLiveRegion="polite">
          <Text variant="heading">{`Sent. Thanks, ${name.trim()}.`}</Text>
          <Text tone="muted">
            {summary.minutes === 0
              ? 'Free at every time shown.'
              : `Busy for ${duration(summary.minutes)} on ${summary.days} ${summary.days === 1 ? 'day' : 'days'}.`}
            {avoided === 0 ? '' : ` Rather not for ${duration(avoided)}.`}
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

  const share = async () => {
    if (session === null) return;
    setWorking(true);
    setShareError(null);
    const result = await shareCalendar(token, session.accessToken);
    setWorking(false);
    if (settle(result, setShareError)) {
      setLineError(null);
      setAsking(false);
    }
  };

  const stop = async () => {
    if (session === null) return;
    setLineError(null);
    settle(await stopSharing(token, session.accessToken));
  };

  const sendCode = async () => {
    setWorking(true);
    setShareError(null);
    const refused = await emailSignInHere(email);
    setWorking(false);
    if (refused === null) setCodeSent(true);
    else
      setShareError(
        noAccount(refused)
          ? 'No Kairos account uses that address. Mark the grid instead.'
          : refused,
      );
  };

  const verifyCode = async () => {
    setWorking(true);
    setShareError(null);
    const refused = await verifyCodeHere(email, code);
    const current = refused === null ? await linkSession() : null;
    setWorking(false);
    if (current === null) {
      setShareError(refused ?? 'That code didn’t sign you in. Send another and try again.');
      return;
    }
    setSession(current);
    setCode('');
    setCodeSent(false);
    settle(await readSharing(token, current.accessToken), setShareError);
  };

  const google = async () => {
    setWorking(true);
    setShareError(null);
    // On its way, the page leaves for Google; only a refusal comes back here.
    const refused = await signInWithGoogleHere();
    setWorking(false);
    if (refused !== null) setShareError(refused);
  };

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
      ...(avoid.size === 0 ? {} : { avoid: encodeSlots(avoid, layout!.slotCount) }),
    });
    setSending(false);
    if (result.ok) setPhase({ kind: 'sent', link: shown });
    else if (result.reason === 'closed') setPhase({ kind: 'closed' });
    else setSendFailed(true);
  };

  return (
    <SettingsPage
      title={shown.jobName}
      sheets={
        <ShareCalendarSheet
          visible={asking}
          signedInAs={session === null ? null : (session.email ?? 'your Kairos account')}
          email={email}
          onEmailChange={setEmail}
          code={code}
          onCodeChange={setCode}
          codeSent={codeSent}
          busy={working}
          error={shareError}
          onSendCode={() => void sendCode()}
          onVerifyCode={() => void verifyCode()}
          onGoogle={() => void google()}
          onShare={() => void share()}
          onDismiss={() => setAsking(false)}
        />
      }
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
      {canSignIn() ? (
        <View style={styles.instead} accessibilityLiveRegion="polite">
          {sharing === true ? (
            <View style={styles.insteadRow}>
              <Text style={styles.insteadText}>You’re sharing your calendar with this.</Text>
              <Button label="Stop sharing" variant="quiet" onPress={() => void stop()} />
            </View>
          ) : (
            <View style={styles.insteadRow}>
              <Text tone="muted" style={styles.insteadText}>
                Use Kairos?
              </Text>
              <Button
                label="Share your calendar"
                variant="quiet"
                onPress={() => {
                  setShareError(null);
                  setAsking(true);
                }}
              />
            </View>
          )}
          {lineError === null ? null : <Text tone="danger">{lineError}</Text>}
        </View>
      ) : null}
      <View style={styles.marking}>
        <Segmented label="Mark" options={MARKS} value={mark} onChange={setMark} />
      </View>
      <AvailabilityGrid
        layout={layout!}
        busy={busy}
        onChange={setBusy}
        avoid={avoid}
        onAvoidChange={setAvoid}
        mark={mark}
        locale={viewer.locale}
      />
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  main: { flex: 1 },
  lead: { paddingVertical: spacing.md },
  intro: { paddingVertical: spacing.md, gap: spacing.xs },
  marking: { paddingBottom: spacing.md },
  // The second path: one quiet line, so the grid under it stays the first.
  instead: { paddingBottom: spacing.md, gap: spacing.xs },
  insteadRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  insteadText: { flexShrink: 1 },
  sent: { paddingVertical: spacing.md, gap: spacing.sm },
  actions: { flexDirection: 'row', paddingTop: spacing.sm },
  strip: { gap: spacing.xs },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  name: { flex: 1 },
});
