import type { Group } from './types';

export function cloneGroups(groups: Group[]): Group[] {
  return groups.map((group) => ({ ...group, studentIds: [...group.studentIds] }));
}

/** Moves a student to another group, or out of all groups when targetGroup is null. */
export function moveStudentInGroups(groups: Group[], studentId: string, targetGroup: number | null): Group[] {
  const next = groups.map((group) => ({
    ...group,
    studentIds: group.studentIds.filter((id) => id !== studentId),
  }));
  if (targetGroup !== null && next[targetGroup]) {
    const target = next[targetGroup] as Group;
    target.studentIds = [...target.studentIds, studentId];
  }
  return next;
}

/** Swaps two students between different groups. Returns a clone unchanged if the swap is a no-op. */
export function swapStudentsInGroups(groups: Group[], firstId: string, secondId: string): Group[] {
  const next = cloneGroups(groups);
  if (firstId === secondId) return next;
  const firstGroup = next.findIndex((group) => group.studentIds.includes(firstId));
  const secondGroup = next.findIndex((group) => group.studentIds.includes(secondId));
  if (firstGroup < 0 || secondGroup < 0 || firstGroup === secondGroup) return next;
  return next.map((group, index) => ({
    ...group,
    studentIds: group.studentIds.map((id) => {
      if (index === firstGroup && id === firstId) return secondId;
      if (index === secondGroup && id === secondId) return firstId;
      return id;
    }),
  }));
}

/** Simple undo/redo history value helpers used by the workspace and its tests. */
export interface GroupHistory {
  past: Group[][];
  future: Group[][];
}

export function pushHistory(history: GroupHistory, current: Group[], limit = 40): GroupHistory {
  return { past: [...history.past.slice(-(limit - 1)), cloneGroups(current)], future: [] };
}

export function undoHistory(history: GroupHistory, current: Group[]): { history: GroupHistory; groups: Group[] } | null {
  const previous = history.past[history.past.length - 1];
  if (!previous) return null;
  return {
    history: { past: history.past.slice(0, -1), future: [...history.future, cloneGroups(current)] },
    groups: cloneGroups(previous),
  };
}

export function redoHistory(history: GroupHistory, current: Group[]): { history: GroupHistory; groups: Group[] } | null {
  const next = history.future[history.future.length - 1];
  if (!next) return null;
  return {
    history: { past: [...history.past, cloneGroups(current)], future: history.future.slice(0, -1) },
    groups: cloneGroups(next),
  };
}
