import type {
  AppState,
  Classroom,
  GroupPlan,
  GroupingMode,
  Student,
  SupportLevel,
} from './types';
import { newId, nowIso, randomSeed } from './id';

export const APP_VERSION = '1.0.2';
export const MAX_STUDENTS_PER_CLASS = 150;
export const MAX_NAME_LENGTH = 80;
export const MAX_TEXT_LENGTH = 400;
export const MAX_IMPORT_BYTES = 2_000_000;
export const HISTORY_LIMITS = [5, 10, 20, 40] as const;

export function defaultPlan(): GroupPlan {
  return {
    mode: 'balanced',
    sizing: { kind: 'count', value: 4 },
    seed: randomSeed(),
    balanceTags: true,
    avoidRepeats: true,
    rules: [],
    fixed: [],
  };
}

export function createStudent(
  name = '',
  overrides: Partial<Student> = {},
): Student {
  return {
    id: newId('stu'),
    name,
    supportLevel: null,
    participation: 'any',
    tags: [],
    notes: '',
    absent: false,
    ...overrides,
  };
}

export function createClassroom(name: string, students: Student[] = []): Classroom {
  const timestamp = nowIso();
  return {
    id: newId('cls'),
    name,
    students,
    plan: defaultPlan(),
    arrangement: null,
    history: [],
    historyLimit: 10,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

export function defaultState(): AppState {
  return {
    schemaVersion: 2,
    classes: [],
    selectedClassId: null,
    settings: { locale: 'en-GB', theme: 'system' },
  };
}

/** Fictional class used for the one-click sample and docs/screenshots. */
export function createSampleClassroom(): Classroom {
  const raw: Array<[string, SupportLevel | null, Student['participation'], string[]]> = [
    ['Amara Okafor', null, 'any', ['EAL']],
    ['Ben Liu', 2, 'small', []],
    ['Chloe Martin', null, 'any', ['Young carer']],
    ['Darius Ahmed', 3, 'small', ['EAL']],
    ['Elif Yilmaz', null, 'large', []],
    ['Finn O’Connor', 2, 'any', []],
    ['Grace Mensah', null, 'any', []],
    ['Hugo Silva', 3, 'small', ['EAL']],
    ['Imani Clarke', null, 'large', []],
    ['Jonah Peters', 2, 'any', []],
    ['Keira Walsh', null, 'any', ['Young carer']],
    ['Leo Tanaka', null, 'any', []],
    ['Maya Patel', 3, 'any', ['EAL']],
    ['Noah Williams', null, 'large', []],
    ['Olivia Rossi', 2, 'any', []],
    ['Priya Shah', null, 'any', []],
    ['Quinn Baker', null, 'small', []],
    ['Rosa Jiménez', 3, 'any', ['EAL']],
    ['Samir Hassan', null, 'any', []],
    ['Tess Morgan', 2, 'any', []],
    ['Uma Nwosu', null, 'large', []],
    ['Victor Chen', null, 'any', []],
    ['Wren Taylor', null, 'any', []],
    ['Yusuf Ali', 3, 'small', ['EAL']],
  ];
  const students = raw.map(([name, supportLevel, participation, tags]) =>
    createStudent(name, { supportLevel, participation, tags }),
  );
  const byName = (name: string): string =>
    students.find((student) => student.name.startsWith(name))?.id ?? '';
  const sample = createClassroom('Year 7 — Cedar', students);
  sample.plan = {
    ...defaultPlan(),
    sizing: { kind: 'count', value: 6 },
    seed: '248136',
    rules: [
      { id: newId('rule'), kind: 'together', strength: 'must', a: byName('Amara'), b: byName('Darius') },
      { id: newId('rule'), kind: 'apart', strength: 'must', a: byName('Chloe'), b: byName('Keira') },
      { id: newId('rule'), kind: 'together', strength: 'prefer', a: byName('Ben'), b: byName('Jonah') },
      { id: newId('rule'), kind: 'apart', strength: 'prefer', a: byName('Priya'), b: byName('Quinn') },
    ],
  };
  students[3]!.notes = 'Fictional note: enjoys practical activities. Never shown in presentation.';
  return sample;
}

export function duplicateClassroom(source: Classroom, suffix: string): Classroom {
  return {
    ...structuredClone(source),
    id: newId('cls'),
    name: `${source.name}${suffix}`,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
}

export function duplicateGroupName(mode: GroupingMode, suffix: string): string {
  return `${mode}${suffix}`;
}

export function isLocale(value: unknown): value is AppState['settings']['locale'] {
  return value === 'en-GB' || value === 'zh-Hans';
}

export function isTheme(value: unknown): value is AppState['settings']['theme'] {
  return value === 'system' || value === 'light' || value === 'dark';
}

export function cleanText(value: unknown, maxLength = MAX_TEXT_LENGTH): string {
  if (typeof value !== 'string') return '';
  // Strip control characters except newlines and tabs; imported content is always rendered as text.
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').slice(0, maxLength).trim();
}
