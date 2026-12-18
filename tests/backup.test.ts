import { describe, expect, it } from 'vitest';
import type { AppState } from '../src/domain/types';
import { createBackup, migrateStoredState, parseBackup } from '../src/services/migrate';
import { createSampleClassroom, defaultState } from '../src/domain/factory';

function sampleState(): AppState {
  return {
    schemaVersion: 2,
    classes: [createSampleClassroom()],
    selectedClassId: null,
    settings: { locale: 'zh-Hans', theme: 'dark' },
  };
}

describe('versioned backup validation and restoration', () => {
  it('round-trips a versioned backup envelope', () => {
    const state = sampleState();
    state.selectedClassId = state.classes[0]!.id;
    const raw = createBackup(state);
    const envelope = JSON.parse(raw) as { app: string; kind: string; version: string; data: unknown };
    expect(envelope.app).toBe('Mosaic');
    expect(envelope.kind).toBe('backup');
    expect(envelope.version).toBe('1.0.2');
    expect(envelope.data).toBeTruthy();

    const restored = parseBackup(raw);
    expect(restored.schemaVersion).toBe(2);
    expect(restored.classes).toHaveLength(1);
    expect(restored.classes[0]!.name).toBe('Year 7 — Cedar');
    expect(restored.classes[0]!.students).toHaveLength(24);
    expect(restored.settings).toEqual({ locale: 'zh-Hans', theme: 'dark' });
    expect(restored.selectedClassId).toBe(state.selectedClassId);
  });

  it('accepts raw state backups as well as envelopes', () => {
    const state = sampleState();
    const raw = JSON.stringify(state);
    expect(parseBackup(raw).classes).toHaveLength(1);
  });

  it('rejects invalid JSON, non-Mosaic files and unsupported future versions', () => {
    const state = sampleState();
    expect(() => parseBackup('{not json')).toThrow('INVALID_JSON');
    expect(() => parseBackup('[]')).toThrow('INVALID_JSON_ROOT');
    expect(() => parseBackup('{"app":"OtherApp","data":{"schemaVersion":2,"classes":[]}}')).toThrow('NOT_MOSAIC_BACKUP');
    expect(() => parseBackup(JSON.stringify({ app: 'Mosaic', kind: 'backup', version: '2.0.0', data: state }))).toThrow('BACKUP_FUTURE_VERSION');
    expect(() => parseBackup(JSON.stringify({ app: 'Mosaic', kind: 'backup', version: '10.0.0', data: state }))).toThrow('BACKUP_FUTURE_VERSION');
    expect(() => parseBackup(JSON.stringify({ app: 'Mosaic', kind: 'backup', version: '1.0.0', data: state }))).not.toThrow();
    expect(() => parseBackup(JSON.stringify({ schemaVersion: 99, classes: [] }))).toThrow('UNSUPPORTED_SCHEMA');
    expect(() => parseBackup(JSON.stringify({ schemaVersion: 2, classes: 'oops' }))).toThrow('INVALID_CLASSES');
    expect(() => parseBackup('x'.repeat(4_000_001))).toThrow('BACKUP_TOO_LARGE');
  });

  it('migrates a schema v1 state into the v2 structure', () => {
    const legacy = {
      schemaVersion: 1,
      classes: [
        {
          id: 'cls-legacy',
          name: 'Legacy class',
          students: [
            { id: 'stu-1', name: 'Amara Okafor', support: 'light', supportLevel: 1, tags: ['EAL'] },
            { id: 'stu-2', name: 'Ben Liu', participation: 'small', absent: true },
          ],
          plan: { mode: 'similar', sizing: { kind: 'size', value: 2 }, seed: '42', rules: [], fixed: [] },
          history: [],
        },
      ],
      selectedClassId: 'cls-legacy',
      settings: { locale: 'zh-Hans' },
    };
    const migrated = migrateStoredState(legacy);
    expect(migrated.schemaVersion).toBe(2);
    expect(migrated.settings).toEqual({ locale: 'zh-Hans', theme: 'system' });
    expect(migrated.selectedClassId).toBe('cls-legacy');
    const classroom = migrated.classes[0]!;
    expect(classroom.historyLimit).toBe(10);
    expect(classroom.plan.mode).toBe('similar');
    expect(classroom.plan.balanceTags).toBe(true);
    expect(classroom.students).toHaveLength(2);
    expect(classroom.students[0]).toMatchObject({ id: 'stu-1', name: 'Amara Okafor', supportLevel: 1, participation: 'any', absent: false });
    expect(classroom.students[1]).toMatchObject({ name: 'Ben Liu', participation: 'small', absent: true, supportLevel: null });
  });

  it('never trusts imported fields: clamps values, strips markup/control characters and drops orphans', () => {
    const raw = {
      schemaVersion: 2,
      classes: [
        {
          id: '<script>',
          name: '  <b>Class</b>\u0000  ',
          historyLimit: 9999,
          students: [
            { id: 'dup', name: '\u0000 Amara ', supportLevel: 9, participation: 'large', tags: ['EAL', 'EAL', '<img>'], notes: 'x'.repeat(600), absent: 'yes' },
            { id: 'dup', name: 'Ben Liu', supportLevel: 2 },
            { id: 's3', name: '   ' },
          ],
          plan: {
            mode: 'evil',
            sizing: { kind: 'weird', value: -20 },
            seed: '',
            rules: [
              { id: 'r1', kind: 'together', strength: 'must', a: 's3', b: 'dup' },
              { id: 'r2', kind: 'together', strength: 'must', a: 'dup', b: 'dup' },
              { id: 'r3', kind: 'together', strength: 'must', a: 42, b: 'dup' },
            ],
            fixed: [
              { id: 'f1', studentId: 's3', group: 1 },
              { id: 'f2', studentId: 'dup', group: 'one' },
            ],
          },
          arrangement: { id: 'arr1', groups: [{ id: 'g1', name: '<i>Group</i>', studentIds: ['dup', 'dup', 'ghost', 's3'] }] },
          history: [{ id: 'h1', groups: [{ id: 'g1', studentIds: ['dup'] }] }, { broken: true }],
        },
      ],
      selectedClassId: 'missing',
      settings: { locale: 'fr-FR', theme: 'neon' },
    };
    const parsed = migrateStoredState(raw);
    expect(parsed.selectedClassId).toBe(parsed.classes[0]!.id);
    expect(parsed.settings).toEqual({ locale: 'en-GB', theme: 'system' });
    const classroom = parsed.classes[0]!;
    expect(classroom.name).toContain('<b>Class</b>');
    expect(classroom.name).not.toContain('\u0000');
    expect(classroom.historyLimit).toBe(10);
    expect(classroom.students.map((student) => student.name)).toEqual(['Amara', 'Ben Liu']);
    const [first, second] = classroom.students;
    expect(first!.id).not.toBe(second!.id);
    expect(first!.supportLevel).toBeNull();
    expect(first!.participation).toBe('large');
    expect(first!.tags).toEqual(['EAL', '<img>']);
    expect(first!.notes).toHaveLength(400);
    expect(first!.absent).toBe(false);
    expect(classroom.plan.mode).toBe('balanced');
    expect(classroom.plan.sizing.value).toBeGreaterThanOrEqual(1);
    expect(classroom.plan.rules).toHaveLength(0);
    expect(classroom.plan.fixed).toHaveLength(0);
    expect(classroom.arrangement?.groups[0]?.studentIds).toEqual(['dup']);
    expect(classroom.history).toHaveLength(1);
  });

  it('defaults an empty store and caps oversized imported classes', () => {
    expect(defaultState()).toEqual({ schemaVersion: 2, classes: [], selectedClassId: null, settings: { locale: 'en-GB', theme: 'system' } });
    const manyClasses = {
      schemaVersion: 2,
      classes: Array.from({ length: 205 }, (_, index) => ({ id: `cls-${index}`, name: `Class ${index}`, students: [] })),
    };
    expect(migrateStoredState(manyClasses).classes).toHaveLength(200);
  });
});
