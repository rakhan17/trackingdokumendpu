import { useMemo, useState } from 'react';
import { Search, Printer, Download, Filter } from 'lucide-react';
import type { Input1Row, Input2Row } from '../types';

type MergedRow = {
  input1: Input1Row;
  input2?: Input2Row;
  index: number;
  tanggal_spm: string;
  nomor_spm: string;
  nilai_spm: number | null;
  bulan: string;
};
const numberFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
const amount = (value: number | null | undefined) =>
  value == null || !Number.isFinite(Number(value)) ? '' : numberFormat.format(Number(value));
const normalizeSpm = (value: unknown) => String(value ?? '').trim().replace(/\\s+/g, ' ').toUpperCase();

export default function OutputPage({ input1, input2 }: { input1: Input1Row[]; input2: Input2Row[] }) {
  const [query, setQuery] = useState('');
  const [month, setMonth] = useState('');
  const [unit, setUnit] = useState('');

  // One row is anchored to each Input 1 row. Input 2 only enriches that row
  // through the Nomor SPM primary key, never through its physical row index.
  const orderedRows = useMemo<MergedRow[]>(() => {
    const bySpm = new Map<string, Input2Row>();
    input2.forEach(row => {
      const key = normalizeSpm(row.nomor_spm);
      if (key && !bySpm.has(key)) bySpm.set(key, row);
    });
    return input1.map((row, index) => {
      const match = bySpm.get(normalizeSpm(row.nomor_spm));
      return {
        input1: row,
        input2: match,
        index,
        tanggal_spm: row.tanggal_spm || match?.tanggal_spm || '',
        nomor_spm: row.nomor_spm || match?.nomor_spm || '',
        nilai_spm: row.nilai_spm ?? match?.nilai_bruto ?? null,
        bulan: row.bulan || match?.bulan || '',
      };
    });
  }, [input1, input2]);

  const months = [...new Set(orderedRows.map(row => row.bulan).filter(Boolean))];
  const units = [...new Set(orderedRows.map(row => row.input2?.unit_skpd || '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id'));
  const rows = orderedRows.filter(({ input1: a, input2: b, tanggal_spm, nomor_spm, nilai_spm, bulan }) => {
    const values = [
      a.no, a.nomor_spp, a.tanggal_spp, a.nilai_spp, nomor_spm, tanggal_spm,
      nilai_spm, a.nomor_sp2d, a.tanggal_sp2d, a.nilai_sp2d, b?.unit_skpd,
      b?.nama_penerima, b?.keterangan, b?.jenis_spm, b?.nilai_bruto, bulan,
    ];
    const matchesQuery = !query || values.some(value => String(value ?? '').toLowerCase().includes(query.toLowerCase()));
    const matchesMonth = !month || bulan === month;
    const matchesUnit = !unit || b?.unit_skpd === unit;
    return matchesQuery && matchesMonth && matchesUnit;
  });

  function exportCsv() {
    const headers = [
      'NO', 'Nomor SPP', 'Tanggal SPP', 'Nilai SPP', 'Nomor SPM', 'Tanggal SPM',
      'Nilai SPM', 'Nomor SP2D', 'Tanggal SP2D', 'Nilai SP2D', 'Unit SKPD',
      'Nama Penerima', 'Keterangan', 'Jenis SPM', 'Nilai (Rp) Bruto', 'Bulan',
    ];
    const csvRows = [
      headers,
      ...rows.map(({ input1: a, input2: b, nomor_spm, tanggal_spm, nilai_spm, bulan }) => [
        a.no, a.nomor_spp, a.tanggal_spp, a.nilai_spp, nomor_spm, tanggal_spm,
        nilai_spm, a.nomor_sp2d, a.tanggal_sp2d, a.nilai_sp2d, b?.unit_skpd || '',
        b?.nama_penerima || '', b?.keterangan || '', b?.jenis_spm || '',
        b?.nilai_bruto ?? '', bulan,
      ]),
    ];
    const csv = csvRows.map(row => row.map(value => '"' + String(value ?? '').replace(/"/g, '""') + '"').join(',')).join('\\r\\n');
    const blob = new Blob(['\\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'rekap-dokumen-dpu.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  return <>
    <div className="page-heading">
      <div>
        <p className="eyebrow">CONSOLIDATED VIEW</p>
        <h1>Rekap dokumen</h1>
        <p className="muted">Satu tabel gabungan. Urutan mengikuti Input 1, sedangkan data Input 2 dicocokkan berdasarkan Nomor SPM.</p>
      </div>
      <div className="heading-actions no-print">
        <button className="secondary-button" onClick={exportCsv}><Download size={16}/> Export CSV</button>
        <button className="primary-button compact" onClick={() => window.print()}><Printer size={16}/> Print / PDF</button>
      </div>
    </div>

    <section className="panel rekap-panel">
      <div className="filter-row no-print">
        <div className="search-box wide"><Search size={16}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Cari nomor dokumen, SKPD, penerima, atau keterangan..." /></div>
        <select value={month} onChange={event => setMonth(event.target.value)}><option value="">Semua bulan</option>{months.map(value => <option key={value} value={value}>{value}</option>)}</select>
        <select value={unit} onChange={event => setUnit(event.target.value)}><option value="">Semua SKPD</option>{units.map(value => <option key={value} value={value}>{value}</option>)}</select>
        <span className="row-count"><Filter size={14}/>{rows.length} baris</span>
      </div>

      <div className="table-scroll rekap-table-scroll">
        <table className="rekap-grid-table">
          <thead><tr>
            <th>NO</th><th>Nomor SPP</th><th>Tanggal SPP</th><th>Nilai SPP</th>
            <th>Nomor SPM</th><th>Tanggal SPM</th><th>Nilai SPM</th>
            <th>Nomor SP2D</th><th>Tanggal SP2D</th><th>Nilai SP2D</th>
            <th>Unit SKPD</th><th>Nama Penerima</th><th>Keterangan</th>
            <th>Jenis SPM</th><th>Nilai (Rp) Bruto</th><th>Bulan</th>
          </tr></thead>
          <tbody>{rows.map(({ input1: a, input2: b, index, nomor_spm, tanggal_spm, nilai_spm, bulan }) => <tr key={a.id}>
            <td className="rekap-number">{a.no || index + 1}</td>
            <td>{a.nomor_spp}</td><td>{a.tanggal_spp}</td><td className="rekap-money">{amount(a.nilai_spp)}</td>
            <td className="rekap-key">{nomor_spm}</td><td>{tanggal_spm}</td><td className="rekap-money">{amount(nilai_spm)}</td>
            <td>{a.nomor_sp2d}</td><td>{a.tanggal_sp2d}</td><td className="rekap-money">{amount(a.nilai_sp2d)}</td>
            <td>{b?.unit_skpd || ''}</td><td>{b?.nama_penerima || ''}</td><td className="rekap-wrap">{b?.keterangan || ''}</td>
            <td>{b?.jenis_spm || ''}</td><td className="rekap-money">{amount(b?.nilai_bruto)}</td><td>{bulan}</td>
          </tr>)}</tbody>
        </table>
        {rows.length === 0 && <div className="empty-state">Belum ada data yang cocok dengan filter.</div>}
      </div>
      <div className="rekap-row-count">
        Menampilkan {rows.length} dari {input1.length} baris Input 1. Baris tanpa pasangan Input 2 tetap ditampilkan.
        <span> · {rows.filter(row => !!row.input2).length} cocok berdasarkan Nomor SPM</span>
      </div>
    </section>
  </>;
}
