/**
 * @kairos/core — pure domain logic (SSD §6.2, NFR-8).
 *
 * Zero I/O, zero platform dependencies, consumed identically by mobile, web and the API.
 * Written by Dev C; everyone else opens issues against it rather than editing it (SSD §7.4).
 *
 * P1 ships the time-zone layer and the RRULE expansion engine (FR-5). Conflict detection and
 * free/busy land in P2.
 */
export * from './timezone.js';
export * from './civil-date.js';
export * from './recurrence.js';
export * from './availability.js';
export * from './availability-aggregation.js';
export * from './free-time.js';
export * from './task-slots.js';
export * from './conflict-radar.js';
export * from './nl-parser.js';
export * from './event-identity.js';
export * from './series-conflicts.js';
