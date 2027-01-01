import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import logoBawaan from '../assets/logo.png';
import type { BkdRekap } from '../controllers/bkdController';
import type { KopSurat } from '../controllers/systemController';
import { hitungRekapPerTanggal, hitungRincianSesi } from './bkd-helpers';
import { buildA1Rows, buildA2Rows, buildA3Rows, buildA4Groups, groupByMk } from './bkd-view';
import { formatDateTimeWita } from './format';

export interface SealedDocumentPdfInput {
  docType: string;
  verifyUuid: string;
  verifyUrl: string;
  docHash: string;
  signedAtWITA: string;
  printedAtWITA?: string;
  signerNama?: string | null;
  signerJabatan?: string | null;
  payloadSnapshot: Record<string, unknown>;
  kop: KopSurat;
  kopLogoDataUrl?: string | null;
}

function str(value: unknown, fallback = '-'): string {
  if (value === null || value === undefined || value === '') return fallback;
  return String(value);
}

function numOrDash(value: unknown): string {
  if (value === null || value === undefined || value === '') return '-';
  const n = Number(value);
  return Number.isNaN(n) ? String(value) : String(n);
}

async function fetchAsDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function docTitle(docType: string): string {
  switch (docType) {
    case 'BKD':
      return 'LAPORAN BEBAN KERJA DOSEN (BKD)';
    case 'SKPI':
      return 'SURAT KETERANGAN PENDAMPING IJAZAH (SKPI)';
    case 'TRANSKRIP':
      return 'TRANSKRIP AKADEMIK';
    case 'TL_COACHING':
      return 'FORMULIR COACHING & PEMBINAAN MAHASISWA';
    case 'TL_PEMANGGILAN_ORTU':
      return 'BERITA ACARA PEMBINAAN & PEMANGGILAN ORANG TUA';
    case 'TL_BA_KOMDIS':
      return 'BERITA ACARA SIDANG KOMISI DISIPLIN';
    default:
      return docType || 'DOKUMEN RESMI';
  }
}

function identityRows(docType: string, snap: Record<string, unknown>): [string, string][] {
  const nested =
    snap.snapshot && typeof snap.snapshot === 'object' ? (snap.snapshot as Record<string, unknown>) : undefined;
  if (docType === 'BKD') {
    return [
      ['Nama Dosen', str(snap.dosenNama ?? snap.nama)],
      ['NIP / NUPTK', [str(snap.nip, ''), str(snap.nuptk, '')].filter(Boolean).join(' / ') || '-'],
      ['NIDN', str(snap.nidn)],
      ['Program Studi', str(snap.prodi)],
      ['Periode Akademik', str(snap.periodeNama ?? snap.periodeId)],
    ];
  }
  if (docType === 'SKPI') {
    return [
      ['NIM', str(snap.nim)],
      ['Nama Mahasiswa', str(snap.nama)],
      ['Program Studi', `${str(snap.prodi)}${snap.jenjang ? ` (${str(snap.jenjang)})` : ''}`],
      ['Tahun Terbit', str(snap.tahunTerbit)],
      ['Total Kegiatan', str(snap.totalKegiatan)],
      ['Total Poin', str(snap.totalPoin)],
    ];
  }
  return [
    ['NIM', str(snap.nim ?? nested?.nim)],
    ['Nama', str(snap.nama ?? nested?.nama)],
    ['Program Studi', str(snap.prodi ?? nested?.prodi)],
    ['Periode', str(snap.periodeNama ?? snap.periodeId ?? nested?.periodeId)],
  ];
}

function ensureSpace(doc: jsPDF, y: number, needed: number, margin: number): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (y + needed > pageHeight - margin) {
    doc.addPage();
    return margin;
  }
  return y;
}

function rekapFromSnapshot(snap: Record<string, unknown>): BkdRekap {
  const rawBimbingan = Array.isArray(snap.bimbingan) ? (snap.bimbingan as Record<string, unknown>[]) : [];
  const bimbingan = rawBimbingan.map((b) => {
    const rawSesi = Array.isArray(b.sesi) ? (b.sesi as Record<string, unknown>[]) : [];
    return {
      mahasiswa: { nim: str(b.nim, '-'), nama: str(b.nama, '-') },
      isApproved: Boolean(b.isApproved),
      statusBkd: Boolean(b.statusBkd),
      topikBimbingan: typeof b.topikBimbingan === 'string' ? b.topikBimbingan : null,
      sesi: rawSesi.map((s) => ({
        statusBkd: Boolean(s.statusBkd),
        tanggalBimbingan: typeof s.tanggalBimbingan === 'string' ? s.tanggalBimbingan : null,
        topikBimbingan: typeof s.topikBimbingan === 'string' ? s.topikBimbingan : null,
      })),
    };
  });
  return {
    dosen: {
      id: Number(snap.dosenId ?? 0),
      nip: str(snap.nip, ''),
      nama: str(snap.dosenNama ?? snap.nama, '-'),
      nidn: typeof snap.nidn === 'string' ? snap.nidn : null,
      nuptk: typeof snap.nuptk === 'string' ? snap.nuptk : null,
      prodi: str(snap.prodi, '-'),
    },
    periode: { id: str(snap.periodeId, ''), nama: str(snap.periodeNama, '-') },
    mengajar: (Array.isArray(snap.mengajar) ? snap.mengajar : []) as BkdRekap['mengajar'],
    rekapPresensi: (Array.isArray(snap.rekapPresensi) ? snap.rekapPresensi : []) as BkdRekap['rekapPresensi'],
    mengajarPraktikum: (Array.isArray(snap.mengajarPraktikum) ? snap.mengajarPraktikum : []) as NonNullable<
      BkdRekap['mengajarPraktikum']
    >,
    rekapPresensiPraktikum: (Array.isArray(snap.rekapPresensiPraktikum)
      ? snap.rekapPresensiPraktikum
      : []) as NonNullable<BkdRekap['rekapPresensiPraktikum']>,
    bimbingan,
    ringkasan: (snap.ringkasan ?? {}) as BkdRekap['ringkasan'],
  } as BkdRekap;
}

function addGroupedTable<T>(
  doc: jsPDF,
  startY: number,
  title: string,
  groups: { kode: string; namaMk: string; rows: T[] }[],
  columns: string[],
  mapRow: (row: T) => string[],
  emptyText: string,
  margin: number,
): number {
  let y = ensureSpace(doc, startY, 18, margin);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(29, 29, 31);
  doc.text(title, margin, y);
  y += 3;
  const body: string[][] = [];
  const groupRows = new Set<number>();
  for (const g of groups) {
    groupRows.add(body.length);
    body.push([`${g.namaMk} (${g.kode})`, ...Array(Math.max(0, columns.length - 1)).fill('')]);
    for (const r of g.rows) body.push(mapRow(r));
  }
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [columns],
    body: body.length > 0 ? body : [[emptyText, ...Array(Math.max(0, columns.length - 1)).fill('')]],
    styles: { fontSize: 6.8, cellPadding: 1.4 },
    headStyles: { fillColor: [245, 245, 247], textColor: [60, 60, 67], fontStyle: 'bold', fontSize: 6.8 },
    didParseCell: (data) => {
      if (data.section === 'body' && groupRows.has(data.row.index)) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fillColor = [243, 244, 246];
      }
    },
  });
  return ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y) + 6;
}

function addSimpleTable(
  doc: jsPDF,
  startY: number,
  title: string,
  columns: string[],
  rows: string[][],
  emptyText: string,
  margin: number,
): number {
  let y = ensureSpace(doc, startY, 18, margin);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(29, 29, 31);
  doc.text(title, margin, y);
  y += 3;
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [columns],
    body: rows.length > 0 ? rows : [[emptyText, ...Array(Math.max(0, columns.length - 1)).fill('')]],
    styles: { fontSize: 6.8, cellPadding: 1.4 },
    headStyles: { fillColor: [245, 245, 247], textColor: [60, 60, 67], fontStyle: 'bold', fontSize: 6.8 },
  });
  return ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y) + 6;
}

/**
 * Generator PDF resmi untuk dokumen bertanda tangan digital selain KHS
 * (BKD, SKPI, Transkrip, Tindak Lanjut). Dirender dari `payloadSnapshot` tersegel
 * sehingga salinan yang diunduh identik dengan data yang ditandatangani.
 */
export async function generateSealedDocumentPdf(input: SealedDocumentPdfInput): Promise<void> {
  const snap = input.payloadSnapshot || {};
  const bkdRekap = input.docType === 'BKD' ? rekapFromSnapshot(snap) : null;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;

  // --- Kop Surat ---
  let headerY = 16;
  const logoSource = input.kop.tampilkanLogo ? (input.kopLogoDataUrl ?? (await fetchAsDataUrl(logoBawaan))) : null;
  const textX = logoSource ? margin + 22 : pageWidth / 2;
  const textAlign = logoSource ? 'left' : 'center';
  if (logoSource) {
    try {
      const format = logoSource.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
      doc.addImage(logoSource, format, margin, 11, 18, 18);
    } catch {
      // Abaikan bila logo gagal dimuat.
    }
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(29, 29, 31);
  doc.text(input.kop.nama || 'POLITEKNIK SOROWAKO', textX, headerY, { align: textAlign });
  headerY += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(80, 80, 85);
  for (const line of input.kop.alamat || []) {
    if (line.trim()) {
      doc.text(line, textX, headerY, { align: textAlign });
      headerY += 3.8;
    }
  }
  const kontakLine = [input.kop.kontak, input.kop.website, input.kop.email].filter(Boolean).join(' • ');
  if (kontakLine) {
    doc.text(kontakLine, textX, headerY, {
      align: textAlign,
      maxWidth: pageWidth - margin * 2 - (logoSource ? 22 : 0),
    });
    headerY += 4.5;
  }
  const lineY = Math.max(headerY + 1, 32);
  doc.setDrawColor(29, 29, 31);
  doc.setLineWidth(0.7);
  doc.line(margin, lineY, pageWidth - margin, lineY);

  let y = lineY + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(docTitle(input.docType), pageWidth / 2, y, { align: 'center' });
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(90, 90, 95);
  if (input.docType === 'BKD') {
    doc.text(`Periode Akademik: ${bkdRekap?.periode.nama || '-'}`, pageWidth / 2, y, { align: 'center' });
  } else {
    doc.text(`Dicetak: ${input.printedAtWITA ?? formatDateTimeWita()} (WITA)`, pageWidth / 2, y, { align: 'center' });
  }
  y += 7;

  if (input.docType === 'BKD') {
    const rekap = bkdRekap ?? rekapFromSnapshot(snap);

    // --- Identitas Dosen (2 kolom, sama seperti /bkd/cetak) ---
    doc.setTextColor(29, 29, 31);
    doc.setFontSize(8.5);
    const rightColX = margin + (pageWidth - margin * 2) / 2 + 2;
    doc.setFont('helvetica', 'normal');
    doc.text(`Nama Dosen: ${rekap.dosen.nama || '-'}`, margin, y);
    doc.text(`NUPTK: ${rekap.dosen.nuptk || rekap.dosen.nidn || '-'}`, rightColX, y);
    y += 4.5;
    doc.text(`NIP: ${rekap.dosen.nip || '-'}`, margin, y);
    doc.text(`Program Studi: ${rekap.dosen.prodi || '-'}`, rightColX, y);
    y += 7;

    // --- Ringkasan (identik dengan blok ringkasan /bkd/cetak) ---
    const ring = rekap.ringkasan;
    const sks = ring.sksDiampu;
    doc.setFillColor(247, 247, 249);
    doc.rect(margin, y - 3.5, pageWidth - margin * 2, 11, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.text(
      `SKS Diampu: ${sks?.total ?? ring.grandSks ?? ring.totalSks ?? 0} SKS (${sks?.jumlahMkUnik ?? 0} MK · Teori ${
        sks?.teori ?? ring.totalSksTeori ?? ring.totalSks ?? 0
      } · Prak ${sks?.praktikum ?? ring.totalSksPraktikum ?? 0})`,
      margin + 2,
      y,
      { maxWidth: pageWidth - margin * 2 - 4 },
    );
    y += 4;
    doc.text(
      `Grand Total (Teori + Praktikum): ${ring.grandPertemuan ?? ring.totalPertemuan ?? 0} pertemuan / ${
        ring.grandMenit ?? ring.totalMenit ?? 0
      } menit`,
      margin + 2,
      y,
      { maxWidth: pageWidth - margin * 2 - 4 },
    );
    y += 9;

    // --- A. Berita Acara Perkuliahan ---
    y = ensureSpace(doc, y, 12, margin);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(29, 29, 31);
    doc.text('A. Berita Acara Perkuliahan', margin, y);
    y += 6;

    y = addGroupedTable(
      doc,
      y,
      'A1. Rekap Perkuliahan per Mata Kuliah',
      groupByMk(buildA1Rows(rekap, false)),
      [
        'Jenis',
        'Kelas / Group',
        'SKS Teori',
        'SKS Prak',
        'Pertemuan',
        'Menit',
        'H',
        'S',
        'I',
        'A',
        '% Hadir',
        'Kredit BAP',
      ],
      (r) => [
        r.jenis,
        r.group !== '-' ? `${r.namaKelas} · ${r.group}` : r.namaKelas,
        String(r.sksTeori),
        String(r.sksPrak),
        String(r.jumlahPertemuan),
        String(r.totalMenit),
        String(r.presensi.hadir),
        String(r.presensi.sakit),
        String(r.presensi.izin),
        String(r.presensi.alpa),
        r.jumlahPertemuan > 0 ? `${r.presensi.persen}%` : '—',
        r.kredit,
      ],
      'Tidak ada data perkuliahan pada periode ini.',
      margin,
    );

    y = addGroupedTable(
      doc,
      y,
      'A2. Rekap Presensi per Kelas / Rombel',
      groupByMk(buildA2Rows(rekap, false)),
      ['Jenis', 'Kelas / Group', 'Pertemuan', 'Menit', 'H', 'S', 'I', 'A', '% Hadir'],
      (r) => [
        r.jenis,
        r.group !== '-' ? `${r.namaKelas} · ${r.group}` : r.namaKelas,
        String(r.jumlahPertemuan),
        String(r.totalMenit),
        String(r.presensi.hadir),
        String(r.presensi.sakit),
        String(r.presensi.izin),
        String(r.presensi.alpa),
        r.jumlahPertemuan > 0 ? `${r.presensi.persen}%` : '—',
      ],
      'Tidak ada data presensi perkuliahan.',
      margin,
    );

    y = addGroupedTable(
      doc,
      y,
      'A3. Rekap Presensi Mahasiswa per Kelas / Rombel',
      groupByMk(buildA3Rows(rekap, false)),
      ['Jenis', 'Kelas / Group', 'NIM', 'Nama', 'H', 'S', 'I', 'A', 'Total Hadir', '% Hadir'],
      (m) => [
        m.jenis,
        m.group !== '-' ? `${m.namaKelas} · ${m.group}` : m.namaKelas,
        m.nim,
        m.nama,
        String(m.hadir),
        String(m.sakit),
        String(m.izin),
        String(m.alpa),
        String(m.totalKehadiran),
        `${m.persentaseHadir}%`,
      ],
      'Tidak ada data presensi mahasiswa.',
      margin,
    );

    y = addGroupedTable(
      doc,
      y,
      'A4. Riwayat Pertemuan (Materi BAP)',
      buildA4Groups(rekap),
      ['Jenis', 'Kelas / Group', 'Ke', 'Tanggal', 'Materi', 'Durasi', 'H', 'S', 'I', 'A', 'Total'],
      (p) => [
        p.jenis,
        p.group !== '-' ? `${p.namaKelas} · ${p.group}` : p.namaKelas,
        String(p.ke),
        p.tanggal,
        p.materi,
        String(p.durasiMenit),
        String(p.presensiRingkasan.hadir),
        String(p.presensiRingkasan.sakit),
        String(p.presensiRingkasan.izin),
        String(p.presensiRingkasan.alpa),
        String(p.presensiRingkasan.total),
      ],
      'Tidak ada riwayat pertemuan.',
      margin,
    );

    // --- B. Bimbingan Akademik ---
    y = ensureSpace(doc, y, 12, margin);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(29, 29, 31);
    doc.text('B. Bimbingan Akademik', margin, y);
    y += 6;

    const rekapBimbingan = hitungRekapPerTanggal(rekap.bimbingan);
    y = addSimpleTable(
      doc,
      y,
      'B1. Rekap Bimbingan',
      ['Tanggal Bimbingan', 'Jumlah Sesi', 'Daftar Mahasiswa'],
      rekapBimbingan.map((r) => [r.tanggal, String(r.jumlahSesi), r.daftarMahasiswa]),
      'Tidak ada data bimbingan.',
      margin,
    );
    const rincianBimbingan = hitungRincianSesi(rekap.bimbingan);
    y = addSimpleTable(
      doc,
      y,
      'B2. Riwayat Bimbingan',
      ['Tanggal Bimbingan', 'NIM', 'Nama Mahasiswa', 'Topik Bimbingan'],
      rincianBimbingan.map((r) => [r.tanggal, r.nim, r.nama, r.topik]),
      'Tidak ada data bimbingan.',
      margin,
    );

    // --- Tanda tangan TTE BKD (2 kolom + QR, sama seperti /bkd/cetak) ---
    const chain = (snap.approvalChain as Record<string, unknown> | undefined) ?? undefined;
    const dsn = (chain?.dosen as Record<string, unknown> | undefined) ?? undefined;
    const kpd = (chain?.kaprodi as Record<string, unknown> | undefined) ?? undefined;
    y = ensureSpace(doc, y, 58, margin);
    const half = (pageWidth - margin * 2) / 2;
    const leftCenter = margin + half / 2;
    const rightCenter = margin + half + half / 2;
    const qrUrl = await QRCode.toDataURL(input.verifyUrl, { margin: 1, width: 180 }).catch(() => '');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(29, 29, 31);
    doc.text('Mengetahui,', leftCenter, y, { align: 'center' });
    doc.text(str(kpd?.jabatan, 'Kaprodi / Pimpinan'), leftCenter, y + 4, { align: 'center', maxWidth: half - 6 });
    if (qrUrl) {
      try {
        doc.addImage(qrUrl, 'PNG', leftCenter - 14, y + 7, 28, 28);
      } catch {
        // QR opsional.
      }
    }
    doc.setFont('helvetica', 'bold');
    doc.text(str(kpd?.nama, '.........................'), leftCenter, y + 39, {
      align: 'center',
      maxWidth: half - 6,
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(90, 90, 95);
    doc.text(`NIP/NUPTK: ${str(kpd?.nip, '') || rekap.dosen.nip || rekap.dosen.nuptk || '-'}`, leftCenter, y + 43, {
      align: 'center',
      maxWidth: half - 6,
    });
    const kApproved = typeof kpd?.approvedAt === 'string' ? formatDateTimeWita(kpd.approvedAt) : '-';
    doc.text(`Disetujui ${kApproved}`, leftCenter, y + 47, { align: 'center', maxWidth: half - 6 });

    doc.setFontSize(8);
    doc.setTextColor(29, 29, 31);
    doc.setFont('helvetica', 'normal');
    doc.text('Dosen Yang Bersangkutan', rightCenter, y, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.text(str(dsn?.nama, '') || rekap.dosen.nama || '-', rightCenter, y + 30, {
      align: 'center',
      maxWidth: half - 6,
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(90, 90, 95);
    doc.text(`NIP/NUPTK: ${str(dsn?.nip, '') || rekap.dosen.nip || rekap.dosen.nuptk || '-'}`, rightCenter, y + 34, {
      align: 'center',
      maxWidth: half - 6,
    });
    const dSigned = typeof dsn?.signedAt === 'string' ? formatDateTimeWita(dsn.signedAt) : '-';
    doc.text(`Ditandatangani ${dSigned}`, rightCenter, y + 38, { align: 'center', maxWidth: half - 6 });
    y += 54;
  } else {
    // --- Identitas (dokumen selain BKD) ---
    doc.setTextColor(29, 29, 31);
    doc.setFontSize(9);
    for (const [label, value] of identityRows(input.docType, snap)) {
      doc.setFont('helvetica', 'normal');
      doc.text(`${label}`, margin, y);
      doc.setFont('helvetica', 'bold');
      doc.text(`: ${value}`, margin + 38, y, { maxWidth: pageWidth - margin * 2 - 38 });
      y += 5;
    }
    y += 3;

    // --- Konten spesifik ---
    if (input.docType === 'SKPI') {
      const kegiatan = Array.isArray(snap.kegiatan) ? (snap.kegiatan as Record<string, unknown>[]) : [];
      const rows = kegiatan.map((k) => [
        str(k.namaKegiatan),
        str(k.kategori),
        str(k.tanggalMulai),
        str(k.penyelenggara),
        str(k.poin, '0'),
      ]);
      y = ensureSpace(doc, y, 30, margin);
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [['Nama Kegiatan', 'Kategori', 'Tanggal', 'Penyelenggara', 'Poin']],
        body: rows.length > 0 ? rows : [['Tidak ada kegiatan', '-', '-', '-', '-']],
        styles: { fontSize: 7.5, cellPadding: 2 },
        headStyles: { fillColor: [245, 245, 247], textColor: [60, 60, 67], fontStyle: 'bold' },
      });
      y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y) + 7;
    } else if (Array.isArray(snap.mataKuliah)) {
      const mkList = snap.mataKuliah as Record<string, unknown>[];
      const rows = mkList.map((mk) => [str(mk.kode), str(mk.nama), str(mk.namaKelas), str(mk.sks), str(mk.nilaiHuruf)]);
      y = ensureSpace(doc, y, 30, margin);
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [['Kode', 'Mata Kuliah', 'Kelas', 'SKS', 'Nilai']],
        body: rows.length > 0 ? rows : [['-', 'Tidak ada data', '-', '-', '-']],
        styles: { fontSize: 7.5, cellPadding: 2 },
        headStyles: { fillColor: [245, 245, 247], textColor: [60, 60, 67], fontStyle: 'bold' },
      });
      y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y) + 7;
    } else {
      const nested =
        snap.snapshot && typeof snap.snapshot === 'object' ? (snap.snapshot as Record<string, unknown>) : undefined;
      const source = nested ?? snap;
      const rows = Object.entries(source)
        .filter(([, v]) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')
        .slice(0, 15)
        .map(([k, v]) => [k, String(v)]);
      if (rows.length > 0) {
        y = ensureSpace(doc, y, 30, margin);
        autoTable(doc, {
          startY: y,
          margin: { left: margin, right: margin },
          head: [['Keterangan', 'Nilai']],
          body: rows,
          styles: { fontSize: 7.5, cellPadding: 2 },
          headStyles: { fillColor: [245, 245, 247], textColor: [60, 60, 67], fontStyle: 'bold' },
        });
        y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y) + 7;
      }
    }

    // --- Tanda tangan & QR (dokumen selain BKD) ---
    const chain = (snap.approvalChain as Record<string, unknown> | undefined) ?? undefined;
    const signers: { label: string; nama: string; jabatan: string }[] = [];
    if (chain) {
      for (const key of Object.keys(chain)) {
        const item = chain[key] as Record<string, unknown> | undefined;
        if (!item) continue;
        const label =
          key === 'dosen'
            ? 'Dosen Pengampu'
            : key === 'kaprodi'
              ? 'Ketua Program Studi / Prodi'
              : key === 'wadir1'
                ? 'Wakil Direktur I Bidang Akademik'
                : key;
        signers.push({ label, nama: str(item.nama), jabatan: str(item.jabatan) });
      }
    }
    if (signers.length === 0) {
      signers.push({
        label: 'Penandatangan Digital',
        nama: str(input.signerNama),
        jabatan: str(input.signerJabatan),
      });
    }

    y = ensureSpace(doc, y, 45, margin);
    const qrUrl = await QRCode.toDataURL(input.verifyUrl, { margin: 1, width: 180 }).catch(() => '');
    const qrX = pageWidth - margin - 30;
    if (qrUrl) {
      try {
        doc.addImage(qrUrl, 'PNG', qrX, y, 28, 28);
      } catch {
        // QR opsional.
      }
    }
    const signerWidth = qrUrl ? pageWidth - margin * 2 - 36 : pageWidth - margin * 2;
    const colW = signerWidth / signers.length;
    doc.setFontSize(8);
    for (let i = 0; i < signers.length; i++) {
      const signer = signers[i];
      const cx = margin + colW * i + colW / 2;
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(90, 90, 95);
      doc.text(signer.label, cx, y, { align: 'center' });
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(29, 29, 31);
      doc.text(signer.nama, cx, y + 14, { align: 'center', maxWidth: colW - 4 });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(90, 90, 95);
      doc.text(signer.jabatan, cx, y + 18.5, { align: 'center', maxWidth: colW - 4 });
      doc.setFontSize(8);
    }
    y += 32;
  }

  // --- Footer kriptografis (fingerprint penuh 64 karakter) ---
  y = ensureSpace(doc, y, 24, margin);
  doc.setDrawColor(220, 220, 225);
  doc.setLineWidth(0.25);
  doc.line(margin, y, pageWidth - margin, y);
  y += 4.5;
  if (input.docType === 'BKD') {
    // Teks footer mengikuti persis halaman cetak /bkd/cetak.
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(90, 90, 95);
    doc.text(`Dokumen ditandatangani secara elektronik (TTE). Verifikasi keaslian: ${input.verifyUrl}`, margin, y, {
      maxWidth: pageWidth - margin * 2,
    });
    y += 3.5;
    doc.setFont('courier', 'normal');
    doc.setFontSize(6.8);
    doc.text(`Fingerprint (SHA-256): ${input.docHash}`, margin, y, { maxWidth: pageWidth - margin * 2 });
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(29, 29, 31);
    doc.text('DOKUMEN DITANDATANGANI DIGITAL (QR SIGNED-HASH) — VALID, UNIK & IDENTIK', margin, y, {
      maxWidth: pageWidth - margin * 2,
    });
    y += 4;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(90, 90, 95);
    doc.text(`URL Verifikasi: ${input.verifyUrl}`, margin, y, { maxWidth: pageWidth - margin * 2 });
    y += 3.5;
    doc.text(`UUID Dokumen: ${input.verifyUuid}  •  Waktu Pengesahan: ${input.signedAtWITA} WITA`, margin, y, {
      maxWidth: pageWidth - margin * 2,
    });
    y += 3.5;
    doc.setFont('courier', 'normal');
    doc.setFontSize(6.8);
    doc.text(`Fingerprint (SHA-256): ${input.docHash}`, margin, y, { maxWidth: pageWidth - margin * 2 });
  }

  const safeUuid = input.verifyUuid.replace(/[^a-zA-Z0-9_-]/g, '');
  doc.save(`Dokumen_${input.docType || 'Resmi'}_${safeUuid}.pdf`);
}
