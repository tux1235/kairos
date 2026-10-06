/**
 * Hand-written mirror of `solver.schema.json`.
 *
 * The JSON Schema is the contract; these types exist so TypeScript callers get compile-time
 * safety. `test/schema.test.ts` asserts the two cannot drift apart by round-tripping the
 * shared fixtures through both.
 */

export type Instant = string;
export type TimeZoneId = string;

export interface Interval {
  start: Instant;
  end: Instant;
}

export interface Horizon {
  start: Instant;
  end: Instant;
  tz: TimeZoneId;
}

export type HardConstraintType =
  | 'no_double_booking'
  | 'resource_capacity'
  | 'session_window'
  | 'min_gap_between_sessions'
  | 'opening_hours';

export type SoftConstraintType =
  'compactness' | 'preferred_time_of_day' | 'max_sessions_per_day' | 'fair_load' | 'minimise_span';

/** 24-hour `HH:MM`, zero-padded, read in the horizon's tz. */
export type ClockTime = string;

export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

/** A type that takes no params: omit them or send `{}`. */
export type NoParams = Record<string, never>;

/** `opening_hours`: sessions run only inside [start, end) on `days`. `end` must follow `start`. */
export interface OpeningHoursParams {
  /** Default: all seven. At least one, no repeats. */
  days?: Weekday[];
  start: ClockTime;
  end: ClockTime;
}

/** `min_gap_between_sessions`: applies to every participant; `applies_to` is not read. */
export interface MinGapBetweenSessionsParams {
  /** Minutes, integer ≥ 0. Default: 0. */
  min_gap_min?: number;
}

/** `max_sessions_per_day`: sessions beyond `max` on one local day are penalised. */
export interface MaxSessionsPerDayParams {
  /** Integer ≥ 0. Default: 1. */
  max?: number;
}

interface ConstraintBase {
  applies_to?: string[];
}

export type HardConstraint = ConstraintBase &
  (
    | { type: 'opening_hours'; params: OpeningHoursParams }
    | { type: 'min_gap_between_sessions'; params?: MinGapBetweenSessionsParams }
    | { type: 'no_double_booking' | 'resource_capacity' | 'session_window'; params?: NoParams }
  );

export type SoftConstraint = ConstraintBase & { weight: number } & (
    | { type: 'max_sessions_per_day'; params?: MaxSessionsPerDayParams }
    | {
        type: 'compactness' | 'preferred_time_of_day' | 'fair_load' | 'minimise_span';
        params?: NoParams;
      }
  );

export interface Session {
  id: string;
  duration_min: number;
  participants: string[];
  /**
   * People invited who need not come (#463). The solver decides for each one and lists whoever
   * it leaves out in `Assignment.absent`. Their time rules stop applying when they are left
   * out; they still count toward the session's headcount for room seating. No repeats, and no
   * id that is also in `participants` (`/validate` rejects that).
   */
  optional_participants?: string[];
  resource_class?: string;
  window?: Interval;
  fixed_at?: Instant;
}

export interface Preference {
  interval: Interval;
  score: number;
}

export interface Participant {
  id: string;
  busy: Interval[];
  preferences?: Preference[];
  max_per_day?: number;
  /** Hard: sessions starting in one Monday-to-Sunday week, in the horizon's tz. Omitted: no limit. */
  max_per_week?: number;
}

export interface Resource {
  id: string;
  class: string;
  capacity: number;
  busy?: Interval[];
}

/**
 * What breaks the ties the soft rules leave open. `max_attendance` adds nothing of its own:
 * attendance already outweighs every soft rule under all three (#463).
 */
export type Objective = 'compact' | 'max_attendance' | 'balanced';

export interface SolveRequest {
  horizon: Horizon;
  sessions: Session[];
  participants: Participant[];
  resources?: Resource[];
  hard?: HardConstraint[];
  soft?: SoftConstraint[];
  objective: Objective;
}

export interface Assignment {
  session_id: string;
  start: Instant;
  end: Instant;
  resource_id?: string;
  /** The session's `optional_participants` left out, sorted. Absent when everyone comes. */
  absent?: string[];
}

export interface Violation {
  constraint_type: SoftConstraintType;
  subject_id?: string;
  magnitude: number;
  penalty: number;
}

export interface Explanation {
  violations: Violation[];
  binding_participant_id?: string;
  most_valuable_relaxation?: string;
}

export interface Solution {
  rank: number;
  score: number;
  assignments: Assignment[];
  explanation: Explanation;
}

export type JobStatus = 'queued' | 'running' | 'succeeded' | 'infeasible' | 'failed';

export interface SolveAccepted {
  job_id: string;
  solver_version: string;
}

export interface SolveResult {
  job_id: string;
  status: JobStatus;
  progress: number;
  solver_version: string;
  solutions: Solution[];
  error?: string;
}

export type ConflictCode =
  | 'schema_invalid'
  | 'unknown_constraint'
  | 'session_outside_horizon'
  | 'session_window_too_short'
  | 'unknown_participant'
  | 'unknown_resource'
  | 'participant_fully_busy'
  | 'participant_over_limit';

export interface Conflict {
  code: ConflictCode;
  message: string;
  subject_id?: string;
}

export interface ValidateResult {
  feasible: boolean;
  conflicts: Conflict[];
}
