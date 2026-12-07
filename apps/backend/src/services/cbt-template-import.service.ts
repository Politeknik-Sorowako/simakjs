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
  isDefaultKey?: boolean;
  errors?: string[];
}

export interface ParsedAnswerKeyResult {
  mode: 'numbered' | 'sequential';
  keyed: Record<number, string[]>;
  sequential: string[][];
  totalDetected: number;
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

const VALID_OPTION_LABELS = new Set(['A', 'B', 'C', 'D', 'E']);

export class CbtTemplateImportService {
  private static cbtStorageDir = join(process.cwd(), 'storage', 'cbt-media');
  private static readonly INLINE_MEDIA_MAX_BYTES = 512 * 1024;

  static ensureMediaDir(): string {
    mkdirSync(this.cbtStorageDir, { recursive: true });
    return this.cbtStorageDir;
  }

  /**
   * Deteksi MIME raster aman dari magic bytes dengan fallback ekstensi file.
   * Mengembalikan null untuk format non-raster / berpotensi aktif seperti SVG.
   */
  private static detectSafeImageMime(bytes: Uint8Array, filename: string): string | null {
    if (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    ) {
      return 'image/png';
    }
    if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return 'image/jpeg';
    }
    if (bytes.length >= 4 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
      return 'image/gif';
    }
    if (
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    ) {
      return 'image/webp';
    }
    if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) {
      return 'image/bmp';
    }

    const ext = filename.split('.').pop()?.toLowerCase() || '';
    const extMimeMap: Record<string, string> = {
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      gif: 'image/gif',
      webp: 'image/webp',
      bmp: 'image/bmp',
    };
    return extMimeMap[ext] ?? null;
  }

  /**
   * Encode gambar raster <= 512 KB menjadi Base64 Data URI agar mandiri dan bebas broken image;
   * simpan ke disk lokal hanya untuk berkas media berukuran besar (> 512 KB).
   * Mengembalikan null untuk format non-raster / tidak didukung agar tidak menulis berkas berbahaya ke disk.
   */
  private static async encodeOrStoreMedia(fileData: Uint8Array, originalFilename: string): Promise<string | null> {
    const safeMime = this.detectSafeImageMime(fileData, originalFilename);
    if (!safeMime) {
      return null;
    }
    if (fileData.byteLength <= this.INLINE_MEDIA_MAX_BYTES) {
      return `data:${safeMime};base64,${Buffer.from(fileData).toString('base64')}`;
    }

    const mimeToExt: Record<string, string> = {
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'image/gif': 'gif',
      'image/webp': 'webp',
      'image/bmp': 'bmp',
    };
    const ext = mimeToExt[safeMime] ?? 'png';
    const mediaDir = this.ensureMediaDir();
    const uniqueName = `cbt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const targetPath = join(mediaDir, uniqueName);
    await Bun.write(targetPath, fileData);
    return `/api/cbt/media/${uniqueName}`;
  }

  /**
   * Tetapkan kunci jawaban default 'A' (atau opsi pertama yang tersedia) bila butir pilihan ganda
   * belum memiliki kunci eksplisit.
   */
  private static applyDefaultAnswerKeyIfMissing(item: ParsedQuestionItem): void {
    if (!['SINGLE_CHOICE', 'TRUE_FALSE'].includes(item.tipeSoal) || item.opsi.length < 2) {
      return;
    }
    if (item.opsi.some((o) => o.isCorrect)) {
      if (item.isDefaultKey === undefined) {
        item.isDefaultKey = false;
      }
      return;
    }

    const target = item.opsi.find((o) => o.label === 'A') ?? item.opsi[0];
    target.isCorrect = true;
    target.scoreWeight = item.bobot;
    item.isDefaultKey = true;
  }

  private static normalizeAnswerTokens(rawToken: string): string[] {
    const cleaned = rawToken.trim();
    if (!cleaned) return [];
    const parts =
      cleaned.includes(',') || cleaned.includes('+') || cleaned.includes('&') || cleaned.includes('/')
        ? cleaned.split(/[,+&/]+/).map((p) => p.trim().toUpperCase())
        : cleaned.length === 1
          ? [cleaned.toUpperCase()]
          : cleaned.split('').map((c) => c.toUpperCase());

    const unique: string[] = [];
    for (const label of parts) {
      if (VALID_OPTION_LABELS.has(label) && !unique.includes(label)) {
        unique.push(label);
      }
    }
    return unique;
  }

  /**
   * Parsing teks daftar kunci jawaban dari berbagai format umum:
   * - Bernomor: "1. A", "2) B", "3: C", "4 - D", "1.A 2.B", CSV "1,A", tab "1\tA", multi-kunci "5. A,C"
   * - Berurutan tanpa nomor: "A, B, C, D", "A B C D", "ABCD", atau satu huruf per baris
   */
  static parseAnswerKeyText(rawText: string): ParsedAnswerKeyResult {
    const normalized = rawText
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .map((l) => l.trim())
      .filter(
        (l) =>
          l.length > 0 &&
          !/^(?:#{1,3}\s*)?(?:\*\*|__)?(?:KUNCI\s+JAWABAN(?:\s+PILIHAN\s+GANDA)?|DAFTAR\s+KUNCI(?:\s+JAWABAN)?|ANSWER\s+KEY|KUNCI)(?:\*\*|__)?\s*[:\-]?$/i.test(
            l,
          ) &&
          !/^(?:NO|NOMOR)\s*[,;\t|\s]+\s*(?:KUNCI|JAWABAN|ANSWER)(?:\s*[,;\t|\s]+.*)?$/i.test(l),
      )
      .join('\n');

    if (!normalized.trim()) {
      return { mode: 'numbered', keyed: {}, sequential: [], totalDetected: 0 };
    }

    const numberedRegex =
      /(?:^|[\s,;|(]+)(?:NO\.?\s*|SOAL\s+)?(\d{1,4})\s*(?:[\.\):\-\t,;|\s]+)\s*([A-Ea-e](?:\s*[,+&/]\s*[A-Ea-e](?![A-Za-z0-9]))*|[A-E]{2,5})(?=$|[\s,.;|)])/g;

    const keyed: Record<number, string[]> = {};
    let m: RegExpExecArray | null;
    while ((m = numberedRegex.exec(normalized)) !== null) {
      const qNo = Number.parseInt(m[1], 10);
      const labels = this.normalizeAnswerTokens(m[2]);
      if (qNo > 0 && labels.length > 0) {
        keyed[qNo] = labels;
      }
    }

    const keyedCount = Object.keys(keyed).length;
    if (keyedCount > 0) {
      return {
        mode: 'numbered',
        keyed,
        sequential: [],
        totalDetected: keyedCount,
      };
    }

    // Fallback: deret berurutan tanpa nomor
    const tokens = normalized
      .split(/[\s,;|\t\n]+/)
      .map((t) => t.replace(/^\.+|\.+$/g, '').trim())
      .filter(Boolean);

    if (tokens.length === 0) {
      return { mode: 'sequential', keyed: {}, sequential: [], totalDetected: 0 };
    }

    if (tokens.length === 1 && /^[A-Ea-e]{2,}$/.test(tokens[0]) && !/[+&/,]/.test(tokens[0])) {
      const chars = tokens[0]
        .toUpperCase()
        .split('')
        .filter((c) => VALID_OPTION_LABELS.has(c))
        .map((c) => [c]);
      return {
        mode: 'sequential',
        keyed: {},
        sequential: chars,
        totalDetected: chars.length,
      };
    }

    const sequential: string[][] = [];
    for (const tok of tokens) {
      if (!/^[A-Ea-e](?:[,+&/][A-Ea-e])*$/i.test(tok) && !/^[A-E]{2,5}$/.test(tok)) {
        return { mode: 'sequential', keyed: {}, sequential: [], totalDetected: 0 };
      }
      const labels = this.normalizeAnswerTokens(tok);
      if (labels.length === 0) {
        return { mode: 'sequential', keyed: {}, sequential: [], totalDetected: 0 };
      }
      sequential.push(labels);
    }

    return {
      mode: 'sequential',
      keyed: {},
      sequential,
      totalDetected: sequential.length,
    };
  }

  /**
   * Ekstrak teks kunci jawaban dari berkas terpisah (.txt, .csv, .md, atau .docx).
   */
  static async parseAnswerKeyFile(buffer: ArrayBuffer | Uint8Array, fileName: string): Promise<ParsedAnswerKeyResult> {
    const lower = fileName.toLowerCase();
    if (lower.endsWith('.txt') || lower.endsWith('.csv') || lower.endsWith('.md')) {
      const content = new TextDecoder().decode(buffer);
      return this.parseAnswerKeyText(content);
    }

    if (lower.endsWith('.docx')) {
      const zip = await JSZip.loadAsync(buffer);
      const docFile = zip.file('word/document.xml');
      if (!docFile) {
        throw new Error('Berkas .docx tidak valid: tidak ditemukan word/document.xml');
      }
      const docXml = await docFile.async('string');
      const numberingDefs = await this.parseNumberingDefinitions(zip);
      const listCounters = new Map<string, Map<number, number>>();
      const emptyRelMap = new Map<string, string>();
      const extractedLines: string[] = [];

      const formatParagraphWithList = (pXml: string): string => {
        const pPr = /<w:pPr(?:\s[^>]*)?>([\s\S]*?)<\/w:pPr>/.exec(pXml)?.[1] || '';
        const rawNumId = /<w:numId\s+w:val="([^"]+)"/.exec(pPr)?.[1];
        const numId = rawNumId && rawNumId !== '0' ? rawNumId : undefined;
        const ilvl = Number.parseInt(/<w:ilvl\s+w:val="(\d+)"/.exec(pPr)?.[1] || '0', 10);
        const { text } = this.extractParagraphContent(pXml, emptyRelMap);
        if (!text) return '';

        if (numId) {
          const def = numberingDefs.get(numId)?.get(ilvl) ?? { numFmt: 'decimal', start: 1 };
          if (def.numFmt !== 'bullet' && def.numFmt !== 'none') {
            let levelMap = listCounters.get(numId);
            if (!levelMap) {
              levelMap = new Map<number, number>();
              listCounters.set(numId, levelMap);
            }
            for (const existingLvl of levelMap.keys()) {
              if (existingLvl > ilvl) levelMap.delete(existingLvl);
            }
            const nextVal = levelMap.has(ilvl) ? levelMap.get(ilvl)! + 1 : def.start;
            levelMap.set(ilvl, nextVal);
            const marker = this.formatListMarker(def.numFmt, nextVal);
            if (marker) return `${marker} ${text}`;
          }
        }
        return text;
      };

      const tokens = docXml.matchAll(/<w:tbl(?:\s[^>]*)?>[\s\S]*?<\/w:tbl>|<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g);
      for (const tok of tokens) {
        const chunk = tok[0];
        if (chunk.startsWith('<w:tbl')) {
          for (const row of chunk.matchAll(/<w:tr(?:\s[^>]*)?>[\s\S]*?<\/w:tr>/g)) {
            const cellTexts: string[] = [];
            for (const cell of row[0].matchAll(/<w:tc(?:\s[^>]*)?>[\s\S]*?<\/w:tc>/g)) {
              const pTexts: string[] = [];
              for (const p of cell[0].matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)) {
                const line = formatParagraphWithList(p[0]);
                if (line) pTexts.push(line);
              }
              cellTexts.push(pTexts.join(' ').trim());
            }
            const rowLine = cellTexts.filter(Boolean).join('\t');
            if (rowLine) extractedLines.push(rowLine);
          }
        } else {
          const line = formatParagraphWithList(chunk);
          if (line) extractedLines.push(line);
        }
      }

      return this.parseAnswerKeyText(extractedLines.join('\n'));
    }

    throw new Error('Format berkas kunci tidak didukung. Gunakan .txt, .csv, atau .docx');
  }

  /**
   * Pisahkan blok rekap KUNCI JAWABAN di bagian akhir naskah soal bila tersedia.
   */
  private static extractTrailingAnswerKeyBlock(normalizedText: string): {
    bodyText: string;
    extractedKeys: ParsedAnswerKeyResult | null;
  } {
    const headingRegex =
      /(?:^|\n)\s*(?:\*\*|__)?(?:#{1,3}\s*)?(?:KUNCI\s+JAWABAN(?:\s+PILIHAN\s+GANDA)?|DAFTAR\s+KUNCI(?:\s+JAWABAN)?|ANSWER\s+KEY)(?:\*\*|__)?\s*[:\-]?\s*(?=\n|$)/gi;

    let lastMatch: RegExpExecArray | null = null;
    let m: RegExpExecArray | null;
    while ((m = headingRegex.exec(normalizedText)) !== null) {
      lastMatch = m;
    }

    if (!lastMatch) {
      return { bodyText: normalizedText, extractedKeys: null };
    }

    const bodyText = normalizedText.slice(0, lastMatch.index).trim();
    const keySectionText = normalizedText.slice(lastMatch.index + lastMatch[0].length).trim();

    if (!bodyText || !keySectionText || /^\s*[a-dA-D][\.\)]\s+\S/m.test(keySectionText)) {
      return { bodyText: normalizedText, extractedKeys: null };
    }

    const parsedKeys = this.parseAnswerKeyText(keySectionText);
    if (parsedKeys.totalDetected === 0) {
      return { bodyText: normalizedText, extractedKeys: null };
    }

    return { bodyText, extractedKeys: parsedKeys };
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

    // 1. Ekstrak gambar lokal (encode Data URI <= 512 KB, simpan ke disk jika lebih besar)
    const imageMap = new Map<string, string>();
    let mediaCount = 0;
    for (const [relativePath, file] of Object.entries(zip.files)) {
      if (!file.dir && relativePath.startsWith('images/')) {
        const fileData = await file.async('uint8array');
        const filename = relativePath.split('/').pop() || 'media.png';
        const publicUrl = await this.encodeOrStoreMedia(fileData, filename);
        if (!publicUrl) continue;
        imageMap.set(`./${relativePath}`, publicUrl);
        imageMap.set(relativePath, publicUrl);
        imageMap.set(filename, publicUrl);
        mediaCount++;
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
        mediaExtractedCount: mediaCount,
        errors: ['Tidak ditemukan berkas soal (*.md atau *.txt) di dalam arsip ZIP.'],
      };
    }

    // Ganti referensi path gambar
    for (const [oldPath, newUrl] of imageMap.entries()) {
      mdContent = mdContent.replaceAll(oldPath, newUrl);
    }

    return this.parseMarkdownString(mdContent, mediaCount);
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
      this.applyDefaultAnswerKeyIfMissing(item);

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
    const normalizedRaw = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const { bodyText: normalized, extractedKeys } = this.extractTrailingAnswerKeyBlock(normalizedRaw);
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

    let sequentialChoiceIdx = 0;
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
          if (!effectiveLine) continue;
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

      // Terapkan blok rekap KUNCI JAWABAN di akhir dokumen bila butir belum memiliki kunci eksplisit
      const isChoiceKind = ['SINGLE_CHOICE', 'WEIGHTED_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE'].includes(
        item.tipeSoal,
      );
      if (kunciSet.size === 0 && extractedKeys && isChoiceKind) {
        const matchedLabels =
          extractedKeys.mode === 'numbered'
            ? (extractedKeys.keyed[item.no ?? i + 1] ?? extractedKeys.keyed[i + 1])
            : extractedKeys.sequential[sequentialChoiceIdx];
        if (matchedLabels && matchedLabels.length > 0) {
          for (const lbl of matchedLabels) {
            kunciSet.add(lbl);
          }
          item.isDefaultKey = false;
        }
      }
      if (isChoiceKind) {
        sequentialChoiceIdx++;
      }

      // Bila opsi jawaban tidak memiliki prefix huruf (mis. 'A.', 'B.') pada Word/naskah bebas,
      // ekstraksi baris-baris opsi yang terletak di akhir teks pertanyaan sebelum tag Kunci.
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

      // Validasi opsi duplikat (teks kosong/gambar sering identik dan sah).
      const seenOptionTexts = new Set<string>();
      for (const opt of item.opsi) {
        const normalized = opt.teksMarkdown.trim().toLowerCase().replace(/\s+/g, ' ');
        if (!normalized || normalized.includes('![')) continue;
        if (seenOptionTexts.has(normalized)) {
          item.errors?.push(`Teks opsi ${opt.label} duplikat dengan opsi lain.`);
        }
        seenOptionTexts.add(normalized);
      }

      // Validasi Butir Soal
      if (!item.pertanyaanMarkdown) {
        item.errors?.push('Pertanyaan tidak boleh kosong.');
      }
      if (['SINGLE_CHOICE', 'WEIGHTED_CHOICE', 'MULTIPLE_CHOICE'].includes(item.tipeSoal) && item.opsi.length < 2) {
        item.errors?.push('Pilihan ganda minimal memiliki 2 opsi jawaban.');
      }
      this.applyDefaultAnswerKeyIfMissing(item);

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

    // 1. Ekstrak gambar dari word/media/* (encode Data URI <= 512 KB, simpan ke disk jika lebih besar)
    const rIdToPublicUrl = new Map<string, string>();
    const relsFile = zip.file('word/_rels/document.xml.rels');
    const imageFilenameToUrl = new Map<string, string>();

    for (const [path, file] of Object.entries(zip.files)) {
      if (!file.dir && path.startsWith('word/media/')) {
        const fileData = await file.async('uint8array');
        const originalFilename = path.split('/').pop() || 'image.png';
        const publicUrl = await this.encodeOrStoreMedia(fileData, originalFilename);
        if (!publicUrl) continue;
        imageFilenameToUrl.set(originalFilename, publicUrl);
      }
    }

    // 2. Petakan relationship ID rId ke URL gambar (tidak bergantung pada urutan atribut Id & Target)
    if (relsFile) {
      const relsXml = await relsFile.async('string');
      const relMatches = relsXml.matchAll(/<Relationship\s+([^>]+?)\/?>/g);
      for (const m of relMatches) {
        const attrs = m[1];
        const rId = /\bId="([^"]+)"/.exec(attrs)?.[1];
        const target = /\bTarget="([^"]+)"/.exec(attrs)?.[1];
        const fname = target?.split('/').pop();
        if (rId && fname && imageFilenameToUrl.has(fname)) {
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
        this.applyDefaultAnswerKeyIfMissing(item);

        questions.push(item);
      }
    }

    // Jika tidak ditemukan butir soal dari format tabel, coba ekstrak dari format naskah bebas bernomor di dokumen Word
    if (questions.length === 0) {
      const numberingDefs = await this.parseNumberingDefinitions(zip);
      const listCounters = new Map<string, Map<number, number>>();
      const pMatches = docXml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g);

      const docLines: string[] = [];
      let currentOptions: Array<{ label: string; isStyled: boolean }> = [];
      let currentHasExplicitKey = false;

      const flushQuestionKeyIfStyled = () => {
        if (!currentHasExplicitKey && currentOptions.length >= 2) {
          const styledOptions = currentOptions.filter((opt) => opt.isStyled);
          if (styledOptions.length === 1) {
            docLines.push(`#Kunci: ${styledOptions[0].label}`);
          }
        }
        currentOptions = [];
        currentHasExplicitKey = false;
      };

      for (const p of pMatches) {
        const pXml = p[0];
        const pPr = /<w:pPr(?:\s[^>]*)?>([\s\S]*?)<\/w:pPr>/.exec(pXml)?.[1] || '';
        const rawNumId = /<w:numId\s+w:val="([^"]+)"/.exec(pPr)?.[1];
        const numId = rawNumId && rawNumId !== '0' ? rawNumId : undefined;
        const ilvl = Number.parseInt(/<w:ilvl\s+w:val="(\d+)"/.exec(pPr)?.[1] || '0', 10);

        const { text, images, isStyled } = this.extractParagraphContent(pXml, rIdToPublicUrl);
        if (!text && images.length === 0) continue;

        if (/^#?(?:KUNCI|KUNCI_ISIAN|ANSWER)\s*[:=]/im.test(text)) {
          currentHasExplicitKey = true;
        }

        const paragraphLines = [...images, ...(text ? [text] : [])];

        if (numId) {
          const def = numberingDefs.get(numId)?.get(ilvl) ?? {
            numFmt: ilvl === 0 ? 'decimal' : 'lowerLetter',
            start: 1,
          };

          if (def.numFmt !== 'bullet' && def.numFmt !== 'none') {
            let levelMap = listCounters.get(numId);
            if (!levelMap) {
              levelMap = new Map<number, number>();
              listCounters.set(numId, levelMap);
            }
            for (const existingLvl of levelMap.keys()) {
              if (existingLvl > ilvl) {
                levelMap.delete(existingLvl);
              }
            }
            const nextVal = levelMap.has(ilvl) ? levelMap.get(ilvl)! + 1 : def.start;
            levelMap.set(ilvl, nextVal);

            const marker = this.formatListMarker(def.numFmt, nextVal);
            if (marker) {
              if (ilvl === 0) {
                flushQuestionKeyIfStyled();
              } else if (ilvl === 1 && (def.numFmt === 'lowerLetter' || def.numFmt === 'upperLetter')) {
                currentOptions.push({
                  label: marker.replace('.', '').toUpperCase(),
                  isStyled,
                });
              }
              paragraphLines[0] = `${marker} ${paragraphLines[0]}`;
            }
          }
        }

        docLines.push(...paragraphLines);
      }

      flushQuestionKeyIfStyled();

      const fullDocText = docLines.join('\n');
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
   * Decode entitas XML standar dan numerik pada teks OOXML
   */
  private static decodeXmlEntities(text: string): string {
    return text
      .replace(/&#x([0-9a-fA-F]+);/g, (match, hex) => {
        const cp = Number.parseInt(hex, 16);
        return Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : match;
      })
      .replace(/&#(\d+);/g, (match, dec) => {
        const cp = Number.parseInt(dec, 10);
        return Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : match;
      })
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&');
  }

  /**
   * Parsing definisi numbering multilevel dari word/numbering.xml
   */
  private static async parseNumberingDefinitions(
    zip: JSZip,
  ): Promise<Map<string, Map<number, { numFmt: string; start: number }>>> {
    const result = new Map<string, Map<number, { numFmt: string; start: number }>>();
    const numFile = zip.file('word/numbering.xml');
    if (!numFile) return result;

    const numXml = await numFile.async('string');
    const abstractDefs = new Map<string, Map<number, { numFmt: string; start: number }>>();

    const abstractMatches = numXml.matchAll(/<w:abstractNum\b([^>]*)>([\s\S]*?)<\/w:abstractNum>/g);
    for (const am of abstractMatches) {
      const abstractId = /\bw:abstractNumId="([^"]+)"/.exec(am[1])?.[1];
      if (!abstractId) continue;

      const levels = new Map<number, { numFmt: string; start: number }>();
      const lvlMatches = am[2].matchAll(/<w:lvl\b([^>]*)>([\s\S]*?)<\/w:lvl>/g);
      for (const lm of lvlMatches) {
        const ilvlStr = /\bw:ilvl="(\d+)"/.exec(lm[1])?.[1];
        if (!ilvlStr) continue;
        const ilvl = Number.parseInt(ilvlStr, 10);
        const numFmt = /<w:numFmt\s+w:val="([^"]+)"/.exec(lm[2])?.[1] || 'decimal';
        const start = Number.parseInt(/<w:start\s+w:val="(\d+)"/.exec(lm[2])?.[1] || '1', 10);
        levels.set(ilvl, { numFmt, start });
      }
      abstractDefs.set(abstractId, levels);
    }

    const numMatches = numXml.matchAll(/<w:num\b([^>]*)>([\s\S]*?)<\/w:num>/g);
    for (const nm of numMatches) {
      const numId = /\bw:numId="([^"]+)"/.exec(nm[1])?.[1];
      const abstractId = /<w:abstractNumId\s+w:val="([^"]+)"/.exec(nm[2])?.[1];
      if (!numId || !abstractId) continue;

      const baseLevels = abstractDefs.get(abstractId);
      const clonedLevels = new Map<number, { numFmt: string; start: number }>();
      if (baseLevels) {
        for (const [lvl, cfg] of baseLevels.entries()) {
          clonedLevels.set(lvl, { ...cfg });
        }
      }

      const overrideMatches = nm[2].matchAll(/<w:lvlOverride\b([^>]*)>([\s\S]*?)<\/w:lvlOverride>/g);
      for (const om of overrideMatches) {
        const ilvlStr = /\bw:ilvl="(\d+)"/.exec(om[1])?.[1];
        if (!ilvlStr) continue;
        const ilvl = Number.parseInt(ilvlStr, 10);
        const startOverride = /<w:startOverride\s+w:val="(\d+)"/.exec(om[2])?.[1];
        if (startOverride) {
          const existing = clonedLevels.get(ilvl) ?? { numFmt: ilvl === 0 ? 'decimal' : 'lowerLetter', start: 1 };
          clonedLevels.set(ilvl, {
            ...existing,
            start: Number.parseInt(startOverride, 10),
          });
        }
      }

      result.set(numId, clonedLevels);
    }

    return result;
  }

  private static toRoman(value: number): string {
    if (value <= 0) return String(value);
    const numerals: Array<[number, string]> = [
      [1000, 'M'],
      [900, 'CM'],
      [500, 'D'],
      [400, 'CD'],
      [100, 'C'],
      [90, 'XC'],
      [50, 'L'],
      [40, 'XL'],
      [10, 'X'],
      [9, 'IX'],
      [5, 'V'],
      [4, 'IV'],
      [1, 'I'],
    ];
    let remaining = value;
    let out = '';
    for (const [num, sym] of numerals) {
      while (remaining >= num) {
        out += sym;
        remaining -= num;
      }
    }
    return out;
  }

  private static formatListMarker(numFmt: string, value: number): string {
    if (numFmt === 'bullet' || numFmt === 'none') return '';
    if (numFmt === 'lowerLetter') {
      return `${String.fromCharCode(96 + (((value - 1) % 26) + 1))}.`;
    }
    if (numFmt === 'upperLetter') {
      return `${String.fromCharCode(64 + (((value - 1) % 26) + 1))}.`;
    }
    if (numFmt === 'lowerRoman') {
      return `${this.toRoman(value).toLowerCase()}.`;
    }
    if (numFmt === 'upperRoman') {
      return `${this.toRoman(value)}.`;
    }
    return `${value}.`;
  }

  /**
   * Ekstrak teks bersih, gambar (bebas duplikat mc:Fallback), serta info styling dari satu tag <w:p>
   */
  private static extractParagraphContent(
    pXml: string,
    rIdMap: Map<string, string>,
  ): { text: string; images: string[]; isStyled: boolean } {
    const cleanedPXml = pXml
      .replace(/<w:pPr(?:\s[^>]*)?>[\s\S]*?<\/w:pPr>/g, '')
      .replace(/<mc:Fallback(?:\s[^>]*)?>[\s\S]*?<\/mc:Fallback>/g, '');

    let rawText = '';
    const images: string[] = [];
    let hasTextRun = false;
    let allTextRunsStyled = true;

    const runs = cleanedPXml.matchAll(/<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g);
    for (const r of runs) {
      const rXml = r[0];
      const rPr = /<w:rPr(?:\s[^>]*)?>([\s\S]*?)<\/w:rPr>/.exec(rXml)?.[1] || '';

      const hasHighlight = /<w:highlight\b(?![^>]*w:val="none")/i.test(rPr);
      const hasUnderline = /<w:u\b[^>]*w:val="(?!none)[^"]+"/i.test(rPr) || /<w:u\s*\/>/i.test(rPr);
      const hasBold = /<w:b(?:\s+w:val="(?:true|1)")?\s*\/?>/i.test(rPr) && !/<w:b\s+w:val="(?:false|0)"/i.test(rPr);
      const isRunStyled = hasHighlight || hasUnderline || hasBold;

      // Ekstrak gambar DrawingML (<a:blip r:embed="..."/>), fallback ke VML (<v:imagedata r:id="..."/>) bila belum ada
      let runHasEmbed = false;
      const blipMatches = rXml.matchAll(/\br:embed="([^"]+)"/g);
      for (const bm of blipMatches) {
        runHasEmbed = true;
        if (rIdMap.has(bm[1])) {
          images.push(`![Gambar](${rIdMap.get(bm[1])})`);
        }
      }
      if (!runHasEmbed) {
        const vmlMatches = rXml.matchAll(/<v:imagedata\b[^>]*\br:id="([^"]+)"/g);
        for (const vm of vmlMatches) {
          if (rIdMap.has(vm[1])) {
            images.push(`![Gambar](${rIdMap.get(vm[1])})`);
          }
        }
      }

      // Ekstrak teks dari <w:t> dengan batas tag yang tepat agar <w:tab/> tidak tertangkap
      let runText = '';
      const tokenMatches = rXml.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:br(?:\s[^>]*)?\/>/g);
      for (const tm of tokenMatches) {
        if (tm[0].startsWith('<w:br')) {
          runText += '\n';
        } else {
          runText += this.decodeXmlEntities(tm[1]);
        }
      }

      if (runText) {
        rawText += runText;
        if (runText.trim().length > 0) {
          hasTextRun = true;
          if (!isRunStyled) {
            allTextRunsStyled = false;
          }
        }
      }
    }

    const cleanText = rawText.trim();
    return {
      text: cleanText,
      images,
      isStyled: cleanText.length > 0 && hasTextRun && allTextRunsStyled,
    };
  }

  /**
   * Helper ekstraksi teks & gambar dari tag cell table Word <w:tc>
   */
  private static extractTextAndMediaFromTc(tcXml: string, rIdMap: Map<string, string>): string {
    const lines: string[] = [];
    const pMatches = tcXml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g);

    for (const p of pMatches) {
      const { text, images } = this.extractParagraphContent(p[0], rIdMap);
      lines.push(...images);
      if (text) {
        lines.push(text);
      }
    }

    return lines.join('\n').trim();
  }
}
