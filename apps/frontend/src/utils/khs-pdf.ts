import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import logoBawaan from '../assets/logo.png';
import type { KopSurat } from '../controllers/systemController';
import { formatDateTimeWita } from './format';

export interface SealedKhsMataKuliah {
  kode: string;
  nama: string;
  namaKelas?: string | null;
  sks: number;
  nilaiAngka: number | string | null;
  nilaiHuruf: string | null;
  nilaiIndeks: number | string | null;
}

export interface SealedKhsApprovalPerson {
  nama?: string | null;
  jabatan?: string | null;
  nuptk?: string | null;
  nip?: string | null;
  approvedAt?: string | null;
}

export interface SealedKhsPdfInput {
  verifyUuid: string;
  verifyUrl: string;
  docHash: string;
  signedAtWITA: string;
  /** Tanggal/jam cetak (metadata tampilan, tidak ikut di-hash). */
  printedAtWITA?: string;
  signerNama?: string | null;
  signerJabatan?: string | null;
  payloadSnapshot: Record<string, unknown>;
  kop: KopSurat;
  kopLogoDataUrl?: string | null;
  pejabatFallback?: {
    kaprodi?: { nama: string; jabatan: string; nuptk?: string | null; nip?: string | null };
    wadir1?: { nama: string; jabatan: string; nuptk?: string | null; nip?: string | null };
  };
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

function fmtNum2(val: unknown): string {
  if (val === null || val === undefined || val === '') return '-';
  const num = Number(val);
  return Number.isNaN(num) ? '-' : num.toFixed(2);
}

function fmtDateShortWita(iso?: string | null): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Makassar',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

/**
 * Generator PDF KHS Resmi A4 berbasis `payloadSnapshot` tersegel.
 * Dipakai bersama oleh portal verifikasi eksternal `/v/:uuid` dan halaman
 * internal `/khs` + `/khs/cetak`, sehingga dokumen yang diunduh selalu 100% identik.
 */
export async function generateSealedKhsPdf(input: SealedKhsPdfInput): Promise<void> {
  const snap = input.payloadSnapshot;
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
      // Abaikan bila gagal memuat gambar logo.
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
  doc.setLineWidth(0.2);
  doc.line(margin, lineY + 1, pageWidth - margin, lineY + 1);

  // --- Judul Dokumen ---
  let y = lineY + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(29, 29, 31);
  doc.text('KARTU HASIL STUDI (KHS) RESMI', pageWidth / 2, y, { align: 'center' });
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(90, 90, 95);
  const periodeNama = typeof snap.periodeNama === 'string' ? snap.periodeNama : String(snap.periodeId ?? '-');
  doc.text(`Periode Akademik: ${periodeNama}`, pageWidth / 2, y, { align: 'center' });
  y += 4;
  doc.setFontSize(7.5);
  doc.setTextColor(110, 110, 115);
  doc.text(`Tanggal Cetak: ${input.printedAtWITA ?? formatDateTimeWita()}`, pageWidth / 2, y, { align: 'center' });
  y += 6;

  // --- Identitas Mahasiswa & Ringkasan ---
  const nama = String(snap.nama ?? '-');
  const nim = String(snap.nim ?? '-');
  const prodi = String(snap.prodi ?? '-');
  const jenjang = snap.jenjang ? ` (${String(snap.jenjang)})` : '';
  const semester = snap.semester != null ? String(snap.semester) : '-';
  const nilaiSikap = typeof snap.nilaiSikap === 'string' ? snap.nilaiSikap : '-';

  doc.setFontSize(9);
  doc.setTextColor(29, 29, 31);
  const leftCol = [
    ['NIM', nim],
    ['Nama Mahasiswa', nama],
    ['Program Studi', `${prodi}${jenjang}`],
  ];
  const rightCol = [
    ['Semester', semester],
    ['IP Semester', fmtNum2(snap.ipSemester)],
    ['IPK Kumulatif', fmtNum2(snap.ipk)],
    ['Nilai Sikap', nilaiSikap],
  ];

  const metaStartY = y;
  for (const [label, val] of leftCol) {
    doc.setFont('helvetica', 'normal');
    doc.text(label, margin, y);
    doc.setFont('helvetica', 'bold');
    doc.text(`: ${val}`, margin + 28, y);
    y += 5;
  }

  let ry = metaStartY;
  const rx = pageWidth / 2 + 12;
  for (const [label, val] of rightCol) {
    doc.setFont('helvetica', 'normal');
    doc.text(label, rx, ry);
    doc.setFont('helvetica', 'bold');
    doc.text(`: ${val}`, rx + 26, ry, { maxWidth: pageWidth - margin - (rx + 26) });
    ry += 5;
  }

  y = Math.max(y, ry) + 4;

  // --- Tabel Mata Kuliah ---
  const rawList = Array.isArray(snap.mataKuliah) ? (snap.mataKuliah as SealedKhsMataKuliah[]) : [];
  const totalSks = snap.totalSks != null ? String(snap.totalSks) : '0';
  const totalSksKum = snap.totalSksKumulatif != null ? String(snap.totalSksKumulatif) : totalSks;

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['No', 'Kode MK', 'Nama Mata Kuliah', 'SKS', 'Nilai Huruf', 'Indeks']],
    body: rawList.map((mk, idx) => [
      String(idx + 1),
      mk.kode ?? '-',
      mk.nama ?? '-',
      String(mk.sks ?? 0),
      mk.nilaiHuruf ?? '-',
      mk.nilaiIndeks != null ? fmtNum2(mk.nilaiIndeks) : '-',
    ]),
    foot: [
      [
        '',
        '',
        `Total SKS Semester: ${totalSks} SKS  |  SKS Kumulatif: ${totalSksKum} SKS`,
        totalSks,
        'IPS',
        fmtNum2(snap.ipSemester),
      ],
    ],
    theme: 'grid',
    styles: {
      fontSize: 8.5,
      cellPadding: 2.5,
      textColor: [29, 29, 31],
      lineColor: [210, 210, 215],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [245, 245, 247],
      textColor: [29, 29, 31],
      fontStyle: 'bold',
      halign: 'center',
    },
    footStyles: {
      fillColor: [245, 245, 247],
      textColor: [29, 29, 31],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { cellWidth: 26 },
      2: { cellWidth: 'auto' },
      3: { halign: 'center', cellWidth: 16 },
      4: { halign: 'center', cellWidth: 22 },
      5: { halign: 'center', cellWidth: 20 },
    },
  });

  const lastTableY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 30;
  let sigY = lastTableY + 12;

  if (sigY + 58 > pageHeight - 15) {
    doc.addPage();
    sigY = 20;
  }

  // --- Blok Pengesahan 2 Pejabat + QR Verifikasi ---
  const approvalChain = (snap.approvalChain as Record<string, SealedKhsApprovalPerson> | undefined) ?? {};
  const kaprodi = approvalChain.kaprodi;
  const wadir1 = approvalChain.wadir1;
  const isGenericName = (n?: string | null) => {
    if (!n || !n.trim()) return true;
    const lower = n.trim().toLowerCase();
    return (
      lower === 'ketua program studi' ||
      lower === 'pimpinan politeknik sorowako' ||
      lower === 'wakil direktur i bidang akademik' ||
      lower === 'kaprodi'
    );
  };
  const cleanOfficialNuptk = (v?: string | null): string | null => {
    if (!v) return null;
    const t = v.trim();
    if (!t || /^istc[-_]/i.test(t)) return null;
    return t;
  };

  const useFallbackWadir1 = isGenericName(wadir1?.nama) || !wadir1?.nama;
  const resolvedWadir1Nama =
    !useFallbackWadir1 && wadir1?.nama
      ? wadir1.nama
      : input.pejabatFallback?.wadir1?.nama || wadir1?.nama || input.signerNama || 'Wakil Direktur I Bidang Akademik';
  const resolvedWadir1Jabatan =
    wadir1?.jabatan || input.pejabatFallback?.wadir1?.jabatan || 'Wakil Direktur I Bidang Akademik';
  const allowFallbackWadir1Nuptk =
    useFallbackWadir1 || resolvedWadir1Nama.trim() === input.pejabatFallback?.wadir1?.nama?.trim();
  const resolvedWadir1Nuptk =
    cleanOfficialNuptk(wadir1?.nuptk) ||
    cleanOfficialNuptk(wadir1?.nip) ||
    (allowFallbackWadir1Nuptk
      ? cleanOfficialNuptk(input.pejabatFallback?.wadir1?.nuptk) ||
        cleanOfficialNuptk(input.pejabatFallback?.wadir1?.nip)
      : null) ||
    null;

  const useFallbackKaprodi = isGenericName(kaprodi?.nama) || !kaprodi?.nama;
  const resolvedKaprodiNama =
    !useFallbackKaprodi && kaprodi?.nama
      ? kaprodi.nama
      : input.pejabatFallback?.kaprodi?.nama || kaprodi?.nama || input.signerNama || 'Ketua Program Studi';
  const resolvedKaprodiJabatan =
    kaprodi?.jabatan || input.pejabatFallback?.kaprodi?.jabatan || `Ketua Program Studi ${prodi}`;
  const allowFallbackKaprodiNuptk =
    useFallbackKaprodi || resolvedKaprodiNama.trim() === input.pejabatFallback?.kaprodi?.nama?.trim();
  const resolvedKaprodiNuptk =
    cleanOfficialNuptk(kaprodi?.nuptk) ||
    cleanOfficialNuptk(kaprodi?.nip) ||
    (allowFallbackKaprodiNuptk
      ? cleanOfficialNuptk(input.pejabatFallback?.kaprodi?.nuptk) ||
        cleanOfficialNuptk(input.pejabatFallback?.kaprodi?.nip)
      : null) ||
    null;

  const qrDataUrl = await QRCode.toDataURL(input.verifyUrl, { margin: 1, width: 220 }).catch(() => null);

  const leftCenterX = margin + 33;
  const centerX = pageWidth / 2;
  const rightCenterX = pageWidth - margin - 33;

  doc.setFontSize(8.5);
  doc.setTextColor(29, 29, 31);

  // Kiri: Mengetahui Wakil Direktur I Bidang Akademik
  doc.setFont('helvetica', 'normal');
  doc.text('Mengetahui,', leftCenterX, sigY, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.text(resolvedWadir1Jabatan, leftCenterX, sigY + 4.5, {
    align: 'center',
    maxWidth: 64,
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(0, 102, 204);
  doc.text(
    wadir1?.approvedAt
      ? `Disahkan secara digital • ${fmtDateShortWita(wadir1.approvedAt)} WITA`
      : 'Tanda Tangan Digital',
    leftCenterX,
    sigY + 18,
    { align: 'center', maxWidth: 60 },
  );
  doc.setFontSize(8.5);
  doc.setTextColor(29, 29, 31);
  doc.setFont('helvetica', 'bold');
  doc.text(resolvedWadir1Nama, leftCenterX, sigY + 29, {
    align: 'center',
    maxWidth: 64,
  });
  if (resolvedWadir1Nuptk) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text(`NUPTK. ${resolvedWadir1Nuptk}`, leftCenterX, sigY + 33.5, { align: 'center' });
  }

  // Tengah: QR Verifikasi Publik
  if (qrDataUrl) {
    doc.addImage(qrDataUrl, 'PNG', centerX - 14, sigY + 2, 28, 28);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(90, 90, 95);
    doc.text('Pindai QR untuk verifikasi', centerX, sigY + 33, { align: 'center' });
  }

  // Kanan: Menyetujui Ketua Program Studi
  doc.setFontSize(8.5);
  doc.setTextColor(29, 29, 31);
  doc.setFont('helvetica', 'normal');
  doc.text('Menyetujui,', rightCenterX, sigY, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.text(resolvedKaprodiJabatan, rightCenterX, sigY + 4.5, {
    align: 'center',
    maxWidth: 64,
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(0, 102, 204);
  doc.text(
    kaprodi?.approvedAt
      ? `Disetujui secara digital • ${fmtDateShortWita(kaprodi.approvedAt)} WITA`
      : 'Disetujui secara digital',
    rightCenterX,
    sigY + 18,
    { align: 'center', maxWidth: 60 },
  );
  doc.setFontSize(8.5);
  doc.setTextColor(29, 29, 31);
  doc.setFont('helvetica', 'bold');
  doc.text(resolvedKaprodiNama, rightCenterX, sigY + 29, {
    align: 'center',
    maxWidth: 64,
  });
  if (resolvedKaprodiNuptk) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text(`NUPTK. ${resolvedKaprodiNuptk}`, rightCenterX, sigY + 33.5, { align: 'center' });
  }

  // --- Footer Kriptografis ---
  const footY = sigY + 42;
  doc.setDrawColor(220, 220, 225);
  doc.setLineWidth(0.25);
  doc.line(margin, footY, pageWidth - margin, footY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(29, 29, 31);
  doc.text('DOKUMEN DITANDATANGANI DIGITAL (QR SIGNED-HASH) — VALID, UNIK & IDENTIK', margin, footY + 4.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(90, 90, 95);
  doc.text(`URL Verifikasi: ${input.verifyUrl}`, margin, footY + 8.5);
  doc.text(`UUID Dokumen: ${input.verifyUuid}  •  Waktu Pengesahan: ${input.signedAtWITA} WITA`, margin, footY + 12);
  doc.setFont('courier', 'normal');
  doc.setFontSize(6.8);
  doc.text(`Fingerprint (SHA-256): ${input.docHash}`, margin, footY + 15.5);

  const safeNim = nim.replace(/[^a-zA-Z0-9_-]/g, '');
  const safePeriode = String(snap.periodeId ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
  doc.save(`KHS_Resmi_${safeNim}_${safePeriode || 'TTE'}.pdf`);
}
