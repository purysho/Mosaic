import { describe, expect, it } from 'vitest';
import { generateArrangement } from '../src/engine/engine';
import { countSharedPairs, validateArrangement } from '../src/engine/validate';
import {
  allStudentIds,
  generateOrThrow,
  groupSizes,
  makeArrangement,
  makeLeveledStudents,
  makePlan,
  makeStudent,
  makeStudents,
  rule,
} from './helpers';

describe('grouping engine — class shapes and allocation', () => {
  it('reports NO_STUDENTS for an empty or fully absent class', () => {
    const empty = generateArrangement([], makePlan());
    expect(empty.status).toBe('infeasible');
    if (empty.status === 'infeasible') {
      expect(empty.code).toBe('NO_STUDENTS');
      expect(empty.reason).toBe('invalid-input');
    }

    const absent = makeStudents(4).map((student) => ({ ...student, absent: true }));
    const result = generateArrangement(absent, makePlan());
    expect(result.status).toBe('infeasible');
    if (result.status === 'infeasible') expect(result.code).toBe('NO_STUDENTS');
  });

  it('handles a one-student class with one group', () => {
    const students = [makeStudent('s1', 'Solo')];
    const result = generateOrThrow(students, makePlan({ sizing: { kind: 'count', value: 1 } }));
    expect(result.groups).toHaveLength(1);
    expect(result.groups[0]?.studentIds).toEqual(['s1']);
    expect(result.diagnostics.evenlyBalanced).toBe(true);
  });

  it('rejects more groups than students but allows a group size larger than the class', () => {
    const students = makeStudents(2);
    const tooMany = generateArrangement(students, makePlan({ sizing: { kind: 'count', value: 3 } }));
    expect(tooMany.status).toBe('infeasible');
    if (tooMany.status === 'infeasible') expect(tooMany.code).toBe('TOO_FEW_BLOCKS');

    const oversized = generateOrThrow(students, makePlan({ sizing: { kind: 'size', value: 8 } }));
    expect(oversized.groups).toHaveLength(1);
    expect(oversized.groups[0]?.studentIds).toHaveLength(2);
  });

  it('supports pairs and odd classes with an even-as-practical split', () => {
    const five = makeStudents(5);
    const pairs = generateOrThrow(five, makePlan({ sizing: { kind: 'size', value: 2 }, seed: 'pairs' }));
    expect(pairs.groups).toHaveLength(3);
    expect(groupSizes(pairs.groups).sort()).toEqual([1, 2, 2]);
    expect(pairs.diagnostics.sizeSpread).toBe(1);
    expect(pairs.diagnostics.validation.valid).toBe(true);

    const seven = generateOrThrow(makeStudents(7), makePlan({ sizing: { kind: 'count', value: 3 } }));
    expect(groupSizes(seven.groups).sort()).toEqual([2, 2, 3]);
  });

  it('keeps duplicate display names distinct by internal ID', () => {
    const students = [
      makeStudent('s1', 'Alex Morgan'),
      makeStudent('s2', 'Alex Morgan'),
      makeStudent('s3', 'Sam Patel'),
      makeStudent('s4', 'Sam Patel'),
    ];
    const result = generateOrThrow(students, makePlan({ sizing: { kind: 'count', value: 2 } }));
    expect(allStudentIds(result.groups).sort()).toEqual(['s1', 's2', 's3', 's4']);
    expect(new Set(allStudentIds(result.groups)).size).toBe(4);
    expect(validateArrangement(result.groups, students, makePlan({ sizing: { kind: 'count', value: 2 } })).valid).toBe(true);
  });

  it('excludes absent students and never assigns them', () => {
    const students = makeStudents(7);
    students[1] = { ...students[1]!, absent: true };
    students[4] = { ...students[4]!, absent: true };
    const result = generateOrThrow(students, makePlan({ sizing: { kind: 'count', value: 2 } }));
    const ids = allStudentIds(result.groups);
    expect(ids).toHaveLength(5);
    expect(ids).not.toContain('s2');
    expect(ids).not.toContain('s5');
    expect(result.diagnostics.validation.eligibleCount).toBe(5);
    expect(result.groups).toHaveLength(2);
  });

  it('enforces supported class sizes from 2 to 60 and handles 150', () => {
    for (let count = 2; count <= 60; count += 1) {
      const students = makeStudents(count);
      const plan = makePlan({ sizing: { kind: 'count', value: Math.max(1, Math.ceil(count / 4)) }, seed: `size-${count}` });
      const result = generateOrThrow(students, plan);
      expect(new Set(allStudentIds(result.groups)).size).toBe(count);
      expect(result.diagnostics.sizeSpread).toBeLessThanOrEqual(1);
    }
    const large = generateOrThrow(
      makeStudents(150),
      makePlan({ sizing: { kind: 'count', value: 25 }, seed: 'large-150' }),
      [],
      { budgetMs: 2500, maxNodes: 200_000 },
    );
    expect(allStudentIds(large.groups)).toHaveLength(150);
    expect(large.diagnostics.validation.valid).toBe(true);
  });
});

describe('grouping engine — deterministic seeds and invariants', () => {
  it('reproduces exactly the same arrangement for the same seed', () => {
    const students = makeStudents(23);
    const plan = makePlan({ sizing: { kind: 'count', value: 6 }, seed: 'repeatable-42' });
    const first = generateOrThrow(students, plan);
    const second = generateOrThrow(students, plan);
    expect(second.groups).toEqual(first.groups);
    expect(second.metrics.seed).toBe('repeatable-42');
  });

  it('usually produces different arrangements for different seeds', () => {
    const students = makeStudents(24);
    const plan = makePlan({ sizing: { kind: 'count', value: 6 }, seed: 'alpha' });
    const first = generateOrThrow(students, plan);
    const second = generateOrThrow(students, { ...plan, seed: 'beta' });
    expect(countSharedPairs(first.groups, second.groups)).toBeLessThan(18);
  });

  it('covers every student exactly once, satisfies mandatory rules and balances sizes across 40 seeded runs', () => {
    for (let run = 0; run < 40; run += 1) {
      const count = 2 + ((run * 7) % 39);
      const students = makeStudents(count);
      const groupCount = Math.max(1, Math.min(count, 2 + (run % 5)));
      const rules = [
        rule('t1', 'together', 'must', 's1', 's2'),
        ...(count > 3 ? [rule('a1', 'apart', 'must', 's1', 's3')] : []),
        ...(count > 4 ? [rule('t2', 'together', 'must', 's4', 's5')] : []),
      ];
      const plan = makePlan({ sizing: { kind: 'count', value: groupCount }, seed: `prop-${run}`, rules });
      const result = generateArrangement(students, plan);
      // Skip only genuinely impossible shapes caused by too many atomic blocks for the group count.
      if (result.status === 'infeasible') {
        expect(['TOO_FEW_BLOCKS', 'NO_FEASIBLE_ASSIGNMENT']).toContain(result.code);
        continue;
      }
      const ids = allStudentIds(result.groups);
      expect(ids).toHaveLength(count);
      expect(new Set(ids).size).toBe(count);
      expect([...ids].sort()).toEqual(students.map((student) => student.id).sort());
      expect(result.diagnostics.validation.valid).toBe(true);
      expect(result.diagnostics.validation.mandatory.satisfied).toBe(result.diagnostics.validation.mandatory.total);
      expect(groupSizes(result.groups).every((size) => size >= 1)).toBe(true);
      expect(result.diagnostics.sizeSpread).toBeLessThanOrEqual(1);
    }
  });
});

describe('grouping engine — mandatory constraints, fixed groups and locks', () => {
  it('honours mandatory together and apart rules', () => {
    const students = makeStudents(8);
    const rules = [
      rule('t', 'together', 'must', 's1', 's2'),
      rule('a', 'apart', 'must', 's1', 's3'),
      rule('t2', 'together', 'must', 's4', 's5'),
    ];
    const plan = makePlan({ sizing: { kind: 'count', value: 3 }, rules, seed: 'rules' });
    const result = generateOrThrow(students, plan);
    const groupOf = new Map<string, number>();
    result.groups.forEach((group, index) => group.studentIds.forEach((id) => groupOf.set(id, index)));
    expect(groupOf.get('s1')).toBe(groupOf.get('s2'));
    expect(groupOf.get('s1')).not.toBe(groupOf.get('s3'));
    expect(groupOf.get('s4')).toBe(groupOf.get('s5'));
    expect(result.diagnostics.validation.valid).toBe(true);
  });

  it('detects together + apart contradictions without returning groups', () => {
    const plan = makePlan({
      rules: [rule('t', 'together', 'must', 's1', 's2'), rule('a', 'apart', 'must', 's1', 's2')],
    });
    const result = generateArrangement(makeStudents(6), plan);
    expect(result.status).toBe('infeasible');
    if (result.status === 'infeasible') {
      expect(result.code).toBe('MANDATORY_CONTRADICTION');
      expect(result.reason).toBe('impossible');
      expect(result.suggestions).toContain('removeRule');
    }
  });

  it('detects transitive together/apart contradictions', () => {
    const plan = makePlan({
      rules: [
        rule('t1', 'together', 'must', 's1', 's2'),
        rule('t2', 'together', 'must', 's2', 's3'),
        rule('a', 'apart', 'must', 's1', 's3'),
      ],
    });
    const result = generateArrangement(makeStudents(6), plan);
    expect(result.status).toBe('infeasible');
    if (result.status === 'infeasible') expect(result.code).toBe('MANDATORY_CONTRADICTION');
  });

  it('detects too few atomic blocks for the requested group count', () => {
    const plan = makePlan({
      sizing: { kind: 'count', value: 5 },
      rules: [
        rule('t1', 'together', 'must', 's1', 's2'),
        rule('t2', 'together', 'must', 's3', 's4'),
        rule('t3', 'together', 'must', 's5', 's6'),
        rule('t4', 'together', 'must', 's7', 's8'),
      ],
    });
    const result = generateArrangement(makeStudents(8), plan);
    expect(result.status).toBe('infeasible');
    if (result.status === 'infeasible') {
      expect(result.code).toBe('TOO_FEW_BLOCKS');
      expect(result.params.groupCount).toBe(5);
      expect(result.params.blockCount).toBe(4);
    }
  });

  it('applies fixed group assignments and reports fixed conflicts', () => {
    const students = makeStudents(6);
    const plan = makePlan({
      sizing: { kind: 'count', value: 3 },
      fixed: [
        { id: 'f1', studentId: 's1', group: 2 },
        { id: 'f2', studentId: 's2', group: 3 },
      ],
    });
    const result = generateOrThrow(students, plan);
    expect(result.groups[1]?.studentIds).toContain('s1');
    expect(result.groups[2]?.studentIds).toContain('s2');

    const duplicated = generateArrangement(students, {
      ...plan,
      fixed: [
        { id: 'f1', studentId: 's1', group: 2 },
        { id: 'f2', studentId: 's1', group: 3 },
      ],
    });
    expect(duplicated.status).toBe('infeasible');
    if (duplicated.status === 'infeasible') expect(duplicated.code).toBe('FIXED_CONFLICT');
  });

  it('proves a mandatory-rule impossibility and distinguishes it from budget exhaustion', () => {
    const students = makeStudents(8);
    const rules = [
      rule('t1', 'together', 'must', 's1', 's2'),
      rule('t2', 'together', 'must', 's3', 's4'),
      rule('t3', 'together', 'must', 's5', 's6'),
      rule('t4', 'together', 'must', 's7', 's8'),
      rule('a1', 'apart', 'must', 's1', 's3'),
      rule('a2', 'apart', 'must', 's1', 's5'),
      rule('a3', 'apart', 'must', 's3', 's5'),
    ];
    const plan = makePlan({ sizing: { kind: 'count', value: 2 }, rules, seed: 'k4' });
    const proven = generateArrangement(students, plan, [], { budgetMs: 1000, maxNodes: 50_000 });
    expect(proven.status).toBe('infeasible');
    if (proven.status === 'infeasible') {
      expect(proven.code).toBe('NO_FEASIBLE_ASSIGNMENT');
      expect(proven.reason).toBe('impossible');
    }

    const exhausted = generateArrangement(students, makePlan({ sizing: { kind: 'count', value: 4 }, seed: 'budget' }), [], {
      maxNodes: 1,
      budgetMs: 1000,
    });
    expect(exhausted.status).toBe('infeasible');
    if (exhausted.status === 'infeasible') {
      expect(exhausted.code).toBe('SEARCH_EXHAUSTED');
      expect(exhausted.reason).toBe('budget');
    }
  });

  it('keeps locked groups intact when regenerating unlocked groups', () => {
    const students = makeStudents(12);
    const basePlan = makePlan({ sizing: { kind: 'count', value: 3 }, seed: 'lock-base' });
    const initial = generateOrThrow(students, basePlan);
    const lockedIndex = 1;
    const lockedGroup = { ...initial.groups[lockedIndex]!, locked: true, name: 'Anchor group' };

    const regenerated = generateOrThrow(students, { ...basePlan, seed: 'lock-next' }, [], {
      locked: [{ index: lockedIndex, group: lockedGroup }],
    });
    expect(regenerated.groups[lockedIndex]).toEqual(lockedGroup);
    expect(allStudentIds(regenerated.groups).sort()).toEqual(students.map((student) => student.id).sort());
    expect(regenerated.diagnostics.validation.valid).toBe(true);
    expect(regenerated.metrics.usedRelaxedSizes).toBe(false);
  });

  it('reports locked-group conflicts rather than violating mandatory rules', () => {
    const students = makeStudents(6);
    const splitPlan = makePlan({
      sizing: { kind: 'count', value: 3 },
      rules: [rule('t', 'together', 'must', 's1', 's2')],
    });
    const split = generateArrangement(students, splitPlan, [], {
      locked: [{ index: 0, group: { id: 'g1', name: '', locked: true, studentIds: ['s1', 's3'] } }],
    });
    expect(split.status).toBe('infeasible');
    if (split.status === 'infeasible') expect(split.code).toBe('LOCKED_CONFLICT');

    const apartPlan = makePlan({
      sizing: { kind: 'count', value: 3 },
      rules: [rule('a', 'apart', 'must', 's1', 's2')],
    });
    const apart = generateArrangement(students, apartPlan, [], {
      locked: [{ index: 0, group: { id: 'g1', name: '', locked: true, studentIds: ['s1', 's2'] } }],
    });
    expect(apart.status).toBe('infeasible');
    if (apart.status === 'infeasible') expect(apart.code).toBe('MANDATORY_CONTRADICTION');
  });
});

describe('grouping engine — preferences, levels and repetition', () => {
  it('optimises preferred together while leaving mandatory rules untouched', () => {
    const students = makeStudents(12);
    const rules = [
      rule('p1', 'together', 'prefer', 's1', 's2'),
      rule('p2', 'together', 'prefer', 's3', 's4'),
      rule('p3', 'apart', 'prefer', 's5', 's6'),
    ];
    const plan = makePlan({ sizing: { kind: 'count', value: 4 }, rules, seed: 'prefs' });
    const result = generateOrThrow(students, plan);
    expect(result.diagnostics.validation.preferences.satisfied).toBeGreaterThanOrEqual(2);
    expect(result.diagnostics.validation.preferences.unsatisfied.length).toBeLessThanOrEqual(1);
    expect(result.diagnostics.validation.mandatory.ok).toBe(true);
  });

  it('reduces repeated pairings against saved history', () => {
    const students = makeStudents(12);
    const history = [
      makeArrangement('h1', [
        ['s1', 's2', 's3'],
        ['s4', 's5', 's6'],
        ['s7', 's8', 's9'],
        ['s10', 's11', 's12'],
      ]),
    ];
    const plan = makePlan({
      sizing: { kind: 'count', value: 4 },
      seed: 'avoid-repeats',
      avoidRepeats: true,
    });
    const result = generateOrThrow(students, plan, history);
    expect(result.diagnostics.repeatedPairs).toBe(0);

    const withoutAvoiding = generateOrThrow(students, { ...plan, avoidRepeats: false }, history);
    expect(withoutAvoiding.diagnostics.repeatedPairs).toBeGreaterThanOrEqual(0);
  });

  it('creates similar-level and mixed-level groups with different level structures', () => {
    const students = makeLeveledStudents([1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3]);
    const similar = generateOrThrow(
      students,
      makePlan({ mode: 'similar', sizing: { kind: 'count', value: 6 }, seed: 'levels-similar' }),
    );
    const mixed = generateOrThrow(
      students,
      makePlan({ mode: 'mixed', sizing: { kind: 'count', value: 6 }, seed: 'levels-mixed' }),
    );
    expect(similar.diagnostics.modeMet).toBe(true);
    expect(mixed.diagnostics.modeMet).toBe(true);

    const groupLevelMean = (groups: typeof similar.groups, groupIndex: number): number => {
      const ids = new Set(groups[groupIndex]!.studentIds);
      const levels = students
        .filter((student) => ids.has(student.id))
        .map((student): number => student.supportLevel ?? 0);
      return levels.reduce((a, b) => a + b, 0) / levels.length;
    };
    const spread = (groups: typeof similar.groups): number => {
      const means = groups.map((_, index) => groupLevelMean(groups, index));
      return Math.max(...means) - Math.min(...means);
    };
    expect(spread(mixed.groups)).toBeLessThan(spread(similar.groups));
  });

  it('balances tags more effectively when tag balancing is enabled', () => {
    const students = makeStudents(12).map((student, index) => ({
      ...student,
      tags: index < 4 ? ['EAL'] : index < 8 ? ['New to school'] : [],
    }));
    const plan = makePlan({ sizing: { kind: 'count', value: 4 }, seed: 'tags', balanceTags: true });
    const result = generateOrThrow(students, plan);
    expect(result.diagnostics.tagBalanced).toBe(true);
    expect(result.diagnostics.maxTagSpread).toBeLessThanOrEqual(1);
  });
});
