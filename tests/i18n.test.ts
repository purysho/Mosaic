import { describe, expect, it } from 'vitest';
import { dictionaries, enGB, missingKeys, translate, zhHans, type MessageKey } from '../src/i18n';

describe('localisation completeness', () => {
  it('has no missing keys in either locale', () => {
    expect(missingKeys('en-GB')).toEqual([]);
    expect(missingKeys('zh-Hans')).toEqual([]);
    expect(Object.keys(zhHans).sort()).toEqual(Object.keys(enGB).sort());
  });

  it('has no empty translations', () => {
    for (const locale of ['en-GB', 'zh-Hans'] as const) {
      for (const key of Object.keys(enGB) as MessageKey[]) {
        expect(dictionaries[locale][key]?.trim().length, `${locale}:${key}`).toBeGreaterThan(0);
      }
    }
  });

  it('keeps interpolation placeholders aligned between English and Simplified Chinese', () => {
    const placeholders = (text: string): string[] => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1] as string).sort();
    for (const key of Object.keys(enGB) as MessageKey[]) {
      expect(placeholders(zhHans[key]), key).toEqual(placeholders(enGB[key]));
    }
  });

  it('translates the complete interface, presentation and accessibility strings', () => {
    const changed = (Object.keys(enGB) as MessageKey[]).filter((key) => enGB[key] !== zhHans[key]);
    expect(changed.length).toBeGreaterThan(300);
    expect(translate('zh-Hans', 'brand.tagline')).toBe('每一位学生，都有归属。');
    expect(translate('zh-Hans', 'present.present')).toBe('展示模式');
    expect(translate('zh-Hans', 'role.status')).toBe('状态通知');
    expect(translate('en-GB', 'classes.students', { count: 24 })).toBe('24 students');
    expect(translate('zh-Hans', 'classes.students', { count: 24 })).toBe('24 名学生');
  });

  it('interpolates every placeholder without leaving braces behind', () => {
    const params = { count: 3, present: 4, total: 5, name: 'Amara', classes: 1, students: 2, currentClasses: 3, version: '1.0.0' };
    for (const locale of ['en-GB', 'zh-Hans'] as const) {
      const result = translate(locale, 'arrangement.explanationUneven', {
        students: 8, groups: 3, larger: 2, large: 3, smaller: 1, small: 2,
      });
      expect(result).toContain('8');
      expect(result).not.toMatch(/\{\w+\}/);
      expect(translate(locale, 'classes.students', params)).not.toMatch(/\{\w+\}/);
    }
  });

  it('does not translate user-entered names — only template text', () => {
    expect(translate('zh-Hans', 'roster.edit', { name: 'Amara Okafor' })).toBe('编辑 Amara Okafor');
    expect(translate('en-GB', 'roster.edit', { name: 'Amara Okafor' })).toBe('Edit Amara Okafor');
  });
});
