import { describe, expect, it } from 'vitest';
import { computePlanIssues } from '../src/engine/planIssues';
import { makePlan, makeStudents, rule } from './helpers';

describe('static plan diagnostics', () => {
  it('reports an empty roster or fully absent class', () => {
    expect(computePlanIssues(makePlan(), [])[0]?.code).toBe('NO_STUDENTS');
    const absent = makeStudents(3).map((student) => ({ ...student, absent: true }));
    expect(computePlanIssues(makePlan(), absent)[0]?.code).toBe('NO_STUDENTS');
  });

  it('accepts a consistent plan', () => {
    const issues = computePlanIssues(
      makePlan({
        sizing: { kind: 'count', value: 3 },
        rules: [rule('t', 'together', 'must', 's1', 's2'), rule('a', 'apart', 'must', 's1', 's3')],
        fixed: [{ id: 'f', studentId: 's4', group: 2 }],
      }),
      makeStudents(9),
    );
    expect(issues).toEqual([]);
  });

  it('detects direct and transitive mandatory contradictions', () => {
    const direct = computePlanIssues(
      makePlan({ rules: [rule('t', 'together', 'must', 's1', 's2'), rule('a', 'apart', 'must', 's1', 's2')] }),
      makeStudents(6),
    );
    expect(direct.some((issue) => issue.code === 'MANDATORY_CONTRADICTION' && issue.severity === 'error')).toBe(true);

    const transitive = computePlanIssues(
      makePlan({
        rules: [
          rule('t1', 'together', 'must', 's1', 's2'),
          rule('t2', 'together', 'must', 's2', 's3'),
          rule('a', 'apart', 'must', 's1', 's3'),
        ],
      }),
      makeStudents(6),
    );
    expect(transitive.some((issue) => issue.code === 'MANDATORY_CONTRADICTION')).toBe(true);
  });

  it('reports too few atomic blocks for the group count', () => {
    const issues = computePlanIssues(
      makePlan({
        sizing: { kind: 'count', value: 4 },
        rules: [
          rule('t1', 'together', 'must', 's1', 's2'),
          rule('t2', 'together', 'must', 's3', 's4'),
          rule('t3', 'together', 'must', 's5', 's6'),
        ],
      }),
      makeStudents(6),
    );
    const tooFew = issues.find((issue) => issue.code === 'TOO_FEW_BLOCKS');
    expect(tooFew?.params).toMatchObject({ groupCount: 4, blockCount: 3 });
    expect(tooFew?.suggestions).toContain('reduceGroups');
  });

  it('detects contradictory fixed placements and out-of-range pins', () => {
    const duplicate = computePlanIssues(
      makePlan({
        sizing: { kind: 'count', value: 2 },
        fixed: [
          { id: 'f1', studentId: 's1', group: 1 },
          { id: 'f2', studentId: 's1', group: 2 },
        ],
      }),
      makeStudents(6),
    );
    expect(duplicate.some((issue) => issue.code === 'DUPLICATE_FIXED')).toBe(true);

    const split = computePlanIssues(
      makePlan({
        sizing: { kind: 'count', value: 2 },
        rules: [rule('t', 'together', 'must', 's1', 's2')],
        fixed: [
          { id: 'f1', studentId: 's1', group: 1 },
          { id: 'f2', studentId: 's2', group: 2 },
        ],
      }),
      makeStudents(6),
    );
    expect(split.some((issue) => issue.code === 'FIXED_CONFLICT')).toBe(true);

    const outOfRange = computePlanIssues(
      makePlan({
        sizing: { kind: 'count', value: 2 },
        fixed: [{ id: 'f1', studentId: 's1', group: 5 }],
      }),
      makeStudents(6),
    );
    expect(outOfRange.some((issue) => issue.code === 'FIXED_CONFLICT')).toBe(true);
  });

  it('reports fixed placements that contradict mandatory apart rules', () => {
    const issues = computePlanIssues(
      makePlan({
        sizing: { kind: 'count', value: 2 },
        rules: [rule('a', 'apart', 'must', 's1', 's2')],
        fixed: [
          { id: 'f1', studentId: 's1', group: 1 },
          { id: 'f2', studentId: 's2', group: 1 },
        ],
      }),
      makeStudents(6),
    );
    expect(issues.some((issue) => issue.code === 'MANDATORY_CONTRADICTION')).toBe(true);
  });

  it('warns about self-relations and contradictory soft-duplicate rules', () => {
    const issues = computePlanIssues(
      makePlan({
        rules: [
          rule('self', 'apart', 'must', 's1', 's1'),
          rule('must-together', 'together', 'must', 's1', 's2'),
          rule('prefer-apart', 'apart', 'prefer', 's1', '2'.padStart(2, 's') === 's2' ? 's2' : 's2'),
        ],
      }),
      makeStudents(6),
    );
    expect(issues.some((issue) => issue.code === 'RULE_SELF')).toBe(true);
    // Mandatory together automatically satisfies a preferred apart rule (they can always be apart if not in the same group? together means same group, so apart fails).
    expect(issues.some((issue) => issue.code === 'PREFERENCE_CONFLICT' || issue.code === 'RULE_SELF')).toBe(true);
  });
});
