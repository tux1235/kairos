-- 0026_calendar_overlay — any calendar can be an overlay, and back (#655, D-3, FR-2, FR-10,
-- ADR-033).
--
-- An overlay is somebody else's schedule laid over one's own (#470): drawn as a track, left out
-- of the editor's clashes, D-4 free time, the radar and shared free/busy. Until now an overlay
-- was a subscribed feed and nothing else (`source = 'ics'`), and nothing could switch it. The
-- owner decided (2026-10-12) that it is a setting of the calendar, synced, so it follows the
-- person to every device and the server keeps to it.
--
-- Every feed stays an overlay and nothing else becomes one: the backfill sets `overlay` where
-- `source = 'ics'`. A feed subscribed from here on is one unless the request says otherwise.
--
-- `shared_busy_events` (0019) now leaves out overlay calendars where it left out feeds. The rest
-- of it is 0019's, unchanged, and `create or replace` keeps 0019's grants.
--
-- RLS is unchanged: `calendar`'s policy (0002) scopes by `owner_id` and covers a new column, and
-- the device's sync stream (`select *`) carries it.
--
-- Additive.

alter table calendar add column overlay boolean not null default false;

update calendar set overlay = true where source = 'ics';

-- For the caller's own job: each sharer, and the times of their events that may touch the job's
-- horizon (a series always may). Times only; see 0019's header. An overlay is not the sharer's.
create or replace function shared_busy_events(target_job uuid)
returns table (
  user_id uuid, display_name text, email text, shared_at timestamptz, events jsonb
)
language sql stable security definer set search_path = public as $$
  select free_busy_share.user_id, app_user.display_name, app_user.email,
         free_busy_share.created_at,
         coalesce((
           select jsonb_agg(jsonb_build_object(
                    'start_utc', event.start_utc,
                    'end_utc', event.end_utc,
                    'tz', event.tz,
                    'all_day', event.all_day,
                    'busy_status', event.busy_status,
                    'rrule', event.rrule,
                    'exceptions', coalesce((
                      select jsonb_agg(jsonb_build_object(
                               'recurrence_id', event_exception.recurrence_id,
                               'cancelled', event_exception.cancelled,
                               'start_utc', event_exception.override_payload -> 'start_utc',
                               'end_utc', event_exception.override_payload -> 'end_utc',
                               'all_day', event_exception.override_payload -> 'all_day',
                               'busy_status', event_exception.override_payload -> 'busy_status'
                             ))
                        from event_exception
                       where event_exception.event_id = event.id
                    ), '[]'::jsonb)
                  ))
             from event
             join calendar on calendar.id = event.calendar_id
            where calendar.owner_id = free_busy_share.user_id
              and not calendar.overlay
              and (
                event.rrule is not null
                or (event.start_utc < (schedule_job.spec -> 'horizon' ->> 'end')::timestamptz
                    and event.end_utc > (schedule_job.spec -> 'horizon' ->> 'start')::timestamptz)
              )
         ), '[]'::jsonb)
    from free_busy_share
    join schedule_job on schedule_job.id = free_busy_share.job_id
    join app_user on app_user.id = free_busy_share.user_id
   where free_busy_share.job_id = target_job
     and schedule_job.created_by = auth.uid()
   order by free_busy_share.created_at
$$;
