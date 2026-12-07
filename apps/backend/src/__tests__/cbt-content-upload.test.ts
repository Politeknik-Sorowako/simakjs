import { describe, expect, it } from 'bun:test';
import { unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { app } from '../app';
import { cbtExams, cbtQuestionBanks } from '../models/cbt-schema';
import { CbtProctorService } from '../services/cbt-proctor.service';
import { cbtDb } from '../utils/cbt-db';
import type { UserPayload } from '../utils/types';

const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=';

function makeFile(bytes: Uint8Array, name: string, type: string): File {
  return new File([bytes], name, { type });
}

async function seedContentExam(ownerUserId: number) {
  const timestamp = Date.now();
  const [bank] = await cbtDb
    .insert(cbtQuestionBanks)
    .values({ kode: `BANK_UP_${timestamp}`, judul: 'Bank Upload Konten', ownerUserId })
    .returning();
  const [exam] = await cbtDb
    .insert(cbtExams)
    .values({
      kodeUjian: `EXAM_UP_${timestamp}`,
      judul: 'Ujian Upload Konten',
      ownerUserId,
      durasiMenit: 60,
      bankId: bank.id,
    })
    .returning();
  return exam;
}

function ownerUser(id: number): UserPayload {
  return {
    id,
    email: `dosen${id}@example.com`,
    nama: `Dosen ${id}`,
    role: 'dosen',
    roles: ['dosen'],
  };
}

describe('CBT Content Asset Upload', () => {
  it('mengizinkan pemilik paket mengunggah gambar soal yang valid', async () => {
    const exam = await seedContentExam(9001);
    const result = await CbtProctorService.uploadExamContentAsset(
      exam.id,
      makeFile(new Uint8Array(Buffer.from(PNG_BASE64, 'base64')), 'soal.png', 'image/png'),
      ownerUser(9001),
    );

    expect(result.success).toBe(true);
    expect(result.isImage).toBe(true);
    expect(result.mimeType).toBe('image/png');
    expect(result.fileUrl).toContain('/storage/cbt-attachments/');

    const filename = result.fileUrl.split('/').pop() || '';
    const direct = await app.handle(new Request(`http://localhost/storage/cbt-attachments/${filename}`));
    expect(direct.status).toBe(200);
    expect(direct.headers.get('content-type')).toContain('image/png');

    const aliased = await app.handle(new Request(`http://localhost/api/storage/cbt-attachments/${filename}`));
    expect(aliased.status).toBe(200);

    await unlink(join(process.cwd(), 'storage', 'cbt-attachments', filename)).catch(() => undefined);
  });

  it('menolak dosen yang bukan pemilik paket', async () => {
    const exam = await seedContentExam(9002);
    await expect(
      CbtProctorService.uploadExamContentAsset(
        exam.id,
        makeFile(new Uint8Array(Buffer.from(PNG_BASE64, 'base64')), 'soal.png', 'image/png'),
        ownerUser(9999),
      ),
    ).rejects.toThrow(/Akses ditolak/i);
  });

  it('menolak berkas dengan ekstensi gambar tetapi isi bukan gambar', async () => {
    const exam = await seedContentExam(9003);
    await expect(
      CbtProctorService.uploadExamContentAsset(
        exam.id,
        makeFile(new TextEncoder().encode('bukan gambar'), 'palsu.png', 'image/png'),
        ownerUser(9003),
      ),
    ).rejects.toThrow(/Format berkas tidak didukung/i);
  });
});
