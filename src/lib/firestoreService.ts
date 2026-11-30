import { collection, deleteDoc, doc, getDocFromServer, onSnapshot, setDoc, writeBatch, type Unsubscribe } from 'firebase/firestore';
import { db } from '../firebase';
import type { Input1Row, Input2Row } from '../types';

type Row = Input1Row | Input2Row;
const col = (name: 'input_1' | 'input_2') => collection(db, name);

export function subscribeRows<T extends Row>(name: 'input_1' | 'input_2', onRows: (rows: T[]) => void, onError?: (error: Error) => void): Unsubscribe {
  return onSnapshot(col(name), snapshot => {
    const rows = snapshot.docs.map(item => ({ ...item.data(), id: item.id } as T));
    rows.sort((a, b) => String(a.no ?? '').localeCompare(String(b.no ?? ''), 'id', { numeric: true }));
    onRows(rows);
  }, error => onError?.(error));
}
export async function saveRow(name: 'input_1' | 'input_2', row: Row): Promise<void> {
  const { id, updatedAt: _updatedAt, ...data } = row as Row & { updatedAt?: number };
  const reference = doc(db, name, id);
  await setDoc(reference, { ...data, updatedAt: Date.now() }, { merge: true });
  // Confirm the write reached the server before the UI can report success.
  const persisted = await getDocFromServer(reference);
  if (!persisted.exists()) throw new Error(`Firebase belum mengonfirmasi data ${id} tersimpan.`);
  const saved = persisted.data();
  for (const [key, value] of Object.entries(data)) {
    if (JSON.stringify(saved[key] ?? null) !== JSON.stringify(value ?? null)) {
      throw new Error(`Verifikasi Firebase gagal pada kolom ${key} (baris ${id}).`);
    }
  }
}
export async function removeRow(name: 'input_1' | 'input_2', id: string): Promise<void> {
  await deleteDoc(doc(db, name, id));
}
export function createRowId(): string {
  return crypto.randomUUID();
}
/**
 * Upload a snapshot using Firestore write batches instead of serial per-row
 * writes + read-after-write checks. A successful commit is server-acknowledged.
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
        batch.set(doc(db, name, id), { ...data, updatedAt: Date.now() }, { merge: true });
      } else {
        batch.delete(doc(db, name, operation.id));
      }
    }
    await batch.commit();

    // Do not treat the progress bar / local cache as proof of durable storage.
    // Read every operation back from the server before reporting this batch
    // complete or allowing the page to clear its draft.
    await Promise.all(chunk.map(async operation => {
      const reference = doc(db, name, operation.type === 'set' ? operation.row.id : operation.id);
      const persisted = await getDocFromServer(reference);
      if (operation.type === 'delete') {
        if (persisted.exists()) {
          throw new Error(`Firebase belum mengonfirmasi penghapusan baris ${operation.id}.`);
        }
        return;
      }
      if (!persisted.exists()) {
        throw new Error(`Firebase tidak menemukan baris ${operation.row.id} setelah Save. Draft tetap dipertahankan.`);
      }
      const saved = persisted.data();
      const { id, updatedAt: _updatedAt, ...expected } = operation.row as Row & { updatedAt?: unknown };
      for (const [key, value] of Object.entries(expected)) {
        if (JSON.stringify(saved[key] ?? null) !== JSON.stringify(value ?? null)) {
          throw new Error(`Verifikasi server gagal pada baris ${id}, kolom ${key}. Data belum boleh dianggap tersimpan.`);
        }
      }
    }));

    completed += chunk.length;
    onProgress?.(completed, total);
  }
}
