import type {
  AppState,
  Arrangement,
  Classroom,
  FixedAssignment,
  Group,
  GroupPlan,
  Rule,
  Student,
  SupportLevel,
} from '../domain/types';
import { APP_VERSION, MAX_NAME_LENGTH, MAX_TEXT_LENGTH, cleanText, defaultPlan } from '../domain/factory';

type UnknownRecord = Record<string, unknown>;

export class BackupError extends Error {
  constructor(public code: string) {
    super(code);
    this.name = 'BackupError';
  }
}

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function safeId(value: unknown, prefix: string): string {
  if (typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value)) return value;
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
}

function parseStudent(raw: unknown): Student | null {
  if (!isRecord(raw)) return null;
  const name = cleanText(raw.name, MAX_NAME_LENGTH);
  if (!name) return null;
  const level = raw.supportLevel === 1 || raw.supportLevel === 2 || raw.supportLevel === 3 ? (raw.supportLevel as SupportLevel) : null;
  const participation = raw.participation === 'small' || raw.participation === 'large' ? raw.participation : 'any';
  const tags = Array.isArray(raw.tags)
    ? [...new Set(raw.tags.map((tag) => cleanText(tag, 30)).filter(Boolean))].slice(0, 8)
    : [];
  return {
    id: safeId(raw.id, 'stu'),
    name,
    supportLevel: level,
    participation,
    tags,
    notes: cleanText(raw.notes, MAX_TEXT_LENGTH),
    absent: raw.absent === true,
  };
}

function parseRule(raw: unknown, validIds: Set<string>): Rule | null {
  if (!isRecord(raw)) return null;
  const kind = raw.kind === 'together' || raw.kind === 'apart' ? raw.kind : null;
  const strength = raw.strength === 'must' || raw.strength === 'prefer' ? raw.strength : null;
  if (!kind || !strength || typeof raw.a !== 'string' || typeof raw.b !== 'string') return null;
  if (raw.a === raw.b || !validIds.has(raw.a) || !validIds.has(raw.b)) return null;
  return { id: safeId(raw.id, 'rule'), kind, strength, a: raw.a, b: raw.b };
}

function parseFixed(raw: unknown, validIds: Set<string>): FixedAssignment | null {
  if (!isRecord(raw) || typeof raw.studentId !== 'string' || !validIds.has(raw.studentId)) return null;
  if (typeof raw.group !== 'number' || !Number.isInteger(raw.group)) return null;
  return { id: safeId(raw.id, 'fix'), studentId: raw.studentId, group: raw.group };
}

function parsePlan(raw: unknown, students: Student[]): GroupPlan {
  const fallback = defaultPlan();
  if (!isRecord(raw)) return fallback;
  const ids = new Set(students.map((student) => student.id));
  const mode = raw.mode === 'similar' || raw.mode === 'mixed' || raw.mode === 'random' ? raw.mode : 'balanced';
  const sizingRaw = isRecord(raw.sizing) ? raw.sizing : {};
  const kind = sizingRaw.kind === 'size' ? 'size' : 'count';
  const rules = Array.isArray(raw.rules)
    ? raw.rules.map((item) => parseRule(item, ids)).filter((rule): rule is Rule => !!rule).slice(0, 500)
    : [];
  const fixed = Array.isArray(raw.fixed)
    ? raw.fixed.map((item) => parseFixed(item, ids)).filter((item): item is FixedAssignment => !!item).slice(0, 200)
    : [];
  return {
    mode,
    sizing: { kind, value: clampInt(sizingRaw.value, kind === 'count' ? 4 : 4, 1, 150) },
    seed: cleanText(raw.seed, 40) || fallback.seed,
    balanceTags: raw.balanceTags !== false,
    avoidRepeats: raw.avoidRepeats !== false,
    rules,
    fixed,
  };
}

function parseGroups(raw: unknown, validIds: Set<string>): Group[] {
  if (!Array.isArray(raw) || raw.length > 150) return [];
  const seen = new Set<string>();
  return raw.map((item, index) => {
    const group = isRecord(item) ? item : {};
    const studentIds = Array.isArray(group.studentIds)
      ? group.studentIds.filter((id): id is string => typeof id === 'string' && validIds.has(id) && !seen.has(id) && !!seen.add(id))
      : [];
    return {
      id: safeId(group.id, `group-${index + 1}`),
      name: cleanText(group.name, 50),
      locked: group.locked === true,
      studentIds,
    };
  });
}

function parseArrangement(raw: unknown, students: Student[]): Arrangement | null {
  if (!isRecord(raw)) return null;
  const validIds = new Set(students.map((student) => student.id));
  const groups = parseGroups(raw.groups, validIds);
  if (groups.length === 0) return null;
  const created = typeof raw.createdAt === 'string' && !Number.isNaN(Date.parse(raw.createdAt)) ? raw.createdAt : new Date().toISOString();
  return {
    id: safeId(raw.id, 'arr'),
    plan: parsePlan(raw.plan, students),
    groups,
    createdAt: created,
    ...(typeof raw.savedAt === 'string' && !Number.isNaN(Date.parse(raw.savedAt)) ? { savedAt: raw.savedAt } : {}),
  };
}

function parseClassroom(raw: unknown): Classroom | null {
  if (!isRecord(raw)) return null;
  const name = cleanText(raw.name, MAX_NAME_LENGTH) || 'Class';
  const students = Array.isArray(raw.students)
    ? raw.students.map(parseStudent).filter((student): student is Student => !!student).slice(0, 150)
    : [];
  // Ensure unique student IDs.
  const used = new Set<string>();
  for (const student of students) {
    while (used.has(student.id)) student.id = `${student.id}-${used.size}`;
    used.add(student.id);
  }
  const plan = parsePlan(raw.plan, students);
  const arrangement = parseArrangement(raw.arrangement, students);
  const history = Array.isArray(raw.history)
    ? raw.history.map((item) => parseArrangement(item, students)).filter((item): item is Arrangement => !!item).slice(0, 40)
    : [];
  const created = typeof raw.createdAt === 'string' && !Number.isNaN(Date.parse(raw.createdAt)) ? raw.createdAt : new Date().toISOString();
  return {
    id: safeId(raw.id, 'cls'),
    name,
    students,
    plan,
    arrangement,
    history,
    historyLimit: [5, 10, 20, 40].includes(Number(raw.historyLimit)) ? Number(raw.historyLimit) : 10,
    createdAt: created,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : created,
  };
}

function parseState(raw: unknown): AppState {
  if (!isRecord(raw)) throw new BackupError('INVALID_JSON_ROOT');
  const schema = raw.schemaVersion;
  if (typeof schema !== 'number' || schema < 1 || schema > 2) throw new BackupError('UNSUPPORTED_SCHEMA');
  if (!Array.isArray(raw.classes)) throw new BackupError('INVALID_CLASSES');
  const classes = raw.classes.map(parseClassroom).filter((item): item is Classroom => !!item).slice(0, 200);
  const classIds = new Set(classes.map((item) => item.id));
  const selected = typeof raw.selectedClassId === 'string' && classIds.has(raw.selectedClassId) ? raw.selectedClassId : (classes[0]?.id ?? null);
  const settingsRaw = isRecord(raw.settings) ? raw.settings : {};
  const locale = settingsRaw.locale === 'zh-Hans' ? 'zh-Hans' : 'en-GB';
  const theme = settingsRaw.theme === 'light' || settingsRaw.theme === 'dark' ? settingsRaw.theme : 'system';
  // v1 stored classes with an optional name field on students, which v2's display name supersedes.
  return { schemaVersion: 2, classes, selectedClassId: selected, settings: { locale, theme } };
}

export interface BackupEnvelope {
  app: 'Mosaic';
  kind: 'backup';
  version: typeof APP_VERSION;
  exportedAt: string;
  data: AppState;
}

export function createBackup(state: AppState): string {
  const envelope: BackupEnvelope = {
    app: 'Mosaic',
    kind: 'backup',
    version: APP_VERSION,
    exportedAt: new Date().toISOString(),
    data: state,
  };
  return JSON.stringify(envelope, null, 2);
}

/** Validates and migrates a backup or stored state. Never executes or trusts imported content. */
export function parseBackup(input: string): AppState {
  if (input.length > 4_000_000) throw new BackupError('BACKUP_TOO_LARGE');
  let raw: unknown;
  try {
    raw = JSON.parse(input);
  } catch {
    throw new BackupError('INVALID_JSON');
  }
  if (!isRecord(raw)) throw new BackupError('INVALID_JSON_ROOT');
  if (raw.app !== undefined && raw.app !== 'Mosaic') throw new BackupError('NOT_MOSAIC_BACKUP');
  if (raw.kind !== undefined && raw.kind !== 'backup') throw new BackupError('NOT_MOSAIC_BACKUP');
  if (raw.version !== undefined && typeof raw.version === 'string') {
    const major = Number(raw.version.split('.')[0]);
    if (Number.isFinite(major) && major > 1) throw new BackupError('BACKUP_FUTURE_VERSION');
  }
  const candidate = raw.data !== undefined ? raw.data : raw;
  return parseState(candidate);
}

export function migrateStoredState(raw: unknown): AppState {
  return parseState(raw);
}
