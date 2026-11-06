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

  it('harus sukses mem-parse dokumen Word (.docx) hasil template naskah bebas', async () => {
    const docxBytes = await CbtTemplateImportService.generateDocxTemplate();
    const res = await CbtTemplateImportService.parseDocx(docxBytes);
    expect(res.success).toBe(true);
    expect(res.totalSoal).toBe(3);
    expect(res.validSoal).toBe(3);

    // Soal 1: Pilihan ganda dengan tag opsional lengkap (#Opsi: SEDANG, BOBOT=2.5)
    expect(res.questions[0].tipeSoal).toBe('SINGLE_CHOICE');
    expect(res.questions[0].tingkatKesulitan).toBe('SEDANG');
    expect(res.questions[0].bobot).toBe(2.5);
    expect(res.questions[0].pertanyaanMarkdown).toContain('Satuan SI untuk daya listrik');
    expect(res.questions[0].opsi.find((o) => o.label === 'A')?.isCorrect).toBe(true);
    expect(res.questions[0].pedomanPenskoranMarkdown).toContain('Watt');

    // Soal 2: Pilihan ganda minimalis (semua opsional dilewati, default: SINGLE_CHOICE, SEDANG, 1.0)
    expect(res.questions[1].tipeSoal).toBe('SINGLE_CHOICE');
    expect(res.questions[1].tingkatKesulitan).toBe('SEDANG');
    expect(res.questions[1].bobot).toBe(1.0);
    expect(res.questions[1].opsi.find((o) => o.label === 'C')?.isCorrect).toBe(true);
    expect(res.questions[1].pedomanPenskoranMarkdown).toBeUndefined();

    // Soal 3: Esai
    expect(res.questions[2].tipeSoal).toBe('ESSAY');
    expect(res.questions[2].bobot).toBe(10);
    expect(res.questions[2].pedomanPenskoranMarkdown).toContain('Rubrik: Penjelasan medan putar');
  });

  it('harus sukses mem-parse format naskah fleksibel bebas seperti pada gambar pengguna', () => {
    const flexibleText = `1. Perhatikan diagram berikut. Satuan SI untuk daya listrik adalah:
   a. Watt
   b. Joule
   c. Volt
   d. Ampere

#SINGLE_CHOICE
#Kunci: A
#Pembahasan: Daya listrik P = V x I dinyatakan dalam Watt.
#Opsi: SEDANG, BOBOT=2.5

2. Respon terhadap insiden K3 di workshop:
   a. Menegur rekan kerja langsung
   b. Lapor instruktur nanti
   c. Mengabaikan saja
#WEIGHTED_CHOICE
#Bobot_Opsi: A:5, B:3, C:1
#Opsi: MUDAH, BOBOT=5.0

3. Berapakah 25 x 4?
   a. 50
   b. 75
   c. 100
   d. 125
#Kunci: C
`;

    const res = CbtTemplateImportService.parseFlexibleNumberedText(flexibleText);
    expect(res.success).toBe(true);
    expect(res.totalSoal).toBe(3);
    expect(res.validSoal).toBe(3);

    // Soal 1
    const q1 = res.questions[0];
    expect(q1.no).toBe(1);
    expect(q1.tipeSoal).toBe('SINGLE_CHOICE');
    expect(q1.tingkatKesulitan).toBe('SEDANG');
    expect(q1.bobot).toBe(2.5);
    expect(q1.opsi.length).toBe(4);
    expect(q1.opsi.find((o) => o.label === 'A')?.isCorrect).toBe(true);
    expect(q1.pedomanPenskoranMarkdown).toContain('Watt');

    // Soal 2: Bobot opsi psikometri
    const q2 = res.questions[1];
    expect(q2.no).toBe(2);
    expect(q2.tipeSoal).toBe('WEIGHTED_CHOICE');
    expect(q2.tingkatKesulitan).toBe('MUDAH');
    expect(q2.bobot).toBe(5.0);
    expect(q2.opsi.find((o) => o.label === 'A')?.scoreWeight).toBe(5);
    expect(q2.opsi.find((o) => o.label === 'B')?.scoreWeight).toBe(3);

    // Soal 3: Default minimalis
    const q3 = res.questions[2];
    expect(q3.no).toBe(3);
    expect(q3.tipeSoal).toBe('SINGLE_CHOICE');
    expect(q3.tingkatKesulitan).toBe('SEDANG'); // default
    expect(q3.bobot).toBe(1.0); // default
    expect(q3.opsi.find((o) => o.label === 'C')?.isCorrect).toBe(true);
    expect(q3.pedomanPenskoranMarkdown).toBeUndefined(); // dilewati
  });

  it('harus sukses mem-parse naskah tanpa penomoran eksplisit dan opsi tanpa prefix huruf yang dipisahkan oleh #Kunci', () => {
    const rawText = `Manajemen pemeliharaan mesin adalah kegiatan untuk mengatur dan mengendalikan aktivitas perawatan agar mesin selalu dalam kondisi ....
Mahal
Cepat rusak
Siap digunakan
Jarang dipakai
Tidak dipelihara
#Kunci: C

Istilah downtime dalam pemeliharaan mesin berarti ....
Waktu mesin beroperasi maksimal
Waktu mesin tidak dapat beroperasi
Waktu mesin dibersihkan
Waktu mesin dipasang
Waktu mesin disimpan
#Kunci: B

Perawatan yang dilakukan setelah mesin rusak disebut ....
A. Preventive maintenance
B. Predictive maintenance
C. Scheduled maintenance
D. Breakdown maintenance
E. Condition maintenance
#Kunci: D`;

    const res = CbtTemplateImportService.parseFlexibleNumberedText(rawText);
    expect(res.success).toBe(true);
    expect(res.totalSoal).toBe(3);
    expect(res.validSoal).toBe(3);

    // Soal 1: Opsi tanpa prefix huruf
    const q1 = res.questions[0];
    expect(q1.pertanyaanMarkdown).toBe(
      'Manajemen pemeliharaan mesin adalah kegiatan untuk mengatur dan mengendalikan aktivitas perawatan agar mesin selalu dalam kondisi ....',
    );
    expect(q1.opsi.length).toBe(5);
    expect(q1.opsi[0].label).toBe('A');
    expect(q1.opsi[0].teksMarkdown).toBe('Mahal');
    expect(q1.opsi[2].label).toBe('C');
    expect(q1.opsi[2].teksMarkdown).toBe('Siap digunakan');
    expect(q1.opsi[2].isCorrect).toBe(true);

    // Soal 2: Opsi tanpa prefix huruf
    const q2 = res.questions[1];
    expect(q2.opsi.length).toBe(5);
    expect(q2.opsi[1].label).toBe('B');
    expect(q2.opsi[1].teksMarkdown).toBe('Waktu mesin tidak dapat beroperasi');
    expect(q2.opsi[1].isCorrect).toBe(true);

    // Soal 3: Opsi dengan prefix huruf
    const q3 = res.questions[2];
    expect(q3.opsi.length).toBe(5);
    expect(q3.opsi[3].label).toBe('D');
    expect(q3.opsi[3].teksMarkdown).toBe('Breakdown maintenance');
    expect(q3.opsi[3].isCorrect).toBe(true);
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
