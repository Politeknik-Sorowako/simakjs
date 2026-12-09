/**
 * Helper terpusat untuk sesi CBT multi-paket.
 *
 * Satu sesi (`cbt_schedules`) dapat memuat beberapa paket soal
 * (`cbt_schedule_exams`). Paket efektif seorang peserta diambil dari
 * `cbt_participants.exam_id`, dan dibekukan pada attempt
 * (`cbt_attempts.exam_id`). Bila keduanya NULL, sesi memakai paket utama
 * (`cbt_schedules.exam_id`) sehingga sesi lama tetap berjalan.
 *
 * Semua jalur yang memuat soal, bobot, durasi, passing grade, atau visibilitas
 * nilai WAJIB memakai resolver ini agar peserta paket B tidak menerima soal
 * paket A.
 */

export interface CbtSchedulePackageRow {
  id: number;
  scheduleId: number;
  examId: number;
  label: string;
  urutan: number;
  durasiMenit: number | null;
  passingGrade: string | null;
  resultVisibility: string | null;
  shuffleQuestions: boolean | null;
  shuffleOptions: boolean | null;
}

export interface CbtExamBaseConfig {
  id: number;
  durasiMenit: number;
  passingGrade: string | number;
  resultVisibility: string;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
}

export interface CbtEffectiveExamConfig {
  examId: number;
  label: string | null;
  durasiMenit: number;
  passingGrade: number;
  resultVisibility: string;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  packageFound: boolean;
}

/**
 * Menentukan paket efektif: attempt > peserta > paket utama sesi.
 */
export function resolveEffectiveExamId(input: {
  attemptExamId?: number | null;
  participantExamId?: number | null;
  scheduleExamId: number | null | undefined;
}): number {
  const resolved = input.attemptExamId ?? input.participantExamId ?? input.scheduleExamId;
  if (!resolved) {
    throw new Error('Paket soal sesi belum ditentukan.');
  }
  return resolved;
}

/**
 * Ekspresi SQL untuk join paket efektif attempt/sesi. Dipakai ketika query
 * tidak membawa baris peserta.
 */
export function sqlEffectiveAttemptExamId(attemptExamId: string, scheduleExamId: string) {
  return `COALESCE(${attemptExamId}, ${scheduleExamId})`;
}

export function findSchedulePackage(
  packages: CbtSchedulePackageRow[],
  examId: number | null | undefined,
): CbtSchedulePackageRow | null {
  if (!examId) return null;
  return packages.find((pkg) => pkg.examId === examId) ?? null;
}

/**
 * Menggabungkan konfigurasi paket soal dengan override sesi. Override NULL
 * berarti mewarisi nilai paket soal.
 */
export function resolveEffectiveExamConfig(params: {
  exam: CbtExamBaseConfig;
  packageRow?: CbtSchedulePackageRow | null;
  fallbackLabel?: string | null;
}): CbtEffectiveExamConfig {
  const { exam, packageRow } = params;
  const pkgDuration = packageRow?.durasiMenit;
  const pkgPassing = packageRow?.passingGrade;

  return {
    examId: exam.id,
    label: packageRow?.label ?? params.fallbackLabel ?? null,
    durasiMenit:
      typeof pkgDuration === 'number' && Number.isFinite(pkgDuration) ? Number(pkgDuration) : Number(exam.durasiMenit),
    passingGrade:
      pkgPassing !== null && pkgPassing !== undefined && String(pkgPassing).trim() !== ''
        ? Number.parseFloat(String(pkgPassing))
        : Number.parseFloat(String(exam.passingGrade ?? 0)),
    resultVisibility: packageRow?.resultVisibility || exam.resultVisibility,
    shuffleQuestions: packageRow?.shuffleQuestions ?? Boolean(exam.shuffleQuestions),
    shuffleOptions: packageRow?.shuffleOptions ?? Boolean(exam.shuffleOptions),
    packageFound: Boolean(packageRow),
  };
}

/**
 * Label default berurutan: A, B, C, ... setelah Z memakai P27, P28, dst.
 */
export function defaultPackageLabel(index: number): string {
  if (index < 26) {
    return String.fromCharCode(65 + index);
  }
  return `P${index + 1}`;
}
