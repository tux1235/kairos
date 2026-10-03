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
 * **One solution is the normal case** (the solver returns rank 1 only). Several are switched by a
 * `Segmented` of ranks and compared under it by `RankComparison` (#434): how long each runs and one
 * figure per Try-to rule, under each rank's cell. Choosing one to publish is #365's, in P5.
 *
 * The words are `src/schedule-result.ts`'s; the timetable is `SessionTimetable`.
 */
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import {
  Button,
  JobProgress,
  RankComparison,
  Segmented,
  SessionTimetable,
  Text,
  coverSentence,
  spacing,
  useColour,
} from '@kairos/ui';
import type { SoftConstraintType } from '@kairos/contracts';
import { useAuth } from '../../../src/auth/session';
import { useSettings } from '../../../src/calendar-settings';
import {
  SOLVER_BUDGET_SECONDS,
  compareSolutions,
  explainSolution,
  readJob,
  spanOf,
  spanReading,
  submitJob,
  timetableOf,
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
  return rule === 'preferred_time_of_day'
    ? 'Keep to people’s preferred times'
    : coverSentence({ rule });
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export default function ScheduleJobScreen() {
  const colour = useColour();
  const auth = useAuth();
  const { weekStartsOn } = useSettings();
  const { run, setRun } = useScheduleRun();
  const [job, setJob] = useState<ScheduleJobDetail | null>(null);
  const [reach, setReach] = useState<Reach>('ok');
  const [rank, setRank] = useState(1);
  const [sending, setSending] = useState(false);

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
    // `tokenOf` reads the client at call time; following starts again only for a new job.
  }, [jobId]);

  const makeAgain = async () => {
    if (run === null) return;
    setSending(true);
    const token = await tokenOf();
    const answer = token === null ? null : await submitJob(token, run.request);
    setSending(false);
    if (answer === null) {
      setReach('signed-out');
      return;
    }
    if (!answer.ok) {
      setReach(answer.reason);
      return;
    }
    setRun({ ...run, jobId: answer.job.id });
  };

  const solution = job?.solutions.find((it) => it.rank === rank) ?? job?.solutions[0];
  const timeZone = run?.request.horizon.tz ?? 'UTC';
  const entries = useMemo(
    () => (solution && run ? timetableOf(solution, run.request, run.names) : []),
    [solution, run],
  );
  const span = useMemo(() => spanOf(entries, timeZone), [entries, timeZone]);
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
  const footer =
    status === 'failed' || reading?.unweighed ? (
      <Button
        label={sending ? 'Sending…' : 'Make it again'}
        disabled={sending}
        onPress={() => void makeAgain()}
      />
    ) : status === 'infeasible' ? (
      <Button label="Change the job" variant="quiet" onPress={() => router.back()} />
    ) : undefined;

  return (
    <SettingsPage title="The schedule" back backLabel="Schedule job" footer={footer}>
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

          <View style={[settingsStyles.group, { borderTopColor: colour.border }]}>
            <SectionHead title="How it went" />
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
              sessions={entries}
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
      <Text variant="heading" accessibilityRole="header">
        {title}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { paddingTop: spacing.md, paddingBottom: spacing.sm },
  summary: { gap: spacing.md, paddingVertical: spacing.md },
  refusal: { gap: spacing.sm, paddingVertical: spacing.md },
  rule: { paddingVertical: spacing.sm, gap: spacing.xs },
  ruleHead: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  // The rule's name wraps under Dynamic Type; its priority keeps its word.
  ruleName: { flex: 1 },
  // The one answer the section leads to, closed off from the rules above by the heavy rule.
  help: { borderTopWidth: 2, marginTop: spacing.sm, paddingTop: spacing.md, gap: spacing.xs },
});
