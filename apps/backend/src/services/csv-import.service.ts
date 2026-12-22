import { and, eq, inArray, sql } from 'drizzle-orm';
import {
  dosen,
  dosenPengajarKelas,
  kategoriKegiatanSkpi,
  kegiatanMahasiswaSkpi,
  kelasKuliah,
  ketidakhadiranMahasiswa,
  kompensasiBayar,
  kompensasiManual,
  konversiNilai,
  krs,
  kurikulumMataKuliah,
  mahasiswa,
  mataKuliah,
  pasalPelanggaran,
  pelanggaran,
  periodeAkademik,
  programStudi,
  users,
} from '../models/schema';
import { isCutiGlobal } from '../utils/cuti-guard';
import { db } from '../utils/db';
import { parseNamaGelar } from '../utils/nama-gelar';
import { formatPeriodeName, isPeriodeStarted } from '../utils/periode-akademik';
import { JENIS_FULL_DAY, JENIS_KOMPEN, type JenisKompen } from './kompensasi-manual.service';
import { PelanggaranService, resolvePeriodeIdFromTanggal } from './pelanggaran.service';
import { isValidCalendarDate, PresensiService } from './presensi.service';
import { SystemParameterService } from './system-parameter.service';
import { YudisiumService } from './yudisium.service';

export interface ImportResult {
  successCount: number;
  skippedCount: number;
  errors: { line: number; error: string }[];
}

// Normalisasi kode singkatan / nama status kompensasi pada impor CSV.
// Mendukung huruf singkatan A/S/I/R/T maupun nama lengkap.
const STATUS_KOMPEN_MAP: Record<string, string> = {
  a: 'alpa',
  alpa: 'alpa',
  s: 'sakit',
  sakit: 'sakit',
  i: 'izin',
  izin: 'izin',
  r: 'rusak',
  rusak: 'rusak',
  t: 'terlambat',
  telat: 'terlambat',
  terlambat: 'terlambat',
};

export class CsvImportService {
  private static detectDelimiter(text: string): string {
    const clean = text.replace(/^\uFEFF/, '');
    const firstLine = clean.split(/\r?\n/).find((line) => line.trim().length > 0) || '';
    let inQuotes = false;
    let commas = 0;
    let semicolons = 0;
    let tabs = 0;

    for (let i = 0; i < firstLine.length; i++) {
      const char = firstLine[i];
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (!inQuotes) {
        if (char === ',') commas++;
        else if (char === ';') semicolons++;
        else if (char === '\t') tabs++;
      }
    }

    if (tabs > commas && tabs > semicolons) return '\t';
    if (semicolons > commas) return ';';
    return ',';
  }

  private static parseCsvLines(csvText: string, customDelimiter?: string): string[][] {
    const cleanText = csvText.replace(/^\uFEFF/, '');
    const delimiter = customDelimiter || this.detectDelimiter(cleanText);
    const lines: string[][] = [];
    let row: string[] = [];
    let inQuotes = false;
    let currentToken = '';

    for (let i = 0; i < cleanText.length; i++) {
      const char = cleanText[i];
      const nextChar = cleanText[i + 1];

      if (char === '"') {
        if (inQuotes && nextChar === '"') {
          currentToken += '"';
          i++; // Skip next quote
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === delimiter && !inQuotes) {
        row.push(currentToken.trim());
        currentToken = '';
      } else if ((char === '\r' || char === '\n') && !inQuotes) {
        if (char === '\r' && nextChar === '\n') {
          i++; // Skip \n
        }
        row.push(currentToken.trim());
        if (row.length > 0 && row.some((cell) => cell !== '')) {
          lines.push(row);
        }
        row = [];
        currentToken = '';
      } else {
        currentToken += char;
      }
    }
    if (currentToken || row.length > 0) {
      row.push(currentToken.trim());
      if (row.some((cell) => cell !== '')) {
        lines.push(row);
      }
    }
    return lines;
  }

  static async importMahasiswa(csvText: string, mode: string = 'skip'): Promise<ImportResult> {
    const rows = this.parseCsvLines(csvText);
    if (rows.length <= 1) {
      return {
        successCount: 0,
        skippedCount: 0,
        errors: [{ line: 1, error: 'CSV file is empty or only has headers' }],
      };
    }

    const headers = rows[0].map((h) => h.toLowerCase());
    const result: ImportResult = { successCount: 0, skippedCount: 0, errors: [] };
    // biome-ignore lint/suspicious/noExplicitAny: Drizzle dynamic insert type
    const batchData: any[] = [];

    // Caching prodi
    const prodis = await db.select().from(programStudi);
    const prodiMap = new Map(prodis.map((p) => [p.kode.toLowerCase(), p.id]));

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (row.length < headers.length) continue;

      // biome-ignore lint/suspicious/noExplicitAny: CSV record dynamic keys
      const record: any = {};
      headers.forEach((header, idx) => {
        record[header] = row[idx];
      });

      const lineNum = i + 1;

      // Validasi field wajib
      if (!record.nim || !record.nama || !record.email) {
        result.errors.push({ line: lineNum, error: 'Kolom NIM, Nama, dan Email wajib diisi.' });
        continue;
      }

      const prodiKode = record.programstudikode || '';
      const prodiId = prodiMap.get(prodiKode.toLowerCase());
      if (!prodiId) {
        result.errors.push({ line: lineNum, error: `Program Studi dengan kode "${prodiKode}" tidak ditemukan.` });
        continue;
      }

      // Parse agama (integer ID or text string)
      let parsedIdAgama: number | null = null;
      if (record.idagama) {
        const strAgama = String(record.idagama).trim().toLowerCase();
        if (!isNaN(parseInt(strAgama))) {
          parsedIdAgama = parseInt(strAgama);
        } else if (strAgama.includes('islam')) {
          parsedIdAgama = 1;
        } else if (strAgama.includes('protestan') || strAgama.includes('kristen')) {
          parsedIdAgama = 2;
        } else if (strAgama.includes('katolik')) {
          parsedIdAgama = 3;
        } else if (strAgama.includes('hindu')) {
          parsedIdAgama = 4;
        } else if (strAgama.includes('buddha') || strAgama.includes('budha')) {
          parsedIdAgama = 5;
        } else if (strAgama.includes('khonghucu') || strAgama.includes('konghucu')) {
          parsedIdAgama = 6;
        }
      }

      const rawStatus = (record.status || 'aktif').trim().toLowerCase();
      const validStatus = ['aktif', 'cuti', 'lulus', 'drop_out'].includes(rawStatus) ? rawStatus : 'aktif';

      let kwg = record.kewarganegaraan ? String(record.kewarganegaraan).trim() : 'ID';
      if (kwg.toLowerCase() === 'indonesia') {
        kwg = 'ID';
      } else if (kwg.length > 5) {
        kwg = kwg.substring(0, 5).toUpperCase();
      }

      batchData.push({
        line: lineNum,
        data: {
          nim: record.nim,
          nama: record.nama,
          email: record.email,
          programStudiId: prodiId,
          status: validStatus,
          namaIbuKandung: record.namaibukandung || null,
          nik: record.nik || null,
          jenisKelamin:
            String(record.jeniskelamin || '')
              .trim()
              .toUpperCase() === 'P'
              ? 'P'
              : 'L',
          tanggalLahir: record.tanggallahir || null,
          tempatLahir: record.tempatlahir || null,
          idAgama: parsedIdAgama,
          jalan: record.jalan || null,
          rt: record.rt || null,
          rw: record.rw || null,
          kodePos: record.kodepos || null,
          kewarganegaraan: kwg,
        },
      });
    }

    if (batchData.length > 0) {
      const formatErrorMsg = (err: unknown, nim: string): string => {
        const raw = err instanceof Error ? `${err.message} ${(err as { cause?: unknown }).cause || ''}` : String(err);
        if (
          raw.includes('mahasiswa_nim_unique') ||
          (raw.includes('duplicate key value violates unique constraint') && raw.includes('nim'))
        ) {
          return `NIM "${nim}" sudah terdaftar di sistem.`;
        }
        if (
          raw.includes('mahasiswa_email_unique') ||
          (raw.includes('duplicate key value violates unique constraint') && raw.includes('email'))
        ) {
          return `Email pada NIM "${nim}" sudah digunakan oleh mahasiswa lain.`;
        }
        if (
          raw.includes('mahasiswa_nik_unique') ||
          (raw.includes('duplicate key value violates unique constraint') && raw.includes('nik'))
        ) {
          return `NIK pada NIM "${nim}" sudah terdaftar di sistem.`;
        }
        if (raw.includes('violates foreign key constraint')) {
          return `Referensi Program Studi/Dosen PA untuk NIM "${nim}" tidak valid.`;
        }
        return `Gagal menyimpan data NIM "${nim}". Silakan periksa kembali format kolom data.`;
      };

      for (const item of batchData) {
        try {
          if (mode === 'update') {
            await db
              .insert(mahasiswa)
              .values(item.data)
              .onConflictDoUpdate({
                target: mahasiswa.nim,
                set: {
                  nama: item.data.nama,
                  email: item.data.email,
                  programStudiId: item.data.programStudiId,
                  status: item.data.status,
                  namaIbuKandung: item.data.namaIbuKandung,
                  nik: item.data.nik,
                  jenisKelamin: item.data.jenisKelamin,
                  tanggalLahir: item.data.tanggalLahir,
                  tempatLahir: item.data.tempatLahir,
                  idAgama: item.data.idAgama,
                  jalan: item.data.jalan,
                  rt: item.data.rt,
                  rw: item.data.rw,
                  kodePos: item.data.kodePos,
                  kewarganegaraan: item.data.kewarganegaraan,
                },
              });
          } else {
            await db.insert(mahasiswa).values(item.data).onConflictDoNothing({ target: mahasiswa.nim });
          }
          result.successCount++;
        } catch (err: unknown) {
          result.errors.push({
            line: item.line,
            error: formatErrorMsg(err, item.data.nim),
          });
        }
      }
    }

    return result;
  }

  static async importDosen(csvText: string, mode: string = 'skip'): Promise<ImportResult> {
    const rows = this.parseCsvLines(csvText);
    if (rows.length <= 1) {
      return {
        successCount: 0,
        skippedCount: 0,
        errors: [{ line: 1, error: 'CSV file is empty or only has headers' }],
      };
    }

    const headers = rows[0].map((h) => h.toLowerCase());
    const result: ImportResult = { successCount: 0, skippedCount: 0, errors: [] };
    // biome-ignore lint/suspicious/noExplicitAny: Drizzle dynamic insert type
    const batchData: any[] = [];

    const prodis = await db.select().from(programStudi);
    const prodiMap = new Map(prodis.map((p) => [p.kode.toLowerCase(), p.id]));

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (row.length < headers.length) continue;

      // biome-ignore lint/suspicious/noExplicitAny: CSV record dynamic keys
      const record: any = {};
      headers.forEach((header, idx) => {
        record[header] = row[idx];
      });

      const lineNum = i + 1;

      if (!record.nip || !record.nama || !record.email) {
        result.errors.push({ line: lineNum, error: 'Kolom NIP, Nama, dan Email wajib diisi.' });
        continue;
      }

      const prodiKode = record.programstudikode || '';
      const prodiId = prodiMap.get(prodiKode.toLowerCase());

      let cleanNama = record.nama?.trim() ?? '';
      let gelarDepan = (record.gelar_depan || record.gelardepan || record['gelar depan'] || '').trim() || null;
      let gelarBelakang =
        (record.gelar_belakang || record.gelarbelakang || record['gelar belakang'] || '').trim() || null;

      if (!gelarDepan && !gelarBelakang && cleanNama) {
        const parsed = parseNamaGelar(cleanNama);
        if (parsed.gelarDepan || parsed.gelarBelakang) {
          gelarDepan = parsed.gelarDepan;
          cleanNama = parsed.nama;
          gelarBelakang = parsed.gelarBelakang;
        }
      }

      batchData.push({
        nip: record.nip,
        gelarDepan,
        nama: cleanNama,
        gelarBelakang,
        email: record.email,
        programStudiId: prodiId || null,
        nidn: record.nidn || null,
        nuptk: record.nuptk || null,
        pohonIlmu: record.pohonilmu || record.pohon_ilmu || record['pohon ilmu'] || null,
        cabangIlmu: record.cabangilmu || record.cabang_ilmu || record['cabang ilmu'] || null,
        nik: record.nik || null,
        jenisKelamin: record.jeniskelamin === 'P' ? 'P' : 'L',
        tanggalLahir: record.tanggallahir || null,
        tempatLahir: record.tempatlahir || null,
        idAgama: record.idagama && !isNaN(parseInt(record.idagama)) ? parseInt(record.idagama) : null,
      });
    }

    if (batchData.length > 0) {
      if (mode === 'update') {
        for (const item of batchData) {
          try {
            await db
              .insert(dosen)
              .values(item)
              .onConflictDoUpdate({
                target: dosen.nip,
                set: {
                  gelarDepan: item.gelarDepan,
                  nama: item.nama,
                  gelarBelakang: item.gelarBelakang,
                  email: item.email,
                  programStudiId: item.programStudiId,
                  nidn: item.nidn,
                  nuptk: item.nuptk,
                  pohonIlmu: item.pohonIlmu,
                  cabangIlmu: item.cabangIlmu,
                  nik: item.nik,
                  jenisKelamin: item.jenisKelamin,
                  tanggalLahir: item.tanggalLahir,
                  tempatLahir: item.tempatLahir,
                  idAgama: item.idAgama,
                },
              });
            result.successCount++;
          } catch (err: unknown) {
            result.errors.push({
              line: 0,
              error: `Gagal menyimpan data Dosen NIP ${item.nip}: ${err instanceof Error ? err.message : 'Unknown error'}`,
            });
          }
        }
      } else {
        try {
          await db.insert(dosen).values(batchData).onConflictDoNothing({ target: dosen.nip });
          result.successCount = batchData.length;
        } catch (err: unknown) {
          result.errors.push({
            line: 0,
            error: `Gagal menyimpan data batch: ${err instanceof Error ? err.message : 'Unknown error'}`,
          });
        }
      }
    }

    return result;
  }

  static async importMataKuliah(csvText: string, mode: string = 'skip'): Promise<ImportResult> {
    const rows = this.parseCsvLines(csvText);
    if (rows.length <= 1) {
      return { successCount: 0, skippedCount: 0, errors: [{ line: 1, error: 'CSV is empty' }] };
    }

    const headers = rows[0].map((h) => h.toLowerCase());
    const result: ImportResult = { successCount: 0, skippedCount: 0, errors: [] };
    // biome-ignore lint/suspicious/noExplicitAny: Drizzle dynamic insert type
    const batchData: any[] = [];

    const prodis = await db.select().from(programStudi);
    const prodiMap = new Map(prodis.map((p) => [p.kode.toLowerCase(), p.id]));

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (row.length < headers.length) continue;

      // biome-ignore lint/suspicious/noExplicitAny: CSV record dynamic keys
      const record: any = {};
      headers.forEach((header, idx) => {
        record[header] = row[idx];
      });

      const lineNum = i + 1;

      if (!record.kode || !record.nama || !record.skstotal) {
        result.errors.push({ line: lineNum, error: 'Kolom Kode, Nama, dan SKS Total wajib diisi.' });
        continue;
      }

      const prodiKode = record.programstudikode || '';
      const prodiId = prodiMap.get(prodiKode.toLowerCase());

      const parseSks = (val: string) => {
        const parsed = parseInt(val);
        return isNaN(parsed) ? 0 : parsed;
      };

      batchData.push({
        kode: record.kode,
        nama: record.nama,
        sksTotal: parseSks(record.skstotal),
        sksTatapMuka: record.skstatapmuka ? parseSks(record.skstatapmuka) : 0,
        sksPraktek: record.skspraktek ? parseSks(record.skspraktek) : 0,
        sksPraktekLapangan: record.sksprakteklapangan ? parseSks(record.sksprakteklapangan) : 0,
        sksSimulasi: record.skssimulasi ? parseSks(record.skssimulasi) : 0,
      });
    }

    if (batchData.length > 0) {
      if (mode === 'update') {
        for (const item of batchData) {
          try {
            await db
              .insert(mataKuliah)
              .values(item)
              .onConflictDoUpdate({
                target: mataKuliah.kode,
                set: {
                  nama: item.nama,
                  sksTotal: item.sksTotal,
                  sksTatapMuka: item.sksTatapMuka,
                  sksPraktek: item.sksPraktek,
                  sksPraktekLapangan: item.sksPraktekLapangan,
                  sksSimulasi: item.sksSimulasi,
                },
              });
            result.successCount++;
          } catch (err: unknown) {
            result.errors.push({
              line: 0,
              error: `Gagal menyimpan data Mata Kuliah Kode ${item.kode}: ${err instanceof Error ? err.message : 'Unknown error'}`,
            });
          }
        }
      } else {
        try {
          await db.insert(mataKuliah).values(batchData).onConflictDoNothing({ target: mataKuliah.kode });
          result.successCount = batchData.length;
        } catch (err: unknown) {
          result.errors.push({
            line: 0,
            error: `Gagal menyimpan data batch: ${err instanceof Error ? err.message : 'Unknown error'}`,
          });
        }
      }
    }

    return result;
  }

  static async importProgramStudi(csvText: string, mode: string = 'skip'): Promise<ImportResult> {
    const rows = this.parseCsvLines(csvText);
    if (rows.length <= 1) {
      return { successCount: 0, skippedCount: 0, errors: [{ line: 1, error: 'CSV is empty' }] };
    }

    const headers = rows[0].map((h) => h.toLowerCase());
    const result: ImportResult = { successCount: 0, skippedCount: 0, errors: [] };
    // biome-ignore lint/suspicious/noExplicitAny: Drizzle dynamic insert type
    const batchData: any[] = [];

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (row.length < headers.length) continue;

      // biome-ignore lint/suspicious/noExplicitAny: CSV record dynamic keys
      const record: any = {};
      headers.forEach((header, idx) => {
        record[header] = row[idx];
      });

      const lineNum = i + 1;

      if (!record.kode || !record.nama || !record.jenjang) {
        result.errors.push({ line: lineNum, error: 'Kolom Kode, Nama, dan Jenjang wajib diisi.' });
        continue;
      }

      batchData.push({
        kode: record.kode,
        nama: record.nama,
        jenjang: record.jenjang,
      });
    }

    if (batchData.length > 0) {
      if (mode === 'update') {
        for (const item of batchData) {
          try {
            await db
              .insert(programStudi)
              .values(item)
              .onConflictDoUpdate({
                target: programStudi.kode,
                set: {
                  nama: item.nama,
                  jenjang: item.jenjang,
                },
              });
            result.successCount++;
          } catch (err: unknown) {
            result.errors.push({
              line: 0,
              error: `Gagal menyimpan data Program Studi Kode ${item.kode}: ${err instanceof Error ? err.message : 'Unknown error'}`,
            });
          }
        }
      } else {
        try {
          await db.insert(programStudi).values(batchData).onConflictDoNothing({ target: programStudi.kode });
          result.successCount = batchData.length;
        } catch (err: unknown) {
          result.errors.push({
            line: 0,
            error: `Gagal menyimpan data batch: ${err instanceof Error ? err.message : 'Unknown error'}`,
          });
        }
      }
    }

    return result;
  }

  static async importDosenPaMapping(csvText: string): Promise<ImportResult> {
    const rows = this.parseCsvLines(csvText);
    if (rows.length <= 1) {
      return {
        successCount: 0,
        skippedCount: 0,
        errors: [{ line: 1, error: 'CSV file is empty or only has headers' }],
      };
    }

    const headers = rows[0].map((h) => h.toLowerCase().trim());
    const result: ImportResult = { successCount: 0, skippedCount: 0, errors: [] };

    const nimIdx = headers.indexOf('nim');
    let nipIdx = headers.indexOf('nip_dosen_pa');
    if (nipIdx === -1) nipIdx = headers.indexOf('nip_dosen');
    if (nipIdx === -1) nipIdx = headers.indexOf('nip');

    if (nimIdx === -1 || nipIdx === -1) {
      return {
        successCount: 0,
        skippedCount: 0,
        errors: [
          { line: 1, error: 'CSV harus memiliki kolom header "nim" dan "nip_dosen_pa" (atau "nip_dosen" / "nip").' },
        ],
      };
    }

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (row.length < Math.max(nimIdx, nipIdx) + 1) continue;

      const nimVal = row[nimIdx].trim();
      const nipVal = row[nipIdx].trim();
      const lineNum = i + 1;

      if (!nimVal) {
        result.errors.push({ line: lineNum, error: 'Kolom NIM tidak boleh kosong.' });
        continue;
      }

      const [mhs] = await db.select({ id: mahasiswa.id }).from(mahasiswa).where(eq(mahasiswa.nim, nimVal));
      if (!mhs) {
        result.errors.push({ line: lineNum, error: `Mahasiswa dengan NIM "${nimVal}" tidak ditemukan.` });
        continue;
      }

      let dosenId: number | null = null;
      if (nipVal) {
        const [dsn] = await db.select({ id: dosen.id }).from(dosen).where(eq(dosen.nip, nipVal));
        if (!dsn) {
          result.errors.push({ line: lineNum, error: `Dosen dengan NIP "${nipVal}" tidak ditemukan.` });
          continue;
        }
        dosenId = dsn.id;
      }

      try {
        await db.update(mahasiswa).set({ dosenPaId: dosenId }).where(eq(mahasiswa.id, mhs.id));
        result.successCount++;
      } catch (err: unknown) {
        result.errors.push({
          line: lineNum,
          error: `Gagal memperbarui relasi Dosen PA untuk NIM "${nimVal}": ${err instanceof Error ? err.message : 'Unknown error'}`,
        });
      }
    }

    return result;
  }

  static async importUsers(csvText: string): Promise<ImportResult> {
    const rows = this.parseCsvLines(csvText);
    if (rows.length <= 1) {
      return {
        successCount: 0,
        skippedCount: 0,
        errors: [{ line: 1, error: 'CSV file is empty or only has headers' }],
      };
    }

    const headers = rows[0].map((h) => h.toLowerCase().trim());
    const result: ImportResult = { successCount: 0, skippedCount: 0, errors: [] };

    const emailIdx = headers.indexOf('email');
    const namaIdx = headers.indexOf('nama');
    const roleIdx = headers.indexOf('role');
    const passwordIdx = headers.indexOf('password');

    if (emailIdx === -1 || namaIdx === -1 || roleIdx === -1) {
      return {
        successCount: 0,
        skippedCount: 0,
        errors: [{ line: 1, error: 'CSV harus memiliki kolom header: email, nama, role' }],
      };
    }

    const validRoles = ['admin', 'dosen', 'mahasiswa', 'prodi', 'keuangan', 'guest'];

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      const lineNum = i + 1;
      if (row.length < headers.length) continue;

      const emailVal = row[emailIdx].trim().toLowerCase();
      const namaVal = row[namaIdx].trim();
      const roleVal = row[roleIdx].trim().toLowerCase();
      let passwordVal = emailVal;
      if (passwordIdx !== -1 && row[passwordIdx] && row[passwordIdx].trim()) {
        passwordVal = row[passwordIdx].trim();
      }

      if (!emailVal || !namaVal || !roleVal) {
        result.errors.push({ line: lineNum, error: 'Kolom email, nama, dan role wajib diisi.' });
        continue;
      }

      if (!validRoles.includes(roleVal)) {
        result.errors.push({
          line: lineNum,
          error: `Role "${roleVal}" tidak valid. Role yang diizinkan: ${validRoles.join(', ')}`,
        });
        continue;
      }

      try {
        const [existingUser] = await db.select().from(users).where(eq(users.email, emailVal)).limit(1);

        if (existingUser) {
          result.errors.push({ line: lineNum, error: `Email "${emailVal}" sudah terdaftar.` });
          continue;
        }

        const defaultPassword = `${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}Aa1`;
        const finalPassword = passwordVal === emailVal ? defaultPassword : passwordVal;

        const hashedPassword = await Bun.password.hash(finalPassword, {
          algorithm: 'bcrypt',
          cost: 12,
        });

        await db.insert(users).values({
          email: emailVal,
          password: hashedPassword,
          nama: namaVal,
          // biome-ignore lint/suspicious/noExplicitAny: Drizzle enum type mismatch
          role: roleVal as any,
          isActive: false,
          mustChangePassword: true,
        });
        result.successCount++;
      } catch (err: unknown) {
        result.errors.push({
          line: lineNum,
          error: err instanceof Error ? err.message : 'Gagal menyimpan data.',
        });
      }
    }

    return result;
  }

  static async generateAccounts(
    targetType: 'mahasiswa' | 'dosen',
    ids: number[],
  ): Promise<{ successCount: number; errors: string[] }> {
    const errors: string[] = [];
    let successCount = 0;

    if (!ids || ids.length === 0) {
      return { successCount: 0, errors: ['Tidak ada data terpilih.'] };
    }

    await db.transaction(async (tx) => {
      for (const id of ids) {
        let email = '';
        let nama = '';
        let role: 'mahasiswa' | 'dosen' = 'mahasiswa';

        if (targetType === 'mahasiswa') {
          const [mhs] = await tx.select().from(mahasiswa).where(eq(mahasiswa.id, id)).limit(1);
          if (!mhs) {
            errors.push(`Mahasiswa dengan ID ${id} tidak ditemukan.`);
            continue;
          }
          email = mhs.email;
          nama = mhs.nama;
          role = 'mahasiswa';
        } else {
          const [dsn] = await tx.select().from(dosen).where(eq(dosen.id, id)).limit(1);
          if (!dsn) {
            errors.push(`Dosen dengan ID ${id} tidak ditemukan.`);
            continue;
          }
          email = dsn.email;
          nama = dsn.nama;
          role = 'dosen';
        }

        if (!email) {
          errors.push(`Gagal membuat akun untuk ${nama} (${targetType} ID: ${id}): Email kosong.`);
          continue;
        }

        // Check if user already exists
        const [existing] = await tx.select().from(users).where(eq(users.email, email)).limit(1);
        if (existing) {
          errors.push(`Akun dengan email "${email}" (${nama}) sudah terdaftar.`);
          continue;
        }

        const hashedPassword = await Bun.password.hash(email, {
          algorithm: 'bcrypt',
          cost: 12,
        });

        await tx.insert(users).values({
          email,
          password: hashedPassword,
          nama,
          role,
          isActive: true,
          mustChangePassword: true,
        });
        successCount++;
      }
    });

    return { successCount, errors };
  }

  static async importKrs(csvText: string): Promise<ImportResult> {
    const rows = this.parseCsvLines(csvText);
    if (rows.length <= 1) {
      return {
        successCount: 0,
        skippedCount: 0,
        errors: [{ line: 1, error: 'CSV file is empty or only has headers' }],
      };
    }

    const headers = rows[0].map((h) => h.toLowerCase().trim());
    const result: ImportResult = { successCount: 0, skippedCount: 0, errors: [] };

    const nimIdx = headers.indexOf('nim');
    const kodeMkIdx = headers.indexOf('kode_mata_kuliah');
    const namaKelasIdx = headers.indexOf('nama_kelas');
    const periodeIdx = headers.indexOf('periode_id');

    if (nimIdx === -1 || kodeMkIdx === -1 || namaKelasIdx === -1 || periodeIdx === -1) {
      return {
        successCount: 0,
        skippedCount: 0,
        errors: [{ line: 1, error: 'CSV harus memiliki kolom header: nim, kode_mata_kuliah, nama_kelas, periode_id' }],
      };
    }

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      const lineNum = i + 1;
      if (row.length < headers.length) continue;

      const nimVal = row[nimIdx].trim();
      const kodeMkVal = row[kodeMkIdx].trim();
      const namaKelasVal = row[namaKelasIdx].trim();
      const periodeVal = row[periodeIdx].trim();

      if (!nimVal || !kodeMkVal || !namaKelasVal || !periodeVal) {
        result.errors.push({
          line: lineNum,
          error: 'Semua kolom (nim, kode_mata_kuliah, nama_kelas, periode_id) wajib diisi.',
        });
        continue;
      }

      try {
        const [mhs] = await db.select().from(mahasiswa).where(eq(mahasiswa.nim, nimVal)).limit(1);
        if (!mhs) {
          throw new Error(`Mahasiswa dengan NIM "${nimVal}" tidak ditemukan.`);
        }

        if (mhs.status !== 'aktif') {
          throw new Error(`Mahasiswa dengan NIM "${nimVal}" tidak berstatus aktif.`);
        }

        const [mk] = await db.select().from(mataKuliah).where(eq(mataKuliah.kode, kodeMkVal)).limit(1);
        if (!mk) {
          throw new Error(`Mata Kuliah dengan kode "${kodeMkVal}" tidak ditemukan.`);
        }

        const [kelas] = await db
          .select()
          .from(kelasKuliah)
          .where(
            and(
              eq(kelasKuliah.mataKuliahId, mk.id),
              eq(kelasKuliah.namaKelas, namaKelasVal),
              eq(kelasKuliah.periodeId, periodeVal),
            ),
          )
          .limit(1);

        if (!kelas) {
          throw new Error(
            `Kelas Kuliah "${namaKelasVal}" untuk MK "${kodeMkVal}" pada Periode "${periodeVal}" tidak ditemukan.`,
          );
        }

        const [exactDuplicate] = await db
          .select({ id: krs.id })
          .from(krs)
          .where(and(eq(krs.mahasiswaId, mhs.id), eq(krs.kelasKuliahId, kelas.id)))
          .limit(1);

        if (exactDuplicate) {
          continue;
        }

        const [existingSameCourse] = await db
          .select({ id: krs.id, namaKelas: kelasKuliah.namaKelas })
          .from(krs)
          .innerJoin(kelasKuliah, eq(krs.kelasKuliahId, kelasKuliah.id))
          .where(
            and(
              eq(krs.mahasiswaId, mhs.id),
              eq(kelasKuliah.mataKuliahId, mk.id),
              eq(kelasKuliah.periodeId, periodeVal),
            ),
          )
          .limit(1);

        if (existingSameCourse) {
          throw new Error(
            `Mahasiswa sudah mengontrak mata kuliah "${kodeMkVal}" pada kelas "${existingSameCourse.namaKelas}" di periode "${periodeVal}".`,
          );
        }

        await db.insert(krs).values({
          mahasiswaId: mhs.id,
          kelasKuliahId: kelas.id,
          isApproved: false,
        });

        result.successCount++;
      } catch (err: unknown) {
        result.errors.push({
          line: lineNum,
          error: err instanceof Error ? err.message : 'Unknown error',
        });
      }
    }

    return result;
  }

  static async importPelanggaran(csvText: string, mode: string = 'skip', userId?: number): Promise<ImportResult> {
    const rows = this.parseCsvLines(csvText);
    if (rows.length <= 1) {
      return {
        successCount: 0,
        skippedCount: 0,
        errors: [{ line: 1, error: 'CSV file is empty or only has headers' }],
      };
    }

    const headers = rows[0].map((h) => h.toLowerCase().trim());
    const result: ImportResult = { successCount: 0, skippedCount: 0, errors: [] };

    const nimIdx = headers.indexOf('nim');
    const tanggalIdx = headers.indexOf('tanggal');
    const jenisIdx = headers.indexOf('jenis_pelanggaran');
    const keteranganIdx = headers.indexOf('keterangan');
    const pasalIdx = headers.indexOf('nomor_pasal');
    const sanksiIdx = headers.indexOf('jenis_sanksi');
    let pelaporIdx = headers.indexOf('pelapor');
    if (pelaporIdx === -1) pelaporIdx = headers.indexOf('reported_by');

    if (nimIdx === -1 || tanggalIdx === -1 || jenisIdx === -1) {
      return {
        successCount: 0,
        skippedCount: 0,
        errors: [{ line: 1, error: 'CSV harus memiliki kolom header: nim, tanggal, jenis_pelanggaran' }],
      };
    }

    const pasalCache = new Map<string, { id: number; jenisSanksi: number }>();

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      const lineNum = i + 1;
      if (row.length < headers.length) continue;

      const nimVal = row[nimIdx].trim();
      const tanggalVal = row[tanggalIdx].trim();
      const jenisVal = row[jenisIdx].trim();
      const keteranganVal = keteranganIdx !== -1 ? row[keteranganIdx].trim() : '';
      const pasalVal = pasalIdx !== -1 ? row[pasalIdx].trim() : '';
      const sanksiRaw = sanksiIdx !== -1 ? row[sanksiIdx].trim().toUpperCase() : '';
      const pelaporVal = pelaporIdx !== -1 ? row[pelaporIdx].trim() : '';

      if (!nimVal || !tanggalVal || !jenisVal) {
        result.errors.push({
          line: lineNum,
          error: 'Kolom NIM, Tanggal, dan Jenis Pelanggaran wajib diisi.',
        });
        continue;
      }

      if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggalVal)) {
        result.errors.push({ line: lineNum, error: `Format tanggal "${tanggalVal}" tidak valid (harus YYYY-MM-DD).` });
        continue;
      }

      let sanksi = sanksiRaw;
      if (sanksi && sanksi !== '1' && sanksi !== 'L' && sanksi !== '4' && sanksi !== 'T') {
        result.errors.push({
          line: lineNum,
          error: 'Jenis sanksi tidak valid. Gunakan L (Lisan=1) atau T (Tertulis=4).',
        });
        continue;
      }

      let jenisSanksi = 1;
      if (sanksi === '4' || sanksi === 'T') jenisSanksi = 4;

      let pasalId: number | null = null;
      if (pasalVal) {
        const cacheKey = pasalVal.toLowerCase();
        const cached = pasalCache.get(cacheKey);
        if (cached) {
          pasalId = cached.id;
          jenisSanksi = cached.jenisSanksi;
        } else {
          const [pasal] = await db
            .select({
              id: pasalPelanggaran.id,
              jenisSanksi: pasalPelanggaran.jenisSanksi,
            })
            .from(pasalPelanggaran)
            .where(sql`LOWER(${pasalPelanggaran.nomorPasal}) = LOWER(${pasalVal})`)
            .limit(1);
          if (!pasal) {
            result.errors.push({ line: lineNum, error: `Pasal "${pasalVal}" tidak ditemukan di master BPA.` });
            continue;
          }
          pasalId = pasal.id;
          jenisSanksi = pasal.jenisSanksi;
          pasalCache.set(cacheKey, { id: pasal.id, jenisSanksi: pasal.jenisSanksi });
        }
      }

      try {
        const [mhs] = await db
          .select({
            id: mahasiswa.id,
            nama: mahasiswa.nama,
            nim: mahasiswa.nim,
            dosenPaId: mahasiswa.dosenPaId,
            programStudiId: mahasiswa.programStudiId,
          })
          .from(mahasiswa)
          .where(eq(mahasiswa.nim, nimVal))
          .limit(1);
        if (!mhs) {
          result.errors.push({ line: lineNum, error: `Mahasiswa dengan NIM "${nimVal}" tidak ditemukan.` });
          continue;
        }

        const targetPeriodeId = resolvePeriodeIdFromTanggal(tanggalVal);
        await CsvImportService.ensurePeriodeAkademik(targetPeriodeId);

        if (mode === 'update') {
          const [existing] = await db
            .select({ id: pelanggaran.id })
            .from(pelanggaran)
            .where(and(eq(pelanggaran.mahasiswaId, mhs.id), eq(pelanggaran.tanggal, tanggalVal)))
            .orderBy(sql`${pelanggaran.id} DESC`)
            .limit(1);
          if (existing) {
            await db
              .update(pelanggaran)
              .set({
                jenisPelanggaran: jenisVal,
                keterangan: keteranganVal || '-',
                pasalId,
                jenisSanksi,
                pelapor: pelaporVal || undefined,
                periodeId: targetPeriodeId,
              })
              .where(eq(pelanggaran.id, existing.id));
            result.successCount++;
            continue;
          }
        }

        const [newPelanggaran] = await db
          .insert(pelanggaran)
          .values({
            mahasiswaId: mhs.id,
            tanggal: tanggalVal,
            jenisPelanggaran: jenisVal,
            keterangan: keteranganVal || '-',
            pasalId,
            jenisSanksi,
            pelapor: pelaporVal || 'Petugas Kedisiplinan',
            dibuatOleh: userId ?? null,
            periodeId: targetPeriodeId,
          })
          .returning();
        result.successCount++;

        // Kirim notifikasi peringatan SP ke Dosen PA & Kaprodi / Admin Prodi (setara jalur create per baris)
        try {
          await PelanggaranService.sendPeringatanNotification({
            mahasiswa: mhs,
            pelanggaran: newPelanggaran,
            namaPasal: pasalVal || '-',
            namaPelapor: pelaporVal || 'Petugas Kedisiplinan',
          });
        } catch (notifErr) {
          console.error('[CsvImportService] Gagal mengirim notifikasi peringatan saat impor:', notifErr);
        }
      } catch (err: unknown) {
        result.errors.push({
          line: lineNum,
          error: `Gagal menyimpan pelanggaran NIM "${nimVal}": ${err instanceof Error ? err.message : 'Unknown error'}`,
        });
      }
    }

    return result;
  }

  static async importPasalPelanggaran(csvText: string, mode: string = 'skip'): Promise<ImportResult> {
    const rows = this.parseCsvLines(csvText);
    if (rows.length <= 1) {
      return {
        successCount: 0,
        skippedCount: 0,
        errors: [{ line: 1, error: 'CSV file is empty or only has headers' }],
      };
    }

    const headers = rows[0].map((h) => h.toLowerCase().trim());
    const result: ImportResult = { successCount: 0, skippedCount: 0, errors: [] };

    const nomorIdx = headers.indexOf('nomor_pasal');
    const bunyiIdx = headers.indexOf('bunyi_pasal');
    const sanksiIdx = headers.indexOf('jenis_sanksi');

    if (nomorIdx === -1 || bunyiIdx === -1) {
      return {
        successCount: 0,
        skippedCount: 0,
        errors: [{ line: 1, error: 'CSV harus memiliki kolom header: nomor_pasal, bunyi_pasal' }],
      };
    }

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      const lineNum = i + 1;
      if (row.length < headers.length) continue;

      const nomorVal = row[nomorIdx].trim();
      const bunyiVal = row[bunyiIdx].trim();
      const sanksiRaw = sanksiIdx !== -1 ? row[sanksiIdx].trim().toUpperCase() : '';

      if (!nomorVal || !bunyiVal) {
        result.errors.push({ line: lineNum, error: 'Kolom nomor_pasal dan bunyi_pasal wajib diisi.' });
        continue;
      }

      let jenisSanksi = 1;
      if (sanksiRaw) {
        if (sanksiRaw === '4' || sanksiRaw === 'T') jenisSanksi = 4;
        else if (sanksiRaw === '1' || sanksiRaw === 'L') jenisSanksi = 1;
        else {
          result.errors.push({
            line: lineNum,
            error: 'Jenis sanksi tidak valid. Gunakan L (Lisan=1) atau T (Tertulis=4).',
          });
          continue;
        }
      }

      try {
        const [existing] = await db
          .select({ id: pasalPelanggaran.id })
          .from(pasalPelanggaran)
          .where(sql`LOWER(${pasalPelanggaran.nomorPasal}) = LOWER(${nomorVal})`)
          .limit(1);

        if (existing) {
          if (mode === 'update') {
            await db
              .update(pasalPelanggaran)
              .set({ bunyiPasal: bunyiVal, jenisSanksi, isActive: true })
              .where(eq(pasalPelanggaran.id, existing.id));
            result.successCount++;
          } else {
            result.errors.push({
              line: lineNum,
              error: `Pasal "${nomorVal}" sudah ada. Gunakan mode Update untuk menimpa.`,
            });
          }
          continue;
        }

        await db.insert(pasalPelanggaran).values({ nomorPasal: nomorVal, bunyiPasal: bunyiVal, jenisSanksi });
        result.successCount++;
      } catch (err: unknown) {
        result.errors.push({
          line: lineNum,
          error: `Gagal menyimpan pasal "${nomorVal}": ${err instanceof Error ? err.message : 'Unknown error'}`,
        });
      }
    }

    return result;
  }

  static async importKompensasiManual(csvText: string, mode: string = 'skip', userId?: number): Promise<ImportResult> {
    const rows = this.parseCsvLines(csvText);
    if (rows.length <= 1) {
      return {
        successCount: 0,
        skippedCount: 0,
        errors: [{ line: 1, error: 'CSV file is empty or only has headers' }],
      };
    }

    const headers = rows[0].map((h) => h.toLowerCase().trim());
    const result: ImportResult = { successCount: 0, skippedCount: 0, errors: [] };

    const nimIdx = headers.indexOf('nim');
    const tanggalIdx = headers.indexOf('tanggal');
    const jenisIdx = headers.indexOf('jenis_kompen');
    const durasiIdx = headers.indexOf('durasi_menit');
    const keteranganIdx = headers.indexOf('keterangan');

    if (nimIdx === -1 || tanggalIdx === -1 || jenisIdx === -1 || durasiIdx === -1) {
      return {
        successCount: 0,
        skippedCount: 0,
        errors: [{ line: 1, error: 'CSV harus memiliki kolom header: nim, tanggal, jenis_kompen, durasi_menit' }],
      };
    }

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      const lineNum = i + 1;
      if (row.length < headers.length) continue;

      const nimVal = row[nimIdx].trim();
      const tanggalVal = row[tanggalIdx].trim();
      const jenisRaw = row[jenisIdx].trim().toLowerCase();
      const jenisVal = STATUS_KOMPEN_MAP[jenisRaw] || '';
      const durasiRaw = row[durasiIdx].trim();
      const keteranganVal = keteranganIdx !== -1 ? row[keteranganIdx].trim() : null;

      if (!nimVal || !tanggalVal || !jenisVal) {
        result.errors.push({ line: lineNum, error: 'Kolom NIM, Tanggal, dan Jenis Kompen wajib diisi.' });
        continue;
      }

      if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggalVal)) {
        result.errors.push({ line: lineNum, error: `Format tanggal "${tanggalVal}" tidak valid (harus YYYY-MM-DD).` });
        continue;
      }

      if (!JENIS_KOMPEN.includes(jenisVal as JenisKompen)) {
        result.errors.push({
          line: lineNum,
          error: `Jenis kompen "${jenisRaw}" tidak valid. Pilihan: alpa/sakit/izin/rusak/terlambat (atau kode A/S/I/R/T).`,
        });
        continue;
      }

      const durasiMenit = durasiRaw !== '' ? parseInt(durasiRaw) : NaN;
      const isFullDay = (JENIS_FULL_DAY as readonly string[]).includes(jenisVal);
      if (isNaN(durasiMenit) && !isFullDay) {
        result.errors.push({ line: lineNum, error: 'Durasi menit harus berupa angka.' });
        continue;
      }
      if (!isFullDay && durasiMenit < 0) {
        result.errors.push({ line: lineNum, error: 'Durasi menit tidak boleh bernilai negatif.' });
        continue;
      }

      try {
        const [mhs] = await db
          .select({ id: mahasiswa.id, status: mahasiswa.status })
          .from(mahasiswa)
          .where(eq(mahasiswa.nim, nimVal))
          .limit(1);
        if (!mhs) {
          result.errors.push({ line: lineNum, error: `Mahasiswa dengan NIM "${nimVal}" tidak ditemukan.` });
          continue;
        }
        if (isCutiGlobal(mhs.status)) {
          result.skippedCount++;
          continue;
        }

        const maksHarian = await SystemParameterService.getNumber('DURASI_HARIAN_MENIT');
        // Gunakan durasi_menit dari CSV jika bernilai valid (> 0). Nilai 0 (anulir)
        // kompensasi dipertahankan. Nilai default 480 menit (full-day) hanya berlaku
        // bila durasi dikosongkan pada jenis full-day.
        // RUSAK (kerusakan fasilitas) tidak dibatasi cap harian (480 menit).
        const isRusak = jenisVal === 'rusak';
        const resolvedDurasi =
          durasiMenit === 0
            ? 0
            : !isNaN(durasiMenit) && durasiMenit > 0
              ? isRusak
                ? durasiMenit
                : Math.min(durasiMenit, maksHarian)
              : maksHarian;
        const statusKompensasi = jenisVal.toUpperCase() as 'SAKIT' | 'IZIN' | 'ALPA' | 'TERLAMBAT' | 'RUSAK';

        // Seluruh operasi per-baris dibungkus transaksi agar penulisan ke
        // kompensasi_manual + ketidakhadiran_mahasiswa bersifat atomik, dan
        // pg_advisory_xact_lock benar-benar mengunci (kunci transaksi).
        await db.transaction(async (tx) => {
          await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`kompen_import_${mhs.id}_${tanggalVal}`}))`);

          // Cek data key deduplikasi (mahasiswa_id, tanggal, jenis_kompen).
          const [existing] = await tx
            .select({ id: kompensasiManual.id, durasiMenit: kompensasiManual.durasiMenit })
            .from(kompensasiManual)
            .where(
              and(
                eq(kompensasiManual.mahasiswaId, mhs.id),
                eq(kompensasiManual.tanggal, tanggalVal),
                eq(kompensasiManual.jenisKompen, jenisVal),
              ),
            )
            .limit(1);

          if (existing) {
            if (mode === 'update') {
              const [sumRow] = await tx
                .select({ total: sql<number>`COALESCE(SUM(${kompensasiManual.durasiMenit}), 0)` })
                .from(kompensasiManual)
                .where(
                  and(
                    eq(kompensasiManual.mahasiswaId, mhs.id),
                    eq(kompensasiManual.tanggal, tanggalVal),
                    sql`${kompensasiManual.id} != ${existing.id}`,
                  ),
                );
              const totalHariIni = Number(sumRow?.total || 0);

              if (!isRusak && totalHariIni + resolvedDurasi > maksHarian) {
                throw new Error(
                  `Total durasi kompensasi ${tanggalVal} mencapai ${totalHariIni} menit, tidak dapat mengubah menjadi ${resolvedDurasi} menit (maks ${maksHarian} menit/hari).`,
                );
              }

              await tx
                .update(kompensasiManual)
                .set({
                  jenisKompen: jenisVal,
                  durasiMenit: resolvedDurasi,
                  keterangan: keteranganVal,
                })
                .where(eq(kompensasiManual.id, existing.id));
              // Upsert baris sinkron: buat jika belum ada, update jika sudah ada.
              await tx
                .insert(ketidakhadiranMahasiswa)
                .values({
                  mahasiswaId: mhs.id,
                  tanggal: tanggalVal,
                  sumber: 'MANUAL',
                  sumberId: existing.id,
                  status: statusKompensasi,
                  durasiMenit: resolvedDurasi,
                  keterangan: keteranganVal,
                  isVerified: true,
                  createdBy: userId ?? null,
                })
                .onConflictDoUpdate({
                  target: [ketidakhadiranMahasiswa.sumber, ketidakhadiranMahasiswa.sumberId],
                  set: {
                    status: sql`excluded.status`,
                    durasiMenit: sql`excluded.durasi_menit`,
                    isVerified: sql`excluded.is_verified`,
                    keterangan: sql`excluded.keterangan`,
                  },
                });
              result.successCount++;
            } else {
              // Mode skip: baris dengan data key yang sama dilewati.
              result.skippedCount++;
            }
            return;
          }

          const [sumRow] = await tx
            .select({ total: sql<number>`COALESCE(SUM(${kompensasiManual.durasiMenit}), 0)` })
            .from(kompensasiManual)
            .where(and(eq(kompensasiManual.mahasiswaId, mhs.id), eq(kompensasiManual.tanggal, tanggalVal)));
          const totalHariIni = Number(sumRow?.total || 0);

          if (!isRusak && totalHariIni + resolvedDurasi > maksHarian) {
            throw new Error(
              `Total durasi kompensasi ${tanggalVal} mencapai ${totalHariIni} menit, tidak dapat menambah ${resolvedDurasi} menit (maks ${maksHarian} menit/hari).`,
            );
          }

          const [insertedRecord] = await tx
            .insert(kompensasiManual)
            .values({
              mahasiswaId: mhs.id,
              tanggal: tanggalVal,
              jenisKompen: jenisVal,
              durasiMenit: resolvedDurasi,
              keterangan: keteranganVal,
              createdBy: userId ?? null,
            })
            .returning();

          await tx
            .insert(ketidakhadiranMahasiswa)
            .values({
              mahasiswaId: mhs.id,
              tanggal: tanggalVal,
              sumber: 'MANUAL',
              sumberId: insertedRecord.id,
              status: statusKompensasi,
              durasiMenit: resolvedDurasi,
              keterangan: keteranganVal,
              isVerified: true,
              createdBy: userId ?? null,
            })
            .onConflictDoUpdate({
              target: [ketidakhadiranMahasiswa.sumber, ketidakhadiranMahasiswa.sumberId],
              set: {
                status: sql`excluded.status`,
                durasiMenit: sql`excluded.durasi_menit`,
                isVerified: sql`excluded.is_verified`,
                keterangan: sql`excluded.keterangan`,
              },
            });
          result.successCount++;
        });
      } catch (err: unknown) {
        result.errors.push({
          line: lineNum,
          error: `Gagal menyimpan kompensasi NIM "${nimVal}": ${err instanceof Error ? err.message : 'Unknown error'}`,
        });
      }
    }

    return result;
  }

  static async importKompensasiBayar(
    csvText: string,
    mode: string = 'skip',
    userId?: number,
    allowedProdiIds?: number[] | null,
  ): Promise<ImportResult> {
    const rows = this.parseCsvLines(csvText);
    if (rows.length <= 1) {
      return {
        successCount: 0,
        skippedCount: 0,
        errors: [{ line: 1, error: 'CSV file is empty or only has headers' }],
      };
    }

    const headers = rows[0].map((h) => h.toLowerCase().trim());
    const result: ImportResult = { successCount: 0, skippedCount: 0, errors: [] };

    const nimIdx = headers.indexOf('nim');
    const tanggalIdx = headers.indexOf('tanggal');
    const jumlahIdx = headers.indexOf('jumlah_menit');
    const keteranganIdx = headers.indexOf('keterangan');

    if (nimIdx === -1 || tanggalIdx === -1 || jumlahIdx === -1) {
      return {
        successCount: 0,
        skippedCount: 0,
        errors: [{ line: 1, error: 'CSV harus memiliki kolom header: nim, tanggal, jumlah_menit' }],
      };
    }

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      const lineNum = i + 1;
      if (row.length < headers.length) continue;

      const nimVal = row[nimIdx].trim();
      const tanggalVal = row[tanggalIdx].trim();
      const jumlahRaw = row[jumlahIdx].trim();
      const keteranganVal = keteranganIdx !== -1 ? row[keteranganIdx].trim() : '-';

      if (!nimVal || !tanggalVal || !jumlahRaw) {
        result.errors.push({ line: lineNum, error: 'Kolom NIM, Tanggal, dan Jumlah Menit wajib diisi.' });
        continue;
      }

      if (!isValidCalendarDate(tanggalVal)) {
        result.errors.push({ line: lineNum, error: `Format tanggal "${tanggalVal}" tidak valid (harus YYYY-MM-DD).` });
        continue;
      }

      const jumlahMenit = /^\d+$/.test(jumlahRaw) ? Number.parseInt(jumlahRaw, 10) : Number.NaN;
      if (!Number.isInteger(jumlahMenit) || jumlahMenit <= 0) {
        result.errors.push({ line: lineNum, error: 'Jumlah menit harus berupa angka positif.' });
        continue;
      }

      try {
        const [mhs] = await db
          .select({ id: mahasiswa.id, programStudiId: mahasiswa.programStudiId })
          .from(mahasiswa)
          .where(eq(mahasiswa.nim, nimVal))
          .limit(1);
        if (!mhs) {
          result.errors.push({ line: lineNum, error: `Mahasiswa dengan NIM "${nimVal}" tidak ditemukan.` });
          continue;
        }
        if (
          allowedProdiIds !== null &&
          allowedProdiIds !== undefined &&
          !allowedProdiIds.includes(mhs.programStudiId ?? -1)
        ) {
          result.errors.push({
            line: lineNum,
            error: `Akses ditolak. Mahasiswa dengan NIM "${nimVal}" berada di luar lingkup prodi Anda.`,
          });
          continue;
        }

        if (mode === 'update') {
          const [existing] = await db
            .select({ id: kompensasiBayar.id })
            .from(kompensasiBayar)
            .where(
              and(
                eq(kompensasiBayar.mahasiswaId, mhs.id),
                eq(kompensasiBayar.tanggal, tanggalVal),
                eq(kompensasiBayar.jumlahMenit, jumlahMenit),
              ),
            )
            .limit(1);
          if (existing) {
            await db
              .update(kompensasiBayar)
              .set({ keterangan: keteranganVal })
              .where(eq(kompensasiBayar.id, existing.id));
            result.successCount++;
            continue;
          }
        }

        await PresensiService.bayarKompensasi({
          mahasiswaId: mhs.id,
          jumlahMenit,
          tanggal: tanggalVal,
          keterangan: keteranganVal,
          petugasId: userId ?? undefined,
        });
        result.successCount++;
      } catch (err: unknown) {
        result.errors.push({
          line: lineNum,
          error: `Gagal menyimpan pembayaran kompensasi NIM "${nimVal}": ${err instanceof Error ? err.message : 'Unknown error'}`,
        });
      }
    }

    return result;
  }

  /**
   * Impor nilai legacy yang hanya berisi huruf mutu (NIM,KodeMatakuliah,Nilai).
   * Membutuhkan master mahasiswa, mata kuliah, dan periode akademik sudah tersedia.
   * Kelas legacy akan dibuat otomatis per (mata kuliah, periode) bila belum ada.
   * Duplikat (NIM,KodeMatakuliah) dalam satu file: entri terakhir menang.
   */
  /**
   * Helper: Memastikan record periode akademik tersedia di database secara idempoten.
   * Mendelegasikan ke `PelanggaranService.ensurePeriodeAkademik` agar logika terpusat.
   */
  static async ensurePeriodeAkademik(periodeId: string): Promise<void> {
    await PelanggaranService.ensurePeriodeAkademik(periodeId);
  }

  /**
   * Helper: Menentukan tahun angkatan mahasiswa dari field angkatan atau ekstraksi NIM.
   */
  private static resolveAngkatanTahun(mhs: { angkatan: string | null }, nim: string): number | null {
    if (mhs.angkatan) {
      const parsed = parseInt(mhs.angkatan.trim(), 10);
      if (!Number.isNaN(parsed) && parsed >= 1990 && parsed <= 2100) {
        return parsed;
      }
    }
    const trimmedNim = nim.trim();
    const match = trimmedNim.match(/^2(\d{2})/);
    if (match) {
      return 2000 + parseInt(match[1], 10);
    }
    return null;
  }

  /**
   * Helper: Menentukan nomor semester mata kuliah dari kurikulum_mata_kuliah atau digit pertama kode MK.
   */
  private static async resolveSemesterMataKuliah(mkId: number, kode: string): Promise<number | null> {
    const [kmk] = await db
      .select({ semester: kurikulumMataKuliah.semester })
      .from(kurikulumMataKuliah)
      .where(eq(kurikulumMataKuliah.mataKuliahId, mkId))
      .limit(1);

    if (kmk?.semester && kmk.semester >= 1 && kmk.semester <= 8) {
      return kmk.semester;
    }

    const trimmed = kode.trim();
    const firstChar = trimmed.charAt(0);
    if (firstChar >= '1' && firstChar <= '8') {
      return parseInt(firstChar, 10);
    }

    return null;
  }

  /**
   * Helper: Menghitung target periodeId berdasarkan tahun angkatan dan nomor semester.
   */
  private static calculatePeriodeId(angkatanTahun: number, semester: number): string {
    const offsetTahun = Math.floor((semester - 1) / 2);
    const term = semester % 2 === 1 ? 1 : 2;
    return `${angkatanTahun + offsetTahun}${term}`;
  }

  /**
   * Impor nilai riwayat/legacy (huruf mutu: A, A-, B+, ...) menjadi KRS + nilai akhir.
   * Jika periodeId tidak diberikan atau 'AUTO', periode akan dihitung otomatis per baris
   * berdasarkan tahun angkatan mahasiswa dan semester mata kuliah.
   * Kelas LEGACY yang disiapkan otomatis berstatus isLocked: true agar nilai langsung tampil di KHS & Transkrip.
   * Duplikat (NIM,KodeMatakuliah) dalam satu file: entri terakhir menang.
   */
  static async importNilaiLegacy(
    csvText: string,
    periodeId?: string | null,
    options: { namaKelas?: string } = {},
  ): Promise<ImportResult> {
    const rows = this.parseCsvLines(csvText);
    if (rows.length <= 1) {
      return {
        successCount: 0,
        skippedCount: 0,
        errors: [{ line: 1, error: 'CSV file is empty or only has headers' }],
      };
    }

    const headers = rows[0].map((h) => h.toLowerCase().trim());
    const nimIdx = headers.indexOf('nim');
    let kodeIdx = headers.indexOf('kodematakuliah');
    if (kodeIdx === -1) kodeIdx = headers.indexOf('kode_mata_kuliah');
    if (kodeIdx === -1) kodeIdx = headers.indexOf('kode');
    const nilaiIdx = headers.indexOf('nilai');
    let periodeIdx = headers.indexOf('periode');
    if (periodeIdx === -1) periodeIdx = headers.indexOf('periode_id');
    if (periodeIdx === -1) periodeIdx = headers.indexOf('periodeid');

    if (nimIdx === -1 || kodeIdx === -1 || nilaiIdx === -1) {
      return {
        successCount: 0,
        skippedCount: 0,
        errors: [{ line: 1, error: 'CSV harus memiliki kolom header: NIM,KodeMatakuliah,Nilai' }],
      };
    }

    const result: ImportResult = { successCount: 0, skippedCount: 0, errors: [] };

    const trimmedPeriode = periodeId?.trim() ?? '';
    const isAutoPeriode = !trimmedPeriode || trimmedPeriode.toUpperCase() === 'AUTO';

    // Jika periode eksplisit diberikan (bukan auto), validasi eksistensinya
    if (!isAutoPeriode) {
      const [periode] = await db
        .select({ id: periodeAkademik.id })
        .from(periodeAkademik)
        .where(eq(periodeAkademik.id, trimmedPeriode))
        .limit(1);
      if (!periode) {
        return {
          successCount: 0,
          skippedCount: 0,
          errors: [{ line: 1, error: `Periode akademik "${trimmedPeriode}" tidak ditemukan.` }],
        };
      }
    }

    const namaKelas = (options.namaKelas ?? 'LEGACY').trim() || 'LEGACY';

    // Pre-pass: validasi kolom + dedupe (NIM|Kode), entri terakhir menang.
    const deduped = new Map<string, { line: number; nim: string; kode: string; huruf: string; rowPeriode?: string }>();
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      const lineNum = i + 1;
      if (row.length < headers.length) {
        result.errors.push({ line: lineNum, error: 'Jumlah kolom tidak sesuai header.' });
        continue;
      }
      const nimVal = (row[nimIdx] ?? '').trim();
      const kodeVal = (row[kodeIdx] ?? '').trim();
      const hurufVal = (row[nilaiIdx] ?? '').trim().toUpperCase();
      const rowPeriode = periodeIdx !== -1 && row[periodeIdx] ? (row[periodeIdx] ?? '').trim() : undefined;

      if (!nimVal || !kodeVal || !hurufVal) {
        result.errors.push({ line: lineNum, error: 'Kolom NIM, KodeMatakuliah, dan Nilai wajib diisi.' });
        continue;
      }
      deduped.set(`${nimVal}|${kodeVal}`, {
        line: lineNum,
        nim: nimVal,
        kode: kodeVal,
        huruf: hurufVal,
        rowPeriode,
      });
    }

    if (deduped.size === 0) {
      return result;
    }

    // 1. Pre-load aturan konversi nilai global (/khs) sekali saja
    const allRules = await db.select().from(konversiNilai);
    const globalRules = allRules.filter((r) => r.programStudiId === null);
    const ruleMap = new Map<string, { midpoint: string; indeks: string }>();
    for (const rule of globalRules) {
      const h = String(rule.nilaiHuruf).trim().toUpperCase();
      const min = parseFloat(String(rule.nilaiMin));
      const max = parseFloat(String(rule.nilaiMax));
      const midpoint = Number.isFinite(min) && Number.isFinite(max) ? parseFloat(((min + max) / 2).toFixed(2)) : 0;
      const indeks = parseFloat(String(rule.bobotIndeks));
      ruleMap.set(h, { midpoint: midpoint.toFixed(2), indeks: indeks.toFixed(2) });
    }

    // 2. Pre-fetch Mahasiswa berdasarkan NIM unik dalam batch
    const uniqueNims = Array.from(new Set(Array.from(deduped.values()).map((e) => e.nim)));
    const mhsMap = new Map<string, { id: number; programStudiId: number | null; angkatan: string | null }>();
    for (let i = 0; i < uniqueNims.length; i += 1000) {
      const chunk = uniqueNims.slice(i, i + 1000);
      const found = await db
        .select({
          id: mahasiswa.id,
          nim: mahasiswa.nim,
          programStudiId: mahasiswa.programStudiId,
          angkatan: mahasiswa.angkatan,
        })
        .from(mahasiswa)
        .where(inArray(mahasiswa.nim, chunk));
      for (const m of found) {
        mhsMap.set(m.nim, m);
      }
    }

    // 3. Pre-fetch Mata Kuliah berdasarkan kode unik dalam batch
    const uniqueKodes = Array.from(new Set(Array.from(deduped.values()).map((e) => e.kode)));
    const mkByKodeAndProdi = new Map<string, number>();
    const mkCandidatesByKode = new Map<string, Array<{ id: number; programStudiId: number | null }>>();
    const allMkIds = new Set<number>();

    for (let i = 0; i < uniqueKodes.length; i += 1000) {
      const chunk = uniqueKodes.slice(i, i + 1000);
      const found = await db
        .select({
          id: mataKuliah.id,
          kode: mataKuliah.kode,
          programStudiId: mataKuliah.programStudiId,
        })
        .from(mataKuliah)
        .where(inArray(mataKuliah.kode, chunk));

      for (const mk of found) {
        allMkIds.add(mk.id);
        if (mk.programStudiId !== null) {
          mkByKodeAndProdi.set(`${mk.kode}|${mk.programStudiId}`, mk.id);
        }
        const list = mkCandidatesByKode.get(mk.kode) ?? [];
        list.push(mk);
        mkCandidatesByKode.set(mk.kode, list);
      }
    }

    // 4. Pre-fetch Kurikulum Mata Kuliah untuk penentuan semester otomatis
    const kmkSemesterMap = new Map<number, number>();
    const mkIdArr = Array.from(allMkIds);
    for (let i = 0; i < mkIdArr.length; i += 1000) {
      const chunk = mkIdArr.slice(i, i + 1000);
      const foundKmk = await db
        .select({
          mataKuliahId: kurikulumMataKuliah.mataKuliahId,
          semester: kurikulumMataKuliah.semester,
        })
        .from(kurikulumMataKuliah)
        .where(inArray(kurikulumMataKuliah.mataKuliahId, chunk));
      for (const kmk of foundKmk) {
        if (kmk.semester && kmk.semester >= 1 && kmk.semester <= 8) {
          kmkSemesterMap.set(kmk.mataKuliahId, kmk.semester);
        }
      }
    }

    // 5. Validasi dan resolusi memori setiap baris
    interface ValidEntry {
      line: number;
      mahasiswaId: number;
      mataKuliahId: number;
      targetPeriodeId: string;
      nilaiAngka: string;
      nilaiHuruf: string;
      nilaiIndeks: string;
    }
    const validEntries: ValidEntry[] = [];
    const neededPeriodeIds = new Set<string>();
    const neededClassKeys = new Set<string>();

    for (const entry of deduped.values()) {
      const { line: lineNum, nim: nimVal, kode: kodeVal, huruf: hurufVal, rowPeriode } = entry;

      const rule = ruleMap.get(hurufVal);
      if (!rule) {
        result.errors.push({
          line: lineNum,
          error: `Huruf mutu "${hurufVal}" tidak ditemukan pada aturan konversi nilai global (/khs).`,
        });
        continue;
      }

      const mhs = mhsMap.get(nimVal);
      if (!mhs) {
        result.errors.push({
          line: lineNum,
          error: `Mahasiswa dengan NIM "${nimVal}" tidak ditemukan.`,
        });
        continue;
      }

      let mkId: number | null = null;
      if (mhs.programStudiId !== null) {
        mkId = mkByKodeAndProdi.get(`${kodeVal}|${mhs.programStudiId}`) ?? null;
      }
      if (mkId === null) {
        const candidates = mkCandidatesByKode.get(kodeVal) ?? [];
        if (candidates.length === 1) {
          mkId = candidates[0].id;
        } else if (candidates.length > 1) {
          result.errors.push({
            line: lineNum,
            error: `Mata kuliah "${kodeVal}" ambigu antar-program studi.`,
          });
          continue;
        }
      }
      if (mkId === null) {
        result.errors.push({
          line: lineNum,
          error: `Mata kuliah dengan kode "${kodeVal}" tidak ditemukan.`,
        });
        continue;
      }

      let targetPeriodeId: string;
      if (rowPeriode) {
        targetPeriodeId = rowPeriode;
      } else if (!isAutoPeriode && trimmedPeriode) {
        targetPeriodeId = trimmedPeriode;
      } else {
        const angkatanTahun = this.resolveAngkatanTahun(mhs, nimVal);
        if (!angkatanTahun) {
          result.errors.push({
            line: lineNum,
            error: `Tidak dapat menentukan tahun angkatan untuk mahasiswa "${nimVal}".`,
          });
          continue;
        }
        let semester = kmkSemesterMap.get(mkId) ?? null;
        if (!semester) {
          const firstChar = kodeVal.trim().charAt(0);
          if (firstChar >= '1' && firstChar <= '8') {
            semester = parseInt(firstChar, 10);
          }
        }
        if (!semester) {
          result.errors.push({
            line: lineNum,
            error: `Tidak dapat menentukan semester untuk mata kuliah "${kodeVal}".`,
          });
          continue;
        }
        targetPeriodeId = this.calculatePeriodeId(angkatanTahun, semester);
      }

      // Perhitungan otomatis (angkatan + semester MK) tidak boleh menjatuhkan
      // nilai ke periode yang belum dimulai. Nilai historis tetap boleh; impor
      // ke periode masa depan harus eksplisit via kolom periode.
      if (!rowPeriode && isAutoPeriode && !isPeriodeStarted(targetPeriodeId)) {
        result.errors.push({
          line: lineNum,
          error: `Periode hasil perhitungan otomatis (${formatPeriodeName(targetPeriodeId) ?? targetPeriodeId}) belum dimulai. Isi kolom periode secara eksplisit.`,
        });
        continue;
      }

      neededPeriodeIds.add(targetPeriodeId);
      neededClassKeys.add(`${mkId}|${targetPeriodeId}`);

      validEntries.push({
        line: lineNum,
        mahasiswaId: mhs.id,
        mataKuliahId: mkId,
        targetPeriodeId,
        nilaiAngka: rule.midpoint,
        nilaiHuruf: hurufVal,
        nilaiIndeks: rule.indeks,
      });
    }

    if (validEntries.length === 0) {
      return result;
    }

    // 6. Batch ensure periodeAkademik
    const neededPeriodeList = Array.from(neededPeriodeIds);
    if (neededPeriodeList.length > 0) {
      const existingPeriodes = await db
        .select({ id: periodeAkademik.id })
        .from(periodeAkademik)
        .where(inArray(periodeAkademik.id, neededPeriodeList));
      const existingPeriodeSet = new Set(existingPeriodes.map((p) => p.id));
      const missingPeriodes = neededPeriodeList.filter((p) => !existingPeriodeSet.has(p));

      if (missingPeriodes.length > 0) {
        const periodeInserts = missingPeriodes.map((pId) => {
          const tahunAwal = parseInt(pId.slice(0, 4), 10);
          const termNum = parseInt(pId.slice(4, 5), 10) || 1;
          const namaTerm = termNum === 1 ? 'Ganjil' : 'Genap';
          return {
            id: pId,
            nama: `Semester ${namaTerm} ${tahunAwal}/${tahunAwal + 1}`,
            aktif: false,
          };
        });
        await db.insert(periodeAkademik).values(periodeInserts).onConflictDoNothing({ target: periodeAkademik.id });
      }
    }

    // 7. Batch ensure kelasKuliah (LEGACY) dengan status isLocked: true
    const classMkIds = Array.from(new Set(validEntries.map((e) => e.mataKuliahId)));
    const kelasMap = new Map<string, number>();

    if (classMkIds.length > 0 && neededPeriodeList.length > 0) {
      for (let i = 0; i < classMkIds.length; i += 500) {
        const mkChunk = classMkIds.slice(i, i + 500);
        const existingClasses = await db
          .select({
            id: kelasKuliah.id,
            mataKuliahId: kelasKuliah.mataKuliahId,
            periodeId: kelasKuliah.periodeId,
            isLocked: kelasKuliah.isLocked,
          })
          .from(kelasKuliah)
          .where(
            and(
              inArray(kelasKuliah.mataKuliahId, mkChunk),
              inArray(kelasKuliah.periodeId, neededPeriodeList),
              eq(kelasKuliah.namaKelas, namaKelas),
            ),
          );

        const unlockIds: number[] = [];
        for (const kc of existingClasses) {
          const kKey = `${kc.mataKuliahId}|${kc.periodeId}`;
          kelasMap.set(kKey, kc.id);
          if (!kc.isLocked) {
            unlockIds.push(kc.id);
          }
        }
        if (unlockIds.length > 0) {
          await db.update(kelasKuliah).set({ isLocked: true }).where(inArray(kelasKuliah.id, unlockIds));
        }
      }

      const missingClasses: Array<{
        mataKuliahId: number;
        periodeId: string;
        namaKelas: string;
        isLocked: boolean;
      }> = [];

      for (const kKey of neededClassKeys) {
        if (!kelasMap.has(kKey)) {
          const [mkStr, pId] = kKey.split('|');
          missingClasses.push({
            mataKuliahId: parseInt(mkStr, 10),
            periodeId: pId,
            namaKelas,
            isLocked: true,
          });
        }
      }

      if (missingClasses.length > 0) {
        for (let i = 0; i < missingClasses.length; i += 500) {
          const chunk = missingClasses.slice(i, i + 500);
          const inserted = await db.insert(kelasKuliah).values(chunk).returning({
            id: kelasKuliah.id,
            mataKuliahId: kelasKuliah.mataKuliahId,
            periodeId: kelasKuliah.periodeId,
          });
          for (const inc of inserted) {
            kelasMap.set(`${inc.mataKuliahId}|${inc.periodeId}`, inc.id);
          }
        }
      }
    }

    // 8. Batch upsert KRS (idempoten terhadap duplikat kelas/mahasiswa)
    const krsUniqueMap = new Map<
      string,
      {
        mahasiswaId: number;
        kelasKuliahId: number;
        nilaiAngka: string;
        nilaiHuruf: string;
        nilaiIndeks: string;
        isApproved: boolean;
        useInGpa: boolean;
      }
    >();

    for (const entry of validEntries) {
      const kKey = `${entry.mataKuliahId}|${entry.targetPeriodeId}`;
      const kelasId = kelasMap.get(kKey);
      if (!kelasId) {
        result.errors.push({
          line: entry.line,
          error: `Gagal menyiapkan kelas untuk mata kuliah ID ${entry.mataKuliahId}.`,
        });
        continue;
      }
      krsUniqueMap.set(`${entry.mahasiswaId}|${kelasId}`, {
        mahasiswaId: entry.mahasiswaId,
        kelasKuliahId: kelasId,
        nilaiAngka: entry.nilaiAngka,
        nilaiHuruf: entry.nilaiHuruf,
        nilaiIndeks: entry.nilaiIndeks,
        isApproved: true,
        useInGpa: true,
      });
    }

    const finalKrsRows = Array.from(krsUniqueMap.values());
    for (let i = 0; i < finalKrsRows.length; i += 500) {
      const chunk = finalKrsRows.slice(i, i + 500);
      await db
        .insert(krs)
        .values(chunk)
        .onConflictDoUpdate({
          target: [krs.mahasiswaId, krs.kelasKuliahId],
          set: {
            nilaiAngka: sql`excluded.nilai_angka`,
            nilaiHuruf: sql`excluded.nilai_huruf`,
            nilaiIndeks: sql`excluded.nilai_indeks`,
            isApproved: true,
            useInGpa: true,
            updatedAt: new Date(),
          },
        });
      result.successCount += chunk.length;
    }

    return result;
  }

  /**
   * Normalisasi tanggal lahir legacy (banyak format) -> 'YYYY-MM-DD' atau null.
   * Tidak memakai toISOString agar tidak bergeser hari karena timezone.
   */
  private static parseTanggalLahirLegacy(raw: string): string | null {
    const value = String(raw ?? '').trim();
    if (!value) return null;

    const toIso = (year: number, month: number, day: number): string | null => {
      if (month < 1 || month > 12 || day < 1 || day > 31) return null;
      return `${year.toString().padStart(4, '0')}-${month.toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`;
    };

    // Format murni angka dengan pemisah - atau /
    const numeric = value.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
    if (numeric) {
      const a = parseInt(numeric[1], 10);
      const b = parseInt(numeric[2], 10);
      let year = parseInt(numeric[3], 10);
      if (year < 100) year += year < 50 ? 2000 : 1900;
      // Heuristik: salah satu >12 menandakan posisi hari; default MM-DD-YY.
      const month = a > 12 ? b : a;
      const day = a > 12 ? a : b;
      return toIso(year, month, day);
    }

    // Format "1 Januari 2000"
    const bulanMap: Record<string, number> = {
      januari: 1,
      februari: 2,
      maret: 3,
      april: 4,
      mei: 5,
      juni: 6,
      juli: 7,
      agustus: 8,
      september: 9,
      oktober: 10,
      november: 11,
      desember: 12,
    };
    const words = value.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{2,4})$/);
    if (words) {
      const day = parseInt(words[1], 10);
      const month = bulanMap[words[2].toLowerCase()];
      let year = parseInt(words[3], 10);
      if (year < 100) year += year < 50 ? 2000 : 1900;
      if (month) return toIso(year, month, day);
    }

    return null;
  }

  /**
   * Impor mahasiswa legacy dari PRIBADI.csv (kolom nama_prodi/jenjang_prodi).
   * `prodiMapByName` memetakan "nama prodi|jenjang" (lowercase) ke kode program studi.
   */
  static async importMahasiswaLegacy(csvText: string, prodiMapByName: Record<string, string>): Promise<ImportResult> {
    const rows = this.parseCsvLines(csvText);
    if (rows.length <= 1) {
      return {
        successCount: 0,
        skippedCount: 0,
        errors: [{ line: 1, error: 'CSV file is empty or only has headers' }],
      };
    }

    const headers = rows[0].map((h) => h.toLowerCase().trim());
    const nimIdx = headers.indexOf('nim');
    const namaIdx = headers.indexOf('nama');
    const prodiIdx = headers.indexOf('nama_prodi');
    const jenjangIdx = headers.indexOf('jenjang_prodi');
    const sexIdx = headers.indexOf('sex');
    const tglLahirIdx = headers.indexOf('tgl_lahir');
    const statusIdx = headers.indexOf('sta_mhs');
    const angkatanIdx = headers.indexOf('no_ang');

    if (nimIdx === -1 || namaIdx === -1 || prodiIdx === -1 || jenjangIdx === -1) {
      return {
        successCount: 0,
        skippedCount: 0,
        errors: [{ line: 1, error: 'CSV harus memiliki kolom: NIM, Nama, nama_prodi, jenjang_prodi' }],
      };
    }

    const prodis = await db.select({ id: programStudi.id, kode: programStudi.kode }).from(programStudi);
    const kodeToId = new Map(prodis.map((p) => [p.kode.toLowerCase(), p.id]));

    const result: ImportResult = { successCount: 0, skippedCount: 0, errors: [] };

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      const lineNum = i + 1;
      if (row.length < headers.length) continue;

      const nimVal = (row[nimIdx] ?? '').trim();
      const namaVal = (row[namaIdx] ?? '').trim();
      const prodiName = (row[prodiIdx] ?? '').trim();
      const jenjangVal = (row[jenjangIdx] ?? '').trim();
      if (!nimVal || !namaVal) {
        result.errors.push({ line: lineNum, error: 'Kolom NIM dan Nama wajib diisi.' });
        continue;
      }

      const mapKey = `${prodiName.toLowerCase()}|${jenjangVal.toLowerCase()}`;
      const prodiKode = prodiMapByName[mapKey] ?? prodiMapByName[prodiName.toLowerCase()];
      const programStudiId = prodiKode ? kodeToId.get(prodiKode.toLowerCase()) : undefined;
      if (!programStudiId) {
        result.errors.push({ line: lineNum, error: `Program studi "${prodiName} (${jenjangVal})" tidak terpetakan.` });
        continue;
      }

      const sexRaw = (row[sexIdx] ?? '').trim().toLowerCase();
      const jenisKelamin = sexRaw.startsWith('perempuan') ? 'P' : 'L';
      const statusRaw = (row[statusIdx] ?? '').trim().toLowerCase();
      const status = statusRaw === 'lulus' ? 'lulus' : statusRaw === 'cuti' ? 'cuti' : 'aktif';
      const angkatanRaw = angkatanIdx !== -1 ? (row[angkatanIdx] ?? '').trim() : '';
      const angkatan = /^\d{4}$/.test(angkatanRaw) ? angkatanRaw : null;
      const tanggalLahir = tglLahirIdx !== -1 ? this.parseTanggalLahirLegacy(row[tglLahirIdx] ?? '') : null;

      try {
        const [existing] = await db
          .select({ id: mahasiswa.id })
          .from(mahasiswa)
          .where(eq(mahasiswa.nim, nimVal))
          .limit(1);

        if (existing) {
          await db
            .update(mahasiswa)
            .set({ nama: namaVal, programStudiId, jenisKelamin, status, angkatan, tanggalLahir })
            .where(eq(mahasiswa.id, existing.id));
          result.successCount++;
          continue;
        }

        const email = `${nimVal}@student.politekniksorowako.ac.id`;
        await db.insert(mahasiswa).values({
          nim: nimVal,
          nama: namaVal,
          email,
          programStudiId,
          jenisKelamin,
          status,
          angkatan,
          tanggalLahir,
        });
        result.successCount++;
      } catch (err: unknown) {
        result.errors.push({
          line: lineNum,
          error: `Gagal menyimpan NIM "${nimVal}": ${err instanceof Error ? err.message : 'Unknown error'}`,
        });
      }
    }

    return result;
  }

  /**
   * Impor mata kuliah legacy dari KODEMATAKULIAH.csv untuk satu program studi.
   * Kolom: KodeMatakuliah, Matakuliah, Sks.
   */
  static async importMataKuliahLegacy(csvText: string, programStudiId: number): Promise<ImportResult> {
    const rows = this.parseCsvLines(csvText);
    if (rows.length <= 1) {
      return {
        successCount: 0,
        skippedCount: 0,
        errors: [{ line: 1, error: 'CSV file is empty or only has headers' }],
      };
    }

    const headers = rows[0].map((h) => h.toLowerCase().trim());
    const kodeIdx = headers.indexOf('kodematakuliah');
    const namaIdx = headers.indexOf('matakuliah');
    const sksIdx = headers.indexOf('sks');

    if (kodeIdx === -1 || namaIdx === -1 || sksIdx === -1) {
      return {
        successCount: 0,
        skippedCount: 0,
        errors: [{ line: 1, error: 'CSV harus memiliki kolom: KodeMatakuliah, Matakuliah, Sks' }],
      };
    }

    const result: ImportResult = { successCount: 0, skippedCount: 0, errors: [] };

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      const lineNum = i + 1;
      if (row.length < headers.length) continue;

      const kodeVal = (row[kodeIdx] ?? '').trim();
      const namaVal = (row[namaIdx] ?? '').trim();
      const sksVal = parseInt((row[sksIdx] ?? '').trim(), 10);
      if (!kodeVal || !namaVal) {
        result.errors.push({ line: lineNum, error: 'Kolom KodeMatakuliah dan Matakuliah wajib diisi.' });
        continue;
      }
      if (!Number.isFinite(sksVal) || sksVal <= 0) {
        result.errors.push({ line: lineNum, error: `SKS tidak valid untuk kode "${kodeVal}".` });
        continue;
      }

      try {
        const [existing] = await db
          .select({ id: mataKuliah.id })
          .from(mataKuliah)
          .where(and(eq(mataKuliah.kode, kodeVal), eq(mataKuliah.programStudiId, programStudiId)))
          .limit(1);

        if (existing) {
          await db.update(mataKuliah).set({ nama: namaVal, sksTotal: sksVal }).where(eq(mataKuliah.id, existing.id));
          result.successCount++;
          continue;
        }

        await db.insert(mataKuliah).values({
          programStudiId,
          kode: kodeVal,
          nama: namaVal,
          sksTotal: sksVal,
        });
        result.successCount++;
      } catch (err: unknown) {
        result.errors.push({
          line: lineNum,
          error: `Gagal menyimpan MK "${kodeVal}": ${err instanceof Error ? err.message : 'Unknown error'}`,
        });
      }
    }

    return result;
  }

  /**
   * Impor daftar rekaman kegiatan mahasiswa (SKPI) dari CSV oleh staf-verifier.
   * Baris diproses satu per satu dengan penanganan error individual (bukan satu
   * transaksi besar) — sesuai standar impor repo. Hasil impor berstatus
   * `pending` dan menunggu verifikasi.
   *
   * Header wajib (case-insensitive): `nim`, `nama_kategori`, `nama_kegiatan`,
   * `tanggal_mulai`. Opsional: `tanggal_selesai`, `penyelenggara`, `lokasi`,
   * `nomor_sertifikat`, `deskripsi`.
   * `allowedProdiIds`: null = lintas prodi (admin global); array = hanya prodi
   * dalam lingkup — baris di luar lingkup menjadi error per-baris, bukan 403
   * utuh agar satu baris buruk tidak membatalkan impor yang valid.
   */
  static async importKegiatanSkpi(
    csvText: string,
    opts: { createdById: number; allowedProdiIds: number[] | null },
  ): Promise<ImportResult> {
    const rows = this.parseCsvLines(csvText);
    const result: ImportResult = { successCount: 0, skippedCount: 0, errors: [] };
    if (rows.length <= 1) {
      return {
        successCount: 0,
        skippedCount: 0,
        errors: [{ line: 1, error: 'CSV kosong atau hanya berisi baris header.' }],
      };
    }

    const headers = rows[0].map((h) => h.toLowerCase().replace(/\s+/g, '_'));
    const col = (name: string) => headers.indexOf(name);
    const idxNim = col('nim');
    const idxKategori = col('nama_kategori');
    const idxNama = col('nama_kegiatan');
    const idxMulai = col('tanggal_mulai');
    const idxSelesai = col('tanggal_selesai');
    const idxPenyelenggara = col('penyelenggara');
    const idxLokasi = col('lokasi');
    const idxSertifikat = col('nomor_sertifikat');
    const idxDeskripsi = col('deskripsi');

    if (idxNim === -1 || idxKategori === -1 || idxNama === -1 || idxMulai === -1) {
      return {
        successCount: 0,
        skippedCount: 0,
        errors: [{ line: 1, error: 'CSV harus memiliki kolom: nim, nama_kategori, nama_kegiatan, tanggal_mulai' }],
      };
    }

    // Cache kategori AKTIF (map nama lowercase → baris) untuk lookup cepat.
    const kategoriRows = await db.select().from(kategoriKegiatanSkpi).where(eq(kategoriKegiatanSkpi.isAktif, true));
    const kategoriMap = new Map(kategoriRows.map((k) => [k.nama.toLowerCase(), k]));

    // Cache NIM mahasiswa agar impor banyak baris per mahasiswa tidak N+1.
    const mhsCache = new Map<string, { id: number; programStudiId: number | null } | null>();
    const dateRe = /^\d{4}-\d{2}-\d{2}$/;

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      const lineNum = i + 1;
      const cell = (idx: number) => (idx >= 0 ? (row[idx] ?? '').trim() : '');

      try {
        const nim = cell(idxNim);
        const namaKategori = cell(idxKategori);
        const namaKegiatan = cell(idxNama);
        const tanggalMulai = cell(idxMulai);
        if (!nim || !namaKategori || !namaKegiatan || !tanggalMulai) {
          result.errors.push({
            line: lineNum,
            error: 'NIM, nama_kategori, nama_kegiatan, dan tanggal_mulai wajib diisi.',
          });
          continue;
        }
        if (!dateRe.test(tanggalMulai)) {
          result.errors.push({
            line: lineNum,
            error: `Format tanggal_mulai harus YYYY-MM-DD (dapat "${tanggalMulai}").`,
          });
          continue;
        }
        const tanggalSelesai = cell(idxSelesai) || null;
        if (tanggalSelesai && (!dateRe.test(tanggalSelesai) || tanggalSelesai < tanggalMulai)) {
          result.errors.push({
            line: lineNum,
            error: `tanggal_selesai tidak valid atau sebelum tanggal_mulai (dapat "${tanggalSelesai}").`,
          });
          continue;
        }

        const kategori = kategoriMap.get(namaKategori.toLowerCase());
        if (!kategori) {
          result.errors.push({ line: lineNum, error: `Kategori "${namaKategori}" tidak ditemukan atau nonaktif.` });
          continue;
        }

        let mhs: { id: number; programStudiId: number | null } | null | undefined = mhsCache.get(nim);
        if (mhs === undefined) {
          const [found] = await db
            .select({ id: mahasiswa.id, programStudiId: mahasiswa.programStudiId })
            .from(mahasiswa)
            .where(eq(mahasiswa.nim, nim))
            .limit(1);
          mhs = found ?? null;
          mhsCache.set(nim, mhs);
        }
        if (!mhs) {
          result.errors.push({ line: lineNum, error: `NIM "${nim}" tidak ditemukan.` });
          continue;
        }
        if (
          opts.allowedProdiIds !== null &&
          (mhs.programStudiId == null || !opts.allowedProdiIds.includes(mhs.programStudiId))
        ) {
          result.errors.push({ line: lineNum, error: `NIM "${nim}" di luar lingkup prodi Anda.` });
          continue;
        }

        await db.insert(kegiatanMahasiswaSkpi).values({
          mahasiswaId: mhs.id,
          kategoriKegiatanId: kategori.id,
          namaKegiatan,
          penyelenggara: cell(idxPenyelenggara) || null,
          tanggalMulai,
          tanggalSelesai,
          lokasi: cell(idxLokasi) || null,
          deskripsi: cell(idxDeskripsi) || null,
          nomorSertifikat: cell(idxSertifikat) || null,
          poin: kategori.poinDefault,
          status: 'pending',
          createdById: opts.createdById,
        });
        result.successCount++;
      } catch (err: unknown) {
        result.errors.push({
          line: lineNum,
          error: `Gagal menyimpan rekaman baris ${lineNum}: ${err instanceof Error ? err.message : 'Unknown error'}`,
        });
      }
    }

    return result;
  }
}
