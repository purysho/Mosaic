import { describe, expect, it } from 'vitest';
import {
  moveStudentInGroups,
  pushHistory,
  redoHistory,
  swapStudentsInGroups,
  undoHistory,
} from '../src/domain/arrangementOps';
import { validateArrangement } from '../src/engine/validate';
import { generateOrThrow, makePlan, makeStudents, rule } from './helpers';

describe('manual adjustments, revalidation and undo/redo', () => {
  const students = makeStudents(6);
  const basePlan = makePlan({
    sizing: { kind: 'count', value: 3 },
    rules: [rule('t', 'together', 'must', 's1', 's2'), rule('a', 'apart', 'must', 's1', 's3')],
    seed: 'manual-base',
  });

  it('revalidates a manual move and exposes mandatory violations', () => {
    const initial = generateOrThrow(students, basePlan);
    expect(validateArrangement(initial.groups, students, basePlan).valid).toBe(true);

    const s1Group = initial.groups.findIndex((group) => group.studentIds.includes('s1'));
    const s2Group = initial.groups.findIndex((group) => group.studentIds.includes('s2'));
    const s3Group = initial.groups.findIndex((group) => group.studentIds.includes('s3'));
    // Move s2 out of s1's group, breaking the must-together rule.
    const moved = moveStudentInGroups(initial.groups, 's2', s3Group);
    expect(moved).not.toEqual(initial.groups);
    expect(initial.groups[s2Group]?.studentIds).toContain('s2');
    const validation = validateArrangement(moved, students, basePlan);
    expect(validation.valid).toBe(false);
    expect(validation.violations.some((violation) => violation.code === 'mandatory-together')).toBe(true);
    expect(validation.mandatory.ok).toBe(false);
    expect(validation.mandatory.satisfied).toBeLessThan(validation.mandatory.total);
    expect(s1Group).toBe(s2Group);
  });

  it('swaps students between groups without losing or duplicating anyone', () => {
    const initial = generateOrThrow(students, basePlan);
    const s1Group = initial.groups.findIndex((group) => group.studentIds.includes('s1'));
    const s2Group = initial.groups.findIndex((group) => group.studentIds.includes('s2'));
    const s3Group = initial.groups.findIndex((group) => group.studentIds.includes('s3'));
    expect(s1Group).toBe(s2Group);
    // Swap s2 and s3: s2 leaves s1, and s3 joins s1, breaking both mandatory rules at once.
    const swapped = swapStudentsInGroups(initial.groups, 's2', 's3');
    const ids = swapped.flatMap((group) => group.studentIds);
    expect(ids).toHaveLength(6);
    expect(new Set(ids).size).toBe(6);
    expect(swapped[s1Group]?.studentIds).toContain('s3');
    expect(swapped[s3Group]?.studentIds).toContain('s2');

    const validation = validateArrangement(swapped, students, basePlan);
    expect(validation.violations.filter((violation) => violation.code === 'mandatory-together')).toHaveLength(1);
    expect(validation.violations.filter((violation) => violation.code === 'mandatory-apart')).toHaveLength(1);
  });

  it('is a no-op when swapping inside the same group or with the same student', () => {
    const initial = generateOrThrow(students, basePlan);
    expect(swapStudentsInGroups(initial.groups, 's1', 's1')).toEqual(initial.groups);
    const groupWithTwo = initial.groups.find((group) => group.studentIds.length >= 2)!;
    const [a, b] = groupWithTwo.studentIds;
    expect(swapStudentsInGroups(initial.groups, a!, b!)).toEqual(initial.groups);
  });

  it('unassigns a student and reports the missing student until placed again', () => {
    const initial = generateOrThrow(students, basePlan);
    const out = moveStudentInGroups(initial.groups, 's4', null);
    const validation = validateArrangement(out, students, basePlan);
    expect(validation.complete).toBe(false);
    expect(validation.violations.map((violation) => violation.code)).toContain('missing-student');
    expect(validation.assignedCount).toBe(5);

    const initialGroup = initial.groups.findIndex((group) => group.studentIds.includes('s4'));
    const restored = moveStudentInGroups(out, 's4', initialGroup);
    expect(validateArrangement(restored, students, basePlan).valid).toBe(true);
  });

  it('undoes and redoes manual adjustments in order', () => {
    const initial = generateOrThrow(students, basePlan);
    let history = { past: [] as typeof initial.groups[], future: [] as typeof initial.groups[] };
    let current = initial.groups;

    history = pushHistory(history, current);
    current = moveStudentInGroups(current, 's4', null);
    history = pushHistory(history, current);
    const targetGroup = initial.groups.findIndex((group) => group.studentIds.includes('s5'));
    current = moveStudentInGroups(current, 's4', targetGroup);
    expect(validateArrangement(current, students, basePlan).valid).toBe(true);

    const undoneOnce = undoHistory(history, current);
    expect(undoneOnce).not.toBeNull();
    expect(validateArrangement(undoneOnce!.groups, students, basePlan).complete).toBe(false);
    history = undoneOnce!.history;
    current = undoneOnce!.groups;

    const undoneTwice = undoHistory(history, current);
    expect(undoneTwice).not.toBeNull();
    expect(undoneTwice!.groups).toEqual(initial.groups);
    expect(validateArrangement(undoneTwice!.groups, students, basePlan).valid).toBe(true);
    history = undoneTwice!.history;
    current = undoneTwice!.groups;

    const redoneOnce = redoHistory(history, current);
    expect(redoneOnce).not.toBeNull();
    expect(redoneOnce!.groups).toEqual(undoneOnce!.groups);
    history = redoneOnce!.history;
    current = redoneOnce!.groups;

    const redoneTwice = redoHistory(history, current);
    expect(redoneTwice).not.toBeNull();
    expect(redoneTwice!.groups).toEqual(validateArrangement(redoneTwice!.groups, students, basePlan).valid ? redoneTwice!.groups : []);
    expect(redoHistory(redoneTwice!.history, redoneTwice!.groups)).toBeNull();
  });

  it('a new adjustment after undo clears the redo branch', () => {
    const initial = generateOrThrow(students, basePlan);
    const history = pushHistory({ past: [], future: [] }, initial.groups);
    const undone = undoHistory(history, initial.groups)!;
    expect(undone.history.future).toHaveLength(1);
    const next = pushHistory(undone.history, undone.groups);
    expect(next.future).toHaveLength(0);
  });
});
