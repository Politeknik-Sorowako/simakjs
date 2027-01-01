import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import logoBawaan from '../assets/logo.png';
import type { KopSurat } from '../controllers/systemController';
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

/**
 * Generator PDF resmi untuk dokumen bertanda tangan digital selain KHS
 * (BKD, SKPI, Transkrip, Tindak Lanjut). Dirender dari `payloadSnapshot` tersegel
 * sehingga salinan yang diunduh identik dengan data yang ditandatangani.
 */
export async function generateSealedDocumentPdf(input: SealedDocumentPdfInput): Promise<void> {
  const snap = input.payloadSnapshot || {};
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
  doc.text(`Dicetak: ${input.printedAtWITA ?? formatDateTimeWita()} (WITA)`, pageWidth / 2, y, { align: 'center' });
  y += 7;

  // --- Identitas ---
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
  if (input.docType === 'BKD') {
    const ring = (snap.ringkasan as Record<string, unknown> | undefined) ?? {};
    const sksDiampu = (ring.sksDiampu as Record<string, unknown> | undefined) ?? {};
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('Ringkasan Beban Kerja', margin, y);
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(
      `SKS Diampu: ${str(sksDiampu.total ?? ring.grandSks ?? 0)} (Teori ${str(sksDiampu.teori ?? 0)} · Prak ${str(
        sksDiampu.praktikum ?? 0,
      )})  |  Pertemuan: ${str(ring.grandPertemuan ?? ring.totalPertemuan ?? 0)}  |  Menit: ${str(
        ring.grandMenit ?? ring.totalMenit ?? 0,
      )}  |  Bimbingan: ${str(ring.totalBimbingan ?? 0)}`,
      margin,
      y,
      { maxWidth: pageWidth - margin * 2 },
    );
    y += 6;

    const mengajar = Array.isArray(snap.mengajar) ? (snap.mengajar as Record<string, unknown>[]) : [];
    const praktikum = Array.isArray(snap.mengajarPraktikum)
      ? (snap.mengajarPraktikum as Record<string, unknown>[])
      : [];
    const rows: string[][] = [];
    for (const m of mengajar) {
      const mk = (m.mataKuliah as Record<string, unknown> | undefined) ?? {};
      const p = (m.presensi as Record<string, unknown> | undefined) ?? {};
      rows.push([
        'Teori',
        str(mk.kode),
        str(mk.nama),
        str(m.namaKelas),
        str(m.jumlahPertemuan),
        str(m.totalMenit),
        `${str(p.hadir, '0')}/${str(p.sakit, '0')}/${str(p.izin, '0')}/${str(p.alpa, '0')}`,
      ]);
    }
    for (const m of praktikum) {
      const mk = (m.mataKuliah as Record<string, unknown> | undefined) ?? {};
      const p = (m.presensi as Record<string, unknown> | undefined) ?? {};
      rows.push([
        'Praktikum',
        str(mk.kode),
        str(mk.nama),
        `${str(m.namaKelas)} · ${str(m.namaGroup)}`,
        str(m.jumlahPertemuan),
        str(m.totalMenit),
        `${str(p.hadir, '0')}/${str(p.sakit, '0')}/${str(p.izin, '0')}/${str(p.alpa, '0')}`,
      ]);
    }
    y = ensureSpace(doc, y, 30, margin);
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Jenis', 'Kode', 'Mata Kuliah', 'Kelas / Group', 'Pertemuan', 'Menit', 'H/S/I/A']],
      body: rows.length > 0 ? rows : [['-', '-', 'Tidak ada data perkuliahan', '-', '-', '-', '-']],
      styles: { fontSize: 7.5, cellPadding: 2 },
      headStyles: { fillColor: [245, 245, 247], textColor: [60, 60, 67], fontStyle: 'bold' },
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y) + 7;
  } else if (input.docType === 'SKPI') {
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

  // --- Tanda tangan & QR ---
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
    const s = signers[i];
    const cx = margin + colW * i + colW / 2;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(90, 90, 95);
    doc.text(s.label, cx, y, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(29, 29, 31);
    doc.text(s.nama, cx, y + 14, { align: 'center', maxWidth: colW - 4 });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(90, 90, 95);
    doc.text(s.jabatan, cx, y + 18.5, { align: 'center', maxWidth: colW - 4 });
    doc.setFontSize(8);
  }
  y += 32;

  // --- Footer kriptografis (fingerprint penuh 64 karakter) ---
  y = ensureSpace(doc, y, 24, margin);
  doc.setDrawColor(220, 220, 225);
  doc.setLineWidth(0.25);
  doc.line(margin, y, pageWidth - margin, y);
  y += 4.5;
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

  const safeUuid = input.verifyUuid.replace(/[^a-zA-Z0-9_-]/g, '');
  doc.save(`Dokumen_${input.docType || 'Resmi'}_${safeUuid}.pdf`);
}
