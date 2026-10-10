/**
 * The phone's side of emailing a roster (#580): what `EmailRosterSheet` shows and does, for one
 * job's availability link or its live feed. The calls and the words are `roster-email.ts`'s.
 */
import { useCallback, useRef, useState } from 'react';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import type { EmailRosterSheetProps, NewGroupValue } from '@kairos/ui';
import { useAuth } from './auth/session';
import {
  importRoster,
  latestInvitations,
  listGroups,
  listInvitations,
  listMembers,
  makeGroup,
  pastedRoster,
  sendInvitations,
  statusWords,
  type EmailInvitation,
  type Group,
  type InvitationKind,
  type Member,
  type RosterResult,
} from './roster-email';

/** What to email: a job's link (with its id) or its live feed. */
export interface RosterEmailTarget {
  jobId: string;
  kind: InvitationKind;
  linkId?: string;
}

const FAILURE: Record<Exclude<RosterResult<unknown>, { ok: true }>['reason'], string> = {
  unconfigured: 'This build has no Kairos server to send email through.',
  'not-a-roster':
    'That isn’t a roster Kairos can read. Give a name and an address a line, or a CSV with a name column.',
  limit: 'Kairos can send 100 emails a day for you, and today’s are used up. Try again tomorrow.',
  'no-email': 'This Kairos server can’t send email yet.',
  unavailable: 'Kairos can’t reach its server right now. Try again in a moment.',
};

/** Who an outcome means can't be emailed again for now: ticked off by default. */
const UNREACHABLE = new Set(['suppressed', 'complained']);

const NO_GROUP: NewGroupValue = { name: '', people: '' };

export function useRosterEmail(target: RosterEmailTarget | null): {
  start: () => void;
  sheet: Omit<EmailRosterSheetProps, 'title'>;
} {
  const auth = useAuth();
  const [visible, setVisible] = useState(false);
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [members, setMembers] = useState<Member[] | null>(null);
  const [latest, setLatest] = useState<Record<string, EmailInvitation>>({});
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [making, setMaking] = useState(false);
  const [newGroup, setNewGroup] = useState<NewGroupValue>(NO_GROUP);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  // The group last asked for, so a slow answer about an earlier one is dropped.
  const asked = useRef<string | null>(null);

  const token = useCallback(async () => {
    // A failed read of the device's own storage is no session, the rule `accounts.tsx` keeps.
    const session = await auth.client?.auth.getSession().catch(() => null);
    return session?.data.session?.access_token ?? null;
  }, [auth.client]);

  const fail = (reason: keyof typeof FAILURE) => setError(FAILURE[reason]);

  const choose = useCallback(
    async (id: string) => {
      if (target === null) return;
      asked.current = id;
      setGroupId(id);
      setMaking(false);
      setMembers(null);
      setLatest({});
      setError(null);
      const bearer = await token();
      if (bearer === null) return fail('unavailable');
      const [roster, emails] = await Promise.all([
        listMembers(bearer, id),
        listInvitations(bearer, id),
      ]);
      if (asked.current !== id) return;
      if (!roster.ok) return fail(roster.reason);
      const outcomes = emails.ok ? latestInvitations(emails.value, target.jobId, target.kind) : {};
      setMembers(roster.value);
      setLatest(outcomes);
      setChosen(
        new Set(
          roster.value
            .filter((it) => it.email !== null && !UNREACHABLE.has(outcomes[it.id]?.status ?? ''))
            .map((it) => it.id),
        ),
      );
    },
    [target, token],
  );

  const start = useCallback(() => {
    setVisible(true);
    setSent(false);
    setError(null);
    setGroups(null);
    setNewGroup(NO_GROUP);
    void (async () => {
      const bearer = await token();
      if (bearer === null) return fail('unavailable');
      const read = await listGroups(bearer);
      if (!read.ok) return fail(read.reason);
      if (!Array.isArray(read.value)) return fail('unavailable');
      setGroups(read.value);
      const first = read.value[0];
      if (first === undefined) {
        setMaking(true);
        setGroupId(null);
      } else {
        void choose(
          groupId !== null && read.value.some((it) => it.id === groupId) ? groupId : first.id,
        );
      }
    })();
  }, [token, choose, groupId]);

  const make = async () => {
    setBusy(true);
    setError(null);
    try {
      const bearer = await token();
      if (bearer === null) return fail('unavailable');
      const made = await makeGroup(bearer, newGroup.name.trim());
      if (!made.ok) return fail(made.reason);
      setGroups((current) => [...(current ?? []), made.value]);
      const imported = await importRoster(bearer, made.value.id, pastedRoster(newGroup.people));
      if (!imported.ok) {
        // The group is made, and stays listed with nobody on it; what was pasted stays to fix.
        fail(imported.reason);
        return;
      }
      setNewGroup(NO_GROUP);
      await choose(made.value.id);
    } finally {
      setBusy(false);
    }
  };

  const pickFile = async () => {
    const result = await DocumentPicker.getDocumentAsync({
      type: ['text/csv', 'text/comma-separated-values', 'text/plain'],
      copyToCacheDirectory: true,
    });
    const asset = result.canceled ? undefined : result.assets[0];
    if (asset === undefined) return;
    const text = await new File(asset.uri).text();
    setNewGroup((current) => ({
      name: current.name.trim() === '' ? asset.name.replace(/\.csv$/i, '') : current.name,
      people: text,
    }));
  };

  const send = async () => {
    if (target === null || groupId === null) return;
    setBusy(true);
    setError(null);
    try {
      const bearer = await token();
      if (bearer === null) return fail('unavailable');
      const result = await sendInvitations(bearer, groupId, {
        job_id: target.jobId,
        kind: target.kind,
        ...(target.linkId === undefined ? {} : { link_id: target.linkId }),
        member_ids: (members ?? []).filter((it) => chosen.has(it.id)).map((it) => it.id),
      });
      if (!result.ok) return fail(result.reason);
      setLatest((current) => ({
        ...current,
        ...latestInvitations(result.value, target.jobId, target.kind),
      }));
      setSent(true);
    } finally {
      setBusy(false);
    }
  };

  return {
    start,
    sheet: {
      visible,
      groups,
      groupId,
      onChooseGroup: (id) => void choose(id),
      people:
        members?.map((it) => {
          const last = latest[it.id];
          return {
            id: it.id,
            name: it.name,
            email: it.email,
            ...(last === undefined
              ? {}
              : {
                  status: statusWords(last),
                  failed: ['failed', 'bounced', 'complained'].includes(last.status),
                }),
          };
        }) ?? null,
      chosen,
      onChosenChange: setChosen,
      making,
      onStartMaking: () => {
        asked.current = null;
        setMaking(true);
        setError(null);
      },
      newGroup,
      onNewGroupChange: setNewGroup,
      onPickFile: () => void pickFile(),
      onMake: () => void make(),
      busy,
      error,
      sent,
      onSend: () => void send(),
      onDismiss: () => setVisible(false),
    },
  };
}
