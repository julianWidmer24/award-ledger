// Which task the person acted on, and when it counts as done (SPEC §6, "When the pulse plays").
// Kept outside React so a trip to Goals and back still knows what was being done, and so
// Done lists what was finished since the page was opened (until it is reloaded).
import { useEffect, useRef, useState } from 'react';
import type { DerivedTask } from '../derive';
import { finishedTask, planTasks } from '../homeModel';

let acting: DerivedTask | null = null;
let doneList: DerivedTask[] = [];

/** How long the finished task shows its check before it moves to Done. */
export const PULSE_MS = 760;   // the task-done pulse in the reference files (SPEC §9)

export interface Celebrating { task: DerivedTask; wasNext: boolean; index: number }

export function useTaskDone(todo: DerivedTask[]) {
  const [done, setDone] = useState(doneList);
  const [celebrating, setCelebrating] = useState<Celebrating | null>(null);
  const before = useRef<DerivedTask[] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const ids = todo.map(t => t.id);
  const key = ids.join('|');

  useEffect(() => {
    const prev = before.current ?? (acting ? [acting] : []);
    const first = before.current === null;
    before.current = todo;
    if (!acting) return;
    const id = finishedTask(acting.id, ids);
    if (!id) {
      // Back on Home and the task is still there: it wasn't finished on that visit.
      if (first) acting = null;
      return;
    }
    const task = prev.find(t => t.id === id) ?? acting;
    const plan = planTasks(prev);
    acting = null;
    doneList = [task, ...doneList.filter(t => t.id !== id)];   // recorded now, shown after the pulse
    setCelebrating({ task, wasNext: plan.next?.id === id, index: Math.max(0, plan.after.findIndex(t => t.id === id)) });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { setDone(doneList); setCelebrating(null); }, PULSE_MS);
  }, [key]);  // only when the set of tasks changes
  useEffect(() => () => clearTimeout(timer.current), []);

  return {
    done,
    celebrating,
    /** Call when the person presses a task's button. */
    act: (task: DerivedTask) => { acting = task; },
    /** Call when they back out (close the panel without finishing). */
    stop: (task: DerivedTask) => { if (acting?.id === task.id) acting = null; },
  };
}
