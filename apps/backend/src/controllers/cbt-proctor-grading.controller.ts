import { CbtGradingService } from '../services/cbt-grading.service';
import { CbtProctorService } from '../services/cbt-proctor.service';
import { CbtSyncService } from '../services/cbt-sync.service';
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

      const data = await CbtProctorService.getAllSchedules();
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

      const data = await CbtProctorService.getProctorRoomOverview(scheduleId);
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
      const result = await CbtProctorService.addParticipantsBulk(scheduleId, body);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menambahkan peserta secara massal.' };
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
      const participantId = Number(params?.participantId);
      const result = await CbtProctorService.removeParticipant(scheduleId, participantId);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mengeluarkan peserta.' };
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
      const data = await CbtGradingService.getScheduleGradingOverview(scheduleId);
      return { success: true, data };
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
      const targetType = body?.targetType;
      const komponenNilaiId = body?.komponenNilaiId ? Number(body.komponenNilaiId) : undefined;
      const selectionComponentId = body?.selectionComponentId ? Number(body.selectionComponentId) : undefined;
      const createNewComponent = Boolean(body?.createNewComponent);
      const newComponentName = body?.newComponentName;

      const result = await CbtSyncService.syncScoresToCore({
        scheduleId,
        currentUserId: user.id,
        targetType,
        komponenNilaiId,
        selectionComponentId,
        createNewComponent,
        newComponentName,
      });

      return { success: true, data: result };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menyinkronkan nilai ke SIMAK.' };
    }
  }

  /**
   * Mengunduh file CSV rekapitulasi nilai
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async exportScoresCsv({ params, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi pengguna tidak valid.' };
      }

      const scheduleId = Number(params?.scheduleId);
      const csvStr = await CbtSyncService.exportScoresCsv(scheduleId);

      set.headers['Content-Type'] = 'text/csv; charset=utf-8';
      set.headers['Content-Disposition'] = `attachment; filename="rekap-nilai-cbt-sesi-${scheduleId}.csv"`;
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

      const result = await CbtProctorService.updateScheduleSettings(scheduleId, {
        resultVisibility: body?.resultVisibility,
        passingGrade: body?.passingGrade !== undefined ? Number(body.passingGrade) : undefined,
        waktuMulai: body?.waktuMulai,
        waktuSelesai: body?.waktuSelesai,
        durasiMenit: body?.durasiMenit !== undefined ? Number(body.durasiMenit) : undefined,
        batasGabungMenit: body?.batasGabungMenit !== undefined ? Number(body.batasGabungMenit) : undefined,
      });

      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memperbarui pengaturan sesi.' };
    }
  }
}
