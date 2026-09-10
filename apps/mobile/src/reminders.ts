/**
 * What the OS should be told to say, and when (FR-6).
 *
 * Pure: events and a clock in, a list of notifications out. The half of reminders that can be
 * wrong — which alert belongs to which event, what a person reads on the lock screen, and how
 * many of them a phone will actually hold — is answerable without a notification system, and
 * `notifications.ts` is left with nothing but the platform call.
 *
 * **Every plan is the whole plan.** Scheduling is done by cancelling everything and laying the
 * list down again, rather than by working out which alerts changed. A calendar of a few dozen
 * events is small enough that the diff would cost more than it saves, and a diff that is subtly
 * wrong leaves a notification for an event that has been deleted — the failure people remember.
 */
import { clockFormat } from '@kairos/ui';
import type { StoredEvent } from './calendar-store';

const MS_PER_MINUTE = 60_000;

/**
 * How many notifications are laid down at once.
 *
 * iOS keeps **64** pending local notifications per app and silently drops the rest, so a
 * calendar with more alerts than that would lose the ones furthest out — except that iOS
 * discards the *newest* over the limit, which would be the wrong end. Planning the soonest 60
 * and stopping decides that ourselves, and leaves room for anything else the app schedules
 * later. Android has no such cap; one number for both is one behaviour to reason about.
 */
export const MAX_SCHEDULED = 60;

export interface PlannedReminder {
  /**
   * The event and the offset it came from — stable across re-plans, so two plans of the same
   * calendar are comparable, which is what makes this testable at all.
   */
  key: string;
  eventId: string;
  fireAtMs: number;
  title: string;
  /** What is read under the title: when the event is. */
  body: string;
  /**
   * Whether this one arrives as an alarm rather than a notification (#49).
   *
   * Copied down from the event onto every one of its alerts, because the flag is the event's and
   * the thing that gets delivered is the alert. It is what `notifications.ts` picks a channel
   * with, and it is the only part of the alarm that reaches this pure layer — the sound, the
   * importance and the audio stream are all Android's business.
   */
  alarm: boolean;
}

export interface PlanOptions {
  /** The viewer's IANA zone. Every reading in a notification is written in it. */
  timeZone: string;
  locale?: string;
}

/**
 * The notifications a calendar is owed from now on, soonest first.
 *
 * Alerts already in the past are dropped rather than fired late: a reminder for a meeting that
 * started an hour ago is not a reminder, and the OS would deliver it the moment it was
 * scheduled. That also means the plan is a function of *when* it is made, which is why `nowMs`
 * is a parameter and not a `Date.now()` inside the loop.
 */
export function planReminders(
  events: readonly StoredEvent[],
  nowMs: number,
  options: PlanOptions,
): PlannedReminder[] {
  const planned: PlannedReminder[] = [];

  for (const event of events) {
    for (const offset of event.alerts) {
      const fireAtMs = event.startMs - offset * MS_PER_MINUTE;
      if (fireAtMs <= nowMs) continue;
      planned.push({
        key: event.id + '@' + offset,
        eventId: event.id,
        fireAtMs,
        title: event.title,
        body: describeWhen(event, options),
        alarm: event.alarm,
      });
    }
  }

  return planned.sort((a, b) => a.fireAtMs - b.fireAtMs).slice(0, MAX_SCHEDULED);
}

/**
 * The line under the title: `Thu 11 Sep, 09:00 – 09:30`.
 *
 * The day is named even for an alert ten minutes out, because the same body has to work for one
 * a week out, and a notification that says only a time is a notification you have to open the
 * app to understand. The clock is `clockFormat`, so a lock screen reads in the same clock the
 * board does (The One Clock Rule).
 */
function describeWhen(event: StoredEvent, options: PlanOptions): string {
  const day = new Intl.DateTimeFormat(options.locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: options.timeZone,
  }).format(new Date(event.startMs));

  if (event.allDay) return day + ', all day';

  const clock = clockFormat(options.locale, options.timeZone);
  return (
    day + ', ' + clock.format(new Date(event.startMs)) + ' – ' + clock.format(new Date(event.endMs))
  );
}

/** Whether this device will actually deliver an alert, and why not when it will not. */
export type ReminderPermission = 'granted' | 'denied' | 'undetermined' | 'unsupported';

/**
 * The platform side of reminders, named once so both implementations of it are checked.
 *
 * There are two — `notifications.ts` for a phone and `notifications.web.ts` for the browser,
 * picked by Metro's platform extensions — because `expo-notifications` cannot schedule anything
 * on the web target and importing it there would run its device-token registration for nothing.
 * Declaring the shape here is what makes the two stay the same shape.
 */
export interface NotificationsApi {
  /** What the OS says today, without asking the user anything. */
  readPermission: () => Promise<ReminderPermission>;
  /** Ask. Returns what the OS decided, which may still be `denied`. */
  requestPermission: () => Promise<ReminderPermission>;
  /** Cancel everything pending and lay this plan down in its place. */
  replaceScheduled: (reminders: readonly PlannedReminder[]) => Promise<void>;
  /**
   * Whether this platform has a screen where an alarm's sound is chosen (#49). Android alone.
   *
   * A value rather than a call, because the Settings screen has to decide whether to draw a row
   * at all — and a row that appears once an answer arrives is a screen that moves under the
   * reader. iOS files by category rather than channel and has no such screen; a browser has
   * neither, and no alarm to sound on.
   */
  hasAlarmChannelSettings: boolean;
  /** Open it. Does nothing where `hasAlarmChannelSettings` is false. */
  openAlarmChannelSettings: () => Promise<void>;
  /**
   * What ticking an event's Alarm switch actually does on this platform (#49).
   *
   * The switch itself is drawn on **every** target, deliberately: an alarm is a property of the
   * event and not of the phone it was typed on, so a calendar that hid the switch on one target
   * would lose the flag the moment somebody edited that event there. The cost is that on two of
   * the three targets the flag is stored and then not honoured, and **that is what this value
   * exists to let the Settings screen say out loud.**
   *
   * A value rather than a call, for the same reason `hasAlarmChannelSettings` is one: the screen
   * decides whether to draw a row at all, and a row that appears once an answer arrives is a
   * screen that moves under the reader.
   */
  alarmDelivery: AlarmDelivery;
}

/**
 * The three answers, one per target, in descending order of how much arrives.
 *
 * - `alarm` — delivered as an alarm: its own channel, `USAGE_ALARM`, vibration. Android alone.
 * - `alert` — the event's alerts arrive, but as ordinary notifications. An iOS alarm needs the
 *   critical-alert entitlement, which Apple grants case by case and Kairos has not asked for.
 * - `none` — nothing arrives at all, so there is nothing to say about *how* it arrives. The
 *   browser, where the Notifications row already says alerts are kept and delivered on a phone.
 */
export type AlarmDelivery = 'alarm' | 'alert' | 'none';
