import jsPDF from 'jspdf';
import autoTable, { type RowInput } from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { LaporanNilaiSemesterKelompok, LaporanNilaiSemesterResponse } from '../controllers/khsController';
import type { PdfKopOptions } from './export';

const STATUS_LABEL: Record<string, string> = {
  LULUS: 'Lulus',
  TUNDA: 'Tunda',
  BELUM_LENGKAP: 'Belum Lengkap',
  TANPA_KRS: 'Tanpa KRS',
  CUTI: 'Cuti',
};

function statusLabel(status: string): string {
  return STATUS_LABEL[status] ?? status;
}

function sanitizeSheetName(name: string, fallback: string): string {
  const clean = name.replace(/[\\/*?:[\]]/g, ' ').trim();
  return (clean || fallback).slice(0, 31);
}

function safeName(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, '-');
}

function buildInfoSheet(data: LaporanNilaiSemesterResponse, prodiLabel: string) {
  const rows: Array<Array<string | number | null>> = [
    ['LAPORAN PEROLEHAN NILAI SEMESTER'],
    [],
    ['Program Studi', prodiLabel],
    ['Periode', data.meta.periodeNama],
    ['Semester', data.meta.semesterNama],
    ['Tahun Akademik', data.meta.tahunAkademik],
    ['Total Mahasiswa', data.summary.totalMahasiswa],
    ['Rata-rata IPS', data.summary.rataRataIps],
    ['Rata-rata IPK', data.summary.rataRataIpk],
    ['Jumlah Lulus', data.summary.jumlahLulus],
    ['Jumlah Tunda', data.summary.jumlahTunda],
    ['Belum Lengkap', data.summary.jumlahBelumLengkap],
    ['Cuti', data.summary.jumlahCuti],
    ['Tanpa KRS', data.summary.jumlahTanpaKrs],
    [],
    ['Dicetak', new Date().toLocaleString('id-ID')],
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 24 }, { wch: 46 }];
  return ws;
}

/**
 * Matriks nilai per semester mata kuliah dengan header bertingkat (MK → A/H/M, IPS, sebaran huruf).
 * Menggunakan `aoa_to_sheet` + `!merges` karena header tidak bisa dibuat lewat json_to_sheet.
 */
function buildNilaiSheet(
  data: LaporanNilaiSemesterResponse,
  kelompok: LaporanNilaiSemesterKelompok,
  institusi = 'POLITEKNIK SOROWAKO',
) {
  const hurufList = data.meta.daftarHuruf.map((h) => h.huruf);
  const mkList = kelompok.mataKuliah;

  const identityHeaders = ['NO.', 'KELAS', 'NIM', 'NAMA'];
  const sebaranWidth = Math.max(hurufList.length, 1);
  const totalCols = identityHeaders.length + mkList.length * 3 + 1 + sebaranWidth;

  const identityRow: Array<string | number | null> = [...identityHeaders];
  const mkHeaderRow: Array<string | number | null> = [null, null, null, null];
  const subHeaderRow: Array<string | number | null> = [null, null, null, null];
  const merges: XLSX.Range[] = [];

  identityHeaders.forEach((_, idx) => {
    merges.push({ s: { r: 3, c: idx }, e: { r: 4, c: idx } });
  });

  mkList.forEach((mk, idx) => {
    const start = identityHeaders.length + idx * 3;
    identityRow.push(`${mk.kode} (${mk.sks} SKS)`);
    identityRow.push(null, null);
    merges.push({ s: { r: 3, c: start }, e: { r: 3, c: start + 2 } });
    mkHeaderRow.push(null, null, null);
    subHeaderRow.push('A', 'H', 'M');
  });

  const ipsCol = identityHeaders.length + mkList.length * 3;
  identityRow.push('IPS');
  mkHeaderRow.push(null);
  subHeaderRow.push(null);
  merges.push({ s: { r: 3, c: ipsCol }, e: { r: 4, c: ipsCol } });

  const sebaranStart = ipsCol + 1;
  identityRow.push('SEBARAN NILAI');
  for (let i = 1; i < sebaranWidth; i++) identityRow.push(null);
  merges.push({ s: { r: 3, c: sebaranStart }, e: { r: 3, c: sebaranStart + sebaranWidth - 1 } });
  mkHeaderRow.push(...new Array(sebaranWidth).fill(null));
  subHeaderRow.push(...hurufList, ...new Array(Math.max(sebaranWidth - hurufList.length, 0)).fill(null));

  const body: Array<Array<string | number | null>> = kelompok.mahasiswa.map((mhs, index) => {
    const nilaiByKey = new Map(mhs.nilai.map((n) => [n.mkKey, n]));
    const row: Array<string | number | null> = [index + 1, mhs.kelas, mhs.nim, mhs.nama];
    for (const mk of mkList) {
      const nilai = nilaiByKey.get(mk.key);
      row.push(nilai?.angka ?? null, nilai?.huruf ?? null, nilai?.indeks ?? null);
    }
    row.push(mhs.ips);
    for (const huruf of hurufList) {
      row.push(mhs.sebaran.find((s) => s.huruf === huruf)?.jumlah ?? 0);
    }
    return row;
  });

  const aoa: Array<Array<string | number | null>> = [
    [institusi],
    ['DAFTAR NILAI TEORI DAN PRAKTIK'],
    [`SEMESTER ${data.meta.semesterNama} TAHUN AKADEMIK ${data.meta.tahunAkademik}`],
    identityRow,
    mkHeaderRow,
    subHeaderRow,
    ...body,
  ];

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!merges'] = merges;
  ws['!cols'] = [
    { wch: 5 },
    { wch: 8 },
    { wch: 14 },
    { wch: 30 },
    ...mkList.flatMap(() => [{ wch: 6 }, { wch: 5 }, { wch: 6 }]),
    { wch: 7 },
    ...hurufList.map(() => ({ wch: 4 })),
  ];
  ws['!rows'] = [{ hpt: 16 }, { hpt: 16 }, { hpt: 16 }];

  // Format angka: IPS & mutu 2 desimal, angka 0-100 2 desimal.
  const dataStartRow = 6;
  for (let r = dataStartRow; r < aoa.length; r++) {
    for (let c = 0; c < totalCols; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (!cell || typeof cell.v !== 'number') continue;
      if (c >= identityHeaders.length && c < ipsCol) cell.z = '0.00';
      else if (c === ipsCol) cell.z = '0.00';
      else if (c >= sebaranStart) cell.z = '0';
    }
  }

  return ws;
}

function buildResumeSheet(data: LaporanNilaiSemesterResponse) {
  const headers = [
    'No',
    'Smt MK',
    'Tingkat',
    'Angkatan',
    'Kelas',
    'NIM',
    'Nama',
    'Prodi',
    'Smt',
    'SKS Smt',
    'IPS',
    'SKS Kum',
    'IPK',
    'Predikat',
    'Status Semester',
    'Status Yudisium',
    'MK Gagal',
  ];
  const rows: Array<Array<string | number | null>> = [];
  let no = 1;
  for (const kelompok of data.kelompok) {
    for (const mhs of kelompok.mahasiswa) {
      rows.push([
        no++,
        kelompok.semesterMk ?? '-',
        mhs.tingkat,
        mhs.angkatan,
        mhs.kelas,
        mhs.nim,
        mhs.nama,
        mhs.programStudiNama,
        mhs.semester,
        mhs.sksSemester,
        mhs.ips,
        mhs.sksKumulatif,
        mhs.ipk,
        mhs.predikat,
        statusLabel(mhs.statusSemester),
        mhs.statusYudisium ?? '-',
        mhs.jumlahMkGagal,
      ]);
    }
  }
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  ws['!cols'] = headers.map((h) => ({ wch: Math.max(10, Math.min(30, h.length + 6)) }));
  for (let r = 1; r <= rows.length; r++) {
    for (const c of [10, 11, 12, 13]) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (cell && typeof cell.v === 'number') cell.z = '0.00';
    }
  }
  return ws;
}

function buildRekapIpsSheet(data: LaporanNilaiSemesterResponse) {
  const headers = [
    'Semester MK',
    'Program Studi',
    'Jumlah Mahasiswa',
    'Rata-rata IPS',
    'Belum Ada Nilai',
    ...(data.kelompok[0]?.rekapIps.buckets.map((b) => b.label) ?? []),
  ];
  const rows = data.kelompok.map((t) => [
    t.semesterMk ?? '-',
    t.programStudiKode,
    t.rekapIps.jumlahMahasiswa,
    t.rekapIps.rataIps,
    t.rekapIps.belumAdaNilai,
    ...t.rekapIps.buckets.map((b) => b.jumlah),
  ]);
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  ws['!cols'] = headers.map(() => ({ wch: 16 }));
  return ws;
}

function buildStatusSheet(data: LaporanNilaiSemesterResponse) {
  const headers = [
    'No',
    'NIM',
    'Nama',
    'Kelas',
    'Angkatan',
    'IPS',
    'IPK',
    'SKS Kum',
    'Status Semester',
    'Status Yudisium',
    'Predikat',
  ];
  const rows: Array<Array<string | number | null>> = [];
  let no = 1;
  for (const kelompok of data.kelompok) {
    for (const mhs of kelompok.mahasiswa) {
      rows.push([
        no++,
        mhs.nim,
        mhs.nama,
        mhs.kelas,
        mhs.angkatan,
        mhs.ips,
        mhs.ipk,
        mhs.sksKumulatif,
        statusLabel(mhs.statusSemester),
        mhs.statusYudisium ?? '-',
        mhs.predikat,
      ]);
    }
  }
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  ws['!cols'] = headers.map(() => ({ wch: 16 }));
  return ws;
}

function buildGrafikSheet(data: LaporanNilaiSemesterResponse) {
  const headers = ['Semester MK', ...(data.meta.daftarHuruf.map((h) => `Nilai ${h.huruf}`) ?? [])];
  const rows = data.kelompok.map((t) => {
    const sebaran = new Map<string, number>();
    for (const mhs of t.mahasiswa) {
      for (const item of mhs.sebaran) sebaran.set(item.huruf, (sebaran.get(item.huruf) ?? 0) + item.jumlah);
    }
    return [t.label, ...data.meta.daftarHuruf.map((h) => sebaran.get(h.huruf) ?? 0)];
  });
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  ws['!cols'] = headers.map(() => ({ wch: 18 }));
  return ws;
}

export interface NilaiSemesterExportOptions {
  prodiLabel: string;
  filenameBase?: string;
  /** Kop surat global untuk header Excel (institusi) & PDF (nama, alamat, logo). */
  kop?: PdfKopOptions;
}

export function buildNilaiSemesterWorkbook(
  data: LaporanNilaiSemesterResponse,
  options: NilaiSemesterExportOptions,
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(wb, buildInfoSheet(data, options.prodiLabel), 'Info');

  // Nama sheet wajib unik; penjaga suffix tetap dipakai bila ada kelompok
  // tanpa semester (NA) atau prodi ganda.
  const usedSheetNames = new Set<string>(['Info']);
  for (const kelompok of data.kelompok) {
    const label = kelompok.semesterMk === null ? 'NA' : String(kelompok.semesterMk);
    const baseName = sanitizeSheetName(`Nilai Smt${label}`, `Nilai Smt${label}`);
    let name = baseName;
    let suffix = 2;
    while (usedSheetNames.has(name)) {
      const suffixText = ` (${suffix++})`;
      name = `${sanitizeSheetName(baseName, 'Nilai').slice(0, 31 - suffixText.length)}${suffixText}`;
    }
    usedSheetNames.add(name);
    XLSX.utils.book_append_sheet(wb, buildNilaiSheet(data, kelompok, options.kop?.institusi), name);
  }

  XLSX.utils.book_append_sheet(wb, buildResumeSheet(data), 'Resume');
  XLSX.utils.book_append_sheet(wb, buildRekapIpsSheet(data), 'Rekap IPS');
  XLSX.utils.book_append_sheet(wb, buildStatusSheet(data), 'Status Kelulusan');
  XLSX.utils.book_append_sheet(wb, buildGrafikSheet(data), 'Data Grafik');

  return wb;
}

export function exportNilaiSemesterExcel(data: LaporanNilaiSemesterResponse, options: NilaiSemesterExportOptions) {
  const wb = buildNilaiSemesterWorkbook(data, options);
  const base = safeName(
    options.filenameBase ?? `Rekap_Nilai_${options.prodiLabel}_${data.meta.semesterNama}_${data.meta.tahunAkademik}`,
  );
  XLSX.writeFile(wb, `${base}.xlsx`);
}

const MK_CHUNK_SIZE = 14;

export function buildNilaiSemesterPdf(data: LaporanNilaiSemesterResponse, options: NilaiSemesterExportOptions): jsPDF {
  const doc = new jsPDF('l', 'mm', 'a3');
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 10;

  const hurufList = data.meta.daftarHuruf.map((h) => h.huruf);

  data.kelompok.forEach((kelompok, idx) => {
    if (idx > 0) doc.addPage();

    // Kop laporan per kelompok semester mata kuliah (kop surat global bila tersedia)
    const kopNama = options.kop?.institusi || 'POLITEKNIK SOROWAKO';
    const kopAlamat = options.kop?.alamat || '';
    if (options.kop?.logoDataUrl) {
      try {
        doc.addImage(options.kop.logoDataUrl, 'PNG', marginX, 5, 15, 15);
      } catch {
        /* logo gagal dimuat — lanjutkan tanpa logo */
      }
    }
    doc.setFontSize(15);
    doc.setTextColor(29, 29, 31);
    doc.text(kopNama, pageWidth / 2, 12, { align: 'center' });
    if (kopAlamat) {
      doc.setFontSize(8);
      doc.setTextColor(107, 114, 128);
      doc.text(kopAlamat, pageWidth / 2, 17, { align: 'center' });
    }
    doc.setFontSize(11);
    doc.setTextColor(29, 29, 31);
    doc.text('DAFTAR NILAI TEORI DAN PRAKTIK', pageWidth / 2, 22, { align: 'center' });
    doc.setFontSize(10);
    doc.text(`SEMESTER ${data.meta.semesterNama} TAHUN AKADEMIK ${data.meta.tahunAkademik}`, pageWidth / 2, 27, {
      align: 'center',
    });
    doc.setFontSize(9);
    doc.setTextColor(90, 90, 95);
    doc.text(
      `${options.prodiLabel} • ${kelompok.label} • ${kelompok.mahasiswa.length} mahasiswa`,
      pageWidth / 2,
      31.5,
      {
        align: 'center',
      },
    );
    doc.setDrawColor(180, 180, 185);
    doc.setLineWidth(0.4);
    doc.line(marginX, 34, pageWidth - marginX, 34);

    // Pecah MK ke beberapa tabel agar kolom tidak terpotong (A3 landscape).
    for (let chunkStart = 0; chunkStart < Math.max(kelompok.mataKuliah.length, 1); chunkStart += MK_CHUNK_SIZE) {
      const mkChunk = kelompok.mataKuliah.slice(chunkStart, chunkStart + MK_CHUNK_SIZE);
      if (chunkStart > 0) doc.addPage();
      const startY = chunkStart === 0 ? 38 : 20;
      if (chunkStart > 0) {
        doc.setFontSize(10);
        doc.setTextColor(29, 29, 31);
        doc.text(`${kelompok.label} — lanjutan kolom mata kuliah`, marginX, 14);
      }

      const head: RowInput[] = [
        [
          { content: 'NO', rowSpan: 2 },
          { content: 'NIM', rowSpan: 2 },
          { content: 'NAMA', rowSpan: 2 },
          ...mkChunk.map((mk) => ({
            content: `${mk.kode}\n${mk.sks} SKS`,
            colSpan: 3,
          })),
          { content: 'IPS', rowSpan: 2 },
          { content: 'SEBARAN', colSpan: Math.max(hurufList.length, 1) },
        ],
        [
          ...mkChunk.flatMap(() => [{ content: 'A' }, { content: 'H' }, { content: 'M' }]),
          ...hurufList.map((h) => ({ content: h })),
        ],
      ];

      const body = kelompok.mahasiswa.map((mhs, index) => {
        const nilaiByKey = new Map(mhs.nilai.map((n) => [n.mkKey, n]));
        const cells: string[] = [String(index + 1), mhs.nim, mhs.nama];
        for (const mk of mkChunk) {
          const nilai = nilaiByKey.get(mk.key);
          cells.push(
            nilai?.angka !== null && nilai?.angka !== undefined ? String(nilai.angka) : '-',
            nilai?.huruf ?? '-',
            nilai?.indeks !== null && nilai?.indeks !== undefined ? nilai.indeks.toFixed(2) : '-',
          );
        }
        cells.push(mhs.ips.toFixed(2));
        for (const huruf of hurufList) {
          cells.push(String(mhs.sebaran.find((s) => s.huruf === huruf)?.jumlah ?? 0));
        }
        return cells;
      });

      autoTable(doc, {
        head,
        body,
        startY,
        margin: { left: marginX, right: marginX, bottom: 16 },
        styles: { fontSize: 6.5, cellPadding: 1.2, overflow: 'linebreak', halign: 'center' },
        headStyles: { fillColor: [37, 99, 235], textColor: 255, fontStyle: 'bold', fontSize: 6.5 },
        columnStyles: {
          0: { cellWidth: 8 },
          1: { cellWidth: 20 },
          2: { cellWidth: 46, halign: 'left' },
        },
        alternateRowStyles: { fillColor: [246, 247, 249] },
        didParseCell: (hookData) => {
          if (hookData.section !== 'body') return;
          if (hookData.column.index === 2) return;
          const raw = hookData.cell.raw;
          if (typeof raw === 'string' && ['D', 'D+', 'D-', 'E'].includes(raw)) {
            hookData.cell.styles.textColor = [176, 42, 55];
            hookData.cell.styles.fontStyle = 'bold';
          }
        },
      });
    }

    // Legend
    const lastTable = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable;
    let legendY = (lastTable?.finalY ?? 40) + 8;
    if (legendY > pageHeight - 20) {
      doc.addPage();
      legendY = 20;
    }
    doc.setFontSize(7.5);
    doc.setTextColor(90, 90, 95);
    doc.text(
      `Keterangan: A = Angka, H = Huruf, M = Mutu. Rentang nilai mengikuti aturan konversi nilai prodi. Dicetak: ${new Date().toLocaleString('id-ID')}`,
      marginX,
      legendY,
    );
    doc.text(
      `Lulus: ${kelompok.mahasiswa.filter((m) => m.statusSemester === 'LULUS').length} • Tunda: ${kelompok.mahasiswa.filter((m) => m.statusSemester === 'TUNDA').length} • Belum Lengkap: ${kelompok.mahasiswa.filter((m) => m.statusSemester === 'BELUM_LENGKAP').length}`,
      marginX,
      legendY + 4.5,
    );
  });

  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setTextColor(140, 140, 145);
    doc.text(
      `SIMAK Vokasi - Politeknik Sorowako | ${options.prodiLabel} | Halaman ${i} dari ${pageCount}`,
      pageWidth / 2,
      pageHeight - 6,
      { align: 'center' },
    );
  }

  return doc;
}

export function exportNilaiSemesterPdf(data: LaporanNilaiSemesterResponse, options: NilaiSemesterExportOptions) {
  const doc = buildNilaiSemesterPdf(data, options);
  const base = safeName(
    options.filenameBase ?? `Rekap_Nilai_${options.prodiLabel}_${data.meta.semesterNama}_${data.meta.tahunAkademik}`,
  );
  doc.save(`${base}.pdf`);
}
