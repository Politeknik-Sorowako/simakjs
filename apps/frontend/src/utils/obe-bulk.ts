export interface ObeBulkSubCpmkItem {
  deskripsi: string;
  kode: string;
}

export interface ObeBulkCpmkItem {
  deskripsi: string;
  kode: string;
  subs: ObeBulkSubCpmkItem[];
}

export interface ParsedObeBulk {
  items: ObeBulkCpmkItem[];
  errors: string[];
}

function splitDeskripsiKode(text: string): { deskripsi: string; kode: string } {
  const parts = text.split('|').map((p) => p.trim());
  if (parts.length >= 2) {
    const kode = parts[parts.length - 1] || '';
    const deskripsi = parts.slice(0, -1).join(' | ').trim();
    return { deskripsi, kode };
  }
  return { deskripsi: parts[0] || '', kode: '' };
}

/**
 * Parser quick-add massal CPMK + Sub-CPMK.
 *
 * Format baris:
 *   CPMK: Mampu menerapkan konsep dasar | MK101-CPMK-001
 *     - Menjelaskan definisi dasar | MK101-CPMK-001.001
 *     - Mengidentifikasi komponen
 *   CPMK: Mampu menganalisis kebutuhan
 *
 * Kode opsional setelah tanda `|` (part terakhir). Baris diawali `#` atau `//` diabaikan.
 */
export function parseObeBulkInput(input: string): ParsedObeBulk {
  const items: ObeBulkCpmkItem[] = [];
  const errors: string[] = [];

  input.split(/\r?\n/).forEach((raw, index) => {
    const lineNo = index + 1;
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) return;

    const subMatch = /^[-*•]\s+(.+)$/.exec(line);
    if (subMatch) {
      const parent = items[items.length - 1];
      if (!parent) {
        errors.push(`Baris ${lineNo}: Sub-CPMK ditulis sebelum CPMK.`);
        return;
      }
      const parsed = splitDeskripsiKode(subMatch[1]);
      if (!parsed.deskripsi) {
        errors.push(`Baris ${lineNo}: deskripsi Sub-CPMK kosong.`);
        return;
      }
      parent.subs.push(parsed);
      return;
    }

    const cpmkLine = line.replace(/^CPMK\s*:?\s*/i, '').trim();
    const parsed = splitDeskripsiKode(cpmkLine);
    if (!parsed.deskripsi) {
      errors.push(`Baris ${lineNo}: deskripsi CPMK kosong.`);
      return;
    }
    items.push({ ...parsed, subs: [] });
  });

  if (items.length === 0 && errors.length === 0) {
    errors.push('Tidak ada CPMK yang terbaca. Gunakan format "CPMK: deskripsi" dan "  - sub-cpmk".');
  }

  return { items, errors };
}
