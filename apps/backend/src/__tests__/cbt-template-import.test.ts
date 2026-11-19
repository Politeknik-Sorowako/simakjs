import { describe, expect, it } from 'bun:test';
import { mkdirSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import JSZip from 'jszip';
import { app } from '../app';
import { CbtTemplateImportController } from '../controllers/cbt-template-import.controller';
import { CbtTemplateImportService } from '../services/cbt-template-import.service';
import type { UserPayload } from '../utils/types';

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

  it('harus sukses mem-parse .docx dengan Word auto-numbering (<w:numPr>), <w:tab/>, entitas XML, dan gambar <mc:AlternateContent>', async () => {
    const zip = new JSZip();
    const dummyPng = new Uint8Array([
      137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196,
      137, 0, 0, 0, 10, 73, 68, 65, 84, 120, 156, 99, 0, 1, 0, 0, 5, 0, 1, 13, 10, 45, 180, 0, 0, 0, 0, 73, 69, 78, 68,
      174, 66, 96, 130,
    ]);
    zip.file('word/media/image1.png', dummyPng);
    zip.file('word/media/image2.png', dummyPng);
    zip.file('word/media/image3.png', dummyPng);

    zip.file(
      '[Content_Types].xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-officedocument.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`,
    );

    zip.file(
      '_rels/.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
    );

    zip.file(
      'word/_rels/document.xml.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="media/image1.png" Id="rId10" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image"/>
  <Relationship Id="rId11" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image2.png"/>
  <Relationship Id="rId12" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image3.png"/>
</Relationships>`,
    );

    zip.file(
      'word/numbering.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:abstractNum w:abstractNumId="41">
    <w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl>
    <w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="%2."/></w:lvl>
  </w:abstractNum>
  <w:num w:numId="42"><w:abstractNumId w:val="41"/></w:num>
</w:numbering>`,
    );

    zip.file(
      'word/document.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:v="urn:schemas-microsoft-com:vml">
  <w:body>
    <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="42"/></w:numPr></w:pPr><w:r><w:tab/></w:r><w:r><w:t>Di manakah felt &amp; feeler gauge diletakkan?</w:t></w:r></w:p>
    <w:p><w:pPr><w:numPr><w:ilvl w:val="1"/><w:numId w:val="42"/></w:numPr></w:pPr><w:r><w:t>Antara sisi kopling</w:t></w:r></w:p>
    <w:p><w:pPr><w:numPr><w:ilvl w:val="1"/><w:numId w:val="42"/></w:numPr></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>Permukaan kopling</w:t></w:r></w:p>
    <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="42"/></w:numPr></w:pPr><w:r><mc:AlternateContent><mc:Choice><w:drawing><a:blip r:embed="rId10"/></w:drawing></mc:Choice><mc:Fallback><w:pict><v:shape><v:imagedata r:id="rId10"/></v:shape></w:pict></mc:Fallback></mc:AlternateContent></w:r></w:p>
    <w:p><w:r><w:t>Pilih diagram &lt;benar&gt; untuk metode di atas!</w:t></w:r></w:p>
    <w:p><w:pPr><w:numPr><w:ilvl w:val="1"/><w:numId w:val="42"/></w:numPr></w:pPr><w:r><w:drawing><a:blip r:embed="rId11"/></w:drawing></w:r></w:p>
    <w:p><w:pPr><w:numPr><w:ilvl w:val="1"/><w:numId w:val="42"/></w:numPr></w:pPr><w:r><w:drawing><a:blip r:embed="rId12"/></w:drawing></w:r></w:p>
    <w:p><w:r><w:t>#Kunci: A</w:t></w:r></w:p>
  </w:body>
</w:document>`,
    );

    const bytes = await zip.generateAsync({ type: 'uint8array' });
    const res = await CbtTemplateImportService.parseDocx(bytes);

    expect(res.totalSoal).toBe(2);
    expect(res.validSoal).toBe(2);
    expect(res.mediaExtractedCount).toBe(3);

    // Soal 1: tab tidak menelan XML, &amp; terdecode, dan opsi bold tunggal terdeteksi sebagai kunci B
    const q1 = res.questions[0];
    expect(q1.no).toBe(1);
    expect(q1.pertanyaanMarkdown).toBe('Di manakah felt & feeler gauge diletakkan?');
    expect(q1.pertanyaanMarkdown).not.toContain('</w:r>');
    expect(q1.opsi).toHaveLength(2);
    expect(q1.opsi.find((o) => o.label === 'B')?.isCorrect).toBe(true);
    expect(q1.isDefaultKey).toBe(false);

    // Soal 2: gambar kecil (<= 512 KB) di-encode ke Data URI Base64 + mc:Fallback tidak menduplikasi gambar
    const q2 = res.questions[1];
    expect(q2.no).toBe(2);
    expect(q2.pertanyaanMarkdown).toContain('Pilih diagram <benar> untuk metode di atas!');
    expect(q2.pertanyaanMarkdown).toContain('![Gambar](data:image/png;base64,');
    const q2ImgMatches = q2.pertanyaanMarkdown.match(/!\[Gambar\]/g) || [];
    expect(q2ImgMatches).toHaveLength(1);
    expect(q2.opsi).toHaveLength(2);
    expect(q2.opsi[0].teksMarkdown).toContain('![Gambar](data:image/png;base64,');
    expect(q2.opsi[0].isCorrect).toBe(true);
    expect(q2.opsi[1].teksMarkdown).toContain('![Gambar](data:image/png;base64,');
  });

  it('harus menetapkan kunci default A secara otomatis bila kunci tidak ditentukan pada naskah & blok klasik', () => {
    const flexibleNoKey = `1. Manakah yang termasuk alat ukur presisi?
   a. Jangka sorong
   b. Palu konde
   c. Obeng plus
   d. Kunci pas

2. Hasil dari 2 + 2 adalah:
   a. 4
   b. 5
`;
    const flexRes = CbtTemplateImportService.parseFlexibleNumberedText(flexibleNoKey);
    expect(flexRes.totalSoal).toBe(2);
    expect(flexRes.validSoal).toBe(2);
    expect(flexRes.invalidSoal).toBe(0);
    for (const q of flexRes.questions) {
      expect(q.isDefaultKey).toBe(true);
      expect(q.opsi[0].label).toBe('A');
      expect(q.opsi[0].isCorrect).toBe(true);
      expect(q.opsi[0].scoreWeight).toBe(q.bobot);
    }

    const classicNoKey = `---
NO: 1
TIPE: SINGLE_CHOICE
BOBOT: 2.0
PERTANYAAN: Satuan SI untuk gaya adalah:
OPSI_A: Newton
OPSI_B: Joule
OPSI_C: Watt
`;
    const classicRes = CbtTemplateImportService.parseMarkdownString(classicNoKey);
    expect(classicRes.validSoal).toBe(1);
    expect(classicRes.questions[0].isDefaultKey).toBe(true);
    expect(classicRes.questions[0].opsi.find((o) => o.label === 'A')?.isCorrect).toBe(true);
    expect(classicRes.questions[0].opsi.find((o) => o.label === 'A')?.scoreWeight).toBe(2.0);
  });

  it('harus mendeteksi blok KUNCI JAWABAN di akhir naskah dan memetakannya tanpa menghasilkan soal palsu', () => {
    const textWithKeySection = `1. Komponen untuk memutus arus saat beban lebih disebut...
   a. Sekring
   b. Kapasitor
   c. Induktor
   d. Transformator

2. Alat pengukur putaran poros mesin adalah...
   a. Manometer
   b. Tachometer
   c. Termometer
   d. Barometer

KUNCI JAWABAN:
1. A
2. B
`;
    const res = CbtTemplateImportService.parseFlexibleNumberedText(textWithKeySection);
    expect(res.totalSoal).toBe(2);
    expect(res.validSoal).toBe(2);
    expect(res.questions[0].isDefaultKey).toBe(false);
    expect(res.questions[0].opsi.find((o) => o.label === 'A')?.isCorrect).toBe(true);
    expect(res.questions[1].isDefaultKey).toBe(false);
    expect(res.questions[1].opsi.find((o) => o.label === 'B')?.isCorrect).toBe(true);
  });

  it('parseAnswerKeyText & parseAnswerKeyFile harus mendukung format bernomor, sebaris, tab/CSV, multi-kunci, deret, dan .docx tabel', async () => {
    const multiFormat = CbtTemplateImportService.parseAnswerKeyText('1. A\n2) B\n3: C\n4 - D');
    expect(multiFormat.mode).toBe('numbered');
    expect(multiFormat.keyed).toEqual({ 1: ['A'], 2: ['B'], 3: ['C'], 4: ['D'] });

    const inline = CbtTemplateImportService.parseAnswerKeyText('1.A 2.C 3.B');
    expect(inline.keyed).toEqual({ 1: ['A'], 2: ['C'], 3: ['B'] });

    const tabularCsv = CbtTemplateImportService.parseAnswerKeyText('KUNCI JAWABAN\nNO,KUNCI\n1,D\n2,B\n3\tE');
    expect(tabularCsv.keyed).toEqual({ 1: ['D'], 2: ['B'], 3: ['E'] });

    const multiKey = CbtTemplateImportService.parseAnswerKeyText('1. A,C\n2. BD');
    expect(multiKey.keyed).toEqual({ 1: ['A', 'C'], 2: ['B', 'D'] });

    const seqComma = CbtTemplateImportService.parseAnswerKeyText('A, B, C, D');
    expect(seqComma.mode).toBe('sequential');
    expect(seqComma.sequential).toEqual([['A'], ['B'], ['C'], ['D']]);

    const seqCompact = CbtTemplateImportService.parseAnswerKeyText('DCBA');
    expect(seqCompact.mode).toBe('sequential');
    expect(seqCompact.sequential).toEqual([['D'], ['C'], ['B'], ['A']]);

    // Test .csv file buffer
    const csvRes = await CbtTemplateImportService.parseAnswerKeyFile(
      new TextEncoder().encode('NO,KUNCI\n1,C\n2,D'),
      'kunci.csv',
    );
    expect(csvRes.keyed).toEqual({ 1: ['C'], 2: ['D'] });

    // Test .docx file dengan tabel kunci jawaban
    const zip = new JSZip();
    zip.file(
      'word/document.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>KUNCI JAWABAN</w:t></w:r></w:p>
    <w:tbl>
      <w:tr><w:tc><w:p><w:r><w:t>No</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Kunci</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:p><w:r><w:t>1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>C</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:p><w:r><w:t>2</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>D</w:t></w:r></w:p></w:tc></w:tr>
    </w:tbl>
  </w:body>
</w:document>`,
    );
    const docxKeyBytes = await zip.generateAsync({ type: 'uint8array' });
    const docxKeyRes = await CbtTemplateImportService.parseAnswerKeyFile(docxKeyBytes, 'kunci.docx');
    expect(docxKeyRes.mode).toBe('numbered');
    expect(docxKeyRes.keyed).toEqual({ 1: ['C'], 2: ['D'] });
  });

  it('endpoint GET /cbt/media/:filename & GET /api/cbt/media/:filename melayani media gambar valid dan menolak path invalid', async () => {
    const mediaDir = join(process.cwd(), 'storage', 'cbt-media');
    mkdirSync(mediaDir, { recursive: true });
    const filename = `test_cbt_route_${Date.now()}.png`;
    const filePath = join(mediaDir, filename);
    const dummyPng = new Uint8Array([
      137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196,
      137, 0, 0, 0, 10, 73, 68, 65, 84, 120, 156, 99, 0, 1, 0, 0, 5, 0, 1, 13, 10, 45, 180, 0, 0, 0, 0, 73, 69, 78, 68,
      174, 66, 96, 130,
    ]);
    writeFileSync(filePath, dummyPng);

    try {
      const res1 = await app.handle(new Request(`http://localhost/cbt/media/${filename}`));
      expect(res1.status).toBe(200);
      expect(res1.headers.get('content-type')).toContain('image/png');

      const res2 = await app.handle(new Request(`http://localhost/api/cbt/media/${filename}`));
      expect(res2.status).toBe(200);

      const resNotFound = await app.handle(new Request('http://localhost/api/cbt/media/does_not_exist_123.png'));
      expect(resNotFound.status).toBe(404);

      const resInvalidExt = await app.handle(new Request('http://localhost/api/cbt/media/evil.svg'));
      expect(resInvalidExt.status).toBe(404);

      const resTraversal = await app.handle(new Request('http://localhost/api/cbt/media/..%2F..%2Fpackage.json'));
      expect(resTraversal.status).toBe(404);
    } finally {
      try {
        unlinkSync(filePath);
      } catch {}
    }
  });

  it('parseDocx mengabaikan media non-raster (evil.svg) tanpa menulis ke disk dan aman terhadap entitas XML out-of-range', async () => {
    const mediaDir = join(process.cwd(), 'storage', 'cbt-media');
    mkdirSync(mediaDir, { recursive: true });
    const filesBefore = new Set(readdirSync(mediaDir));

    const zip = new JSZip();
    zip.file('word/media/evil.svg', '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    zip.file(
      'word/_rels/document.xml.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdSvg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/evil.svg"/>
</Relationships>`,
    );
    zip.file(
      'word/document.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>1. Pengukuran aman &#99999999; dan &#x110000;?</w:t></w:r></w:p>
    <w:p><w:r><w:drawing><a:blip r:embed="rIdSvg"/></w:drawing></w:r></w:p>
    <w:p><w:r><w:t>a. Mikrometer</w:t></w:r></w:p>
    <w:p><w:r><w:t>b. Vernier caliper</w:t></w:r></w:p>
    <w:p><w:r><w:t>#Kunci: A</w:t></w:r></w:p>
  </w:body>
</w:document>`,
    );

    const bytes = await zip.generateAsync({ type: 'uint8array' });
    const res = await CbtTemplateImportService.parseDocx(bytes);

    const filesAfter = readdirSync(mediaDir).filter((f) => !filesBefore.has(f));
    expect(filesAfter).toEqual([]);
    expect(res.mediaExtractedCount).toBe(0);
    expect(res.questions).toHaveLength(1);
    expect(res.questions[0].pertanyaanMarkdown).toContain('&#99999999;');
    expect(res.questions[0].pertanyaanMarkdown).toContain('&#x110000;');
    expect(res.questions[0].pertanyaanMarkdown).not.toContain('evil.svg');
    expect(res.questions[0].pertanyaanMarkdown).not.toContain('<svg');
  });

  it('controller parseAnswerKeys menolak role non-staff seperti mahasiswa dengan HTTP 403', async () => {
    const set = { status: 200 };
    const mhsUser: UserPayload = {
      id: 9991,
      email: 'mhs_forbidden@politekniksorowako.ac.id',
      nama: 'Mahasiswa Test',
      role: 'mahasiswa',
      roles: ['mahasiswa'],
    };

    const res = (await CbtTemplateImportController.parseAnswerKeys({
      body: { file: new File(['1. A'], 'keys.txt', { type: 'text/plain' }) },
      set,
      getCurrentUser: async () => mhsUser,
    } as unknown as Parameters<typeof CbtTemplateImportController.parseAnswerKeys>[0])) as { error?: string };

    expect(set.status).toBe(403);
    expect(res.error).toContain('Akses ditolak');
  });
});
