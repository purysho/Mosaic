import { describe, expect, it } from 'vitest';
import {
  groupsToCsv,
  groupsToText,
  parseCsv,
  parseRoster,
  rosterToCsv,
  sanitizeCsvCell,
  toCsv,
} from '../src/services/csv';
import { makeArrangement, makePlan, makeStudent, makeStudents } from './helpers';

describe('CSV safety and parsing', () => {
  it('neutralises spreadsheet formula injection while preserving ordinary values', () => {
    expect(sanitizeCsvCell('=HYPERLINK("http://example.test","click")')).toBe('\'=HYPERLINK("http://example.test","click")');
    expect(sanitizeCsvCell('+SUM(A1:A2)')).toBe("'+SUM(A1:A2)");
    expect(sanitizeCsvCell('-2+3')).toBe("'-2+3");
    expect(sanitizeCsvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(sanitizeCsvCell('\tcmd')).toBe(' cmd');
    expect(sanitizeCsvCell('\t=cmd')).toBe("' =cmd");
    expect(sanitizeCsvCell('  =1+1')).toBe("'  =1+1");
    // Ordinary signed numbers remain usable.
    expect(sanitizeCsvCell('-42')).toBe('-42');
    expect(sanitizeCsvCell('3.14')).toBe('3.14');
    expect(sanitizeCsvCell('Amara Okafor')).toBe('Amara Okafor');
    expect(sanitizeCsvCell('line one\nline two')).toBe('line one line two');
  });

  it('encodes quotes, commas and formula prefixes in generated CSV', () => {
    const csv = toCsv([
      ['Name', 'Note'],
      ['=cmd', 'Hello, "world"'],
      ['Amara', 'line one\nline two'],
    ]);
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe('Name,Note');
    expect(lines[1]).toBe("'=cmd,\"Hello, \"\"world\"\"\"");
    expect(lines[2]).toBe('Amara,line one line two');
  });

  it('parses quoted fields, escaped quotes and CRLF row endings', () => {
    expect(parseCsv('Name,Notes\r\n"Okafor, Amara","Said ""hello"""\r\nBen,plain')).toEqual([
      ['Name', 'Notes'],
      ['Okafor, Amara', 'Said "hello"'],
      ['Ben', 'plain'],
    ]);
    expect(parseCsv('\uFEFFAmara\n\nBen\n')).toEqual([['Amara'], ['Ben']]);
  });

  it('rejects malformed CSV with unclosed quotes or embedded quote characters', () => {
    expect(() => parseCsv('Name,Notes\n"Amara,no end')).toThrow('CSV_UNCLOSED_QUOTE');
    expect(() => parseCsv('Name,Notes\nAm"ara,text')).toThrow('CSV_INVALID_QUOTE');
  });

  it('imports a plain-text list one student per line and ignores bullets and numbering', () => {
    const rows = parseRoster('1. Amara Okafor\n- Ben Liu\n\n• Chloe Martin\n   \n', 'text');
    expect(rows.map((row) => row.name)).toEqual(['Amara Okafor', 'Ben Liu', 'Chloe Martin']);
    expect(rows.every((row) => row.supportLevel === null && !row.absent && row.tags.length === 0)).toBe(true);
  });

  it('imports structured CSV with optional columns and tags', () => {
    const rows = parseRoster(
      'Name,Support level,Participation,Tags,Absent,Notes\nAmara Okafor,3,small,EAL; young carer,yes,Needs a quiet start\nBen Liu,,large,,no,\n',
      'csv',
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      name: 'Amara Okafor',
      supportLevel: 3,
      participation: 'small',
      tags: ['EAL', 'young carer'],
      absent: true,
      notes: 'Needs a quiet start',
    });
    expect(rows[1]).toMatchObject({ name: 'Ben Liu', supportLevel: null, participation: 'large', tags: [], absent: false });
  });

  it('rejects unsafe markup names, rows without names and oversized rosters', () => {
    expect(() => parseRoster('Name\n<script>alert(1)</script>', 'csv')).toThrow('CSV_UNSAFE_CONTENT');
    expect(() => parseRoster('Name,Notes\n,orphan note', 'csv')).toThrow('CSV_MISSING_NAME');
    const many = ['Name', ...Array.from({ length: 201 }, (_, index) => `Student ${index}`)].join('\n');
    expect(() => parseRoster(many, 'csv')).toThrow('CSV_TOO_MANY_ROWS');
  });

  it('caps overly wide CSV input', () => {
    const wide = `Name,${Array.from({ length: 15 }, (_, index) => `c${index}`).join(',')}\nAmara,${Array.from({ length: 15 }, () => 'x').join(',')}`;
    expect(() => parseRoster(wide, 'csv')).toThrow('CSV_TOO_MANY_COLUMNS');
  });
});

describe('roster and group exports', () => {
  it('round-trips a roster through CSV', () => {
    const students = [
      makeStudent('s1', 'Amara Okafor', { supportLevel: 3, participation: 'small', tags: ['EAL', 'young carer'], absent: true, notes: 'Private note' }),
      makeStudent('s2', 'Ben Liu'),
    ];
    const csv = rosterToCsv(students);
    const rows = parseRoster(csv, 'csv');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ name: 'Amara Okafor', supportLevel: 3, participation: 'small', tags: ['EAL', 'young carer'], absent: true, notes: 'Private note' });
    expect(rows[1]).toMatchObject({ name: 'Ben Liu', supportLevel: null, participation: 'any', absent: false });
  });

  it('exports groups without private notes, support levels, tags or constraint explanations', () => {
    const students = [
      makeStudent('s1', 'Amara Okafor', { supportLevel: 3, tags: ['EAL'], notes: 'Sensitive private note' }),
      makeStudent('s2', 'Ben Liu', { supportLevel: 2 }),
    ];
    const arrangement = makeArrangement('a1', [['s1', 's2']]);
    const csv = groupsToCsv(arrangement.groups, students, (_index, name) => name || 'Group 1');
    expect(csv).not.toContain('Sensitive private note');
    expect(csv).not.toContain('EAL');
    expect(csv).not.toContain('Support');
    expect(csv).toContain('Amara Okafor');
    expect(csv).toContain('s1');

    const text = groupsToText(arrangement.groups, students, (_index, name) => name || 'Group 1');
    expect(text).toContain('Group 1');
    expect(text).toContain('Amara Okafor');
    expect(text).not.toContain('Sensitive private note');
  });

  it('protects group names and student names against formula injection on export', () => {
    const students = [makeStudent('s1', '=IMPORTXML("http://example.test")')];
    const arrangement = makeArrangement('a1', [['s1']]);
    const csv = groupsToCsv(arrangement.groups, students, () => '@Group');
    expect(csv.split('\r\n')[1]).toBe("'@Group,\"'=IMPORTXML(\"\"http://example.test\"\")\",s1");
  });

  it('keeps empty groups visible in exports', () => {
    const students = makeStudents(1);
    const arrangement = makeArrangement('a1', [['s1'], []]);
    const csv = groupsToCsv(arrangement.groups, students, (index) => `Group ${index + 1}`);
    expect(csv).toContain('Group 2,,');
    expect(makePlan().sizing.kind).toBe('count');
  });
});
