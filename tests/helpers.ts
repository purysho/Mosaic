import type {
  Arrangement,
  Group,
  GroupPlan,
  GroupingMode,
  Rule,
  Student,
  SupportLevel,
} from '../src/domain/types';
import { generateArrangement } from '../src/engine/engine';

export function makeStudent(
  id: string,
  name: string,
  overrides: Partial<Student> = {},
): Student {
  return {
    id,
    name,
    supportLevel: null,
    participation: 'any',
    tags: [],
    notes: '',
    absent: false,
    ...overrides,
  };
}

export function makeStudents(count: number, prefix = 'Student'): Student[] {
  return Array.from({ length: count }, (_, index) =>
    makeStudent(`s${index + 1}`, `${prefix} ${index + 1}`),
  );
}

export function makeLeveledStudents(groupsOfLevels: SupportLevel[]): Student[] {
  const result: Student[] = [];
  let index = 0;
  for (const level of groupsOfLevels) {
    index += 1;
    result.push(makeStudent(`s${index}`, `Level ${level} student ${index}`, { supportLevel: level }));
  }
  return result;
}

export function makePlan(overrides: Partial<GroupPlan> = {}): GroupPlan {
  return {
    mode: 'balanced',
    sizing: { kind: 'count', value: 3 },
    seed: 'mosaic-test',
    balanceTags: false,
    avoidRepeats: false,
    rules: [],
    fixed: [],
    ...overrides,
  };
}

export function rule(
  id: string,
  kind: Rule['kind'],
  strength: Rule['strength'],
  a: string,
  b: string,
): Rule {
  return { id, kind, strength, a, b };
}

export function allStudentIds(groups: Group[]): string[] {
  return groups.flatMap((group) => group.studentIds);
}

export function groupSizes(groups: Group[]): number[] {
  return groups.map((group) => group.studentIds.length);
}

export function makeArrangement(
  id: string,
  groups: string[][],
  planOverrides: Partial<GroupPlan> = {},
): Arrangement {
  return {
    id,
    plan: makePlan(planOverrides),
    groups: groups.map((studentIds, index) => ({
      id: `g${index + 1}`,
      name: '',
      locked: false,
      studentIds,
    })),
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

export function generateOrThrow(
  students: Student[],
  plan: GroupPlan,
  history: Arrangement[] = [],
  options: Parameters<typeof generateArrangement>[3] = {},
) {
  const result = generateArrangement(students, plan, history, options);
  if (result.status !== 'ok') {
    throw new Error(`Expected generation to succeed, got ${result.code}`);
  }
  return result;
}

export function withMode(mode: GroupingMode): Partial<GroupPlan> {
  return { mode };
}
