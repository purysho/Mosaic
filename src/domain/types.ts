export const SUPPORT_LEVELS = [1, 2, 3] as const;
export type SupportLevel = (typeof SUPPORT_LEVELS)[number];

export const PARTICIPATION_OPTIONS = ['any', 'small', 'large'] as const;
export type Participation = (typeof PARTICIPATION_OPTIONS)[number];

export const GROUPING_MODES = ['balanced', 'similar', 'mixed', 'random'] as const;
export type GroupingMode = (typeof GROUPING_MODES)[number];

export const LOCALES = ['en-GB', 'zh-Hans'] as const;
export type Locale = (typeof LOCALES)[number];

export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

export type RuleKind = 'together' | 'apart';
export type RuleStrength = 'must' | 'prefer';
export type SizingKind = 'count' | 'size';

export interface Student {
  id: string;
  name: string;
  /** Teacher-defined context, 1 = lighter support, 2 = steady, 3 = fuller support. Never shown in presentation. */
  supportLevel: SupportLevel | null;
  participation: Participation;
  tags: string[];
  /** Private teacher note. Never shown in presentation or exported group lists. */
  notes: string;
  absent: boolean;
}

export interface Rule {
  id: string;
  kind: RuleKind;
  strength: RuleStrength;
  a: string;
  b: string;
}

export interface FixedAssignment {
  id: string;
  studentId: string;
  /** 1-based group number in the class plan. */
  group: number;
}

export interface GroupPlan {
  mode: GroupingMode;
  sizing: { kind: SizingKind; value: number };
  seed: string;
  balanceTags: boolean;
  avoidRepeats: boolean;
  rules: Rule[];
  fixed: FixedAssignment[];
}

export interface Group {
  id: string;
  /** Empty string means the localised default ("Group 1", "第 1 组", ...). */
  name: string;
  locked: boolean;
  studentIds: string[];
}

export interface Arrangement {
  id: string;
  plan: GroupPlan;
  groups: Group[];
  createdAt: string;
  savedAt?: string;
}

export interface Classroom {
  id: string;
  name: string;
  students: Student[];
  plan: GroupPlan;
  arrangement: Arrangement | null;
  history: Arrangement[];
  historyLimit: number;
  createdAt: string;
  updatedAt: string;
}

export interface AppSettings {
  locale: Locale;
  theme: Theme;
}

export interface AppState {
  schemaVersion: 2;
  classes: Classroom[];
  selectedClassId: string | null;
  settings: AppSettings;
}

export type FailureCode =
  | 'NO_STUDENTS'
  | 'TOO_MANY_STUDENTS'
  | 'INVALID_SIZING'
  | 'TOO_FEW_BLOCKS'
  | 'MANDATORY_CONTRADICTION'
  | 'FIXED_CONFLICT'
  | 'LOCKED_CONFLICT'
  | 'NO_FEASIBLE_ASSIGNMENT'
  | 'SEARCH_EXHAUSTED'
  | 'INTERNAL_VALIDATION';

export type SuggestionCode =
  | 'reduceGroups'
  | 'increaseGroups'
  | 'removeRule'
  | 'checkAbsences'
  | 'unlockGroup'
  | 'removeFixed'
  | 'increaseBudget'
  | 'regenerate';

export interface EngineFailure {
  status: 'infeasible';
  reason: 'impossible' | 'budget' | 'invalid-input' | 'internal';
  code: FailureCode;
  params: Record<string, string | number>;
  studentIds?: string[];
  ruleIds?: string[];
  suggestions: SuggestionCode[];
}

export interface Violation {
  code:
    | 'missing-student'
    | 'duplicate-student'
    | 'unknown-student'
    | 'absent-student'
    | 'empty-group'
    | 'wrong-group-count'
    | 'mandatory-together'
    | 'mandatory-apart'
    | 'fixed-assignment';
  groupIndex?: number;
  studentId?: string;
  otherStudentId?: string;
  ruleId?: string;
  expectedGroup?: number;
}

export interface UnsatisfiedPreference {
  ruleId: string;
  kind: RuleKind;
  a: string;
  b: string;
}

export interface ArrangementValidation {
  complete: boolean;
  valid: boolean;
  eligibleCount: number;
  assignedCount: number;
  violations: Violation[];
  mandatory: {
    total: number;
    satisfied: number;
    ok: boolean;
  };
  preferences: {
    total: number;
    satisfied: number;
    unsatisfied: UnsatisfiedPreference[];
  };
}

export interface Diagnostics {
  validation: ArrangementValidation;
  sizes: number[];
  groupCount: number;
  expectedGroupCount: number;
  minSize: number;
  maxSize: number;
  sizeSpread: number;
  evenlyBalanced: boolean;
  repeatedPairs: number;
  repeatedPairInstances: number;
  tagBalanced: boolean;
  maxTagSpread: number;
  levelMode: GroupingMode;
  modeMet: boolean | null;
  unresolvedSoft: string[];
}

export interface GenerationOptions {
  locked?: Array<{ index: number; group: Group }>;
  maxNodes?: number;
  budgetMs?: number;
  /** Deterministic seed override, used by tests and previews; defaults to plan.seed. */
  seed?: string;
}

export interface GenerationSuccess {
  status: 'ok';
  groups: Group[];
  diagnostics: Diagnostics;
  metrics: {
    seed: string;
    nodesVisited: number;
    localSearchSteps: number;
    elapsedMs: number;
    usedRelaxedSizes: boolean;
  };
}

export type GenerationResult = GenerationSuccess | EngineFailure;

export interface PlanPreview {
  eligibleCount: number;
  groupCount: number;
  targetSizes: number[];
  summaryKind: 'empty' | 'even' | 'uneven' | 'single';
  baseSize: number;
  largerGroups: number;
  smallerGroups: number;
  sizeValue: number;
}

export interface PlanIssue {
  code: FailureCode | 'PREFERENCE_CONFLICT' | 'DUPLICATE_FIXED' | 'RULE_SELF';
  severity: 'error' | 'warning';
  params: Record<string, string | number>;
  studentIds?: string[];
  ruleIds?: string[];
  suggestions: SuggestionCode[];
}
