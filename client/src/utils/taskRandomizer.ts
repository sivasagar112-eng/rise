import { DismissalType } from '../types/alarm';

export const AUTO_TASKS: readonly DismissalType[] = [
  'PUSHUP_MATH',
  'CLICK_SHAKE',
  'MATH',
  'BRIGHTNESS',
  'OBJECT_MATCH',
] as const;

const LAST_TASK_KEY = 'rise_last_assigned_task_v1';

/**
 * Checks whether a dismissal type is one of the 5 concrete auto-assigned tasks.
 */
export function isConcreteAutoTask(type?: string | null): type is DismissalType {
  return Boolean(type && (AUTO_TASKS as readonly string[]).includes(type));
}

/**
 * Records the most recently assigned task so consecutive alarm setups avoid repeats.
 */
export function recordLastAssignedTask(task: DismissalType): void {
  if (!isConcreteAutoTask(task)) return;
  try {
    localStorage.setItem(LAST_TASK_KEY, task);
  } catch {
    // Ignore storage failures (e.g. private mode)
  }
}

/**
 * Picks a random concrete task among the 5 supported dismissal challenges,
 * avoiding both the explicitly excluded task and the last assigned task when possible.
 */
export function pickRandomAutoTask(
  exclude?: DismissalType | null,
  persistLast: boolean = true
): DismissalType {
  let lastAssigned: string | null = null;
  try {
    lastAssigned = localStorage.getItem(LAST_TASK_KEY);
  } catch {
    // Ignore storage failures
  }

  let pool = AUTO_TASKS.filter((t) => t !== exclude && t !== lastAssigned);
  if (pool.length === 0) {
    pool = AUTO_TASKS.filter((t) => t !== exclude);
  }
  if (pool.length === 0) {
    pool = [...AUTO_TASKS];
  }

  const chosen = pool[Math.floor(Math.random() * pool.length)];
  if (persistLast) {
    recordLastAssignedTask(chosen);
  }
  return chosen;
}
