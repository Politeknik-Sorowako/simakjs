import logoBawaan from '../assets/logo.png';
import { KOPI_FALLBACK } from '../components/cetak/KopSurat';
import { type KopSurat, systemController } from '../controllers/systemController';
import type { PdfKopOptions } from './export';

export interface PrintKopData {
  kop: KopSurat;
  /** URL gambar logo siap tampil (objectURL kustom atau aset bawaan); null bila logo disembunyikan. */
  logoSrc: string | null;
}

/** Muat konfigurasi kop surat global + sumber logo untuk keperluan ekspor berkas. */
export async function loadPrintKop(): Promise<PrintKopData> {
  const kop = await systemController.getKop().catch(() => null);
  const resolved = kop ?? KOPI_FALLBACK;
  let logoSrc: string | null = null;
  if (resolved.tampilkanLogo) {
    logoSrc = (await systemController.kopLogoObjectUrl(resolved).catch(() => null)) ?? logoBawaan;
  }
  return { kop: resolved, logoSrc };
}

function blobToDataUrl(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

/** Data URL logo untuk jsPDF (objectURL tidak dapat dipakai di dokumen PDF baru). */
export async function kopLogoDataUrl(kop: KopSurat): Promise<string | null> {
  if (!kop.tampilkanLogo) return null;
  try {
    const src = (await systemController.kopLogoObjectUrl(kop)) ?? logoBawaan;
    const res = await fetch(src);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await blobToDataUrl(blob);
  } catch {
    return null;
  }
}

export function kopToPdfOptions(
  kop: KopSurat,
  logoDataUrl: string | null,
  extra?: Pick<PdfKopOptions, 'judulDokumen' | 'infoLines' | 'signatures'>,
): PdfKopOptions {
  return {
    institusi: kop.nama,
    alamat: kop.alamat.join(' · '),
    logoDataUrl: logoDataUrl ?? undefined,
    ...extra,
  };
}
