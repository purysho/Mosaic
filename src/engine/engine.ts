import type {
  Arrangement,
  EngineFailure,
  FailureCode,
  GenerationOptions,
  GenerationResult,
  Group,
  GroupPlan,
  GroupingMode,
  Student,
  SuggestionCode,
} from '../domain/types';
import { createRng, type Rng } from './rng';
import {
  buildPairCounts,
  evenSplit,
  expectedGroupCount,
  pairKey,
  summarizeArrangement,
  validateArrangement,
} from './validate';

const MAX_PRESENT_STUDENTS = 150;
const PREFERENCE_WEIGHT = 6;
const REPEAT_WEIGHT = 2.25;
const SIZE_WEIGHT = 8;
const TAG_WEIGHT = 1.4;
const LEVEL_WEIGHTS: Record<GroupingMode, number> = {
  similar: 1.8,
  mixed: 1.6,
  balanced: 0.55,
  random: 0,
};

interface AtomicBlock {
  members: number[];
  size: number;
  levelSum: number;
  levelSq: number;
  levelCount: number;
  fixedGroup: number | null;
  lockedGroup: number | null;
}

interface Model {
  present: Student[];
  indexById: Map<string, number>;
  blocks: AtomicBlock[];
  blockOfStudent: Int32Array;
  adj: Uint8Array;
  apartRules: Array<{ a: number; b: number; ruleId: string }>;
  lockedByIndex: Map<number, Group>;
  lockedStudentGroup: Map<number, number>;
}

interface RBlock {
  members: number[];
  size: number;
  levelSum: number;
  levelSq: number;
  levelCount: number;
  tags: Float64Array;
  fixedLocal: number | null;
}

type SetupResult = { ok: true; model: Model } | { ok: false; failure: EngineFailure };

type SearchResult =
  | { status: 'sat'; assignment: Int32Array }
  | { status: 'unsat' }
  | { status: 'budget' };

interface SearchBudget {
  nodes: number;
  limit: number;
  deadline: number;
}

function fail(
  code: FailureCode,
  reason: EngineFailure['reason'],
  params: Record<string, string | number> = {},
  suggestions: SuggestionCode[] = [],
  extras: Pick<EngineFailure, 'studentIds' | 'ruleIds'> = {},
): EngineFailure {
  return { status: 'infeasible', reason, code, params, suggestions, ...extras };
}

function normalizedSeed(seed: string): string {
  const trimmed = seed.trim();
  return trimmed.length > 0 ? trimmed : 'mosaic';
}

function finiteLevel(level: Student['supportLevel']): number | null {
  return level === 1 || level === 2 || level === 3 ? level : null;
}

function buildModel(students: Student[], plan: GroupPlan, options: GenerationOptions): SetupResult {
  const present = students.filter((student) => !student.absent);
  const K = present.length;
  if (K === 0) {
    return {
      ok: false,
      failure: fail('NO_STUDENTS', 'invalid-input', {}, ['checkAbsences'], {}),
    };
  }
  if (K > MAX_PRESENT_STUDENTS) {
    return {
      ok: false,
      failure: fail('TOO_MANY_STUDENTS', 'invalid-input', { count: K, max: MAX_PRESENT_STUDENTS }, ['checkAbsences']),
    };
  }
  const sizeValue = plan.sizing.value;
  if (!Number.isInteger(sizeValue) || sizeValue < 1) {
    return { ok: false, failure: fail('INVALID_SIZING', 'invalid-input', {}, ['increaseGroups']) };
  }
  // A group size larger than the class simply means one group.
  const normalizedSizing = {
    kind: plan.sizing.kind,
    value: plan.sizing.kind === 'size' ? Math.min(sizeValue, K) : sizeValue,
  };
  const G = expectedGroupCount({ sizing: normalizedSizing }, K);
  if (plan.sizing.kind === 'count' && G > K) {
    return {
      ok: false,
      failure: fail('TOO_FEW_BLOCKS', 'impossible', { groupCount: G, blockCount: K }, ['reduceGroups']),
    };
  }
  if (G < 1) {
    return { ok: false, failure: fail('INVALID_SIZING', 'invalid-input', {}, ['increaseGroups']) };
  }

  const indexById = new Map(present.map((student, index) => [student.id, index]));
  const unionFind = new Int32Array(K);
  for (let i = 0; i < K; i += 1) unionFind[i] = i;
  const find = (x: number): number => {
    let root = x;
    while (unionFind[root] !== root) root = unionFind[root] as number;
    let current = x;
    while (unionFind[current] !== current) {
      const parent = unionFind[current] as number;
      unionFind[current] = root;
      current = parent;
    }
    return root;
  };
  const union = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) {
      if (ra < rb) unionFind[rb] = ra;
      else unionFind[ra] = rb;
    }
  };

  for (const rule of plan.rules) {
    if (rule.strength !== 'must' || rule.kind !== 'together' || rule.a === rule.b) continue;
    const a = indexById.get(rule.a);
    const b = indexById.get(rule.b);
    if (a !== undefined && b !== undefined) union(a, b);
  }

  const rootToBlock = new Map<number, number>();
  const blocks: AtomicBlock[] = [];
  const blockOfStudent = new Int32Array(K).fill(-1);
  for (let i = 0; i < K; i += 1) {
    const root = find(i);
    let blockIndex = rootToBlock.get(root);
    if (blockIndex === undefined) {
      blockIndex = blocks.length;
      rootToBlock.set(root, blockIndex);
      blocks.push({
        members: [],
        size: 0,
        levelSum: 0,
        levelSq: 0,
        levelCount: 0,
        fixedGroup: null,
        lockedGroup: null,
      });
    }
    const block = blocks[blockIndex] as AtomicBlock;
    block.members.push(i);
    block.size += 1;
    blockOfStudent[i] = blockIndex;
    const level = finiteLevel(present[i]?.supportLevel ?? null);
    if (level !== null) {
      block.levelSum += level;
      block.levelSq += level * level;
      block.levelCount += 1;
    }
  }

  const B = blocks.length;
  const adj = new Uint8Array(B * B);
  const apartRules: Array<{ a: number; b: number; ruleId: string }> = [];
  for (const rule of plan.rules) {
    if (rule.strength !== 'must' || rule.kind !== 'apart' || rule.a === rule.b) continue;
    const a = indexById.get(rule.a);
    const b = indexById.get(rule.b);
    if (a === undefined || b === undefined) continue;
    const ba = blockOfStudent[a] as number;
    const bb = blockOfStudent[b] as number;
    if (ba === bb) {
      return {
        ok: false,
        failure: fail(
          'MANDATORY_CONTRADICTION',
          'impossible',
          { kind: 'together-and-apart' },
          ['removeRule'],
          { studentIds: [present[a]?.id ?? '', present[b]?.id ?? ''], ruleIds: [rule.id] },
        ),
      };
    }
    adj[ba * B + bb] = 1;
    adj[bb * B + ba] = 1;
    apartRules.push({ a, b, ruleId: rule.id });
  }

  // Fixed assignments are validated against the requested group count.
  for (const fixed of plan.fixed) {
    const studentIndex = indexById.get(fixed.studentId);
    if (studentIndex === undefined) continue;
    if (!Number.isInteger(fixed.group) || fixed.group < 1 || fixed.group > G) {
      return {
        ok: false,
        failure: fail('FIXED_CONFLICT', 'impossible', { group: fixed.group, groupCount: G }, ['removeFixed'], {
          studentIds: [present[studentIndex]?.id ?? ''],
        }),
      };
    }
    const block = blocks[blockOfStudent[studentIndex] as number] as AtomicBlock;
    const groupIndex = fixed.group - 1;
    if (block.fixedGroup !== null && block.fixedGroup !== groupIndex) {
      return {
        ok: false,
        failure: fail('FIXED_CONFLICT', 'impossible', { kind: 'together-split' }, ['removeFixed', 'removeRule'], {
          studentIds: [present[studentIndex]?.id ?? ''],
        }),
      };
    }
    block.fixedGroup = groupIndex;
  }

  // Locked groups must be structurally compatible with the current plan and roster.
  const lockedByIndex = new Map<number, Group>();
  const lockedStudentGroup = new Map<number, number>();
  for (const entry of options.locked ?? []) {
    if (
      !Number.isInteger(entry.index) ||
      entry.index < 0 ||
      entry.index >= G ||
      lockedByIndex.has(entry.index) ||
      !entry.group.locked
    ) {
      return { ok: false, failure: fail('LOCKED_CONFLICT', 'impossible', { kind: 'shape' }, ['unlockGroup']) };
    }
    lockedByIndex.set(entry.index, entry.group);
    for (const studentId of entry.group.studentIds) {
      const studentIndex = indexById.get(studentId);
      if (studentIndex === undefined || lockedStudentGroup.has(studentIndex)) {
        return {
          ok: false,
          failure: fail('LOCKED_CONFLICT', 'impossible', { kind: 'roster' }, ['unlockGroup', 'checkAbsences'], {
            studentIds: [studentId],
          }),
        };
      }
      lockedStudentGroup.set(studentIndex, entry.index);
    }
  }

  for (const block of blocks) {
    const lockedGroups = new Set<number>();
    for (const member of block.members) {
      const locked = lockedStudentGroup.get(member);
      if (locked !== undefined) lockedGroups.add(locked);
    }
    if (lockedGroups.size > 1) {
      return {
        ok: false,
        failure: fail('LOCKED_CONFLICT', 'impossible', { kind: 'together-split' }, ['unlockGroup', 'removeRule'], {
          studentIds: block.members.map((member) => present[member]?.id ?? ''),
        }),
      };
    }
    if (lockedGroups.size === 1) {
      const lockedIndex = [...lockedGroups][0] as number;
      if (block.members.some((member) => lockedStudentGroup.get(member) !== lockedIndex)) {
        return {
          ok: false,
          failure: fail('LOCKED_CONFLICT', 'impossible', { kind: 'together-split' }, ['unlockGroup', 'removeRule'], {
            studentIds: block.members.map((member) => present[member]?.id ?? ''),
          }),
        };
      }
      block.lockedGroup = lockedIndex;
    }
  }

  const unlockedActual: number[] = [];
  for (let group = 0; group < G; group += 1) if (!lockedByIndex.has(group)) unlockedActual.push(group);
  const actualToLocal = new Map(unlockedActual.map((actual, local) => [actual, local]));
  const remainingBlocks = blocks.filter((block) => block.lockedGroup === null);
  const remainingStudents = K - lockedStudentGroup.size;

  if (remainingStudents > 0 && unlockedActual.length === 0) {
    return {
      ok: false,
      failure: fail('LOCKED_CONFLICT', 'impossible', { kind: 'no-unlocked-groups' }, ['unlockGroup']),
    };
  }
  if (remainingStudents === 0 && unlockedActual.length > 0) {
    return {
      ok: false,
      failure: fail('LOCKED_CONFLICT', 'impossible', { kind: 'empty-unlocked-groups' }, ['unlockGroup', 'reduceGroups']),
    };
  }

  // A fixed student cannot join a locked group that was not locked with them.
  for (const block of remainingBlocks) {
    if (block.fixedGroup === null) continue;
    if (lockedByIndex.has(block.fixedGroup) || !actualToLocal.has(block.fixedGroup)) {
      return {
        ok: false,
        failure: fail('LOCKED_CONFLICT', 'impossible', { kind: 'fixed-into-locked' }, ['removeFixed', 'unlockGroup'], {
          studentIds: block.members.map((member) => present[member]?.id ?? ''),
        }),
      };
    }
  }

  // Forced groups include both fixed assignments and locked placements.
  const forcedGroup = (blockIndex: number): number | null => {
    const block = blocks[blockIndex] as AtomicBlock;
    return block.lockedGroup ?? block.fixedGroup;
  };
  for (const apart of apartRules) {
    const b1 = blockOfStudent[apart.a] as number;
    const b2 = blockOfStudent[apart.b] as number;
    const g1 = forcedGroup(b1);
    const g2 = forcedGroup(b2);
    if (g1 !== null && g1 === g2) {
      return {
        ok: false,
        failure: fail(
          'MANDATORY_CONTRADICTION',
          'impossible',
          { kind: 'apart-forced-together' },
          ['removeRule', 'removeFixed', 'unlockGroup'],
          {
            studentIds: [present[apart.a]?.id ?? '', present[apart.b]?.id ?? ''],
            ruleIds: [apart.ruleId],
          },
        ),
      };
    }
  }

  if (remainingBlocks.length > 0 && remainingBlocks.length < unlockedActual.length) {
    return {
      ok: false,
      failure: fail(
        'TOO_FEW_BLOCKS',
        'impossible',
        { groupCount: unlockedActual.length, blockCount: remainingBlocks.length },
        ['reduceGroups', 'removeRule', 'unlockGroup'],
      ),
    };
  }

  return {
    ok: true,
    model: { present, indexById, blocks, blockOfStudent, adj, apartRules, lockedByIndex, lockedStudentGroup },
  };
}

function tickBudget(budget: SearchBudget): boolean {
  budget.nodes += 1;
  if (budget.nodes > budget.limit) return false;
  if ((budget.nodes & 255) === 0 && Date.now() > budget.deadline) {
    budget.limit = 0;
    return false;
  }
  return true;
}

function backtrack(
  rBlocks: RBlock[],
  groupCount: number,
  adj: Uint8Array,
  caps: number[],
  mode: GroupingMode,
  globalLevelMean: number,
  levelKnownCount: number,
  rng: Rng,
  budget: SearchBudget,
): SearchResult {
  const B = rBlocks.length;
  const loads = new Int32Array(groupCount);
  const levelSum = new Float64Array(groupCount);
  const levelCnt = new Int32Array(groupCount);
  const assignment = new Int32Array(B).fill(-1);

  const shuffled = rng.shuffle(Array.from({ length: B }, (_, index) => index));
  const shuffleRank = new Int32Array(B);
  shuffled.forEach((block, rank) => {
    shuffleRank[block] = rank;
  });
  const degrees = Array.from({ length: B }, (_, block) => {
    let degree = 0;
    for (let other = 0; other < B; other += 1) if (adj[block * B + other]) degree += 1;
    return degree;
  });
  const order = Array.from({ length: B }, (_, index) => index).sort((a, b) => {
    const fa = rBlocks[a]?.fixedLocal !== null ? 0 : 1;
    const fb = rBlocks[b]?.fixedLocal !== null ? 0 : 1;
    if (fa !== fb) return fa - fb;
    const sizeDiff = (rBlocks[b]?.size ?? 0) - (rBlocks[a]?.size ?? 0);
    if (sizeDiff !== 0) return sizeDiff;
    const degreeDiff = (degrees[b] ?? 0) - (degrees[a] ?? 0);
    if (degreeDiff !== 0) return degreeDiff;
    return (shuffleRank[a] ?? 0) - (shuffleRank[b] ?? 0);
  });

  const valueTie = new Int32Array(B * groupCount);
  for (let block = 0; block < B; block += 1) {
    const groups = rng.shuffle(Array.from({ length: groupCount }, (_, group) => group));
    groups.forEach((group, rank) => {
      valueTie[block * groupCount + group] = rank;
    });
  }

  const hasApartConflict = (block: number, group: number, ignoreBlock: number): boolean => {
    for (let other = 0; other < B; other += 1) {
      if (other !== ignoreBlock && assignment[other] === group && adj[block * B + other]) return true;
    }
    return false;
  };

  const recurse = (depth: number): 'sat' | 'unsat' | 'budget' => {
    if (depth === B) return 'sat';
    if (!tickBudget(budget)) return 'budget';
    const blockIndex = order[depth] as number;
    const block = rBlocks[blockIndex] as RBlock;
    const fixed = block.fixedLocal;
    const candidates: number[] = [];
    const baseEmpty = loads.reduce((count, load) => count + (load === 0 ? 1 : 0), 0);
    const remainingAfter = B - depth - 1;

    const tryGroup = (group: number, score: number, tie: number): void => {
      candidates.push(group);
      scores.set(group, { score, tie });
    };
    const scores = new Map<number, { score: number; tie: number }>();
    const groupsToTry =
      fixed !== null ? [fixed] : Array.from({ length: groupCount }, (_, group) => group);
    for (const group of groupsToTry) {
      if ((loads[group] as number) + block.size > (caps[group] as number)) continue;
      if (hasApartConflict(blockIndex, group, -1)) continue;
      const emptyAfter = baseEmpty - (loads[group] === 0 ? 1 : 0);
      if (emptyAfter > remainingAfter) continue;

      const newLoad = (loads[group] as number) + block.size;
      const capacityGap = Math.abs((caps[group] as number) - newLoad);
      let levelScore = 0;
      if (mode !== 'random' && block.levelCount > 0 && levelKnownCount > 0) {
        const blockMean = block.levelSum / block.levelCount;
        if (mode === 'similar') {
          const count = levelCnt[group] as number;
          const currentMean = count > 0 ? (levelSum[group] as number) / count : null;
          levelScore = currentMean === null ? Math.abs(blockMean - globalLevelMean) * 0.2 : Math.abs(blockMean - currentMean) * 0.9;
        } else {
          const newCount = (levelCnt[group] as number) + block.levelCount;
          const newMean = ((levelSum[group] as number) + block.levelSum) / newCount;
          levelScore = Math.abs(newMean - globalLevelMean) * (mode === 'mixed' ? 0.8 : 0.45);
        }
      }
      tryGroup(group, capacityGap * 0.15 + levelScore, valueTie[blockIndex * groupCount + group] ?? 0);
    }

    candidates.sort((a, b) => {
      const sa = scores.get(a) as { score: number; tie: number };
      const sb = scores.get(b) as { score: number; tie: number };
      return Math.abs(sa.score - sb.score) > 1e-12 ? sa.score - sb.score : sa.tie - sb.tie;
    });

    for (const group of candidates) {
      assignment[blockIndex] = group;
      loads[group] = (loads[group] as number) + block.size;
      levelSum[group] = (levelSum[group] as number) + block.levelSum;
      levelCnt[group] = (levelCnt[group] as number) + block.levelCount;
      const result = recurse(depth + 1);
      if (result === 'sat') return 'sat';
      loads[group] = (loads[group] as number) - block.size;
      levelSum[group] = (levelSum[group] as number) - block.levelSum;
      levelCnt[group] = (levelCnt[group] as number) - block.levelCount;
      assignment[blockIndex] = -1;
      if (result === 'budget') return 'budget';
    }
    return 'unsat';
  };

  const result = recurse(0);
  if (result === 'sat') return { status: 'sat', assignment };
  return { status: result };
}

interface LocalSearchState {
  rBlocks: RBlock[];
  B: number;
  G: number;
  unlockedActual: number[];
  loc: Int32Array;
  groupBlocks: number[][];
  adj: Uint8Array;
  sizes: Int32Array;
  levelSum: Float64Array;
  levelSq: Float64Array;
  levelCnt: Int32Array;
  tagCounts: Float64Array;
  tagTotals: Float64Array;
  tagCount: number;
  between: Float64Array;
  mode: GroupingMode;
  rng: Rng;
  deadline: number;
}

function runLocalSearch(state: LocalSearchState): number {
  const {
    rBlocks,
    B,
    G,
    unlockedActual,
    loc,
    groupBlocks,
    adj,
    sizes,
    levelSum,
    levelSq,
    levelCnt,
    tagCounts,
    tagTotals,
    tagCount,
    between,
    mode,
    rng,
    deadline,
  } = state;
  const K = sizes.reduce((total, size) => total + size, 0);
  const sizeMean = K / G;
  const levelWeight = LEVEL_WEIGHTS[mode];

  const sizeCost = (size: number): number => SIZE_WEIGHT * (size - sizeMean) ** 2;
  const levelCost = (sum: number, squareSum: number, count: number): number => {
    if (mode === 'random' || count === 0 || levelWeight === 0) return 0;
    if (mode === 'similar') return levelWeight * Math.max(0, squareSum - (sum * sum) / count);
    // For mixed and balanced, keeping group means near the class mean preserves heterogeneity.
    return levelWeight * ((sum * sum) / count);
  };
  const tagCost = (tag: number, count: number): number =>
    TAG_WEIGHT * (count - (tagTotals[tag] as number) / G) ** 2;

  const moveDelta = (blockIndex: number, from: number, to: number): number => {
    const block = rBlocks[blockIndex] as RBlock;
    const size = block.size;
    let delta =
      sizeCost((sizes[from] as number) - size) -
      sizeCost(sizes[from] as number) +
      sizeCost((sizes[to] as number) + size) -
      sizeCost(sizes[to] as number);

    delta +=
      levelCost(
        (levelSum[from] as number) - block.levelSum,
        (levelSq[from] as number) - block.levelSq,
        (levelCnt[from] as number) - block.levelCount,
      ) -
      levelCost(levelSum[from] as number, levelSq[from] as number, levelCnt[from] as number) +
      levelCost(
        (levelSum[to] as number) + block.levelSum,
        (levelSq[to] as number) + block.levelSq,
        (levelCnt[to] as number) + block.levelCount,
      ) -
      levelCost(levelSum[to] as number, levelSq[to] as number, levelCnt[to] as number);

    for (let tag = 0; tag < tagCount; tag += 1) {
      const fromOld = tagCounts[from * tagCount + tag] as number;
      const toOld = tagCounts[to * tagCount + tag] as number;
      const moved = block.tags[tag] as number;
      if (moved === 0) continue;
      delta +=
        tagCost(tag, fromOld - moved) -
        tagCost(tag, fromOld) +
        tagCost(tag, toOld + moved) -
        tagCost(tag, toOld);
    }

    for (const other of groupBlocks[from] as number[]) {
      if (other !== blockIndex) delta -= between[blockIndex * B + other] as number;
    }
    for (const other of groupBlocks[to] as number[]) {
      delta += between[blockIndex * B + other] as number;
    }
    return delta;
  };

  const swapDelta = (a: number, b: number): number => {
    const ga = loc[a] as number;
    const gb = loc[b] as number;
    const ba = rBlocks[a] as RBlock;
    const bb = rBlocks[b] as RBlock;
    let delta =
      sizeCost((sizes[ga] as number) - ba.size + bb.size) -
      sizeCost(sizes[ga] as number) +
      sizeCost((sizes[gb] as number) - bb.size + ba.size) -
      sizeCost(sizes[gb] as number);

    delta +=
      levelCost(
        (levelSum[ga] as number) - ba.levelSum + bb.levelSum,
        (levelSq[ga] as number) - ba.levelSq + bb.levelSq,
        (levelCnt[ga] as number) - ba.levelCount + bb.levelCount,
      ) -
      levelCost(levelSum[ga] as number, levelSq[ga] as number, levelCnt[ga] as number) +
      levelCost(
        (levelSum[gb] as number) - bb.levelSum + ba.levelSum,
        (levelSq[gb] as number) - bb.levelSq + ba.levelSq,
        (levelCnt[gb] as number) - bb.levelCount + ba.levelCount,
      ) -
      levelCost(levelSum[gb] as number, levelSq[gb] as number, levelCnt[gb] as number);

    for (let tag = 0; tag < tagCount; tag += 1) {
      const ca = tagCounts[ga * tagCount + tag] as number;
      const cb = tagCounts[gb * tagCount + tag] as number;
      const ta = ba.tags[tag] as number;
      const tb = bb.tags[tag] as number;
      if (ta === 0 && tb === 0) continue;
      delta +=
        tagCost(tag, ca - ta + tb) -
        tagCost(tag, ca) +
        tagCost(tag, cb - tb + ta) -
        tagCost(tag, cb);
    }

    const pairDeltaFor = (moving: number, otherGroup: number, replaced: number, sign: number): number => {
      let sum = 0;
      for (const other of groupBlocks[otherGroup] as number[]) {
        if (other === replaced) continue;
        sum += between[moving * B + other] as number;
      }
      return sign * sum;
    };
    delta +=
      -pairDeltaFor(a, ga, a, 1) +
      pairDeltaFor(a, gb, b, 1) -
      pairDeltaFor(b, gb, b, 1) +
      pairDeltaFor(b, ga, a, 1);
    return delta;
  };

  const hasApartConflict = (block: number, group: number, ignore: number): boolean => {
    for (const other of groupBlocks[group] as number[]) {
      if (other !== ignore && adj[block * B + other]) return true;
    }
    return false;
  };

  const removeBlock = (block: number, group: number): void => {
    const list = groupBlocks[group] as number[];
    const position = list.indexOf(block);
    if (position >= 0) list.splice(position, 1);
    const item = rBlocks[block] as RBlock;
    sizes[group] = (sizes[group] as number) - item.size;
    levelSum[group] = (levelSum[group] as number) - item.levelSum;
    levelSq[group] = (levelSq[group] as number) - item.levelSq;
    levelCnt[group] = (levelCnt[group] as number) - item.levelCount;
    for (let tag = 0; tag < tagCount; tag += 1) {
      const moved = item.tags[tag] as number;
      if (moved !== 0) tagCounts[group * tagCount + tag] = (tagCounts[group * tagCount + tag] as number) - moved;
    }
  };

  const addBlock = (block: number, group: number): void => {
    (groupBlocks[group] as number[]).push(block);
    const item = rBlocks[block] as RBlock;
    sizes[group] = (sizes[group] as number) + item.size;
    levelSum[group] = (levelSum[group] as number) + item.levelSum;
    levelSq[group] = (levelSq[group] as number) + item.levelSq;
    levelCnt[group] = (levelCnt[group] as number) + item.levelCount;
    for (let tag = 0; tag < tagCount; tag += 1) {
      const moved = item.tags[tag] as number;
      if (moved !== 0) tagCounts[group * tagCount + tag] = (tagCounts[group * tagCount + tag] as number) + moved;
    }
  };

  type Move = { kind: 'move'; block: number; from: number; to: number } | { kind: 'swap'; a: number; b: number };
  const maxIterations = B <= 30 ? 140 : B <= 70 ? 110 : 80;
  const swapSampleLimit = B <= 80 ? Number.POSITIVE_INFINITY : 550;
  let steps = 0;

  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    if (Date.now() > deadline) break;
    let bestDelta = -1e-9;
    const bestRef: { move: Move | null } = { move: null };

    for (let block = 0; block < B; block += 1) {
      const item = rBlocks[block] as RBlock;
      if (item.fixedLocal !== null) continue;
      const from = loc[block] as number;
      if ((sizes[from] as number) - item.size <= 0) continue;
      for (const to of unlockedActual) {
        if (to === from) continue;
        if (hasApartConflict(block, to, -1)) continue;
        const delta = moveDelta(block, from, to);
        if (delta < bestDelta) {
          bestDelta = delta;
          bestRef.move = { kind: 'move', block, from, to };
        }
      }
    }

    const considerSwap = (a: number, b: number): void => {
      const ba = rBlocks[a] as RBlock;
      const bb = rBlocks[b] as RBlock;
      if (ba.fixedLocal !== null || bb.fixedLocal !== null) return;
      const ga = loc[a] as number;
      const gb = loc[b] as number;
      if (ga === gb) return;
      if (hasApartConflict(a, gb, b) || hasApartConflict(b, ga, a)) return;
      const delta = swapDelta(a, b);
      if (delta < bestDelta) {
        bestDelta = delta;
        bestRef.move = { kind: 'swap', a, b };
      }
    };

    if (B <= 81) {
      for (let a = 0; a < B; a += 1) {
        for (let b = a + 1; b < B; b += 1) considerSwap(a, b);
      }
    } else {
      let considered = 0;
      let attempts = 0;
      while (considered < swapSampleLimit && attempts < swapSampleLimit * 3) {
        attempts += 1;
        const a = rng.int(B);
        const b = rng.int(B);
        if (a === b) continue;
        considered += 1;
        considerSwap(a < b ? a : b, a < b ? b : a);
      }
    }

    const chosen = bestRef.move;
    if (!chosen) break;
    if (chosen.kind === 'move') {
      removeBlock(chosen.block, chosen.from);
      addBlock(chosen.block, chosen.to);
      loc[chosen.block] = chosen.to;
    } else {
      const ga = loc[chosen.a] as number;
      const gb = loc[chosen.b] as number;
      removeBlock(chosen.a, ga);
      removeBlock(chosen.b, gb);
      addBlock(chosen.a, gb);
      addBlock(chosen.b, ga);
      loc[chosen.a] = gb;
      loc[chosen.b] = ga;
    }
    steps += 1;
  }
  return steps;
}

/**
 * Deterministic grouping engine. Hard constraints are respected by construction and then re-checked
 * by `validateArrangement`; scoring and local search only optimise soft preferences after feasibility.
 */
export function generateArrangement(
  students: Student[],
  plan: GroupPlan,
  history: Arrangement[] = [],
  options: GenerationOptions = {},
): GenerationResult {
  const start = Date.now();
  const seed = normalizedSeed(options.seed ?? plan.seed);
  const budgetMs = Math.max(1, options.budgetMs ?? 700);
  const overallDeadline = start + budgetMs;
  const setup = buildModel(students, plan, options);
  if (!setup.ok) return setup.failure;
  const { model } = setup;
  const { present, blocks, adj, lockedByIndex, lockedStudentGroup } = model;
  const K = present.length;
  const G = expectedGroupCount(
    { sizing: { kind: plan.sizing.kind, value: plan.sizing.kind === 'size' ? Math.min(plan.sizing.value, K) : plan.sizing.value } },
    K,
  );
  const unlockedActual: number[] = [];
  for (let group = 0; group < G; group += 1) if (!lockedByIndex.has(group)) unlockedActual.push(group);
  const actualToLocal = new Map(unlockedActual.map((actual, local) => [actual, local]));
  const remainingBlockIndexes = blocks
    .map((block, index) => ({ block, index }))
    .filter(({ block }) => block.lockedGroup === null);
  const B = remainingBlockIndexes.length;

  const buildOutputGroups = (loc: Int32Array | null): Group[] => {
    const usedIds = new Set<string>();
    const groups: Group[] = [];
    for (let groupIndex = 0; groupIndex < G; groupIndex += 1) {
      const locked = lockedByIndex.get(groupIndex);
      const memberIndexes: number[] = [];
      for (const [studentIndex, lockedGroup] of lockedStudentGroup) {
        if (lockedGroup === groupIndex) memberIndexes.push(studentIndex);
      }
      if (loc) {
        remainingBlockIndexes.forEach(({ block }, rIndex) => {
          if (loc[rIndex] === groupIndex) memberIndexes.push(...block.members);
        });
      }
      const uniqueMembers = [...new Set(memberIndexes)].sort((a, b) => a - b);
      let id = locked?.id ?? `group-${groupIndex + 1}`;
      if (usedIds.has(id)) id = `mosaic-group-${groupIndex + 1}`;
      while (usedIds.has(id)) id = `${id}-x`;
      usedIds.add(id);
      groups.push({
        id,
        name: locked?.name ?? '',
        locked: Boolean(locked),
        studentIds: uniqueMembers.map((studentIndex) => present[studentIndex]?.id ?? ''),
      });
    }
    return groups;
  };

  const finish = (
    groups: Group[],
    nodesVisited: number,
    localSearchSteps: number,
    usedRelaxedSizes: boolean,
  ): GenerationResult => {
    const validation = validateArrangement(groups, present, plan);
    if (!validation.valid) {
      return fail('INTERNAL_VALIDATION', 'internal', {}, ['regenerate']);
    }
    const diagnostics = summarizeArrangement(groups, students, plan, history);
    return {
      status: 'ok',
      groups,
      diagnostics,
      metrics: {
        seed,
        nodesVisited,
        localSearchSteps,
        elapsedMs: Math.max(0, Date.now() - start),
        usedRelaxedSizes,
      },
    };
  };

  // Every student is already in a locked group; nothing needs searching.
  if (B === 0) {
    return finish(buildOutputGroups(null), 0, 0, false);
  }

  const rng = createRng(seed);
  const tagList: string[] = [];
  const tagIndex = new Map<string, number>();
  for (const student of present) {
    for (const tag of new Set(student.tags.map((item) => item.trim()).filter(Boolean))) {
      if (!tagIndex.has(tag)) {
        tagIndex.set(tag, tagList.length);
        tagList.push(tag);
      }
    }
  }
  const tagCount = tagList.length;
  const tagTotals = new Float64Array(tagCount);
  for (const student of present) {
    for (const tag of new Set(student.tags.map((item) => item.trim()).filter(Boolean))) {
      const index = tagIndex.get(tag);
      if (index !== undefined) tagTotals[index] = (tagTotals[index] as number) + 1;
    }
  }

  const rBlocks: RBlock[] = remainingBlockIndexes.map(({ block }) => {
    const tags = new Float64Array(tagCount);
    for (const member of block.members) {
      const student = present[member] as Student;
      for (const tag of new Set(student.tags.map((item) => item.trim()).filter(Boolean))) {
        const index = tagIndex.get(tag);
        if (index !== undefined) tags[index] = (tags[index] as number) + 1;
      }
    }
    return {
      members: block.members,
      size: block.size,
      levelSum: block.levelSum,
      levelSq: block.levelSq,
      levelCount: block.levelCount,
      tags,
      fixedLocal: block.fixedGroup !== null ? (actualToLocal.get(block.fixedGroup) ?? null) : null,
    };
  });

  // Pair cost deltas: cost(same group) − cost(different groups) for soft rules and repeated pairs.
  const pairCounts = buildPairCounts(history);
  const sameCost = new Float64Array(K * K);
  const diffCost = new Float64Array(K * K);
  for (const rule of plan.rules) {
    if (rule.strength !== 'prefer' || rule.a === rule.b) continue;
    const a = model.indexById.get(rule.a);
    const b = model.indexById.get(rule.b);
    if (a === undefined || b === undefined) continue;
    const ab = a * K + b;
    const ba = b * K + a;
    if (rule.kind === 'together') {
      diffCost[ab] = (diffCost[ab] as number) + PREFERENCE_WEIGHT;
      diffCost[ba] = (diffCost[ba] as number) + PREFERENCE_WEIGHT;
    } else {
      sameCost[ab] = (sameCost[ab] as number) + PREFERENCE_WEIGHT;
      sameCost[ba] = (sameCost[ba] as number) + PREFERENCE_WEIGHT;
    }
  }
  if (plan.avoidRepeats && pairCounts.arrangements > 0) {
    for (let a = 0; a < K; a += 1) {
      for (let b = a + 1; b < K; b += 1) {
        const count = pairCounts.counts.get(pairKey(present[a]?.id ?? '', present[b]?.id ?? '')) ?? 0;
        if (count > 0) {
          const weight = REPEAT_WEIGHT * count;
          sameCost[a * K + b] = (sameCost[a * K + b] as number) + weight;
          sameCost[b * K + a] = (sameCost[b * K + a] as number) + weight;
        }
      }
    }
  }
  const pairDelta = new Float64Array(K * K);
  for (let index = 0; index < K * K; index += 1) {
    pairDelta[index] = (sameCost[index] as number) - (diffCost[index] as number);
  }
  const between = new Float64Array(B * B);
  for (let a = 0; a < B; a += 1) {
    for (let b = a + 1; b < B; b += 1) {
      let delta = 0;
      for (const i of (rBlocks[a] as RBlock).members) {
        for (const j of (rBlocks[b] as RBlock).members) {
          delta += pairDelta[i * K + j] as number;
        }
      }
      between[a * B + b] = delta;
      between[b * B + a] = delta;
    }
  }
  const rAdj = new Uint8Array(B * B);
  for (let a = 0; a < B; a += 1) {
    for (let b = a + 1; b < B; b += 1) {
      const originalA = remainingBlockIndexes[a]?.index ?? 0;
      const originalB = remainingBlockIndexes[b]?.index ?? 0;
      if (adj[originalA * blocks.length + originalB]) {
        rAdj[a * B + b] = 1;
        rAdj[b * B + a] = 1;
      }
    }
  }

  let classLevelSum = 0;
  let classLevelCount = 0;
  for (const student of present) {
    const level = finiteLevel(student.supportLevel);
    if (level !== null) {
      classLevelSum += level;
      classLevelCount += 1;
    }
  }
  const globalLevelMean = classLevelCount > 0 ? classLevelSum / classLevelCount : 0;

  const lockedStudentCount = lockedStudentGroup.size;
  const remainingStudents = K - lockedStudentCount;
  const Grem = unlockedActual.length;
  const defaultNodes = B <= 25 ? 20_000 : B <= 70 ? 70_000 : 140_000;
  const maxNodes = Math.max(2, options.maxNodes ?? defaultNodes);
  const searchBudget: SearchBudget = {
    nodes: 0,
    limit: Math.max(1, Math.floor(maxNodes * 0.35)),
    deadline: start + Math.max(1, Math.ceil(budgetMs * 0.7)),
  };

  const balancedCaps = evenSplit(remainingStudents, Grem);
  let search = backtrack(rBlocks, Grem, rAdj, balancedCaps, plan.mode, globalLevelMean, classLevelCount, rng, searchBudget);
  let usedRelaxedSizes = false;

  if (search.status !== 'sat') {
    usedRelaxedSizes = true;
    searchBudget.limit = maxNodes;
    const maxCap = remainingStudents - (Grem - 1);
    search = backtrack(
      rBlocks,
      Grem,
      rAdj,
      Array.from({ length: Grem }, () => maxCap),
      plan.mode,
      globalLevelMean,
      classLevelCount,
      rng,
      searchBudget,
    );
  }

  if (search.status === 'budget') {
    return fail('SEARCH_EXHAUSTED', 'budget', { seed, nodes: searchBudget.nodes }, ['increaseBudget', 'removeRule', 'regenerate']);
  }
  if (search.status === 'unsat') {
    return fail(
      'NO_FEASIBLE_ASSIGNMENT',
      'impossible',
      { groupCount: G, blockCount: blocks.length },
      ['removeRule', 'removeFixed', 'unlockGroup', 'increaseGroups', 'reduceGroups'],
    );
  }

  const loc = new Int32Array(B);
  for (let rIndex = 0; rIndex < B; rIndex += 1) {
    const localGroup = search.assignment[rIndex] as number;
    loc[rIndex] = unlockedActual[localGroup] as number;
  }

  const sizes = new Int32Array(G);
  const levelSum = new Float64Array(G);
  const levelSq = new Float64Array(G);
  const levelCnt = new Int32Array(G);
  const tagCounts = new Float64Array(G * tagCount);
  const groupBlocks: number[][] = Array.from({ length: G }, () => []);
  const byId = new Map(students.map((student) => [student.id, student]));

  for (const [groupIndex, locked] of lockedByIndex) {
    for (const studentId of locked.studentIds) {
      const student = byId.get(studentId);
      if (!student) continue;
      sizes[groupIndex] = (sizes[groupIndex] as number) + 1;
      const level = finiteLevel(student.supportLevel);
      if (level !== null) {
        levelSum[groupIndex] = (levelSum[groupIndex] as number) + level;
        levelSq[groupIndex] = (levelSq[groupIndex] as number) + level * level;
        levelCnt[groupIndex] = (levelCnt[groupIndex] as number) + 1;
      }
      for (const tag of new Set(student.tags.map((item) => item.trim()).filter(Boolean))) {
        const index = tagIndex.get(tag);
        if (index !== undefined) tagCounts[groupIndex * tagCount + index] = (tagCounts[groupIndex * tagCount + index] as number) + 1;
      }
    }
  }
  for (let rIndex = 0; rIndex < B; rIndex += 1) {
    const groupIndex = loc[rIndex] as number;
    const block = rBlocks[rIndex] as RBlock;
    (groupBlocks[groupIndex] as number[]).push(rIndex);
    sizes[groupIndex] = (sizes[groupIndex] as number) + block.size;
    levelSum[groupIndex] = (levelSum[groupIndex] as number) + block.levelSum;
    levelSq[groupIndex] = (levelSq[groupIndex] as number) + block.levelSq;
    levelCnt[groupIndex] = (levelCnt[groupIndex] as number) + block.levelCount;
    for (let tag = 0; tag < tagCount; tag += 1) {
      const count = block.tags[tag] as number;
      if (count !== 0) tagCounts[groupIndex * tagCount + tag] = (tagCounts[groupIndex * tagCount + tag] as number) + count;
    }
  }

  const localSearchSteps = runLocalSearch({
    rBlocks,
    B,
    G,
    unlockedActual,
    loc,
    groupBlocks,
    adj: rAdj,
    sizes,
    levelSum,
    levelSq,
    levelCnt,
    tagCounts,
    tagTotals,
    tagCount,
    between,
    mode: plan.mode,
    rng,
    deadline: overallDeadline,
  });

  return finish(buildOutputGroups(loc), searchBudget.nodes, localSearchSteps, usedRelaxedSizes);
}
