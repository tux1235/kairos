import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { instantToZoned } from '@kairos/core';
import {
  MIGRATIONS_DIR,
  listMigrations,
  seedCalendars,
  seedEvents,
  seedUser,
} from '../src/index.js';

const migrations = listMigrations();

function read(name: string): string {
  return readFileSync(join(MIGRATIONS_DIR, name), 'utf8');
}

describe('migration hygiene (SSD §7.3)', () => {
  it('has at least the initial migration', () => {
    expect(migrations.length).toBeGreaterThan(0);
  });

  it('numbers every migration with a unique, zero-padded, gapless sequence', () => {
    const numbers = migrations.map((name) => {
      const match = /^(\d{4})_[a-z0-9_]+\.sql$/.exec(name);
      expect(match, `bad migration filename: ${name}`).not.toBeNull();
      return Number(match![1]);
    });
    expect(numbers).toEqual(numbers.map((_, index) => index + 1));
  });

  it.each(migrations)('%s contains no destructive statements', (name) => {
    // Additive-only within a phase. Destructive changes batch to a phase boundary and are
    // signed off by all three developers — this test is the enforcement, not a convention.
    // A function's `$$` body runs when it is called, not when the migration applies (0012's
    // `delete_mirrored_event` deletes one row it is asked to), so only the statements outside
    // one are the migration's own.
    const sql = read(name)
      .split('\n')
      .filter((line) => !line.trim().startsWith('--'))
      .join('\n')
      .replace(/\$\$[\s\S]*?\$\$/g, '$$$$')
      .toLowerCase();

    const destructive = [
      /\bdrop\s+table\b/,
      /\bdrop\s+column\b/,
      /\bdrop\s+database\b/,
      /\btruncate\b/,
      /\bdelete\s+from\b/,
      /\balter\s+\w+\s+\w+\s+rename\b/,
    ];
    for (const pattern of destructive) {
      expect(sql, `${name} matches ${pattern}`).not.toMatch(pattern);
    }
  });

  it('stores instants as timestamptz, never a naive timestamp (SSD §6.4)', () => {
    for (const name of migrations) {
      const sql = read(name);
      // `timestamp` without a time zone silently discards the offset — the exact bug NFR-3 exists
      // to prevent. Match the type keyword only when not followed by `tz`.
      expect(sql, name).not.toMatch(/\btimestamp\b(?!tz)/i);
    }
  });

  it('pairs every stored instant with the IANA zone the event was authored in', () => {
    const initial = read('0001_init.sql');
    expect(initial).toMatch(/start_utc\s+timestamptz/);
    expect(initial).toMatch(/end_utc\s+timestamptz/);
    expect(initial).toMatch(/\btz\s+text not null/);
  });
});

describe('row level security (SSD §12.2)', () => {
  // The six tables 0001 created. group/resource/schedule_job/etc. arrive with the phases that
  // use them (P4/P5/P6) and bring their own RLS policies at that point — not this list.
  const p0Tables = [
    'app_user',
    'account_connection',
    'calendar',
    'event',
    'event_exception',
    'participant',
  ];

  const rls = read('0002_rls_policies.sql').toLowerCase();

  it.each(p0Tables)('enables row level security on %s', (table) => {
    expect(rls).toMatch(new RegExp(`alter table ${table} enable row level security`));
  });

  it.each(p0Tables)('defines at least one policy on %s', (table) => {
    expect(rls).toMatch(new RegExp(`create policy \\w+ on ${table}\\b`));
  });
});

describe('participant column-level restriction (SSD §12.2, closes the 0002 gap)', () => {
  // RLS `using`/`with check` can only restrict which rows a caller touches, not which columns —
  // 0002's own policy comment promises a non-organiser "may only ever change their own
  // rsvp_status", which the row-level check alone cannot enforce. There is no Postgres to execute
  // this trigger against in this suite (see 0002's own review, done by reading), so this asserts
  // the same way the RLS tests above do: the SQL text says what it must.
  const trigger = read('0003_participant_rsvp_trigger.sql').toLowerCase();

  it('adds a before-update trigger on participant', () => {
    expect(trigger).toMatch(/create trigger \w+\s+before update on participant/);
  });

  it("lets the organiser's branch through unrestricted", () => {
    expect(trigger).toMatch(
      /where event\.id = old\.event_id and calendar\.owner_id = auth\.uid\(\)/,
    );
    expect(trigger).toMatch(/then\s+return new;/);
  });

  it('rejects a self-update that touches anything but rsvp_status', () => {
    for (const column of ['event_id', 'user_id', 'email', 'role']) {
      expect(trigger).toMatch(new RegExp(`new\\.${column} is distinct from old\\.${column}`));
    }
    expect(trigger).not.toMatch(/new\.rsvp_status is distinct from old\.rsvp_status/);
    expect(trigger).toMatch(/raise exception/);
  });
});

describe('development seed', () => {
  it('belongs to one user and references only real calendars', () => {
    const calendarIds = new Set(seedCalendars.map((calendar) => calendar.id));
    expect(seedCalendars.every((calendar) => calendar.owner_id === seedUser.id)).toBe(true);
    expect(seedEvents.every((event) => calendarIds.has(event.calendar_id))).toBe(true);
  });

  it('stores every instant as a UTC string with an explicit Z', () => {
    for (const event of seedEvents) {
      expect(event.start_utc, event.id).toMatch(/Z$/);
      expect(event.end_utc, event.id).toMatch(/Z$/);
      expect(new Date(event.end_utc).getTime()).toBeGreaterThanOrEqual(
        new Date(event.start_utc).getTime(),
      );
    }
  });

  it('includes the awkward cases Dev A must build against from day one', () => {
    expect(seedEvents.some((event) => event.all_day)).toBe(true);
    expect(seedEvents.some((event) => event.rrule !== null)).toBe(true);
    expect(seedEvents.some((event) => event.tz !== seedUser.home_tz)).toBe(true);
    // An event spanning a DST transition: wall-clock duration and real duration disagree.
    const dstCrossing = seedEvents.find((event) => event.id.endsWith('204'));
    const realMs =
      new Date(dstCrossing!.end_utc).getTime() - new Date(dstCrossing!.start_utc).getTime();
    expect(realMs).toBe(4 * 3_600_000);
  });

  it('anchors every all-day event to local midnight in its own zone', () => {
    // Cross-package check: the seed (Dev B) is verified with the time layer (Dev C). An all-day
    // event stored at 00:00Z instead of local midnight is off by the zone offset — it lands on
    // the wrong day for every user east or west of UTC.
    for (const event of seedEvents.filter((candidate) => candidate.all_day)) {
      const start = instantToZoned(new Date(event.start_utc).getTime(), event.tz);
      const end = instantToZoned(new Date(event.end_utc).getTime(), event.tz);
      expect({ hour: start.hour, minute: start.minute }, event.id).toEqual({ hour: 0, minute: 0 });
      expect({ hour: end.hour, minute: end.minute }, event.id).toEqual({ hour: 0, minute: 0 });
    }
  });
});

describe('whether the signed-in account has a password (0004)', () => {
  // Settings says `Change password` rather than `Set password` when there already is one, and the
  // only place that fact lives is `auth.users.encrypted_password`, which no client may read. The
  // function answers one boolean about the caller alone. Asserted on the text, like 0002 and 0003.
  const fn = read('0004_has_password.sql').toLowerCase();

  it('answers a boolean, and nothing else', () => {
    expect(fn).toMatch(/create function public\.has_password\(\)\s+returns boolean/);
    expect(fn).toMatch(/coalesce\(encrypted_password, ''\) <> ''/);
  });

  it('answers only about the caller', () => {
    expect(fn).toMatch(/where id = auth\.uid\(\)/);
  });

  it('reads auth.users as its owner, with the search path pinned', () => {
    // `security definer` is what lets it see `auth.users`; an unpinned search path would let a
    // caller's own schema shadow what the function resolves.
    expect(fn).toMatch(/security definer/);
    expect(fn).toMatch(/set search_path = ''/);
    expect(fn).toMatch(/from auth\.users/);
  });

  it('is callable by a signed-in user and by nobody else', () => {
    expect(fn).toMatch(/revoke execute on function public\.has_password\(\) from public, anon/);
    expect(fn).toMatch(/grant execute on function public\.has_password\(\) to authenticated/);
  });
});

describe('reminders and overrides on the event row (0005, ADR-008)', () => {
  const sql = read('0005_reminders_and_overrides.sql').toLowerCase();

  it('adds alerts and alarm to event, additive and unchanged for existing rows', () => {
    expect(sql).toMatch(
      /alter table event\s+add column alerts integer\[\] not null default '\{\}'/,
    );
    expect(sql).toMatch(/add column alarm\s+boolean\s+not null default false/);
  });

  it('rejects a null inside alerts, not just a null array', () => {
    // `not null` alone still allows the array {NULL} — a null element, which neither the
    // contract's `items: { type: integer }` nor the client's `startMs - minutes` can use.
    // array_position uses IS NOT DISTINCT FROM, so it can find a null element other array
    // functions would just return null for.
    expect(sql).toMatch(/add constraint event_alerts_no_nulls/);
    expect(sql).toMatch(/array_position\(alerts, null\) is null/);
  });

  it('constrains event_exception to cancelled xor override_payload, never both or neither', () => {
    expect(sql).toMatch(/add constraint event_exception_cancelled_xor_override/);
    expect(sql).toMatch(/cancelled and override_payload is null/);
    expect(sql).toMatch(/not cancelled/);
    expect(sql).toMatch(/override_payload is not null/);
  });

  it("rejects an override that isn't a real object — the json null literal or {}", () => {
    // "not null" alone accepts the jsonb values `null` and `{}`, both a non-cancelled row with
    // nothing in it — exactly what "never neither" rules out. jsonb_typeof is a strict function,
    // so on a genuinely null payload it returns null too, and Postgres treats a check that
    // evaluates to null as satisfied rather than violated — which is why the null guard above has
    // to stay alongside this rather than replace it.
    expect(sql).toMatch(/jsonb_typeof\(override_payload\) = 'object'/);
    expect(sql).toMatch(/override_payload <> '\{\}'::jsonb/);
  });
});

describe('event identity, colour and tags (0006, ADR-009/ADR-010)', () => {
  const sql = read('0006_event_uid_colour_tags.sql').toLowerCase();

  it('adds a nullable uid, additive and unchanged for existing rows', () => {
    expect(sql).toMatch(/alter table event\s+add column uid\s+text,/);
  });

  it('adds colour with the same hex check calendar.colour already has', () => {
    expect(sql).toMatch(/add column colour text check \(colour ~ '\^#\[0-9a-fa-f\]\{6\}\$'\)/);
    // Nullable — no "not null" beside it, unlike calendar.colour's own not-null default.
    expect(sql).not.toMatch(/colour text not null/);
  });

  it('adds tags, not null, empty by default — not a tag table (ADR-010 decision 2)', () => {
    expect(sql).toMatch(/add column tags\s+text\[\] not null default '\{\}'/);
  });

  it('rejects a null or empty-string element inside tags, not just a null array', () => {
    // Mirrors 0005's event_alerts_no_nulls technique, plus a second check for the empty-string
    // case ADR-010 also refuses ("the server refuses only a null or empty tag") that a plain
    // not-null array constraint would still let through.
    expect(sql).toMatch(/add constraint event_tags_no_null_or_empty/);
    expect(sql).toMatch(/array_position\(tags, null\) is null/);
    expect(sql).toMatch(/array_position\(tags, ''\) is null/);
  });
});

describe('Google connection addressing and sync state (0007, #157)', () => {
  const sql = read('0007_google_connection.sql').toLowerCase();

  it('adds a nullable provider_calendar_id, sync_token and pushed_at to calendar', () => {
    expect(sql).toMatch(/alter table calendar\s+add column provider_calendar_id text,/);
    expect(sql).toMatch(/add column sync_token\s+text,/);
    expect(sql).toMatch(/add column pushed_at\s+timestamptz;/);
  });

  it('adds a before-update trigger that keeps event.updated_at current', () => {
    expect(sql).toMatch(/create or replace function set_updated_at\(\)/);
    expect(sql).toMatch(/new\.updated_at = now\(\);/);
    expect(sql).toMatch(/create trigger event_set_updated_at\s+before update on event/);
  });

  it('adds a nullable provider_event_id to event, distinct from uid', () => {
    expect(sql).toMatch(/alter table event\s+add column provider_event_id text;/);
  });

  it('uniquely indexes provider_calendar_id per connection, only when set', () => {
    expect(sql).toMatch(/create unique index calendar_provider_calendar_id_idx/);
    expect(sql).toMatch(/on calendar \(account_connection_id, provider_calendar_id\)/);
    expect(sql).toMatch(/where provider_calendar_id is not null/);
  });

  it('uniquely indexes provider_event_id per calendar, only when set', () => {
    expect(sql).toMatch(/create unique index event_provider_event_id_idx/);
    expect(sql).toMatch(/on event \(calendar_id, provider_event_id\)/);
    expect(sql).toMatch(/where provider_event_id is not null/);
  });
});

describe('Google account identity (0008, #211)', () => {
  const sql = read('0008_google_account_identity.sql').toLowerCase();

  it('adds a nullable account_email to account_connection', () => {
    expect(sql).toMatch(/alter table account_connection\s+add column account_email text;/);
  });

  it("replaces the per-provider uniqueness with one scoped to the account's own address", () => {
    expect(sql).toMatch(
      /alter table account_connection\s+drop constraint account_connection_user_id_provider_key;/,
    );
    expect(sql).toMatch(/add constraint account_connection_user_provider_email_key/);
    expect(sql).toMatch(/unique \(user_id, provider, account_email\)/);
  });
});

describe('sync_conflict (0009, #210/ADR-012)', () => {
  const sql = read('0009_sync_conflict.sql').toLowerCase();

  it('creates one row per provider win, scoped to an event and a connection', () => {
    expect(sql).toMatch(/create table sync_conflict/);
    expect(sql).toMatch(/event_id\s+uuid not null references event \(id\) on delete cascade/);
    expect(sql).toMatch(
      /account_connection_id\s+uuid not null references account_connection \(id\) on delete cascade/,
    );
    expect(sql).toMatch(/occurred_at\s+timestamptz not null default now\(\)/);
  });

  it("only ever writes 'provider_won' today, though the column could widen later", () => {
    expect(sql).toMatch(/reason\s+text not null default 'provider_won'/);
    expect(sql).toMatch(/check \(reason in \('provider_won'\)\)/);
  });

  it('enables row level security, scoped through event -> calendar like event_exception', () => {
    expect(sql).toMatch(/alter table sync_conflict enable row level security/);
    expect(sql).toMatch(/create policy \w+ on sync_conflict/);
    expect(sql).toMatch(
      /where event\.id = sync_conflict\.event_id and calendar\.owner_id = auth\.uid\(\)/,
    );
  });
});

describe('event_exception provider addressing and push tracking (0010, #205)', () => {
  const sql = read('0010_event_exception_sync.sql').toLowerCase();

  it('adds a nullable provider_event_id and etag to event_exception', () => {
    expect(sql).toMatch(/alter table event_exception\s+add column provider_event_id text,/);
    expect(sql).toMatch(/add column etag\s+text,/);
  });

  it('adds updated_at, filled for existing rows, kept current by 0007s trigger function', () => {
    expect(sql).toMatch(/add column updated_at\s+timestamptz not null default now\(\);/);
    expect(sql).toMatch(
      /create trigger event_exception_set_updated_at\s+before update on event_exception/,
    );
    expect(sql).toMatch(/execute function set_updated_at\(\);/);
    // Reuses 0007's function rather than redefining it.
    expect(sql).not.toMatch(/create or replace function/);
  });

  it('uniquely indexes provider_event_id per series, only when set', () => {
    expect(sql).toMatch(/create unique index event_exception_provider_event_id_idx/);
    expect(sql).toMatch(/on event_exception \(event_id, provider_event_id\)/);
    expect(sql).toMatch(/where provider_event_id is not null/);
  });
});

describe('ICS feed subscription (0011, #160)', () => {
  const sql = read('0011_ics_feed_subscription.sql').toLowerCase();

  it("widens calendar.source to 'ics', keeping every existing value", () => {
    expect(sql).toMatch(/drop constraint calendar_source_check;/);
    expect(sql).toMatch(/check \(source in \('local', 'google', 'microsoft', 'caldav', 'ics'\)\)/);
  });

  it('adds the feed URL and its conditional-GET and failure state, all nullable', () => {
    expect(sql).toMatch(/add column feed_url\s+text,/);
    expect(sql).toMatch(/add column feed_etag\s+text,/);
    expect(sql).toMatch(/add column feed_last_modified text,/);
    expect(sql).toMatch(/add column feed_refreshed_at\s+timestamptz,/);
    expect(sql).toMatch(/add column feed_error\s+text;/);
  });

  it('has a URL exactly when the calendar is a feed', () => {
    expect(sql).toMatch(/check \(\(source = 'ics'\) = \(feed_url is not null\)\)/);
  });
});

describe('provider tombstones and proposed times (0012, #285 and #161)', () => {
  const sql = read('0012_provider_tombstone_and_counter.sql').toLowerCase();

  it('keeps one tombstone per deleted mirrored event or reverted occurrence, per calendar', () => {
    expect(sql).toMatch(/create table provider_tombstone/);
    expect(sql).toMatch(/calendar_id\s+uuid not null references calendar \(id\) on delete cascade/);
    expect(sql).toMatch(/provider_event_id text not null/);
    expect(sql).toMatch(/check \(\(event_id is null\) = \(recurrence_id is null\)\)/);
  });

  it('enables row level security, scoped through calendar', () => {
    expect(sql).toMatch(/alter table provider_tombstone enable row level security/);
    expect(sql).toMatch(/create policy provider_tombstone_all_via_calendar on provider_tombstone/);
    expect(sql).toMatch(/calendar\.owner_id = auth\.uid\(\)/);
  });

  it('writes a tombstone after a delete on event and on event_exception', () => {
    expect(sql).toMatch(/create trigger event_record_tombstone\s+after delete on event\b/);
    expect(sql).toMatch(
      /create trigger event_exception_record_tombstone\s+after delete on event_exception/,
    );
  });

  it("skips the sync's own deletes and a calendar's cascade", () => {
    expect(sql.match(/current_setting\('kairos\.mirrored_delete', true\)/g)).toHaveLength(2);
    expect(sql).toMatch(/calendar\.account_connection_id is not null/);
    expect(sql.match(/set_config\('kairos\.mirrored_delete', 'on', true\)/g)).toHaveLength(2);
  });

  it('pins the search path of the security definer triggers, and keeps the deletes invoker', () => {
    expect(sql.match(/security definer set search_path = public/g)).toHaveLength(2);
    expect(sql.match(/security invoker set search_path = public/g)).toHaveLength(2);
  });

  it('lets only a signed-in user or the service role call the sync deletes', () => {
    expect(sql).toMatch(
      /revoke execute on function delete_mirrored_event\(uuid\) from public, anon/,
    );
    expect(sql).toMatch(
      /grant execute on function delete_mirrored_event\(uuid\) to authenticated, service_role/,
    );
  });

  it('adds a proposed new time to participant, both instants or neither, end after start', () => {
    expect(sql).toMatch(/add column proposed_start_utc timestamptz,/);
    expect(sql).toMatch(/add column proposed_end_utc\s+timestamptz;/);
    expect(sql).toMatch(/\(proposed_start_utc is null\) = \(proposed_end_utc is null\)/);
    expect(sql).toMatch(/proposed_end_utc > proposed_start_utc/);
  });
});

describe('schedule jobs and their solutions (0013, #360)', () => {
  const sql = read('0013_schedule_job.sql').toLowerCase();

  it("creates schedule_job with the solver contract's five statuses, queued by default", () => {
    expect(sql).toMatch(/create table schedule_job \(/);
    expect(sql).toMatch(/status\s+text not null default 'queued'/);
    expect(sql).toMatch(
      /check \(status in \('queued', 'running', 'succeeded', 'infeasible', 'failed'\)\)/,
    );
    expect(sql).toMatch(/spec\s+jsonb not null/);
  });

  it('owns a job by its creator, defaulting to the caller', () => {
    expect(sql).toMatch(
      /created_by\s+uuid not null default auth\.uid\(\) references app_user \(id\) on delete cascade/,
    );
  });

  it('ranks solutions from 1, one per rank per job, gone with their job', () => {
    expect(sql).toMatch(/create table schedule_solution \(/);
    expect(sql).toMatch(/job_id\s+uuid not null references schedule_job \(id\) on delete cascade/);
    expect(sql).toMatch(/check \(rank >= 1\)/);
    expect(sql).toMatch(/unique \(job_id, rank\)/);
  });

  it('lets a caller read and queue only their own jobs, and write nothing else', () => {
    expect(sql).toMatch(/alter table schedule_job enable row level security/);
    expect(sql).toMatch(/alter table schedule_solution enable row level security/);
    expect(sql).toMatch(
      /create policy schedule_job_insert_own on schedule_job\s+for insert with check \(created_by = auth\.uid\(\) and status = 'queued'\)/,
    );
    expect(sql).not.toMatch(/for (update|delete|all)/);
    expect(sql).toMatch(/schedule_job\.created_by = auth\.uid\(\)/);
  });
});

describe('groups, their rosters and their rooms (0014, #360)', () => {
  const sql = read('0014_group_membership_resource.sql').toLowerCase();

  it('names the group table app_group, owned by its creator', () => {
    expect(sql).toMatch(/create table app_group \(/);
    expect(sql).toMatch(
      /created_by\s+uuid not null default auth\.uid\(\) references app_user \(id\) on delete cascade/,
    );
  });

  it('lets a rostered person have no account, and one address per group', () => {
    expect(sql).toMatch(/user_id\s+uuid references app_user \(id\) on delete set null/);
    expect(sql).toMatch(/email\s+text check \(email = lower\(email\)\)/);
    expect(sql).toMatch(/unique \(group_id, email\)/);
    expect(sql).toMatch(/attributes\s+jsonb not null default '\{\}'::jsonb/);
  });

  it('gives a resource a class and at least one seat', () => {
    expect(sql).toMatch(/create table resource \(/);
    expect(sql).toMatch(/class\s+text not null/);
    expect(sql).toMatch(/capacity\s+integer not null check \(capacity >= 1\)/);
  });

  it.each(['app_group', 'membership', 'resource'])(
    'enables row level security on %s, scoped to the group creator',
    (table) => {
      expect(sql).toMatch(new RegExp(`alter table ${table} enable row level security`));
      expect(sql).toMatch(new RegExp(`create policy \\w+ on ${table}\\b`));
    },
  );

  it('scopes members and resources through their group, both reading and writing', () => {
    expect(
      sql.match(
        /app_group\.id = (membership|resource)\.group_id and app_group\.created_by = auth\.uid\(\)/g,
      ),
    ).toHaveLength(4);
  });
});

describe('tasks (0015, #455, ADR-022)', () => {
  const sql = read('0015_task.sql').toLowerCase();

  it('owns a task by its user, defaulting to the caller, with a non-blank title', () => {
    expect(sql).toMatch(/create table task \(/);
    expect(sql).toMatch(
      /owner_id\s+uuid not null default auth\.uid\(\) references app_user \(id\) on delete cascade/,
    );
    expect(sql).toMatch(/title\s+text not null check \(length\(trim\(title\)\) > 0\)/);
    expect(sql).toMatch(/completed_at\s+timestamptz,/);
  });

  it('pairs a due instant with its zone, and an all-day due needs one (ADR-008)', () => {
    expect(sql).toMatch(/due_utc\s+timestamptz,/);
    expect(sql).toMatch(/check \(\(due_utc is null\) = \(due_tz is null\)\)/);
    expect(sql).toMatch(/check \(not due_all_day or due_utc is not null\)/);
  });

  it('links a task to one occurrence, never with a due of its own', () => {
    expect(sql).toMatch(/event_id\s+uuid references event \(id\) on delete set null/);
    expect(sql).toMatch(/check \(\(event_id is null\) = \(occurrence_start_utc is null\)\)/);
    expect(sql).toMatch(/check \(event_id is null or due_utc is null\)/);
  });

  it('lets the owner write only their own tasks, linked only to their own events', () => {
    expect(sql).toMatch(/alter table task enable row level security/);
    expect(sql).toMatch(
      /create policy task_all_own on task\s+for all\s+using \(owner_id = auth\.uid\(\)\)/,
    );
    expect(sql).toMatch(/where event\.id = task\.event_id and calendar\.owner_id = auth\.uid\(\)/);
  });

  it('keeps a task, standalone, when its event or its occurrence goes', () => {
    expect(sql).toMatch(/create trigger event_release_tasks\s+before delete on event\b/);
    expect(sql).toMatch(
      /create trigger event_exception_release_tasks\s+after insert or update of cancelled on event_exception\s+for each row\s+when \(new\.cancelled\)/,
    );
    // The due is the moved start when an override moved the occurrence.
    expect(sql.match(/->> 'start_utc'\)::timestamptz/g)).toHaveLength(2);
    expect(sql.match(/event_id = null,\s+occurrence_start_utc = null/g)).toHaveLength(2);
  });

  it("follows a non-repeating event's move, so its key stays the event's start", () => {
    expect(sql).toMatch(
      /create trigger event_tasks_follow_move\s+after update of start_utc on event/,
    );
    expect(sql).toMatch(/when \(old\.rrule is null and new\.rrule is null/);
  });

  it('pins the search path of every security definer trigger', () => {
    expect(sql.match(/security definer set search_path = public/g)).toHaveLength(3);
  });

  it('replicates through its own stream, scoped to the owner like RLS', () => {
    const streams = readFileSync(
      join(MIGRATIONS_DIR, '../../../infra/powersync/sync-streams.yaml'),
      'utf8',
    );
    expect(streams).toMatch(
      /owned_task:\s+auto_subscribe: true\s+query: SELECT \* FROM task WHERE owner_id = auth\.user_id\(\)/,
    );
  });
});

describe('an owner on the rows that hang off an event (0016, #494)', () => {
  const sql = read('0016_child_owner.sql').toLowerCase();
  const children = ['event_exception', 'participant', 'sync_conflict'];

  it.each(children)('gives %s a required owner, backfilled from its event’s calendar', (table) => {
    expect(sql).toMatch(
      new RegExp(
        String.raw`alter table ${table}\s+add column owner_id uuid references app_user \(id\) on delete cascade`,
      ),
    );
    expect(sql).toMatch(
      new RegExp(String.raw`update ${table}\s+set owner_id = calendar\.owner_id`),
    );
    expect(sql).toMatch(new RegExp(`alter table ${table} alter column owner_id set not null`));
  });

  it.each(children)('derives %s’s owner on every write, so a writer cannot choose it', (table) => {
    expect(sql).toMatch(
      new RegExp(
        String.raw`create trigger ${table}_set_owner\s+before insert or update on ${table}\s+for each row execute function set_owner_from_event\(\)`,
      ),
    );
  });

  it('pins the search path of the security definer trigger', () => {
    expect(sql.match(/security definer set search_path = public/g)).toHaveLength(1);
  });

  it('replicates the three by owner, with no subquery that grows with the caller’s events', () => {
    const streams = readFileSync(
      join(MIGRATIONS_DIR, '../../../infra/powersync/sync-streams.yaml'),
      'utf8',
    );
    for (const table of children) {
      expect(streams).toContain(`SELECT * FROM ${table} WHERE owner_id = auth.user_id()`);
    }
    // Only the event query keeps a subquery, and it returns calendars.
    expect(streams.match(/IN \(/g)).toHaveLength(1);
    expect(streams).not.toMatch(/SELECT event\.id FROM event/);
  });
});

describe('published schedules (0017, #456)', () => {
  const sql = read('0017_published_schedule.sql')
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .toLowerCase();

  it('keeps one row per version of a job, with its solution, token and names', () => {
    expect(sql).toMatch(/create table published_schedule \(/);
    expect(sql).toMatch(/job_id\s+uuid not null references schedule_job \(id\) on delete cascade/);
    expect(sql).toMatch(
      /solution_id\s+uuid not null references schedule_solution \(id\) on delete cascade/,
    );
    expect(sql).toMatch(/version\s+integer not null check \(version >= 1\)/);
    expect(sql).toMatch(/unique \(job_id, version\)/);
    expect(sql).toMatch(/ics_feed_token\s+text not null/);
    expect(sql).toMatch(/names\s+jsonb not null/);
    expect(sql).toMatch(/revoked_at\s+timestamptz,/);
  });

  it('lets a caller read their own jobs’ versions, and write none directly', () => {
    expect(sql).toMatch(/alter table published_schedule enable row level security/);
    expect(sql).toMatch(/create policy published_schedule_select_via_job on published_schedule/);
    const policies = sql.match(/create policy[^;]*;/g)!;
    expect(policies).toHaveLength(1);
    expect(policies[0]).toMatch(/for select/);
  });

  it('publishes and revokes only the caller’s own job, and only signed in', () => {
    const publish = /create function publish_schedule[\s\S]*?\$\$;/.exec(sql)![0];
    const revoke = /create function revoke_schedule_feed[\s\S]*?\$\$;/.exec(sql)![0];
    expect(publish.match(/created_by = auth\.uid\(\)/g)).toHaveLength(2);
    expect(publish).toMatch(/for update/);
    expect(revoke).toMatch(/created_by = auth\.uid\(\)/);
    expect(sql).toMatch(
      /revoke execute on function publish_schedule\(uuid, integer, jsonb\) from public, anon/,
    );
    expect(sql).toMatch(
      /revoke execute on function revoke_schedule_feed\(uuid\) from public, anon/,
    );
  });

  it('serves a feed signed out, only by a live token', () => {
    const feed = /create function published_feed[\s\S]*?\$\$;/.exec(sql)![0];
    expect(feed).toMatch(/published_schedule\.ics_feed_token = feed_token/);
    expect(feed).toMatch(/published_schedule\.revoked_at is null/);
    expect(sql).toMatch(
      /grant execute on function published_feed\(text, integer\) to anon, authenticated/,
    );
  });

  it('pins the search path of every security definer function', () => {
    expect(sql.match(/security definer/g)).toHaveLength(3);
    expect(sql.match(/security definer set search_path = public/g)).toHaveLength(3);
  });
});

describe('availability links (0018, #457)', () => {
  const sql = read('0018_availability_link.sql')
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .toLowerCase();

  it('keeps the SSD’s response columns, with no email anywhere (NFR-5)', () => {
    expect(sql).toMatch(/create table availability_response \(/);
    for (const column of [
      'job_id',
      'respondent_token',
      'respondent_label',
      'slots',
      'expires_at',
    ]) {
      expect(sql).toMatch(new RegExp(`\\s${column}\\s+(uuid|text|timestamptz) not null`));
    }
    expect(sql).toMatch(/respondent_token\s+text not null unique/);
    expect(sql).not.toMatch(/email/);
  });

  it('lets an owner read their jobs’ links and responses, and write neither directly', () => {
    expect(sql).toMatch(/alter table availability_link enable row level security/);
    expect(sql).toMatch(/alter table availability_response enable row level security/);
    const policies = sql.match(/create policy[^;]*;/g)!;
    expect(policies).toHaveLength(2);
    for (const policy of policies) {
      expect(policy).toMatch(/for select/);
      expect(policy).toMatch(/schedule_job\.created_by = auth\.uid\(\)/);
    }
  });

  it('makes a link only for the caller’s own job, and only signed in', () => {
    const create = /create function create_availability_link[\s\S]*?\$\$;/.exec(sql)![0];
    expect(create).toMatch(/created_by = auth\.uid\(\)/);
    expect(sql).toMatch(
      /revoke execute on function create_availability_link\(uuid, text, text, text, timestamptz\)\s+from public, anon/,
    );
  });

  it('takes an answer signed out only on a live link, and reads one only by its token', () => {
    const submit = /create function submit_availability_response[\s\S]*?\$\$;/.exec(sql)![0];
    expect(submit).toMatch(/expires_at > now\(\)/);
    const read = /create function availability_response_by_token[\s\S]*?\$\$;/.exec(sql)![0];
    expect(read).toMatch(/respondent_token = respondent/);
    expect(read).toMatch(/expires_at > now\(\)/);
    expect(sql).toMatch(/grant execute on function availability_link_by_token\(text\) to anon/);
  });

  it('lets only the service role sweep expired responses', () => {
    expect(sql).toMatch(
      /revoke execute on function delete_expired_availability\(\) from public, anon, authenticated/,
    );
  });

  it('pins the search path of every security definer function', () => {
    expect(sql.match(/security definer/g)).toHaveLength(6);
    expect(sql.match(/security definer set search_path = public/g)).toHaveLength(6);
  });
});

describe('sharing free/busy (0019, #458)', () => {
  const sql = read('0019_free_busy_share.sql')
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .toLowerCase();

  it('keeps one consent per user and job, revocable by its user', () => {
    expect(sql).toMatch(/create table free_busy_share \(/);
    expect(sql).toMatch(/unique \(job_id, user_id\)/);
    expect(sql).toMatch(
      /create policy free_busy_share_delete_own on free_busy_share\s+for delete using \(user_id = auth\.uid\(\)\)/,
    );
  });

  it('leaves event and calendar RLS alone', () => {
    expect(sql).not.toMatch(/policy[^;]*on (event|calendar)\b/);
    expect(sql).not.toMatch(/alter table (event|calendar)\b/);
  });

  it('gives the owner only the times of a sharer’s non-overlay events', () => {
    const read = /create function shared_busy_events[\s\S]*?\$\$;/.exec(sql)![0];
    expect(read).toMatch(/schedule_job\.created_by = auth\.uid\(\)/);
    expect(read).toMatch(/calendar\.source <> 'ics'/);
    for (const column of ['title', 'location', 'notes', 'event.url', 'geo', 'calendar.name']) {
      expect(read).not.toContain(column);
    }
  });

  it('runs every function signed in only, with its search path pinned', () => {
    for (const fn of [
      'share_free_busy\\(text\\)',
      'free_busy_shared_at\\(text\\)',
      'unshare_free_busy\\(text\\)',
      'shared_busy_events\\(uuid\\)',
    ]) {
      expect(sql).toMatch(new RegExp(`revoke execute on function ${fn} from public, anon`));
    }
    expect(sql.match(/security definer/g)).toHaveLength(4);
    expect(sql.match(/security definer set search_path = public/g)).toHaveLength(4);
  });
});

describe('task groups (0020, #537, ADR-028)', () => {
  const sql = read('0020_task_group.sql')
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .toLowerCase();

  it('owns a group by its user, with a non-blank name and a position', () => {
    expect(sql).toMatch(/create table task_group \(/);
    expect(sql).toMatch(
      /owner_id\s+uuid not null default auth\.uid\(\) references app_user \(id\) on delete cascade/,
    );
    expect(sql).toMatch(/name\s+text not null check \(length\(trim\(name\)\) > 0\)/);
    expect(sql).toMatch(/position\s+integer not null default 0/);
  });

  it('keeps a group’s tasks when the group is deleted', () => {
    expect(sql).toMatch(
      /alter table task\s+add column group_id uuid references task_group \(id\) on delete set null/,
    );
  });

  it('lets the owner write only their own groups, and file a task only into one', () => {
    expect(sql).toMatch(/alter table task_group enable row level security/);
    expect(sql).toMatch(
      /create policy task_group_all_own on task_group\s+for all\s+using \(owner_id = auth\.uid\(\)\)\s+with check \(owner_id = auth\.uid\(\)\)/,
    );
    const restrictive = sql.match(
      /create policy task_\w+_own_group on task\s+as restrictive[^;]*;/g,
    )!;
    expect(restrictive).toHaveLength(2);
    for (const policy of restrictive) {
      expect(policy).toMatch(/group_id is null/);
      expect(policy).toMatch(/task_group\.owner_id = auth\.uid\(\)/);
    }
    expect(sql).not.toMatch(/policy task_all_own/);
  });

  it('replicates through its own stream, scoped to the owner like RLS', () => {
    const streams = readFileSync(
      join(MIGRATIONS_DIR, '../../../infra/powersync/sync-streams.yaml'),
      'utf8',
    );
    expect(streams).toMatch(
      /owned_task_group:\s+auto_subscribe: true\s+query: SELECT \* FROM task_group WHERE owner_id = auth\.user_id\(\)/,
    );
  });
});

describe('draft, re-solvable schedule jobs (0021, #469)', () => {
  const sql = read('0021_schedule_job_draft.sql')
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .toLowerCase();

  it('lets a job be a draft, inserted as one by its owner', () => {
    expect(sql).toMatch(
      /check \(status in \('draft', 'queued', 'running', 'succeeded', 'infeasible', 'failed'\)\)/,
    );
    expect(sql).toMatch(
      /alter policy schedule_job_insert_own on schedule_job\s+with check \(created_by = auth\.uid\(\) and status in \('draft', 'queued'\) and revision = 1\)/,
    );
  });

  it('keeps every revision’s solutions, ranked within their revision', () => {
    expect(sql).toMatch(
      /alter table schedule_job\s+add column revision integer not null default 1/,
    );
    expect(sql).toMatch(
      /alter table schedule_solution\s+add column revision integer not null default 1/,
    );
    expect(sql).toMatch(/unique \(job_id, revision, rank\)/);
  });

  it('edits and solves only the caller’s own job, and never one being solved', () => {
    for (const fn of ['edit_schedule_job', 'solve_schedule_job']) {
      const body = new RegExp(String.raw`create function ${fn}[\s\S]*?\$\$;`).exec(sql)![0];
      expect(body).toMatch(/created_by = auth\.uid\(\)/);
      expect(body).toMatch(/for update/);
      expect(body).toMatch(/current_status in \('queued', 'running'\)/);
    }
    const solve = /create function solve_schedule_job[\s\S]*?\$\$;/.exec(sql)![0];
    expect(solve).toMatch(/revision = revision \+ 1/);
    expect(sql).toMatch(
      /revoke execute on function edit_schedule_job\(uuid, jsonb\) from public, anon/,
    );
    expect(sql).toMatch(/revoke execute on function solve_schedule_job\(uuid\) from public, anon/);
  });

  it('publishes only from the job’s current revision', () => {
    const publish = /create or replace function publish_schedule[\s\S]*?\$\$;/.exec(sql)![0];
    expect(publish).toMatch(/schedule_solution\.revision = schedule_job\.revision/);
    expect(publish.match(/created_by = auth\.uid\(\)/g)).toHaveLength(2);
  });

  it('pins the search path of every security definer function', () => {
    expect(sql.match(/security definer/g)).toHaveLength(3);
    expect(sql.match(/security definer set search_path = public/g)).toHaveLength(3);
  });
});

describe('avoid-times on an availability answer (0022, #571)', () => {
  const sql = read('0022_availability_avoid.sql')
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .toLowerCase();

  it('adds one nullable column and nothing else to the table', () => {
    expect(sql).toMatch(/alter table availability_response\s+add column avoid text/);
    expect(sql).not.toMatch(/avoid text not null/);
    expect(sql).not.toMatch(/create policy|alter policy/);
  });

  it('keeps the respondent’s functions callable without `avoid`, by token only', () => {
    for (const fn of ['submit_availability_response', 'update_availability_response']) {
      const body = new RegExp(String.raw`create function ${fn}[\s\S]*?\$\$;`).exec(sql)![0];
      expect(body).toMatch(/response_avoid text default null/);
      expect(body).toMatch(/expires_at > now\(\)/);
    }
    const read = /create function availability_response_by_token[\s\S]*?\$\$;/.exec(sql)![0];
    expect(read).toMatch(/respondent_token = respondent/);
    expect(read).toMatch(/expires_at > now\(\)/);
    expect(read).toMatch(/availability_response\.avoid/);
    expect(sql).toMatch(
      /grant execute on function submit_availability_response\(text, text, text, text\) to anon, authenticated/,
    );
    expect(sql).toMatch(
      /grant execute on function update_availability_response\(text, text, text, text, text\)\s+to anon, authenticated/,
    );
    expect(sql).toMatch(
      /grant execute on function availability_response_by_token\(text, text\) to anon, authenticated/,
    );
  });

  it('pins the search path of every security definer function', () => {
    expect(sql.match(/security definer/g)).toHaveLength(3);
    expect(sql.match(/security definer set search_path = public/g)).toHaveLength(3);
  });
});

describe('invitation emails (0023, #459)', () => {
  const sql = read('0023_email_invitation.sql')
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .toLowerCase();

  it('lets a coordinator read and update only their own invitations, and write none directly', () => {
    expect(sql).toMatch(/alter table email_invitation enable row level security/);
    expect(sql).toMatch(
      /create policy email_invitation_select_own on email_invitation\s+for select using \(created_by = auth\.uid\(\)\)/,
    );
    expect(sql).toMatch(
      /create policy email_invitation_update_own on email_invitation\s+for update using \(created_by = auth\.uid\(\)\) with check \(created_by = auth\.uid\(\)\)/,
    );
    expect(sql).not.toMatch(/policy[^;]*on email_invitation\s+for (insert|delete|all)/);
  });

  it('keeps the suppression list out of every caller’s reach', () => {
    expect(sql).toMatch(/alter table email_suppression enable row level security/);
    expect(sql).not.toMatch(/policy[^;]*on email_suppression/);
  });

  it('queues only for the caller’s own group and job, applying the suppression list', () => {
    const queue = /create function queue_email_invitations[\s\S]*?\$\$;/.exec(sql)![0];
    expect(queue.match(/created_by = auth\.uid\(\)/g)).toHaveLength(2);
    expect(queue).toMatch(/from email_suppression/);
    expect(sql).toMatch(
      /revoke execute on function queue_email_invitations\(uuid, uuid, text, text, jsonb\)\s+from public, anon/,
    );
  });

  it('unsubscribes signed out by token, and records provider events as the service role only', () => {
    expect(sql).toMatch(/grant execute on function unsubscribe_email\(text\) to anon/);
    expect(sql).toMatch(
      /revoke execute on function record_email_event\(text, text, text\) from public, anon, authenticated/,
    );
    const record = /create function record_email_event[\s\S]*?\$\$;/.exec(sql)![0];
    expect(record).toMatch(/insert into email_suppression/);
  });

  it('pins the search path of every security definer function', () => {
    expect(sql.match(/security definer/g)).toHaveLength(3);
    expect(sql.match(/security definer set search_path = public/g)).toHaveLength(3);
  });
});

describe('telling subscribers about version n+1 (0024, #460)', () => {
  const sql = read('0024_publish_notification.sql')
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .toLowerCase();

  it('lets a user see and delete only their own push tokens, and register through a function', () => {
    expect(sql).toMatch(/alter table push_token enable row level security/);
    expect(sql).toMatch(
      /create policy push_token_select_own on push_token\s+for select using \(user_id = auth\.uid\(\)\)/,
    );
    expect(sql).toMatch(
      /create policy push_token_delete_own on push_token\s+for delete using \(user_id = auth\.uid\(\)\)/,
    );
    expect(sql).not.toMatch(/policy[^;]*on push_token\s+for (insert|update|all)/);
    expect(sql).toMatch(
      /revoke execute on function register_push_token\(text, text\) from public, anon/,
    );
  });

  it('marks every version published before it as told, so nobody hears of an old change', () => {
    expect(sql).toMatch(/alter table published_schedule\s+add column notified_at timestamptz/);
    expect(sql).toMatch(
      /update published_schedule set notified_at = published_at where notified_at is null/,
    );
  });

  it('shows a job’s notifications to its owner, and lets nobody but the service role write them', () => {
    expect(sql).toMatch(/alter table publish_notification enable row level security/);
    expect(sql).toMatch(
      /create policy publish_notification_select_via_job on publish_notification\s+for select/,
    );
    expect(sql).not.toMatch(/policy[^;]*on publish_notification\s+for (insert|update|delete|all)/);
  });

  it('runs the sweep’s functions as the service role only, skipping withdrawn feeds', () => {
    expect(sql).toMatch(
      /revoke execute on function claim_unnotified_versions\(integer\) from public, anon, authenticated/,
    );
    expect(sql).toMatch(
      /revoke execute on function feed_subscribers\(uuid, text\) from public, anon, authenticated/,
    );
    const claim = /create function claim_unnotified_versions[\s\S]*?\$\$;/.exec(sql)![0];
    expect(claim).toMatch(/for update skip locked/);
    expect(claim).toMatch(/claimed\.revoked_at is null/);
    const subscribers = /create function feed_subscribers[\s\S]*?\$\$;/.exec(sql)![0];
    expect(subscribers).toMatch(/from email_suppression/);
    expect(subscribers).toMatch(/calendar\.source = 'ics'/);
  });

  it('pins the search path of every security definer function', () => {
    expect(sql.match(/security definer/g)).toHaveLength(3);
    expect(sql.match(/security definer set search_path = public/g)).toHaveLength(3);
  });
});

describe('an invitee’s reply (0025, #486)', () => {
  const sql = read('0025_participant_reply.sql')
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .toLowerCase();

  it('stamps every change to a participant, starting old rows at their creation', () => {
    expect(sql).toMatch(/add column updated_at\s+timestamptz,/);
    expect(sql).toMatch(/update participant set updated_at = created_at;/);
    expect(sql).toMatch(/alter column updated_at set not null/);
    expect(sql).toMatch(
      /create trigger participant_set_updated_at\s+before update on participant\s+for each row\s+execute function set_updated_at\(\)/,
    );
  });

  it('adds where a refused reply is said, and leaves RLS alone', () => {
    expect(sql).toMatch(/add column reply_error\s+text/);
    expect(sql).not.toMatch(/policy/);
  });
});

describe('any calendar an overlay, and back (0026, #655, ADR-033)', () => {
  const sql = read('0026_calendar_overlay.sql')
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .toLowerCase();

  it('adds the switch, off, and turns it on for every feed there is', () => {
    expect(sql).toMatch(/alter table calendar add column overlay boolean not null default false;/);
    expect(sql).toMatch(/update calendar set overlay = true where source = 'ics';/);
  });

  it('leaves overlays out of shared free/busy, where it left out feeds, and keeps the grants', () => {
    expect(sql).toMatch(/create or replace function shared_busy_events\(target_job uuid\)/);
    expect(sql).toMatch(/and not calendar\.overlay/);
    expect(sql).not.toMatch(/source <> 'ics'/);
    expect(sql).not.toMatch(/grant|revoke|policy/);
  });
});

describe('what a person or a group has paid for (0027, #711, ADR-034)', () => {
  const sql = read('0027_subscription.sql')
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .toLowerCase();

  it('keys a subscription to a user or a group, exactly one, and a group only to a group plan', () => {
    expect(sql).toMatch(/create table subscription \(/);
    expect(sql).toMatch(/user_id\s+uuid references app_user \(id\) on delete cascade/);
    expect(sql).toMatch(/group_id\s+uuid references app_group \(id\) on delete cascade/);
    expect(sql).toMatch(/check \(num_nonnulls\(user_id, group_id\) = 1\)/);
    expect(sql).toMatch(/check \(group_id is null or plan in \('organisation', 'institution'\)\)/);
    expect(sql).not.toMatch(/'free'/);
  });

  it('lets no client read or write a row: RLS on, and no policy', () => {
    expect(sql).toMatch(/alter table subscription enable row level security/);
    expect(sql).not.toMatch(/create policy/);
  });

  it("answers the caller's own, their groups', and only those in force", () => {
    const fn = /create function my_subscriptions\(\)[\s\S]*?\$\$;/.exec(sql)![0];
    expect(fn).toMatch(/security definer set search_path = public/);
    expect(fn).toMatch(/subscription\.ends_at is null or subscription\.ends_at > now\(\)/);
    expect(fn).toMatch(/subscription\.user_id = auth\.uid\(\)/);
    expect(fn).toMatch(/membership\.user_id = auth\.uid\(\)/);
    expect(fn).toMatch(/app_group\.created_by = auth\.uid\(\)/);
    expect(sql).toMatch(/revoke execute on function my_subscriptions\(\) from public, anon;/);
    expect(sql).toMatch(/grant execute on function my_subscriptions\(\) to authenticated;/);
  });
});

describe('the conversion funnel (0028, #716, SSD §9.4)', () => {
  const sql = read('0028_funnel.sql')
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .toLowerCase();

  it("keeps a hash of an answer's token, never the answer, and nothing a client can read", () => {
    expect(sql).toMatch(/create table funnel_answer \(/);
    expect(sql).toMatch(/respondent_hash\s+text primary key/);
    expect(sql).toMatch(/user_id\s+uuid references app_user \(id\) on delete set null/);
    const table = /create table funnel_answer \([\s\S]*?\);/.exec(sql)![0];
    expect(table).not.toMatch(/label|slots|job_id|link_id|email/);
    expect(sql).toMatch(/encode\(sha256\(convert_to\(respondent, 'utf8'\)\), 'hex'\)/);
    expect(sql).toMatch(/alter table funnel_answer enable row level security/);
    expect(sql).not.toMatch(/create policy/);
  });

  it('records every answer as it is made', () => {
    expect(sql).toMatch(/after insert on availability_response\s+for each row/);
    const fn = /create function record_funnel_answer\(\)[\s\S]*?\$\$;/.exec(sql)![0];
    expect(fn).toMatch(/security definer set search_path = public/);
  });

  it('joins an answer only to a signed-in caller, and only once', () => {
    const fn = /create function join_funnel_answer\(respondent text\)[\s\S]*?\$\$;/.exec(sql)![0];
    expect(fn).toMatch(/security definer set search_path = public/);
    expect(fn).toMatch(/auth\.uid\(\) is null/);
    expect(fn).toMatch(/user_id is null/);
    expect(sql).toMatch(/revoke execute on function join_funnel_answer\(text\) from public, anon;/);
    expect(sql).toMatch(/grant execute on function join_funnel_answer\(text\) to authenticated;/);
  });

  it('reports by week to the service role alone', () => {
    expect(sql).toMatch(/create function funnel_weekly\(\)/);
    expect(sql).toMatch(
      /revoke execute on function funnel_weekly\(\) from public, anon, authenticated;/,
    );
  });
});
