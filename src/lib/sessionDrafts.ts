import type { Input1Row, Input2Row } from '../types';

export type DraftKind = 'input_1' | 'input_2';
export type DraftRow = Input1Row | Input2Row;
export interface SessionDraft {
  rows: DraftRow[];
  deletedIds: string[];
  dirty: boolean;
}

const storageKey = (kind: DraftKind) => `tracking-dpu:draft:${kind}`;
const memory = new Map<DraftKind, SessionDraft>();

// sessionStorage preserves drafts across route changes AND page refreshes,
// while automatically clearing them when the browser tab/session is closed.
// A successful Firebase save explicitly removes the corresponding draft.

function cloneDraft(draft: SessionDraft): SessionDraft {
  return { rows: draft.rows.map(row => ({ ...row })), deletedIds: [...draft.deletedIds], dirty: draft.dirty };
}

export function getSessionDraft(kind: DraftKind): SessionDraft | undefined {
  const cached = memory.get(kind);
  if (cached) return cloneDraft(cached);
  if (typeof window === 'undefined') return undefined;
  try {
    const raw = sessionStorage.getItem(storageKey(kind));
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as SessionDraft;
    if (!Array.isArray(parsed.rows) || !Array.isArray(parsed.deletedIds)) return undefined;
    memory.set(kind, cloneDraft(parsed));
    return cloneDraft(parsed);
  } catch {
    return undefined;
  }
}

export function setSessionDraft(kind: DraftKind, draft: SessionDraft): void {
  const copy = cloneDraft(draft);
  memory.set(kind, copy);
  if (typeof window !== 'undefined') {
    try { sessionStorage.setItem(storageKey(kind), JSON.stringify(copy)); } catch { /* memory fallback */ }
  }
}

export function clearSessionDraft(kind: DraftKind): void {
  memory.delete(kind);
  if (typeof window !== 'undefined') {
    try { sessionStorage.removeItem(storageKey(kind)); } catch { /* ignore */ }
  }
}


export interface PendingSync {
  rows: DraftRow[];
  deletedIds: string[];
}

const pendingStorageKey = (kind: DraftKind) => `tracking-dpu:pending-sync:${kind}`;
const pendingMemory = new Map<DraftKind, PendingSync>();

function clonePending(value: PendingSync): PendingSync {
  return { rows: value.rows.map(row => ({ ...row })), deletedIds: [...value.deletedIds] };
}

export function getPendingSync(kind: DraftKind): PendingSync | undefined {
  const cached = pendingMemory.get(kind);
  if (cached) return clonePending(cached);
  if (typeof window === 'undefined') return undefined;
  try {
    const raw = sessionStorage.getItem(pendingStorageKey(kind));
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as PendingSync;
    if (!Array.isArray(parsed.rows) || !Array.isArray(parsed.deletedIds)) return undefined;
    pendingMemory.set(kind, clonePending(parsed));
    return clonePending(parsed);
  } catch {
    return undefined;
  }
}

export function setPendingSync(kind: DraftKind, value: PendingSync): void {
  const copy = clonePending(value);
  pendingMemory.set(kind, copy);
  if (typeof window !== 'undefined') {
    try { sessionStorage.setItem(pendingStorageKey(kind), JSON.stringify(copy)); } catch { /* memory fallback */ }
  }
}

export function clearPendingSync(kind: DraftKind): void {
  pendingMemory.delete(kind);
  if (typeof window !== 'undefined') {
    try { sessionStorage.removeItem(pendingStorageKey(kind)); } catch { /* ignore */ }
  }
}

function rowContent(row: DraftRow): string {
  const { updatedAt: _updatedAt, ...content } = row as DraftRow & { updatedAt?: unknown };
  // Firestore snapshots and local drafts may enumerate object fields in
  // different orders. Compare canonical keys so pending sync can settle.
  return JSON.stringify(Object.fromEntries(Object.entries(content).sort(([a], [b]) => a.localeCompare(b))));
}

/**
 * Keep a server-acknowledged save visible across route changes and refreshes
 * until a non-cache Firestore snapshot contains that exact saved state.
 */
export function mergePendingSync<T extends DraftRow>(
  kind: DraftKind,
  serverRows: T[],
  fromServer: boolean,
): T[] {
  const pending = getPendingSync(kind);
  if (!pending) return serverRows;
  const serverById = new Map(serverRows.map(row => [row.id, row]));
  const rowsCaughtUp = pending.rows.every(row => {
    const actual = serverById.get(row.id);
    return !!actual && rowContent(actual) === rowContent(row);
  });
  const deletionsCaughtUp = pending.deletedIds.every(id => !serverById.has(id));
  if (fromServer && rowsCaughtUp && deletionsCaughtUp) {
    clearPendingSync(kind);
    return serverRows;
  }

  const deleted = new Set(pending.deletedIds);
  const merged = new Map<string, T>();
  serverRows.forEach(row => { if (!deleted.has(row.id)) merged.set(row.id, row); });
  pending.rows.forEach(row => { if (!deleted.has(row.id)) merged.set(row.id, row as T); });
  return [...merged.values()];
}
