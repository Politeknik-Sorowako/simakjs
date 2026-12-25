import { mkdir, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { eq, ilike } from 'drizzle-orm';
import { dosen, mahasiswa, periodeAkademik } from '../models/schema';
import { BimbinganService } from '../services/bimbingan.service';
import { KhsService } from '../services/khs.service';
import { PelanggaranService } from '../services/pelanggaran.service';
import { PresensiService } from '../services/presensi.service';
import { SystemParameterService } from '../services/system-parameter.service';
import { db } from '../utils/db';
import { hasRole } from '../utils/role';
import type { UserPayload } from '../utils/types';
import { AuthContext } from '../utils/types';

export class BimbinganController {
  // Helper to map email to student profile ID
  private static async getMahasiswaIdByEmail(email: string): Promise<number | null> {
    const [mhs] = await db.select({ id: mahasiswa.id }).from(mahasiswa).where(ilike(mahasiswa.email, email));
    return mhs ? mhs.id : null;
  }

  // Helper to map email to dosen profile ID
  private static async getDosenIdByEmail(email: string): Promise<number | null> {
    const [dsn] = await db.select({ id: dosen.id }).from(dosen).where(eq(dosen.email, email));
    return dsn ? dsn.id : null;
  }

  // Otorisasi akses thread sesi: mahasiswa hanya sesi miliknya, dosen hanya binaannya.
  private static async authorizeSesiAccess(
    user: UserPayload,
    sesiId: number,
  ): Promise<{ viewerRole: 'mahasiswa' | 'staff' } | { error: string; status: number }> {
    const owner = await BimbinganService.getSesiWithOwner(sesiId);
    if (!owner) return { error: 'Sesi bimbingan tidak ditemukan.', status: 404 };

    if (hasRole(user, ['mahasiswa'])) {
      const myMhsId = await BimbinganController.getMahasiswaIdByEmail(user.email);
      if (!myMhsId || owner.mahasiswaId !== myMhsId) {
        return { error: 'Akses ditolak. Anda hanya dapat mengakses sesi bimbingan Anda sendiri.', status: 403 };
      }
      return { viewerRole: 'mahasiswa' };
    }

    if (hasRole(user, ['admin', 'prodi', 'super_admin', 'kemahasiswaan', 'wadir3', 'wadir1', 'direktur'])) {
      return { viewerRole: 'staff' };
    }

    if (hasRole(user, ['dosen'])) {
      const myDosenId = await BimbinganController.getDosenIdByEmail(user.email);
      const isPa = myDosenId !== null && owner.dosenId === myDosenId;
      if (!isPa) {
        const [mhs] = await db
          .select({ dosenPaId: mahasiswa.dosenPaId })
          .from(mahasiswa)
          .where(eq(mahasiswa.id, owner.mahasiswaId));
        if (!myDosenId || !mhs || mhs.dosenPaId !== myDosenId) {
          return { error: 'Akses ditolak. Dosen PA tidak cocok.', status: 403 };
        }
      }
      return { viewerRole: 'staff' };
    }

    return { error: 'Akses ditolak.', status: 403 };
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getByMhsId(ctx: AuthContext<any, any>): Promise<any> {
    const { params, query, set, getCurrentUser } = ctx;
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (hasRole(user, ['guest'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    const targetMhsId = parseInt(params.mhsId);
    if (isNaN(targetMhsId)) {
      set.status = 400;
      return { error: 'ID Mahasiswa tidak valid.' };
    }

    // RBAC check: Jika peran staf institusional/prodi, lewati validasi Dosen PA
    const isElevatedStaff = hasRole(user, [
      'admin',
      'super_admin',
      'prodi',
      'kaprodi',
      'kemahasiswaan',
      'wadir1',
      'wadir2',
      'wadir3',
      'direktur',
    ]);

    if (!isElevatedStaff) {
      if (hasRole(user, ['mahasiswa'])) {
        const myMhsId = await BimbinganController.getMahasiswaIdByEmail(user.email);
        if (!myMhsId || myMhsId !== targetMhsId) {
          set.status = 403;
          return { error: 'Akses ditolak. Anda hanya dapat mengakses bimbingan Anda sendiri.' };
        }
      } else if (hasRole(user, ['dosen'])) {
        const myDosenId = await BimbinganController.getDosenIdByEmail(user.email);
        const [mhs] = await db
          .select({ dosenPaId: mahasiswa.dosenPaId })
          .from(mahasiswa)
          .where(eq(mahasiswa.id, targetMhsId));

        if (!myDosenId || !mhs || mhs.dosenPaId !== myDosenId) {
          set.status = 403;
          return { error: 'Akses ditolak. Dosen PA tidak cocok.' };
        }
      }
    }

    try {
      const targetPeriodeId = query?.periodeId || undefined;
      const kategori = query?.kategori || 'PA';
      return await BimbinganService.getOrCreateBimbingan(targetMhsId, targetPeriodeId, kategori);
    } catch (err: unknown) {
      set.status = 400;
      return { error: err instanceof Error ? err.message : 'Gagal memproses bimbingan.' };
    }
  }

  static async createThreadMessage(ctx: AuthContext) {
    // biome-ignore lint/suspicious/noExplicitAny: Elysia context type inference
    const { params, body, set, getCurrentUser, server } = ctx as any;
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (hasRole(user, ['guest'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    const targetMhsId = parseInt(params.mhsId);
    if (isNaN(targetMhsId)) {
      set.status = 400;
      return { error: 'ID Mahasiswa tidak valid.' };
    }
    let senderRole: 'mahasiswa' | 'dosen' | 'admin' | 'prodi' = 'admin';

    // RBAC check
    if (hasRole(user, ['mahasiswa'])) {
      const myMhsId = await BimbinganController.getMahasiswaIdByEmail(user.email);
      if (!myMhsId || myMhsId !== targetMhsId) {
        set.status = 403;
        return { error: 'Akses ditolak. Anda hanya dapat mengirim pesan ke bimbingan Anda sendiri.' };
      }
      senderRole = 'mahasiswa';
    } else if (hasRole(user, ['admin', 'super_admin', 'kemahasiswaan', 'wadir3', 'wadir1', 'direktur'])) {
      senderRole = 'admin';
    } else if (hasRole(user, ['prodi', 'kaprodi'])) {
      senderRole = 'prodi';
    } else if (hasRole(user, ['dosen'])) {
      const myDosenId = await BimbinganController.getDosenIdByEmail(user.email);
      const [mhs] = await db
        .select({ dosenPaId: mahasiswa.dosenPaId })
        .from(mahasiswa)
        .where(eq(mahasiswa.id, targetMhsId));

      if (!myDosenId || !mhs || mhs.dosenPaId !== myDosenId) {
        set.status = 403;
        return { error: 'Akses ditolak. Dosen PA tidak cocok.' };
      }
      senderRole = 'dosen';
    }

    try {
      const bimbData = await BimbinganService.getOrCreateBimbingan(targetMhsId);
      const newMsg = await BimbinganService.addThreadMessage(bimbData.id, senderRole, body.pesan, body.tipe);

      // Publish live update to WebSocket subscribers
      if (server) {
        server.publish(
          `bimbingan-${bimbData.id}`,
          JSON.stringify({
            type: 'new_message',
            message: newMsg,
          }),
        );
      }

      set.status = 201;
      return newMsg;
    } catch (err: unknown) {
      set.status = 400;
      return { error: err instanceof Error ? err.message : 'Gagal mengirim pesan.' };
    }
  }

  static async uploadAttachment(ctx: AuthContext) {
    // biome-ignore lint/suspicious/noExplicitAny: Elysia context type inference
    const { params, request, set, getCurrentUser } = ctx as any;
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (hasRole(user, ['guest'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    const targetMhsId = parseInt(params.mhsId);
    if (isNaN(targetMhsId)) {
      set.status = 400;
      return { error: 'ID Mahasiswa tidak valid.' };
    }

    // Otorisasi: mahasiswa hanya bimbingannya sendiri, dosen hanya binaannya, staf elevated bebas.
    const isElevatedStaff = hasRole(user, [
      'admin',
      'super_admin',
      'prodi',
      'kaprodi',
      'kemahasiswaan',
      'wadir1',
      'wadir2',
      'wadir3',
      'direktur',
    ]);

    if (!isElevatedStaff) {
      if (hasRole(user, ['mahasiswa'])) {
        const myMhsId = await BimbinganController.getMahasiswaIdByEmail(user.email);
        if (!myMhsId || myMhsId !== targetMhsId) {
          set.status = 403;
          return { error: 'Akses ditolak. Anda hanya dapat melampirkan pada bimbingan Anda sendiri.' };
        }
      } else if (hasRole(user, ['dosen'])) {
        const myDosenId = await BimbinganController.getDosenIdByEmail(user.email);
        const [mhs] = await db
          .select({ dosenPaId: mahasiswa.dosenPaId })
          .from(mahasiswa)
          .where(eq(mahasiswa.id, targetMhsId));
        if (!myDosenId || !mhs || mhs.dosenPaId !== myDosenId) {
          set.status = 403;
          return { error: 'Akses ditolak. Dosen PA tidak cocok.' };
        }
      }
    }

    try {
      const formData = await request.formData();
      const file = formData.get('file');
      if (!(file instanceof File) || file.size === 0) {
        set.status = 400;
        return { error: 'File lampiran tidak ditemukan.' };
      }

      const allowedMime = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];
      const allowedExt = ['.pdf', '.jpg', '.jpeg', '.png', '.webp'];
      const ext = extname(file.name).toLowerCase();
      if (!allowedExt.includes(ext) || (file.type && !allowedMime.includes(file.type))) {
        set.status = 400;
        return { error: 'Format lampiran harus PDF atau gambar (jpg, jpeg, png, webp).' };
      }

      const maxMb = (await SystemParameterService.getNumber('MAX_BIMBINGAN_ATTACHMENT_MB')) || 2;
      if (file.size > maxMb * 1024 * 1024) {
        set.status = 400;
        return { error: `Ukuran lampiran maksimal ${maxMb} MB.` };
      }

      const storageDir = join(process.cwd(), 'storage', 'bimbingan-attachments');
      await mkdir(storageDir, { recursive: true });

      const base = file.name
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-zA-Z0-9._-]/g, '-')
        .slice(0, 60);
      const safeFilename = `${targetMhsId}-${Date.now()}-${base}${ext}`;
      await writeFile(join(storageDir, safeFilename), new Uint8Array(await file.arrayBuffer()));

      const bimbData = await BimbinganService.getOrCreateBimbingan(targetMhsId);
      const attachment = await BimbinganService.addAttachment({
        bimbinganId: bimbData.id,
        fileUrl: `/storage/bimbingan-attachments/${safeFilename}`,
        fileName: file.name,
        fileSize: file.size,
        fileType: file.type || 'application/octet-stream',
        uploadedBy: user.id,
      });

      set.status = 201;
      return attachment;
    } catch (err: unknown) {
      set.status = 400;
      return { error: err instanceof Error ? err.message : 'Gagal mengunggah lampiran bimbingan.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async updateBimbingan({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (hasRole(user, ['guest'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    if (hasRole(user, ['mahasiswa'])) {
      set.status = 403;
      return { error: 'Akses ditolak. Mahasiswa tidak diizinkan mengubah status bimbingan.' };
    }

    const targetMhsId = parseInt(params.mhsId);
    if (isNaN(targetMhsId)) {
      set.status = 400;
      return { error: 'ID Mahasiswa tidak valid.' };
    }

    // If Dosen, check if they are the PA
    if (hasRole(user, ['dosen'])) {
      const myDosenId = await BimbinganController.getDosenIdByEmail(user.email);
      const [mhs] = await db
        .select({ dosenPaId: mahasiswa.dosenPaId })
        .from(mahasiswa)
        .where(eq(mahasiswa.id, targetMhsId));

      if (!myDosenId || !mhs || mhs.dosenPaId !== myDosenId) {
        set.status = 403;
        return { error: 'Akses ditolak. Anda bukan Dosen PA mahasiswa ini.' };
      }
    }

    try {
      const bimbData = await BimbinganService.getOrCreateBimbingan(targetMhsId);
      const updated = await BimbinganService.updateBimbingan(bimbData.id, body);
      return updated;
    } catch (err: unknown) {
      set.status = 400;
      return { error: err instanceof Error ? err.message : 'Gagal memperbarui bimbingan.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async markAsRead(ctx: AuthContext<any, any>): Promise<any> {
    const { params, set, getCurrentUser } = ctx;
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (hasRole(user, ['guest'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    const targetMhsId = parseInt(params.mhsId);
    if (isNaN(targetMhsId)) {
      set.status = 400;
      return { error: 'ID Mahasiswa tidak valid.' };
    }

    // Ownership check: mahasiswa hanya bisa menandai bimbingan miliknya sendiri.
    if (hasRole(user, ['mahasiswa'])) {
      const myMhsId = await BimbinganController.getMahasiswaIdByEmail(user.email);
      if (!myMhsId || myMhsId !== targetMhsId) {
        set.status = 403;
        return { error: 'Akses ditolak. Anda hanya dapat menandai bimbingan Anda sendiri.' };
      }
    } else if (hasRole(user, ['dosen'])) {
      const myDosenId = await BimbinganController.getDosenIdByEmail(user.email);
      const [mhs] = await db
        .select({ dosenPaId: mahasiswa.dosenPaId })
        .from(mahasiswa)
        .where(eq(mahasiswa.id, targetMhsId));
      if (!myDosenId || !mhs || mhs.dosenPaId !== myDosenId) {
        set.status = 403;
        return { error: 'Akses ditolak. Dosen PA tidak cocok.' };
      }
    }

    try {
      // Hanya menandai bimbingan yang sudah ada sebagai dibaca — tidak membuat record baru.
      return await BimbinganService.markAllReadByMahasiswa(targetMhsId);
    } catch (err: unknown) {
      set.status = 400;
      return { error: err instanceof Error ? err.message : 'Gagal memperbarui status dibaca.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getMonitoring({ query, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'dosen', 'prodi'])) {
      set.status = 403;
      return { error: 'Akses ditolak. Hanya Admin, Prodi, atau Dosen yang dapat mengakses monitoring.' };
    }

    let dosenId: number | undefined = undefined;
    if (hasRole(user, ['dosen'])) {
      const dId = await BimbinganController.getDosenIdByEmail(user.email);
      dosenId = dId || undefined;
    }

    const kategori = query?.kategori || undefined;
    return await BimbinganService.getMonitoringBimbingan(dosenId, kategori);
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getRekapBkd({ query, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (hasRole(user, ['guest'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    let dosenId: number | null = null;
    if (hasRole(user, ['dosen'])) {
      dosenId = await BimbinganController.getDosenIdByEmail(user.email);
      if (!dosenId) {
        set.status = 400;
        return { error: 'Profil Dosen Anda tidak ditemukan.' };
      }
    } else {
      dosenId = query?.dosenId ? parseInt(query.dosenId) : null;
    }

    try {
      const periodeId = query?.periodeId || undefined;
      const kategori = query?.kategori || undefined;
      const data = await BimbinganService.getRekapBimbinganDosen(dosenId || undefined, periodeId, kategori);
      return { data };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mengambil rekap BKD.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getAkademikSummary(ctx: AuthContext<any, any>) {
    const { params, set, getCurrentUser } = ctx;
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (hasRole(user, ['guest'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    const mhsId = parseInt(params.mhsId);
    if (isNaN(mhsId)) {
      set.status = 400;
      return { error: 'ID Mahasiswa tidak valid.' };
    }

    // RBAC check: mahasiswa hanya melihat data sendiri; dosen hanya untuk binaannya (Dosen PA); staf elevated bebas.
    const isElevatedStaff = hasRole(user, [
      'admin',
      'super_admin',
      'prodi',
      'kaprodi',
      'kemahasiswaan',
      'wadir1',
      'wadir2',
      'wadir3',
      'direktur',
    ]);

    if (!isElevatedStaff) {
      if (hasRole(user, ['mahasiswa'])) {
        const myMhsId = await BimbinganController.getMahasiswaIdByEmail(user.email);
        if (!myMhsId || myMhsId !== mhsId) {
          set.status = 403;
          return { error: 'Akses ditolak. Anda hanya dapat mengakses data akademik Anda sendiri.' };
        }
      } else if (hasRole(user, ['dosen'])) {
        const myDosenId = await BimbinganController.getDosenIdByEmail(user.email);
        const [mhs] = await db
          .select({ dosenPaId: mahasiswa.dosenPaId })
          .from(mahasiswa)
          .where(eq(mahasiswa.id, mhsId));
        if (!myDosenId || !mhs || mhs.dosenPaId !== myDosenId) {
          set.status = 403;
          return { error: 'Akses ditolak. Anda bukan Dosen PA mahasiswa ini.' };
        }
      }
    }

    try {
      const isMahasiswa = hasRole(user, ['mahasiswa']);
      let sisaKompensasi = 0;
      try {
        const komDetail = await PresensiService.getKompensasiDetail(mhsId);
        sisaKompensasi = isMahasiswa ? Math.max(0, komDetail.summary.sisaKompensasi) : komDetail.summary.sisaKompensasi;
      } catch (e) {}

      let poinPelanggaran = 0;
      let pelanggaranPredikat = '-';
      let degradasiNilaiSikap = 0;
      let statusAkumulatif = 'Siaga';
      let poinSemesterBerjalan = 0;
      let predikatSemesterBerjalan = '-';
      let statusSemesterBerjalan = '-';

      try {
        const pelDetail = await PelanggaranService.getPelanggaranByMahasiswa(mhsId);
        poinPelanggaran = pelDetail.totalPoin;
        pelanggaranPredikat = pelDetail.predikat;
        degradasiNilaiSikap = pelDetail.degradasiNilaiSikap ?? 0;
        statusAkumulatif = pelDetail.statusAkumulatif || 'Siaga';
        poinSemesterBerjalan = pelDetail.poinSemesterBerjalan ?? 0;
        predikatSemesterBerjalan = pelDetail.predikatSemesterBerjalan || '-';
        statusSemesterBerjalan = pelDetail.statusSemesterBerjalan || '-';
      } catch (e) {}

      const activePeriode = await BimbinganService.getActivePeriode();
      let ipsSemesterLalu = 0;
      let ipk = 0;

      if (activePeriode) {
        const periodes = await db.select().from(periodeAkademik).orderBy(periodeAkademik.id);

        const activeIdx = periodes.findIndex((p) => p.id === activePeriode.id);
        if (activeIdx > 0) {
          const prevPeriode = periodes[activeIdx - 1];
          try {
            const prevKhs = await KhsService.getKhs(mhsId, prevPeriode.id, isMahasiswa);
            ipsSemesterLalu = prevKhs.summary.ipSemester;
          } catch (e) {}
        }
      }

      try {
        const activePId = activePeriode?.id || '20251';
        const currentKhs = await KhsService.getKhs(mhsId, activePId, isMahasiswa);
        ipk = currentKhs.summary.ipk;
      } catch (e) {}

      return {
        sisaKompensasi,
        poinPelanggaran,
        pelanggaranPredikat,
        degradasiNilaiSikap,
        statusAkumulatif,
        poinSemesterBerjalan,
        predikatSemesterBerjalan,
        statusSemesterBerjalan,
        ipk,
        ipsSemesterLalu,
      };
    } catch (err: unknown) {
      set.status = 400;
      return { error: err instanceof Error ? err.message : 'Gagal memproses data akademik.' };
    }
  }

  static async addSesi(ctx: AuthContext) {
    // biome-ignore lint/suspicious/noExplicitAny: Elysia context type inference
    const { params, body, set, getCurrentUser } = ctx as any;
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (hasRole(user, ['guest'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    const mhsId = parseInt(params.mhsId);
    if (isNaN(mhsId)) {
      set.status = 400;
      return { error: 'ID Mahasiswa tidak valid.' };
    }

    try {
      const isMahasiswa = hasRole(user, ['mahasiswa']);
      const bimb = await BimbinganService.getOrCreateBimbingan(mhsId);
      const newSesi = await BimbinganService.addSesiBimbingan(
        bimb.id,
        {
          pertemuanKe: body.pertemuanKe,
          tanggalBimbingan: body.tanggalBimbingan,
          topikBimbingan: body.topikBimbingan || body.permasalahan,
          permasalahan: body.permasalahan || body.topikBimbingan,
          solusi: body.solusi,
          statusBkd: body.statusBkd ?? true,
          kategoriId: body.kategoriId ? Number(body.kategoriId) : null,
        },
        isMahasiswa,
      );
      set.status = 201;
      return newSesi;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal membuat sesi bimbingan.' };
    }
  }

  static async updateSesi(ctx: AuthContext) {
    // biome-ignore lint/suspicious/noExplicitAny: Elysia context type inference
    const { params, body, set, getCurrentUser } = ctx as any;
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (hasRole(user, ['guest'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    const sesiId = parseInt(params.sesiId);
    if (isNaN(sesiId)) {
      set.status = 400;
      return { error: 'ID Sesi tidak valid.' };
    }

    try {
      // Mahasiswa hanya boleh mengisi/mengubah respons mahasiswa pada sesi miliknya.
      if (hasRole(user, ['mahasiswa'])) {
        const myMhsId = await BimbinganController.getMahasiswaIdByEmail(user.email);
        const owner = await BimbinganService.getSesiWithOwner(sesiId);
        if (!myMhsId || !owner || owner.mahasiswaId !== myMhsId) {
          set.status = 403;
          return { error: 'Akses ditolak. Anda hanya dapat merespons sesi bimbingan Anda sendiri.' };
        }

        const hasNonResponsField =
          body.pertemuanKe !== undefined ||
          body.tanggalBimbingan !== undefined ||
          body.topikBimbingan !== undefined ||
          body.permasalahan !== undefined ||
          body.solusi !== undefined ||
          body.statusBkd !== undefined ||
          body.kategoriId !== undefined;
        if (hasNonResponsField) {
          set.status = 403;
          return { error: 'Akses ditolak. Mahasiswa hanya dapat mengisi respons bimbingan.' };
        }

        const respons =
          body.responsMahasiswa === undefined || body.responsMahasiswa === null ? null : String(body.responsMahasiswa);
        const updatedRespons = await BimbinganService.updateSesiBimbingan(sesiId, {
          responsMahasiswa: respons,
        });
        return updatedRespons;
      }

      const data: Record<string, unknown> = {};
      if (body.pertemuanKe !== undefined) data.pertemuanKe = body.pertemuanKe;
      if (body.tanggalBimbingan !== undefined) data.tanggalBimbingan = body.tanggalBimbingan;
      if (body.topikBimbingan !== undefined || body.permasalahan !== undefined) {
        data.topikBimbingan = body.topikBimbingan !== undefined ? body.topikBimbingan : body.permasalahan;
        data.permasalahan = data.topikBimbingan;
      }
      if (body.solusi !== undefined) data.solusi = body.solusi;
      if (body.statusBkd !== undefined) data.statusBkd = body.statusBkd;
      if (body.kategoriId !== undefined) data.kategoriId = body.kategoriId ? Number(body.kategoriId) : null;

      const updated = await BimbinganService.updateSesiBimbingan(sesiId, data);
      return updated;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal meng-update sesi bimbingan.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getSesiBalasan(ctx: AuthContext<any, any>): Promise<any> {
    const { params, set, getCurrentUser } = ctx;
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (hasRole(user, ['guest'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    const sesiId = parseInt(params.sesiId);
    if (isNaN(sesiId)) {
      set.status = 400;
      return { error: 'ID Sesi tidak valid.' };
    }

    try {
      const auth = await BimbinganController.authorizeSesiAccess(user, sesiId);
      if ('error' in auth) {
        set.status = auth.status;
        return { error: auth.error };
      }
      await BimbinganService.markSesiBalasanRead(sesiId, auth.viewerRole);
      const data = await BimbinganService.getSesiBalasan(sesiId);
      return { data };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mengambil balasan sesi bimbingan.' };
    }
  }

  static async createSesiBalasan(ctx: AuthContext) {
    // biome-ignore lint/suspicious/noExplicitAny: Elysia context type inference
    const { params, body, set, getCurrentUser } = ctx as any;
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (hasRole(user, ['guest'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    const sesiId = parseInt(params.sesiId);
    if (isNaN(sesiId)) {
      set.status = 400;
      return { error: 'ID Sesi tidak valid.' };
    }

    try {
      const auth = await BimbinganController.authorizeSesiAccess(user, sesiId);
      if ('error' in auth) {
        set.status = auth.status;
        return { error: auth.error };
      }

      const pesan = String(body?.pesan ?? '').trim();
      if (!pesan) {
        set.status = 400;
        return { error: 'Pesan balasan wajib diisi.' };
      }

      let senderRole: 'mahasiswa' | 'dosen' | 'admin' | 'prodi' = 'admin';
      if (hasRole(user, ['mahasiswa'])) senderRole = 'mahasiswa';
      else if (hasRole(user, ['dosen'])) senderRole = 'dosen';
      else if (hasRole(user, ['prodi'])) senderRole = 'prodi';

      const created = await BimbinganService.addSesiBalasan(sesiId, senderRole, pesan);
      set.status = 201;
      return created;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mengirim balasan sesi bimbingan.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async markSesiRead(ctx: AuthContext<any, any>): Promise<any> {
    const { params, set, getCurrentUser } = ctx;
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (hasRole(user, ['guest'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    const sesiId = parseInt(params.sesiId);
    if (isNaN(sesiId)) {
      set.status = 400;
      return { error: 'ID Sesi tidak valid.' };
    }

    try {
      const auth = await BimbinganController.authorizeSesiAccess(user, sesiId);
      if ('error' in auth) {
        set.status = auth.status;
        return { error: auth.error };
      }
      return await BimbinganService.markSesiBalasanRead(sesiId, auth.viewerRole);
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menandai sesi sebagai dibaca.' };
    }
  }

  static async deleteSesi(ctx: AuthContext) {
    const { params, set, getCurrentUser } = ctx;
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (hasRole(user, ['guest'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    const sesiId = parseInt(params.sesiId);
    if (isNaN(sesiId)) {
      set.status = 400;
      return { error: 'ID Sesi tidak valid.' };
    }

    try {
      const deleted = await BimbinganService.deleteSesiBimbingan(sesiId);
      return deleted;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menghapus sesi bimbingan.' };
    }
  }

  static async clearChat(ctx: AuthContext) {
    const { params, set, getCurrentUser } = ctx;
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (hasRole(user, ['guest'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    const mhsId = parseInt(params.mhsId);
    if (isNaN(mhsId)) {
      set.status = 400;
      return { error: 'ID Mahasiswa tidak valid.' };
    }

    try {
      const bimb = await BimbinganService.getOrCreateBimbingan(mhsId);
      const res = await BimbinganService.clearChatThread(bimb.id);
      return res;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mengosongkan chat thread.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getMonitoringLengkap(ctx: AuthContext<any, any>): Promise<any> {
    const { query, set, getCurrentUser } = ctx;
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'prodi', 'dosen', 'super_admin', 'kemahasiswaan', 'wadir3', 'wadir1', 'direktur'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    try {
      const prodiRaw = query?.prodiId ?? query?.programStudiId;
      const SORTABLE_FIELDS = ['nim', 'nama', 'dosenPa', 'prodi', 'totalSesi'];
      const sortByRaw = query?.sortBy ? String(query.sortBy) : undefined;
      const sortBy = sortByRaw && SORTABLE_FIELDS.includes(sortByRaw) ? sortByRaw : undefined;
      const sortOrderRaw = query?.sortOrder ? String(query.sortOrder) : undefined;
      const sortOrder = sortBy && sortOrderRaw === 'desc' ? 'desc' : 'asc';
      const filter = {
        periodeId: query?.periodeId ? String(query.periodeId) : undefined,
        prodiId: prodiRaw ? parseInt(String(prodiRaw)) : undefined,
        dosenPaId: query?.dosenPaId ? parseInt(String(query.dosenPaId)) : undefined,
        kategori: query?.kategori ? String(query.kategori) : undefined,
        search: query?.search ? String(query.search) : undefined,
        page: query?.page ? parseInt(String(query.page)) : 1,
        limit: query?.limit ? parseInt(String(query.limit)) : 10,
        sortBy,
        sortOrder: sortBy ? (sortOrder as 'asc' | 'desc') : undefined,
      };
      const result = await BimbinganService.getMonitoringBimbinganLengkap(filter);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mengambil data monitoring bimbingan.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async lookupBimbingan(ctx: AuthContext<any, any>): Promise<any> {
    const { params, set, getCurrentUser } = ctx;
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }

    const id = parseInt(params.id);
    if (isNaN(id)) {
      set.status = 400;
      return { error: 'ID bimbingan tidak valid' };
    }

    try {
      const bimb = await BimbinganService.getBimbinganById(id);
      if (!bimb) {
        set.status = 404;
        return { error: 'Data bimbingan tidak ditemukan' };
      }
      return { id: bimb.id, mahasiswaId: bimb.mahasiswaId, periodeId: bimb.periodeId };
    } catch (e: unknown) {
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Gagal mencari bimbingan' };
    }
  }
}
