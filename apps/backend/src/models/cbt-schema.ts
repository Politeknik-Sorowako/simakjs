import { relations } from 'drizzle-orm';
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import type { CbtClientDeviceInfo } from '../utils/device-info';

/**
 * Enums untuk Modul CBT
 */
export const cbtContextTypeEnum = pgEnum('cbt_context_type', ['AKADEMIK', 'PMB', 'PELATIHAN', 'REKRUTMEN']);

export const cbtVisibilityScopeEnum = pgEnum('cbt_visibility_scope', ['PERSONAL', 'COURSE_TEAM', 'INSTITUTIONAL']);

export const cbtBankStatusEnum = pgEnum('cbt_bank_status', ['DRAFT', 'TERVERIFIKASI', 'ARSIP']);

export const cbtQuestionTypeEnum = pgEnum('cbt_question_type', [
  'SINGLE_CHOICE',
  'WEIGHTED_CHOICE',
  'MULTIPLE_CHOICE',
  'TRUE_FALSE',
  'SHORT_ANSWER',
  'ESSAY',
]);

export const cbtDifficultyEnum = pgEnum('cbt_difficulty', ['MUDAH', 'SEDANG', 'SULIT']);

export const cbtMcScoringEnum = pgEnum('cbt_mc_scoring', ['ALL_OR_NOTHING', 'PARTIAL_CREDIT']);

export const cbtSelectionModeEnum = pgEnum('cbt_selection_mode', ['FIXED', 'BLUEPRINT']);

export const cbtNavigationModeEnum = pgEnum('cbt_navigation_mode', ['FREE', 'LINEAR']);

export const cbtResultVisibilityEnum = pgEnum('cbt_result_visibility', ['IMMEDIATE', 'AFTER_SESSION_END', 'HIDDEN']);

export const cbtScheduleStatusEnum = pgEnum('cbt_schedule_status', ['TERJADWAL', 'BERLANGSUNG', 'SELESAI', 'DITUTUP']);

export const cbtParticipantTypeEnum = pgEnum('cbt_participant_type', ['MAHASISWA', 'PMB', 'EXTERNAL']);

export const cbtAttemptStatusEnum = pgEnum('cbt_attempt_status', [
  'IN_PROGRESS',
  'LOCKED',
  'SUBMITTED',
  'GRADED',
  'DISQUALIFIED',
]);

export const cbtCheatEventTypeEnum = pgEnum('cbt_cheat_event_type', [
  'TAB_SWITCH',
  'WINDOW_BLUR',
  'EXIT_FULLSCREEN',
  'COPY_PASTE',
  'DEVTOOLS',
  'MULTI_DEVICE_ATTEMPT',
  /** Peserta kembali mengerjakan setelah pelanggaran; metadata memuat durasi. */
  'RETURN_TO_EXAM',
  'PROCTOR_UNLOCK',
  'PROCTOR_FORCE_SUBMIT',
  /** Tangkapan layar/screen recording terdeteksi (kiosk Android/iOS). Metadata saja. */
  'SCREEN_CAPTURE',
  /** Upaya keluar dari mode kiosk. Metadata saja (BYOD tidak bisa dilarang total). */
  'KIOSK_EXIT_ATTEMPT',
]);

export type CbtCheatEventType = (typeof cbtCheatEventTypeEnum.enumValues)[number];

export interface CbtParticipantProctorOverride {
  bypassCamera?: boolean;
  bypassBrowser?: boolean;
  bypassDevice?: boolean;
  reason?: string;
  grantedByUserId?: number;
  grantedByName?: string;
  grantedAt?: string;
}

export interface CbtProctorSettings {
  allowedBrowsers?: string[]; // e.g. ['CHROME', 'EDGE', 'FIREFOX', 'SAFARI', 'SEB'] or ['ALL']
  blockMobile?: boolean; // default false
  maxCheatViolations?: number; // default 3
  requireFullscreen?: boolean; // default true
  disableRightClick?: boolean; // default true
  preventAppSwitch?: boolean; // default true
  preventScreenCapture?: boolean; // default true
  requireCamera?: boolean; // default false
  /** Wajibkan tampilan mode terang (light) selama peserta mengerjakan ujian. */
  forceLightMode?: boolean; // default true
  isAssignmentMode?: boolean; // mode penugasan tanpa pengawasan
  deadlineOnly?: boolean; // durasi bebas sampai waktu pengumpulan
  proctorPasscode?: string; // password akses pengawas darurat
  // Metadata Sesi Lanjutan (Remedial / Susulan)
  parentScheduleId?: number;
  parentScheduleName?: string;
  sessionType?: 'REGULAR' | 'REMEDIAL' | 'SUSULAN';
  // Dispensasi Batasan Proctor per Peserta (key: participantId)
  participantOverrides?: Record<number, CbtParticipantProctorOverride>;
  // Kontrol Jeda Otomatis Peserta Idle / Putus Koneksi
  autoFreezeIdleTimer?: boolean; // default true
  idleThresholdSeconds?: number; // default 120 detik
}

/**
 * Default konfigurasi proctor untuk sesi ujian baru.
 *
 * `maxCheatViolations` 3× (Alt-Tab/Blur), mode terang wajib, dan auto-freeze
 * timer peserta idle aktif dengan ambang 120 detik.
 */
export const DEFAULT_CBT_PROCTOR_SETTINGS = {
  allowedBrowsers: ['CHROME', 'EDGE', 'FIREFOX', 'SAFARI'],
  blockMobile: false,
  maxCheatViolations: 3,
  requireFullscreen: true,
  disableRightClick: true,
  preventAppSwitch: true,
  preventScreenCapture: true,
  requireCamera: false,
  forceLightMode: true,
  autoFreezeIdleTimer: true,
  idleThresholdSeconds: 120,
} satisfies CbtProctorSettings;

/**
 * Gabungkan konfigurasi tersimpan dengan default terbaru. Field yang belum
 * pernah disimpan (sesi lama) mengikuti default baru, sedangkan nilai yang
 * tersimpan eksplisit tetap dipertahankan.
 */
export function resolveCbtProctorSettings(saved?: CbtProctorSettings | null): CbtProctorSettings {
  return { ...DEFAULT_CBT_PROCTOR_SETTINGS, ...(saved || {}) };
}

// 1. Bank Soal
export const cbtQuestionBanks = pgTable(
  'cbt_question_banks',
  {
    id: serial('id').primaryKey(),
    kode: varchar('kode', { length: 50 }).notNull(),
    judul: varchar('judul', { length: 255 }).notNull(),
    deskripsi: text('deskripsi'),
    contextType: cbtContextTypeEnum('context_type').default('AKADEMIK').notNull(),
    visibilityScope: cbtVisibilityScopeEnum('visibility_scope').default('PERSONAL').notNull(),
    programStudiId: integer('program_studi_id'),
    mataKuliahId: integer('mata_kuliah_id'),
    mataKuliahNamaSnapshot: varchar('mata_kuliah_nama_snapshot', { length: 255 }),
    ownerUserId: integer('owner_user_id').notNull(),
    ownerNamaSnapshot: varchar('owner_nama_snapshot', { length: 255 }),
    status: cbtBankStatusEnum('status').default('DRAFT').notNull(),
    verifiedByUserId: integer('verified_by_user_id'),
    verifiedAt: timestamp('verified_at'),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    uqKode: unique('uq_cbt_bank_kode').on(t.kode),
    ownerIdx: index('idx_cbt_bank_owner').on(t.ownerUserId),
    contextIdx: index('idx_cbt_bank_context').on(t.contextType, t.programStudiId),
  }),
);

// 2. Topik Bank Soal (Kategori / Modul materi / Tag Sub-CPMK)
export const cbtQuestionTopics = pgTable(
  'cbt_question_topics',
  {
    id: serial('id').primaryKey(),
    bankId: integer('bank_id')
      .notNull()
      .references(() => cbtQuestionBanks.id, { onDelete: 'cascade' }),
    namaTopik: varchar('nama_topik', { length: 255 }).notNull(),
    urutan: integer('urutan').default(1).notNull(),
    subCpmkId: integer('sub_cpmk_id'),
    kodeSubCpmkSnapshot: varchar('kode_sub_cpmk_snapshot', { length: 50 }),
    deskripsi: text('deskripsi'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    bankIdx: index('idx_cbt_topic_bank').on(t.bankId, t.urutan),
  }),
);

// 3. Wacana / Stimulus Bersama
export const cbtQuestionPassages = pgTable(
  'cbt_question_passages',
  {
    id: serial('id').primaryKey(),
    bankId: integer('bank_id')
      .notNull()
      .references(() => cbtQuestionBanks.id, { onDelete: 'cascade' }),
    judul: varchar('judul', { length: 255 }).notNull(),
    kontenMarkdown: text('konten_markdown').notNull(),
    audioUrl: text('audio_url'),
    maxAudioPlay: integer('max_audio_play').default(2).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    bankIdx: index('idx_cbt_passage_bank').on(t.bankId),
  }),
);

// 4. Butir Soal
export const cbtQuestions = pgTable(
  'cbt_questions',
  {
    id: serial('id').primaryKey(),
    bankId: integer('bank_id')
      .notNull()
      .references(() => cbtQuestionBanks.id, { onDelete: 'cascade' }),
    topicId: integer('topic_id').references(() => cbtQuestionTopics.id, { onDelete: 'set null' }),
    passageId: integer('passage_id').references(() => cbtQuestionPassages.id, { onDelete: 'set null' }),
    subCpmkId: integer('sub_cpmk_id'),
    tipeSoal: cbtQuestionTypeEnum('tipe_soal').default('SINGLE_CHOICE').notNull(),
    tingkatKesulitan: cbtDifficultyEnum('tingkat_kesulitan').default('SEDANG').notNull(),
    pertanyaanMarkdown: text('pertanyaan_markdown').notNull(),
    mediaUrl: text('media_url'),
    bobotDefault: numeric('bobot_default', { precision: 5, scale: 2 }).default('1.00').notNull(),
    multipleChoiceScoring: cbtMcScoringEnum('multiple_choice_scoring').default('ALL_OR_NOTHING').notNull(),
    kunciIsianSingkat: jsonb('kunci_isian_singkat'),
    pedomanPenskoranMarkdown: text('pedoman_penskoran_markdown'),
    scoringMode: text('scoring_mode').default('NORMAL').notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdBy: integer('created_by'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    bankIdx: index('idx_cbt_question_bank').on(t.bankId, t.tipeSoal),
    topicIdx: index('idx_cbt_question_topic').on(t.topicId),
  }),
);

// 5. Opsi Jawaban Soal
export const cbtQuestionOptions = pgTable(
  'cbt_question_options',
  {
    id: serial('id').primaryKey(),
    questionId: integer('question_id')
      .notNull()
      .references(() => cbtQuestions.id, { onDelete: 'cascade' }),
    label: varchar('label', { length: 10 }).notNull(),
    teksMarkdown: text('teks_markdown').notNull(),
    mediaUrl: text('media_url'),
    isCorrect: boolean('is_correct').default(false).notNull(),
    scoreWeight: numeric('score_weight', { precision: 5, scale: 2 }).default('0.00').notNull(),
    urutan: integer('urutan').default(1).notNull(),
    /** Soft-delete: opsi lama tetap disimpan agar jawaban peserta tidak menggantung. */
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    questionIdx: index('idx_cbt_option_question').on(t.questionId, t.urutan),
    activeIdx: index('idx_cbt_option_active').on(t.questionId, t.isActive, t.urutan),
  }),
);

// 6. Paket Ujian
export const cbtExams = pgTable(
  'cbt_exams',
  {
    id: serial('id').primaryKey(),
    kodeUjian: varchar('kode_ujian', { length: 50 }).notNull(),
    judul: varchar('judul', { length: 255 }).notNull(),
    deskripsi: text('deskripsi'),
    contextType: cbtContextTypeEnum('context_type').default('AKADEMIK').notNull(),
    visibilityScope: cbtVisibilityScopeEnum('visibility_scope').default('PERSONAL').notNull(),
    ownerUserId: integer('owner_user_id').notNull(),
    ownerNamaSnapshot: varchar('owner_nama_snapshot', { length: 255 }),
    programStudiId: integer('program_studi_id'),
    mataKuliahId: integer('mata_kuliah_id'),
    bankId: integer('bank_id').references(() => cbtQuestionBanks.id, { onDelete: 'set null' }),
    selectionMode: cbtSelectionModeEnum('selection_mode').default('FIXED').notNull(),
    durasiMenit: integer('durasi_menit').default(90).notNull(),
    passingGrade: numeric('passing_grade', { precision: 5, scale: 2 }).default('60.00').notNull(),
    shuffleQuestions: boolean('shuffle_questions').default(true).notNull(),
    shuffleOptions: boolean('shuffle_options').default(true).notNull(),
    navigationMode: cbtNavigationModeEnum('navigation_mode').default('FREE').notNull(),
    penaltyWrongAnswer: numeric('penalty_wrong_answer', { precision: 5, scale: 2 }).default('0.00').notNull(),
    maxCheatViolations: integer('max_cheat_violations').default(5).notNull(),
    requireFullscreen: boolean('require_fullscreen').default(true).notNull(),
    requireSeb: boolean('require_seb').default(false).notNull(),
    sebConfigKeyHash: text('seb_config_key_hash'),
    resultVisibility: cbtResultVisibilityEnum('result_visibility').default('AFTER_SESSION_END').notNull(),
    showExplanation: boolean('show_explanation').default(false).notNull(),
    /** Aktifkan kelompok soal berurutan + timer per kelompok. */
    sectionsEnabled: boolean('sections_enabled').default(false).notNull(),
    /** Izinkan peserta berpindah bebas antar kelompok (maju/kembali) selama kelompok masih aktif. */
    allowSectionNavigation: boolean('allow_section_navigation').default(false).notNull(),
    /** Attempt yang dimulai sebelum timestamp ini tidak terkena aturan section. */
    sectionsEnabledAt: timestamp('sections_enabled_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    uqKode: unique('uq_cbt_exam_kode').on(t.kodeUjian),
    ownerIdx: index('idx_cbt_exam_owner').on(t.ownerUserId),
    contextIdx: index('idx_cbt_exam_context').on(t.contextType, t.programStudiId),
  }),
);

export type CbtExamSectionGroupType = 'PASSAGE' | 'TOPIC' | 'STANDALONE';

// 7. Konfigurasi Kelompok Soal & Durasi per Paket Ujian
export const cbtExamSections = pgTable(
  'cbt_exam_sections',
  {
    id: serial('id').primaryKey(),
    examId: integer('exam_id')
      .notNull()
      .references(() => cbtExams.id, { onDelete: 'cascade' }),
    /** 'passage:<id>' | 'topic:<id>' | 'standalone' */
    sectionKey: varchar('section_key', { length: 80 }).notNull(),
    groupType: varchar('group_type', { length: 20 }).$type<CbtExamSectionGroupType>().notNull(),
    nama: varchar('nama', { length: 255 }).notNull(),
    urutan: integer('urutan').default(1).notNull(),
    /** NULL = tanpa batas waktu kelompok (tetap dibatasi durasi total ujian). */
    durasiMenit: integer('durasi_menit'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    uqSectionKey: unique('uq_cbt_exam_section_key').on(t.examId, t.sectionKey),
    examOrderIdx: index('idx_cbt_exam_sections_order').on(t.examId, t.urutan),
  }),
);

// 7. Blueprint Komposisi Acak & Daftar Butir Soal Tetap
export const cbtExamBlueprints = pgTable(
  'cbt_exam_blueprints',
  {
    id: serial('id').primaryKey(),
    examId: integer('exam_id')
      .notNull()
      .references(() => cbtExams.id, { onDelete: 'cascade' }),
    bankId: integer('bank_id')
      .notNull()
      .references(() => cbtQuestionBanks.id, { onDelete: 'cascade' }),
    topicId: integer('topic_id').references(() => cbtQuestionTopics.id, { onDelete: 'set null' }),
    tingkatKesulitan: cbtDifficultyEnum('tingkat_kesulitan').notNull(),
    jumlahSoal: integer('jumlah_soal').notNull(),
    bobotPerSoal: numeric('bobot_per_soal', { precision: 5, scale: 2 }).default('1.00').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    examIdx: index('idx_cbt_blueprint_exam').on(t.examId),
  }),
);

export const cbtExamQuestions = pgTable(
  'cbt_exam_questions',
  {
    id: serial('id').primaryKey(),
    examId: integer('exam_id')
      .notNull()
      .references(() => cbtExams.id, { onDelete: 'cascade' }),
    questionId: integer('question_id')
      .notNull()
      .references(() => cbtQuestions.id, { onDelete: 'cascade' }),
    urutan: integer('urutan').default(1).notNull(),
    bobot: numeric('bobot', { precision: 5, scale: 2 }).default('1.00').notNull(),
    scoringMode: text('scoring_mode').default('NORMAL').notNull(),
    shuffleOptionsOverride: boolean('shuffle_options_override'),
    orderPinned: boolean('order_pinned').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    uqExamQuestion: unique('uq_cbt_exam_question').on(t.examId, t.questionId),
    examIdx: index('idx_cbt_exam_questions_exam').on(t.examId, t.urutan),
  }),
);

// 8. Jadwal & Sesi Pelaksanaan Ujian
export const cbtSchedules = pgTable(
  'cbt_schedules',
  {
    id: serial('id').primaryKey(),
    examId: integer('exam_id')
      .notNull()
      .references(() => cbtExams.id, { onDelete: 'cascade' }),
    namaSesi: varchar('nama_sesi', { length: 255 }).notNull(),
    ruangan: varchar('ruangan', { length: 100 }),
    waktuMulai: timestamp('waktu_mulai').notNull(),
    /** NULL = sesi tanpa batas akhir; berakhir saat pengawas menutup sesi. */
    waktuSelesai: timestamp('waktu_selesai'),
    /** Awal grace period saat sesi ditutup; NULL jika belum pernah ditutup. */
    closingAt: timestamp('closing_at'),
    /** Waktu seluruh attempt sisa selesai difinalisasi setelah grace period. */
    finalizedAt: timestamp('finalized_at'),
    tokenRuang: varchar('token_ruang', { length: 10 }).notNull(),
    tokenUpdatedAt: timestamp('token_updated_at').defaultNow().notNull(),
    /**
     * Nilai maksimal sesi (0-100). Nilai CBT = nilai_max × skor / skor_max.
     * NULL = 100. Berguna untuk sesi remedial agar plafon nilai dapat dibatasi.
     */
    nilaiMax: numeric('nilai_max', { precision: 5, scale: 2 }),
    /**
     * Rilis hasil ke peserta. NULL = ikuti `resultVisibility` paket soal,
     * true = paksa tampil, false = paksa sembunyikan.
     */
    hasilDirilis: boolean('hasil_dirilis'),
    // Logical References ke Core SIMAK
    periodeId: integer('periode_id'),
    kelasKuliahId: integer('kelas_kuliah_id'),
    rombelPraktikumId: integer('rombel_praktikum_id'),
    komponenNilaiId: integer('komponen_nilai_id'),
    subKomponenNilaiId: integer('sub_komponen_nilai_id'),
    admissionSessionId: integer('admission_session_id'),
    admissionStageId: integer('admission_stage_id'),
    selectionComponentId: integer('selection_component_id'),
    // Gate Eligibilitas
    enforceAttendanceEligibility: boolean('enforce_attendance_eligibility').default(false).notNull(),
    enforceFinanceEligibility: boolean('enforce_finance_eligibility').default(false).notNull(),
    catatanPengawas: text('catatan_pengawas'),
    bapSignatureUuid: uuid('bap_signature_uuid'),
    statusSesi: cbtScheduleStatusEnum('status_sesi').default('TERJADWAL').notNull(),
    proctorSettings: jsonb('proctor_settings').$type<CbtProctorSettings>(),
    createdBy: integer('created_by'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    examIdx: index('idx_cbt_sched_exam').on(t.examId, t.statusSesi),
    waktuIdx: index('idx_cbt_sched_waktu').on(t.waktuMulai, t.waktuSelesai),
    kelasIdx: index('idx_cbt_sched_kelas').on(t.kelasKuliahId),
  }),
);

/**
 * Paket soal yang tersedia dalam satu sesi ujian (sesi multi-paket).
 *
 * Satu sesi CBT dapat memuat beberapa paket soal (mis. varian A/B untuk
 * mencegah kecurangan) sementara peserta, waktu, token ruang, dan pengawas
 * tetap satu. `cbt_schedules.examId` dipertahankan sebagai paket utama/default
 * agar sesi lama tetap berjalan tanpa perubahan data.
 *
 * Nilai override di baris ini boleh NULL, artinya mewarisi konfigurasi paket
 * soal (`cbt_exams`).
 */
export const cbtScheduleExams = pgTable(
  'cbt_schedule_exams',
  {
    id: serial('id').primaryKey(),
    scheduleId: integer('schedule_id')
      .notNull()
      .references(() => cbtSchedules.id, { onDelete: 'cascade' }),
    examId: integer('exam_id')
      .notNull()
      .references(() => cbtExams.id, { onDelete: 'restrict' }),
    /** Label tampil pada pengawas/peserta, mis. 'A', 'B', 'Kelompok 1'. */
    label: varchar('label', { length: 32 }).notNull(),
    urutan: integer('urutan').default(0).notNull(),
    /** Override per paket; NULL = ikut paket soal. */
    durasiMenit: integer('durasi_menit'),
    passingGrade: numeric('passing_grade', { precision: 5, scale: 2 }),
    resultVisibility: varchar('result_visibility', { length: 24 }),
    shuffleQuestions: boolean('shuffle_questions'),
    shuffleOptions: boolean('shuffle_options'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    uqSchedExam: unique('uq_cbt_sched_exam').on(t.scheduleId, t.examId),
    uqSchedLabel: unique('uq_cbt_sched_exam_label').on(t.scheduleId, t.label),
    examIdx: index('idx_cbt_sched_exam_exam').on(t.examId),
  }),
);

// 9. Pengawas Jadwal Ujian
export const cbtScheduleProctors = pgTable(
  'cbt_schedule_proctors',
  {
    id: serial('id').primaryKey(),
    scheduleId: integer('schedule_id')
      .notNull()
      .references(() => cbtSchedules.id, { onDelete: 'cascade' }),
    userId: integer('user_id').notNull(),
    namaPengawasSnapshot: varchar('nama_pengawas_snapshot', { length: 255 }),
    isKoordinator: boolean('is_koordinator').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    uqSchedProctor: unique('uq_cbt_sched_proctor').on(t.scheduleId, t.userId),
  }),
);

/**
 * Penugasan dosen pemeriksa esai per sesi CBT. Berbeda dari pengawas ruang:
 * hanya boleh melihat rekap, review, dan memberi skor esai; tidak boleh
 * mengubah sesi, mengawasi ruang, atau menyinkronkan nilai.
 */
export const cbtScheduleEssayGraders = pgTable(
  'cbt_schedule_essay_graders',
  {
    id: serial('id').primaryKey(),
    scheduleId: integer('schedule_id')
      .notNull()
      .references(() => cbtSchedules.id, { onDelete: 'cascade' }),
    userId: integer('user_id').notNull(),
    namaDosenSnapshot: varchar('nama_dosen_snapshot', { length: 255 }),
    assignedByUserId: integer('assigned_by_user_id'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    uqSchedEssayGrader: unique('uq_cbt_schedule_essay_grader').on(t.scheduleId, t.userId),
    userIdx: index('idx_cbt_schedule_essay_graders_user').on(t.userId, t.scheduleId),
  }),
);

// 10. Daftar Peserta Terdaftar & Eksternal (ID Ditentukan Panitia)
export const cbtParticipants = pgTable(
  'cbt_participants',
  {
    id: serial('id').primaryKey(),
    scheduleId: integer('schedule_id')
      .notNull()
      .references(() => cbtSchedules.id, { onDelete: 'cascade' }),
    participantType: cbtParticipantTypeEnum('participant_type').default('MAHASISWA').notNull(),
    nomorPeserta: varchar('nomor_peserta', { length: 64 }).notNull(),
    userId: integer('user_id'),
    mahasiswaId: integer('mahasiswa_id'),
    applicationId: integer('application_id'),
    /**
     * Paket soal yang dikerjakan peserta ini bila sesi memakai multi-paket.
     * NULL = paket utama sesi (`cbt_schedules.examId`).
     */
    examId: integer('exam_id').references(() => cbtExams.id, { onDelete: 'restrict' }),
    namaLengkap: varchar('nama_lengkap', { length: 255 }).notNull(),
    email: varchar('email', { length: 255 }),
    nik: varchar('nik', { length: 32 }),
    instansiAtauProdi: varchar('instansi_atau_prodi', { length: 255 }),
    posisiTarget: varchar('posisi_target', { length: 255 }),
    accessPinHash: text('access_pin_hash'),
    accessPinEncrypted: text('access_pin_encrypted'),
    isAttendanceEligible: boolean('is_attendance_eligible').default(true).notNull(),
    persentaseHadirSnapshot: numeric('persentase_hadir_snapshot', { precision: 5, scale: 2 }),
    isFinanceEligible: boolean('is_finance_eligible').default(true).notNull(),
    isEligibleOverride: boolean('is_eligible_override').default(false).notNull(),
    overrideReason: text('override_reason'),
    extraTimeMinutes: integer('extra_time_minutes').default(0).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    uqSchedNomor: unique('uq_cbt_sched_nomor_peserta').on(t.scheduleId, t.nomorPeserta),
    schedIdx: index('idx_cbt_participant_sched').on(t.scheduleId, t.participantType),
    nomorIdx: index('idx_cbt_participant_nomor').on(t.nomorPeserta),
  }),
);

/**
 * Pengecualian peserta per sesi CBT.
 *
 * Mencatat mahasiswa yang sengaja dikeluarkan pengawas dari satu sesi. Tanpa
 * catatan ini, jadwal berbasis kelas kuliah akan muncul kembali di portal
 * mahasiswa karena fallback KRS (dan bisa ter-auto-enroll saat login).
 * Baris dihapus lagi ketika peserta ditambahkan ulang ke sesi tersebut.
 */
export const cbtScheduleExclusions = pgTable(
  'cbt_schedule_exclusions',
  {
    id: serial('id').primaryKey(),
    scheduleId: integer('schedule_id')
      .notNull()
      .references(() => cbtSchedules.id, { onDelete: 'cascade' }),
    nomorPeserta: varchar('nomor_peserta', { length: 64 }).notNull(),
    userId: integer('user_id'),
    mahasiswaId: integer('mahasiswa_id'),
    email: varchar('email', { length: 255 }),
    namaSnapshot: varchar('nama_snapshot', { length: 255 }),
    alasan: text('alasan'),
    createdBy: integer('created_by'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    uqSchedNomor: unique('uq_cbt_sched_exclusion_nomor').on(t.scheduleId, t.nomorPeserta),
    schedIdx: index('idx_cbt_sched_exclusion_sched').on(t.scheduleId),
    mhsIdx: index('idx_cbt_sched_exclusion_mhs').on(t.mahasiswaId),
    userIdx: index('idx_cbt_sched_exclusion_user').on(t.userId),
  }),
);

// 11. Sesi Percobaan Ujian Peserta
export const cbtAttempts = pgTable(
  'cbt_attempts',
  {
    id: serial('id').primaryKey(),
    scheduleId: integer('schedule_id')
      .notNull()
      .references(() => cbtSchedules.id, { onDelete: 'cascade' }),
    participantId: integer('participant_id')
      .notNull()
      .references(() => cbtParticipants.id, { onDelete: 'cascade' }),
    /**
     * Snapshot paket soal yang dikerjakan saat attempt dibuat. Wajib dipakai
     * untuk memuat soal, bobot, durasi, dan passing grade agar perubahan paket
     * sesi tidak mengubah pengerjaan yang sudah berjalan.
     */
    examId: integer('exam_id').references(() => cbtExams.id, { onDelete: 'restrict' }),
    examLabelSnapshot: varchar('exam_label_snapshot', { length: 32 }),
    status: cbtAttemptStatusEnum('status').default('IN_PROGRESS').notNull(),
    startedAt: timestamp('started_at').defaultNow().notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    submittedAt: timestamp('submitted_at'),
    lastHeartbeatAt: timestamp('last_heartbeat_at').defaultNow().notNull(),
    /** Jumlah gap heartbeat mencurigakan (guard server, ditandai bukan diblokir). */
    heartbeatGapCount: integer('heartbeat_gap_count').default(0).notNull(),
    /** Gap heartbeat terbesar yang tercatat (detik), untuk review pengawas. */
    lastHeartbeatGapSeconds: integer('last_heartbeat_gap_seconds'),
    activeSessionToken: varchar('active_session_token', { length: 128 }).notNull(),
    deviceFingerprint: varchar('device_fingerprint', { length: 255 }),
    ipAddress: varchar('ip_address', { length: 64 }),
    userAgent: text('user_agent'),
    deviceInfo: jsonb('device_info').$type<CbtClientDeviceInfo>(),
    questionOrderJson: jsonb('question_order_json').notNull(),
    /** Snapshot konten (teks soal, opsi, urutan acak) saat attempt dimulai. */
    questionSnapshotJson: jsonb('question_snapshot_json'),
    /** Section yang sedang dikerjakan (NULL untuk paket tanpa timer kelompok). */
    currentSectionKey: varchar('current_section_key', { length: 80 }),
    /**
     * Snapshot kebijakan kelompok soal saat attempt dibuat. `true` = peserta
     * boleh berpindah kelompok bebas (timer tetap berjalan sampai habis).
     */
    allowSectionNavigation: boolean('allow_section_navigation').default(false).notNull(),
    /** Saat attempt pertama kali terkunci; dipakai untuk durasi terblokir di log. */
    lockedAt: timestamp('locked_at'),
    cheatViolationCount: integer('cheat_violation_count').default(0).notNull(),
    lockReason: text('lock_reason'),
    lastWebcamSnapshot: text('last_webcam_snapshot'),
    lastWebcamCapturedAt: timestamp('last_webcam_captured_at'),
    objectiveScore: numeric('objective_score', { precision: 6, scale: 2 }).default('0.00').notNull(),
    essayScore: numeric('essay_score', { precision: 6, scale: 2 }).default('0.00').notNull(),
    finalScore: numeric('final_score', { precision: 6, scale: 2 }).default('0.00').notNull(),
    isPassed: boolean('is_passed').default(false).notNull(),
    isSyncedToTarget: boolean('is_synced_to_target').default(false).notNull(),
    syncedAt: timestamp('synced_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    uqParticipantAttempt: unique('uq_cbt_sched_participant_attempt').on(t.scheduleId, t.participantId),
    statusIdx: index('idx_cbt_attempt_status').on(t.scheduleId, t.status),
    tokenIdx: index('idx_cbt_attempt_token').on(t.activeSessionToken),
  }),
);

// 12. Jawaban Butir Soal & Log Pelanggaran Ujian
export type CbtAttemptSectionStatus = 'PENDING' | 'ACTIVE' | 'COMPLETED' | 'EXPIRED';

export const cbtAttemptSections = pgTable(
  'cbt_attempt_sections',
  {
    id: serial('id').primaryKey(),
    attemptId: integer('attempt_id')
      .notNull()
      .references(() => cbtAttempts.id, { onDelete: 'cascade' }),
    sectionKey: varchar('section_key', { length: 80 }).notNull(),
    nama: varchar('nama', { length: 255 }).notNull(),
    urutan: integer('urutan').notNull(),
    /** Snapshot durasi konfigurasi saat attempt dimulai. NULL = tanpa batas. */
    durasiMenit: integer('durasi_menit'),
    status: varchar('status', { length: 20 }).$type<CbtAttemptSectionStatus>().default('PENDING').notNull(),
    startedAt: timestamp('started_at'),
    expiresAt: timestamp('expires_at'),
    completedAt: timestamp('completed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    uqAttemptSectionKey: unique('uq_cbt_attempt_section_key').on(t.attemptId, t.sectionKey),
    attemptOrderIdx: index('idx_cbt_attempt_sections_order').on(t.attemptId, t.urutan),
  }),
);

export type CbtAnswerAttachmentSource = 'CAMERA_REAR' | 'CAMERA_FRONT' | 'WEBCAM' | 'SCANNER' | 'UPLOAD';

export interface CbtAnswerAttachment {
  id: string;
  url: string;
  fileName: string;
  mimeType: string;
  size: number;
  width?: number | null;
  height?: number | null;
  source: CbtAnswerAttachmentSource;
  capturedAt: string;
  blurScore?: number | null;
}

export const cbtAttemptAttachments = pgTable(
  'cbt_attempt_attachments',
  {
    id: text('id').primaryKey(),
    attemptId: integer('attempt_id')
      .notNull()
      .references(() => cbtAttempts.id, { onDelete: 'cascade' }),
    questionId: integer('question_id')
      .notNull()
      .references(() => cbtQuestions.id, { onDelete: 'cascade' }),
    fileUrl: text('file_url').notNull(),
    fileName: varchar('file_name', { length: 255 }).notNull(),
    mimeType: varchar('mime_type', { length: 100 }).notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    width: integer('width'),
    height: integer('height'),
    source: varchar('source', { length: 20 }).$type<CbtAnswerAttachmentSource>().notNull(),
    blurScore: numeric('blur_score', { precision: 6, scale: 2 }),
    capturedAt: timestamp('captured_at'),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    lookupIdx: index('idx_cbt_attempt_attachments_lookup').on(t.attemptId, t.questionId, t.isActive),
  }),
);

export const cbtAttemptAnswers = pgTable(
  'cbt_attempt_answers',
  {
    id: serial('id').primaryKey(),
    attemptId: integer('attempt_id')
      .notNull()
      .references(() => cbtAttempts.id, { onDelete: 'cascade' }),
    questionId: integer('question_id')
      .notNull()
      .references(() => cbtQuestions.id, { onDelete: 'cascade' }),
    selectedOptionIds: jsonb('selected_option_ids'),
    answerText: text('answer_text'),
    attachmentUrl: text('attachment_url'),
    /** Daftar lampiran foto esai (maks. 3) hasil kamera/scanner. */
    attachmentsJson: jsonb('attachments_json').$type<CbtAnswerAttachment[]>(),
    isDoubtful: boolean('is_doubtful').default(false).notNull(),
    isCorrect: boolean('is_correct'),
    scoreEarned: numeric('score_earned', { precision: 5, scale: 2 }).default('0.00').notNull(),
    graderUserId: integer('grader_user_id'),
    graderFeedback: text('grader_feedback'),
    clientUpdatedAt: timestamp('client_updated_at'),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    uqAttemptQuestion: unique('uq_cbt_attempt_question').on(t.attemptId, t.questionId),
    attemptIdx: index('idx_cbt_answer_attempt').on(t.attemptId),
  }),
);

export const cbtCheatLogs = pgTable(
  'cbt_cheat_logs',
  {
    id: serial('id').primaryKey(),
    attemptId: integer('attempt_id')
      .notNull()
      .references(() => cbtAttempts.id, { onDelete: 'cascade' }),
    eventType: cbtCheatEventTypeEnum('event_type').notNull(),
    keterangan: text('keterangan').notNull(),
    metadataJson: jsonb('metadata_json'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    attemptIdx: index('idx_cbt_cheat_attempt').on(t.attemptId, t.createdAt),
  }),
);

/**
 * Jejak perubahan konten ujian (teks soal/opsi/kunci) yang terjadi setelah
 * paket dipakai pada sesi ujian. Dipakai untuk audit & peringatan pengawas.
 */
export const cbtContentChanges = pgTable(
  'cbt_content_changes',
  {
    id: serial('id').primaryKey(),
    examId: integer('exam_id')
      .notNull()
      .references(() => cbtExams.id, { onDelete: 'cascade' }),
    questionId: integer('question_id').references(() => cbtQuestions.id, { onDelete: 'set null' }),
    actorUserId: integer('actor_user_id'),
    action: varchar('action', { length: 40 }).notNull(),
    beforeJson: jsonb('before_json'),
    afterJson: jsonb('after_json'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    examIdx: index('idx_cbt_content_changes_exam').on(t.examId, t.createdAt),
  }),
);

// Relasi Antar Tabel CBT
export const cbtQuestionBanksRelations = relations(cbtQuestionBanks, ({ many }) => ({
  topics: many(cbtQuestionTopics),
  passages: many(cbtQuestionPassages),
  questions: many(cbtQuestions),
  exams: many(cbtExams),
}));

export const cbtQuestionTopicsRelations = relations(cbtQuestionTopics, ({ one, many }) => ({
  bank: one(cbtQuestionBanks, {
    fields: [cbtQuestionTopics.bankId],
    references: [cbtQuestionBanks.id],
  }),
  questions: many(cbtQuestions),
}));

export const cbtQuestionPassagesRelations = relations(cbtQuestionPassages, ({ one, many }) => ({
  bank: one(cbtQuestionBanks, {
    fields: [cbtQuestionPassages.bankId],
    references: [cbtQuestionBanks.id],
  }),
  questions: many(cbtQuestions),
}));

export const cbtQuestionsRelations = relations(cbtQuestions, ({ one, many }) => ({
  bank: one(cbtQuestionBanks, {
    fields: [cbtQuestions.bankId],
    references: [cbtQuestionBanks.id],
  }),
  topic: one(cbtQuestionTopics, {
    fields: [cbtQuestions.topicId],
    references: [cbtQuestionTopics.id],
  }),
  passage: one(cbtQuestionPassages, {
    fields: [cbtQuestions.passageId],
    references: [cbtQuestionPassages.id],
  }),
  options: many(cbtQuestionOptions),
  attemptAnswers: many(cbtAttemptAnswers),
}));

export const cbtQuestionOptionsRelations = relations(cbtQuestionOptions, ({ one }) => ({
  question: one(cbtQuestions, {
    fields: [cbtQuestionOptions.questionId],
    references: [cbtQuestions.id],
  }),
}));

export const cbtExamsRelations = relations(cbtExams, ({ one, many }) => ({
  bank: one(cbtQuestionBanks, {
    fields: [cbtExams.bankId],
    references: [cbtQuestionBanks.id],
  }),
  blueprints: many(cbtExamBlueprints),
  fixedQuestions: many(cbtExamQuestions),
  schedules: many(cbtSchedules),
}));

export const cbtScheduleExamsRelations = relations(cbtScheduleExams, ({ one }) => ({
  schedule: one(cbtSchedules, {
    fields: [cbtScheduleExams.scheduleId],
    references: [cbtSchedules.id],
  }),
  exam: one(cbtExams, {
    fields: [cbtScheduleExams.examId],
    references: [cbtExams.id],
  }),
}));

export const cbtSchedulesRelations = relations(cbtSchedules, ({ one, many }) => ({
  exam: one(cbtExams, {
    fields: [cbtSchedules.examId],
    references: [cbtExams.id],
  }),
  proctors: many(cbtScheduleProctors),
  participants: many(cbtParticipants),
  attempts: many(cbtAttempts),
  packages: many(cbtScheduleExams),
}));

export const cbtParticipantsRelations = relations(cbtParticipants, ({ one, many }) => ({
  schedule: one(cbtSchedules, {
    fields: [cbtParticipants.scheduleId],
    references: [cbtSchedules.id],
  }),
  exam: one(cbtExams, {
    fields: [cbtParticipants.examId],
    references: [cbtExams.id],
  }),
  attempts: many(cbtAttempts),
}));

export const cbtAttemptsRelations = relations(cbtAttempts, ({ one, many }) => ({
  schedule: one(cbtSchedules, {
    fields: [cbtAttempts.scheduleId],
    references: [cbtSchedules.id],
  }),
  participant: one(cbtParticipants, {
    fields: [cbtAttempts.participantId],
    references: [cbtParticipants.id],
  }),
  exam: one(cbtExams, {
    fields: [cbtAttempts.examId],
    references: [cbtExams.id],
  }),
  answers: many(cbtAttemptAnswers),
  cheatLogs: many(cbtCheatLogs),
}));

export const cbtAttemptAnswersRelations = relations(cbtAttemptAnswers, ({ one }) => ({
  attempt: one(cbtAttempts, {
    fields: [cbtAttemptAnswers.attemptId],
    references: [cbtAttempts.id],
  }),
  question: one(cbtQuestions, {
    fields: [cbtAttemptAnswers.questionId],
    references: [cbtQuestions.id],
  }),
}));

export const cbtCheatLogsRelations = relations(cbtCheatLogs, ({ one }) => ({
  attempt: one(cbtAttempts, {
    fields: [cbtCheatLogs.attemptId],
    references: [cbtAttempts.id],
  }),
}));
