import { describe, expect, it } from 'bun:test';
import { app } from '../app';
import { CbtTemplateImportService } from '../services/cbt-template-import.service';

describe('CBT Template Import & Generator', () => {
  it('harus sukses menghasilkan template Markdown (.zip)', async () => {
    const zipBytes = await CbtTemplateImportService.generateMarkdownZipTemplate();
    expect(zipBytes).toBeDefined();
    expect(zipBytes.length).toBeGreaterThan(100);
  });

  it('harus sukses menghasilkan template Word (.docx)', async () => {
    const docxBytes = await CbtTemplateImportService.generateDocxTemplate();
    expect(docxBytes).toBeDefined();
    expect(docxBytes.length).toBeGreaterThan(100);
  });

  it('harus sukses menghasilkan template CSV', () => {
    const csvStr = CbtTemplateImportService.generateCsvTemplate();
    expect(csvStr).toContain('SINGLE_CHOICE');
    expect(csvStr).toContain('WEIGHTED_CHOICE');
  });

  it('harus sukses mem-parse string Markdown dengan berbagai tipe soal', () => {
    const sample = `---
NO: 1
TIPE: SINGLE_CHOICE
KESULITAN: MUDAH
BOBOT: 2.0
PERTANYAAN: Apa ibukota Indonesia saat ini?
OPSI_A: Jakarta
OPSI_B: Bandung
OPSI_C: Surabaya
KUNCI: A

---
NO: 2
TIPE: WEIGHTED_CHOICE
BOBOT: 5.0
PERTANYAAN: Respon terhadap kendala teknis workshop?
OPSI_A: Langsung atasi
OPSI_B: Tunggu instruksi
BOBOT_OPSI: A:5, B:2
`;
    const res = CbtTemplateImportService.parseMarkdownString(sample);
    expect(res.success).toBe(true);
    expect(res.totalSoal).toBe(2);
    expect(res.validSoal).toBe(2);
    expect(res.questions[0].opsi.find((o) => o.label === 'A')?.isCorrect).toBe(true);
    expect(res.questions[1].opsi.find((o) => o.label === 'A')?.scoreWeight).toBe(5);
  });

  it('harus sukses mem-parse dokumen Word (.docx) hasil template', async () => {
    const docxBytes = await CbtTemplateImportService.generateDocxTemplate();
    const res = await CbtTemplateImportService.parseDocx(docxBytes);
    expect(res.success).toBe(true);
    expect(res.totalSoal).toBe(1);
    expect(res.questions[0].tipeSoal).toBe('SINGLE_CHOICE');
    expect(res.questions[0].pertanyaanMarkdown).toContain('Satuan SI untuk daya listrik');
    expect(res.questions[0].opsi.find((o) => o.label === 'A')?.isCorrect).toBe(true);
  });

  it('endpoint GET /cbt/templates/:format harus mengembalikan file template yang sesuai', async () => {
    const resDocx = await app.handle(new Request('http://localhost/cbt/templates/docx'));
    expect(resDocx.status).toBe(200);
    expect(resDocx.headers.get('content-type')).toContain('officedocument.wordprocessingml');

    const resCsv = await app.handle(new Request('http://localhost/cbt/templates/csv'));
    expect(resCsv.status).toBe(200);
    expect(resCsv.headers.get('content-type')).toContain('text/csv');

    const resZip = await app.handle(new Request('http://localhost/cbt/templates/markdown'));
    expect(resZip.status).toBe(200);
    expect(resZip.headers.get('content-type')).toContain('application/zip');
  });
});
