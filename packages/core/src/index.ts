/**
 * @kairos/core — pure domain logic (SSD §6.2, NFR-8).
 *
 * Zero I/O, zero platform dependencies, consumed identically by mobile, web and the API.
 * Written by Dev C; everyone else opens issues against it rather than editing it (SSD §7.4).
 *
 * P0 ships the time-zone layer and the golden-file harness only. The RRULE expansion engine
 * (FR-5) lands in P1 on top of this; conflict detection and free/busy in P2.
 */
export * from './timezone.js';
