import { useMemo, useState } from 'react';
import { Search, Printer, Download, Filter } from 'lucide-react';
import type { Input1Row, Input2Row } from '../types';

type RekapRow = { input1: Input1Row; input2?: Input2Row; index: number };
const numberFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
const amount = (value: number | null | undefined) =>
  value == null || !Number.isFinite(Number(value)) ? '' : numberFormat.format(Number(value));
const normalizeSpm = (value: unknown) => String(value ?? '').trim();

export default function OutputPage({ input1, input2 }: { input1: Input1Row[]; input2: Input2Row[] }) {
  const [query, setQuery] = useState('');
  const [month, setMonth] = useState('');
  const [unit, setUnit] = useState('');

  // Input 1 is the master sequence. Input 2 is looked up by SPM number and
  // never controls the position of a row in either recap table.
  const orderedRows = useMemo<RekapRow[]>(() => {
    const bySpm = new Map<string, Input2Row>();
    input2.forEach(row => {
      const key = normalizeSpm(row.nomor_spm);
      if (key && !bySpm.has(key)) bySpm.set(key, row);
    });
    return input1.map((row, index) => ({
      input1: row,
      input2: bySpm.get(normalizeSpm(row.nomor_spm)),
      index,
    }));
  }, [input1, input2]);

  const months = [...new Set(orderedRows.map(row => row.input1.bulan || row.input2?.bulan || '').filter(Boolean))];
  const units = [...new Set(input2.map(row => row.unit_skpd).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id'));
  const rows = orderedRows.filter(({ input1: a, input2: b }) => {
    const values = [
      a.no, a.nomor_spp, a.tanggal_spp, a.nilai_spp, a.nomor_spm, a.tanggal_spm,
      a.nilai_spm, a.nomor_sp2d, a.tanggal_sp2d, a.nilai_sp2d, a.bulan,
      b?.unit_skpd, b?.nama_penerima, b?.keterangan, b?.jenis_spm, b?.nilai_bruto,
    ];
    const matchesQuery = !query || values.some(value => String(value ?? '').toLowerCase().includes(query.toLowerCase()));
    const matchesMonth = !month || (a.bulan || b?.bulan || '') === month;
    const matchesUnit = !unit || b?.unit_skpd === unit;
    return matchesQuery && matchesMonth && matchesUnit;
  });

  function exportCsv() {
    const firstHeaders = ['NO', 'Nomor SPP', 'Tanggal SPP', 'Nilai SPP', 'Nomor SPM', 'Tanggal SPM', 'Nilai SPM', 'Nomor SP2D', 'Tanggal SP2D', 'Nilai SP2D', 'Bulan'];
    const secondHeaders = ['Tanggal SPM', 'Nomor SPM', 'Unit SKPD', 'Nama Penerima', 'Keterangan', 'Jenis SPM', 'Nilai (Rp) Bruto', 'Bulan'];
    const csvRows = [
      ['REKAP INPUT 1'], firstHeaders,
      ...rows.map(({ input1: r }) => [r.no, r.nomor_spp, r.tanggal_spp, r.nilai_spp, r.nomor_spm, r.tanggal_spm, r.nilai_spm, r.nomor_sp2d, r.tanggal_sp2d, r.nilai_sp2d, r.bulan]),
      [],
      ['REKAP INPUT 2 (URUTAN MENGIKUTI INPUT 1)'], secondHeaders,
      ...rows.map(({ input1: a, input2: b }) => [b?.tanggal_spm || a.tanggal_spm, b?.nomor_spm || a.nomor_spm, b?.unit_skpd || '', b?.nama_penerima || '', b?.keterangan || '', b?.jenis_spm || '', b?.nilai_bruto ?? '', b?.bulan || a.bulan]),
    ];
    const csv = csvRows.map(row => row.map(value => '"' + String(value ?? '').replace(/"/g, '""') + '"').join(',')).join('\r\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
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
        <p className="muted">Dua tabel baca-saja. Urutan keduanya mengikuti Input 1 dan pencocokan dilakukan berdasarkan Nomor SPM.</p>
      </div>
      <div className="heading-actions no-print">
        <button className="secondary-button" onClick={exportCsv}><Download size={16}/> Excel / CSV</button>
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

      <section className="rekap-section">
        <div className="rekap-section-heading"><span>01</span><div><h2>Rekap Input 1</h2><p>SPP · SPM · SP2D</p></div></div>
        <div className="table-scroll rekap-table-scroll">
          <table className="rekap-grid-table">
            <thead><tr>
              <th>NO</th><th>Nomor SPP</th><th>Tanggal SPP</th><th>Nilai SPP</th><th>Nomor SPM</th><th>Tanggal SPM</th><th>Nilai SPM</th><th>Nomor SP2D</th><th>Tanggal SP2D</th><th>Nilai SP2D</th><th>Bulan</th>
            </tr></thead>
            <tbody>{rows.map(({ input1: r, index }) => <tr key={r.id}>
              <td className="rekap-number">{r.no || index + 1}</td><td>{r.nomor_spp}</td><td>{r.tanggal_spp}</td><td className="rekap-money">{amount(r.nilai_spp)}</td><td className="rekap-key">{r.nomor_spm}</td><td>{r.tanggal_spm}</td><td className="rekap-money">{amount(r.nilai_spm)}</td><td>{r.nomor_sp2d}</td><td>{r.tanggal_sp2d}</td><td className="rekap-money">{amount(r.nilai_sp2d)}</td><td>{r.bulan}</td>
            </tr>)}</tbody>
          </table>
          {rows.length === 0 && <div className="empty-state">Belum ada data yang cocok dengan filter.</div>}
        </div>
        <div className="rekap-row-count">Menampilkan {rows.length} dari {input1.length} baris Input 1</div>
      </section>

      <section className="rekap-section">
        <div className="rekap-section-heading"><span>02</span><div><h2>Rekap Input 2</h2><p>Register SPM · dicocokkan dengan Nomor SPM Input 1</p></div></div>
        <div className="table-scroll rekap-table-scroll">
          <table className="rekap-grid-table">
            <thead><tr>
              <th>Tanggal SPM</th><th>Nomor SPM</th><th>Unit SKPD</th><th>Nama Penerima</th><th>Keterangan</th><th>Jenis SPM</th><th>Nilai (Rp) Bruto</th><th>Bulan</th>
            </tr></thead>
            <tbody>{rows.map(({ input1: a, input2: b }) => <tr key={a.id}>
              <td>{b?.tanggal_spm || a.tanggal_spm}</td><td className="rekap-key">{b?.nomor_spm || a.nomor_spm}</td><td>{b?.unit_skpd || ''}</td><td>{b?.nama_penerima || ''}</td><td className="rekap-wrap">{b?.keterangan || ''}</td><td>{b?.jenis_spm || ''}</td><td className="rekap-money">{amount(b?.nilai_bruto)}</td><td>{b?.bulan || a.bulan}</td>
            </tr>)}</tbody>
          </table>
          {rows.length === 0 && <div className="empty-state">Belum ada data yang cocok dengan filter.</div>}
        </div>
        <div className="rekap-row-count">Urutan mengikuti {rows.length} baris Input 1. Data yang belum memiliki pasangan tetap ditampilkan.</div>
      </section>
    </section>
  </>;
}
