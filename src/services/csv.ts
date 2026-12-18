import type { Group, Student, SupportLevel } from '../domain/types';

const FORMULA_PREFIX = /^[\s]*[=+\-@\t\r]/;
const SAFE_NUMBER = /^-?\d+(\.\d+)?$/;

/** Prevents spreadsheet formula execution while keeping ordinary values readable. */
export function sanitizeCsvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  text = text.replace(/\r?\n/g, ' ').replace(/\t/g, ' ');
  if (FORMULA_PREFIX.test(text) && !SAFE_NUMBER.test(text.trim())) {
    text = `'${text}`;
  }
  return text;
}

export function toCsv(rows: unknown[][]): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const safe = sanitizeCsvCell(cell);
          return /[",]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
        })
        .join(','),
    )
    .join('\r\n');
}

/** Small, strict CSV parser supporting quoted fields, escaped quotes and CRLF/LF. */
export function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const text = input.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      if (field.length > 0) throw new Error('CSV_INVALID_QUOTE');
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      fieldsDone(row, rows);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (inQuotes) throw new Error('CSV_UNCLOSED_QUOTE');
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    fieldsDone(row, rows);
  }
  return rows.filter((item) => item.some((cell) => cell.trim().length > 0));
}

function fieldsDone(row: string[], rows: string[][]): void {
  rows.push(row);
}

export interface ParsedStudentRow {
  name: string;
  supportLevel: SupportLevel | null;
  participation: Student['participation'];
  tags: string[];
  absent: boolean;
  notes: string;
}

function parseLevel(raw: string): SupportLevel | null {
  const value = raw.trim().toLowerCase();
  if (value === '1' || value === 'light' || value === 'lighter support') return 1;
  if (value === '2' || value === 'steady' || value === 'moderate') return 2;
  if (value === '3' || value === 'fuller' || value === 'fuller support') return 3;
  return null;
}

/** Plain-text or CSV roster import. Never executes or renders imported markup. */
export function parseRoster(input: string, format: 'auto' | 'text' | 'csv' = 'auto'): ParsedStudentRow[] {
  const trimmed = input.trim();
  if (!trimmed) return [];
  const looksCsv = format === 'csv' || (format === 'auto' && trimmed.split(/\r?\n/)[0]?.includes(','));
  if (!looksCsv) {
    return trimmed
      .split(/\r?\n/)
      .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim())
      .filter(Boolean)
      .slice(0, 200)
      .map((name) => ({
        name: name.slice(0, 80),
        supportLevel: null,
        participation: 'any',
        tags: [],
        absent: false,
        notes: '',
      }));
  }
  const rows = parseCsv(trimmed);
  if (rows.length === 0) return [];
  const header = rows[0]!.map((cell) => cell.trim().toLowerCase());
  const hasHeader = header.some((cell) => ['name', 'student', 'support', 'level', 'tags', 'participation', 'absent', 'notes'].includes(cell));
  const column = (names: string[]): number => (hasHeader ? header.findIndex((cell) => names.includes(cell)) : -1);
  const nameCol = hasHeader ? Math.max(0, column(['name', 'student', 'student name'])) : 0;
  const levelCol = column(['support', 'support level', 'level']);
  const participationCol = column(['participation', 'participation preference', 'preference']);
  const tagsCol = column(['tags', 'tag']);
  const absentCol = column(['absent', 'absence']);
  const notesCol = column(['notes', 'note']);
  const data = hasHeader ? rows.slice(1) : rows;
  if (data.length > 200) throw new Error('CSV_TOO_MANY_ROWS');
  const results: ParsedStudentRow[] = [];
  data.forEach((row, index) => {
    const cell = (col: number): string => (col >= 0 && col < row.length ? row[col]!.trim() : '');
    if (row.length > 12) throw new Error('CSV_TOO_MANY_COLUMNS');
    const name = cell(nameCol).slice(0, 80);
    if (!name) {
      if (row.some((value) => value.trim().length > 0) && !hasHeader) throw new Error('CSV_MISSING_NAME');
      if (hasHeader && row.some((value) => value.trim().length > 0)) throw new Error('CSV_MISSING_NAME');
      return;
    }
    if (name.startsWith('<')) throw new Error('CSV_UNSAFE_CONTENT');
    const participationRaw = cell(participationCol).toLowerCase();
    const participation: Student['participation'] =
      participationRaw === 'small' || participationRaw === 'large' ? participationRaw : 'any';
    const absentRaw = cell(absentCol).toLowerCase();
    results.push({
      name,
      supportLevel: parseLevel(cell(levelCol)),
      participation,
      tags: cell(tagsCol)
        .split(/[;|]/)
        .map((tag) => tag.trim().slice(0, 30))
        .filter(Boolean)
        .slice(0, 8),
      absent: ['true', 'yes', 'y', '1', 'absent'].includes(absentRaw),
      notes: cell(notesCol).slice(0, 400),
    });
    if (index > 200) throw new Error('CSV_TOO_MANY_ROWS');
  });
  return results;
}

export function rosterToCsv(students: Student[]): string {
  return toCsv([
    ['Name', 'Support level', 'Participation', 'Tags', 'Absent', 'Notes'],
    ...students.map((student) => [
      student.name,
      student.supportLevel ?? '',
      student.participation,
      student.tags.join('; '),
      student.absent ? 'yes' : 'no',
      student.notes,
    ]),
  ]);
}

export function groupsToCsv(groups: Group[], students: Student[], groupLabel: (index: number, name: string) => string): string {
  const byId = new Map(students.map((student) => [student.id, student]));
  const rows: unknown[][] = [['Group', 'Student', 'Student ID']];
  groups.forEach((group, index) => {
    const label = groupLabel(index, group.name);
    if (group.studentIds.length === 0) rows.push([label, '', '']);
    for (const id of group.studentIds) {
      rows.push([label, byId.get(id)?.name ?? '', id]);
    }
  });
  return toCsv(rows);
}

export function groupsToText(groups: Group[], students: Student[], groupLabel: (index: number, name: string) => string): string {
  const byId = new Map(students.map((student) => [student.id, student]));
  return groups
    .map((group, index) => {
      const names = group.studentIds.map((id) => byId.get(id)?.name ?? '').filter(Boolean);
      return `${groupLabel(index, group.name)}\n${names.map((name) => `  • ${name}`).join('\n')}`;
    })
    .join('\n\n');
}
