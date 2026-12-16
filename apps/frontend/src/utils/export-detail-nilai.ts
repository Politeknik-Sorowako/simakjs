import * as XLSX from 'xlsx';
import type { DetailNilaiMk } from '../controllers/khsController';

export interface DetailNilaiExportMeta {
  /** Label periode, mis. "2026/2027 Ganjil". */
  periodeLabel: string;
  /** ID periode (opsional) untuk nama berkas. */
  periodeId?: string;
  generatedAt?: Date;
  /** Kop surat global untuk header Excel. */
  institusi?: string;
}

function toNumberOrNull(value: string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = typeof value === 'number' ? value : Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function formatTanggal(value: string): string {
  // Kolom `date()` dikirim sebagai 'YYYY-MM-DD'; tampilkan apa adanya tanpa
  // konversi timezone agar tidak bergeser hari.
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  return value;
}

function safeName(value: string): string {
  return value.replace(/[\\/:*?"<>|]/g, '-');
}

function buildDaftarNilaiSheet(detail: DetailNilaiMk, meta: DetailNilaiExportMeta): XLSX.WorkSheet {
  const peserta = detail.peserta ?? [];
  const dinilai = peserta.filter((p) => toNumberOrNull(p.nilaiAngka) !== null);
  const rataAngka =
    dinilai.length > 0
      ? Math.round((dinilai.reduce((sum, p) => sum + (toNumberOrNull(p.nilaiAngka) ?? 0), 0) / dinilai.length) * 100) /
        100
      : null;

  const aoa: Array<Array<string | number | null>> = [
    [meta.institusi || 'POLITEKNIK SOROWAKO'],
    ['DAFTAR NILAI PESERTA KELAS'],
    [`${detail.mataKuliah.kode} — ${detail.mataKuliah.nama} (${detail.mataKuliah.sksTotal} SKS)`],
    [`Program Studi: ${detail.mataKuliah.prodiNama} | Periode: ${meta.periodeLabel}`],
    [`Dosen Pengampu: ${(detail.dosenPengampu ?? []).join(', ') || '-'}`],
    [],
    ['No', 'NIM', 'Nama Mahasiswa', 'Nilai Angka', 'Nilai Huruf', 'Nilai Indeks'],
  ];

  peserta.forEach((p, index) => {
    aoa.push([
      index + 1,
      p.nim,
      p.nama,
      toNumberOrNull(p.nilaiAngka),
      p.nilaiHuruf ?? null,
      toNumberOrNull(p.nilaiIndeks),
    ]);
  });

  aoa.push(
    [],
    ['Jumlah Peserta', peserta.length],
    ['Sudah Bernilai', dinilai.length],
    ['Rata-rata Nilai Angka', rataAngka],
  );

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [{ wch: 5 }, { wch: 18 }, { wch: 32 }, { wch: 13 }, { wch: 12 }, { wch: 12 }];
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 5 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 5 } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: 5 } },
    { s: { r: 3, c: 0 }, e: { r: 3, c: 5 } },
    { s: { r: 4, c: 0 }, e: { r: 4, c: 5 } },
  ];

  // Format angka: nilai angka & indeks dua desimal.
  const dataStart = 7;
  for (let r = dataStart; r < dataStart + peserta.length; r++) {
    for (const c of [3, 5]) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (cell && typeof cell.v === 'number') cell.z = '0.00';
    }
  }
  if (rataAngka !== null) {
    const summaryRow = dataStart + peserta.length + 3;
    const cell = ws[XLSX.utils.encode_cell({ r: summaryRow, c: 1 })];
    if (cell && typeof cell.v === 'number') cell.z = '0.00';
  }

  return ws;
}

function buildBapSheet(detail: DetailNilaiMk, meta: DetailNilaiExportMeta): XLSX.WorkSheet {
  const bapList = detail.bapList ?? [];
  const aoa: Array<Array<string | number | null>> = [
    ['BERITA ACARA PERKULIAHAN (BAP)'],
    [
      `${detail.mataKuliah.kode} — ${detail.mataKuliah.nama} | ${detail.mataKuliah.prodiNama} | Periode: ${meta.periodeLabel}`,
    ],
    [],
    ['Pertemuan', 'Tanggal', 'Materi / Pokok Bahasan', 'Durasi (Menit)', 'Dosen Pengajar'],
  ];

  if (bapList.length === 0) {
    aoa.push(['-', '-', 'Belum ada BAP perkuliahan pada periode ini.', null, '-']);
  } else {
    for (const bap of bapList) {
      aoa.push([bap.pertemuanKe, formatTanggal(bap.tanggal), bap.materi, bap.durasiMenit, bap.dosenNama]);
    }
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [{ wch: 11 }, { wch: 13 }, { wch: 60 }, { wch: 14 }, { wch: 30 }];
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 4 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 4 } },
  ];
  return ws;
}

function buildInfoSheet(detail: DetailNilaiMk, meta: DetailNilaiExportMeta): XLSX.WorkSheet {
  const aoa = [
    ['DETAIL NILAI MATA KULIAH'],
    [],
    ['Mata Kuliah', `${detail.mataKuliah.kode} — ${detail.mataKuliah.nama}`],
    ['SKS', detail.mataKuliah.sksTotal],
    ['Program Studi', detail.mataKuliah.prodiNama],
    ['Periode', meta.periodeLabel],
    ['Dosen Pengampu', (detail.dosenPengampu ?? []).join(', ') || '-'],
    ['Jumlah Peserta', (detail.peserta ?? []).length],
    ['Jumlah Pertemuan BAP', (detail.bapList ?? []).length],
    [],
    ['Diunduh', (meta.generatedAt ?? new Date()).toLocaleString('id-ID')],
  ];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [{ wch: 22 }, { wch: 60 }];
  return ws;
}

export function buildDetailNilaiWorkbook(detail: DetailNilaiMk, meta: DetailNilaiExportMeta): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, buildInfoSheet(detail, meta), 'Info');
  XLSX.utils.book_append_sheet(wb, buildDaftarNilaiSheet(detail, meta), 'Daftar Nilai');
  XLSX.utils.book_append_sheet(wb, buildBapSheet(detail, meta), 'BAP Perkuliahan');
  return wb;
}

export function exportDetailNilaiExcel(detail: DetailNilaiMk, meta: DetailNilaiExportMeta) {
  const wb = buildDetailNilaiWorkbook(detail, meta);
  const periode = meta.periodeId || 'periode';
  const filename = `Detail_Nilai_${safeName(detail.mataKuliah.kode)}_${safeName(periode)}`;
  XLSX.writeFile(wb, `${filename}.xlsx`);
}
