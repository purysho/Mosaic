import type { GroupPlan, PlanIssue, Student } from '../domain/types';
import { MAX_STUDENTS_PER_CLASS } from '../domain/factory';
import { eligibleStudents, expectedGroupCount } from './validate';

/**
 * Static plan checks for immediate feedback. The engine remains the authority: a plan with no
 * static issue can still be infeasible, and the engine distinguishes proof from budget exhaustion.
 */
export function computePlanIssues(plan: GroupPlan, students: Student[]): PlanIssue[] {
  const issues: PlanIssue[] = [];
  const present = eligibleStudents(students);
  const ids = new Set(present.map((student) => student.id));
  if (present.length === 0) {
    issues.push({ code: 'NO_STUDENTS', severity: 'error', params: {}, suggestions: ['checkAbsences'] });
    return issues;
  }
  if (present.length > MAX_STUDENTS_PER_CLASS) {
    issues.push({
      code: 'TOO_MANY_STUDENTS',
      severity: 'error',
      params: { count: present.length, max: MAX_STUDENTS_PER_CLASS },
      suggestions: ['checkAbsences'],
    });
  }
  const size = plan.sizing.value;
  if (!Number.isInteger(size) || size < 1) {
    issues.push({ code: 'INVALID_SIZING', severity: 'error', params: {}, suggestions: ['increaseGroups', 'reduceGroups'] });
    return issues;
  }
  const groupCount = expectedGroupCount(
    { sizing: { kind: plan.sizing.kind, value: plan.sizing.kind === 'size' ? Math.min(size, present.length) : size } },
    present.length,
  );

  const index = new Map(present.map((student, position) => [student.id, position]));
  const parent = present.map((_, position) => position);
  const find = (x: number): number => {
    let root = x;
    while (parent[root] !== root) root = parent[root] as number;
    let current = x;
    while (parent[current] !== current) {
      const next = parent[current] as number;
      parent[current] = root;
      current = next;
    }
    return root;
  };
  const union = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  for (const rule of plan.rules) {
    if (rule.a === rule.b) {
      issues.push({ code: 'RULE_SELF', severity: 'error', params: {}, ruleIds: [rule.id], suggestions: ['removeRule'] });
      continue;
    }
    if (rule.strength === 'must' && rule.kind === 'together' && ids.has(rule.a) && ids.has(rule.b)) {
      union(index.get(rule.a) as number, index.get(rule.b) as number);
    }
  }

  const roots = new Set(present.map((_, position) => find(position)));
  const blockCount = roots.size;
  if (groupCount > blockCount) {
    issues.push({
      code: 'TOO_FEW_BLOCKS',
      severity: 'error',
      params: { groupCount, blockCount },
      suggestions: ['reduceGroups', 'removeRule'],
    });
  }

  const togetherAndApart = new Set<string>();
  for (const rule of plan.rules) {
    if (rule.strength !== 'must' || rule.kind !== 'apart' || !ids.has(rule.a) || !ids.has(rule.b)) continue;
    if (find(index.get(rule.a) as number) === find(index.get(rule.b) as number)) {
      const key = [rule.a, rule.b].sort().join('|');
      if (togetherAndApart.has(key)) continue;
      togetherAndApart.add(key);
      issues.push({
        code: 'MANDATORY_CONTRADICTION',
        severity: 'error',
        params: { kind: 'together-and-apart' },
        studentIds: [rule.a, rule.b],
        ruleIds: [rule.id],
        suggestions: ['removeRule'],
      });
    }
  }

  // Duplicate mandatory rule / preferred rule conflicts are soft warnings.
  const mandatoryKeys = new Set(
    plan.rules
      .filter((rule) => rule.strength === 'must')
      .map((rule) => `${rule.kind}:${[rule.a, rule.b].sort().join('|')}`),
  );
  const seenPreference = new Set<string>();
  for (const rule of plan.rules) {
    if (rule.strength !== 'prefer') continue;
    const pairKey = [rule.a, rule.b].sort().join('|');
    const key = `${rule.kind}:${pairKey}`;
    if (seenPreference.has(key)) continue;
    seenPreference.add(key);
    const opposite = `${rule.kind === 'together' ? 'apart' : 'together'}:${pairKey}`;
    if (mandatoryKeys.has(key) || mandatoryKeys.has(opposite)) {
      // A mandatory together rule already implies apart preferences, and vice versa.
      if (mandatoryKeys.has(key) || (rule.kind === 'apart' && mandatoryKeys.has('together:' + pairKey))) continue;
      issues.push({
        code: 'PREFERENCE_CONFLICT',
        severity: 'warning',
        params: {},
        ruleIds: [rule.id],
        suggestions: ['removeRule'],
      });
    }
  }

  const fixedSeen = new Map<string, number>();
  const blockFixed = new Map<number, number>();
  for (const fixed of plan.fixed) {
    if (!ids.has(fixed.studentId)) continue;
    const prior = fixedSeen.get(fixed.studentId);
    if (prior !== undefined && prior !== fixed.group) {
      issues.push({
        code: 'DUPLICATE_FIXED',
        severity: 'error',
        params: {},
        studentIds: [fixed.studentId],
        suggestions: ['removeFixed'],
      });
    }
    fixedSeen.set(fixed.studentId, fixed.group);
    if (!Number.isInteger(fixed.group) || fixed.group < 1 || fixed.group > groupCount) {
      issues.push({
        code: 'FIXED_CONFLICT',
        severity: 'error',
        params: { group: fixed.group, groupCount },
        studentIds: [fixed.studentId],
        suggestions: ['removeFixed', 'increaseGroups'],
      });
      continue;
    }
    const root = find(index.get(fixed.studentId) as number);
    const blockTarget = blockFixed.get(root);
    if (blockTarget !== undefined && blockTarget !== fixed.group) {
      issues.push({
        code: 'FIXED_CONFLICT',
        severity: 'error',
        params: { kind: 'together-split' },
        studentIds: [fixed.studentId],
        suggestions: ['removeFixed', 'removeRule'],
      });
    }
    blockFixed.set(root, fixed.group);
  }

  const noError = !issues.some((issue) => issue.severity === 'error');
  if (noError) {
    for (const rule of plan.rules) {
      if (rule.strength !== 'must' || rule.kind !== 'apart' || !ids.has(rule.a) || !ids.has(rule.b)) continue;
      const a = find(index.get(rule.a) as number);
      const b = find(index.get(rule.b) as number);
      if (blockFixed.has(a) && blockFixed.get(a) === blockFixed.get(b)) {
        issues.push({
          code: 'MANDATORY_CONTRADICTION',
          severity: 'error',
          params: { kind: 'apart-forced-together' },
          studentIds: [rule.a, rule.b],
          ruleIds: [rule.id],
          suggestions: ['removeRule', 'removeFixed'],
        });
      }
    }
  }

  return issues;
}
