import type { Input1Row, Input2Row, MergedOutputRow } from '../types';

/** Canonical key shared by every Input 1 ↔ Input 2 matching path. */
export function normalizeSpm(value: unknown): string {
  return String(value ?? '').replace(/\u200B/g, '').trim().replace(/\s+/g, ' ').toUpperCase();
}

/**
 * Input 1 is the authoritative row set and order for the recap.
 * Input 2 only enriches existing Input 1 rows; orphan Input 2 records are
 * intentionally excluded so the recap always represents the tracking list.
 * When duplicate keys exist in Input 2, the first row in its current order wins.
 */
export function mergeRows(input1: Input1Row[], input2: Input2Row[]): MergedOutputRow[] {
  const bySpm = new Map<string, Input2Row>();
  input2.forEach(row => {
    const key = normalizeSpm(row.nomor_spm);
    if (key && !bySpm.has(key)) bySpm.set(key, row);
  });

  return input1.map(row => {
    const key = normalizeSpm(row.nomor_spm);
    const match = key ? bySpm.get(key) : undefined;
    return {
      ...row,
      unit_skpd: match?.unit_skpd ?? '',
      nama_penerima: match?.nama_penerima ?? '',
      keterangan: match?.keterangan ?? '',
      jenis_spm: match?.jenis_spm ?? '',
      nilai_bruto: match?.nilai_bruto ?? null,
      status: match ? 'matched' : 'pending-input-2',
      input2Id: match?.id,
    };
  });
}
