import type { Arrangement, GenerationOptions, GenerationResult, GroupPlan, Student } from '../domain/types';
import { generateArrangement } from './engine';
import type { WorkerRequest } from './worker';

let worker: Worker | null = null;
let workerBroken = false;
let requestId = 0;

function disableWorker(): void {
  workerBroken = true;
  try {
    worker?.terminate();
  } catch {
    // Ignore termination failures.
  }
  worker = null;
}

function getWorker(): Worker | null {
  if (workerBroken || typeof Worker === 'undefined') return null;
  if (!worker) {
    try {
      worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    } catch {
      disableWorker();
      return null;
    }
  }
  return worker;
}

/**
 * Runs the pure engine in a module worker when available. If the worker cannot start, errors, or
 * does not answer within a short bound, the same deterministic engine runs synchronously.
 */
export function runGeneration(
  students: Student[],
  plan: GroupPlan,
  history: Arrangement[],
  options: GenerationOptions = {},
): Promise<GenerationResult> {
  const instance = getWorker();
  if (!instance) {
    // Yield once so React can paint the busy state before the bounded synchronous run.
    return new Promise((resolve) => {
      window.setTimeout(() => resolve(generateArrangement(students, plan, history, options)), 0);
    });
  }
  return new Promise((resolve) => {
    const id = ++requestId;
    let settled = false;
    const finish = (result: GenerationResult): void => {
      if (settled) return;
      settled = true;
      window.clearTimeout(fallbackTimer);
      instance.removeEventListener('message', onMessage);
      instance.removeEventListener('error', onError);
      resolve(result);
    };
    const fallback = (): void => {
      disableWorker();
      finish(generateArrangement(students, plan, history, options));
    };
    const fallbackTimer = window.setTimeout(fallback, 1500);
    const onMessage = (event: MessageEvent<{ id: number; result: GenerationResult }>): void => {
      if (event.data.id !== id) return;
      finish(event.data.result);
    };
    const onError = (): void => {
      fallback();
    };
    instance.addEventListener('message', onMessage);
    instance.addEventListener('error', onError);
    const request: WorkerRequest = { id, students, plan, history, options };
    try {
      instance.postMessage(request);
    } catch {
      fallback();
    }
  });
}
