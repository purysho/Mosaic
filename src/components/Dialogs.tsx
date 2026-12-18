import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AppState, Group, Locale, Student, Theme } from '../domain/types';
import { APP_VERSION, createStudent, MAX_IMPORT_BYTES } from '../domain/factory';
import type { Translator } from '../i18n';
import { parseBackup } from '../services/migrate';
import { parseRoster, type ParsedStudentRow } from '../services/csv';
import { IconDownload, IconUpload, IconX } from './Icons';

export function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const node = dialogRef.current;
    const focusable = (): HTMLElement[] =>
      node
        ? Array.from(node.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])')).filter((el) => el.offsetParent !== null)
        : [];
    const timer = window.setTimeout(() => {
      const preferred = node?.querySelector<HTMLElement>('input:not([type="file"]), select, textarea, [autofocus]');
      (preferred ?? focusable()[0] ?? node)?.focus();
    }, 0);
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusable();
      if (items.length === 0) return;
      const first = items[0] as HTMLElement;
      const last = items[items.length - 1] as HTMLElement;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
  }, []);

  return (
    <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className={`dialog${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={dialogRef} tabIndex={-1}>
        <div className="dialog-head">
          <h2>{title}</h2>
          <button type="button" className="btn icon ghost" onClick={onClose} aria-label="Close"><IconX /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ClassDialog({ initialName, title, submitLabel, onClose, onSubmit, t }: {
  initialName: string;
  title: string;
  submitLabel: string;
  onClose: () => void;
  onSubmit: (name: string) => void;
  t: Translator;
}) {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState(false);
  const submit = (): void => {
    const clean = name.trim().slice(0, 80);
    if (!clean) { setError(true); return; }
    onSubmit(clean);
  };
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={(event) => { event.preventDefault(); submit(); }} className="form-stack">
        <label className="field">
          {t('dialog.className')}
          <input type="text" value={name} maxLength={80} autoFocus placeholder={t('dialog.classNamePlaceholder')} onChange={(event) => { setName(event.target.value); setError(false); }} aria-invalid={error} />
          {error && <small role="alert" style={{ color: 'var(--danger)' }}>{t('student.nameRequired')}</small>}
        </label>
        <div className="dialog-foot">
          <button type="button" className="btn" onClick={onClose}>{t('dialog.cancel')}</button>
          <button type="submit" className="btn primary">{submitLabel}</button>
        </div>
      </form>
    </Modal>
  );
}

function parseTags(raw: string): string[] {
  return [...new Set(raw.split(/[;|]/).map((tag) => tag.trim().slice(0, 30)).filter(Boolean))].slice(0, 8);
}

export function StudentDialog({ student, students, onSave, onClose, t }: {
  student: Student | null;
  students: Student[];
  onSave: (student: Student) => void;
  onClose: () => void;
  t: Translator;
}) {
  const [name, setName] = useState(student?.name ?? '');
  const [support, setSupport] = useState<string>(student?.supportLevel ? String(student.supportLevel) : '');
  const [participation, setParticipation] = useState<Student['participation']>(student?.participation ?? 'any');
  const [tags, setTags] = useState((student?.tags ?? []).join('; '));
  const [notes, setNotes] = useState(student?.notes ?? '');
  const [absent, setAbsent] = useState(student?.absent ?? false);
  const [error, setError] = useState(false);
  const duplicate = name.trim().length > 0 && students.some((other) => other.id !== student?.id && other.name.trim().toLowerCase() === name.trim().toLowerCase());
  const submit = (): void => {
    const cleanName = name.trim().slice(0, 80);
    if (!cleanName) { setError(true); return; }
    const base = student ?? createStudent(cleanName);
    onSave({
      ...base,
      name: cleanName,
      supportLevel: support === '1' || support === '2' || support === '3' ? (Number(support) as 1 | 2 | 3) : null,
      participation,
      tags: parseTags(tags),
      notes: notes.trim().slice(0, 400),
      absent,
    });
  };
  return (
    <Modal title={student ? t('student.editTitle') : t('student.addTitle')} onClose={onClose} wide>
      <form onSubmit={(event) => { event.preventDefault(); submit(); }} className="form-stack">
        <div className="form-grid">
          <label className="field">
            {t('student.name')}
            <input type="text" value={name} maxLength={80} autoFocus placeholder={t('student.namePlaceholder')} onChange={(event) => { setName(event.target.value); setError(false); }} aria-invalid={error} aria-describedby="student-name-help" />
            <small id="student-name-help" style={error ? { color: 'var(--danger)' } : undefined}>{error ? t('student.nameRequired') : duplicate ? t('student.duplicateWarning') : ''}</small>
          </label>
          <label className="field">
            {t('student.participation')}
            <select value={participation} onChange={(event) => setParticipation(event.target.value as Student['participation'])}>
              <option value="any">{t('student.partAny')}</option>
              <option value="small">{t('student.partSmall')}</option>
              <option value="large">{t('student.partLarge')}</option>
            </select>
            <small>{t('student.participationHint')}</small>
          </label>
          <label className="field">
            {t('student.support')}
            <select value={support} onChange={(event) => setSupport(event.target.value)}>
              <option value="">{t('student.supportNone')}</option>
              <option value="1">{t('roster.supportLight')}</option>
              <option value="2">{t('roster.supportSteady')}</option>
              <option value="3">{t('roster.supportFull')}</option>
            </select>
            <small>{t('student.supportHint')}</small>
          </label>
          <label className="field">
            {t('student.tags')}
            <input type="text" value={tags} placeholder={t('student.tagsPlaceholder')} onChange={(event) => setTags(event.target.value)} />
            <small>{t('student.tagsHint')}</small>
          </label>
        </div>
        <label className="field">
          {t('student.notes')}
          <textarea value={notes} maxLength={400} placeholder={t('student.notesPlaceholder')} onChange={(event) => setNotes(event.target.value)} />
        </label>
        <label className="check">
          <input type="checkbox" checked={absent} onChange={(event) => setAbsent(event.target.checked)} />
          <span>{t('student.absent')}</span>
        </label>
        <div className="dialog-foot">
          <button type="button" className="btn" onClick={onClose}>{t('dialog.cancel')}</button>
          <button type="submit" className="btn primary">{student ? t('student.save') : t('student.add')}</button>
        </div>
      </form>
    </Modal>
  );
}

function importErrorKey(error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  if (message === 'CSV_TOO_MANY_ROWS' || message === 'CSV_TOO_MANY_COLUMNS') return 'import.error.TOO_MANY';
  return 'import.error.INVALID';
}

export function ImportDialog({ existingNames, maxAdd, onCommit, onClose, t }: {
  existingNames: string[];
  maxAdd: number;
  onCommit: (rows: ParsedStudentRow[]) => void;
  onClose: () => void;
  t: Translator;
}) {
  const [tab, setTab] = useState<'paste' | 'csv'>('paste');
  const [paste, setPaste] = useState('');
  const [csv, setCsv] = useState('');
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const lowerExisting = useMemo(() => new Set(existingNames.map((name) => name.trim().toLowerCase())), [existingNames]);

  const parsed = useMemo(() => {
    const raw = tab === 'paste' ? paste : csv;
    if (!raw.trim()) return { rows: [] as ParsedStudentRow[], error: null as string | null };
    try {
      return { rows: parseRoster(raw, tab === 'paste' ? 'text' : 'csv'), error: null as string | null };
    } catch (caught) {
      return { rows: [] as ParsedStudentRow[], error: importErrorKey(caught) };
    }
  }, [csv, paste, tab]);

  const candidates = useMemo(
    () => (skipDuplicates ? parsed.rows.filter((row) => !lowerExisting.has(row.name.trim().toLowerCase())) : parsed.rows).slice(0, Math.max(0, maxAdd)),
    [lowerExisting, maxAdd, parsed.rows, skipDuplicates],
  );

  const readFile = (file: File | undefined): void => {
    setError(null);
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) { setError('import.error.SIZE'); return; }
    const reader = new FileReader();
    reader.onload = () => setCsv(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => setError('import.error.INVALID');
    reader.readAsText(file);
  };

  const commit = (): void => {
    if (candidates.length === 0) { setError(parsed.rows.length === 0 ? 'import.error.EMPTY' : 'import.error.INVALID'); return; }
    onCommit(candidates);
  };

  const shownError = error ?? parsed.error;
  return (
    <Modal title={t('import.title')} onClose={onClose} wide>
      <div className="seg" role="tablist" aria-label={t('import.title')} style={{ marginBottom: 12 }}>
        <button type="button" role="tab" aria-selected={tab === 'paste'} aria-pressed={tab === 'paste'} onClick={() => { setTab('paste'); setError(null); }}>{t('import.tabPaste')}</button>
        <button type="button" role="tab" aria-selected={tab === 'csv'} aria-pressed={tab === 'csv'} onClick={() => { setTab('csv'); setError(null); }}>{t('import.tabCsv')}</button>
      </div>
      {tab === 'paste' ? (
        <label className="field">
          {t('import.pasteLabel')}
          <textarea value={paste} rows={7} placeholder={t('import.pastePlaceholder')} onChange={(event) => setPaste(event.target.value)} />
        </label>
      ) : (
        <div className="form-stack">
          <label className="field">
            {t('import.csvLabel')}
            <textarea value={csv} rows={7} placeholder={t('import.csvPlaceholder')} onChange={(event) => setCsv(event.target.value)} />
          </label>
          <label className="btn" style={{ alignSelf: 'flex-start' }}>
            <IconUpload size={16} />{t('import.chooseFile')}
            <input type="file" accept=".csv,text/csv,text/plain" className="sr-only" onChange={(event) => readFile(event.target.files?.[0])} />
          </label>
        </div>
      )}
      <div style={{ marginTop: 12 }}>
        <label className="check">
          <input type="checkbox" checked={skipDuplicates} onChange={(event) => setSkipDuplicates(event.target.checked)} />
          <span>{t('import.skipDuplicates')}</span>
        </label>
      </div>
      {shownError && <p role="alert" style={{ color: 'var(--danger)', marginTop: 10, fontSize: '.85rem' }}>{t(shownError as 'import.error.INVALID')}</p>}
      {candidates.length > 0 && (
        <div className="issues-box" style={{ marginTop: 12 }}>
          <strong>{t('import.preview', { count: candidates.length })}</strong>
          <div style={{ marginTop: 4, fontWeight: 500 }}>{candidates.slice(0, 6).map((row) => row.name).join(' · ')}{candidates.length > 6 ? ' …' : ''}</div>
        </div>
      )}
      <div className="dialog-foot">
        <button type="button" className="btn" onClick={onClose}>{t('dialog.cancel')}</button>
        <button type="button" className="btn primary" onClick={commit}>{t('import.commit')}</button>
      </div>
    </Modal>
  );
}

export function SettingsDialog({ state, t, onLocale, onTheme, onImport, onDeleteAll, onClose }: {
  state: AppState;
  t: Translator;
  onLocale: (locale: Locale) => void;
  onTheme: (theme: Theme) => void;
  onImport: (state: AppState) => void;
  onDeleteAll: () => void;
  onClose: () => void;
}) {
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const onFile = (file: File | undefined): void => {
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES * 2) { setMessage({ text: t('settings.importInvalid'), error: true }); return; }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = parseBackup(typeof reader.result === 'string' ? reader.result : '');
        const count = imported.classes.length;
        const nextStudents = imported.classes.reduce((total, classroom) => total + classroom.students.length, 0);
        if (window.confirm(t('settings.importConfirm', { classes: count, students: nextStudents, currentClasses: state.classes.length }))) {
          onImport(imported);
          setMessage({ text: t('settings.imported') });
        }
      } catch {
        setMessage({ text: t('settings.importInvalid'), error: true });
      }
    };
    reader.onerror = () => setMessage({ text: t('settings.importInvalid'), error: true });
    reader.readAsText(file);
  };

  return (
    <Modal title={t('settings.title')} onClose={onClose} wide>
      <div className="form-stack">
        <div className="form-grid">
          <label className="field">
            {t('settings.language')}
            <select value={state.settings.locale} onChange={(event) => onLocale(event.target.value as Locale)}>
              <option value="en-GB">English (UK)</option>
              <option value="zh-Hans">简体中文</option>
            </select>
          </label>
          <label className="field">
            {t('settings.theme')}
            <select value={state.settings.theme} onChange={(event) => onTheme(event.target.value as Theme)}>
              <option value="system">{t('settings.system')}</option>
              <option value="light">{t('settings.light')}</option>
              <option value="dark">{t('settings.dark')}</option>
            </select>
          </label>
        </div>
        <div className="issues-box">
          <strong>{t('settings.storageTitle')}</strong>
          <p style={{ marginTop: 4, fontWeight: 500 }}>{t('settings.storageBody')}</p>
        </div>
        <hr className="divider" />
        <div>
          <strong style={{ fontSize: '.9rem' }}>{t('settings.importTitle')}</strong>
          <p style={{ color: 'var(--muted)', fontSize: '.82rem', margin: '3px 0 8px' }}>{t('settings.importBody')}</p>
          <input ref={fileRef} type="file" accept=".json,application/json" className="sr-only" onChange={(event) => { onFile(event.target.files?.[0]); event.target.value = ''; }} />
          <button type="button" className="btn" onClick={() => fileRef.current?.click()}><IconUpload size={16} />{t('settings.importButton')}</button>
        </div>
        {message && <p role="status" style={{ color: message.error ? 'var(--danger)' : 'var(--ok)', fontSize: '.85rem', fontWeight: 600 }}>{message.text}</p>}
        <hr className="divider" />
        <div>
          <strong style={{ fontSize: '.9rem' }}>{t('settings.about')}</strong>
          <p style={{ color: 'var(--muted)', fontSize: '.82rem', margin: '3px 0 8px' }}>{t('settings.aboutBody', { version: APP_VERSION })}<br />{t('settings.educational')}</p>
          <button
            type="button"
            className="btn danger"
            onClick={() => { if (window.confirm(t('settings.deleteAllConfirm'))) onDeleteAll(); }}
          >
            {t('settings.deleteAll')}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function HelpDialog({ onClose, t }: { onClose: () => void; t: Translator }) {
  return (
    <Modal title={t('common.helpTitle')} onClose={onClose}>
      <div className="form-stack" style={{ fontSize: '.9rem' }}>
        <p>{t('common.helpBody')}</p>
        <div className="issues-box">
          <strong>{t('common.shortcuts')}</strong>
          <p style={{ marginTop: 4, fontWeight: 500 }}>{t('common.shortcutsBody')}</p>
        </div>
        <div className="dialog-foot">
          <button type="button" className="btn primary" onClick={onClose}>{t('dialog.close')}</button>
        </div>
      </div>
    </Modal>
  );
}

export function PrintSheet({ mode, classroomName, groups, students, t }: {
  mode: 'sheets' | 'cards';
  classroomName: string;
  groups: Group[];
  students: Student[];
  t: Translator;
}) {
  const byId = new Map(students.map((student) => [student.id, student.name]));
  const labelFor = (group: Group, index: number): string => group.name.trim() || t('arrangement.group', { number: index + 1 });
  return (
    <div className="print-sheet" aria-hidden="true">
      <h1>{classroomName} · {mode === 'cards' ? t('print.individual') : t('print.title')}</h1>
      <p className="print-meta">{t('print.date', { date: new Date().toLocaleDateString() })}</p>
      {mode === 'sheets' ? (
        <div className="print-grid">
          {groups.map((group, index) => (
            <section className="print-group" key={group.id}>
              <h2>{labelFor(group, index)}</h2>
              <ol>
                {group.studentIds.map((id, studentIndex) => <li key={`${id}-${studentIndex}`}>{byId.get(id) ?? ''}</li>)}
              </ol>
            </section>
          ))}
        </div>
      ) : (
        <div className="print-cards">
          {groups.map((group, index) => (
            <section className="print-card" key={group.id}>
              <h2>{labelFor(group, index)}</h2>
              <ul>{group.studentIds.map((id, studentIndex) => <li key={`${id}-${studentIndex}`}>☐ {byId.get(id) ?? ''}</li>)}</ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

// Kept for callers that want a consistent download helper.
export function downloadText(filename: string, text: string, type = 'application/json'): void {
  const blob = new Blob([text], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function DownloadButtonIcon() {
  return <IconDownload size={16} />;
}
