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
    const readme = `# PANDUAN PENGISIAN TEMPLATE SOAL CBT (FLEKSIBEL & DINAMIS)

Anda dapat menulis soal dalam format naskah bernomor bebas yang alami, tanpa harus membuat tabel kaku.
Definisi tipe soal, tingkat kesulitan, bobot, dan pembahasan bersifat OPSIONAL.
Secara DEFAULT:
- Tipe soal adalah SINGLE_CHOICE (Pilihan Ganda biasa).
- Tingkat kesulitan adalah SEDANG.
- Bobot adalah 1.0.

CONTOH FORMAT SOAL FLEKSIBEL:

1. Perhatikan diagram berikut. Satuan SI untuk daya listrik adalah:
   a. Watt
   b. Joule
   c. Volt
   d. Ampere

#SINGLE_CHOICE
#Kunci: A
#Pembahasan: Daya listrik P = V x I dinyatakan dalam Watt.
#Opsi: SEDANG, BOBOT=2.5

2. Berapakah hasil dari 15 x 4?
   a. 45
   b. 50
   c. 60
   d. 70

#Kunci: C

3. Jelaskan prinsip kerja motor induksi 3 fasa!
#ESSAY
#Bobot: 10
#Pembahasan: Rubrik: Penjelasan medan putar (40%), konstruksi rotor (30%), slip (30%).
`;
    const contohMd = `1. Perhatikan diagram berikut. Satuan SI untuk daya listrik adalah:
   a. Watt
   b. Joule
   c. Volt
   d. Ampere

#SINGLE_CHOICE
#Kunci: A
#Pembahasan: Daya listrik P = V x I dinyatakan dalam Watt.
#Opsi: SEDANG, BOBOT=2.5

2. Respon cepat keselamatan kerja laboratorium:
   a. Langsung menegur saat itu juga
   b. Melaporkan ke instruktur setelah praktikum
   c. Membiarkan saja
#WEIGHTED_CHOICE
#Bobot_Opsi: A:5, B:3, C:1
#Opsi: MUDAH, BOBOT=5.0

3. Berapakah nilai hambatan pengganti jika dua resistor 10 ohm dipasang paralel?
#SHORT_ANSWER
#Kunci: 5, 5 ohm
#Bobot: 2.0

4. Jelaskan prinsip kerja sistem hidrolik pascal dan analisis faktor penyebab penurunan tekanan kerja!
#ESSAY
#Bobot: 10.0
#Pembahasan: Rubrik: Penjelasan Hukum Pascal (30%), Analisis Viskositas & Kebocoran (40%), Rekomendasi Pemeliharaan (30%).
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
    <w:p><w:r><w:t>Petunjuk: Anda dapat mengetik soal langsung dalam format naskah bebas bernomor tanpa perlu membuat tabel. Anda juga dapat menyisipkan/paste gambar langsung ke dalam dokumen Word.</w:t></w:r></w:p>
    <w:p><w:r><w:t>Catatan: Secara default, tipe soal adalah Pilihan Ganda (SINGLE_CHOICE), bobot 1.0, dan kesulitan SEDANG. Definisi tipe, bobot, kesulitan, dan pembahasan bersifat opsional.</w:t></w:r></w:p>
    <w:p/>
    <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>1. Perhatikan diagram berikut. Satuan SI untuk daya listrik adalah:</w:t></w:r></w:p>
    <w:p><w:r><w:t>   a. Watt</w:t></w:r></w:p>
    <w:p><w:r><w:t>   b. Joule</w:t></w:r></w:p>
    <w:p><w:r><w:t>   c. Volt</w:t></w:r></w:p>
    <w:p><w:r><w:t>   d. Ampere</w:t></w:r></w:p>
    <w:p/>
    <w:p><w:r><w:t>#SINGLE_CHOICE</w:t></w:r></w:p>
    <w:p><w:r><w:t>#Kunci: A</w:t></w:r></w:p>
    <w:p><w:r><w:t>#Pembahasan: Daya listrik P = V x I dinyatakan dalam Watt.</w:t></w:r></w:p>
    <w:p><w:r><w:t>#Opsi: SEDANG, BOBOT=2.5</w:t></w:r></w:p>
    <w:p/>
    <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>2. Berapakah hasil dari perkalian 15 x 4?</w:t></w:r></w:p>
    <w:p><w:r><w:t>   a. 45</w:t></w:r></w:p>
    <w:p><w:r><w:t>   b. 50</w:t></w:r></w:p>
    <w:p><w:r><w:t>   c. 60</w:t></w:r></w:p>
    <w:p><w:r><w:t>   d. 70</w:t></w:r></w:p>
    <w:p/>
    <w:p><w:r><w:t>#Kunci: C</w:t></w:r></w:p>
    <w:p/>
    <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>3. Jelaskan prinsip kerja motor listrik 3 fasa!</w:t></w:r></w:p>
    <w:p><w:r><w:t>#ESSAY</w:t></w:r></w:p>
    <w:p><w:r><w:t>#Bobot: 10</w:t></w:r></w:p>
    <w:p><w:r><w:t>#Pembahasan: Rubrik: Penjelasan medan putar (40%), konstruksi rotor/stator (30%), slip (30%).</w:t></w:r></w:p>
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
   * Parser string Markdown (mendukung format blok '---' maupun format naskah bebas bernomor)
   */
  static parseMarkdownString(content: string, mediaExtractedCount = 0): ParseResult {
    const normalized = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

    // Jika tidak menggunakan pemisah blok '---' atau memuat pola nomor naskah bebas (1. ... a. ...),
    // gunakan parser naskah fleksibel.
    if (!normalized.includes('\n---') && !normalized.startsWith('---')) {
      return this.parseFlexibleNumberedText(normalized, mediaExtractedCount);
    }

    const rawBlocks = normalized
      .split(/\n---+\n/)
      .map((b) => b.trim())
      .filter(Boolean);

    // Cek apakah blok-blok ini format key-value lama atau naskah fleksibel per blok
    const isClassicFormat = rawBlocks.some((b) => /^(?:NO|PERTANYAAN|TIPE):/m.test(b));
    if (!isClassicFormat) {
      return this.parseFlexibleNumberedText(normalized.replace(/\n---+\n/g, '\n\n'), mediaExtractedCount);
    }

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
            optionMap.set('__KUNCI__', val);
          } else if (currentSection === 'KUNCI_ISIAN') {
            item.kunciIsianSingkat = val
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean);
          } else if (currentSection === 'BOBOT_OPSI') {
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
   * Parser naskah fleksibel & dinamis bernomor (rekomendasi natural tanpa tabel kaku)
   * Mendukung format:
   * 1. Pertanyaan ...
   *    a. Opsi 1
   *    b. Opsi 2
   * #SINGLE_CHOICE (opsional, default: SINGLE_CHOICE)
   * #Kunci: A
   * #Pembahasan: ... (opsional)
   * #Opsi: SEDANG, BOBOT=2.5 (opsional)
   */
  static parseFlexibleNumberedText(text: string, mediaExtractedCount = 0): ParseResult {
    const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const questions: ParsedQuestionItem[] = [];

    // Deteksi awal setiap butir soal: nomor diikuti titik atau kurung tutup, misal '1.' atau '1)'
    const questionStartRegex = /(?:^|\n)\s*(?:NO\.?\s*|SOAL\s+)?(\d+)[\.\)]\s+/gi;
    const matches: Array<{ no: number; index: number; length: number }> = [];

    let match: RegExpExecArray | null;
    while ((match = questionStartRegex.exec(normalized)) !== null) {
      matches.push({
        no: Number.parseInt(match[1], 10),
        index: match.index,
        length: match[0].length,
      });
    }

    const chunks: Array<{ no: number; content: string }> = [];

    if (matches.length > 0) {
      for (let i = 0; i < matches.length; i++) {
        const current = matches[i];
        const nextIndex = i + 1 < matches.length ? matches[i + 1].index : normalized.length;
        const rawChunk = normalized.substring(current.index, nextIndex).trim();
        chunks.push({
          no: current.no,
          content: rawChunk,
        });
      }
    } else {
      // Jika tidak ada nomor angka eksplisit (1., 2.), cek apakah butir soal dipisahkan oleh tag kunci (#Kunci: X / Kunci: X)
      const lines = normalized.split('\n');
      let currentLines: string[] = [];
      let waitingForMetaAfterKey = false;
      let qCounter = 1;

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;
        const isKey = /^#?(?:KUNCI|JAWABAN|ANSWER)\s*[:=]\s*[A-E]/i.test(line);
        const isMeta = /^#?(?:PEMBAHASAN|BOBOT|TIPE|OPSI|RUBRIK|KESULITAN|SUBCPMK|TOPIK)\s*[:=]/i.test(line);

        if (waitingForMetaAfterKey) {
          if (isMeta) {
            currentLines.push(line);
            continue;
          } else {
            if (currentLines.length > 0) {
              chunks.push({ no: qCounter++, content: currentLines.join('\n') });
              currentLines = [];
            }
            waitingForMetaAfterKey = false;
          }
        }

        currentLines.push(line);
        if (isKey) {
          waitingForMetaAfterKey = true;
        }
      }
      if (currentLines.length > 0) {
        chunks.push({ no: qCounter++, content: currentLines.join('\n') });
      }
    }

    for (let i = 0; i < chunks.length; i++) {
      const { no, content } = chunks[i];
      const lines = content.split('\n');

      const item: ParsedQuestionItem = {
        no: no || i + 1,
        tipeSoal: 'SINGLE_CHOICE', // Default: SINGLE_CHOICE
        tingkatKesulitan: 'SEDANG', // Default: SEDANG
        bobot: 1.0, // Default: 1.0
        pertanyaanMarkdown: '',
        opsi: [],
        errors: [],
      };

      let currentSection: 'PERTANYAAN' | 'OPSI' | 'PEMBAHASAN' | 'TAG' = 'PERTANYAAN';
      let currentOptionLabel = '';
      const optionMap = new Map<string, string>();
      const bobotOpsiMap = new Map<string, number>();
      let kunciRaw = '';

      for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
        const rawLine = lines[lineIdx];
        const trimmed = rawLine.trim();
        if (!trimmed) continue;

        // Pada baris pertama butir soal, buang prefix penomoran (mis. '1. ')
        let effectiveLine = trimmed;
        if (lineIdx === 0) {
          effectiveLine = trimmed.replace(/^(?:NO\.?\s*|SOAL\s+)?\d+[\.\)]\s*/i, '').trim();
        }

        // 1. Cek Tag Tipe Tunggal (mis. '#SINGLE_CHOICE' atau '#ESSAY')
        const typeBareMatch = /^#?(SINGLE_CHOICE|WEIGHTED_CHOICE|MULTIPLE_CHOICE|TRUE_FALSE|SHORT_ANSWER|ESSAY)$/i.exec(
          effectiveLine,
        );
        if (typeBareMatch) {
          item.tipeSoal = typeBareMatch[1].toUpperCase() as ParsedQuestionItem['tipeSoal'];
          currentSection = 'TAG';
          continue;
        }

        // 2. Cek Tag Metadata (mis. '#Kunci: A', '#Pembahasan: ...', '#Opsi: SEDANG, BOBOT=2.5')
        const tagMatch = /^#?([A-Za-z_]+)\s*[:=]\s*(.*)$/.exec(effectiveLine);
        if (tagMatch) {
          const key = tagMatch[1].toUpperCase();
          const val = tagMatch[2].trim();

          if (key === 'TIPE') {
            const t = val.toUpperCase();
            if (
              ['SINGLE_CHOICE', 'WEIGHTED_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'SHORT_ANSWER', 'ESSAY'].includes(t)
            ) {
              item.tipeSoal = t as ParsedQuestionItem['tipeSoal'];
            }
            currentSection = 'TAG';
            continue;
          }

          if (['KUNCI', 'KUNCI_ISIAN', 'ANSWER'].includes(key)) {
            kunciRaw = val;
            currentSection = 'TAG';
            continue;
          }

          if (['PEMBAHASAN', 'RUBRIK', 'EXPLANATION'].includes(key)) {
            item.pedomanPenskoranMarkdown = val ? `${val}\n` : '';
            currentSection = 'PEMBAHASAN';
            continue;
          }

          if (key === 'OPSI') {
            // Format '#Opsi: SEDANG, BOBOT=2.5'
            const diffMatch = /\b(MUDAH|SEDANG|SULIT)\b/i.exec(val);
            if (diffMatch) {
              item.tingkatKesulitan = diffMatch[1].toUpperCase() as ParsedQuestionItem['tingkatKesulitan'];
            }
            const bobotMatch = /\bBOBOT\s*[:=]\s*(\d+(?:\.\d+)?)/i.exec(val);
            if (bobotMatch) {
              item.bobot = Number.parseFloat(bobotMatch[1]) || 1.0;
            }
            // Parse bobot per opsi jika ada di dalam tag Opsi
            for (const part of val.split(',')) {
              const [lbl, sc] = part.split(':').map((s) => s.trim());
              if (lbl && sc && /^[A-E]$/i.test(lbl)) {
                bobotOpsiMap.set(lbl.toUpperCase(), Number.parseFloat(sc) || 0);
              }
            }
            currentSection = 'TAG';
            continue;
          }

          if (key === 'BOBOT') {
            item.bobot = Number.parseFloat(val) || 1.0;
            currentSection = 'TAG';
            continue;
          }

          if (key === 'KESULITAN') {
            const d = val.toUpperCase();
            if (['MUDAH', 'SEDANG', 'SULIT'].includes(d)) {
              item.tingkatKesulitan = d as ParsedQuestionItem['tingkatKesulitan'];
            }
            currentSection = 'TAG';
            continue;
          }

          if (key === 'BOBOT_OPSI') {
            for (const part of val.split(',')) {
              const [lbl, sc] = part.split(':').map((s) => s.trim());
              if (lbl && sc) {
                bobotOpsiMap.set(lbl.toUpperCase(), Number.parseFloat(sc) || 0);
              }
            }
            currentSection = 'TAG';
            continue;
          }

          if (['SUBCPMK', 'SUB_CPMK'].includes(key)) {
            item.subCpmk = val;
            currentSection = 'TAG';
            continue;
          }

          if (key === 'TOPIK') {
            item.topik = val;
            currentSection = 'TAG';
            continue;
          }
        }

        // 3. Cek Awal Opsi Jawaban: 'a.', 'b.', 'A.', 'B.', 'a)', 'B)'
        const optionMatch = /^\s*([a-eA-E])[\.\)]\s*(.*)$/.exec(effectiveLine);
        if (optionMatch && currentSection !== 'PEMBAHASAN') {
          currentOptionLabel = optionMatch[1].toUpperCase();
          optionMap.set(currentOptionLabel, optionMatch[2].trim());
          currentSection = 'OPSI';
          continue;
        }

        // 4. Lanjutan teks (Pertanyaan, Opsi yang multiline, atau Pembahasan)
        if (currentSection === 'PERTANYAAN') {
          item.pertanyaanMarkdown += (item.pertanyaanMarkdown ? '\n' : '') + effectiveLine;
        } else if (currentSection === 'OPSI' && currentOptionLabel) {
          const prev = optionMap.get(currentOptionLabel) || '';
          optionMap.set(currentOptionLabel, prev ? `${prev}\n${effectiveLine}` : effectiveLine);
        } else if (currentSection === 'PEMBAHASAN') {
          item.pedomanPenskoranMarkdown = `${item.pedomanPenskoranMarkdown || ''}${effectiveLine}\n`;
        }
      }

      item.pertanyaanMarkdown = item.pertanyaanMarkdown.trim();
      if (item.pedomanPenskoranMarkdown) {
        item.pedomanPenskoranMarkdown = item.pedomanPenskoranMarkdown.trim();
      }

      // Kunci Jawaban
      const kunciSet = new Set(
        kunciRaw
          .split(/[,\s]+/)
          .map((k) => k.trim().toUpperCase())
          .filter(Boolean),
      );

      // Bila opsi jawaban tidak memiliki prefix huruf (mis. 'A.', 'B.') pada Word/naskah bebas,
      // ekstraksi baris-baris opsi yang terletak di akhir teks pertanyaan sebelum tag Kunci
      if (optionMap.size === 0 && kunciSet.size > 0) {
        const promptLines = item.pertanyaanMarkdown
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean);
        if (promptLines.length >= 3) {
          const numOptions = Math.min(5, Math.max(2, promptLines.length - 1));
          const extractedOpts = promptLines.slice(promptLines.length - numOptions);
          item.pertanyaanMarkdown = promptLines.slice(0, promptLines.length - numOptions).join('\n');
          const labels = ['A', 'B', 'C', 'D', 'E'];
          extractedOpts.forEach((txt, idx) => {
            optionMap.set(labels[idx], txt);
          });
        }
      }

      if (item.tipeSoal === 'SHORT_ANSWER') {
        item.kunciIsianSingkat = kunciRaw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      }

      for (const label of ['A', 'B', 'C', 'D', 'E']) {
        if (optionMap.has(label)) {
          const isCorrect = kunciSet.has(label);
          item.opsi.push({
            label,
            teksMarkdown: optionMap.get(label) || '',
            isCorrect,
            scoreWeight: bobotOpsiMap.get(label) || (isCorrect ? item.bobot : 0),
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
      errors: questions.length === 0 ? ['Tidak ditemukan butir soal yang dapat diproses.'] : [],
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

    // Jika tidak ditemukan butir soal dari format tabel, coba ekstrak dari format naskah bebas bernomor di dokumen Word
    if (questions.length === 0) {
      const pMatches = docXml.matchAll(/<w:p[\s\S]*?<\/w:p>/g);
      let fullDocText = '';

      for (const p of pMatches) {
        let pText = '';
        const runs = p[0].matchAll(/<w:r[\s\S]*?<\/w:r>/g);

        for (const r of runs) {
          const rXml = r[0];
          // Cek gambar <a:blip r:embed="rIdX"/>
          const blipMatch = /r:embed="([^"]+)"/.exec(rXml);
          if (blipMatch && rIdToPublicUrl.has(blipMatch[1])) {
            pText += `\n![Gambar](${rIdToPublicUrl.get(blipMatch[1])})\n`;
          }
          // Cek teks <w:t>
          const tMatches = rXml.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g);
          for (const t of tMatches) {
            pText += t[1];
          }
        }
        if (pText.trim()) {
          fullDocText += `${pText.trim()}\n`;
        }
      }

      const flexibleResult = this.parseFlexibleNumberedText(fullDocText, imageFilenameToUrl.size);
      if (flexibleResult.questions.length > 0) {
        return flexibleResult;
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
          ? ['Tidak ditemukan butir soal baik dalam format tabel maupun naskah bernomor pada berkas Word (.docx).']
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
