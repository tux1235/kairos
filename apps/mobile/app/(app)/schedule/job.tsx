/**
 * The result of making a Schedule Job (#364, D-1, NFR-4): the run while the solver has it, then
 * the schedule it made, how it went, and its timetable.
 *
 * Shaped with the owner through Impeccable, 2026-09-30. **It is its own screen, pushed over the
 * form**, so the draft is kept on the way back — an infeasible job is changed there and made
 * again. The job is followed with `GET /v1/schedule-jobs/{id}` every two seconds until it ends.
 *
 * **Read top down, the screen answers three questions in order**: did it work (the run, or the
 * line saying how long the schedule runs), what did it cost (How it went: each Try-to rule the job
 * asked for, in the coordinator's words, and the one change that would help most), and when does
 * everything happen (the timetable, List or Week). The solver's own sentences are shown only
 * where it refused or gave up, as what it said, under ours.
 *
 * **Making it again solves the same job again** (#469, ADR-029): its next revision, under the same
 * id, so a feed published from an earlier solve keeps serving until this one's is published.
 *
 * **One solution is the normal case** (the solver returns rank 1 only). Several are switched by a
 * `Segmented` of ranks and compared under it by `RankComparison` (#434): how long each runs and one
 * figure per Try-to rule, under each rank's cell.
 *
 * **Publishing (#365, D-3; owner, through Impeccable `shape`, 2026-10-04)** is the footer's one
 * action once a schedule is on screen: the rank shown is the rank published, as the feed people
 * subscribe to in their own calendar app. It happens here and nowhere else, because the names the
 * feed shows live only in the draft just submitted. Once published, a **Published** section above
 * How it went holds the link, Copy and Share, the versions and Withdraw; showing another rank turns
 * the footer into `Publish schedule 1 instead`, the next version behind the same link (ADR-023).
 *
 * The words are `src/schedule-result.ts`'s; the timetable is `SessionTimetable`.
 */
import { useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { shareFeedLink } from '../../../src/share-feed';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import {
  Button,
  JobProgress,
  PublishSheet,
  PublishedFeed,
  RankComparison,
  Segmented,
  SessionTimetable,
  Text,
  WithdrawFeedSheet,
  EmailRosterSheet,
  coverSentence,
  spacing,
  useColour,
  headingLevel,
} from '@kairos/ui';
import type { SoftConstraintType } from '@kairos/contracts';
import { useAuth } from '../../../src/auth/session';
import { useRosterEmail } from '../../../src/roster-email-sheet';
import { useSettings } from '../../../src/calendar-settings';
import {
  SOLVER_BUDGET_SECONDS,
  compareSolutions,
  absenceReading,
  explainSolution,
  feedUrl,
  listPublished,
  liveVersion,
  publishJob,
  publishedAtLabel,
  publishedFromThisSolve,
  readJob,
  solveJob,
  spanOf,
  spanReading,
  timetableOf,
  whoLabel,
  withdrawFeed,
  type PublishedSchedule,
  type ScheduleJobDetail,
} from '../../../src/schedule-result';
import { useScheduleRun } from '../../../src/schedule-run';
import { SettingsPage, settingsStyles } from '../../../src/settings-page';

/** How often a job still with the solver is read again. */
export const POLL_MS = 2000;

type Reach = 'ok' | 'unavailable' | 'signed-out' | 'unconfigured';

const PRIORITY_LABEL = { low: 'Low', medium: 'Medium', high: 'High' } as const;

/** Every Try-to rule is named as the Rules list names it. */
function ruleName(rule: SoftConstraintType): string {
  return coverSentence({ rule });
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** The job's published versions: still being read, unreadable, or newest first. */
type Versions = PublishedSchedule[] | 'loading' | 'failed';

/** A share sheet exists on both phones, and in a browser only where it offers one. */
const CAN_SHARE =
  Platform.OS !== 'web' ||
  (typeof navigator !== 'undefined' && typeof navigator.share === 'function');

export default function ScheduleJobScreen() {
  const colour = useColour();
  const insets = useSafeAreaInsets();
  const auth = useAuth();
  const { weekStartsOn } = useSettings();
  const { run, setRun } = useScheduleRun();
  const [job, setJob] = useState<ScheduleJobDetail | null>(null);
  const [reach, setReach] = useState<Reach>('ok');
  const [rank, setRank] = useState(1);
  const [sending, setSending] = useState(false);
  const [versions, setVersions] = useState<Versions>('loading');
  const [publishing, setPublishing] = useState(false);
  const [calendarName, setCalendarName] = useState(run?.name ?? '');
  const [withdrawing, setWithdrawing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  /** The link last put on the clipboard: Copy says so only while it is still the live one. */
  const [copiedLink, setCopiedLink] = useState<string | null>(null);

  const tokenOf = async (): Promise<string | null> => {
    try {
      return (await auth.client?.auth.getSession())?.data.session?.access_token ?? null;
    } catch {
      return null;
    }
  };

  // Follow the job until it ends. A read that fails is tried again on the next beat: the job
  // is on the server, and nothing here is lost by waiting for it.
  const jobId = run?.jobId;
  // #580: the live feed emailed to a group's roster.
  const rosterEmail = useRosterEmail(
    jobId === undefined ? null : { jobId, kind: 'published_feed' },
  );
  const solve = run?.solve;
  useEffect(() => {
    if (jobId === undefined) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const follow = async () => {
      const token = await tokenOf();
      if (!live) return;
      if (token === null) {
        setReach('signed-out');
        return;
      }
      const answer = await readJob(token, jobId);
      if (!live) return;
      if (!answer.ok) {
        setReach(answer.reason);
        if (answer.reason === 'unavailable') timer = setTimeout(() => void follow(), POLL_MS);
        return;
      }
      setReach('ok');
      setJob(answer.job);
      if (answer.job.status === 'queued' || answer.job.status === 'running') {
        timer = setTimeout(() => void follow(), POLL_MS);
      }
    };
    setJob(null);
    setRank(1);
    void follow();
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // `tokenOf` reads the client at call time; following starts again only for a new solve.
  }, [jobId, solve]);

  // What the job has published, read once it has a schedule to publish. A job just made has
  // published nothing, but one reached again may have.
  const succeeded = job?.status === 'succeeded' ? job.id : null;
  useEffect(() => {
    if (succeeded === null) return;
    let live = true;
    setVersions('loading');
    void (async () => {
      const token = await tokenOf();
      const answer = token === null ? null : await listPublished(token, succeeded);
      if (live) setVersions(answer?.ok ? answer.job : 'failed');
    })();
    return () => {
      live = false;
    };
    // `tokenOf` reads the client at call time; the list is read again only for another job.
  }, [succeeded]);

  const publish = async () => {
    if (job === null || run === null || solution === undefined) return;
    setBusy(true);
    setSheetError(null);
    const token = await tokenOf();
    const answer =
      token === null
        ? null
        : await publishJob(token, job.id, solution.rank, calendarName, run.names);
    setBusy(false);
    if (answer === null || !answer.ok) {
      setSheetError(
        answer === null ? 'Sign in to publish.' : 'Couldn’t publish. Nothing was sent; try again.',
      );
      return;
    }
    setVersions((it) => [answer.job, ...(Array.isArray(it) ? it : [])]);
    setPublishing(false);
  };

  const withdraw = async () => {
    if (job === null) return;
    setBusy(true);
    setSheetError(null);
    const token = await tokenOf();
    const answer = token === null ? null : await withdrawFeed(token, job.id);
    setBusy(false);
    if (answer === null || !answer.ok) {
      setSheetError(
        answer === null
          ? 'Sign in to withdraw the feed.'
          : 'Couldn’t withdraw the feed. The link still works; try again.',
      );
      return;
    }
    const at = new Date().toISOString();
    setVersions((it) =>
      Array.isArray(it)
        ? it.map((version) =>
            version.revoked_at === null ? { ...version, revoked_at: at } : version,
          )
        : it,
    );
    setWithdrawing(false);
  };

  const makeAgain = async () => {
    if (run === null) return;
    setSending(true);
    const token = await tokenOf();
    const answer = token === null ? null : await solveJob(token, run.jobId);
    setSending(false);
    if (answer === null) {
      setReach('signed-out');
      return;
    }
    // Refused because the solver has it already: following it again shows that solve.
    if (!answer.ok && answer.reason !== 'solving') {
      setReach(answer.reason);
      return;
    }
    setRun({ ...run, solve: Date.now() });
  };

  const solution = job?.solutions.find((it) => it.rank === rank) ?? job?.solutions[0];
  const timeZone = run?.request.horizon.tz ?? 'UTC';
  const entries = useMemo(
    () => (solution && run ? timetableOf(solution, run.request, run.names) : []),
    [solution, run],
  );
  const span = useMemo(() => spanOf(entries, timeZone), [entries, timeZone]);
  // The row says who can't come in words (#489), as How it went's sentence does.
  const rows = useMemo(
    () =>
      entries.map(({ absent, ...entry }) =>
        absent === undefined ? entry : { ...entry, absent: whoLabel(absent) },
      ),
    [entries],
  );
  const absence = useMemo(
    () => (solution && run ? absenceReading(solution, run.request, run.names) : null),
    [solution, run],
  );
  const reading = useMemo(
    () => (solution && run ? explainSolution(solution, run.request, run.names, ruleName) : null),
    [solution, run],
  );
  const solutions = job?.solutions;
  const comparison = useMemo(
    () =>
      solutions && solutions.length > 1 && run
        ? compareSolutions(solutions, run.request, run.names, ruleName)
        : null,
    [solutions, run],
  );

  const status = job?.status;
  const single = (job?.solutions.length ?? 0) < 2;
  const live = Array.isArray(versions) ? liveVersion(versions) : null;
  const link = live === null ? null : feedUrl(live);
  // The rank subscribers have, if it was published from this solve; one from an earlier solve is
  // another schedule, whatever its rank (#469).
  const liveRank =
    live !== null && job !== null && publishedFromThisSolve(live, job) ? live.rank : null;
  // The form says making the job again starts a new feed, so it is told whether this one has one.
  const isLive = live !== null;
  useEffect(() => {
    if (run !== null && Array.isArray(versions) && (run.published === true) !== isLive) {
      setRun({ ...run, published: isLive });
    }
    // Only a change in whether a feed is live is news to the form.
  }, [isLive, versions]);
  const canPublish =
    status === 'succeeded' &&
    solution !== undefined &&
    reading !== null &&
    !reading.unweighed &&
    versions !== 'loading' &&
    liveRank !== solution.rank;
  const footer =
    status === 'failed' || reading?.unweighed ? (
      <Button
        label={sending ? 'Sending…' : 'Make it again'}
        disabled={sending}
        onPress={() => void makeAgain()}
      />
    ) : status === 'infeasible' ? (
      <Button label="Change the job" variant="quiet" onPress={() => router.back()} />
    ) : canPublish ? (
      <Button
        label={
          (single ? 'Publish this schedule' : `Publish schedule ${solution!.rank}`) +
          (live === null ? '' : ' instead')
        }
        onPress={() => {
          setSheetError(null);
          setPublishing(true);
        }}
      />
    ) : undefined;

  const which = (rank: number) => (single ? 'This schedule' : `Schedule ${rank}`);
  const published =
    !Array.isArray(versions) || versions.length === 0 ? null : (
      <PublishedFeed
        sentence={
          live === null
            ? 'The feed is withdrawn. Its link no longer works; publishing again makes a new one.'
            : `${which(live.rank)} is published · version ${live.version} · ${publishedAtLabel(live.published_at)}`
        }
        url={link}
        versions={versions.map((version) => ({
          key: version.id,
          label: single
            ? `Version ${version.version}`
            : `Version ${version.version} · Schedule ${version.rank}`,
          detail:
            publishedAtLabel(version.published_at) +
            (version.revoked_at === null ? '' : ' · withdrawn'),
        }))}
        copied={link !== null && copiedLink === link}
        onCopy={() => {
          if (link === null) return;
          void Clipboard.setStringAsync(link).then(() => setCopiedLink(link));
        }}
        onShare={
          CAN_SHARE
            ? () => {
                if (link !== null) shareFeedLink(link);
              }
            : undefined
        }
        onEmail={live === null ? undefined : rosterEmail.start}
        onWithdraw={() => {
          setSheetError(null);
          setWithdrawing(true);
        }}
      />
    );

  return (
    <SettingsPage
      title="The schedule"
      back
      backLabel="Schedule job"
      footer={footer}
      sheets={
        <>
          <PublishSheet
            visible={publishing}
            rank={single ? null : (solution?.rank ?? null)}
            // 0: what subscribers have is from an earlier solve, so no rank here is theirs.
            replacing={live === null ? null : (liveRank ?? 0)}
            name={calendarName}
            onChangeName={setCalendarName}
            busy={busy}
            error={sheetError}
            onPublish={() => void publish()}
            onDismiss={() => setPublishing(false)}
            bottomInset={insets.bottom}
            topInset={insets.top}
          />
          <EmailRosterSheet
            {...rosterEmail.sheet}
            title="Email the feed"
            bottomInset={insets.bottom}
            topInset={insets.top}
          />
          <WithdrawFeedSheet
            visible={withdrawing}
            busy={busy}
            error={sheetError}
            onConfirm={() => void withdraw()}
            onDismiss={() => setWithdrawing(false)}
            bottomInset={insets.bottom}
            topInset={insets.top}
          />
        </>
      }
    >
      {run === null ? (
        <Text variant="body" tone="muted" style={settingsStyles.lead}>
          No job has been made yet. Make one from the Schedule job form.
        </Text>
      ) : reach !== 'ok' && (reach !== 'unavailable' || job === null) ? (
        <Text
          variant="body"
          tone={reach === 'unavailable' ? 'danger' : 'muted'}
          style={settingsStyles.lead}
          accessibilityLiveRegion="polite"
        >
          {REACH_SENTENCE[reach]}
        </Text>
      ) : job === null || status === 'queued' || status === 'running' ? (
        <JobProgress
          progress={job?.progress ?? 0}
          sentence={
            status === 'running'
              ? `Working · ${Math.round(job!.progress * SOLVER_BUDGET_SECONDS)} s of about ${SOLVER_BUDGET_SECONDS}.`
              : 'Waiting for the solver.'
          }
        />
      ) : status === 'infeasible' || status === 'failed' ? (
        <View style={styles.refusal}>
          <Text variant="body" tone="danger" accessibilityLiveRegion="polite">
            {status === 'infeasible'
              ? 'No schedule keeps every Must-hold rule. Loosen opening hours, the gap or the dates, then make it again.'
              : 'This run didn’t finish, so there is no schedule to show. Nothing was lost; make it again.'}
          </Text>
          {job.error === null ? null : (
            <Text variant="body" tone="muted">
              {`The solver said: ${job.error}`}
            </Text>
          )}
        </View>
      ) : solution === undefined || span === null || reading === null ? (
        <Text variant="body" tone="muted" style={settingsStyles.lead}>
          The solver finished without a schedule to show. Make it again.
        </Text>
      ) : (
        <>
          <View style={styles.summary}>
            <Text variant="body" numeric accessibilityLiveRegion="polite">
              {`${spanReading(span)} · ${plural(entries.length, 'session', 'sessions')}` +
                (roomsUsed(entries) > 0
                  ? ` in ${plural(roomsUsed(entries), 'room', 'rooms')}`
                  : '')}
            </Text>
            {comparison === null ? null : (
              <View>
                <Segmented
                  label="Schedule"
                  value={solution.rank}
                  onChange={setRank}
                  options={job.solutions.map((it) => ({
                    value: it.rank,
                    label: String(it.rank),
                    accessibilityLabel: `Schedule ${it.rank}`,
                  }))}
                />
                <RankComparison
                  ranks={job.solutions.map((it) => it.rank)}
                  selected={job.solutions.indexOf(solution)}
                  rows={comparison.map((row) => ({
                    ...row,
                    priority: row.priority === null ? null : PRIORITY_LABEL[row.priority],
                  }))}
                />
              </View>
            )}
          </View>

          {versions === 'failed' ? (
            <View style={[settingsStyles.group, { borderTopColor: colour.border }]}>
              <SectionHead title="Published" />
              <Text variant="body" tone="muted" style={settingsStyles.note}>
                Couldn’t check whether this job is published.
              </Text>
            </View>
          ) : published === null ? null : (
            <View style={[settingsStyles.group, { borderTopColor: colour.border }]}>
              <SectionHead title="Published" />
              {published}
            </View>
          )}

          <View style={[settingsStyles.group, { borderTopColor: colour.border }]}>
            <SectionHead title="How it went" />
            {/* Who the schedule leaves out comes first (#489): it outranks every Try-to rule
                (ADR-027), and it is about people rather than the shape of their days. */}
            {absence === null ? null : (
              <Text variant="body" style={settingsStyles.note}>
                {absence}
              </Text>
            )}
            {reading.unweighed ? (
              <Text variant="body" style={settingsStyles.note}>
                There wasn’t time to weigh your Try-to rules. Make it again for a schedule that
                does.
              </Text>
            ) : reading.rules.length === 0 ? (
              <Text variant="body" tone="muted" style={settingsStyles.note}>
                No Try-to rule was on, so every schedule that keeps the Must-hold rules was as good
                as another.
              </Text>
            ) : (
              reading.rules.map((rule, index) => (
                <View
                  key={rule.rule}
                  accessible
                  accessibilityLabel={`${rule.name}, priority ${PRIORITY_LABEL[rule.priority]}. ${rule.outcome}`}
                  style={[
                    styles.rule,
                    index < reading.rules.length - 1 && {
                      borderBottomWidth: 1,
                      borderBottomColor: colour.border,
                    },
                  ]}
                >
                  <View style={styles.ruleHead}>
                    <Text variant="label" style={styles.ruleName}>
                      {rule.name}
                    </Text>
                    <Text variant="label" tone="muted">
                      {PRIORITY_LABEL[rule.priority]}
                    </Text>
                  </View>
                  <Text variant="body" tone={rule.kept ? 'muted' : 'default'}>
                    {rule.outcome}
                  </Text>
                </View>
              ))
            )}
            {reading.help === null ? null : (
              <View style={[styles.help, { borderTopColor: colour.borderStrong }]}>
                <Text variant="label" caps tone="muted">
                  What would help most
                </Text>
                <Text variant="body">{reading.help}</Text>
              </View>
            )}
          </View>

          <View style={[settingsStyles.group, { borderTopColor: colour.border }]}>
            <SectionHead title="Timetable" />
            <SessionTimetable
              key={`${job.id}:${solution.rank}`}
              sessions={rows}
              timeZone={timeZone}
              firstDay={span.firstDay}
              lastDay={span.lastDay}
              weekStartsOn={weekStartsOn}
            />
          </View>
        </>
      )}
    </SettingsPage>
  );
}

const REACH_SENTENCE: Record<Exclude<Reach, 'ok'>, string> = {
  unavailable: 'Couldn’t reach the server. The job is safe there; trying again.',
  'signed-out': 'Sign in to see the job.',
  unconfigured: 'This build has no server to make a schedule with.',
};

function roomsUsed(entries: readonly { room?: string }[]): number {
  return new Set(entries.flatMap((entry) => (entry.room === undefined ? [] : [entry.room]))).size;
}

function SectionHead({ title }: { title: string }) {
  return (
    <View style={styles.head}>
      {/* The Tasks comp's group head: heavy, 21dp (#507). */}
      <Text
        variant="title"
        accessibilityRole="header"
        {...headingLevel(2)}
        style={styles.headTitle}
      >
        {title}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { paddingTop: spacing.md, paddingBottom: spacing.sm },
  headTitle: { fontSize: 21, letterSpacing: -0.6 },
  summary: { gap: spacing.md, paddingVertical: spacing.md },
  refusal: { gap: spacing.sm, paddingVertical: spacing.md },
  rule: { paddingVertical: spacing.sm, gap: spacing.xs },
  ruleHead: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  // The rule's name wraps under Dynamic Type; its priority keeps its word.
  ruleName: { flex: 1 },
  // The one answer the section leads to, closed off from the rules above by the heavy rule.
  help: { borderTopWidth: 2, marginTop: spacing.sm, paddingTop: spacing.md, gap: spacing.xs },
});
