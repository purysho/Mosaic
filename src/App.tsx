import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppState,
  Arrangement,
  Classroom,
  EngineFailure,
  Group,
  GroupPlan,
  Locale,
  PlanIssue,
  Rule,
  Student,
  SuggestionCode,
  SupportLevel,
  Theme,
} from './domain/types';
import {
  APP_VERSION,
  HISTORY_LIMITS,
  MAX_STUDENTS_PER_CLASS,
  createClassroom,
  createSampleClassroom,
  createStudent,
  defaultState,
  duplicateClassroom,
} from './domain/factory';
import { newId, nowIso, randomSeed } from './domain/id';
import { cloneGroups, moveStudentInGroups, swapStudentsInGroups } from './domain/arrangementOps';
import { runGeneration } from './engine/runGeneration';
import { computePlanIssues } from './engine/planIssues';
import {
  buildPairCounts,
  countSharedPairs,
  eligibleStudents,
  pairKey,
  previewPlan,
  summarizeArrangement,
  validateArrangement,
} from './engine/validate';
import { createBackup } from './services/migrate';
import { clearStoredState, loadState, saveState } from './services/storage';
import { groupsToCsv, groupsToText, rosterToCsv, type ParsedStudentRow } from './services/csv';
import { translate, type MessageKey, type Translator } from './i18n';
import {
  ClassDialog,
  HelpDialog,
  ImportDialog,
  PrintSheet,
  SettingsDialog,
  StudentDialog,
  downloadText,
} from './components/Dialogs';
import Presentation from './components/Presentation';
import {
  IconApple,
  IconCheck,
  IconCopy,
  IconDownload,
  IconEdit,
  IconGlobe,
  IconLinux,
  IconLock,
  IconPlay,
  IconPlus,
  IconPrint,
  IconSearch,
  IconSettings,
  IconSpark,
  IconTrash,
  IconUndo,
  IconRedo,
  IconUnlock,
  IconUpload,
  IconUsers,
  IconWindows,
  IconX,
} from './components/Icons';

type DialogState =
  | { kind: 'newClass' }
  | { kind: 'renameClass' }
  | { kind: 'student'; student: Student | null }
  | { kind: 'import' }
  | { kind: 'settings' }
  | { kind: 'help' }
  | null;

type RosterFilter = 'all' | 'present' | 'absent';
const TILE_COLORS = ['#70C9BB', '#E5B875', '#A6B3DE', '#D88E91'];
const IS_DESKTOP_APP = typeof window !== 'undefined' && window.location.protocol === 'mosaic:';
const RELEASES_URL = 'https://github.com/purysho/Mosaic/releases/latest';
const DESKTOP_DOWNLOADS = [
  { id: 'windows', file: 'Mosaic-Windows-Setup.exe', labelKey: 'download.windows', subKey: 'download.windowsSub', Icon: IconWindows },
  { id: 'macos', file: 'Mosaic-macOS.dmg', labelKey: 'download.macos', subKey: 'download.macosSub', Icon: IconApple },
  { id: 'linux', file: 'Mosaic-Linux.AppImage', labelKey: 'download.linux', subKey: 'download.linuxSub', Icon: IconLinux },
] as const;

function safeFileStem(name: string): string {
  const ascii = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  const cleaned = ascii.replace(/[^A-Za-z0-9._-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).replace(/[. ]+$/g, '');
  return cleaned || 'class';
}

function classInitial(name: string): string {
  return name.trim().charAt(0).toUpperCase() || 'M';
}

export default function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [recovered, setRecovered] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'pending' | 'error'>('saved');
  const [dialog, setDialog] = useState<DialogState>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<EngineFailure | null>(null);
  const [presenting, setPresenting] = useState(false);
  const [printMode, setPrintMode] = useState<'sheets' | 'cards' | null>(null);
  const [undoStack, setUndoStack] = useState<Group[][]>([]);
  const [redoStack, setRedoStack] = useState<Group[][]>([]);
  const [swapSource, setSwapSource] = useState<string | null>(null);
  const [compare, setCompare] = useState<{ id: string; shared: number } | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<RosterFilter>('all');
  const toastTimer = useRef<number | undefined>(undefined);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());

  const locale: Locale = state?.settings.locale ?? 'en-GB';
  const t = useCallback<Translator>((key, params) => translate(locale, key, params), [locale]);
  const classes = state?.classes ?? [];
  const selected = classes.find((classroom) => classroom.id === state?.selectedClassId) ?? null;

  const notify = useCallback((message: string) => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3600);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void loadState().then((result) => {
      if (cancelled) return;
      setState(result.state);
      setRecovered(result.recovered);
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!state) return;
    let active = true;
    setSaveStatus('pending');
    // Save every change straight away, in order, so a quick reload never loses the latest edit.
    saveQueue.current = saveQueue.current
      .then(() => saveState(state))
      .then(() => { if (active) setSaveStatus('saved'); })
      .catch(() => { if (active) setSaveStatus('error'); });
    return () => { active = false; };
  }, [state]);

  useEffect(() => {
    const theme = state?.settings.theme ?? 'system';
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = (): void => {
      const resolved: Theme = theme === 'system' ? (media.matches ? 'dark' : 'light') : theme;
      document.documentElement.dataset.theme = resolved;
    };
    apply();
    if (theme === 'system') media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [state?.settings.theme]);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = selected ? `${selected.name} · Mosaic` : 'Mosaic — Every student. A place to belong.';
  }, [locale, selected]);

  useEffect(() => {
    if (!printMode) return;
    const timer = window.setTimeout(() => {
      window.print();
      setPrintMode(null);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [printMode]);

  const updateStateSettings = useCallback((patch: Partial<AppState['settings']>) => {
    setState((previous) => (previous ? { ...previous, settings: { ...previous.settings, ...patch } } : previous));
  }, []);

  const updateSelected = useCallback((updater: (classroom: Classroom) => Classroom) => {
    setState((previous) => {
      if (!previous?.selectedClassId) return previous;
      return {
        ...previous,
        classes: previous.classes.map((classroom) =>
          classroom.id === previous.selectedClassId ? { ...updater(classroom), updatedAt: nowIso() } : classroom,
        ),
      };
    });
  }, []);

  const updateClassById = useCallback((classId: string, updater: (classroom: Classroom) => Classroom) => {
    setState((previous) => {
      if (!previous) return previous;
      return {
        ...previous,
        classes: previous.classes.map((classroom) =>
          classroom.id === classId ? { ...updater(classroom), updatedAt: nowIso() } : classroom,
        ),
      };
    });
  }, []);

  const selectClass = (id: string): void => {
    setState((previous) => (previous ? { ...previous, selectedClassId: id } : previous));
    setFailure(null);
    setUndoStack([]);
    setRedoStack([]);
    setSwapSource(null);
    setCompare(null);
    setQuery('');
    setFilter('all');
  };

  const clearTransient = (): void => {
    setFailure(null);
    setUndoStack([]);
    setRedoStack([]);
    setSwapSource(null);
    setCompare(null);
  };

  const createClass = (name: string): void => {
    const classroom = createClassroom(name);
    setState((previous) => previous ? {
      ...previous,
      classes: [...previous.classes, classroom],
      selectedClassId: classroom.id,
    } : previous);
    clearTransient();
    setDialog(null);
    notify(t('classes.created'));
  };

  const renameClass = (name: string): void => {
    updateSelected((classroom) => ({ ...classroom, name }));
    setDialog(null);
  };

  const duplicateSelectedClass = (): void => {
    if (!selected || !state) return;
    const suffix = locale === 'zh-Hans' ? '（副本）' : ' (copy)';
    const copy = duplicateClassroom(selected, suffix);
    setState({ ...state, classes: [...state.classes, copy], selectedClassId: copy.id });
    clearTransient();
    notify(t('classes.duplicated'));
  };

  const deleteSelectedClass = (): void => {
    if (!selected || !state) return;
    if (!window.confirm(t('classes.deleteConfirm', { name: selected.name }))) return;
    const remaining = state.classes.filter((classroom) => classroom.id !== selected.id);
    setState({ ...state, classes: remaining, selectedClassId: remaining[0]?.id ?? null });
    clearTransient();
    notify(t('classes.deleted'));
  };

  const addSampleClass = (): void => {
    if (!state) return;
    const sample = createSampleClassroom();
    const names = new Set(state.classes.map((classroom) => classroom.name));
    if (names.has(sample.name)) {
      let suffix = 2;
      while (names.has(`${sample.name} ${suffix}`)) suffix += 1;
      sample.name = `${sample.name} ${suffix}`;
    }
    setState({ ...state, classes: [...state.classes, sample], selectedClassId: sample.id });
    clearTransient();
  };

  const saveStudent = (student: Student): void => {
    updateSelected((classroom) => {
      const exists = classroom.students.some((item) => item.id === student.id);
      if (!exists && classroom.students.length >= MAX_STUDENTS_PER_CLASS) return classroom;
      return {
        ...classroom,
        students: exists
          ? classroom.students.map((item) => (item.id === student.id ? student : item))
          : [...classroom.students, student],
      };
    });
    setDialog(null);
  };

  const deleteStudent = (student: Student): void => {
    if (!window.confirm(t('roster.deleteConfirm', { name: student.name }))) return;
    updateSelected((classroom) => {
      const stripGroups = (groups: Group[]): Group[] =>
        groups.map((group) => ({ ...group, studentIds: group.studentIds.filter((id) => id !== student.id) }));
      return {
        ...classroom,
        students: classroom.students.filter((item) => item.id !== student.id),
        plan: {
          ...classroom.plan,
          rules: classroom.plan.rules.filter((rule) => rule.a !== student.id && rule.b !== student.id),
          fixed: classroom.plan.fixed.filter((entry) => entry.studentId !== student.id),
        },
        arrangement: classroom.arrangement ? { ...classroom.arrangement, groups: stripGroups(classroom.arrangement.groups) } : null,
        history: classroom.history.map((item) => ({ ...item, groups: stripGroups(item.groups) })),
      };
    });
    setUndoStack([]);
    setRedoStack([]);
  };

  const toggleAbsent = (studentId: string): void => {
    updateSelected((classroom) => ({
      ...classroom,
      students: classroom.students.map((student) =>
        student.id === studentId ? { ...student, absent: !student.absent } : student,
      ),
    }));
  };

  const importRows = (rows: ParsedStudentRow[]): void => {
    updateSelected((classroom) => {
      const room = Math.max(0, MAX_STUDENTS_PER_CLASS - classroom.students.length);
      const additions = rows.slice(0, room).map((row) =>
        createStudent(row.name, {
          supportLevel: row.supportLevel,
          participation: row.participation,
          tags: row.tags,
          absent: row.absent,
          notes: row.notes,
        }),
      );
      return { ...classroom, students: [...classroom.students, ...additions] };
    });
    setDialog(null);
    notify(t('import.imported', { count: rows.length }));
  };

  const exportRoster = (): void => {
    if (!selected) return;
    downloadText(`${selected.name} — roster.csv`, rosterToCsv(selected.students), 'text/csv');
  };

  const setPlan = (mutator: (plan: GroupPlan) => GroupPlan): void => {
    updateSelected((classroom) => ({ ...classroom, plan: mutator(classroom.plan) }));
    setFailure(null);
  };

  const addRule = (rule: Omit<Rule, 'id'>): void => {
    setPlan((plan) => ({ ...plan, rules: [...plan.rules, { ...rule, id: newId('rule') }] }));
  };

  const removeRule = (ruleId: string): void => {
    setPlan((plan) => ({ ...plan, rules: plan.rules.filter((rule) => rule.id !== ruleId) }));
  };

  const addFixed = (studentId: string, group: number): void => {
    setPlan((plan) => ({
      ...plan,
      fixed: [...plan.fixed.filter((entry) => entry.studentId !== studentId), { id: newId('fix'), studentId, group }],
    }));
  };

  const removeFixed = (entryId: string): void => {
    setPlan((plan) => ({ ...plan, fixed: plan.fixed.filter((entry) => entry.id !== entryId) }));
  };

  const handleGenerate = async (regenerate = false): Promise<void> => {
    if (!selected || busy) return;
    if (eligibleStudents(selected.students).length === 0) {
      notify(t('gen.needStudents'));
      return;
    }
    const classId = selected.id;
    const classSnapshot = selected;
    if (regenerate && (!classSnapshot.arrangement || !classSnapshot.arrangement.groups.some((group) => group.locked))) {
      notify(t('arrangement.changed'));
    }
    setBusy(true);
    setFailure(null);
    setSwapSource(null);
    const locked = regenerate && classSnapshot.arrangement
      ? classSnapshot.arrangement.groups
          .map((group, index) => ({ index, group: { ...group, studentIds: [...group.studentIds] } }))
          .filter((entry) => entry.group.locked)
      : [];
    const result = await runGeneration(
      classSnapshot.students,
      classSnapshot.plan,
      classSnapshot.history,
      locked.length > 0 ? { locked } : {},
    );
    if (result.status === 'ok') {
      const arrangement: Arrangement = {
        id: newId('arr'),
        plan: structuredClone(classSnapshot.plan),
        groups: result.groups,
        createdAt: nowIso(),
      };
      updateClassById(classId, (classroom) => ({ ...classroom, arrangement }));
      setUndoStack([]);
      setRedoStack([]);
      setCompare(null);
      notify(t('gen.done'));
    } else {
      setFailure(result);
    }
    setBusy(false);
  };

  const applyGroups = (nextGroups: Group[], message?: string): void => {
    if (!selected?.arrangement) return;
    const previous = cloneGroups(selected.arrangement.groups);
    setUndoStack((stack) => [...stack.slice(-39), previous]);
    setRedoStack([]);
    const arrangement: Arrangement = { ...selected.arrangement, groups: nextGroups, createdAt: nowIso() };
    updateSelected((classroom) => ({ ...classroom, arrangement }));
    setCompare(null);
    if (message) notify(message);
  };

  const repeatsAfterMove = (studentId: string, targetGroup: number | null, groups: Group[]): boolean => {
    if (!selected || targetGroup === null) return false;
    const counts = buildPairCounts(selected.history);
    if (counts.arrangements === 0) return false;
    const mates = groups[targetGroup]?.studentIds.filter((id) => id !== studentId) ?? [];
    return mates.some((mate) => (counts.counts.get(pairKey(studentId, mate)) ?? 0) > 0);
  };

  const moveStudent = (studentId: string, targetGroup: number | null): void => {
    if (!selected?.arrangement) return;
    const next = moveStudentInGroups(selected.arrangement.groups, studentId, targetGroup);
    const message = repeatsAfterMove(studentId, targetGroup, next) ? t('arrangement.repeatedWarning') : t('arrangement.changed');
    applyGroups(next, message);
  };

  const swapStudents = (firstId: string, secondId: string): void => {
    if (!selected?.arrangement || firstId === secondId) return;
    const firstGroup = selected.arrangement.groups.findIndex((group) => group.studentIds.includes(firstId));
    const secondGroup = selected.arrangement.groups.findIndex((group) => group.studentIds.includes(secondId));
    if (firstGroup < 0 || secondGroup < 0 || firstGroup === secondGroup) return;
    const next = swapStudentsInGroups(selected.arrangement.groups, firstId, secondId);
    const repeated = repeatsAfterMove(firstId, secondGroup, next) || repeatsAfterMove(secondId, firstGroup, next);
    applyGroups(next, repeated ? t('arrangement.repeatedWarning') : t('arrangement.changed'));
    setSwapSource(null);
  };

  const renameGroup = (index: number, name: string): void => {
    if (!selected?.arrangement) return;
    updateSelected((classroom) => {
      if (!classroom.arrangement) return classroom;
      return {
        ...classroom,
        arrangement: {
          ...classroom.arrangement,
          groups: classroom.arrangement.groups.map((group, groupIndex) =>
            groupIndex === index ? { ...group, name: name.slice(0, 50) } : group,
          ),
        },
      };
    });
  };

  const toggleLock = (index: number): void => {
    if (!selected?.arrangement) return;
    updateSelected((classroom) => {
      if (!classroom.arrangement) return classroom;
      return {
        ...classroom,
        arrangement: {
          ...classroom.arrangement,
          groups: classroom.arrangement.groups.map((group, groupIndex) =>
            groupIndex === index ? { ...group, locked: !group.locked } : group,
          ),
        },
      };
    });
  };

  const undo = (): void => {
    if (!selected?.arrangement || undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1]!;
    const current = cloneGroups(selected.arrangement.groups);
    setUndoStack((stack) => stack.slice(0, -1));
    setRedoStack((stack) => [...stack, current]);
    updateSelected((classroom) => ({
      ...classroom,
      arrangement: classroom.arrangement
        ? { ...classroom.arrangement, groups: cloneGroups(previous), createdAt: nowIso() }
        : null,
    }));
  };

  const redo = (): void => {
    if (!selected?.arrangement || redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1]!;
    const current = cloneGroups(selected.arrangement.groups);
    setRedoStack((stack) => stack.slice(0, -1));
    setUndoStack((stack) => [...stack, current]);
    updateSelected((classroom) => ({
      ...classroom,
      arrangement: classroom.arrangement
        ? { ...classroom.arrangement, groups: cloneGroups(next), createdAt: nowIso() }
        : null,
    }));
  };

  const resetArrangement = (): void => {
    if (!selected?.arrangement) return;
    if (!window.confirm(t('arrangement.resetConfirm'))) return;
    updateSelected((classroom) => ({ ...classroom, arrangement: null }));
    clearTransient();
    notify(t('arrangement.removed'));
  };

  const saveHistory = (): void => {
    if (!selected?.arrangement) return;
    const snapshot: Arrangement = {
      ...selected.arrangement,
      id: newId('arr'),
      savedAt: nowIso(),
      plan: structuredClone(selected.arrangement.plan),
      groups: cloneGroups(selected.arrangement.groups),
    };
    const willTrim = selected.history.length >= selected.historyLimit;
    updateSelected((classroom) => ({
      ...classroom,
      history: [snapshot, ...classroom.history].slice(0, classroom.historyLimit),
    }));
    notify(willTrim ? t('arrangement.historyFull') : t('arrangement.savedHistory'));
  };

  const restoreHistory = (id: string): void => {
    if (!selected) return;
    const item = selected.history.find((entry) => entry.id === id);
    if (!item) return;
    if (selected.arrangement && !window.confirm(t('history.restoreConfirm'))) return;
    const arrangement: Arrangement = {
      ...item,
      id: newId('arr'),
      createdAt: nowIso(),
      plan: structuredClone(item.plan),
      groups: cloneGroups(item.groups),
    };
    updateSelected((classroom) => ({ ...classroom, arrangement }));
    setUndoStack([]);
    setRedoStack([]);
    setFailure(null);
    setSwapSource(null);
    setCompare(null);
    notify(t('history.restored'));
  };

  const deleteHistory = (id: string): void => {
    if (!window.confirm(t('history.deleteConfirm'))) return;
    updateSelected((classroom) => ({ ...classroom, history: classroom.history.filter((entry) => entry.id !== id) }));
    setCompare((current) => (current?.id === id ? null : current));
  };

  const compareHistory = (id: string): void => {
    if (!selected?.arrangement) return;
    const item = selected.history.find((entry) => entry.id === id);
    if (!item) return;
    const shared = countSharedPairs(item.groups, selected.arrangement.groups);
    setCompare({ id, shared });
    notify(t('history.compareSummary', { pairs: shared }));
  };

  const setHistoryLimit = (limit: number): void => {
    updateSelected((classroom) => ({
      ...classroom,
      historyLimit: HISTORY_LIMITS.includes(limit as (typeof HISTORY_LIMITS)[number]) ? limit : classroom.historyLimit,
      history: classroom.history.slice(0, limit),
    }));
  };

  const copyGroupText = async (): Promise<void> => {
    if (!selected?.arrangement) return;
    const text = groupsToText(selected.arrangement.groups, selected.students, (index, name) =>
      name.trim() || t('arrangement.group', { number: index + 1 }),
    );
    try {
      await navigator.clipboard.writeText(text);
      notify(t('arrangement.copied'));
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand('copy');
        notify(t('arrangement.copied'));
      } catch {
        notify(t('app.saveError'));
      }
      area.remove();
    }
  };

  const exportGroupsCsv = (): void => {
    if (!selected?.arrangement) return;
    const csv = groupsToCsv(selected.arrangement.groups, selected.students, (index, name) =>
      name.trim() || t('arrangement.group', { number: index + 1 }),
    );
    downloadText(`${safeFileStem(selected.name)} - groups.csv`, csv, 'text/csv');
  };

  const exportBackup = (): void => {
    if (!state) return;
    downloadText(`mosaic-backup-${new Date().toISOString().slice(0, 10)}.json`, createBackup(state));
    notify(t('export.backupDone'));
  };

  const importBackupState = (imported: AppState): void => {
    setState(imported);
    clearTransient();
    setQuery('');
    setFilter('all');
    notify(t('settings.imported'));
  };

  const deleteAllData = (): void => {
    void clearStoredState().finally(() => {
      setState(defaultState());
      clearTransient();
      setDialog(null);
      notify(t('settings.deletedAll'));
    });
  };

  const openPresentation = (): void => {
    if (!selected?.arrangement) return;
    const validation = validateArrangement(selected.arrangement.groups, selected.students, selected.plan);
    if (!validation.valid) {
      notify(t('arrangement.invalidBody'));
      return;
    }
    setSwapSource(null);
    setPresenting(true);
  };

  useEffect(() => {
    if (!swapSource) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setSwapSource(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [swapSource]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (!selected || dialog || presenting || !event.altKey || event.ctrlKey || event.metaKey) return;
      const key = event.key.toLowerCase();
      if (key === 'n') {
        event.preventDefault();
        setDialog({ kind: 'student', student: null });
      } else if (key === 'i') {
        event.preventDefault();
        setDialog({ kind: 'import' });
      } else if (key === 'g') {
        event.preventDefault();
        void handleGenerate(false);
      } else if (key === 'p') {
        event.preventDefault();
        openPresentation();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const diagnostics = useMemo(() => {
    if (!selected?.arrangement) return null;
    return summarizeArrangement(selected.arrangement.groups, selected.students, selected.plan, selected.history);
  }, [selected]);

  const issues = useMemo<PlanIssue[]>(() => {
    if (!selected) return [];
    return computePlanIssues(selected.plan, selected.students);
  }, [selected]);

  const filteredStudents = useMemo(() => {
    if (!selected) return [];
    const search = query.trim().toLowerCase();
    return selected.students.filter((student) => {
      if (filter === 'present' && student.absent) return false;
      if (filter === 'absent' && !student.absent) return false;
      if (!search) return true;
      return student.name.toLowerCase().includes(search) || student.tags.some((tag) => tag.toLowerCase().includes(search));
    });
  }, [filter, query, selected]);

  const saveLabel = saveStatus === 'saved' ? t('app.saved') : saveStatus === 'pending' ? t('app.saving') : t('app.saveError');

  if (!state) {
    return <div className="shell"><main className="empty" style={{ margin: '18vh auto' }}><h3>{t('app.loading')}</h3></main></div>;
  }

  return (
    <div className="shell">
      <a href="#workspace" className="skip-link">{t('app.skip')}</a>
      <header className="topbar">
        <div className="brand">
          <img src="./icon.svg" alt="" width={42} height={42} />
          <div>
            <div className="brand-name">Mosaic</div>
            <div className="brand-sub">{t('brand.byline')}</div>
          </div>
        </div>
        <span className="tagline">{t('brand.tagline')}</span>
        <div className="top-actions">
          <span className={`save-pill ${saveStatus}`} role="status" title={saveLabel}>
            <span className="save-dot" aria-hidden="true" /><span>{saveLabel}</span>
          </span>
          <button type="button" className="btn small" onClick={() => setDialog({ kind: 'help' })}>{t('common.help')}</button>
          <button
            type="button"
            className="btn small hide-mobile"
            onClick={() => updateStateSettings({ locale: locale === 'en-GB' ? 'zh-Hans' : 'en-GB' })}
            aria-label={t('settings.language')}
          >
            <IconGlobe size={15} />{locale === 'en-GB' ? '中文' : 'EN'}
          </button>
          <button type="button" className="btn small icon" onClick={() => setDialog({ kind: 'settings' })} aria-label={t('nav.settings')}>
            <IconSettings size={17} />
          </button>
        </div>
      </header>

      <div className="layout">
        <aside className="sidebar" aria-label={t('role.region.classes')}>
          <div className="panel side-panel">
            <div className="side-head">
              <span className="eyebrow">{t('nav.classes')}</span>
              <button type="button" className="btn small icon" onClick={() => setDialog({ kind: 'newClass' })} aria-label={t('nav.newClass')}><IconPlus size={16} /></button>
            </div>
            <div className="class-list">
              {classes.map((classroom, index) => {
                const present = classroom.students.filter((student) => !student.absent).length;
                return (
                  <button
                    type="button"
                    key={classroom.id}
                    className="class-item"
                    aria-current={classroom.id === state.selectedClassId ? 'true' : undefined}
                    onClick={() => selectClass(classroom.id)}
                  >
                    <span className="class-dot" style={{ background: TILE_COLORS[index % 4] }} aria-hidden="true">{classInitial(classroom.name)}</span>
                    <span style={{ minWidth: 0 }}>
                      <strong>{classroom.name}</strong>
                      <small>{t('classes.students', { count: classroom.students.length })} · {t('classes.present', { count: present })}</small>
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="side-actions">
              <button type="button" className="btn small" onClick={() => setDialog({ kind: 'newClass' })}><IconPlus size={14} />{t('nav.newClass')}</button>
              <button type="button" className="btn small" onClick={addSampleClass}><IconSpark size={14} />{t('nav.sample')}</button>
              <button type="button" className="btn small" onClick={() => setDialog({ kind: 'settings' })}><IconUpload size={14} />{t('nav.import')}</button>
              <button type="button" className="btn small" onClick={exportBackup}><IconDownload size={14} />JSON</button>
            </div>
          </div>
          <div className="privacy-note">
            <strong>{t('app.local')}</strong><br />{t('settings.storageBody')}
          </div>
          <p className="side-foot">Mosaic <strong>v{APP_VERSION}</strong> · MIT · Purysho</p>
        </aside>

        <main id="workspace" className="workspace" aria-label={t('role.region.workspace')}>
          {recovered && <div className="issues-box has-issues" role="alert">{t('app.recovered')}</div>}
          {!selected ? (
            <EmptyHome onCreate={() => setDialog({ kind: 'newClass' })} onSample={addSampleClass} t={t} />
          ) : (
            <>
              <div className="class-header">
                <div>
                  <span className="eyebrow">{t('classes.title')}</span>
                  <h1>{selected.name}</h1>
                  <p>{t('roster.presentCount', { present: eligibleStudents(selected.students).length, total: selected.students.length })} · {t('classes.students', { count: selected.students.length })}</p>
                </div>
                <div className="header-actions">
                  <button type="button" className="btn small" onClick={() => setDialog({ kind: 'renameClass' })}><IconEdit size={15} />{t('classes.rename')}</button>
                  <button type="button" className="btn small" onClick={duplicateSelectedClass}><IconCopy size={15} />{t('classes.duplicate')}</button>
                  <button type="button" className="btn small danger" onClick={deleteSelectedClass}><IconTrash size={15} />{t('classes.delete')}</button>
                </div>
              </div>

              <div className="work-grid">
                <div className="stack">
                  <RosterCard
                    classroom={selected}
                    students={filteredStudents}
                    query={query}
                    filter={filter}
                    onQuery={setQuery}
                    onFilter={setFilter}
                    onAdd={() => setDialog({ kind: 'student', student: null })}
                    onImport={() => setDialog({ kind: 'import' })}
                    onEdit={(student) => setDialog({ kind: 'student', student })}
                    onDelete={deleteStudent}
                    onToggleAbsent={toggleAbsent}
                    onExport={exportRoster}
                    t={t}
                  />
                  <HistoryCard
                    classroom={selected}
                    compare={compare}
                    onRestore={restoreHistory}
                    onDelete={deleteHistory}
                    onCompare={compareHistory}
                    onLimit={setHistoryLimit}
                    locale={locale}
                    t={t}
                  />
                </div>
                <div className="stack">
                  <PlanCard
                    classroom={selected}
                    issues={issues}
                    failure={failure}
                    busy={busy}
                    onPlan={setPlan}
                    onAddRule={addRule}
                    onRemoveRule={removeRule}
                    onAddFixed={addFixed}
                    onRemoveFixed={removeFixed}
                    onGenerate={() => void handleGenerate(false)}
                    onRegenerate={() => void handleGenerate(true)}
                    t={t}
                  />
                  <ArrangementCard
                    classroom={selected}
                    diagnostics={diagnostics}
                    failure={failure}
                    busy={busy}
                    canUndo={undoStack.length > 0}
                    canRedo={redoStack.length > 0}
                    swapSource={swapSource}
                    onSwapSource={setSwapSource}
                    onRenameGroup={renameGroup}
                    onToggleLock={toggleLock}
                    onMove={moveStudent}
                    onSwap={swapStudents}
                    onUndo={undo}
                    onRedo={redo}
                    onReset={resetArrangement}
                    onSaveHistory={saveHistory}
                    onRegenerate={() => void handleGenerate(true)}
                    onPresent={openPresentation}
                    onCopy={() => void copyGroupText()}
                    onCsv={exportGroupsCsv}
                    onPrint={(mode) => setPrintMode(mode)}
                    t={t}
                  />
                </div>
              </div>
            </>
          )}
        </main>
      </div>

      {dialog?.kind === 'newClass' && (
        <ClassDialog initialName="" title={t('dialog.newClassTitle')} submitLabel={t('dialog.create')} onClose={() => setDialog(null)} onSubmit={createClass} t={t} />
      )}
      {dialog?.kind === 'renameClass' && selected && (
        <ClassDialog initialName={selected.name} title={t('dialog.renameClassTitle')} submitLabel={t('dialog.save')} onClose={() => setDialog(null)} onSubmit={renameClass} t={t} />
      )}
      {dialog?.kind === 'student' && selected && (
        <StudentDialog student={dialog.student} students={selected.students} onSave={saveStudent} onClose={() => setDialog(null)} t={t} />
      )}
      {dialog?.kind === 'import' && selected && (
        <ImportDialog
          existingNames={selected.students.map((student) => student.name)}
          maxAdd={Math.max(0, MAX_STUDENTS_PER_CLASS - selected.students.length)}
          onCommit={importRows}
          onClose={() => setDialog(null)}
          t={t}
        />
      )}
      {dialog?.kind === 'settings' && (
        <SettingsDialog
          state={state}
          t={t}
          onLocale={(next) => updateStateSettings({ locale: next })}
          onTheme={(next) => updateStateSettings({ theme: next })}
          onImport={importBackupState}
          onDeleteAll={deleteAllData}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'help' && <HelpDialog onClose={() => setDialog(null)} t={t} />}

      {selected?.arrangement && printMode && (
        <PrintSheet mode={printMode} classroomName={selected.name} groups={selected.arrangement.groups} students={selected.students} t={t} />
      )}
      {presenting && selected?.arrangement && (
        <Presentation
          classroomName={selected.name}
          groups={selected.arrangement.groups}
          students={selected.students}
          t={t}
          onExit={() => setPresenting(false)}
        />
      )}
      <div className="toast-region" role="status" aria-live="polite" aria-label={t('role.status')}>
        {toast && <div className="toast">{toast}</div>}
      </div>
    </div>
  );
}

function EmptyHome({ onCreate, onSample, t }: { onCreate: () => void; onSample: () => void; t: Translator }) {
  return (
    <section className="panel card" style={{ overflow: 'hidden' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 28, alignItems: 'center' }}>
        <div>
          <span className="eyebrow">Mosaic · Purysho</span>
          <h1 style={{ fontFamily: 'var(--serif)', fontSize: 'clamp(2.2rem,5vw,3.7rem)', letterSpacing: '-.025em', margin: '10px 0 12px' }}>{t('brand.tagline')}</h1>
          <p style={{ color: 'var(--muted)', fontSize: '1.02rem', maxWidth: '48ch', marginBottom: 20 }}>{t('classes.emptyBody')}</p>
          <div className="btn-row">
            <button type="button" className="btn primary" onClick={onCreate}><IconPlus size={17} />{t('nav.newClass')}</button>
            <button type="button" className="btn accent" onClick={onSample}><IconSpark size={17} />{t('classes.emptySample')}</button>
          </div>
          {!IS_DESKTOP_APP && (
            <div className="download-box">
              <span className="download-title"><IconDownload size={14} />{t('download.title')}</span>
              <div className="download-buttons">
                {DESKTOP_DOWNLOADS.map((item) => (
                  <a
                    key={item.id}
                    className={`dl-btn dl-${item.id}`}
                    href={`${RELEASES_URL}/download/${item.file}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <item.Icon size={20} />
                    <span className="dl-text">
                      <span className="dl-name">{t(item.labelKey)}</span>
                      <span className="dl-sub">{t(item.subKey)}</span>
                    </span>
                  </a>
                ))}
              </div>
              <a className="download-all" href={RELEASES_URL} target="_blank" rel="noreferrer">{t('download.all')}</a>
              <p className="download-hint">{t('download.hint')}</p>
            </div>
          )}
          <p style={{ color: 'var(--muted)', fontSize: '.8rem', marginTop: 16 }}>{t('app.local')} {t('app.saved')}.</p>
        </div>
        <div aria-hidden="true" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, padding: 20, background: 'var(--solid)', borderRadius: 26, transform: 'rotate(-1.5deg)', maxWidth: 360, justifySelf: 'center', width: '100%' }}>
          {TILE_COLORS.map((color, index) => (
            <div key={color} style={{ background: color, borderRadius: 18, aspectRatio: '1', display: 'grid', placeItems: 'center', color: '#142d36', fontFamily: 'var(--serif)', fontWeight: 700, fontSize: '1.35rem', transform: `rotate(${index % 2 === 0 ? -2 : 2}deg)` }}>
              {['AO', 'BL', 'CM', 'DA'][index]}
            </div>
          ))}
        </div>
      </div>
      <hr className="divider" style={{ margin: '24px 0 16px' }} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 14 }}>
        {[
          [t('settings.storageTitle'), t('app.local')],
          [t('plan.rules'), t('plan.rulesHint')],
          [t('present.present'), t('present.namesOnly')],
        ].map(([title, body]) => (
          <div key={title as string}>
            <strong style={{ fontSize: '.86rem' }}>{title}</strong>
            <p style={{ color: 'var(--muted)', fontSize: '.8rem', marginTop: 3 }}>{body}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function RosterCard({ classroom, students, query, filter, onQuery, onFilter, onAdd, onImport, onEdit, onDelete, onToggleAbsent, onExport, t }: {
  classroom: Classroom;
  students: Student[];
  query: string;
  filter: RosterFilter;
  onQuery: (value: string) => void;
  onFilter: (value: RosterFilter) => void;
  onAdd: () => void;
  onImport: () => void;
  onEdit: (student: Student) => void;
  onDelete: (student: Student) => void;
  onToggleAbsent: (id: string) => void;
  onExport: () => void;
  t: Translator;
}) {
  const presentCount = classroom.students.filter((student) => !student.absent).length;
  const supportLabel = (level: SupportLevel): string =>
    level === 1 ? t('roster.supportLight') : level === 2 ? t('roster.supportSteady') : t('roster.supportFull');
  return (
    <section className="panel card" aria-labelledby="roster-heading">
      <div className="card-head">
        <div>
          <h2 id="roster-heading">{t('roster.title')}</h2>
          <p>{t('roster.presentCount', { present: presentCount, total: classroom.students.length })}</p>
        </div>
        <div className="btn-row">
          <button type="button" className="btn small accent" onClick={onAdd}><IconPlus size={15} />{t('roster.add')}</button>
          <button type="button" className="btn small" onClick={onImport}><IconUpload size={15} />{t('roster.import')}</button>
        </div>
      </div>
      <div className="roster-tools">
        <label className="search-wrap">
          <span className="sr-only">{t('roster.search')}</span>
          <input type="search" value={query} placeholder={t('roster.searchPlaceholder')} onChange={(event) => onQuery(event.target.value)} style={{ paddingLeft: 32 }} />
          <IconSearch size={15} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)' }} />
        </label>
        <div className="seg" role="group" aria-label={t('roster.filter')}>
          {(['all', 'present', 'absent'] as RosterFilter[]).map((value) => (
            <button key={value} type="button" aria-pressed={filter === value} onClick={() => onFilter(value)}>
              {value === 'all' ? t('roster.filterAll') : value === 'present' ? t('roster.filterPresent') : t('roster.filterAbsent')}
            </button>
          ))}
        </div>
      </div>
      {classroom.students.length === 0 ? (
        <div className="empty">
          <div aria-hidden="true" style={{ width: 54, height: 54, margin: '0 auto 10px', borderRadius: 16, background: 'var(--teal-wash)', display: 'grid', placeItems: 'center', color: 'var(--teal-deep)' }}><IconUsers size={28} /></div>
          <h3>{t('roster.emptyTitle')}</h3>
          <p>{t('roster.emptyBody')}</p>
          <div className="btn-row" style={{ justifyContent: 'center' }}>
            <button type="button" className="btn accent" onClick={onAdd}><IconPlus size={15} />{t('roster.add')}</button>
            <button type="button" className="btn" onClick={onImport}><IconUpload size={15} />{t('roster.import')}</button>
          </div>
        </div>
      ) : students.length === 0 ? (
        <div className="empty"><p>{t('roster.noMatches')}</p></div>
      ) : (
        <>
          <ul className="student-list">
            {students.map((student) => (
              <li key={student.id} className={`student-row${student.absent ? ' absent' : ''}`}>
                <button
                  type="button"
                  className={`presence-toggle${student.absent ? ' is-absent' : ''}`}
                  onClick={() => onToggleAbsent(student.id)}
                  aria-label={`${student.name}: ${student.absent ? t('roster.presentAction') : t('roster.absentAction')}`}
                  aria-pressed={student.absent}
                  title={student.absent ? t('roster.presentAction') : t('roster.absentAction')}
                >
                  {student.absent ? <IconX size={15} /> : <IconCheck size={15} />}
                </button>
                <div className="student-main">
                  <div className="student-name">{student.name}</div>
                  <div className="student-meta">
                    {student.absent && <span className="chip danger">{t('roster.absentChip')}</span>}
                    {student.supportLevel !== null && <span className="chip teal">{supportLabel(student.supportLevel)}</span>}
                    {student.participation === 'small' && <span className="chip">{t('roster.participationSmall')}</span>}
                    {student.participation === 'large' && <span className="chip">{t('roster.participationLarge')}</span>}
                    {student.tags.map((tag) => <span className="chip amber" key={tag}>{tag}</span>)}
                    {student.notes && <span className="chip" title={student.notes}>{t('roster.privateNote')}</span>}
                  </div>
                </div>
                <button type="button" className="btn small icon ghost" onClick={() => onEdit(student)} aria-label={t('roster.edit', { name: student.name })}><IconEdit size={15} /></button>
                <button type="button" className="btn small icon ghost" onClick={() => onDelete(student)} aria-label={t('roster.delete', { name: student.name })}><IconTrash size={15} /></button>
              </li>
            ))}
          </ul>
          {classroom.students.length > 0 && (
            <div style={{ marginTop: 10, display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="btn small ghost" onClick={onExport}><IconDownload size={15} />{t('roster.exportCsv')}</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function PlanCard({ classroom, issues, failure, busy, onPlan, onAddRule, onRemoveRule, onAddFixed, onRemoveFixed, onGenerate, onRegenerate, t }: {
  classroom: Classroom;
  issues: PlanIssue[];
  failure: EngineFailure | null;
  busy: boolean;
  onPlan: (mutator: (plan: GroupPlan) => GroupPlan) => void;
  onAddRule: (rule: Omit<Rule, 'id'>) => void;
  onRemoveRule: (id: string) => void;
  onAddFixed: (studentId: string, group: number) => void;
  onRemoveFixed: (id: string) => void;
  onGenerate: () => void;
  onRegenerate: () => void;
  t: Translator;
}) {
  const { plan, students } = classroom;
  const present = students.filter((student) => !student.absent);
  const byId = new Map(students.map((student) => [student.id, student.name]));
  const preview = previewPlan(plan, students);
  const [ruleKind, setRuleKind] = useState<Rule['kind']>('together');
  const [ruleStrength, setRuleStrength] = useState<Rule['strength']>('must');
  const [ruleA, setRuleA] = useState('');
  const [ruleB, setRuleB] = useState('');
  const [fixedStudent, setFixedStudent] = useState('');
  const [fixedGroup, setFixedGroup] = useState(1);
  const effectiveA = present.some((student) => student.id === ruleA) ? ruleA : (present[0]?.id ?? '');
  const effectiveB = present.some((student) => student.id === ruleB) ? ruleB : (present[1]?.id ?? present[0]?.id ?? '');
  const effectiveFixed = present.some((student) => student.id === fixedStudent) ? fixedStudent : (present[0]?.id ?? '');
  const maxGroup = Math.max(1, preview.groupCount);
  const hasErrors = issues.some((issue) => issue.severity === 'error');
  const couldGenerate = present.length > 0 && !hasErrors && !busy;
  const lockedCount = classroom.arrangement?.groups.filter((group) => group.locked).length ?? 0;

  const previewText = preview.summaryKind === 'empty'
    ? t('plan.previewEmpty')
    : preview.summaryKind === 'single'
      ? t('plan.previewSingle', { students: preview.eligibleCount })
      : preview.summaryKind === 'uneven'
        ? t('plan.previewUneven', { students: preview.eligibleCount, groups: preview.groupCount, larger: preview.largerGroups, large: preview.baseSize + 1, smaller: preview.smallerGroups, small: preview.baseSize })
        : t('plan.previewEven', { students: preview.eligibleCount, groups: preview.groupCount, base: preview.baseSize });

  const suggest = (suggestion: SuggestionCode): string => t(`fail.suggestion.${suggestion}` as MessageKey);

  return (
    <section className="panel card" aria-labelledby="plan-heading">
      <div className="card-head">
        <div>
          <h2 id="plan-heading">{t('plan.title')}</h2>
          <p>{t('plan.subtitle')}</p>
        </div>
        {classroom.arrangement && (
          <button type="button" className="btn small" onClick={onRegenerate} disabled={busy || present.length === 0} title={t('plan.fixedHint')}>
            <IconSpark size={15} />{t('gen.regenerate')}{lockedCount > 0 ? ` (${lockedCount})` : ''}
          </button>
        )}
      </div>
      <div className="form-stack">
        <div className="form-grid">
          <div className="field">
            {t('plan.sizingBy')}
            <div className="seg" role="group" aria-label={t('plan.sizingBy')}>
              <button type="button" aria-pressed={plan.sizing.kind === 'count'} onClick={() => onPlan((current) => ({ ...current, sizing: { kind: 'count', value: Math.max(1, preview.groupCount || 1) } }))}>{t('plan.byCount')}</button>
              <button type="button" aria-pressed={plan.sizing.kind === 'size'} onClick={() => onPlan((current) => ({ ...current, sizing: { kind: 'size', value: Math.max(1, preview.sizeValue) } }))}>{t('plan.bySize')}</button>
            </div>
          </div>
          <label className="field">
            {plan.sizing.kind === 'count' ? t('plan.count') : t('plan.size')}
            <input
              type="number"
              min={1}
              max={plan.sizing.kind === 'count' ? 60 : 150}
              step={1}
              value={plan.sizing.value}
              onChange={(event) => {
                const value = Math.max(1, Math.min(150, Math.trunc(Number(event.target.value) || 1)));
                onPlan((current) => ({ ...current, sizing: { ...current.sizing, value } }));
              }}
            />
          </label>
        </div>
        <div className="preview-line" aria-live="polite">{previewText}</div>

        <div className="field">
          {t('plan.mode')}
          <div className="mode-grid" role="group" aria-label={t('plan.mode')}>
            {(['balanced', 'similar', 'mixed', 'random'] as const).map((mode) => (
              <button key={mode} type="button" className="mode-option" aria-pressed={plan.mode === mode} onClick={() => onPlan((current) => ({ ...current, mode }))}>
                <span className="mode-mark" aria-hidden="true">
                  {[0, 1, 2, 3].map((tile) => (
                    <i key={tile} style={{ opacity: mode === 'random' ? 0.4 + tile * 0.15 : mode === 'similar' ? (tile < 2 ? 0.9 : 0.45) : mode === 'mixed' ? (tile % 2 === 0 ? 0.9 : 0.45) : 0.7 }} />
                  ))}
                </span>
                <span>
                  <strong>{t(`plan.mode${mode.charAt(0).toUpperCase()}${mode.slice(1)}` as MessageKey)}</strong>
                  <small>{t(`plan.mode${mode.charAt(0).toUpperCase()}${mode.slice(1)}Desc` as MessageKey)}</small>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="form-grid">
          <label className="field">
            {t('plan.seed')}
            <div style={{ display: 'flex', gap: 6 }}>
              <input type="text" value={plan.seed} maxLength={40} onChange={(event) => onPlan((current) => ({ ...current, seed: event.target.value }))} />
              <button type="button" className="btn small" onClick={() => onPlan((current) => ({ ...current, seed: randomSeed() }))}>{t('plan.newSeed')}</button>
            </div>
            <small>{t('plan.seedHint')}</small>
          </label>
          <div className="form-stack" style={{ gap: 8, justifyContent: 'center' }}>
            <label className="check">
              <input type="checkbox" checked={plan.balanceTags} onChange={(event) => onPlan((current) => ({ ...current, balanceTags: event.target.checked }))} />
              <span>{t('plan.balanceTags')}</span>
            </label>
            <label className="check">
              <input type="checkbox" checked={plan.avoidRepeats} onChange={(event) => onPlan((current) => ({ ...current, avoidRepeats: event.target.checked }))} />
              <span>{t('plan.avoidRepeats')}<small>{t('plan.avoidRepeatsHint')}</small></span>
            </label>
          </div>
        </div>

        <hr className="divider" />
        <div>
          <strong style={{ fontSize: '.9rem' }}>{t('plan.rules')}</strong>
          <p style={{ color: 'var(--muted)', fontSize: '.8rem', marginTop: 2 }}>{t('plan.rulesHint')}</p>
          <div className="rule-list">
            {plan.rules.length === 0 && <p style={{ color: 'var(--muted)', fontSize: '.82rem' }}>{t('plan.rulesEmpty')}</p>}
            {plan.rules.map((rule) => (
              <div className="rule-row" key={rule.id}>
                <span className={`chip ${rule.strength === 'must' ? 'teal' : 'amber'}`}>{t(rule.strength === 'must' ? 'plan.ruleMust' : 'plan.rulePrefer')} · {t(rule.kind === 'together' ? 'plan.ruleTogether' : 'plan.ruleApart')}</span>
                <span className="rule-text">{byId.get(rule.a) ?? '—'} <span aria-hidden="true">↔</span> {byId.get(rule.b) ?? '—'}</span>
                <button type="button" className="btn small icon ghost" onClick={() => onRemoveRule(rule.id)} aria-label={t('plan.removeRule')}><IconX size={15} /></button>
              </div>
            ))}
          </div>
          {present.length >= 2 && (
            <div className="inline-form">
              <select aria-label={t('plan.ruleTogether')} value={ruleKind} onChange={(event) => setRuleKind(event.target.value as Rule['kind'])}>
                <option value="together">{t('plan.ruleTogether')}</option>
                <option value="apart">{t('plan.ruleApart')}</option>
              </select>
              <select aria-label={t('plan.ruleMust')} value={ruleStrength} onChange={(event) => setRuleStrength(event.target.value as Rule['strength'])}>
                <option value="must">{t('plan.ruleMust')}</option>
                <option value="prefer">{t('plan.rulePrefer')}</option>
              </select>
              <select aria-label={t('plan.studentA')} value={effectiveA} onChange={(event) => setRuleA(event.target.value)}>
                {present.map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}
              </select>
              <select aria-label={t('plan.studentB')} value={effectiveB} onChange={(event) => setRuleB(event.target.value)}>
                {present.map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}
              </select>
              <button
                type="button"
                className="btn small primary"
                disabled={!effectiveA || !effectiveB || effectiveA === effectiveB}
                onClick={() => { if (effectiveA && effectiveB && effectiveA !== effectiveB) onAddRule({ kind: ruleKind, strength: ruleStrength, a: effectiveA, b: effectiveB }); }}
              >
                <IconPlus size={14} />{t('plan.addRule')}
              </button>
            </div>
          )}
        </div>

        <hr className="divider" />
        <div>
          <strong style={{ fontSize: '.9rem' }}>{t('plan.fixed')}</strong>
          <p style={{ color: 'var(--muted)', fontSize: '.8rem', marginTop: 2 }}>{t('plan.fixedHint')}</p>
          <div className="rule-list">
            {plan.fixed.length === 0 && <p style={{ color: 'var(--muted)', fontSize: '.82rem' }}>{t('plan.fixedEmpty')}</p>}
            {plan.fixed.map((entry) => (
              <div className="rule-row" key={entry.id}>
                <span className="chip amber">{t('plan.groupNumber', { number: entry.group })}</span>
                <span className="rule-text">{byId.get(entry.studentId) ?? '—'}</span>
                <button type="button" className="btn small icon ghost" onClick={() => onRemoveFixed(entry.id)} aria-label={t('plan.removeFixed', { name: byId.get(entry.studentId) ?? '' })}><IconX size={15} /></button>
              </div>
            ))}
          </div>
          {present.length > 0 && (
            <div className="inline-form">
              <select aria-label={t('plan.fixed')} value={effectiveFixed} onChange={(event) => setFixedStudent(event.target.value)}>
                {present.map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}
              </select>
              <select aria-label={t('plan.groupNumber', { number: fixedGroup })} value={Math.min(fixedGroup, maxGroup)} onChange={(event) => setFixedGroup(Number(event.target.value))}>
                {Array.from({ length: maxGroup }, (_, index) => <option key={index + 1} value={index + 1}>{t('plan.groupNumber', { number: index + 1 })}</option>)}
              </select>
              <button type="button" className="btn small" disabled={!effectiveFixed} onClick={() => onAddFixed(effectiveFixed, Math.min(fixedGroup, maxGroup))}>{t('plan.addFixed')}</button>
            </div>
          )}
        </div>

        <div className={`issues-box${hasErrors || failure ? ' has-issues' : ''}`} role="status">
          <strong>{t('plan.issues')}</strong>
          {issues.length === 0 && !failure ? (
            <p style={{ marginTop: 3, fontWeight: 600 }}><IconCheck size={14} style={{ verticalAlign: '-2px' }} /> {t('plan.issueOk')}</p>
          ) : (
            <ul>
              {issues.map((issue, index) => (
                <li key={`${issue.code}-${index}`}>
                  {t(`plan.issue.${issue.code}` as MessageKey, issue.params)}
                  {issue.suggestions.length > 0 && <span> {issue.suggestions.slice(0, 2).map(suggest).join(' ')}</span>}
                </li>
              ))}
              {failure && (
                <li>
                  <strong>{t('fail.title')}: </strong>{t(`fail.${failure.reason}` as MessageKey)} {failure.suggestions.length > 0 ? t(`fail.suggestion.${failure.suggestions[0]}` as MessageKey) : ''}
                </li>
              )}
            </ul>
          )}
        </div>
      </div>

      <div className="plan-cta" style={{ marginTop: 16 }}>
        <p>
          <strong>{classroom.arrangement ? t('gen.again') : t('plan.ready')}</strong>
          {present.length > 0 ? previewText : t('gen.needStudents')}
        </p>
        <button type="button" className="btn accent" onClick={onGenerate} disabled={!couldGenerate} aria-keyshortcuts="Alt+G">
          <IconSpark size={17} />{busy ? t('gen.building') : classroom.arrangement ? t('gen.again') : t('gen.generate')}
        </button>
      </div>
    </section>
  );
}

function ArrangementCard({ classroom, diagnostics, failure, busy, canUndo, canRedo, swapSource, onSwapSource, onRenameGroup, onToggleLock, onMove, onSwap, onUndo, onRedo, onReset, onSaveHistory, onRegenerate, onPresent, onCopy, onCsv, onPrint, t }: {
  classroom: Classroom;
  diagnostics: ReturnType<typeof summarizeArrangement> | null;
  failure: EngineFailure | null;
  busy: boolean;
  canUndo: boolean;
  canRedo: boolean;
  swapSource: string | null;
  onSwapSource: (id: string | null) => void;
  onRenameGroup: (index: number, name: string) => void;
  onToggleLock: (index: number) => void;
  onMove: (studentId: string, targetGroup: number | null) => void;
  onSwap: (firstId: string, secondId: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onReset: () => void;
  onSaveHistory: () => void;
  onRegenerate: () => void;
  onPresent: () => void;
  onCopy: () => void;
  onCsv: () => void;
  onPrint: (mode: 'sheets' | 'cards') => void;
  t: Translator;
}) {
  const arrangement = classroom.arrangement;
  const byId = new Map(classroom.students.map((student) => [student.id, student]));
  const labelFor = (index: number, name: string): string => name.trim() || t('arrangement.group', { number: index + 1 });

  if (!arrangement || !diagnostics) {
    return (
      <section className="panel card" aria-labelledby="arrangement-heading">
        <div className="card-head">
          <div>
            <h2 id="arrangement-heading">{t('arrangement.title')}</h2>
            <p>{t('arrangement.emptyBody')}</p>
          </div>
        </div>
        <div className="empty">
          <div aria-hidden="true" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, width: 58, margin: '0 auto 12px' }}>
            {TILE_COLORS.map((color) => <span key={color} style={{ height: 26, borderRadius: 8, background: color, opacity: 0.9 }} />)}
          </div>
          <h3>{t('arrangement.emptyTitle')}</h3>
          <p>{t('arrangement.emptyBody')}</p>
          {failure && <div className="issues-box has-issues" role="alert" style={{ textAlign: 'left' }}><strong>{t('fail.title')}</strong><br />{t(`fail.${failure.reason}` as MessageKey)}</div>}
        </div>
      </section>
    );
  }

  const { validation, sizes, groupCount } = diagnostics;
  const valid = validation.valid;
  const preview = previewPlan(classroom.plan, classroom.students);
  const explanation = preview.summaryKind === 'uneven'
    ? t('arrangement.explanationUneven', { students: preview.eligibleCount, groups: preview.groupCount, larger: preview.largerGroups, large: preview.baseSize + 1, smaller: preview.smallerGroups, small: preview.baseSize })
    : t('arrangement.explanationEven', { students: preview.eligibleCount, groups: preview.groupCount, size: preview.baseSize });
  const placed = new Set(arrangement.groups.flatMap((group) => group.studentIds));
  const unassigned = classroom.students.filter((student) => !student.absent && !placed.has(student.id));
  const unmetPrefs = validation.preferences.unsatisfied.map((preference) =>
    `${byId.get(preference.a)?.name ?? '—'} / ${byId.get(preference.b)?.name ?? '—'} (${t(preference.kind === 'together' ? 'plan.ruleTogether' : 'plan.ruleApart')})`,
  );
  const swapName = swapSource ? (byId.get(swapSource)?.name ?? '') : '';
  const actionDisabled = !valid || busy;

  return (
    <section className="panel card" aria-labelledby="arrangement-heading">
      <div className="card-head">
        <div>
          <h2 id="arrangement-heading">{t('arrangement.title')}</h2>
          <p>{t('arrangement.positions', { groups: groupCount, students: validation.assignedCount })}</p>
        </div>
        <div className="btn-row">
          <button type="button" className="btn small icon" onClick={onUndo} disabled={!canUndo} aria-label={t('arrangement.undo')} title={t('arrangement.undo')}><IconUndo size={16} /></button>
          <button type="button" className="btn small icon" onClick={onRedo} disabled={!canRedo} aria-label={t('arrangement.redo')} title={t('arrangement.redo')}><IconRedo size={16} /></button>
          <button type="button" className="btn small primary" onClick={onPresent} disabled={actionDisabled} aria-keyshortcuts="Alt+P"><IconPlay size={15} />{t('arrangement.present')}</button>
        </div>
      </div>

      <div className="arrangement-wrap">
        {!valid ? (
          <div className="issues-box has-issues" role="alert">
            <strong>{t('arrangement.invalidTitle')}</strong>
            <p style={{ marginTop: 3, fontWeight: 500 }}>{t('arrangement.invalidBody')}</p>
            <ul>
              {validation.violations.slice(0, 5).map((violation, index) => (
                <li key={`${violation.code}-${index}`}>{t(`arrangement.violation.${violation.code}` as MessageKey)}</li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="issues-box" role="status">
            <IconCheck size={15} style={{ verticalAlign: '-3px' }} />{' '}
            {validation.mandatory.total > 0
              ? t('arrangement.valid', { count: validation.mandatory.total })
              : t('arrangement.validNone')}
          </div>
        )}

        {failure && (
          <div className="issues-box has-issues" role="alert">
            <strong>{t('fail.title')}</strong> — {t(`fail.${failure.reason}` as MessageKey)}
            <div style={{ marginTop: 4, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              {failure.suggestions.map((suggestion) => <span className="chip amber" key={suggestion}>{t(`fail.suggestion.${suggestion}` as MessageKey)}</span>)}
              <button type="button" className="btn small" onClick={onRegenerate} disabled={busy}>{t('gen.regenerate')}</button>
            </div>
          </div>
        )}

        <div className="diag-grid">
          <div className="diag">
            <span>{t('arrangement.sizeBalance')}</span>
            <strong className={diagnostics.evenlyBalanced ? 'ok' : 'warn'}>
              {diagnostics.evenlyBalanced
                ? t('arrangement.sizeBalanced', { sizes: sizes.join(' · ') })
                : t('arrangement.sizeUneven', { sizes: sizes.join(' · ') })}
            </strong>
          </div>
          <div className="diag">
            <span>{t('arrangement.mandatory')}</span>
            <strong className={validation.mandatory.ok ? 'ok' : 'bad'}>{t('arrangement.mandatoryMet', { satisfied: validation.mandatory.satisfied, total: validation.mandatory.total })}</strong>
          </div>
          <div className="diag">
            <span>{t('arrangement.preferences')}</span>
            {validation.preferences.total === 0 ? (
              <strong>{t('arrangement.noPreferences')}</strong>
            ) : (
              <strong className={validation.preferences.satisfied === validation.preferences.total ? 'ok' : 'warn'}>
                {t('arrangement.preferencesMet', { satisfied: validation.preferences.satisfied, total: validation.preferences.total })}
              </strong>
            )}
          </div>
          <div className="diag">
            <span>{t('arrangement.repeats')}</span>
            {!classroom.plan.avoidRepeats ? (
              <strong>{t('arrangement.repeatsOff')}</strong>
            ) : diagnostics.repeatedPairs === 0 ? (
              <strong className="ok">{t('arrangement.repeatsNone')}</strong>
            ) : (
              <strong className="warn">{t('arrangement.repeatsCount', { pairs: diagnostics.repeatedPairs })}</strong>
            )}
          </div>
          <div className="diag">
            <span>{t('arrangement.tags')}</span>
            {classroom.plan.balanceTags ? (
              <strong className={diagnostics.tagBalanced ? 'ok' : 'warn'}>
                {diagnostics.tagBalanced
                  ? t('arrangement.tagsBalanced', { spread: diagnostics.maxTagSpread })
                  : t('arrangement.tagsUnbalanced', { spread: diagnostics.maxTagSpread })}
              </strong>
            ) : (
              <strong>{t('common.off')}</strong>
            )}
          </div>
        </div>

        <p className="explanation">
          {t('arrangement.explanation', { explanation })}{' '}
          {classroom.plan.mode === 'similar' || classroom.plan.mode === 'mixed'
            ? diagnostics.modeMet === null
              ? t('arrangement.levelsNotAssessable')
              : t(diagnostics.modeMet ? 'arrangement.levelsMet' : 'arrangement.levelsUnmet', { mode: t(`plan.mode${classroom.plan.mode.charAt(0).toUpperCase()}${classroom.plan.mode.slice(1)}` as MessageKey) })
            : ''}
        </p>
        {unmetPrefs.length > 0 && <p className="explanation">{t('arrangement.unmetPrefs', { list: unmetPrefs.join('; ') })}</p>}
        <p className="explanation">{t('arrangement.notScientific')}</p>

        {swapSource && (
          <div className="preview-line" role="status">
            {t('arrangement.swappingHint', { name: swapName })}{' '}
            <button type="button" className="btn small" onClick={() => onSwapSource(null)}>{t('arrangement.cancelSwap')}</button>
          </div>
        )}

        {unassigned.length > 0 && (
          <div className="unassigned-box">
            <h3>{t('arrangement.unassigned')}</h3>
            <ul className="group-members">
              {unassigned.map((student) => (
                <li className="member" key={student.id}>
                  <div className="member-top">
                    <span className="member-name">{student.name}</span>
                    <select
                      aria-label={t('arrangement.assignTo', { name: student.name })}
                      value=""
                      onChange={(event) => { if (event.target.value !== '') onMove(student.id, Number(event.target.value)); }}
                    >
                      <option value="" disabled>{t('arrangement.moveLabel')}</option>
                      {arrangement.groups.map((group, groupIndex) => (
                        <option key={group.id} value={groupIndex}>{labelFor(groupIndex, group.name)}</option>
                      ))}
                    </select>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="group-grid">
          {arrangement.groups.map((group, groupIndex) => {
            const groupLabel = labelFor(groupIndex, group.name);
            return (
              <article className={`group-card${group.locked ? ' locked' : ''}`} key={group.id} data-color={groupIndex % 4} aria-label={groupLabel}>
                <div className="group-head">
                  <span className="group-index" aria-hidden="true">{groupIndex + 1}</span>
                  <input
                    className="group-name-input"
                    type="text"
                    value={group.name}
                    maxLength={50}
                    placeholder={t('arrangement.group', { number: groupIndex + 1 })}
                    onChange={(event) => onRenameGroup(groupIndex, event.target.value)}
                    aria-label={`${t('arrangement.groupName')} ${groupIndex + 1}`}
                  />
                  <button
                    type="button"
                    className={`btn small icon${group.locked ? ' accent' : ' ghost'}`}
                    onClick={() => onToggleLock(groupIndex)}
                    aria-label={group.locked ? t('arrangement.unlock', { number: groupIndex + 1 }) : t('arrangement.lock', { number: groupIndex + 1 })}
                    aria-pressed={group.locked}
                    title={group.locked ? t('arrangement.unlock', { number: groupIndex + 1 }) : t('arrangement.lock', { number: groupIndex + 1 })}
                  >
                    {group.locked ? <IconLock size={15} /> : <IconUnlock size={15} />}
                  </button>
                </div>
                {group.locked && <span className="chip teal" style={{ marginBottom: 6 }}><IconLock size={11} />{t('arrangement.locked')}</span>}
                {group.studentIds.length === 0 ? (
                  <p style={{ color: 'var(--muted)', fontSize: '.76rem', padding: '6px 2px' }}>{t('arrangement.emptyGroup')}</p>
                ) : (
                  <ul className="group-members">
                    {group.studentIds.map((studentId, memberIndex) => {
                      const student = byId.get(studentId);
                      const name = student?.name ?? '—';
                      const canSwap = Boolean(swapSource && swapSource !== studentId && !arrangement.groups[groupIndex]?.studentIds.includes(swapSource));
                      return (
                        <li className="member" key={`${studentId}-${memberIndex}`}>
                          <div className="member-top">
                            <span className="member-name">{name}</span>
                            <button
                              type="button"
                              className="btn small ghost"
                              onClick={() => {
                                if (swapSource && swapSource !== studentId) onSwap(swapSource, studentId);
                                else onSwapSource(studentId);
                              }}
                              disabled={studentId === swapSource || Boolean(swapSource && !canSwap)}
                              aria-label={swapSource ? t('arrangement.swapHere', { name }) : `${t('arrangement.swap')} — ${name}`}
                            >
                              {swapSource && canSwap ? t('arrangement.swapHere', { name }) : t('arrangement.swap')}
                            </button>
                          </div>
                          <div className="member-actions">
                            <select
                              aria-label={t('arrangement.move', { name })}
                              value=""
                              onChange={(event) => {
                                const value = event.target.value;
                                if (value === 'out') onMove(studentId, null);
                                else if (value !== '') onMove(studentId, Number(value));
                              }}
                            >
                              <option value="" disabled>{t('arrangement.moveLabel')}</option>
                              {arrangement.groups.map((target, targetIndex) => targetIndex === groupIndex ? null : (
                                <option key={target.id} value={targetIndex}>{labelFor(targetIndex, target.name)}</option>
                              ))}
                              <option value="out">{t('arrangement.removeFromGroup', { name })}</option>
                            </select>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </article>
            );
          })}
        </div>

        <hr className="divider" />
        <div className="btn-row">
          <button type="button" className="btn small" onClick={onSaveHistory} disabled={actionDisabled}><IconCheck size={15} />{t('arrangement.saveHistory')}</button>
          <button type="button" className="btn small" onClick={onCopy} disabled={actionDisabled}><IconCopy size={15} />{t('arrangement.copy')}</button>
          <button type="button" className="btn small" onClick={onCsv} disabled={actionDisabled}><IconDownload size={15} />{t('arrangement.csv')}</button>
          <button type="button" className="btn small" onClick={() => onPrint('sheets')} disabled={actionDisabled}><IconPrint size={15} />{t('arrangement.print')}</button>
          <button type="button" className="btn small" onClick={() => onPrint('cards')} disabled={actionDisabled}>{t('print.individual')}</button>
          <button type="button" className="btn small danger" onClick={onReset}>{t('arrangement.reset')}</button>
        </div>
      </div>
    </section>
  );
}

function HistoryCard({ classroom, compare, onRestore, onDelete, onCompare, onLimit, locale, t }: {
  classroom: Classroom;
  compare: { id: string; shared: number } | null;
  onRestore: (id: string) => void;
  onDelete: (id: string) => void;
  onCompare: (id: string) => void;
  onLimit: (limit: number) => void;
  locale: Locale;
  t: Translator;
}) {
  const formatter = new Intl.DateTimeFormat(locale === 'zh-Hans' ? 'zh-CN' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <section className="panel card" aria-labelledby="history-heading">
      <div className="card-head">
        <div>
          <h2 id="history-heading">{t('history.title')}</h2>
          <p>{t('history.subtitle', { limit: classroom.historyLimit })}</p>
        </div>
        <label className="field" style={{ minWidth: 110 }}>
          <span className="sr-only">{t('history.limit')}</span>
          <select value={classroom.historyLimit} onChange={(event) => onLimit(Number(event.target.value))} aria-label={t('history.limit')}>
            {HISTORY_LIMITS.map((limit) => <option key={limit} value={limit}>{t('history.limit')}: {limit}</option>)}
          </select>
        </label>
      </div>
      {classroom.history.length === 0 ? (
        <div className="empty" style={{ padding: '14px 8px' }}><p>{t('history.empty')}</p></div>
      ) : (
        <div className="history-list">
          {classroom.history.map((item) => (
            <div className="history-item" key={item.id}>
              <div>
                <strong>{t('history.savedOn', { date: formatter.format(new Date(item.savedAt ?? item.createdAt)) })}</strong>
                <small>{t('arrangement.positions', { groups: item.groups.length, students: item.groups.reduce((total, group) => total + group.studentIds.length, 0) })}</small>
                {compare?.id === item.id && <small style={{ display: 'block', color: 'var(--teal-deep)', fontWeight: 700 }}>{t('history.compareSummary', { pairs: compare.shared })}</small>}
              </div>
              <button type="button" className="btn small" onClick={() => onCompare(item.id)} disabled={!classroom.arrangement} title={t('history.compareTitle')}>{t('history.compare')}</button>
              <button type="button" className="btn small accent" onClick={() => onRestore(item.id)}>{t('history.restore')}</button>
              <button type="button" className="btn small icon ghost" onClick={() => onDelete(item.id)} aria-label={t('history.delete')}><IconTrash size={15} /></button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
