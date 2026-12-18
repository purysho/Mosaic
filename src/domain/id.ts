export function newId(prefix: string): string {
  const uuid =
    typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${uuid}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function randomSeed(): string {
  const values = new Uint32Array(1);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(values);
    return String(100000 + ((values[0] ?? 0) % 900000));
  }
  return String(100000 + Math.floor(Math.random() * 900000));
}
