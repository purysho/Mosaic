/// <reference lib="webworker" />
import type { Arrangement, GenerationOptions, GenerationResult, GroupPlan, Student } from '../domain/types';
import { generateArrangement } from './engine';

export interface WorkerRequest {
  id: number;
  students: Student[];
  plan: GroupPlan;
  history: Arrangement[];
  options: GenerationOptions;
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { id, students, plan, history, options } = event.data;
  let result: GenerationResult;
  try {
    result = generateArrangement(students, plan, history, options);
  } catch {
    result = {
      status: 'infeasible',
      reason: 'internal',
      code: 'INTERNAL_VALIDATION',
      params: {},
      suggestions: ['regenerate'],
    };
  }
  (self as unknown as DedicatedWorkerGlobalScope).postMessage({ id, result });
};
