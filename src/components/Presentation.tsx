import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Group, Student } from '../domain/types';
import type { Translator } from '../i18n';
import { IconChevronLeft, IconChevronRight, IconPlay } from './Icons';

interface Props {
  classroomName: string;
  groups: Group[];
  students: Student[];
  t: Translator;
  onExit: () => void;
}

const COLORS = ['#70C9BB', '#E5B875', '#A6B3DE', '#D88E91'];

export default function Presentation({ classroomName, groups, students, t, onExit }: Props) {
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [textScale, setTextScale] = useState(1);
  const [highContrast, setHighContrast] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);

  const names = useMemo(() => {
    const byId = new Map(students.map((student) => [student.id, student.name]));
    return new Map(groups.map((group) => [group.id, group.studentIds.map((id) => byId.get(id) ?? '').filter(Boolean)]));
  }, [groups, students]);

  const total = groups.length;
  const safeIndex = Math.min(index, Math.max(0, total - 1));
  const current = groups[safeIndex];
  const labelFor = useCallback(
    (group: Group, groupIndex: number): string => group.name.trim() || t('arrangement.group', { number: groupIndex + 1 }),
    [t],
  );

  const go = useCallback(
    (direction: 1 | -1) => {
      setShowAll(false);
      setIndex((value) => Math.min(Math.max(0, total - 1), value + direction));
      setRevealed(false);
    },
    [total],
  );

  const advance = useCallback(() => {
    if (total === 0) return;
    if (showAll) {
      setShowAll(false);
      setIndex(0);
      setRevealed(true);
      return;
    }
    if (!revealed) {
      setRevealed(true);
      return;
    }
    if (index < total - 1) {
      setIndex(index + 1);
      setRevealed(false);
    }
  }, [index, revealed, showAll, total]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onExit();
      } else if (event.key === 'ArrowRight' || event.key === 'PageDown') {
        event.preventDefault();
        go(1);
      } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
        event.preventDefault();
        go(-1);
      } else if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        advance();
      } else if (event.key === '+' || event.key === '=') {
        setTextScale((value) => Math.min(1.6, Number((value + 0.1).toFixed(2))));
      } else if (event.key === '-') {
        setTextScale((value) => Math.max(0.75, Number((value - 0.1).toFixed(2))));
      }
    };
    window.addEventListener('keydown', onKey);
    stageRef.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [advance, go, onExit]);

  return (
    <div className={`present${highContrast ? ' high-contrast' : ''}`} role="dialog" aria-modal="true" aria-label={t('present.present')}>
      <div className="present-top">
        <span className="present-title">{classroomName}</span>
        <button type="button" className="btn small" onClick={() => setTextScale((s) => Math.max(0.75, Number((s - 0.1).toFixed(2))))} aria-label={t('present.smaller')}>A−</button>
        <button type="button" className="btn small" onClick={() => setTextScale((s) => Math.min(1.6, Number((s + 0.1).toFixed(2))))} aria-label={t('present.larger')}>A+</button>
        <button type="button" className="btn small" aria-pressed={highContrast} onClick={() => setHighContrast((value) => !value)}>
          {t('present.contrast')}
        </button>
        <button type="button" className="btn small" onClick={onExit}>Esc · {t('present.exit')}</button>
      </div>
      <div className="present-stage" ref={stageRef} tabIndex={-1} style={{ '--text-scale': textScale } as CSSProperties}>
        {total === 0 ? (
          <div className="present-single"><h2>{t('arrangement.emptyTitle')}</h2></div>
        ) : showAll ? (
          <div className="present-all" aria-live="polite">
            {groups.map((group, groupIndex) => (
              <article className="present-card" key={group.id} style={{ '--tile': COLORS[groupIndex % COLORS.length] } as CSSProperties}>
                <h2>{labelFor(group, groupIndex)}</h2>
                <ul>
                  {(names.get(group.id) ?? []).map((name, nameIndex) => <li key={`${name}-${nameIndex}`}>{name}</li>)}
                </ul>
              </article>
            ))}
          </div>
        ) : current && revealed ? (
          <div className="present-single" aria-live="polite">
            <h2>{labelFor(current, safeIndex)}</h2>
            <ul className="present-names single">
              {(names.get(current.id) ?? []).map((name, nameIndex) => (
                <li key={`${name}-${nameIndex}`} style={{ '--tile': COLORS[safeIndex % COLORS.length] } as CSSProperties}>{name}</li>
              ))}
            </ul>
          </div>
        ) : current ? (
          <div className="present-single">
            <div className="present-card reveal" style={{ '--tile': COLORS[safeIndex % COLORS.length] } as CSSProperties}>
              <h2>{labelFor(current, safeIndex)}</h2>
              <p>{t('present.reveal')}</p>
            </div>
          </div>
        ) : null}
      </div>
      <div className="present-foot">
        <span>{t('present.hint')} {t('present.namesOnly')}</span>
        <span>{t('present.progress', { current: Math.min(safeIndex + 1, total), total })}</span>
        <div className="btn-row">
          <button type="button" className="btn small" onClick={() => setShowAll(true)}>{t('present.all')}</button>
          <button type="button" className="btn small" onClick={() => go(-1)} disabled={showAll || safeIndex <= 0}><IconChevronLeft size={15} />{t('present.previous')}</button>
          {!showAll && !revealed ? (
            <button type="button" className="btn small accent" onClick={() => setRevealed(true)}><IconPlay size={15} />{t('present.reveal')}</button>
          ) : (
            <button type="button" className="btn small accent" onClick={() => go(1)} disabled={!showAll && safeIndex >= total - 1}>{t('present.next')}<IconChevronRight size={15} /></button>
          )}
        </div>
      </div>
    </div>
  );
}
