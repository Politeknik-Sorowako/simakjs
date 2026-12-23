import type {
  KelasRecalcLatestLog,
  RecalcChangeRecord,
  RecalcPreviewItem,
  RecalcPreviewSummary,
} from '../controllers/khsController';
import { type ExportColumn, exportAoaToExcel, exportToPDF } from './export';

const UTF8_BOM = '\uFEFF';

export function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerCsvDownload(csvContent: string, filename: string): void {
  const finalName = filename.toLowerCase().endsWith('.csv') ? filename : `${filename}.csv`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = finalName;
  a.click();
  URL.revokeObjectURL(url);
}

function sanitizeFilename(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
}

const PREVIEW_HEADERS = [
  'No',
  'Kategori',
  'Periode',
  'Prodi',
  'KodeMK',
  'MataKuliah',
  'Kelas',
  'StatusKelas',
  'DosenPengampu',
  'NIM',
  'NamaMahasiswa',
  'NilaiLama',
  'NilaiBaru',
  'Selisih',
  'HurufLama',
  'HurufBaru',
  'BerubahHuruf',
];

export function buildRecalcCsvContent(items: RecalcPreviewItem[]): string {
  const lines = [PREVIEW_HEADERS.join(',')];
  items.forEach((r, idx) => {
    lines.push(
      [
        idx + 1,
        r.kategori,
        r.periodeId,
        r.prodiKode,
        r.kodeMk,
        r.namaMk,
        r.namaKelas,
        r.isLocked ? 'FINAL' : 'DRAFT',
        r.dosenPengampu.join('; '),
        r.nim,
        r.namaMahasiswa,
        r.nilaiLama,
        r.nilaiBaru,
        r.selisih,
        r.hurufLama,
        r.hurufBaru,
        r.berubahHuruf ? 'YA' : 'TIDAK',
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  });
  return `${UTF8_BOM}${lines.join('\n')}\n`;
}

export function buildRecalcKelasSummaryRows(items: RecalcPreviewItem[]): Array<Array<string | number>> {
  const map = new Map<
    number,
    {
      prodiKode: string;
      kodeMk: string;
      namaMk: string;
      namaKelas: string;
      statusKelas: string;
      dosen: string;
      total: number;
      presisiCount: number;
      hurufChangedCount: number;
    }
  >();

  for (const item of items) {
    let entry = map.get(item.kelasKuliahId);
    if (!entry) {
      entry = {
        prodiKode: item.prodiKode,
        kodeMk: item.kodeMk,
        namaMk: item.namaMk,
        namaKelas: item.namaKelas,
        statusKelas: item.isLocked ? 'FINAL' : 'DRAFT',
        dosen: item.dosenPengampu.join('; ') || '-',
        total: 0,
        presisiCount: 0,
        hurufChangedCount: 0,
      };
      map.set(item.kelasKuliahId, entry);
    }
    entry.total += 1;
    if (item.kategori === 'PRESISI_FLOAT') entry.presisiCount += 1;
    if (item.berubahHuruf) entry.hurufChangedCount += 1;
  }

  return [...map.values()].map((entry, idx) => [
    idx + 1,
    entry.prodiKode,
    entry.kodeMk,
    entry.namaMk,
    entry.namaKelas,
    entry.statusKelas,
    entry.dosen,
    entry.total,
    entry.presisiCount,
    entry.hurufChangedCount,
  ]);
}

export function exportRecalcItemsToCsv(items: RecalcPreviewItem[], filename: string): void {
  triggerCsvDownload(buildRecalcCsvContent(items), sanitizeFilename(filename));
}

export interface RecalcExcelMeta {
  periodeLabel?: string;
  prodiLabel?: string;
  kelasLabel?: string;
  scopeLabel: string;
  summary?: RecalcPreviewSummary;
}

export function exportRecalcItemsToExcel(items: RecalcPreviewItem[], meta: RecalcExcelMeta, filename: string): void {
  const infoRows: Array<[string, string | number | null]> = [
    ['Judul Laporan', 'LAPORAN DATA NILAI TERDAMPAK HITUNG ULANG PRESISI'],
    ['Periode', meta.periodeLabel || '-'],
    [meta.kelasLabel ? 'Kelas' : 'Program Studi', meta.kelasLabel || meta.prodiLabel || 'Semua Prodi dalam Cakupan'],
    ['Cakupan Unduhan', meta.scopeLabel],
    ['Jumlah Baris Diunduh', items.length],
  ];

  if (meta.summary) {
    infoRows.push(
      ['Total KRS Diperiksa', meta.summary.totalAudited],
      ['Total Selisih Presisi Float', meta.summary.precisionFloatCount],
      ['Total Berubah Huruf Mutu', meta.summary.hurufChangedCount],
      ['Total Baris Kelas FINAL', meta.summary.lockedCount],
    );
  }

  infoRows.push(['Waktu Unduh', new Date().toLocaleString('id-ID')]);

  const detailRows: Array<Array<string | number | null>> = items.map((r, idx) => [
    idx + 1,
    r.kategori === 'PRESISI_FLOAT' ? 'Presisi Float' : 'Override M1',
    r.periodeId,
    r.prodiKode,
    r.kodeMk,
    r.namaMk,
    r.namaKelas,
    r.isLocked ? 'FINAL' : 'DRAFT',
    r.dosenPengampu.join('; ') || '-',
    r.nim,
    r.namaMahasiswa,
    r.nilaiLama,
    r.nilaiBaru,
    r.selisih,
    r.hurufLama,
    r.hurufBaru,
    r.berubahHuruf ? 'YA' : 'TIDAK',
  ]);

  exportAoaToExcel({
    filename: sanitizeFilename(filename),
    info: {
      title: 'LAPORAN DATA NILAI TERDAMPAK HITUNG ULANG PRESISI',
      rows: infoRows,
    },
    sheets: [
      {
        name: 'Data Nilai Terdampak',
        headers: [
          'No',
          'Kategori',
          'Periode',
          'Prodi',
          'Kode MK',
          'Mata Kuliah',
          'Kelas',
          'Status Kelas',
          'Dosen Pengampu',
          'NIM',
          'Nama Mahasiswa',
          'Nilai Lama',
          'Nilai Baru',
          'Selisih',
          'Huruf Lama',
          'Huruf Baru',
          'Berubah Huruf',
        ],
        rows: detailRows,
        numericHeaders: ['No', 'Nilai Lama', 'Nilai Baru', 'Selisih'],
      },
      {
        name: 'Ringkasan Per Kelas',
        headers: [
          'No',
          'Prodi',
          'Kode MK',
          'Mata Kuliah',
          'Kelas',
          'Status Kelas',
          'Dosen Pengampu',
          'Terdampak',
          'Presisi Float',
          'Berubah Huruf',
        ],
        rows: buildRecalcKelasSummaryRows(items),
        numericHeaders: ['No', 'Terdampak', 'Presisi Float', 'Berubah Huruf'],
      },
    ],
  });
}

export interface RecalcPdfMeta {
  title: string;
  subtitle: string;
}

export function exportRecalcItemsToPdf(items: RecalcPreviewItem[], meta: RecalcPdfMeta, filename: string): void {
  const columns: ExportColumn<RecalcPreviewItem>[] = [
    { header: 'No', accessor: (_row, index) => (index ?? 0) + 1 },
    { header: 'MK / Kelas', accessor: (row) => `${row.kodeMk} · ${row.namaKelas}` },
    { header: 'NIM', accessor: 'nim' },
    { header: 'Mahasiswa', accessor: 'namaMahasiswa' },
    { header: 'Lama', accessor: 'nilaiLama' },
    { header: 'Baru', accessor: 'nilaiBaru' },
    { header: 'Selisih', accessor: 'selisih' },
    { header: 'Huruf', accessor: (row) => (row.berubahHuruf ? `${row.hurufLama} → ${row.hurufBaru}` : row.hurufLama) },
    { header: 'Status', accessor: (row) => (row.isLocked ? 'FINAL' : 'DRAFT') },
  ];

  exportToPDF(items, columns, sanitizeFilename(filename), meta.title, meta.subtitle);
}

const HISTORY_HEADERS = [
  'No',
  'NIM',
  'NamaMahasiswa',
  'NilaiLama',
  'NilaiBaru',
  'Selisih',
  'HurufLama',
  'HurufBaru',
  'BerubahHuruf',
];

export function buildRecalcHistoryCsvContent(changes: RecalcChangeRecord[]): string {
  const lines = [HISTORY_HEADERS.join(',')];
  changes.forEach((ch, idx) => {
    lines.push(
      [
        idx + 1,
        ch.nim,
        ch.namaMahasiswa,
        ch.nilaiLama,
        ch.nilaiBaru,
        ch.selisih,
        ch.hurufLama,
        ch.hurufBaru,
        ch.berubahHuruf ? 'YA' : 'TIDAK',
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  });
  return `${UTF8_BOM}${lines.join('\n')}\n`;
}

export function exportRecalcHistoryToCsv(log: KelasRecalcLatestLog, filename: string): void {
  triggerCsvDownload(buildRecalcHistoryCsvContent(log.changes), sanitizeFilename(filename));
}

export function exportRecalcHistoryToExcel(log: KelasRecalcLatestLog, kelasLabel: string, filename: string): void {
  const rows: Array<Array<string | number | null>> = log.changes.map((ch, idx) => [
    idx + 1,
    ch.nim,
    ch.namaMahasiswa,
    ch.nilaiLama,
    ch.nilaiBaru,
    ch.selisih,
    ch.hurufLama,
    ch.hurufBaru,
    ch.berubahHuruf ? 'YA' : 'TIDAK',
  ]);

  exportAoaToExcel({
    filename: sanitizeFilename(filename),
    info: {
      title: 'RIWAYAT HITUNG ULANG PRESISI NILAI',
      rows: [
        ['Judul Laporan', 'RIWAYAT HITUNG ULANG PRESISI NILAI'],
        ['Kelas', kelasLabel],
        ['Dijalankan Oleh', `${log.actorName} (${log.actorRole})`],
        ['Waktu Eksekusi', new Date(log.timestamp).toLocaleString('id-ID')],
        ['Alasan', log.reason],
        ['Total Diperbarui', log.totalUpdated],
        ['Berubah Huruf Mutu', log.hurufChangedCount],
        ['Waktu Unduh', new Date().toLocaleString('id-ID')],
      ],
    },
    sheets: [
      {
        name: 'Riwayat Perubahan',
        headers: [
          'No',
          'NIM',
          'Nama Mahasiswa',
          'Nilai Lama',
          'Nilai Baru',
          'Selisih',
          'Huruf Lama',
          'Huruf Baru',
          'Berubah Huruf',
        ],
        rows,
        numericHeaders: ['No', 'Nilai Lama', 'Nilai Baru', 'Selisih'],
      },
    ],
  });
}
