import { CbtGradingService } from '../services/cbt-grading.service';
import { CbtProctorService } from '../services/cbt-proctor.service';
import { CbtSyncService } from '../services/cbt-sync.service';
import { getDosenAllowedKelasIds, getDosenIdByEmail, guardKelasScope, isPrivilegedScope } from '../utils/dosen-scope';
import { isStaff, isSuperAdminOrAdmin } from '../utils/role';
import type { AuthContext } from '../utils/types';

export class CbtProctorGradingController {
  /**
   * Mengambil daftar seluruh jadwal sesi ujian CBT untuk Manajemen
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getAllSchedules({ set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const data = await CbtProctorService.getAllSchedules(user);
      return { success: true, data };
    } catch (e: unknown) {
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Gagal memuat daftar jadwal CBT.' };
    }
  }

  /**
   * Mengambil data ruang live monitoring pengawas
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getProctorRoom({ params, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      if (Number.isNaN(scheduleId)) {
        set.status = 400;
        return { error: 'ID jadwal sesi ujian tidak valid.' };
      }

      const data = await CbtProctorService.getProctorRoomOverview(scheduleId, user);
      return { success: true, data };
    } catch (e: unknown) {
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Gagal memuat ruang pengawas CBT.' };
    }
  }

  /**
   * Buka kunci layar peserta yang terkunci
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async unlockParticipant({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      await CbtProctorService.verifyScheduleAccess(scheduleId, user);
      const attemptId = Number(body?.attemptId);
      const reason = body?.reason;

      const result = await CbtProctorService.unlockParticipant(
        scheduleId,
        attemptId,
        user.id,
        user.nama || user.email || 'Pengawas',
        reason,
      );

      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal membuka kunci peserta.' };
    }
  }

  /**
   * Melanjutkan peserta yang tidak sengaja submit dengan sisa waktu terakhir.
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async resumeSubmittedAttempt({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      await CbtProctorService.verifyScheduleAccess(scheduleId, user);

      const result = await CbtProctorService.resumeSubmittedAttempt({
        scheduleId,
        attemptId: Number(body?.attemptId),
        proctorUserId: user.id,
        proctorName: user.nama || user.email || 'Pengawas',
        reason: body?.reason,
      });

      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal melanjutkan peserta.' };
    }
  }

  /**
   * Tambah kompensasi waktu pengerjaan
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async addExtraTime({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      await CbtProctorService.verifyScheduleAccess(scheduleId, user);
      const attemptId = body?.attemptId ? Number(body.attemptId) : undefined;
      const extraMinutes = Number(body?.extraMinutes) || 5;
      const reason = body?.reason;

      const result = await CbtProctorService.addExtraTime(
        scheduleId,
        attemptId,
        extraMinutes,
        user.id,
        user.nama || user.email || 'Pengawas',
        reason,
      );

      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menambahkan waktu ujian.' };
    }
  }

  /**
   * Kumpulkan ujian peserta secara paksa (Force Submit - Per Peserta atau Serentak)
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async forceSubmit({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      await CbtProctorService.verifyScheduleAccess(scheduleId, user);
      const attemptId = body?.attemptId !== undefined ? Number(body.attemptId) : undefined;
      const reason = body?.reason;

      const result = await CbtProctorService.forceSubmitAttempt(
        scheduleId,
        attemptId,
        user.id,
        user.nama || user.email || 'Pengawas',
        reason,
      );

      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mengumpulkan ujian peserta.' };
    }
  }

  /**
   * Menjeda ujian (Per Peserta atau Serentak Seluruh Peserta)
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async pauseExam({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      await CbtProctorService.verifyScheduleAccess(scheduleId, user);
      const attemptId = body?.attemptId !== undefined ? Number(body.attemptId) : undefined;
      const reason = body?.reason;

      const result = await CbtProctorService.pauseExam(
        scheduleId,
        attemptId,
        user.id,
        user.nama || user.email || 'Pengawas',
        reason,
        body?.freezeTimer !== false,
      );

      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menjeda ujian.' };
    }
  }

  /**
   * Melanjutkan ujian yang terjeda (Per Peserta atau Serentak Seluruh Peserta)
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async resumeExam({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      await CbtProctorService.verifyScheduleAccess(scheduleId, user);
      const attemptId = body?.attemptId !== undefined ? Number(body.attemptId) : undefined;
      const reason = body?.reason;

      const result = await CbtProctorService.resumeExam(
        scheduleId,
        attemptId,
        user.id,
        user.nama || user.email || 'Pengawas',
        reason,
      );

      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal melanjutkan ujian.' };
    }
  }

  /**
   * Menjeda timer khusus seluruh peserta yang idle / terputus koneksi
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async pauseIdleParticipants({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      await CbtProctorService.verifyScheduleAccess(scheduleId, user);
      const thresholdSeconds = body?.idleThresholdSeconds !== undefined ? Number(body.idleThresholdSeconds) : 120;
      const reason = body?.reason;

      const result = await CbtProctorService.pauseIdleParticipants(
        scheduleId,
        user.id,
        user.nama || user.email || 'Pengawas',
        thresholdSeconds,
        reason,
      );

      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menjeda peserta idle.' };
    }
  }

  /**
   * Reset sesi pengerjaan peserta agar dapat memulai kembali
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async resetAttempt({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      await CbtProctorService.verifyScheduleAccess(scheduleId, user);
      const attemptId = Number(body?.attemptId);
      const reason = body?.reason;

      const result = await CbtProctorService.resetAttempt(
        scheduleId,
        attemptId,
        user.id,
        user.nama || user.email || 'Pengawas',
        reason,
      );

      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal me-reset sesi pengerjaan.' };
    }
  }

  /**
   * Mengizinkan peserta berpindah perangkat (reset device binding)
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async resetDevice({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      await CbtProctorService.verifyScheduleAccess(scheduleId, user);
      const attemptId = Number(body?.attemptId);
      const reason = body?.reason;

      const result = await CbtProctorService.resetParticipantDevice(
        scheduleId,
        attemptId,
        user.id,
        user.nama || user.email || 'Pengawas',
        reason,
      );

      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal membuka izin pindah perangkat.' };
    }
  }

  /**
   * Mengambil riwayat pelanggaran (Cheat Audit Log)
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getCheatLogs({ params, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      await CbtProctorService.verifyScheduleAccess(scheduleId, user);
      const attemptId = Number(params?.attemptId);

      const data = await CbtProctorService.getCheatLogs(scheduleId, attemptId);
      return { success: true, data };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memuat log audit pelanggaran.' };
    }
  }

  /**
   * Regenerate token ruangan baru (Otomatis atau Manual)
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async regenerateRoomToken({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      await CbtProctorService.verifyScheduleAccess(scheduleId, user);
      const result = await CbtProctorService.regenerateRoomToken(scheduleId, body?.customToken);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memperbarui token ruangan.' };
    }
  }

  /**
   * Menambahkan peserta baru ke jadwal sesi ujian
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async addParticipant({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      await CbtProctorService.verifyScheduleAccess(scheduleId, user);
      const result = await CbtProctorService.addParticipant(scheduleId, body);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menambahkan peserta.' };
    }
  }

  /**
   * Menambahkan peserta secara massal (bulk import dari kelas atau paste multi-baris)
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async addParticipantsBulk({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      await CbtProctorService.verifyScheduleAccess(scheduleId, user);
      const result = await CbtProctorService.addParticipantsBulk(scheduleId, body);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menambahkan peserta secara massal.' };
    }
  }

  /**
   * Mengambil daftar paket soal pada sebuah sesi ujian (multi-paket).
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getSchedulePackages({ params, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      await CbtProctorService.verifyScheduleAccess(scheduleId, user);
      const packages = await CbtProctorService.getSchedulePackages(scheduleId);
      return { packages };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memuat paket soal sesi.' };
    }
  }

  /**
   * Menyinkronkan daftar paket soal sesi (tambah/ubah/hapus).
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async updateSchedulePackages({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      const packages = Array.isArray(body?.packages) ? body.packages : [];
      if (packages.length === 0) {
        set.status = 400;
        return { error: 'Daftar paket soal wajib diisi minimal satu.' };
      }

      const result = await CbtProctorService.syncSchedulePackages(scheduleId, packages, user);
      return {
        success: true,
        message: `Daftar paket sesi diperbarui (${result.length} paket).`,
        packages: result,
      };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memperbarui paket soal sesi.' };
    }
  }

  /**
   * Memetakan peserta terpilih ke paket soal tertentu.
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async assignParticipantsExam({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      const participantIds = Array.isArray(body?.participantIds) ? body.participantIds : [];
      const examId = body?.examId === null || body?.examId === undefined ? null : Number(body.examId);

      const result = await CbtProctorService.assignParticipantsExam(scheduleId, participantIds, examId, user);
      return {
        ...result,
        message: `Paket soal ${result.updated} peserta berhasil diperbarui.`,
      };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memetakan paket soal peserta.' };
    }
  }

  /**
   * Memetakan paket soal berdasarkan daftar nomor peserta (paste NIM).
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async assignParticipantsExamByNomor({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      const rawNomor = body?.nomorPeserta;
      const nomorPeserta = Array.isArray(rawNomor) ? rawNomor.map(String) : [String(rawNomor ?? '')];
      const examId = body?.examId === null || body?.examId === undefined ? null : Number(body.examId);

      const result = await CbtProctorService.assignParticipantsExamByNomor(scheduleId, nomorPeserta, examId, user);
      return {
        ...result,
        message:
          `${result.updated} peserta dipetakan ke paket.` +
          (result.notFound.length > 0 ? ` ${result.notFound.length} nomor tidak ditemukan.` : ''),
      };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memetakan paket soal peserta.' };
    }
  }

  /**
   * Mengeluarkan / menghapus peserta dari jadwal sesi ujian
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async removeParticipant({ params, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      await CbtProctorService.verifyScheduleAccess(scheduleId, user);
      const participantId = Number(params?.participantId);
      const result = await CbtProctorService.removeParticipant(scheduleId, participantId);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mengeluarkan peserta.' };
    }
  }

  /**
   * Aksi massal pengawas untuk peserta terpilih di Live Proctor.
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async bulkParticipantAction({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      if (!Number.isInteger(scheduleId) || scheduleId <= 0) {
        set.status = 400;
        return { error: 'ID jadwal sesi tidak valid.' };
      }

      await CbtProctorService.verifyScheduleAccess(scheduleId, user);

      const result = await CbtProctorService.bulkParticipantAction(
        scheduleId,
        {
          action: body?.action,
          attemptIds: body?.attemptIds,
          participantIds: body?.participantIds,
          extraMinutes: body?.extraMinutes !== undefined ? Number(body.extraMinutes) : undefined,
          freezeTimer: body?.freezeTimer,
          reason: body?.reason,
        },
        user.id,
        user.nama || user.email || 'Pengawas',
      );

      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses aksi massal peserta.' };
    }
  }

  /**
   * Men-generate PIN acak untuk peserta ujian (khususnya non-SIMAK)
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async generateParticipantPins({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      const result = await CbtProctorService.generateParticipantPins(scheduleId, body || {}, user);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal men-generate PIN peserta.' };
    }
  }

  /**
   * Memberikan atau mencabut dispensasi batasan proctor kepada peserta tertentu
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async setParticipantProctorOverride({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      const result = await CbtProctorService.setParticipantProctorOverride(scheduleId, body, user);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memperbarui dispensasi proctor peserta.' };
    }
  }

  /**
   * Mengunduh daftar PIN peserta sesi ujian (CSV)
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async exportParticipantPinsCsv({ params, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      const csvStr = await CbtProctorService.exportParticipantPinsCsv(scheduleId, user);

      set.headers['Content-Type'] = 'text/csv; charset=utf-8';
      set.headers['Content-Disposition'] = `attachment; filename="daftar-pin-cbt-sesi-${scheduleId}.csv"`;
      return csvStr;
    } catch (e: unknown) {
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Gagal mengekspor CSV PIN peserta.' };
    }
  }

  /**
   * Mengambil data untuk cetak kartu peserta ujian CBT
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getParticipantCards({ params, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      const data = await CbtProctorService.getParticipantCards(scheduleId, user);
      return { success: true, data };
    } catch (e: unknown) {
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Gagal memuat kartu peserta ujian.' };
    }
  }

  /**
   * Daftar dosen pemeriksa esai + kandidat (admin only)
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getEssayGraders({ params, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }
      const data = await CbtProctorService.getEssayGraderAssignments(Number(params?.scheduleId), user);
      return { success: true, data };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memuat pemeriksa esai.' };
    }
  }

  /**
   * Simpan daftar dosen pemeriksa esai (admin only)
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async setEssayGraders({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }
      const userIds = Array.isArray(body?.userIds) ? body.userIds.map((id: unknown) => Number(id)) : [];
      const data = await CbtProctorService.setEssayGraderAssignments(Number(params?.scheduleId), userIds, user);
      return { success: true, message: 'Pemeriksa esai berhasil disimpan.', data };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menyimpan pemeriksa esai.' };
    }
  }

  /**
   * Mengambil rekapitulasi nilai ujian
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getGradingOverview({ params, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      const { schedule, accessRole } = await CbtProctorService.verifyScheduleGradingAccess(scheduleId, user);
      const data = await CbtGradingService.getScheduleGradingOverview(scheduleId);
      const canSyncScores =
        isSuperAdminOrAdmin(user) ||
        (schedule.kelasKuliahId ? (await guardKelasScope(user, schedule.kelasKuliahId)) === null : false);
      return {
        success: true,
        data: {
          ...data,
          accessRole,
          canSyncScores,
          syncScopeMessage: 'Sinkronisasi nilai hanya tersedia untuk kelas yang Anda ampu.',
        },
      };
    } catch (e: unknown) {
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Gagal memuat ikhtisar penilaian.' };
    }
  }

  /**
   * Mengambil butir jawaban esai yang butuh dikoreksi
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getPendingEssays({ params, query, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      await CbtProctorService.verifyScheduleGradingAccess(scheduleId, user);
      const questionId = query?.questionId ? Number(query.questionId) : undefined;

      const data = await CbtGradingService.getPendingEssaysForGrading(scheduleId, questionId);
      return { success: true, data };
    } catch (e: unknown) {
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Gagal memuat lembar koreksi esai.' };
    }
  }

  /**
   * Menginput nilai butir jawaban esai
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async gradeEssay({ body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const attemptAnswerId = Number(body?.attemptAnswerId);
      const score = Number(body?.score);
      const feedback = body?.feedback;

      const scheduleId = await CbtGradingService.getScheduleIdByAnswerId(attemptAnswerId);
      await CbtProctorService.verifyScheduleGradingAccess(scheduleId, user);

      const result = await CbtGradingService.gradeEssayAnswer({
        attemptAnswerId,
        graderUserId: user.id,
        score,
        feedback,
      });

      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menyimpan nilai esai.' };
    }
  }

  /**
   * Impor skor esai/isian singkat secara batch (maks. 500 baris).
   * Partial success: baris tidak valid dilaporkan tanpa membatalkan baris lain.
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async batchGradeEssays({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      await CbtProctorService.verifyScheduleGradingAccess(scheduleId, user);

      const items = (Array.isArray(body?.items) ? body.items : []).map(
        (item: { attemptAnswerId?: unknown; score?: unknown; feedback?: unknown }) => ({
          attemptAnswerId: Number(item.attemptAnswerId),
          score: Number(item.score),
          feedback: typeof item.feedback === 'string' ? item.feedback : undefined,
        }),
      );

      const result = await CbtGradingService.batchGradeEssayAnswers({
        scheduleId,
        graderUserId: user.id,
        items,
      });

      return { success: true, data: result };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mengimpor skor esai.' };
    }
  }

  /**
   * Mengambil detail lembar review pengerjaan jawaban peserta per butir soal
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getAttemptReview({ params, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      await CbtProctorService.verifyScheduleGradingAccess(scheduleId, user);
      const attemptId = Number(params?.attemptId);

      const data = await CbtGradingService.getAttemptReviewDetail(scheduleId, attemptId);
      return { success: true, data };
    } catch (e: unknown) {
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Gagal memuat lembar review jawaban peserta.' };
    }
  }

  /**
   * Mengambil analisis psikometrik kualitas butir soal (Classical Test Theory)
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getItemAnalysis({ params, query, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      await CbtProctorService.verifyScheduleGradingAccess(scheduleId, user);

      const examId = query?.examId ? Number(query.examId) : undefined;
      const data = await CbtGradingService.getScheduleItemAnalysis(scheduleId, examId);
      return { success: true, data };
    } catch (e: unknown) {
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Gagal memuat analisis kualitas butir soal.' };
    }
  }

  /**
   * Mengambil paket naskah soal lengkap untuk keperluan cetak darurat (Paper-Based Test Fallback)
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getExamPrintPackage({ params, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const examId = Number(params?.examId);
      const data = await CbtProctorService.getExamPrintablePackage(examId, user);
      return { success: true, data };
    } catch (e: unknown) {
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Gagal memuat naskah soal cetak.' };
    }
  }

  /**
   * Menyinkronkan nilai ujian ke Core SIMAK / PMB
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async syncScores({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      const { schedule, exam } = await CbtProctorService.verifyScheduleAccess(scheduleId, user);
      const targetType = body?.targetType;
      const targetScale = body?.targetScale;
      const kelasKuliahId = body?.kelasKuliahId ? Number(body.kelasKuliahId) : undefined;
      const effectiveContext = targetType && targetType !== 'AUTO' ? targetType : exam.contextType;
      const targetKelasId = kelasKuliahId || schedule.kelasKuliahId;

      if (effectiveContext !== 'AKADEMIK' && !isSuperAdminOrAdmin(user)) {
        throw new Error('Sinkronisasi nilai non-akademik hanya dapat dilakukan oleh admin.');
      }
      if (effectiveContext === 'AKADEMIK') {
        if (!targetKelasId) {
          throw new Error('Kelas mata kuliah belum dipilih untuk sinkronisasi nilai.');
        }
        const scopeError = await guardKelasScope(user, targetKelasId);
        if (scopeError) throw new Error(scopeError);
      }
      const rawKomponenId = body?.komponenNilaiId ?? body?.componentId;
      const rawSubKomponenId = body?.subKomponenNilaiId ?? body?.subComponentId;
      const komponenNilaiId = rawKomponenId ? Number(rawKomponenId) : undefined;
      const subKomponenNilaiId = rawSubKomponenId ? Number(rawSubKomponenId) : undefined;
      const selectionComponentId = body?.selectionComponentId ? Number(body.selectionComponentId) : undefined;
      const createNewComponent = Boolean(body?.createNewComponent);
      const newComponentName = body?.newComponentName;
      const createNewSubComponent = Boolean(body?.createNewSubComponent);
      const newSubComponentName = body?.newSubComponentName;
      const useHighestAggregation = Boolean(body?.useHighestAggregation);

      const result = await CbtSyncService.syncScoresToCore({
        scheduleId,
        currentUserId: user.id,
        targetType,
        targetScale,
        kelasKuliahId,
        komponenNilaiId,
        subKomponenNilaiId,
        selectionComponentId,
        createNewComponent,
        newComponentName,
        createNewSubComponent,
        newSubComponentName,
        useHighestAggregation,
      });

      return { success: true, data: result };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menyinkronkan nilai ke SIMAK.' };
    }
  }

  /**
   * Mengunduh rekapitulasi nilai (CSV default, atau JSON terstruktur untuk ekspor XLSX).
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async exportScoresCsv({ params, query, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      await CbtProctorService.verifyScheduleAccess(scheduleId, user, { requireOwnerOrAdmin: true });
      const mode = query?.mode === 'detailed' ? 'detailed' : 'summary';
      const format = query?.format === 'json' ? 'json' : 'csv';

      if (format === 'json') {
        const { payload } = await CbtSyncService.buildScoresExport(scheduleId, mode);
        return { success: true, data: payload };
      }

      const csvStr = await CbtSyncService.exportScoresCsv(scheduleId, mode);

      set.headers['Content-Type'] = 'text/csv; charset=utf-8';
      set.headers['Content-Disposition'] = `attachment; filename="rekap-nilai-cbt-sesi-${scheduleId}-${mode}.csv"`;
      return csvStr;
    } catch (e: unknown) {
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Gagal mengekspor CSV nilai.' };
    }
  }

  /**
   * Memperbarui konfigurasi visibilitas nilai & passing grade sesi ujian
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async updateScheduleSettings({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      if (Number.isNaN(scheduleId)) {
        set.status = 400;
        return { error: 'ID jadwal sesi tidak valid.' };
      }

      const result = await CbtProctorService.updateScheduleSettings(
        scheduleId,
        {
          resultVisibility: body?.resultVisibility,
          passingGrade: body?.passingGrade !== undefined ? Number(body.passingGrade) : undefined,
          waktuMulai: body?.waktuMulai,
          waktuSelesai: body?.waktuSelesai,
          durasiMenit: body?.durasiMenit !== undefined ? Number(body.durasiMenit) : undefined,
          nilaiMax:
            body?.nilaiMax === null
              ? null
              : body?.nilaiMax !== undefined && String(body.nilaiMax).trim() !== ''
                ? Number(body.nilaiMax)
                : undefined,
          hasilDirilis:
            body?.hasilDirilis === null || typeof body?.hasilDirilis === 'boolean' ? body.hasilDirilis : undefined,
          batasGabungMenit: body?.batasGabungMenit !== undefined ? Number(body.batasGabungMenit) : undefined,
          proctorSettings: body?.proctorSettings,
        },
        user,
      );

      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memperbarui pengaturan sesi.' };
    }
  }

  /**
   * Mengambil target akademik (Kelas Kuliah, Komponen, Sub-Komponen) untuk sinkronisasi nilai
   * Terfilter otomatis ke periode semester aktif secara default.
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getAcademicTargets({ set, getCurrentUser, query }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const periodeId = query?.periodeId ? String(query.periodeId).trim() : undefined;
      const includeKelasId = query?.includeKelasId ? Number(query.includeKelasId) : undefined;
      const q = query?.q ? String(query.q).trim() : undefined;

      let allowedKelasIds: number[] | undefined;
      if (!isPrivilegedScope(user)) {
        const dosenId = await getDosenIdByEmail(user.email);
        allowedKelasIds = dosenId ? await getDosenAllowedKelasIds(dosenId) : [];
        if (allowedKelasIds.length === 0) {
          return { success: true, data: [] };
        }
      }

      const data = await CbtSyncService.getAcademicSyncTargets(periodeId, includeKelasId, q, allowedKelasIds);
      return { success: true, data };
    } catch (e: unknown) {
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Gagal memuat target akademik.' };
    }
  }

  /**
   * Mengambil daftar periode semester akademik untuk filter target sinkronisasi
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getAcademicPeriods({ set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const data = await CbtSyncService.getAcademicPeriods();
      return { success: true, data };
    } catch (e: unknown) {
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Gagal memuat daftar periode akademik.' };
    }
  }

  /**
   * Mengambil daftar seluruh paket soal CBT
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getAllExams({ set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const data = await CbtProctorService.getAllExams(user);
      return { success: true, data };
    } catch (e: unknown) {
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Gagal memuat daftar paket soal CBT.' };
    }
  }

  /**
   * Membuat paket soal CBT baru
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async createExam({ body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const kodeUjian = (body.kodeUjian || body.kode || '').trim();
      if (!kodeUjian) {
        set.status = 422;
        return { error: 'Kode paket ujian wajib diisi.' };
      }

      const contextType = body.contextType || (body.kategori === 'PMB' ? 'PMB' : 'AKADEMIK');

      const result = await CbtProctorService.createExam(
        {
          ...body,
          kodeUjian,
          deskripsi: body.deskripsi || undefined,
          contextType,
        },
        user,
      );
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal membuat paket soal CBT.' };
    }
  }

  /**
   * Menduplikasi paket soal CBT
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async duplicateExam({ params, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const examId = Number(params?.examId);
      const result = await CbtProctorService.duplicateExam(examId, user);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menduplikasi paket soal.' };
    }
  }

  /**
   * Memperbarui paket soal CBT
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async updateExam({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const examId = Number(params?.examId);
      const contextType =
        body.contextType || (body.kategori ? (body.kategori === 'PMB' ? 'PMB' : 'AKADEMIK') : undefined);

      const result = await CbtProctorService.updateExam(
        examId,
        {
          ...body,
          deskripsi: body.deskripsi || undefined,
          contextType,
        },
        user,
      );
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memperbarui paket soal CBT.' };
    }
  }

  /**
   * Menghapus paket soal CBT
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async deleteExam({ params, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const examId = Number(params?.examId);
      const result = await CbtProctorService.deleteExam(examId, user);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menghapus paket soal CBT.' };
    }
  }

  /**
   * Mengambil butir soal pada paket ujian
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getExamQuestions({ params, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const examId = Number(params?.examId);
      const data = await CbtProctorService.getExamQuestions(examId, user);
      return { success: true, data };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memuat butir soal ujian.' };
    }
  }

  /**
   * Mengelola bobot butir soal secara massal pada paket ujian
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async bulkUpdateQuestionWeights({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const examId = Number(params?.examId);
      if (!examId || Number.isNaN(examId)) {
        set.status = 400;
        return { error: 'ID paket ujian tidak valid.' };
      }

      const result = await CbtProctorService.bulkUpdateQuestionWeights(examId, body, user);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memperbarui bobot soal secara massal.' };
    }
  }

  /**
   * Mengatur override acak opsi jawaban per butir soal secara massal.
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async bulkUpdateQuestionShuffleOptions({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const examId = Number(params?.examId);
      if (!examId || Number.isNaN(examId)) {
        set.status = 400;
        return { error: 'ID paket ujian tidak valid.' };
      }

      const result = await CbtProctorService.bulkUpdateQuestionShuffleOptions(examId, body, user);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memperbarui pengaturan acak opsi secara massal.' };
    }
  }

  /**
   * Mengunci/melepas posisi urutan butir soal secara massal.
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async bulkUpdateQuestionOrderPinned({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const examId = Number(params?.examId);
      if (!examId || Number.isNaN(examId)) {
        set.status = 400;
        return { error: 'ID paket ujian tidak valid.' };
      }

      const result = await CbtProctorService.bulkUpdateQuestionOrderPinned(examId, body, user);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memperbarui kunci urutan soal secara massal.' };
    }
  }

  /**
   * Menggeser blok butir soal terpilih ke posisi tertentu secara massal.
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async bulkReorderExamQuestions({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const examId = Number(params?.examId);
      if (!examId || Number.isNaN(examId)) {
        set.status = 400;
        return { error: 'ID paket ujian tidak valid.' };
      }

      const result = await CbtProctorService.bulkReorderExamQuestions(examId, body, user);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menggeser urutan butir soal secara massal.' };
    }
  }

  /**
   * Menyimpan butir soal baru atau update butir soal yang sudah ada
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async saveExamQuestion({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const examId = Number(params?.examId);
      const questionId = params?.questionId ? Number(params.questionId) : undefined;

      // Normalisasi tipeSoal
      let tipeSoal = body.tipeSoal;
      if (tipeSoal === 'PILIHAN_GANDA') tipeSoal = 'SINGLE_CHOICE';
      else if (tipeSoal === 'ESAI') tipeSoal = 'ESSAY';
      else if (tipeSoal === 'ISIAN_SINGKAT') tipeSoal = 'SHORT_ANSWER';

      const pertanyaanMarkdown = (body.pertanyaanMarkdown || body.pertanyaan || '').trim();
      if (!pertanyaanMarkdown) {
        set.status = 422;
        return { error: 'Pertanyaan butir soal wajib diisi.' };
      }

      const pedomanPenskoranMarkdown = body.pedomanPenskoranMarkdown || body.rubrikPenskoran || undefined;

      // Normalisasi opsi
      let opsi = body.opsi;
      if (Array.isArray(body.opsi)) {
        // biome-ignore lint/suspicious/noExplicitAny: request body normalization
        opsi = body.opsi.map((o: any) => ({
          id: o.id !== undefined && o.id !== null && o.id !== '' ? Number(o.id) : undefined,
          label: String(o.label || '').toUpperCase(),
          teksMarkdown: o.teksMarkdown || o.text || '',
          isCorrect:
            o.isCorrect !== undefined
              ? Boolean(o.isCorrect)
              : body.kunciJawaban
                ? String(body.kunciJawaban).toUpperCase() === String(o.label).toUpperCase()
                : false,
          scoreWeight: o.scoreWeight !== undefined ? Number(o.scoreWeight) : undefined,
        }));
      }

      let kunciIsianSingkat = body.kunciIsianSingkat;
      if (!kunciIsianSingkat && body.kunciJawaban && (tipeSoal === 'SHORT_ANSWER' || tipeSoal === 'ISIAN_SINGKAT')) {
        kunciIsianSingkat = [String(body.kunciJawaban).trim()];
      }

      const topicId =
        body.topicId !== undefined && body.topicId !== null && body.topicId !== ''
          ? Number(body.topicId)
          : body.topicId === null || body.topicId === ''
            ? null
            : undefined;

      const passageId =
        body.passageId !== undefined && body.passageId !== null && body.passageId !== ''
          ? Number(body.passageId)
          : body.passageId === null || body.passageId === ''
            ? null
            : undefined;

      const result = await CbtProctorService.saveExamQuestion(
        examId,
        {
          ...body,
          tipeSoal,
          pertanyaanMarkdown,
          pedomanPenskoranMarkdown,
          kunciIsianSingkat,
          scoringMode: body.scoringMode || undefined,
          opsi,
          topicId,
          passageId,
        },
        user.id,
        questionId,
        user,
      );
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menyimpan butir soal.' };
    }
  }

  /**
   * Menghapus butir soal secara massal dari paket ujian (hanya jika paket belum terpakai di sesi ujian)
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async bulkDeleteExamQuestions({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const examId = Number(params?.examId);
      if (!examId || Number.isNaN(examId) || examId <= 0) {
        set.status = 400;
        return { error: 'ID paket ujian tidak valid.' };
      }

      const questionIds = Array.isArray(body?.questionIds)
        ? body.questionIds.map((id: unknown) => Number(id)).filter((id: number) => Number.isInteger(id) && id > 0)
        : [];

      if (questionIds.length === 0) {
        set.status = 400;
        return { error: 'Daftar ID butir soal yang akan dihapus tidak boleh kosong.' };
      }

      const result = await CbtProctorService.bulkDeleteExamQuestions(examId, questionIds, user);
      return result;
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Gagal menghapus butir soal secara massal.';
      if (msg.includes('tidak ditemukan')) {
        set.status = 404;
      } else if (msg.includes('Akses ditolak')) {
        set.status = 403;
      } else {
        set.status = 400;
      }
      return { error: msg };
    }
  }

  /**
   * Menghapus butir soal dari paket ujian
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async deleteExamQuestion({ params, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const examId = Number(params?.examId);
      const questionId = Number(params?.questionId);

      const result = await CbtProctorService.deleteExamQuestion(examId, questionId, user);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menghapus butir soal.' };
    }
  }

  /**
   * Mengambil daftar topik soal pada paket ujian
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getExamTopics({ params, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }
      const examId = Number(params?.examId);
      const data = await CbtProctorService.getExamTopics(examId, user);
      return { success: true, data };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memuat topik soal.' };
    }
  }

  /**
   * Membuat topik soal baru
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async createExamTopic({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }
      const examId = Number(params?.examId);
      const data = await CbtProctorService.createExamTopic(
        examId,
        {
          namaTopik: body.namaTopik,
          deskripsi: body.deskripsi,
        },
        user,
      );
      return { success: true, message: 'Topik soal berhasil ditambahkan.', data };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal membuat topik soal.' };
    }
  }

  /**
   * Mengambil konfigurasi kelompok soal & durasi paket ujian
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getExamSections({ params, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }
      const examId = Number(params?.examId);
      const data = await CbtProctorService.getExamSections(examId, user);
      return { success: true, data };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memuat kelompok soal.' };
    }
  }

  /**
   * Menyimpan konfigurasi kelompok soal & durasi paket ujian
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async updateExamSections({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }
      const examId = Number(params?.examId);
      const data = await CbtProctorService.updateExamSections(
        examId,
        {
          enabled: Boolean(body.enabled),
          allowNavigation: Boolean(body.allowNavigation),
          sections: (body.sections || []).map(
            (section: { sectionKey: string; durasiMenit?: number | null; urutan: number }) => ({
              sectionKey: String(section.sectionKey),
              durasiMenit: section.durasiMenit ?? null,
              urutan: Number(section.urutan),
            }),
          ),
        },
        user,
      );
      return { success: true, message: 'Kelompok soal berhasil disimpan.', data };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menyimpan kelompok soal.' };
    }
  }

  /**
   * Mengunggah aset gambar/berkas untuk konten soal atau opsi (khusus pembuat soal)
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async uploadExamContentAsset({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }
      const result = await CbtProctorService.uploadExamContentAsset(Number(params?.examId), body.file, user);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mengunggah aset soal.' };
    }
  }

  /**
   * Mengambil daftar wacana stimulus bersama pada paket ujian
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getExamPassages({ params, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }
      const examId = Number(params?.examId);
      const data = await CbtProctorService.getExamPassages(examId, user);
      return { success: true, data };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memuat wacana stimulus.' };
    }
  }

  /**
   * Membuat wacana stimulus bersama baru
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async createExamPassage({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }
      const examId = Number(params?.examId);
      const data = await CbtProctorService.createExamPassage(
        examId,
        {
          judul: body.judul,
          kontenMarkdown: body.kontenMarkdown,
          audioUrl: body.audioUrl,
        },
        user,
      );
      return { success: true, message: 'Wacana stimulus berhasil ditambahkan.', data };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal membuat wacana stimulus.' };
    }
  }

  /**
   * Membuat sesi jadwal ujian CBT baru
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async createSchedule({ body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const result = await CbtProctorService.createSchedule(body, user.id, user);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal membuat sesi ujian CBT.' };
    }
  }

  /**
   * Memperbarui sesi jadwal ujian CBT
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async updateSchedule({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      const result = await CbtProctorService.updateSchedule(scheduleId, body, user);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memperbarui sesi ujian CBT.' };
    }
  }

  /**
   * Menghapus sesi jadwal ujian CBT
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async deleteSchedule({ params, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      const result = await CbtProctorService.deleteSchedule(scheduleId, user);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menghapus sesi ujian CBT.' };
    }
  }

  /**
   * Mengambil daftar sesi ujian untuk dashboard Mahasiswa (Upcoming & History)
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getStudentSessions({ set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const data = await CbtProctorService.getStudentSessions(user);
      return { success: true, data };
    } catch (e: unknown) {
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Gagal memuat jadwal ujian mahasiswa.' };
    }
  }

  /**
   * Mengambil daftar kandidat pengawas ujian (Dosen, PLP, Instruktur, Admin)
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getProctorCandidates({ set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const data = await CbtProctorService.getProctorCandidates();
      return { success: true, data };
    } catch (e: unknown) {
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Gagal memuat daftar kandidat pengawas.' };
    }
  }

  /**
   * Mengambil daftar kandidat mahasiswa untuk form pencarian peserta CBT
   */
  static async getStudentCandidates({
    query,
    set,
    getCurrentUser,
  }: AuthContext<unknown, { q?: string }>): Promise<unknown> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      if (!isStaff(user)) {
        set.status = 403;
        return { error: 'Akses ditolak. Fitur ini hanya untuk pengawas dan pengelola ujian.' };
      }

      const data = await CbtProctorService.searchStudentCandidates(query.q);
      return { success: true, data };
    } catch (e: unknown) {
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Gagal memuat kandidat mahasiswa.' };
    }
  }

  /**
   * Mengambil daftar pengawas ruang yang ditugaskan pada sesi
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getScheduleProctors({ params, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      const data = await CbtProctorService.getScheduleProctors(scheduleId, user);
      return { success: true, data };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memuat pengawas sesi.' };
    }
  }

  /**
   * Menyinkronkan daftar pengawas ruang pada sesi ujian
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async syncScheduleProctors({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      const result = await CbtProctorService.syncScheduleProctors(
        scheduleId,
        body?.proctorUserIds || [],
        user,
        body?.proctorPasscode,
      );
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memperbarui pengawas sesi.' };
    }
  }

  /**
   * Bergabung sebagai pengawas ruang menggunakan password akses
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async joinScheduleAsProctor({ body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = body?.scheduleId ? Number(body.scheduleId) : undefined;
      const result = await CbtProctorService.joinScheduleAsProctorByPasscode(body?.passcode, user, scheduleId);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal bergabung sebagai pengawas.' };
    }
  }

  /**
   * Membuat sesi susulan (make-up session) dari sesi induk
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async createFollowUpSchedule({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      const result = await CbtProctorService.createFollowUpSchedule(scheduleId, body, user);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal membuat sesi susulan.' };
    }
  }

  /**
   * Menghitung ulang nilai ujian untuk sebuah jadwal sesi (Re-Grade)
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async regradeSchedule({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      await CbtProctorService.verifyScheduleAccess(scheduleId, user, { requireOwnerOrAdmin: true });
      const result = await CbtGradingService.regradeScheduleAttempts(scheduleId, body);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menghitung ulang nilai sesi.' };
    }
  }

  /**
   * Menghitung ulang seluruh sesi pada paket soal (Re-Grade Paket Exam)
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async regradeExam({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const examId = Number(params?.examId);
      await CbtProctorService.verifyExamAccess(examId, user);
      const result = await CbtGradingService.regradeExamAttempts(examId, body);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menghitung ulang nilai paket soal.' };
    }
  }
}
