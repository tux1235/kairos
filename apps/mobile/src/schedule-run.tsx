/**
 * The Schedule Job last submitted from the form (#364), handed to the result screen.
 *
 * It is held above both screens by the Schedule stack (`app/(app)/schedule/_layout.tsx`) rather than
 * passed as route params: the result needs the request, to make it again, and the draft's names,
 * which run to 200 people. It lives in memory only, like the draft it came from.
 */
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { SolveRequest } from '@kairos/contracts';
import type { NameBook } from './schedule-result';

export interface ScheduleRun {
  jobId: string;
  request: SolveRequest;
  names: NameBook;
  /** The job's own name, kept on this device (#688): the published calendar's starts from it. */
  name?: string;
  /**
   * The job has a live feed (#365). Making the job again keeps it serving until the new schedule
   * is published (#469, ADR-029), and the form says so before it is pressed.
   */
  published?: boolean;
  /**
   * When this solve of the job was asked for (#469). A job solved again keeps its id, so this is
   * what tells the result screen to follow it from the start again.
   */
  solve?: number;
}

interface RunState {
  run: ScheduleRun | null;
  setRun: (run: ScheduleRun) => void;
}

const RunContext = createContext<RunState | null>(null);

export function ScheduleRunProvider({ children }: { children: ReactNode }) {
  const [run, setRun] = useState<ScheduleRun | null>(null);
  const value = useMemo(() => ({ run, setRun }), [run]);
  return <RunContext.Provider value={value}>{children}</RunContext.Provider>;
}

export function useScheduleRun(): RunState {
  const state = useContext(RunContext);
  if (state === null) throw new Error('useScheduleRun needs the Schedule stack’s provider');
  return state;
}
