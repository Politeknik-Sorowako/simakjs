import { describe, expect, it } from 'bun:test';
import { parseObeBulkInput } from './obe-bulk';

describe('parseObeBulkInput', () => {
  it('mem-parse CPMK dan Sub-CPMK dengan kode opsional', () => {
    const result = parseObeBulkInput(`
      # komentar
      CPMK: Mampu menerapkan konsep dasar | MK101-CPMK-001
        - Menjelaskan definisi dasar
        - Mengidentifikasi komponen | MK101-CPMK-001.002
      CPMK: Mampu menganalisis kebutuhan
        * Menentukan kebutuhan fungsional
    `);
    expect(result.errors).toEqual([]);
    expect(result.items.length).toBe(2);
    expect(result.items[0].kode).toBe('MK101-CPMK-001');
    expect(result.items[0].subs.length).toBe(2);
    expect(result.items[0].subs[1].kode).toBe('MK101-CPMK-001.002');
    expect(result.items[1].kode).toBe('');
    expect(result.items[1].subs[0].deskripsi).toBe('Menentukan kebutuhan fungsional');
  });

  it('melaporkan Sub-CPMK tanpa induk dan input kosong', () => {
    expect(parseObeBulkInput('  - sub tanpa cpmk').errors[0]).toContain('sebelum CPMK');
    expect(parseObeBulkInput('   ').errors[0]).toContain('Tidak ada CPMK');
  });
});
