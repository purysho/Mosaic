import type {
  Arrangement,
  ArrangementValidation,
  Diagnostics,
  Group,
  GroupPlan,
  GroupingMode,
  PlanPreview,
  Rule,
  Student,
  UnsatisfiedPreference,
  Violation,
} from '../domain/types';

export function pairKey(a: string, b: string): string {
  return a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
}

export interface PairCounts {
  /** Number of historical arrangements in which each unordered pair appeared together. */
  counts: Map<string, number>;
  arrangements: number;
}

export function buildPairCounts(history: Arrangement[]): PairCounts {
  const counts = new Map<string, number>();
  for (const arrangement of history) {
    const seen = new Set<string>();
    for (const group of arrangement.groups) {
      for (let i = 0; i < group.studentIds.length; i += 1) {
        for (let j = i + 1; j < group.studentIds.length; j += 1) {
          const key = pairKey(group.studentIds[i] as string, group.studentIds[j] as string);
          if (!seen.has(key)) {
            seen.add(key);
            counts.set(key, (counts.get(key) ?? 0) + 1);
          }
        }
      }
    }
  }
  return { counts, arrangements: history.length };
}

export function allPairsInGroups(groups: Group[]): Set<string> {
  const pairs = new Set<string>();
  for (const group of groups) {
    for (let i = 0; i < group.studentIds.length; i += 1) {
      for (let j = i + 1; j < group.studentIds.length; j += 1) {
        pairs.add(pairKey(group.studentIds[i] as string, group.studentIds[j] as string));
      }
    }
  }
  return pairs;
}

/** Number of unordered student pairs that appear together in both arrangements. */
export function countSharedPairs(a: Group[], b: Group[]): number {
  const first = allPairsInGroups(a);
  const second = allPairsInGroups(b);
  let shared = 0;
  for (const key of first) if (second.has(key)) shared += 1;
  return shared;
}

export function eligibleStudents(students: Student[]): Student[] {
  return students.filter((student) => !student.absent);
}

export function expectedGroupCount(plan: Pick<GroupPlan, 'sizing'>, eligibleCount: number): number {
  if (eligibleCount <= 0) return plan.sizing.kind === 'count' ? Math.max(1, Math.round(plan.sizing.value)) : 0;
  if (plan.sizing.kind === 'count') return Math.max(1, Math.floor(plan.sizing.value));
  return Math.ceil(eligibleCount / Math.max(1, Math.floor(plan.sizing.value)));
}

/** Splits a count as evenly as possible: the first `larger` groups receive `base + 1`. */
export function evenSplit(total: number, buckets: number): number[] {
  if (buckets <= 0) return [];
  const base = Math.floor(total / buckets);
  const remainder = total % buckets;
  return Array.from({ length: buckets }, (_, index) => base + (index < remainder ? 1 : 0));
}

export function previewPlan(plan: Pick<GroupPlan, 'sizing'>, students: Student[]): PlanPreview {
  const eligible = eligibleStudents(students).length;
  const sizeValue = Math.max(1, Math.floor(plan.sizing.value));
  const groupCount = expectedGroupCount(plan, eligible);
  const targetSizes = evenSplit(eligible, groupCount);
  if (eligible === 0) {
    return {
      eligibleCount: 0,
      groupCount,
      targetSizes,
      summaryKind: 'empty',
      baseSize: 0,
      largerGroups: 0,
      smallerGroups: 0,
      sizeValue,
    };
  }
  if (groupCount === 1) {
    return {
      eligibleCount: eligible,
      groupCount,
      targetSizes,
      summaryKind: 'single',
      baseSize: eligible,
      largerGroups: 0,
      smallerGroups: 0,
      sizeValue,
    };
  }
  const baseSize = Math.floor(eligible / groupCount);
  const largerGroups = eligible % groupCount;
  const smallerGroups = largerGroups === 0 ? 0 : groupCount - largerGroups;
  return {
    eligibleCount: eligible,
    groupCount,
    targetSizes,
    summaryKind: largerGroups === 0 ? 'even' : 'uneven',
    baseSize,
    largerGroups,
    smallerGroups,
    sizeValue,
  };
}

interface ActiveRule {
  rule: Rule;
  a: string;
  b: string;
}

function activeRules(rules: Rule[], present: Map<string, Student>, strength: 'must' | 'prefer'): ActiveRule[] {
  return rules
    .filter((rule) => rule.strength === strength && rule.a !== rule.b && present.has(rule.a) && present.has(rule.b))
    .map((rule) => ({ rule, a: rule.a, b: rule.b }));
}

/**
 * Independent hard-constraint validator. It does not trust the engine: it re-checks completeness,
 * group shape, mandatory together/apart rules and fixed assignments from scratch.
 */
export function validateArrangement(groups: Group[], students: Student[], plan: GroupPlan): ArrangementValidation {
  const present = new Map(students.filter((student) => !student.absent).map((student) => [student.id, student]));
  const allStudents = new Map(students.map((student) => [student.id, student]));
  const violations: Violation[] = [];
  const loc = new Map<string, number>();
  const duplicates = new Set<string>();
  const unknown = new Set<string>();
  const absentPlaced = new Set<string>();
  let assignedCount = 0;

  groups.forEach((group, groupIndex) => {
    if (group.studentIds.length === 0) violations.push({ code: 'empty-group', groupIndex });
    for (const studentId of group.studentIds) {
      const known = allStudents.get(studentId);
      if (!known) {
        if (!unknown.has(studentId)) {
          unknown.add(studentId);
          violations.push({ code: 'unknown-student', studentId, groupIndex });
        }
        continue;
      }
      if (known.absent) {
        if (!absentPlaced.has(studentId)) {
          absentPlaced.add(studentId);
          violations.push({ code: 'absent-student', studentId, groupIndex });
        }
        continue;
      }
      if (loc.has(studentId)) {
        if (!duplicates.has(studentId)) {
          duplicates.add(studentId);
          violations.push({ code: 'duplicate-student', studentId, groupIndex });
        }
        continue;
      }
      loc.set(studentId, groupIndex);
      assignedCount += 1;
    }
  });

  for (const studentId of present.keys()) {
    if (!loc.has(studentId)) violations.push({ code: 'missing-student', studentId });
  }

  const expected = expectedGroupCount(plan, present.size);
  if (groups.length !== expected) {
    violations.push({ code: 'wrong-group-count', expectedGroup: expected, groupIndex: groups.length });
  }

  const mustRules = activeRules(plan.rules, present, 'must');
  let mandatorySatisfied = 0;

  for (const { rule, a, b } of mustRules) {
    const groupA = loc.get(a);
    const groupB = loc.get(b);
    if (rule.kind === 'together') {
      if (groupA !== undefined && groupA === groupB) {
        mandatorySatisfied += 1;
      } else {
        violations.push({
          code: 'mandatory-together',
          ruleId: rule.id,
          studentId: a,
          otherStudentId: b,
          groupIndex: groupA ?? groupB,
        });
      }
    } else if (groupA !== undefined && groupB !== undefined && groupA === groupB) {
      violations.push({
        code: 'mandatory-apart',
        ruleId: rule.id,
        studentId: a,
        otherStudentId: b,
        groupIndex: groupA,
      });
    } else {
      mandatorySatisfied += 1;
    }
  }

  const activeFixed = plan.fixed.filter((entry) => present.has(entry.studentId));
  for (const fixed of activeFixed) {
    const placed = loc.get(fixed.studentId);
    if (placed === fixed.group - 1) {
      mandatorySatisfied += 1;
    } else {
      violations.push({
        code: 'fixed-assignment',
        studentId: fixed.studentId,
        expectedGroup: fixed.group,
        groupIndex: placed,
      });
    }
  }

  const preferRules = activeRules(plan.rules, present, 'prefer');
  const unsatisfied: UnsatisfiedPreference[] = [];
  let preferenceSatisfied = 0;
  for (const { rule, a, b } of preferRules) {
    const groupA = loc.get(a);
    const groupB = loc.get(b);
    let ok: boolean;
    if (rule.kind === 'together') {
      ok = groupA !== undefined && groupA === groupB;
    } else {
      ok = !(groupA !== undefined && groupA === groupB);
    }
    if (ok) preferenceSatisfied += 1;
    else unsatisfied.push({ ruleId: rule.id, kind: rule.kind, a, b });
  }

  return {
    complete: violations.every((violation) => violation.code === 'fixed-assignment' || violation.code.startsWith('mandatory-')),
    valid: violations.length === 0,
    eligibleCount: present.size,
    assignedCount,
    violations,
    mandatory: {
      total: mustRules.length + activeFixed.length,
      satisfied: mandatorySatisfied,
      ok: violations.length === 0,
    },
    preferences: {
      total: preferRules.length,
      satisfied: preferenceSatisfied,
      unsatisfied,
    },
  };
}

interface LevelGroupStats {
  count: number;
  sum: number;
  sumSquares: number;
}

export function evaluateLevelMode(
  groups: Group[],
  students: Student[],
  mode: GroupingMode,
): { withinVariance: number; overallVariance: number; mixedGroups: number; assessable: boolean } {
  const byId = new Map(students.map((student) => [student.id, student]));
  const allLevels: number[] = [];
  const stats: LevelGroupStats[] = [];
  let mixedGroups = 0;
  for (const group of groups) {
    const levels: number[] = [];
    for (const id of group.studentIds) {
      const level = byId.get(id)?.supportLevel;
      if (typeof level === 'number') {
        levels.push(level);
        allLevels.push(level);
      }
    }
    if (new Set(levels).size >= 2) mixedGroups += 1;
    const sum = levels.reduce((total, value) => total + value, 0);
    stats.push({
      count: levels.length,
      sum,
      sumSquares: levels.reduce((total, value) => total + value * value, 0),
    });
  }
  const n = allLevels.length;
  const overallMean = n > 0 ? allLevels.reduce((a, b) => a + b, 0) / n : 0;
  const overallVariance =
    n > 0 ? allLevels.reduce((total, value) => total + (value - overallMean) ** 2, 0) / n : 0;
  let withinTotal = 0;
  let withinCount = 0;
  for (const group of stats) {
    if (group.count === 0) continue;
    const mean = group.sum / group.count;
    const variance = Math.max(0, group.sumSquares / group.count - mean * mean);
    withinTotal += variance * group.count;
    withinCount += group.count;
  }
  const withinVariance = withinCount > 0 ? withinTotal / withinCount : 0;
  const assessable = n >= 2 && stats.filter((group) => group.count > 0).length >= 2 && mode !== 'random';
  return { withinVariance, overallVariance, mixedGroups, assessable };
}

function levelModeMet(
  groups: Group[],
  students: Student[],
  mode: GroupingMode,
): { met: boolean | null; withinVariance: number; overallVariance: number } {
  if (mode !== 'similar' && mode !== 'mixed') {
    return { met: null, withinVariance: 0, overallVariance: 0 };
  }
  const stats = evaluateLevelMode(groups, students, mode);
  if (!stats.assessable) return { met: null, withinVariance: stats.withinVariance, overallVariance: stats.overallVariance };
  if (stats.overallVariance <= 1e-9) {
    return { met: true, withinVariance: stats.withinVariance, overallVariance: stats.overallVariance };
  }
  if (mode === 'similar') {
    return {
      met: stats.withinVariance <= stats.overallVariance * 0.65 + 1e-9,
      withinVariance: stats.withinVariance,
      overallVariance: stats.overallVariance,
    };
  }
  return {
    met:
      stats.withinVariance >= stats.overallVariance * 0.72 - 1e-9 &&
      stats.mixedGroups * 2 >= groups.filter((group) => group.studentIds.length > 1).length,
    withinVariance: stats.withinVariance,
    overallVariance: stats.overallVariance,
  };
}

export function summarizeArrangement(
  groups: Group[],
  students: Student[],
  plan: GroupPlan,
  history: Arrangement[],
): Diagnostics {
  const validation = validateArrangement(groups, students, plan);
  const sizes = groups.map((group) => group.studentIds.length);
  const groupCount = groups.length;
  const expected = expectedGroupCount(plan, validation.eligibleCount);
  const minSize = sizes.length > 0 ? Math.min(...sizes) : 0;
  const maxSize = sizes.length > 0 ? Math.max(...sizes) : 0;
  const sizeSpread = maxSize - minSize;
  const evenlyBalanced = groupCount > 0 && sizeSpread <= 1;

  const presentIds = new Set(students.filter((student) => !student.absent).map((student) => student.id));
  const pairCounts = buildPairCounts(history);
  let repeatedPairs = 0;
  let repeatedPairInstances = 0;
  for (const key of allPairsInGroups(groups)) {
    const [a, b] = key.split('\u0000');
    if (!a || !b || !presentIds.has(a) || !presentIds.has(b)) continue;
    const count = pairCounts.counts.get(key) ?? 0;
    if (count > 0) {
      repeatedPairs += 1;
      repeatedPairInstances += count;
    }
  }

  const tagTotals = new Map<string, number>();
  for (const student of students) {
    if (!presentIds.has(student.id)) continue;
    for (const tag of new Set(student.tags)) tagTotals.set(tag, (tagTotals.get(tag) ?? 0) + 1);
  }
  let maxTagSpread = 0;
  for (const [tag, total] of tagTotals) {
    if (total < 2 || groupCount < 2) continue;
    const counts = groups.map(
      (group) =>
        new Set(
          group.studentIds
            .map((id) => students.find((student) => student.id === id))
            .filter((student): student is Student => !!student && presentIds.has(student.id) && student.tags.includes(tag)),
        ).size,
    );
    const presentCounts = counts.filter((_, index) => groups[index] && groups[index]!.studentIds.length > 0);
    if (presentCounts.length < 2) continue;
    const spread = Math.max(...presentCounts) - Math.min(...presentCounts);
    if (spread > maxTagSpread) maxTagSpread = spread;
  }
  const tagBalanced = maxTagSpread <= 1;
  const level = levelModeMet(groups, students, plan.mode);

  const unresolvedSoft: string[] = [];
  if (!evenlyBalanced) unresolvedSoft.push('size');
  if (plan.balanceTags && !tagBalanced) unresolvedSoft.push('tags');
  for (const preference of validation.preferences.unsatisfied) unresolvedSoft.push(`preference:${preference.ruleId}`);
  if ((plan.mode === 'similar' || plan.mode === 'mixed') && level.met === false) unresolvedSoft.push('levels');

  return {
    validation,
    sizes,
    groupCount,
    expectedGroupCount: expected,
    minSize,
    maxSize,
    sizeSpread,
    evenlyBalanced,
    repeatedPairs,
    repeatedPairInstances,
    tagBalanced,
    maxTagSpread,
    levelMode: plan.mode,
    modeMet: level.met,
    unresolvedSoft,
  };
}
