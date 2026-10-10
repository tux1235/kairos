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
import { occurrenceOf, occurrencesIn } from './occurrences';
import type { RadarNotice } from './radar-notices';

const MS_PER_MINUTE = 60_000;
const DAY_MS = 86_400_000;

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
  const horizonMs = nowMs + REPEAT_HORIZON_DAYS * DAY_MS;

  for (const event of withAlerts(events, nowMs, options.timeZone)) {
    const series = occurrenceOf(event.id);
    for (const offset of event.alerts) {
      const fireAtMs = event.startMs - offset * MS_PER_MINUTE;
      if (fireAtMs <= nowMs) continue;
      if (series !== null && fireAtMs > horizonMs) continue;
      planned.push({
        key: event.id + '@' + offset,
        // The series, not the occurrence: a tapped notification names the event that is stored.
        eventId: series?.seriesId ?? event.id,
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
 * How far ahead a repeating event's alerts are laid down (FR-5).
 *
 * A series has no last occurrence to plan up to, and `MAX_SCHEDULED` would be spent on one daily
 * event's next two months. Five weeks covers the next alert of every preset but Monthly, and the
 * plan is laid down again whenever the app opens or the calendar changes — so a phone opened once
 * a month still hears about each occurrence. Monthly alerts past the horizon wait for that.
 */
const REPEAT_HORIZON_DAYS = 35;

/** The largest offset an alert can have in either direction, in days (`alerts.ts`: 1 week before). */
const ALERT_REACH_DAYS = 7;

/** Every event with alerts, with a repeating one expanded into its occurrences near `nowMs`. */
function withAlerts(
  events: readonly StoredEvent[],
  nowMs: number,
  timeZone: string,
): StoredEvent[] {
  const alerted = events.filter((event) => event.alerts.length > 0);
  return occurrencesIn(
    alerted,
    nowMs - ALERT_REACH_DAYS * DAY_MS,
    nowMs + (REPEAT_HORIZON_DAYS + ALERT_REACH_DAYS) * DAY_MS,
    timeZone,
  );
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
  /**
   * Open the phone's own notification settings for this app (#97).
   *
   * The one way out of `denied`: once `canAskAgain` is false the OS will not show its prompt
   * again on the app's behalf, so a control offering to ask would be a control that does
   * nothing. This one hands the reader to the screen that can still change the answer.
   */
  openNotificationSettings: () => Promise<void>;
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
   * Whether this platform can deliver an alarm at all (#49). Android alone today.
   *
   * **It decides whether the feature is offered, not how it behaves.** The owner's instruction
   * (2026-09-10) is that a platform which cannot sound an alarm should not draw the switch: the
   * editor hides it, and the Settings row that would describe it goes with it. iOS may get one
   * later — a critical alert needs an entitlement Apple grants case by case, which nobody has
   * applied for — and that is a product decision, not a gap to paper over with copy.
   *
   * A value rather than a call, for the same reason `hasAlarmChannelSettings` is one: the screen
   * decides whether to draw a row at all, and a row that appears once an answer arrives is a
   * screen that moves under the reader.
   */
  deliversAlarms: boolean;
  /**
   * The radar's notifications (#548): shown at once, each under its alert's id, and taken back
   * by it. `replaceScheduled` cancels only what is still to come, so it never touches these.
   */
  presentRadar: (notices: readonly RadarNotice[]) => Promise<void>;
  withdrawRadar: (ids: readonly string[]) => Promise<void>;
  /**
   * Call `listener` when a radar notification is pressed, including the one that launched the
   * app. Returns the way to stop listening.
   */
  onRadarOpened: (listener: () => void) => () => void;
  /**
   * This device's Expo push token (#581), or `null` where there is none: the browser, or a phone
   * that could not give one (an Android build without Firebase throws rather than answering).
   */
  pushToken: () => Promise<{ token: string; platform: 'ios' | 'android' } | null>;
  /**
   * Call `listener` when a push saying a subscribed schedule changed is pressed, including the
   * one that launched the app. Returns the way to stop listening.
   */
  onScheduleChanged: (listener: () => void) => () => void;
}
