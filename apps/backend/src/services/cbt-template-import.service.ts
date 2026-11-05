import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import JSZip from 'jszip';

export interface ParsedQuestionItem {
  no?: number;
  tipeSoal: 'SINGLE_CHOICE' | 'WEIGHTED_CHOICE' | 'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'SHORT_ANSWER' | 'ESSAY';
  tingkatKesulitan: 'MUDAH' | 'SEDANG' | 'SULIT';
  bobot: number;
  subCpmk?: string;
  topik?: string;
  pertanyaanMarkdown: string;
  opsi: Array<{
    label: string;
    teksMarkdown: string;
    isCorrect: boolean;
    scoreWeight: number;
  }>;
  kunciIsianSingkat?: string[];
  pedomanPenskoranMarkdown?: string;
  errors?: string[];
}

export interface ParseResult {
  success: boolean;
  totalSoal: number;
  validSoal: number;
  invalidSoal: number;
  questions: ParsedQuestionItem[];
  mediaExtractedCount: number;
  errors: string[];
}

export class CbtTemplateImportService {
  private static cbtStorageDir = join(process.cwd(), 'storage', 'cbt-media');

  static ensureMediaDir(): string {
    mkdirSync(this.cbtStorageDir, { recursive: true });
    return this.cbtStorageDir;
  }

  /**
   * Menghasilkan berkas template Markdown bergambar (.zip)
   */
  static async generateMarkdownZipTemplate(): Promise<Uint8Array> {
    const zip = new JSZip();
    const readme = `# PANDUAN PENGISIAN TEMPLATE SOAL CBT (MARKDOWN)

1. Format setiap butir soal diawali dengan tanda '---' pemisah.
2. Setiap butir soal wajib memuat atribut:
   - Tipe: SINGLE_CHOICE / WEIGHTED_CHOICE / MULTIPLE_CHOICE / TRUE_FALSE / SHORT_ANSWER / ESSAY
   - Kesulitan: MUDAH / SEDANG / SULIT
   - Bobot: angka desimal (contoh: 2.0)
   - SubCPMK: opsional (contoh: SUB-CPMK-1)
3. Gambar lokal dapat dimasukkan ke folder 'images/' dan dirujuk seperti:
   ![Rangkaian Pneumatik](./images/contoh-rangkaian.png)
4. Rumus matematika didukung dengan format KaTeX: $E = mc^2$ atau $$\\int_0^1 f(x)dx$$
`;
    const contohMd = `---
NO: 1
TIPE: SINGLE_CHOICE
KESULITAN: SEDANG
BOBOT: 2.5
SUBCPMK: SUB-CPMK-1
PERTANYAAN:
Perhatikan skema kerja katup pneumatik di bawah ini:
![Skema Katup](./images/katup-3-2.png)
Berapakah jumlah lubang (*port*) dan posisi kerja pada katup tersebut?

OPSI_A: 3 lubang dan 2 posisi kerja
OPSI_B: 2 lubang dan 3 posisi kerja
OPSI_C: 4 lubang dan 2 posisi kerja
OPSI_D: 5 lubang dan 3 posisi kerja
OPSI_E: 1 lubang dan 1 posisi kerja
KUNCI: A
PEMBAHASAN: Katup 3/2 memiliki 3 port kerja dan 2 ruang perpindahan posisi.

---
NO: 2
TIPE: WEIGHTED_CHOICE
KESULITAN: MUDAH
BOBOT: 5.0
PERTANYAAN:
Ketika Anda mendapati rekan satu tim kerja laboratorium mengabaikan prosedur K3 (tidak memakai kacamata pelindung saat menggerinda), tindakan yang Anda ambil adalah:

OPSI_A: Langsung menegur dan mengingatkan bahaya gerinda saat itu juga serta meminjamkan kacamata cadangan.
OPSI_B: Melaporkan ke instruktur lab setelah jam praktikum selesai.
OPSI_C: Membiarkan saja karena itu tanggung jawab masing-masing.
OPSI_D: Menyindir rekan tersebut agar sadar sendiri.
OPSI_E: Menjauhi area kerja rekan tersebut agar tidak terkena percikan api.
BOBOT_OPSI: A:5, B:4, C:1, D:2, E:3
PEMBAHASAN: Penilaian respon proaktif K3 dan keselamatan kerja workshop.

---
NO: 3
TIPE: SHORT_ANSWER
KESULITAN: SEDANG
BOBOT: 2.0
PERTANYAAN:
Berapa nilai hambatan pengganti total ($R_{total}$) jika dua resistor bernilai $10\\,\\Omega$ dan $10\\,\\Omega$ dihubungkan secara paralel?
KUNCI_ISIAN: 5, 5 ohm, 5.0

---
NO: 4
TIPE: ESSAY
KESULITAN: SULIT
BOBOT: 10.0
PERTANYAAN:
Jelaskan prinsip kerja sistem hidrolik pascal dan analisis faktor penyebab penurunan tekanan kerja (*pressure drop*) pada sirkuit fluida industri!
PEMBAHASAN: Rubrik: Penjelasan Hukum Pascal (30%), Analisis Viskositas & Kebocoran (40%), Rekomendasi Pemeliharaan (30%).
`;
    // 1x1 transparent PNG dummy for sample
    const samplePng = new Uint8Array([
      137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196,
      137, 0, 0, 0, 10, 73, 68, 65, 84, 120, 156, 99, 0, 1, 0, 0, 5, 0, 1, 13, 10, 45, 180, 0, 0, 0, 0, 73, 69, 78, 68,
      174, 66, 96, 130,
    ]);

    zip.file('README.txt', readme);
    zip.file('soal.md', contohMd);
    zip.file('images/katup-3-2.png', samplePng);

    return await zip.generateAsync({ type: 'uint8array' });
  }

  /**
   * Menghasilkan berkas template CSV sederhana
   */
  static generateCsvTemplate(): string {
    const header =
      'NO,TIPE,KESULITAN,BOBOT,SUB_CPMK,PERTANYAAN,OPSI_A,OPSI_B,OPSI_C,OPSI_D,OPSI_E,KUNCI,BOBOT_OPSI,PEMBAHASAN';
    const row1 =
      '1,SINGLE_CHOICE,SEDANG,2.5,SUB-CPMK-1,"Satuan dari arus listrik dalam Standar Internasional (SI) adalah...",Ampere,Volt,Ohm,Watt,Joule,A,,Arus diukur dalam Ampere.';
    const row2 =
      '2,WEIGHTED_CHOICE,MUDAH,5.0,,"Bagaimana sikap Anda saat menghadapi mesin yang tiba-tiba bergetar abnormal?",Segera tekan tombol Emergency Stop dan lapor instruktur,Mencari sumber suara sambil membiarkan mesin hidup,Meninggalkan mesin begitu saja,Bertanya pada teman di samping,Menaikkan kecepatan putar,,"A:5, B:3, C:1, D:2, E:1",Penilaian respon cepat keselamatan kerja.';
    const row3 =
      '3,SHORT_ANSWER,SEDANG,2.0,SUB-CPMK-2,"Berapa hasil dari 15 x 4?",,,,,,"60, enam puluh",,Perkalian dasar.';
    const row4 =
      '4,ESSAY,SULIT,10.0,SUB-CPMK-3,"Uraikan langkah-langkah kalibrasi jangka sorong (vernier caliper) sebelum digunakan!",,,,,,,,Rubrik kebersihan nol dan penyetelan rahang.';
    return `${header}\n${row1}\n${row2}\n${row3}\n${row4}\n`;
  }

  /**
   * Menghasilkan berkas template Microsoft Word (.docx) berbasis XML OpenPackaging
   */
  static async generateDocxTemplate(): Promise<Uint8Array> {
    const zip = new JSZip();

    zip.file(
      '[Content_Types].xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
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

    const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:rPr><w:b/><w:sz w:val="32"/></w:rPr><w:t>TEMPLATE SOAL SIMAK CBT - POLITEKNIK SOROWAKO</w:t></w:r></w:p>
    <w:p><w:r><w:t>Petunjuk: Isi tabel di bawah ini. Anda dapat menyisipkan gambar/screenshot langsung ke dalam baris pertanyaan atau opsi jawaban.</w:t></w:r></w:p>
    
    <w:tbl>
      <w:tr><w:tc><w:p><w:r><w:b/><w:t>NO</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>1</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:p><w:r><w:b/><w:t>TIPE</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>SINGLE_CHOICE</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:p><w:r><w:b/><w:t>KESULITAN</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>SEDANG</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:p><w:r><w:b/><w:t>BOBOT</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>2.5</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:p><w:r><w:b/><w:t>PERTANYAAN</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Perhatikan diagram berikut. Satuan SI untuk daya listrik adalah:</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:p><w:r><w:b/><w:t>OPSI_A</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Watt</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:p><w:r><w:b/><w:t>OPSI_B</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Joule</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:p><w:r><w:b/><w:t>OPSI_C</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Volt</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:p><w:r><w:b/><w:t>OPSI_D</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Ampere</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:p><w:r><w:b/><w:t>KUNCI</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>A</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:p><w:r><w:b/><w:t>PEMBAHASAN</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Daya listrik P = V x I dinyatakan dalam Watt.</w:t></w:r></w:p></w:tc></w:tr>
    </w:tbl>
  </w:body>
</w:document>`;

    zip.file('word/document.xml', docXml);
    return await zip.generateAsync({ type: 'uint8array' });
  }

  /**
   * Parser teks Markdown / ZIP
   */
  static async parseMarkdownZip(zipBuffer: ArrayBuffer | Uint8Array): Promise<ParseResult> {
    const zip = await JSZip.loadAsync(zipBuffer);
    const mediaDir = this.ensureMediaDir();

    // 1. Ekstrak dan simpan gambar lokal ke /storage/cbt-media
    const imageMap = new Map<string, string>();
    for (const [relativePath, file] of Object.entries(zip.files)) {
      if (!file.dir && relativePath.startsWith('images/')) {
        const fileData = await file.async('uint8array');
        const filename = relativePath.split('/').pop() || 'media.png';
        const ext = filename.split('.').pop() || 'png';
        const uniqueName = `cbt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const targetPath = join(mediaDir, uniqueName);
        await Bun.write(targetPath, fileData);

        const publicUrl = `/api/cbt/media/${uniqueName}`;
        imageMap.set(relativePath, publicUrl);
        imageMap.set(`./${relativePath}`, publicUrl);
        imageMap.set(filename, publicUrl);
      }
    }

    // 2. Baca file markdown soal
    let mdContent = '';
    for (const [path, file] of Object.entries(zip.files)) {
      if (!file.dir && (path.endsWith('.md') || path.endsWith('.txt')) && !path.startsWith('README')) {
        mdContent = await file.async('string');
        break;
      }
    }

    if (!mdContent) {
      return {
        success: false,
        totalSoal: 0,
        validSoal: 0,
        invalidSoal: 0,
        questions: [],
        mediaExtractedCount: imageMap.size,
        errors: ['Tidak ditemukan berkas soal (*.md atau *.txt) di dalam arsip ZIP.'],
      };
    }

    // Ganti referensi path gambar
    for (const [oldPath, newUrl] of imageMap.entries()) {
      mdContent = mdContent.replaceAll(oldPath, newUrl);
    }

    return this.parseMarkdownString(mdContent, imageMap.size);
  }

  /**
   * Parser string Markdown
   */
  static parseMarkdownString(content: string, mediaExtractedCount = 0): ParseResult {
    const rawBlocks = content
      .split(/\n---+\n/)
      .map((b) => b.trim())
      .filter(Boolean);
    const questions: ParsedQuestionItem[] = [];
    const globalErrors: string[] = [];

    for (let i = 0; i < rawBlocks.length; i++) {
      const block = rawBlocks[i];
      const lines = block.split('\n');
      const item: ParsedQuestionItem = {
        no: i + 1,
        tipeSoal: 'SINGLE_CHOICE',
        tingkatKesulitan: 'SEDANG',
        bobot: 1.0,
        pertanyaanMarkdown: '',
        opsi: [],
        errors: [],
      };

      let currentSection = '';
      const optionMap = new Map<string, string>();
      const bobotOpsiMap = new Map<string, number>();

      for (const line of lines) {
        const trimmed = line.trim();
        const headerMatch = /^([A-Z_0-9]+):\s*(.*)$/.exec(trimmed);

        if (
          headerMatch &&
          [
            'NO',
            'TIPE',
            'KESULITAN',
            'BOBOT',
            'SUBCPMK',
            'TOPIK',
            'PERTANYAAN',
            'KUNCI',
            'KUNCI_ISIAN',
            'BOBOT_OPSI',
            'PEMBAHASAN',
          ].includes(headerMatch[1])
        ) {
          currentSection = headerMatch[1];
          const val = headerMatch[2].trim();

          if (currentSection === 'NO') item.no = Number(val) || i + 1;
          else if (currentSection === 'TIPE') {
            const t = val.toUpperCase();
            if (
              ['SINGLE_CHOICE', 'WEIGHTED_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'SHORT_ANSWER', 'ESSAY'].includes(t)
            ) {
              item.tipeSoal = t as ParsedQuestionItem['tipeSoal'];
            }
          } else if (currentSection === 'KESULITAN') {
            const d = val.toUpperCase();
            if (['MUDAH', 'SEDANG', 'SULIT'].includes(d)) {
              item.tingkatKesulitan = d as ParsedQuestionItem['tingkatKesulitan'];
            }
          } else if (currentSection === 'BOBOT') {
            item.bobot = Number.parseFloat(val) || 1.0;
          } else if (currentSection === 'SUBCPMK') {
            item.subCpmk = val;
          } else if (currentSection === 'TOPIK') {
            item.topik = val;
          } else if (currentSection === 'PERTANYAAN') {
            item.pertanyaanMarkdown = val ? `${val}\n` : '';
          } else if (currentSection === 'KUNCI') {
            // Ditangani setelah seluruh baris terbaca
            optionMap.set('__KUNCI__', val);
          } else if (currentSection === 'KUNCI_ISIAN') {
            item.kunciIsianSingkat = val
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean);
          } else if (currentSection === 'BOBOT_OPSI') {
            // misal A:5, B:4, C:3
            for (const part of val.split(',')) {
              const [lbl, sc] = part.split(':').map((s) => s.trim());
              if (lbl && sc) bobotOpsiMap.set(lbl.toUpperCase(), Number.parseFloat(sc) || 0);
            }
          } else if (currentSection === 'PEMBAHASAN') {
            item.pedomanPenskoranMarkdown = val ? `${val}\n` : '';
          }
        } else if (headerMatch && /^OPSI_([A-E])$/.test(headerMatch[1])) {
          currentSection = headerMatch[1];
          const label = headerMatch[1].replace('OPSI_', '');
          optionMap.set(label, headerMatch[2].trim());
        } else {
          // Lanjutan teks multiline
          if (currentSection === 'PERTANYAAN') {
            item.pertanyaanMarkdown += `${line}\n`;
          } else if (currentSection.startsWith('OPSI_')) {
            const label = currentSection.replace('OPSI_', '');
            const prev = optionMap.get(label) || '';
            optionMap.set(label, `${prev}\n${line}`.trim());
          } else if (currentSection === 'PEMBAHASAN') {
            item.pedomanPenskoranMarkdown = `${item.pedomanPenskoranMarkdown || ''}${line}\n`;
          }
        }
      }

      item.pertanyaanMarkdown = item.pertanyaanMarkdown.trim();
      if (item.pedomanPenskoranMarkdown) {
        item.pedomanPenskoranMarkdown = item.pedomanPenskoranMarkdown.trim();
      }

      // Bangun Opsi Jawaban
      const kunciRaw = optionMap.get('__KUNCI__') || '';
      const kunciSet = new Set(kunciRaw.split(',').map((k) => k.trim().toUpperCase()));

      for (const label of ['A', 'B', 'C', 'D', 'E']) {
        if (optionMap.has(label)) {
          item.opsi.push({
            label,
            teksMarkdown: optionMap.get(label) || '',
            isCorrect: kunciSet.has(label),
            scoreWeight: bobotOpsiMap.get(label) || (kunciSet.has(label) ? item.bobot : 0),
          });
        }
      }

      // Validasi Butir Soal
      if (!item.pertanyaanMarkdown) {
        item.errors?.push('Pertanyaan tidak boleh kosong.');
      }
      if (['SINGLE_CHOICE', 'WEIGHTED_CHOICE', 'MULTIPLE_CHOICE'].includes(item.tipeSoal) && item.opsi.length < 2) {
        item.errors?.push('Pilihan ganda minimal memiliki 2 opsi jawaban.');
      }
      if (item.tipeSoal === 'SINGLE_CHOICE' && !item.opsi.some((o) => o.isCorrect)) {
        item.errors?.push('Kunci jawaban pilihan ganda belum ditentukan.');
      }

      questions.push(item);
    }

    const validSoal = questions.filter((q) => (q.errors?.length || 0) === 0).length;

    return {
      success: validSoal > 0,
      totalSoal: questions.length,
      validSoal,
      invalidSoal: questions.length - validSoal,
      questions,
      mediaExtractedCount,
      errors: globalErrors,
    };
  }

  /**
   * Parser dokumen Microsoft Word (.docx) dengan ekstraksi media gambar
   */
  static async parseDocx(docxBuffer: ArrayBuffer | Uint8Array): Promise<ParseResult> {
    const zip = await JSZip.loadAsync(docxBuffer);
    const mediaDir = this.ensureMediaDir();

    // 1. Ekstrak gambar dari word/media/*
    const rIdToPublicUrl = new Map<string, string>();
    const relsFile = zip.file('word/_rels/document.xml.rels');
    const imageFilenameToUrl = new Map<string, string>();

    for (const [path, file] of Object.entries(zip.files)) {
      if (!file.dir && path.startsWith('word/media/')) {
        const fileData = await file.async('uint8array');
        const originalFilename = path.split('/').pop() || 'image.png';
        const ext = originalFilename.split('.').pop() || 'png';
        const uniqueName = `cbt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const targetPath = join(mediaDir, uniqueName);
        await Bun.write(targetPath, fileData);

        const publicUrl = `/api/cbt/media/${uniqueName}`;
        imageFilenameToUrl.set(originalFilename, publicUrl);
      }
    }

    // 2. Petakan relationship ID rId ke URL gambar
    if (relsFile) {
      const relsXml = await relsFile.async('string');
      const relMatches = relsXml.matchAll(/Id="([^"]+)"[^>]+Target="([^"]+)"/g);
      for (const m of relMatches) {
        const rId = m[1];
        const target = m[2];
        const fname = target.split('/').pop();
        if (fname && imageFilenameToUrl.has(fname)) {
          rIdToPublicUrl.set(rId, imageFilenameToUrl.get(fname)!);
        }
      }
    }

    // 3. Baca word/document.xml
    const docFile = zip.file('word/document.xml');
    if (!docFile) {
      return {
        success: false,
        totalSoal: 0,
        validSoal: 0,
        invalidSoal: 0,
        questions: [],
        mediaExtractedCount: 0,
        errors: ['Berkas .docx tidak valid: tidak ditemukan word/document.xml'],
      };
    }

    const docXml = await docFile.async('string');

    // Ekstrak baris tabel <w:tbl>
    const tblMatches = docXml.matchAll(/<w:tbl[\s\S]*?<\/w:tbl>/g);
    const questions: ParsedQuestionItem[] = [];

    for (const tblMatch of tblMatches) {
      const tblXml = tblMatch[0];
      const rows = tblXml.matchAll(/<w:tr[\s\S]*?<\/w:tr>/g);
      const rowMap = new Map<string, string>();

      for (const r of rows) {
        const cells = Array.from(r[0].matchAll(/<w:tc[\s\S]*?<\/w:tc>/g));
        if (cells.length >= 2) {
          const colKey = this.extractTextAndMediaFromTc(cells[0][0], rIdToPublicUrl).trim().toUpperCase();
          const colVal = this.extractTextAndMediaFromTc(cells[1][0], rIdToPublicUrl).trim();
          rowMap.set(colKey, colVal);
        }
      }

      if (rowMap.has('PERTANYAAN') || rowMap.has('SOAL')) {
        const qText = rowMap.get('PERTANYAAN') || rowMap.get('SOAL') || '';
        const rawType = (rowMap.get('TIPE') || 'SINGLE_CHOICE').toUpperCase();
        let tipeSoal: ParsedQuestionItem['tipeSoal'] = 'SINGLE_CHOICE';
        if (
          ['SINGLE_CHOICE', 'WEIGHTED_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'SHORT_ANSWER', 'ESSAY'].includes(
            rawType,
          )
        ) {
          tipeSoal = rawType as ParsedQuestionItem['tipeSoal'];
        }

        const rawDiff = (rowMap.get('KESULITAN') || 'SEDANG').toUpperCase();
        let diff: ParsedQuestionItem['tingkatKesulitan'] = 'SEDANG';
        if (['MUDAH', 'SEDANG', 'SULIT'].includes(rawDiff)) {
          diff = rawDiff as ParsedQuestionItem['tingkatKesulitan'];
        }

        const bobot = Number.parseFloat(rowMap.get('BOBOT') || '1.0') || 1.0;
        const kunciRaw = (rowMap.get('KUNCI') || '').toUpperCase();
        const kunciSet = new Set(kunciRaw.split(',').map((k) => k.trim()));

        // Bobot per opsi untuk WEIGHTED_CHOICE
        const bobotOpsiMap = new Map<string, number>();
        const rawBobotOpsi = rowMap.get('BOBOT_OPSI') || '';
        for (const part of rawBobotOpsi.split(',')) {
          const [lbl, sc] = part.split(':').map((s) => s.trim());
          if (lbl && sc) bobotOpsiMap.set(lbl.toUpperCase(), Number.parseFloat(sc) || 0);
        }

        const opsi: ParsedQuestionItem['opsi'] = [];
        for (const l of ['A', 'B', 'C', 'D', 'E']) {
          const val = rowMap.get(`OPSI_${l}`) || rowMap.get(l);
          if (val) {
            opsi.push({
              label: l,
              teksMarkdown: val,
              isCorrect: kunciSet.has(l),
              scoreWeight: bobotOpsiMap.get(l) || (kunciSet.has(l) ? bobot : 0),
            });
          }
        }

        const item: ParsedQuestionItem = {
          no: questions.length + 1,
          tipeSoal,
          tingkatKesulitan: diff,
          bobot,
          subCpmk: rowMap.get('SUB_CPMK') || rowMap.get('SUBCPMK'),
          topik: rowMap.get('TOPIK'),
          pertanyaanMarkdown: qText,
          opsi,
          kunciIsianSingkat: (rowMap.get('KUNCI_ISIAN') || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          pedomanPenskoranMarkdown: rowMap.get('PEMBAHASAN') || rowMap.get('RUBRIK'),
          errors: [],
        };

        if (!item.pertanyaanMarkdown) item.errors?.push('Pertanyaan tidak boleh kosong.');
        if (['SINGLE_CHOICE', 'WEIGHTED_CHOICE', 'MULTIPLE_CHOICE'].includes(item.tipeSoal) && item.opsi.length < 2) {
          item.errors?.push('Pilihan ganda minimal memiliki 2 opsi jawaban.');
        }

        questions.push(item);
      }
    }

    const validSoal = questions.filter((q) => (q.errors?.length || 0) === 0).length;

    return {
      success: validSoal > 0,
      totalSoal: questions.length,
      validSoal,
      invalidSoal: questions.length - validSoal,
      questions,
      mediaExtractedCount: imageFilenameToUrl.size,
      errors:
        questions.length === 0
          ? ['Tidak ditemukan tabel butir soal dalam format tabel template pada berkas Word (.docx).']
          : [],
    };
  }

  /**
   * Helper ekstraksi teks & gambar dari tag cell table Word <w:tc>
   */
  private static extractTextAndMediaFromTc(tcXml: string, rIdMap: Map<string, string>): string {
    let result = '';
    const pMatches = tcXml.matchAll(/<w:p[\s\S]*?<\/w:p>/g);

    for (const p of pMatches) {
      let pText = '';
      const runs = p[0].matchAll(/<w:r[\s\S]*?<\/w:r>/g);

      for (const r of runs) {
        const rXml = r[0];
        // Cek gambar <a:blip r:embed="rIdX"/>
        const blipMatch = /r:embed="([^"]+)"/.exec(rXml);
        if (blipMatch && rIdMap.has(blipMatch[1])) {
          pText += `\n![Gambar](${rIdMap.get(blipMatch[1])})\n`;
        }
        // Cek teks <w:t>
        const tMatches = rXml.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g);
        for (const t of tMatches) {
          pText += t[1];
        }
      }
      result += `${pText.trim()}\n`;
    }

    return result.trim();
  }
}
