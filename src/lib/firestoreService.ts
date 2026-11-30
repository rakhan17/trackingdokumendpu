import { collection, deleteDoc, doc, onSnapshot, setDoc, writeBatch, type Unsubscribe } from 'firebase/firestore';
import { db } from '../firebase';
import type { Input1Row, Input2Row } from '../types';

type Row = Input1Row | Input2Row;
const col = (name: 'input_1' | 'input_2') => collection(db, name);

export function subscribeRows<T extends Row>(name: 'input_1' | 'input_2', onRows: (rows: T[]) => void, onError?: (error: Error) => void): Unsubscribe {
  return onSnapshot(col(name), snapshot => {
    const rows = snapshot.docs.map(item => ({ ...item.data(), id: item.id } as T));
    // Sort by the visible row number, not Firestore's document-ID order.
    // Rows with a missing/blank "no" were previously converted to "" and
    // therefore floated to the top, making incomplete records appear first.
    rows.sort((a, b) => {
      const aNo = String(a.no ?? '').trim();
      const bNo = String(b.no ?? '').trim();
      if (!aNo && !bNo) return 0;
      if (!aNo) return 1;
      if (!bNo) return -1;
      return aNo.localeCompare(bNo, 'id', { numeric: true, sensitivity: 'base' });
    });
    onRows(rows);
  }, error => onError?.(error));
}
function mergeSafeRowData(name: 'input_1' | 'input_2', data: Record<string, unknown>): Record<string, unknown> {
  // Empty spreadsheet cells must not erase document numbers already stored in
  // Firestore. This is especially important when a sparse FortuneSheet update
  // temporarily represents an untouched cell as an empty string.
  const protectedFields = name === 'input_1'
    ? ['nomor_spp', 'nomor_sp2d', 'nomor_spm']
    : ['nomor_spm'];
  const safe = { ...data };
  for (const field of protectedFields) {
    if (safe[field] === '') delete safe[field];
  }
  return safe;
}

export async function saveRow(name: 'input_1' | 'input_2', row: Row): Promise<void> {
  const { id, updatedAt: _updatedAt, ...data } = row as Row & { updatedAt?: number };
  const reference = doc(db, name, id);
  await setDoc(reference, { ...mergeSafeRowData(name, data), updatedAt: Date.now() }, { merge: true });
  // setDoc resolves after the write is acknowledged by Firestore.
}
export async function removeRow(name: 'input_1' | 'input_2', id: string): Promise<void> {
  await deleteDoc(doc(db, name, id));
}
export function createRowId(): string {
  return crypto.randomUUID();
}
/**
 * Upload a snapshot using Firestore write batches. A successful commit is
 * server-acknowledged; an additional getDocFromServer for every row would add
 * hundreds of billed reads and slow large uploads without improving durability.
 * Keep batches below Firestore's 500-operation limit for headroom.
 */
export async function saveChangesBatch(
  name: 'input_1' | 'input_2',
  rows: Row[],
  deletedIds: string[],
  onProgress?: (completed: number, total: number) => void,
): Promise<void> {
  const operations = [
    ...rows.map(row => ({ type: 'set' as const, row })),
    ...deletedIds.map(id => ({ type: 'delete' as const, id })),
  ];
  const total = operations.length;
  if (!total) {
    onProgress?.(0, 0);
    return;
  }

  const batchSize = 450;
  let completed = 0;
  for (let start = 0; start < total; start += batchSize) {
    const batch = writeBatch(db);
    const chunk = operations.slice(start, start + batchSize);
    for (const operation of chunk) {
      if (operation.type === 'set') {
        const { id, updatedAt: _updatedAt, ...data } = operation.row as Row & { updatedAt?: number };
        batch.set(doc(db, name, id), { ...mergeSafeRowData(name, data), updatedAt: Date.now() }, { merge: true });
      } else {
        batch.delete(doc(db, name, operation.id));
      }
    }
    await batch.commit();



    completed += chunk.length;
    onProgress?.(completed, total);
  }
}
