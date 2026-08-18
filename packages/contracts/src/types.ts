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

export interface HardConstraint {
  type: HardConstraintType;
  params?: Record<string, unknown>;
  applies_to?: string[];
}

export interface SoftConstraint {
  type: SoftConstraintType;
  params?: Record<string, unknown>;
  applies_to?: string[];
  weight: number;
}

export interface Session {
  id: string;
  duration_min: number;
  participants: string[];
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
}

export interface Resource {
  id: string;
  class: string;
  capacity: number;
  busy?: Interval[];
}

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
  | 'participant_fully_busy';

export interface Conflict {
  code: ConflictCode;
  message: string;
  subject_id?: string;
}

export interface ValidateResult {
  feasible: boolean;
  conflicts: Conflict[];
}
