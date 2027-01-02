import { relations } from 'drizzle-orm';
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  serial,
  smallint,
  text,
  time,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const roleEnum = pgEnum('user_role', [
  'super_admin',
  'admin',
  'kaprodi',
  'dosen',
  'mahasiswa',
  'prodi',
  'keuangan',
  'guest',
  'calon_mahasiswa',
  'plp',
  'instruktur',
  'kemahasiswaan',
  'lppm',
  'wadir1',
  'wadir2',
  'wadir3',
  'direktur',
]);

export const applicationStatusEnum = pgEnum('application_status', [
  'draft',
  'awaiting_payment',
  'submitted',
  'documents_verified',
  'documents_rejected',
  'returned',
  'exam_scheduled',
  'exam_completed',
  'passed',
  'failed',
  're_registration',
  'nim_issued',
]);
export const jenisKelaminEnum = pgEnum('jenis_kelamin', ['L', 'P']);
export const tagihanStatusEnum = pgEnum('tagihan_status', ['belum_bayar', 'cicilan', 'lunas']);

export const cplAspekEnum = pgEnum('cpl_aspek', ['sikap', 'pengetahuan', 'keterampilan_umum', 'keterampilan_khusus']);

export const versiKurikulumStatusEnum = pgEnum('versi_kurikulum_status', [
  'draft',
  'diajukan',
  'diperiksa',
  'disetujui',
  'ditolak',
  'dibatalkan',
]);

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  password: text('password').notNull(),
  nama: varchar('nama', { length: 255 }).notNull(),
  role: roleEnum('role').notNull().default('mahasiswa'),
  prodiIds: jsonb('prodi_ids').$type<number[]>().default([]).notNull(),
  isActive: boolean('is_active').default(false).notNull(),
  isGlobalScope: boolean('is_global_scope').default(false).notNull(),
  mustChangePassword: boolean('must_change_password').default(false).notNull(),
  theme: varchar('theme', { length: 20 }).default('light').notNull(),
  quickMenu: jsonb('quick_menu').$type<string[]>().default([]).notNull(),
  avatar: text('avatar'),
  googleId: varchar('google_id', { length: 255 }).unique(),
  authProvider: varchar('auth_provider', { length: 50 }).default('local').notNull(),
  twoFactorEnabled: boolean('two_factor_enabled').default(false).notNull(),
  twoFactorSecret: text('two_factor_secret'),
  twoFactorRecoveryCodes: jsonb('two_factor_recovery_codes').$type<string[]>().default([]),
  invitationStatus: varchar('invitation_status', { length: 20 }).default('belum_dikirim').notNull(),
  invitationSentAt: timestamp('invitation_sent_at'),
  invitationAcceptedAt: timestamp('invitation_accepted_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const userRoles = pgTable('user_roles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  role: roleEnum('role').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const programStudi = pgTable('program_studi', {
  id: serial('id').primaryKey(),
  kode: varchar('kode', { length: 50 }).notNull().unique(),
  nama: varchar('nama', { length: 255 }).notNull(),
  jenjang: varchar('jenjang', { length: 10 }).notNull(), // D3, D4, dll.
  status: varchar('status', { length: 20 }).notNull().default('aktif'), // 'aktif', 'tidak_aktif', 'persiapan'
  idPddikti: varchar('id_pddikti', { length: 50 }).unique(),
  kodeProdiPddikti: varchar('kode_prodi_pddikti', { length: 50 }),
  nomorSkIzinOperasional: varchar('nomor_sk_izin_operasional', { length: 100 }),
  tanggalSkIzinOperasional: date('tanggal_sk_izin_operasional', { mode: 'string' }),
  tanggalSkIzinOperasionalBerlakuMulai: date('tanggal_sk_izin_operasional_berlaku_mulai', { mode: 'string' }),
  fileSkIzinOperasional: text('file_sk_izin_operasional'),
  nilaiAkreditasi: varchar('nilai_akreditasi', { length: 50 }),
  tanggalSkAkreditasi: date('tanggal_sk_akreditasi', { mode: 'string' }),
  tanggalSkAkreditasiBerlakuMulai: date('tanggal_sk_akreditasi_berlaku_mulai', { mode: 'string' }),
  fileSkAkreditasi: text('file_sk_akreditasi'),
  isSynced: boolean('is_synced').default(false).notNull(),
  lastSyncAt: timestamp('last_sync_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const dosen = pgTable('dosen', {
  id: serial('id').primaryKey(),
  nip: varchar('nip', { length: 50 }).notNull().unique(),
  gelarDepan: varchar('gelar_depan', { length: 50 }),
  nama: varchar('nama', { length: 255 }).notNull(),
  gelarBelakang: varchar('gelar_belakang', { length: 100 }),
  email: varchar('email', { length: 255 }).notNull().unique(),
  programStudiId: integer('program_studi_id').references(() => programStudi.id, { onDelete: 'restrict' }),
  idPddikti: varchar('id_pddikti', { length: 50 }).unique(),
  isSynced: boolean('is_synced').default(false).notNull(),
  lastSyncAt: timestamp('last_sync_at'),
  nidn: varchar('nidn', { length: 50 }).unique(),
  nuptk: varchar('nuptk', { length: 20 }).unique(),
  pohonIlmu: varchar('pohon_ilmu', { length: 255 }),
  cabangIlmu: varchar('cabang_ilmu', { length: 255 }),
  nik: varchar('nik', { length: 16 }),
  jenisKelamin: jenisKelaminEnum('jenis_kelamin'),
  tanggalLahir: date('tanggal_lahir', { mode: 'string' }),
  tempatLahir: varchar('tempat_lahir', { length: 100 }),
  idAgama: integer('id_agama'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const mahasiswa = pgTable('mahasiswa', {
  id: serial('id').primaryKey(),
  nim: varchar('nim', { length: 50 }).notNull().unique(),
  nama: varchar('nama', { length: 255 }).notNull(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  angkatan: varchar('angkatan', { length: 4 }), // misal "2024"
  programStudiId: integer('program_studi_id').references(() => programStudi.id, { onDelete: 'restrict' }),
  dosenPaId: integer('dosen_pa_id').references(() => dosen.id, { onDelete: 'set null' }),
  status: varchar('status', { length: 50 }).notNull().default('aktif'), // aktif, cuti, lulus, drop_out
  idPddikti: varchar('id_pddikti', { length: 50 }).unique(),
  isSynced: boolean('is_synced').default(false).notNull(),
  lastSyncAt: timestamp('last_sync_at'),
  namaIbuKandung: varchar('nama_ibu_kandung', { length: 255 }),
  nik: varchar('nik', { length: 16 }).unique(),
  jenisKelamin: jenisKelaminEnum('jenis_kelamin').notNull(),
  tanggalLahir: date('tanggal_lahir', { mode: 'string' }),
  tempatLahir: varchar('tempat_lahir', { length: 100 }),
  idAgama: integer('id_agama'),
  nisn: varchar('nisn', { length: 20 }),
  npsn: varchar('npsn', { length: 20 }),
  jalan: text('jalan'),
  rt: varchar('rt', { length: 5 }),
  rw: varchar('rw', { length: 5 }),
  kodePos: varchar('kode_pos', { length: 10 }),
  kewarganegaraan: varchar('kewarganegaraan', { length: 5 }).default('ID'),
  foto: text('foto'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const periodeAkademik = pgTable('periode_akademik', {
  id: varchar('id', { length: 5 }).primaryKey(), // misal "20231"
  nama: varchar('nama', { length: 100 }).notNull(),
  aktif: boolean('aktif').default(false).notNull(),
  idPddikti: varchar('id_pddikti', { length: 50 }).unique(),
  isSynced: boolean('is_synced').default(false).notNull(),
  lastSyncAt: timestamp('last_sync_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const mataKuliah = pgTable(
  'mata_kuliah',
  {
    id: serial('id').primaryKey(),
    programStudiId: integer('program_studi_id')
      .notNull()
      .references(() => programStudi.id, { onDelete: 'restrict' }),
    kode: varchar('kode', { length: 50 }).notNull(),
    nama: varchar('nama', { length: 255 }).notNull(),
    sksTotal: integer('sks_total').notNull(),
    sksTatapMuka: integer('sks_tatap_muka'),
    sksPraktek: integer('sks_praktek'),
    sksPraktekLapangan: integer('sks_praktek_lapangan').default(0),
    sksSimulasi: integer('sks_simulasi').default(0),
    idPddikti: varchar('id_pddikti', { length: 50 }).unique(),
    isSynced: boolean('is_synced').default(false).notNull(),
    lastSyncAt: timestamp('last_sync_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    unq: unique('mata_kuliah_prodi_kode_unique').on(t.programStudiId, t.kode),
  }),
);

export const kelasKuliah = pgTable('kelas_kuliah', {
  id: serial('id').primaryKey(),
  mataKuliahId: integer('mata_kuliah_id')
    .notNull()
    .references(() => mataKuliah.id, { onDelete: 'restrict' }),
  periodeId: varchar('periode_id', { length: 5 })
    .notNull()
    .references(() => periodeAkademik.id, { onDelete: 'restrict' }),
  namaKelas: varchar('nama_kelas', { length: 50 }).notNull(),
  isLocked: boolean('is_locked').default(false).notNull(),
  tanggalMulaiEfektif: date('tanggal_mulai_efektif', { mode: 'string' }),
  tanggalAkhirEfektif: date('tanggal_akhir_efektif', { mode: 'string' }),
  idPddikti: varchar('id_pddikti', { length: 50 }).unique(),
  isSynced: boolean('is_synced').default(false).notNull(),
  lastSyncAt: timestamp('last_sync_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const dosenPengajarKelas = pgTable('dosen_pengajar_kelas', {
  id: serial('id').primaryKey(),
  dosenId: integer('dosen_id')
    .notNull()
    .references(() => dosen.id, { onDelete: 'cascade' }),
  kelasKuliahId: integer('kelas_kuliah_id')
    .notNull()
    .references(() => kelasKuliah.id, { onDelete: 'cascade' }),
  sksBebanMengajar: integer('sks_beban_mengajar'),
  idPddikti: varchar('id_pddikti', { length: 50 }).unique(),
  isSynced: boolean('is_synced').default(false).notNull(),
  lastSyncAt: timestamp('last_sync_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const tagihan = pgTable(
  'tagihan',
  {
    id: serial('id').primaryKey(),
    mahasiswaId: integer('mahasiswa_id')
      .notNull()
      .references(() => mahasiswa.id, { onDelete: 'cascade' }),
    periodeId: varchar('periode_id', { length: 5 })
      .notNull()
      .references(() => periodeAkademik.id, { onDelete: 'restrict' }),
    nominal: integer('nominal').notNull(),
    nominalTerbayar: integer('nominal_terbayar').default(0).notNull(),
    status: tagihanStatusEnum('status').notNull().default('belum_bayar'),
    tanggalBayar: timestamp('tanggal_bayar'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    unq: unique('tagihan_mahasiswa_periode_unique_idx').on(t.mahasiswaId, t.periodeId),
  }),
);

export const krs = pgTable(
  'krs',
  {
    id: serial('id').primaryKey(),
    mahasiswaId: integer('mahasiswa_id')
      .notNull()
      .references(() => mahasiswa.id, { onDelete: 'cascade' }),
    kelasKuliahId: integer('kelas_kuliah_id')
      .notNull()
      .references(() => kelasKuliah.id, { onDelete: 'cascade' }),
    nilaiAngka: numeric('nilai_angka', { precision: 5, scale: 2 }),
    nilaiHuruf: varchar('nilai_huruf', { length: 5 }),
    nilaiIndeks: numeric('nilai_indeks', { precision: 3, scale: 2 }),
    useInGpa: boolean('use_in_gpa').default(true).notNull(),
    isApproved: boolean('is_approved').default(false).notNull(),
    /** Rilis nilai per mahasiswa ditahan: disembunyikan dari mahasiswa & dikecualikan dari IP walau kelas terkunci. */
    isWithheld: boolean('is_withheld').default(false).notNull(),
    approvedById: integer('approved_by_id').references(() => dosen.id, { onDelete: 'set null' }),
    approvedAt: timestamp('approved_at'),
    idPddikti: varchar('id_pddikti', { length: 50 }).unique(),
    isSynced: boolean('is_synced').default(false).notNull(),
    lastSyncAt: timestamp('last_sync_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (table) => {
    return {
      mahasiswaIdIdx: index('krs_mahasiswa_id_idx').on(table.mahasiswaId),
      kelasKuliahIdIdx: index('krs_kelas_kuliah_id_idx').on(table.kelasKuliahId),
      mahasiswaKelasUnique: unique('krs_mahasiswa_kelas_unique').on(table.mahasiswaId, table.kelasKuliahId),
    };
  },
);

// Relationships (references above are resolved lazily).

// ---------------------------------------------------------------------------
// Kelas mahasiswa (referensi administratif per semester)
// ---------------------------------------------------------------------------
// Berbeda dari `kelas_kuliah` (kelas per mata kuliah). `kelas_mahasiswa`
// mendefinisikan rombongan mahasiswa per periode: tingkat + huruf (+
// spesialisasi opsional). Label tampilan = `XY` atau `XY · Spesialisasi`.
export const kelasMahasiswa = pgTable(
  'kelas_mahasiswa',
  {
    id: serial('id').primaryKey(),
    periodeId: varchar('periode_id', { length: 5 })
      .notNull()
      .references(() => periodeAkademik.id, { onDelete: 'restrict' }),
    programStudiId: integer('program_studi_id')
      .notNull()
      .references(() => programStudi.id, { onDelete: 'cascade' }),
    /** Tingkat/angkatan kelas (1..8), bagian X dari label XY. */
    tingkat: smallint('tingkat').notNull(),
    /** Huruf rombel (A..Z), bagian Y dari label XY. */
    huruf: varchar('huruf', { length: 1 }).notNull(),
    /** Spesialisasi/konsentrasi bebas; kosong berarti kelas umum. */
    spesialisasi: varchar('spesialisasi', { length: 100 }).notNull().default(''),
    /** Bentuk ternormalisasi (lowercase, spasi dirapikan) untuk constraint unik. */
    spesialisasiKey: varchar('spesialisasi_key', { length: 100 }).notNull().default(''),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (table) => {
    return {
      unik: unique('kelas_mahasiswa_unique').on(
        table.periodeId,
        table.programStudiId,
        table.tingkat,
        table.huruf,
        table.spesialisasiKey,
      ),
      periodeIdx: index('kelas_mahasiswa_periode_idx').on(table.periodeId, table.programStudiId),
    };
  },
);

export const kelasMahasiswaAnggota = pgTable(
  'kelas_mahasiswa_anggota',
  {
    id: serial('id').primaryKey(),
    kelasMahasiswaId: integer('kelas_mahasiswa_id')
      .notNull()
      .references(() => kelasMahasiswa.id, { onDelete: 'cascade' }),
    mahasiswaId: integer('mahasiswa_id')
      .notNull()
      .references(() => mahasiswa.id, { onDelete: 'cascade' }),
    periodeId: varchar('periode_id', { length: 5 })
      .notNull()
      .references(() => periodeAkademik.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => {
    return {
      unik: unique('kelas_mahasiswa_anggota_unique').on(table.periodeId, table.mahasiswaId),
      kelasIdx: index('kelas_mahasiswa_anggota_kelas_idx').on(table.kelasMahasiswaId),
    };
  },
);

// Relations
export const userRolesRelations = relations(userRoles, ({ one }) => ({
  user: one(users, {
    fields: [userRoles.userId],
    references: [users.id],
  }),
}));

export const programStudiRelations = relations(programStudi, ({ many }) => ({
  mahasiswa: many(mahasiswa),
  dosen: many(dosen),
  angkatanKurikulum: many(angkatanKurikulum),
  kelompokApel: many(kelompokApel),
}));

export const mahasiswaRelations = relations(mahasiswa, ({ one, many }) => ({
  programStudi: one(programStudi, {
    fields: [mahasiswa.programStudiId],
    references: [programStudi.id],
  }),
  dosenPa: one(dosen, {
    fields: [mahasiswa.dosenPaId],
    references: [dosen.id],
  }),
  krs: many(krs),
  tagihan: many(tagihan),
  presensi: many(presensi),
  kompensasiBayar: many(kompensasiBayar),
  bimbingan: many(bimbingan),
  pelanggaran: many(pelanggaran),
  pengajuanYudisium: one(pengajuanYudisium),
  pengajuanCuti: many(pengajuanCuti),
  mahasiswaKeluar: many(mahasiswaKeluar),
  kelompokApelAnggota: many(kelompokApelAnggota),
  presensiApel: many(presensiApel),
}));

export const dosenRelations = relations(dosen, ({ one, many }) => ({
  programStudi: one(programStudi, {
    fields: [dosen.programStudiId],
    references: [programStudi.id],
  }),
  dosenPengajarKelas: many(dosenPengajarKelas),
  mahasiswaWali: many(mahasiswa),
  bimbingan: many(bimbingan),
  kelompokApelPj: many(kelompokApel, { relationName: 'dosenPj' }),
  sesiApel: many(sesiApel),
}));

export const periodeAkademikRelations = relations(periodeAkademik, ({ many }) => ({
  kelasKuliah: many(kelasKuliah),
}));

export const mataKuliahRelations = relations(mataKuliah, ({ one, many }) => ({
  programStudi: one(programStudi, {
    fields: [mataKuliah.programStudiId],
    references: [programStudi.id],
  }),
  kelasKuliah: many(kelasKuliah),
  cpmk: many(cpmk),
}));

export const kelasKuliahRelations = relations(kelasKuliah, ({ one, many }) => ({
  mataKuliah: one(mataKuliah, {
    fields: [kelasKuliah.mataKuliahId],
    references: [mataKuliah.id],
  }),
  periodeAkademik: one(periodeAkademik, {
    fields: [kelasKuliah.periodeId],
    references: [periodeAkademik.id],
  }),
  dosenPengajarKelas: many(dosenPengajarKelas),
  krs: many(krs),
  komponenNilai: many(komponenNilai),
}));

export const dosenPengajarKelasRelations = relations(dosenPengajarKelas, ({ one }) => ({
  dosen: one(dosen, {
    fields: [dosenPengajarKelas.dosenId],
    references: [dosen.id],
  }),
  kelasKuliah: one(kelasKuliah, {
    fields: [dosenPengajarKelas.kelasKuliahId],
    references: [kelasKuliah.id],
  }),
}));

export const krsRelations = relations(krs, ({ one, many }) => ({
  mahasiswa: one(mahasiswa, {
    fields: [krs.mahasiswaId],
    references: [mahasiswa.id],
  }),
  kelasKuliah: one(kelasKuliah, {
    fields: [krs.kelasKuliahId],
    references: [kelasKuliah.id],
  }),
  approvedBy: one(dosen, {
    fields: [krs.approvedById],
    references: [dosen.id],
  }),
  nilaiKomponenMahasiswa: many(nilaiKomponenMahasiswa),
}));

export const tagihanRelations = relations(tagihan, ({ one, many }) => ({
  mahasiswa: one(mahasiswa, {
    fields: [tagihan.mahasiswaId],
    references: [mahasiswa.id],
  }),
  periodeAkademik: one(periodeAkademik, {
    fields: [tagihan.periodeId],
    references: [periodeAkademik.id],
  }),
  angsuran: many(angsuranTagihan),
}));

export const presensiStatusEnum = pgEnum('presensi_status', [
  'hadir',
  'sakit',
  'izin',
  'telat',
  'alpa',
  'terlambat',
  'unknown',
]);

export const ketidakhadiranSumberEnum = pgEnum('ketidakhadiran_sumber', ['BAP', 'APEL', 'MANUAL', 'PRAKTIKUM']);

export const ketidakhadiranStatusEnum = pgEnum('ketidakhadiran_status', [
  'UNKNOWN',
  'HADIR',
  'SAKIT',
  'IZIN',
  'ALPA',
  'TERLAMBAT',
  'RUSAK',
  'CUTI',
]);

export const cpmk = pgTable(
  'cpmk',
  {
    id: serial('id').primaryKey(),
    mataKuliahId: integer('mata_kuliah_id')
      .notNull()
      .references(() => mataKuliah.id, { onDelete: 'cascade' }),
    kurikulumMataKuliahId: integer('kurikulum_mata_kuliah_id').references(() => kurikulumMataKuliah.id, {
      onDelete: 'set null',
    }),
    kode: varchar('kode', { length: 64 }).notNull(),
    deskripsi: text('deskripsi').notNull(),
    bobotMk: numeric('bobot_mk', { precision: 5, scale: 2 }),
    idPddikti: varchar('id_pddikti', { length: 50 }).unique(),
    isSynced: boolean('is_synced').default(false).notNull(),
    lastSyncAt: timestamp('last_sync_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    kurikulumMkIdx: index('cpmk_kurikulum_mata_kuliah_id_idx').on(t.kurikulumMataKuliahId),
    mkKodeUnique: unique('cpmk_mata_kuliah_kode_unique').on(t.mataKuliahId, t.kode),
  }),
);

export const bap = pgTable('bap', {
  id: serial('id').primaryKey(),
  kelasKuliahId: integer('kelas_kuliah_id')
    .notNull()
    .references(() => kelasKuliah.id, { onDelete: 'cascade' }),
  tanggal: date('tanggal', { mode: 'string' }).notNull(),
  pertemuanKe: integer('pertemuan_ke').notNull(),
  tema: varchar('tema', { length: 255 }),
  materi: text('materi').notNull(),
  catatan: text('catatan'),
  durasiMenit: integer('durasi_menit').notNull(),
  cpmkId: integer('cpmk_id').references(() => cpmk.id, { onDelete: 'restrict' }),
  dosenId: integer('dosen_id')
    .notNull()
    .references(() => dosen.id, { onDelete: 'restrict' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const presensi = pgTable(
  'presensi',
  {
    id: serial('id').primaryKey(),
    bapId: integer('bap_id')
      .notNull()
      .references(() => bap.id, { onDelete: 'cascade' }),
    mahasiswaId: integer('mahasiswa_id')
      .notNull()
      .references(() => mahasiswa.id, { onDelete: 'cascade' }),
    status: presensiStatusEnum('status').notNull(),
    durasiMangkir: integer('durasi_mangkir').default(0).notNull(),
    keterangan: text('keterangan'),
    lampiranEvidens: text('lampiran_evidens'),
    keteranganAdmin: text('keterangan_admin'),
    resolvedBy: integer('resolved_by').references(() => users.id, { onDelete: 'set null' }),
    resolvedAt: timestamp('resolved_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    mhsStatusIdx: index('idx_presensi_mhs_status').on(t.mahasiswaId, t.status),
  }),
);

export const kompensasiBayar = pgTable('kompensasi_bayar', {
  id: serial('id').primaryKey(),
  mahasiswaId: integer('mahasiswa_id')
    .notNull()
    .references(() => mahasiswa.id, { onDelete: 'cascade' }),
  jumlahMenit: integer('jumlah_menit').notNull(),
  tanggal: date('tanggal', { mode: 'string' }).notNull(),
  keterangan: text('keterangan').notNull(),
  petugasId: integer('petugas_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

// --- PRESENSI APEL & KELOMPOK APEL ---

export const kelompokApel = pgTable('kelompok_apel', {
  id: serial('id').primaryKey(),
  namaKelompok: varchar('nama_kelompok', { length: 100 }).notNull(),
  dosenId: integer('dosen_id').references(() => dosen.id, { onDelete: 'restrict' }),
  shift: varchar('shift', { length: 10 }).notNull().default('pagi'),
  keterangan: text('keterangan'),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const kelompokApelAnggota = pgTable(
  'kelompok_apel_anggota',
  {
    id: serial('id').primaryKey(),
    kelompokApelId: integer('kelompok_apel_id')
      .notNull()
      .references(() => kelompokApel.id, { onDelete: 'cascade' }),
    mahasiswaId: integer('mahasiswa_id')
      .notNull()
      .references(() => mahasiswa.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    uniqueAnggota: unique('kelompok_apel_anggota_unique').on(t.kelompokApelId, t.mahasiswaId),
  }),
);

export const sesiApel = pgTable('sesi_apel', {
  id: serial('id').primaryKey(),
  kelompokApelId: integer('kelompok_apel_id')
    .notNull()
    .references(() => kelompokApel.id, { onDelete: 'cascade' }),
  tanggal: date('tanggal', { mode: 'string' }).notNull(),
  shift: varchar('shift', { length: 10 }).notNull(),
  dosenId: integer('dosen_id')
    .notNull()
    .references(() => dosen.id, { onDelete: 'restrict' }),
  jamMulai: time('jam_mulai').notNull(),
  catatan: text('catatan'),
  isClosed: boolean('is_closed').default(false).notNull(),
  closedAt: timestamp('closed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const presensiApel = pgTable(
  'presensi_apel',
  {
    id: serial('id').primaryKey(),
    sesiApelId: integer('sesi_apel_id')
      .notNull()
      .references(() => sesiApel.id, { onDelete: 'cascade' }),
    mahasiswaId: integer('mahasiswa_id')
      .notNull()
      .references(() => mahasiswa.id, { onDelete: 'cascade' }),
    status: presensiStatusEnum('status').notNull().default('hadir'),
    menitTerlambat: integer('menit_terlambat'),
    keterangan: text('keterangan'),
    verifiedStatus: presensiStatusEnum('verified_status'),
    verifiedBy: integer('verified_by').references(() => users.id, { onDelete: 'set null' }),
    verifiedAt: timestamp('verified_at'),
    verificationNote: text('verification_note'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    mhsStatusVerifiedIdx: index('idx_presensi_apel_mhs_status').on(t.mahasiswaId, t.status, t.verifiedStatus),
  }),
);

export const cpmkRelations = relations(cpmk, ({ one, many }) => ({
  mataKuliah: one(mataKuliah, {
    fields: [cpmk.mataKuliahId],
    references: [mataKuliah.id],
  }),
  kurikulumMataKuliah: one(kurikulumMataKuliah, {
    fields: [cpmk.kurikulumMataKuliahId],
    references: [kurikulumMataKuliah.id],
  }),
  bap: many(bap),
  subCpmk: many(subCpmk),
  cplMappings: many(cpmkCpl),
  rpsTopikMappings: many(rpsTopikCpmk),
}));

export const bapRelations = relations(bap, ({ one, many }) => ({
  kelasKuliah: one(kelasKuliah, {
    fields: [bap.kelasKuliahId],
    references: [kelasKuliah.id],
  }),
  cpmk: one(cpmk, {
    fields: [bap.cpmkId],
    references: [cpmk.id],
  }),
  dosen: one(dosen, {
    fields: [bap.dosenId],
    references: [dosen.id],
  }),
  presensi: many(presensi),
}));

export const presensiRelations = relations(presensi, ({ one }) => ({
  bap: one(bap, {
    fields: [presensi.bapId],
    references: [bap.id],
  }),
  mahasiswa: one(mahasiswa, {
    fields: [presensi.mahasiswaId],
    references: [mahasiswa.id],
  }),
}));

export const kompensasiBayarRelations = relations(kompensasiBayar, ({ one }) => ({
  mahasiswa: one(mahasiswa, {
    fields: [kompensasiBayar.mahasiswaId],
    references: [mahasiswa.id],
  }),
  petugas: one(users, {
    fields: [kompensasiBayar.petugasId],
    references: [users.id],
  }),
}));

// --- APEL RELATIONS ---

export const kelompokApelRelations = relations(kelompokApel, ({ one, many }) => ({
  dosen: one(dosen, {
    fields: [kelompokApel.dosenId],
    references: [dosen.id],
  }),
  anggota: many(kelompokApelAnggota),
  sesi: many(sesiApel),
}));

export const kelompokApelAnggotaRelations = relations(kelompokApelAnggota, ({ one }) => ({
  kelompokApel: one(kelompokApel, {
    fields: [kelompokApelAnggota.kelompokApelId],
    references: [kelompokApel.id],
  }),
  mahasiswa: one(mahasiswa, {
    fields: [kelompokApelAnggota.mahasiswaId],
    references: [mahasiswa.id],
  }),
}));

export const sesiApelRelations = relations(sesiApel, ({ one, many }) => ({
  kelompokApel: one(kelompokApel, {
    fields: [sesiApel.kelompokApelId],
    references: [kelompokApel.id],
  }),
  dosen: one(dosen, {
    fields: [sesiApel.dosenId],
    references: [dosen.id],
  }),
  presensi: many(presensiApel),
}));

export const presensiApelRelations = relations(presensiApel, ({ one }) => ({
  sesiApel: one(sesiApel, {
    fields: [presensiApel.sesiApelId],
    references: [sesiApel.id],
  }),
  mahasiswa: one(mahasiswa, {
    fields: [presensiApel.mahasiswaId],
    references: [mahasiswa.id],
  }),
  verifiedByUser: one(users, {
    fields: [presensiApel.verifiedBy],
    references: [users.id],
  }),
}));

// --- END APEL RELATIONS ---

export const kategoriBimbingan = pgTable('kategori_bimbingan', {
  id: serial('id').primaryKey(),
  nama: varchar('nama', { length: 100 }).notNull().unique(),
  deskripsi: text('deskripsi'),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const bimbingan = pgTable('bimbingan', {
  id: serial('id').primaryKey(),
  mahasiswaId: integer('mahasiswa_id')
    .notNull()
    .references(() => mahasiswa.id, { onDelete: 'cascade' }),
  dosenId: integer('dosen_id').references(() => dosen.id, { onDelete: 'set null' }),
  kategoriId: integer('kategori_id').references(() => kategoriBimbingan.id, { onDelete: 'set null' }),
  periodeId: varchar('periode_id', { length: 5 })
    .notNull()
    .references(() => periodeAkademik.id, { onDelete: 'restrict' }),
  ringkasan: text('ringkasan'),
  isApproved: boolean('is_approved').default(false).notNull(),
  permasalahan: text('permasalahan'),
  topikBimbingan: text('topik_bimbingan'),
  solusi: text('solusi'),
  tanggalBimbingan: date('tanggal_bimbingan', { mode: 'string' }),
  statusBkd: boolean('status_bkd').default(false).notNull(),
  kategori: varchar('kategori', { length: 20 }).default('PA').notNull(),
  // Tautan ke aktivitas MBKM asal bila baris ini dibuat otomatis oleh modul
  // Aktivitas MBKM (kategori MAGANG). NULL untuk bimbingan PA/TA yang dicatat manual.
  aktivitasMbkmId: integer('aktivitas_mbkm_id'),
  isReadByMahasiswa: boolean('is_read_by_mahasiswa').default(false).notNull(),
  readAtMahasiswa: timestamp('read_at_mahasiswa'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const bimbinganThread = pgTable('bimbingan_thread', {
  id: serial('id').primaryKey(),
  bimbinganId: integer('bimbingan_id')
    .notNull()
    .references(() => bimbingan.id, { onDelete: 'cascade' }),
  senderRole: roleEnum('sender_role').notNull(),
  pesan: text('pesan').notNull(),
  tipe: varchar('tipe', { length: 10 }).default('uts').notNull(),
  isReadByMahasiswa: boolean('is_read_by_mahasiswa').default(false).notNull(),
  readAtMahasiswa: timestamp('read_at_mahasiswa'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const sesiBimbingan = pgTable('sesi_bimbingan', {
  id: serial('id').primaryKey(),
  bimbinganId: integer('bimbingan_id')
    .notNull()
    .references(() => bimbingan.id, { onDelete: 'cascade' }),
  kategoriId: integer('kategori_id').references(() => kategoriBimbingan.id, { onDelete: 'set null' }),
  pertemuanKe: integer('pertemuan_ke').notNull(),
  tanggalBimbingan: date('tanggal_bimbingan', { mode: 'string' }).notNull(),
  permasalahan: text('permasalahan'),
  topikBimbingan: text('topik_bimbingan'),
  solusi: text('solusi').notNull(),
  responsMahasiswa: text('respons_mahasiswa'),
  statusBkd: boolean('status_bkd').default(true).notNull(),
  isReadByMahasiswa: boolean('is_read_by_mahasiswa').default(true).notNull(),
  readAtMahasiswa: timestamp('read_at_mahasiswa'),
  isReadByDosen: boolean('is_read_by_dosen').default(true).notNull(),
  readAtDosen: timestamp('read_at_dosen'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const sesiBimbinganBalasan = pgTable('sesi_bimbingan_balasan', {
  id: serial('id').primaryKey(),
  sesiId: integer('sesi_id')
    .notNull()
    .references(() => sesiBimbingan.id, { onDelete: 'cascade' }),
  senderRole: roleEnum('sender_role').notNull(),
  pesan: text('pesan').notNull(),
  isReadByMahasiswa: boolean('is_read_by_mahasiswa').default(false).notNull(),
  readAtMahasiswa: timestamp('read_at_mahasiswa'),
  isReadByDosen: boolean('is_read_by_dosen').default(false).notNull(),
  readAtDosen: timestamp('read_at_dosen'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const bimbinganAttachments = pgTable('bimbingan_attachments', {
  id: serial('id').primaryKey(),
  bimbinganId: integer('bimbingan_id')
    .notNull()
    .references(() => bimbingan.id, { onDelete: 'cascade' }),
  bimbinganThreadId: integer('bimbingan_thread_id').references(() => bimbinganThread.id, { onDelete: 'cascade' }),
  fileUrl: text('file_url').notNull(),
  fileName: varchar('file_name', { length: 255 }).notNull(),
  fileSize: integer('file_size').notNull(),
  fileType: varchar('file_type', { length: 100 }).notNull(),
  uploadedBy: integer('uploaded_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const pasalPelanggaran = pgTable('pasal_pelanggaran', {
  id: serial('id').primaryKey(),
  nomorPasal: varchar('nomor_pasal', { length: 50 }).notNull(),
  bunyiPasal: text('bunyi_pasal').notNull(),
  jenisSanksi: integer('jenis_sanksi').default(1).notNull(), // 1 = Lisan, 4 = Tertulis
  programStudiId: integer('program_studi_id').references(() => programStudi.id, { onDelete: 'cascade' }),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const pelanggaran = pgTable(
  'pelanggaran',
  {
    id: serial('id').primaryKey(),
    mahasiswaId: integer('mahasiswa_id')
      .notNull()
      .references(() => mahasiswa.id, { onDelete: 'cascade' }),
    tanggal: date('tanggal', { mode: 'string' }).notNull(),
    jenisPelanggaran: varchar('jenis_pelanggaran', { length: 255 }).notNull(),
    keterangan: text('keterangan').notNull(),
    pasalId: integer('pasal_id').references(() => pasalPelanggaran.id, { onDelete: 'set null' }),
    jenisSanksi: integer('jenis_sanksi').default(1).notNull(), // 1 = Lisan, 4 = Tertulis
    pelapor: varchar('pelapor', { length: 255 }),
    dibuatOleh: integer('dibuat_oleh').references(() => users.id, { onDelete: 'set null' }),
    periodeId: varchar('periode_id', { length: 5 }).references(() => periodeAkademik.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    periodeMhsTanggalIdx: index('idx_pelanggaran_periode_mhs_tanggal').on(t.periodeId, t.mahasiswaId, t.tanggal),
    pasalIdIdx: index('idx_pelanggaran_pasal_id').on(t.pasalId),
    mahasiswaIdIdx: index('idx_pelanggaran_mahasiswa_id').on(t.mahasiswaId),
  }),
);

export const pelanggaranTindakLanjut = pgTable(
  'pelanggaran_tindak_lanjut',
  {
    id: serial('id').primaryKey(),
    mahasiswaId: integer('mahasiswa_id')
      .notNull()
      .references(() => mahasiswa.id, { onDelete: 'cascade' }),
    periodeId: varchar('periode_id', { length: 5 })
      .notNull()
      .references(() => periodeAkademik.id, { onDelete: 'cascade' }),
    tingkat: varchar('tingkat', { length: 20 }).notNull(), // LEVEL_1 | LEVEL_2 | LEVEL_3 | LEVEL_4
    pemicuTipe: varchar('pemicu_tipe', { length: 20 }).notNull(), // SEMESTER | AKUMULASI
    pemicuTNilai: integer('pemicu_t_nilai').notNull(),
    status: varchar('status', { length: 30 }).default('MENUNGGU_FORM').notNull(),
    formCoaching: jsonb('form_coaching').$type<Record<string, unknown>>(),
    suratPemanggilanOrtu: jsonb('surat_pemanggilan_ortu').$type<Record<string, unknown>>(),
    beritaAcaraSidang: jsonb('berita_acara_sidang').$type<Record<string, unknown>>(),
    formDiisiOleh: integer('form_diisi_oleh').references(() => users.id, { onDelete: 'set null' }),
    formDiisiAt: timestamp('form_diisi_at'),
    alasanBatal: text('alasan_batal'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    uqMhsPeriodeTingkat: unique('uq_tl_mhs_periode_tingkat').on(t.mahasiswaId, t.periodeId, t.tingkat),
    statusIdx: index('idx_tl_status').on(t.status),
    periodeIdx: index('idx_tl_periode').on(t.periodeId),
  }),
);

export const pelanggaranTindakLanjutPersetujuan = pgTable(
  'pelanggaran_tindak_lanjut_persetujuan',
  {
    id: serial('id').primaryKey(),
    tindakLanjutId: integer('tindak_lanjut_id')
      .notNull()
      .references(() => pelanggaranTindakLanjut.id, { onDelete: 'cascade' }),
    approverRole: varchar('approver_role', { length: 20 }).notNull(), // kaprodi | wadir1 | wadir3 | direktur
    urutan: integer('urutan').notNull(), // 1, 2, 3, 4
    status: varchar('status', { length: 20 }).default('MENUNGGU').notNull(), // MENUNGGU | DISETUJUI | DITOLAK
    metode: varchar('metode', { length: 10 }), // TTE | MANUAL
    approverUserId: integer('approver_user_id').references(() => users.id, { onDelete: 'set null' }),
    approverNama: varchar('approver_nama', { length: 255 }),
    catatan: text('catatan'),
    signatureUuid: uuid('signature_uuid'),
    dokumenScanUrl: text('dokumen_scan_url'),
    decidedAt: timestamp('decided_at'),
  },
  (t) => ({
    uqTlRole: unique('uq_tlp_tl_role').on(t.tindakLanjutId, t.approverRole),
    statusIdx: index('idx_tlp_status').on(t.status),
  }),
);

export const pelanggaranTindakLanjutRelations = relations(pelanggaranTindakLanjut, ({ one, many }) => ({
  mahasiswa: one(mahasiswa, {
    fields: [pelanggaranTindakLanjut.mahasiswaId],
    references: [mahasiswa.id],
  }),
  periode: one(periodeAkademik, {
    fields: [pelanggaranTindakLanjut.periodeId],
    references: [periodeAkademik.id],
  }),
  formDiisiOlehUser: one(users, {
    fields: [pelanggaranTindakLanjut.formDiisiOleh],
    references: [users.id],
  }),
  persetujuanList: many(pelanggaranTindakLanjutPersetujuan),
}));

export const pelanggaranTindakLanjutPersetujuanRelations = relations(pelanggaranTindakLanjutPersetujuan, ({ one }) => ({
  tindakLanjut: one(pelanggaranTindakLanjut, {
    fields: [pelanggaranTindakLanjutPersetujuan.tindakLanjutId],
    references: [pelanggaranTindakLanjut.id],
  }),
  approverUser: one(users, {
    fields: [pelanggaranTindakLanjutPersetujuan.approverUserId],
    references: [users.id],
  }),
}));

export const kategoriBimbinganRelations = relations(kategoriBimbingan, ({ many }) => ({
  bimbinganList: many(bimbingan),
}));

export const bimbinganRelations = relations(bimbingan, ({ one, many }) => ({
  mahasiswa: one(mahasiswa, {
    fields: [bimbingan.mahasiswaId],
    references: [mahasiswa.id],
  }),
  dosen: one(dosen, {
    fields: [bimbingan.dosenId],
    references: [dosen.id],
  }),
  kategori: one(kategoriBimbingan, {
    fields: [bimbingan.kategoriId],
    references: [kategoriBimbingan.id],
  }),
  periodeAkademik: one(periodeAkademik, {
    fields: [bimbingan.periodeId],
    references: [periodeAkademik.id],
  }),
  thread: many(bimbinganThread),
  sesi: many(sesiBimbingan),
}));

export const bimbinganThreadRelations = relations(bimbinganThread, ({ one }) => ({
  bimbingan: one(bimbingan, {
    fields: [bimbinganThread.bimbinganId],
    references: [bimbingan.id],
  }),
}));

export const sesiBimbinganRelations = relations(sesiBimbingan, ({ one, many }) => ({
  bimbingan: one(bimbingan, {
    fields: [sesiBimbingan.bimbinganId],
    references: [bimbingan.id],
  }),
  balasan: many(sesiBimbinganBalasan),
}));

export const sesiBimbinganBalasanRelations = relations(sesiBimbinganBalasan, ({ one }) => ({
  sesi: one(sesiBimbingan, {
    fields: [sesiBimbinganBalasan.sesiId],
    references: [sesiBimbingan.id],
  }),
}));

export const pelanggaranRelations = relations(pelanggaran, ({ one }) => ({
  mahasiswa: one(mahasiswa, {
    fields: [pelanggaran.mahasiswaId],
    references: [mahasiswa.id],
  }),
  petugas: one(users, {
    fields: [pelanggaran.dibuatOleh],
    references: [users.id],
  }),
  pasal: one(pasalPelanggaran, {
    fields: [pelanggaran.pasalId],
    references: [pasalPelanggaran.id],
  }),
  periodeAkademik: one(periodeAkademik, {
    fields: [pelanggaran.periodeId],
    references: [periodeAkademik.id],
  }),
}));

export const pasalPelanggaranRelations = relations(pasalPelanggaran, ({ one, many }) => ({
  programStudi: one(programStudi, {
    fields: [pasalPelanggaran.programStudiId],
    references: [programStudi.id],
  }),
  pelanggaranList: many(pelanggaran),
}));

export const komponenNilai = pgTable('komponen_nilai', {
  id: serial('id').primaryKey(),
  kelasKuliahId: integer('kelas_kuliah_id')
    .notNull()
    .references(() => kelasKuliah.id, { onDelete: 'cascade' }),
  nama: varchar('nama', { length: 100 }).notNull(),
  bobot: integer('bobot').notNull(), // 0 - 100
  /**
   * Metode agregasi nilai sub-komponen menjadi nilai komponen.
   * - `BOBOT` (default): rata-rata berbobot, butuh seluruh sub terisi & total bobot 100.
   * - `TERTINGGI`: nilai komponen = nilai sub tertinggi yang terisi, bobot diabaikan.
   */
  metodeAgregasi: varchar('metode_agregasi', { length: 20 }).default('BOBOT').notNull(),
  subCpmkId: integer('sub_cpmk_id').references(() => subCpmk.id, { onDelete: 'set null' }),
  rencanaEvaluasiId: integer('rencana_evaluasi_id').references(() => rencanaEvaluasi.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const nilaiKomponenMahasiswa = pgTable(
  'nilai_komponen_mahasiswa',
  {
    id: serial('id').primaryKey(),
    krsId: integer('krs_id')
      .notNull()
      .references(() => krs.id, { onDelete: 'cascade' }),
    komponenNilaiId: integer('komponen_nilai_id')
      .notNull()
      .references(() => komponenNilai.id, { onDelete: 'cascade' }),
    nilai: numeric('nilai', { precision: 5, scale: 2 }).notNull(), // 0.00 - 100.00
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (table) => {
    return {
      krsIdIdx: index('nilai_komponen_mahasiswa_krs_id_idx').on(table.krsId),
      krsKomponenUnique: unique('nilai_komponen_mahasiswa_krs_komponen_unique').on(table.krsId, table.komponenNilaiId),
    };
  },
);

export const subKomponenNilai = pgTable(
  'sub_komponen_nilai',
  {
    id: serial('id').primaryKey(),
    komponenNilaiId: integer('komponen_nilai_id')
      .notNull()
      .references(() => komponenNilai.id, { onDelete: 'cascade' }),
    nama: varchar('nama', { length: 100 }).notNull(),
    bobot: integer('bobot').notNull(), // bobot relatif terhadap induk, 0 - 100
    urutan: integer('urutan').default(0).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (table) => {
    return {
      komponenNilaiIdIdx: index('sub_komponen_nilai_komponen_id_idx').on(table.komponenNilaiId),
    };
  },
);

export const nilaiSubKomponenMahasiswa = pgTable(
  'nilai_sub_komponen_mahasiswa',
  {
    id: serial('id').primaryKey(),
    krsId: integer('krs_id')
      .notNull()
      .references(() => krs.id, { onDelete: 'cascade' }),
    subKomponenNilaiId: integer('sub_komponen_nilai_id')
      .notNull()
      .references(() => subKomponenNilai.id, { onDelete: 'cascade' }),
    nilai: numeric('nilai', { precision: 5, scale: 2 }).notNull(), // 0.00 - 100.00
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (table) => {
    return {
      krsIdIdx: index('nilai_sub_komponen_mahasiswa_krs_id_idx').on(table.krsId),
      subKomponenNilaiIdIdx: index('nilai_sub_komponen_mahasiswa_sub_id_idx').on(table.subKomponenNilaiId),
      krsSubUnique: unique('nilai_sub_komponen_mahasiswa_krs_sub_unique').on(table.krsId, table.subKomponenNilaiId),
    };
  },
);

export const pengajuanYudisium = pgTable('pengajuan_yudisium', {
  id: serial('id').primaryKey(),
  mahasiswaId: integer('mahasiswa_id')
    .notNull()
    .unique()
    .references(() => mahasiswa.id, { onDelete: 'cascade' }),
  bebasPerpustakaan: boolean('bebas_perpustakaan').default(false).notNull(),
  bebasLab: boolean('bebas_lab').default(false).notNull(),
  buktiPembayaranWisuda: boolean('bukti_pembayaran_wisuda').default(false).notNull(),
  skorToefl: integer('skor_toefl').default(0).notNull(),
  judulTa: text('judul_ta').notNull(),
  status: varchar('status', { length: 20 }).default('diajukan').notNull(), // 'diajukan', 'diverifikasi', 'disetujui', 'ditolak'
  catatan: text('catatan'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const komponenNilaiRelations = relations(komponenNilai, ({ one, many }) => ({
  kelasKuliah: one(kelasKuliah, {
    fields: [komponenNilai.kelasKuliahId],
    references: [kelasKuliah.id],
  }),
  nilaiKomponenMahasiswa: many(nilaiKomponenMahasiswa),
  subKomponenNilai: many(subKomponenNilai),
}));

export const nilaiKomponenMahasiswaRelations = relations(nilaiKomponenMahasiswa, ({ one }) => ({
  krs: one(krs, {
    fields: [nilaiKomponenMahasiswa.krsId],
    references: [krs.id],
  }),
  komponenNilai: one(komponenNilai, {
    fields: [nilaiKomponenMahasiswa.komponenNilaiId],
    references: [komponenNilai.id],
  }),
}));

export const subKomponenNilaiRelations = relations(subKomponenNilai, ({ one, many }) => ({
  komponenNilai: one(komponenNilai, {
    fields: [subKomponenNilai.komponenNilaiId],
    references: [komponenNilai.id],
  }),
  nilaiSubKomponenMahasiswa: many(nilaiSubKomponenMahasiswa),
}));

export const nilaiSubKomponenMahasiswaRelations = relations(nilaiSubKomponenMahasiswa, ({ one }) => ({
  krs: one(krs, {
    fields: [nilaiSubKomponenMahasiswa.krsId],
    references: [krs.id],
  }),
  subKomponenNilai: one(subKomponenNilai, {
    fields: [nilaiSubKomponenMahasiswa.subKomponenNilaiId],
    references: [subKomponenNilai.id],
  }),
}));

export const pengajuanYudisiumRelations = relations(pengajuanYudisium, ({ one }) => ({
  mahasiswa: one(mahasiswa, {
    fields: [pengajuanYudisium.mahasiswaId],
    references: [mahasiswa.id],
  }),
}));

export const passwordResets = pgTable('password_resets', {
  id: serial('id').primaryKey(),
  email: varchar('email', { length: 255 }).notNull(),
  token: varchar('token', { length: 255 }).notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const accountActivations = pgTable('account_activations', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  email: varchar('email', { length: 255 }).notNull(),
  token: varchar('token', { length: 255 }).notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userInvitations = pgTable('user_invitations', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  email: varchar('email', { length: 255 }).notNull(),
  token: varchar('token', { length: 255 }).notNull().unique(),
  status: varchar('status', { length: 20 }).default('pending').notNull(), // 'pending', 'accepted', 'expired', 'revoked'
  expiresAt: timestamp('expires_at').notNull(),
  sentAt: timestamp('sent_at').defaultNow().notNull(),
  acceptedAt: timestamp('accepted_at'),
  sentByUserId: integer('sent_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const emailVerificationCodes = pgTable('email_verification_codes', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
  email: varchar('email', { length: 255 }).notNull(),
  codeHash: varchar('code_hash', { length: 255 }).notNull(),
  context: varchar('context', { length: 50 }).notNull(), // 'activation' | 'password_reset'
  attempts: integer('attempts').default(0).notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  resendAfter: timestamp('resend_after').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const kurikulum = pgTable('kurikulum', {
  id: serial('id').primaryKey(),
  kode: varchar('kode', { length: 50 }).notNull().unique(),
  nama: varchar('nama', { length: 255 }).notNull(),
  programStudiId: integer('program_studi_id')
    .notNull()
    .references(() => programStudi.id, { onDelete: 'restrict' }),
  semesterMulai: varchar('semester_mulai', { length: 5 })
    .notNull()
    .references(() => periodeAkademik.id, { onDelete: 'restrict' }),
  jumlahSksLulus: integer('jumlah_sks_lulus').notNull(),
  jumlahSksWajib: integer('jumlah_sks_wajib').notNull(),
  jumlahSksPilihan: integer('jumlah_sks_pilihan').notNull(),
  sistemBlok: boolean('sistem_blok').default(true).notNull(),
  noSkDirektur: varchar('no_sk_direktur', { length: 100 }),
  tanggalSkDirektur: date('tanggal_sk_direktur', { mode: 'string' }),
  isAktif: boolean('is_aktif').default(false).notNull(),
  isLocked: boolean('is_locked').default(false).notNull(),
  idPddikti: varchar('id_pddikti', { length: 50 }).unique(),
  isSynced: boolean('is_synced').default(false).notNull(),
  lastSyncAt: timestamp('last_sync_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const kurikulumMataKuliah = pgTable(
  'kurikulum_mata_kuliah',
  {
    id: serial('id').primaryKey(),
    kurikulumId: integer('kurikulum_id')
      .notNull()
      .references(() => kurikulum.id, { onDelete: 'cascade' }),
    mataKuliahId: integer('mata_kuliah_id')
      .notNull()
      .references(() => mataKuliah.id, { onDelete: 'cascade' }),
    semester: integer('semester').notNull(),
    sksMataKuliah: integer('sks_mata_kuliah').notNull(),
    sksTatapMuka: integer('sks_tatap_muka'),
    sksPraktek: integer('sks_praktek'),
    sksPraktekLapangan: integer('sks_praktek_lapangan').default(0),
    sksSimulasi: integer('sks_simulasi').default(0),
    isWajib: boolean('is_wajib').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    unq: unique('kurikulum_mata_kuliah_unique').on(t.kurikulumId, t.mataKuliahId),
  }),
);

export const angkatanKurikulum = pgTable(
  'angkatan_kurikulum',
  {
    id: serial('id').primaryKey(),
    programStudiId: integer('program_studi_id')
      .notNull()
      .references(() => programStudi.id, { onDelete: 'cascade' }),
    angkatan: varchar('angkatan', { length: 4 }).notNull(),
    kurikulumId: integer('kurikulum_id')
      .notNull()
      .references(() => kurikulum.id, { onDelete: 'restrict' }),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    unq: unique('angkatan_kurikulum_prodi_angkatan_unique').on(t.programStudiId, t.angkatan),
  }),
);

export const rps = pgTable('rps', {
  id: serial('id').primaryKey(),
  mataKuliahId: integer('mata_kuliah_id')
    .notNull()
    .references(() => mataKuliah.id, { onDelete: 'restrict' }),
  periodeId: varchar('periode_id', { length: 5 })
    .notNull()
    .references(() => periodeAkademik.id, { onDelete: 'restrict' }),
  deskripsi: text('deskripsi'),
  cplProdi: text('cpl_prodi'),
  evaluasiDosen: text('evaluasi_dosen'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const rpsTopik = pgTable('rps_topik', {
  id: serial('id').primaryKey(),
  rpsId: integer('rps_id')
    .notNull()
    .references(() => rps.id, { onDelete: 'cascade' }),
  pertemuanKe: integer('pertemuan_ke').notNull(),
  topik: varchar('topik', { length: 255 }).notNull(),
  subTopik: text('sub_topik'),
  metode: varchar('metode', { length: 100 }),
  cpmkId: integer('cpmk_id').references(() => cpmk.id, { onDelete: 'set null' }),
  subCpmkId: integer('sub_cpmk_id').references(() => subCpmk.id, { onDelete: 'set null' }),
  idPddikti: varchar('id_pddikti', { length: 50 }).unique(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const rencanaEvaluasi = pgTable('rencana_evaluasi', {
  id: serial('id').primaryKey(),
  mataKuliahId: integer('mata_kuliah_id')
    .notNull()
    .references(() => mataKuliah.id, { onDelete: 'cascade' }),
  namaEvaluasi: varchar('nama_evaluasi', { length: 100 }).notNull(),
  bobotEvaluasi: numeric('bobot_evaluasi', { precision: 5, scale: 2 }).notNull(),
  deskripsi: text('deskripsi'),
  idPddikti: varchar('id_pddikti', { length: 50 }).unique(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

// Relations
export const kurikulumRelations = relations(kurikulum, ({ one, many }) => ({
  programStudi: one(programStudi, {
    fields: [kurikulum.programStudiId],
    references: [programStudi.id],
  }),
  semesterMulaiPeriode: one(periodeAkademik, {
    fields: [kurikulum.semesterMulai],
    references: [periodeAkademik.id],
  }),
  kurikulumMataKuliah: many(kurikulumMataKuliah),
  angkatanKurikulum: many(angkatanKurikulum),
}));

export const kurikulumMataKuliahRelations = relations(kurikulumMataKuliah, ({ one, many }) => ({
  kurikulum: one(kurikulum, {
    fields: [kurikulumMataKuliah.kurikulumId],
    references: [kurikulum.id],
  }),
  mataKuliah: one(mataKuliah, {
    fields: [kurikulumMataKuliah.mataKuliahId],
    references: [mataKuliah.id],
  }),
  cpmk: many(cpmk),
}));

export const angkatanKurikulumRelations = relations(angkatanKurikulum, ({ one }) => ({
  programStudi: one(programStudi, {
    fields: [angkatanKurikulum.programStudiId],
    references: [programStudi.id],
  }),
  kurikulum: one(kurikulum, {
    fields: [angkatanKurikulum.kurikulumId],
    references: [kurikulum.id],
  }),
}));

export const rpsRelations = relations(rps, ({ one, many }) => ({
  mataKuliah: one(mataKuliah, {
    fields: [rps.mataKuliahId],
    references: [mataKuliah.id],
  }),
  periode: one(periodeAkademik, {
    fields: [rps.periodeId],
    references: [periodeAkademik.id],
  }),
  topik: many(rpsTopik),
}));

export const rpsTopikCpmk = pgTable(
  'rps_topik_cpmk',
  {
    id: serial('id').primaryKey(),
    rpsTopikId: integer('rps_topik_id')
      .notNull()
      .references(() => rpsTopik.id, { onDelete: 'cascade' }),
    cpmkId: integer('cpmk_id')
      .notNull()
      .references(() => cpmk.id, { onDelete: 'cascade' }),
    bobot: numeric('bobot', { precision: 5, scale: 2 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    unq: unique('rps_topik_cpmk_unique').on(t.rpsTopikId, t.cpmkId),
    topikIdx: index('rps_topik_cpmk_topik_idx').on(t.rpsTopikId),
    cpmkIdx: index('rps_topik_cpmk_cpmk_idx').on(t.cpmkId),
  }),
);

export const rpsTopikSubCpmk = pgTable(
  'rps_topik_sub_cpmk',
  {
    id: serial('id').primaryKey(),
    rpsTopikId: integer('rps_topik_id')
      .notNull()
      .references(() => rpsTopik.id, { onDelete: 'cascade' }),
    subCpmkId: integer('sub_cpmk_id')
      .notNull()
      .references(() => subCpmk.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    unq: unique('rps_topik_sub_cpmk_unique').on(t.rpsTopikId, t.subCpmkId),
    topikIdx: index('rps_topik_sub_cpmk_topik_idx').on(t.rpsTopikId),
    subCpmkIdx: index('rps_topik_sub_cpmk_sub_cpmk_idx').on(t.subCpmkId),
  }),
);

export const rpsTopikRelations = relations(rpsTopik, ({ one, many }) => ({
  rps: one(rps, {
    fields: [rpsTopik.rpsId],
    references: [rps.id],
  }),
  cpmk: one(cpmk, {
    fields: [rpsTopik.cpmkId],
    references: [cpmk.id],
  }),
  subCpmk: one(subCpmk, {
    fields: [rpsTopik.subCpmkId],
    references: [subCpmk.id],
  }),
  cpmkMappings: many(rpsTopikCpmk),
  subCpmkMappings: many(rpsTopikSubCpmk),
}));

export const rpsTopikCpmkRelations = relations(rpsTopikCpmk, ({ one }) => ({
  rpsTopik: one(rpsTopik, {
    fields: [rpsTopikCpmk.rpsTopikId],
    references: [rpsTopik.id],
  }),
  cpmk: one(cpmk, {
    fields: [rpsTopikCpmk.cpmkId],
    references: [cpmk.id],
  }),
}));

export const rpsTopikSubCpmkRelations = relations(rpsTopikSubCpmk, ({ one }) => ({
  rpsTopik: one(rpsTopik, {
    fields: [rpsTopikSubCpmk.rpsTopikId],
    references: [rpsTopik.id],
  }),
  subCpmk: one(subCpmk, {
    fields: [rpsTopikSubCpmk.subCpmkId],
    references: [subCpmk.id],
  }),
}));

export const rencanaEvaluasiRelations = relations(rencanaEvaluasi, ({ one }) => ({
  mataKuliah: one(mataKuliah, {
    fields: [rencanaEvaluasi.mataKuliahId],
    references: [mataKuliah.id],
  }),
}));

// ────────────────────────────────────────────────────────────────────────────
// OBE (OUTCOME-BASED EDUCATION) MODULE
// ────────────────────────────────────────────────────────────────────────────

export const profilLulusan = pgTable(
  'profil_lulusan',
  {
    id: serial('id').primaryKey(),
    programStudiId: integer('program_studi_id')
      .notNull()
      .references(() => programStudi.id, { onDelete: 'restrict' }),
    kode: varchar('kode', { length: 20 }).notNull(),
    deskripsi: text('deskripsi').notNull(),
    urutan: integer('urutan').default(0).notNull(),
    idPddikti: varchar('id_pddikti', { length: 50 }).unique(),
    isSynced: boolean('is_synced').default(false).notNull(),
    lastSyncAt: timestamp('last_sync_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    unq: unique('profil_lulusan_prodi_kode_unique').on(t.programStudiId, t.kode),
    prodiIdx: index('profil_lulusan_program_studi_id_idx').on(t.programStudiId),
  }),
);

export const cplBaku = pgTable(
  'cpl_baku',
  {
    id: serial('id').primaryKey(),
    aspek: cplAspekEnum('aspek').notNull(),
    jenjang: varchar('jenjang', { length: 10 }).notNull(),
    kode: varchar('kode', { length: 20 }).notNull(),
    deskripsi: text('deskripsi').notNull(),
    rujukan: varchar('rujukan', { length: 255 }),
    urutan: integer('urutan').default(0).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    unq: unique('cpl_baku_aspek_jenjang_kode_unique').on(t.aspek, t.jenjang, t.kode),
  }),
);

export const cpl = pgTable(
  'cpl',
  {
    id: serial('id').primaryKey(),
    programStudiId: integer('program_studi_id')
      .notNull()
      .references(() => programStudi.id, { onDelete: 'restrict' }),
    kode: varchar('kode', { length: 20 }).notNull(),
    deskripsi: text('deskripsi').notNull(),
    urutan: integer('urutan').default(0).notNull(),
    aspek: cplAspekEnum('aspek').default('pengetahuan').notNull(),
    sumber: varchar('sumber', { length: 20 }).default('prodi').notNull(),
    cplBakuId: integer('cpl_baku_id').references(() => cplBaku.id, { onDelete: 'set null' }),
    idPddikti: varchar('id_pddikti', { length: 50 }).unique(),
    isSynced: boolean('is_synced').default(false).notNull(),
    lastSyncAt: timestamp('last_sync_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    unq: unique('cpl_prodi_kode_unique').on(t.programStudiId, t.kode),
    prodiIdx: index('cpl_program_studi_id_idx').on(t.programStudiId),
    aspekIdx: index('cpl_aspek_idx').on(t.aspek),
    cplBakuIdx: index('cpl_cpl_baku_id_idx').on(t.cplBakuId),
  }),
);

export const cplProfilLulusan = pgTable(
  'cpl_profil_lulusan',
  {
    id: serial('id').primaryKey(),
    cplId: integer('cpl_id')
      .notNull()
      .references(() => cpl.id, { onDelete: 'cascade' }),
    profilLulusanId: integer('profil_lulusan_id')
      .notNull()
      .references(() => profilLulusan.id, { onDelete: 'cascade' }),
    bobot: numeric('bobot', { precision: 5, scale: 2 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    unq: unique('cpl_profil_lulusan_unique').on(t.cplId, t.profilLulusanId),
    cplIdx: index('cpl_profil_lulusan_cpl_id_idx').on(t.cplId),
    plIdx: index('cpl_profil_lulusan_profil_lulusan_id_idx').on(t.profilLulusanId),
  }),
);

export const subCpmk = pgTable('sub_cpmk', {
  id: serial('id').primaryKey(),
  cpmkId: integer('cpmk_id')
    .notNull()
    .references(() => cpmk.id, { onDelete: 'cascade' }),
  kode: varchar('kode', { length: 64 }).notNull(),
  deskripsi: text('deskripsi').notNull(),
  urutan: integer('urutan').default(0).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const cpmkCpl = pgTable(
  'cpmk_cpl',
  {
    id: serial('id').primaryKey(),
    cpmkId: integer('cpmk_id')
      .notNull()
      .references(() => cpmk.id, { onDelete: 'cascade' }),
    cplId: integer('cpl_id')
      .notNull()
      .references(() => cpl.id, { onDelete: 'cascade' }),
    bobot: numeric('bobot', { precision: 5, scale: 2 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    unq: unique('cpmk_cpl_unique').on(t.cpmkId, t.cplId),
    cpmkIdx: index('cpmk_cpl_cpmk_id_idx').on(t.cpmkId),
    cplIdx: index('cpmk_cpl_cpl_id_idx').on(t.cplId),
  }),
);

// ────────────────────────────────────────────────────────────────────────────
// OBE RELATIONS
// ────────────────────────────────────────────────────────────────────────────

export const profilLulusanRelations = relations(profilLulusan, ({ one, many }) => ({
  programStudi: one(programStudi, {
    fields: [profilLulusan.programStudiId],
    references: [programStudi.id],
  }),
  cplMappings: many(cplProfilLulusan),
}));

export const cplBakuRelations = relations(cplBaku, ({ many }) => ({
  adoptions: many(cpl),
}));

export const cplRelations = relations(cpl, ({ one, many }) => ({
  programStudi: one(programStudi, {
    fields: [cpl.programStudiId],
    references: [programStudi.id],
  }),
  cplBaku: one(cplBaku, {
    fields: [cpl.cplBakuId],
    references: [cplBaku.id],
  }),
  profilLulusanMappings: many(cplProfilLulusan),
  cpmkMappings: many(cpmkCpl),
}));

export const cplProfilLulusanRelations = relations(cplProfilLulusan, ({ one }) => ({
  cpl: one(cpl, {
    fields: [cplProfilLulusan.cplId],
    references: [cpl.id],
  }),
  profilLulusan: one(profilLulusan, {
    fields: [cplProfilLulusan.profilLulusanId],
    references: [profilLulusan.id],
  }),
}));

export const subCpmkRelations = relations(subCpmk, ({ one }) => ({
  cpmk: one(cpmk, {
    fields: [subCpmk.cpmkId],
    references: [cpmk.id],
  }),
}));

export const cpmkCplRelations = relations(cpmkCpl, ({ one }) => ({
  cpmk: one(cpmk, {
    fields: [cpmkCpl.cpmkId],
    references: [cpmk.id],
  }),
  cpl: one(cpl, {
    fields: [cpmkCpl.cplId],
    references: [cpl.id],
  }),
}));

// ────────────────────────────────────────────────────────────────────────────
// OBE PHASE 2: VISI MISI, BAHAN KAJIAN, BK↔CPL, MK↔BK, EVALUASI↔SUBCPMK
// ────────────────────────────────────────────────────────────────────────────

export const visiMisiProdi = pgTable(
  'visi_misi_prodi',
  {
    id: serial('id').primaryKey(),
    programStudiId: integer('program_studi_id')
      .notNull()
      .references(() => programStudi.id, { onDelete: 'restrict' }),
    visi: text('visi').notNull(),
    misi: text('misi').notNull(),
    tujuan: text('tujuan'),
    sasaran: text('sasaran'),
    tahunBerlaku: varchar('tahun_berlaku', { length: 10 }),
    isAktif: boolean('is_aktif').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    prodiIdx: index('visi_misi_prodi_program_studi_id_idx').on(t.programStudiId),
  }),
);

export const bahanKajian = pgTable(
  'bahan_kajian',
  {
    id: serial('id').primaryKey(),
    programStudiId: integer('program_studi_id')
      .notNull()
      .references(() => programStudi.id, { onDelete: 'restrict' }),
    kode: varchar('kode', { length: 20 }).notNull(),
    nama: varchar('nama', { length: 255 }).notNull(),
    deskripsi: text('deskripsi'),
    urutan: integer('urutan').default(0).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    unq: unique('bahan_kajian_prodi_kode_unique').on(t.programStudiId, t.kode),
    prodiIdx: index('bahan_kajian_program_studi_id_idx').on(t.programStudiId),
  }),
);

export const bahanKajianCpl = pgTable(
  'bahan_kajian_cpl',
  {
    id: serial('id').primaryKey(),
    bahanKajianId: integer('bahan_kajian_id')
      .notNull()
      .references(() => bahanKajian.id, { onDelete: 'cascade' }),
    cplId: integer('cpl_id')
      .notNull()
      .references(() => cpl.id, { onDelete: 'cascade' }),
    bobot: numeric('bobot', { precision: 5, scale: 2 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    unq: unique('bahan_kajian_cpl_unique').on(t.bahanKajianId, t.cplId),
    bkIdx: index('bahan_kajian_cpl_bahan_kajian_id_idx').on(t.bahanKajianId),
    cplIdx: index('bahan_kajian_cpl_cpl_id_idx').on(t.cplId),
  }),
);

export const mataKuliahBahanKajian = pgTable(
  'mata_kuliah_bahan_kajian',
  {
    id: serial('id').primaryKey(),
    mataKuliahId: integer('mata_kuliah_id')
      .notNull()
      .references(() => mataKuliah.id, { onDelete: 'cascade' }),
    bahanKajianId: integer('bahan_kajian_id')
      .notNull()
      .references(() => bahanKajian.id, { onDelete: 'cascade' }),
    bobotKontribusi: numeric('bobot_kontribusi', { precision: 5, scale: 2 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    unq: unique('mata_kuliah_bahan_kajian_unique').on(t.mataKuliahId, t.bahanKajianId),
    mkIdx: index('mata_kuliah_bahan_kajian_mata_kuliah_id_idx').on(t.mataKuliahId),
    bkIdx: index('mata_kuliah_bahan_kajian_bahan_kajian_id_idx').on(t.bahanKajianId),
  }),
);

export const rencanaEvaluasiSubCpmk = pgTable(
  'rencana_evaluasi_sub_cpmk',
  {
    id: serial('id').primaryKey(),
    rencanaEvaluasiId: integer('rencana_evaluasi_id')
      .notNull()
      .references(() => rencanaEvaluasi.id, { onDelete: 'cascade' }),
    subCpmkId: integer('sub_cpmk_id')
      .notNull()
      .references(() => subCpmk.id, { onDelete: 'cascade' }),
    bobot: numeric('bobot', { precision: 5, scale: 2 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    unq: unique('rencana_evaluasi_sub_cpmk_unique').on(t.rencanaEvaluasiId, t.subCpmkId),
  }),
);

// ────────────────────────────────────────────────────────────────────────────
// OBE PHASE 2 RELATIONS
// ────────────────────────────────────────────────────────────────────────────

export const visiMisiProdiRelations = relations(visiMisiProdi, ({ one }) => ({
  programStudi: one(programStudi, {
    fields: [visiMisiProdi.programStudiId],
    references: [programStudi.id],
  }),
}));

export const bahanKajianRelations = relations(bahanKajian, ({ one, many }) => ({
  programStudi: one(programStudi, {
    fields: [bahanKajian.programStudiId],
    references: [programStudi.id],
  }),
  cplMappings: many(bahanKajianCpl),
  mataKuliahMappings: many(mataKuliahBahanKajian),
}));

export const bahanKajianCplRelations = relations(bahanKajianCpl, ({ one }) => ({
  bahanKajian: one(bahanKajian, {
    fields: [bahanKajianCpl.bahanKajianId],
    references: [bahanKajian.id],
  }),
  cpl: one(cpl, {
    fields: [bahanKajianCpl.cplId],
    references: [cpl.id],
  }),
}));

export const mataKuliahBahanKajianRelations = relations(mataKuliahBahanKajian, ({ one }) => ({
  mataKuliah: one(mataKuliah, {
    fields: [mataKuliahBahanKajian.mataKuliahId],
    references: [mataKuliah.id],
  }),
  bahanKajian: one(bahanKajian, {
    fields: [mataKuliahBahanKajian.bahanKajianId],
    references: [bahanKajian.id],
  }),
}));

export const rencanaEvaluasiSubCpmkRelations = relations(rencanaEvaluasiSubCpmk, ({ one }) => ({
  rencanaEvaluasi: one(rencanaEvaluasi, {
    fields: [rencanaEvaluasiSubCpmk.rencanaEvaluasiId],
    references: [rencanaEvaluasi.id],
  }),
  subCpmk: one(subCpmk, {
    fields: [rencanaEvaluasiSubCpmk.subCpmkId],
    references: [subCpmk.id],
  }),
}));

// NEW TABLES FOR FINANCIAL AND GRADING CONFIGURATIONS

export const transaksiPembayaran = pgTable('transaksi_pembayaran', {
  id: serial('id').primaryKey(),
  tagihanId: integer('tagihan_id')
    .notNull()
    .references(() => tagihan.id, { onDelete: 'cascade' }),
  nominalBayar: integer('nominal_bayar').notNull(),
  tanggalTransaksi: timestamp('tanggal_transaksi').defaultNow().notNull(),
  petugasId: integer('petugas_id').references(() => users.id, { onDelete: 'set null' }),
  isVoid: boolean('is_void').default(false).notNull(),
  catatanKoreksi: text('catatan_koreksi'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const transaksiPembayaranRelations = relations(transaksiPembayaran, ({ one }) => ({
  tagihan: one(tagihan, {
    fields: [transaksiPembayaran.tagihanId],
    references: [tagihan.id],
  }),
  petugas: one(users, {
    fields: [transaksiPembayaran.petugasId],
    references: [users.id],
  }),
}));

export const angsuranTagihan = pgTable(
  'angsuran_tagihan',
  {
    id: serial('id').primaryKey(),
    tagihanId: integer('tagihan_id')
      .notNull()
      .references(() => tagihan.id, { onDelete: 'cascade' }),
    terminKe: integer('termin_ke').notNull(),
    nominal: integer('nominal').notNull(),
    nominalTerbayar: integer('nominal_terbayar').default(0).notNull(),
    jatuhTempo: date('jatuh_tempo', { mode: 'string' }).notNull(),
    status: tagihanStatusEnum('status').notNull().default('belum_bayar'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    unq: unique('angsuran_tagihan_tagihan_termin_unique').on(t.tagihanId, t.terminKe),
  }),
);

export const angsuranTagihanRelations = relations(angsuranTagihan, ({ one }) => ({
  tagihan: one(tagihan, {
    fields: [angsuranTagihan.tagihanId],
    references: [tagihan.id],
  }),
}));

export const skemaTarif = pgTable(
  'skema_tarif',
  {
    id: serial('id').primaryKey(),
    angkatan: varchar('angkatan', { length: 4 }).notNull(), // misal "2024"
    programStudiId: integer('program_studi_id')
      .notNull()
      .references(() => programStudi.id, { onDelete: 'cascade' }),
    periodeId: varchar('periode_id', { length: 5 })
      .notNull()
      .references(() => periodeAkademik.id, { onDelete: 'restrict' }),
    nominal: integer('nominal').notNull(),
    termin1Nominal: integer('termin1_nominal'),
    termin1JatuhTempo: date('termin1_jatuh_tempo', { mode: 'string' }),
    termin1TempoHari: integer('termin1_tempo_hari'),
    termin2Nominal: integer('termin2_nominal'),
    termin2JatuhTempo: date('termin2_jatuh_tempo', { mode: 'string' }),
    termin2TempoHari: integer('termin2_tempo_hari'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    unq: unique('skema_tarif_angkatan_prodi_periode_unique').on(t.angkatan, t.programStudiId, t.periodeId),
  }),
);

export const skemaTarifRelations = relations(skemaTarif, ({ one }) => ({
  programStudi: one(programStudi, {
    fields: [skemaTarif.programStudiId],
    references: [programStudi.id],
  }),
  periodeAkademik: one(periodeAkademik, {
    fields: [skemaTarif.periodeId],
    references: [periodeAkademik.id],
  }),
}));

export const konversiNilai = pgTable('konversi_nilai', {
  id: serial('id').primaryKey(),
  programStudiId: integer('program_studi_id').references(() => programStudi.id, { onDelete: 'cascade' }), // Nullable = Berlaku Global
  nilaiHuruf: varchar('nilai_huruf', { length: 5 }).notNull(),
  bobotIndeks: numeric('bobot_indeks', { precision: 3, scale: 2 }).notNull(),
  nilaiMin: numeric('nilai_min', { precision: 5, scale: 2 }).notNull(),
  nilaiMax: numeric('nilai_max', { precision: 5, scale: 2 }).notNull(),
  predikat: varchar('predikat', { length: 50 }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const konversiNilaiRelations = relations(konversiNilai, ({ one }) => ({
  programStudi: one(programStudi, {
    fields: [konversiNilai.programStudiId],
    references: [programStudi.id],
  }),
}));

export const skalaPredikatKelulusan = pgTable('skala_predikat_kelulusan', {
  id: serial('id').primaryKey(),
  ipkMin: numeric('ipk_min', { precision: 3, scale: 2 }).notNull(),
  ipkMax: numeric('ipk_max', { precision: 3, scale: 2 }).notNull(),
  predikat: varchar('predikat', { length: 100 }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const pengajuanCuti = pgTable('pengajuan_cuti', {
  id: serial('id').primaryKey(),
  mahasiswaId: integer('mahasiswa_id')
    .notNull()
    .references(() => mahasiswa.id, { onDelete: 'cascade' }),
  periodeId: varchar('periode_id', { length: 5 })
    .notNull()
    .references(() => periodeAkademik.id),
  alasan: text('alasan').notNull(),
  status: varchar('status', { length: 50 }).notNull().default('pending'), // pending, disetujui_pa, disetujui_keuangan, disetujui_prodi, ditolak, kembali_aktif
  semesterMulaiCuti: varchar('semester_mulai_cuti', { length: 5 }),
  semesterBerakhirCuti: varchar('semester_berakhir_cuti', { length: 5 }),
  catatan: text('catatan'),
  noSuratIzin: varchar('no_surat_izin_cuti', { length: 100 }),
  tanggalSuratIzin: date('tgl_surat_izin_cuti', { mode: 'string' }),
  idPddikti: varchar('id_pddikti', { length: 50 }).unique(),
  isSynced: boolean('is_synced').default(false).notNull(),
  lastSyncAt: timestamp('last_sync_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const pengajuanCutiRelations = relations(pengajuanCuti, ({ one, many }) => ({
  mahasiswa: one(mahasiswa, {
    fields: [pengajuanCuti.mahasiswaId],
    references: [mahasiswa.id],
  }),
  periodeAkademik: one(periodeAkademik, {
    fields: [pengajuanCuti.periodeId],
    references: [periodeAkademik.id],
  }),
  lampiran: many(statusMahasiswaLampiran),
}));

export const mahasiswaKeluar = pgTable('mahasiswa_keluar', {
  id: serial('id').primaryKey(),
  mahasiswaId: integer('mahasiswa_id')
    .notNull()
    .references(() => mahasiswa.id, { onDelete: 'cascade' }),
  periodeId: varchar('periode_id', { length: 5 })
    .notNull()
    .references(() => periodeAkademik.id),
  statusBaru: varchar('status_baru', { length: 50 }).notNull(), // keluar, drop_out, pindah, wafat, non_aktif
  tanggalKeluar: date('tanggal_keluar', { mode: 'string' }).notNull(),
  alasanKeluar: text('alasan_keluar'),
  noSk: varchar('no_sk_yudisium', { length: 100 }),
  tanggalSk: date('tanggal_sk_yudisium', { mode: 'string' }),
  ipk: numeric('ipk', { precision: 3, scale: 2 }),
  nomorIjazah: varchar('nomor_ijazah', { length: 100 }),
  idPddikti: varchar('id_pddikti', { length: 50 }).unique(),
  isSynced: boolean('is_synced').default(false).notNull(),
  lastSyncAt: timestamp('last_sync_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const mahasiswaKeluarRelations = relations(mahasiswaKeluar, ({ one, many }) => ({
  mahasiswa: one(mahasiswa, {
    fields: [mahasiswaKeluar.mahasiswaId],
    references: [mahasiswa.id],
  }),
  periodeAkademik: one(periodeAkademik, {
    fields: [mahasiswaKeluar.periodeId],
    references: [periodeAkademik.id],
  }),
  lampiran: many(statusMahasiswaLampiran),
}));

// Lampiran (Surat SK + berkas pendukung) untuk pengajuan cuti ATAU mahasiswa keluar.
// Tepat satu parent terisi (CHECK constraint di migrasi 0083).
export const statusMahasiswaLampiran = pgTable(
  'status_mahasiswa_lampiran',
  {
    id: serial('id').primaryKey(),
    pengajuanCutiId: integer('pengajuan_cuti_id').references(() => pengajuanCuti.id, { onDelete: 'cascade' }),
    mahasiswaKeluarId: integer('mahasiswa_keluar_id').references(() => mahasiswaKeluar.id, { onDelete: 'cascade' }),
    jenis: varchar('jenis', { length: 20 }).notNull(), // 'sk' | 'pendukung'
    storageKey: varchar('storage_key', { length: 255 }).notNull(),
    fileName: varchar('file_name', { length: 255 }).notNull(),
    fileSize: integer('file_size').notNull(),
    fileType: varchar('file_type', { length: 100 }).notNull(),
    keterangan: varchar('keterangan', { length: 255 }),
    uploadedBy: integer('uploaded_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('sml_cuti_idx').on(t.pengajuanCutiId), index('sml_keluar_idx').on(t.mahasiswaKeluarId)],
);

export const statusMahasiswaLampiranRelations = relations(statusMahasiswaLampiran, ({ one }) => ({
  pengajuanCuti: one(pengajuanCuti, {
    fields: [statusMahasiswaLampiran.pengajuanCutiId],
    references: [pengajuanCuti.id],
  }),
  mahasiswaKeluar: one(mahasiswaKeluar, {
    fields: [statusMahasiswaLampiran.mahasiswaKeluarId],
    references: [mahasiswaKeluar.id],
  }),
}));

// ────────────────────────────────────────────────────────────────────────────
// ADMISI (PENERIMAAN MAHASISWA BARU) MODULE
// ────────────────────────────────────────────────────────────────────────────

export const admissionSessions = pgTable('admission_sessions', {
  id: serial('id').primaryKey(),
  kode: varchar('kode', { length: 20 }).notNull().unique(),
  nama: varchar('nama', { length: 255 }).notNull(),
  periodeId: varchar('periode_id', { length: 5 }).references(() => periodeAkademik.id, { onDelete: 'set null' }),
  deskripsi: text('deskripsi'),
  tanggalMulai: date('tanggal_mulai', { mode: 'string' }).notNull(),
  tanggalTutup: date('tanggal_tutup', { mode: 'string' }).notNull(),
  tanggalVerif: date('tanggal_verif', { mode: 'string' }),
  tanggalUjian: date('tanggal_ujian', { mode: 'string' }),
  tanggalPengumuman: date('tanggal_pengumuman', { mode: 'string' }),
  kuota: integer('kuota'),
  maxPilihanProdi: integer('max_pilihan_prodi').default(2).notNull(),
  isJalurBypassBiaya: boolean('is_jalur_bypass_biaya').default(false).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const admissionSessionProdis = pgTable(
  'admission_session_prodis',
  {
    id: serial('id').primaryKey(),
    sessionId: integer('session_id')
      .notNull()
      .references(() => admissionSessions.id, { onDelete: 'cascade' }),
    prodiId: integer('prodi_id')
      .notNull()
      .references(() => programStudi.id, { onDelete: 'restrict' }),
    kuota: integer('kuota'),
    passingGrade: numeric('passing_grade', { precision: 5, scale: 2 }),
    biayaDaftar: integer('biaya_daftar'),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    unq: unique('adm_session_prodi_unique').on(t.sessionId, t.prodiId),
  }),
);

export const documentRequirements = pgTable('document_requirements', {
  id: serial('id').primaryKey(),
  sessionId: integer('session_id')
    .notNull()
    .references(() => admissionSessions.id, { onDelete: 'cascade' }),
  prodiId: integer('prodi_id').references(() => programStudi.id, { onDelete: 'set null' }),
  namaDokumen: varchar('nama_dokumen', { length: 255 }).notNull(),
  deskripsi: text('deskripsi'),
  isWajib: boolean('is_wajib').default(true).notNull(),
  formatFile: varchar('format_file', { length: 50 }),
  maxSizeKb: integer('max_size_kb').default(2048).notNull(),
  urutan: integer('urutan').default(0).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const applications = pgTable('applications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  sessionId: integer('session_id')
    .notNull()
    .references(() => admissionSessions.id, { onDelete: 'restrict' }),
  noPendaftar: varchar('no_pendaftar', { length: 30 }).unique(),
  prodiPilihan1: integer('prodi_pilihan1')
    .notNull()
    .references(() => programStudi.id, { onDelete: 'restrict' }),
  prodiPilihan2: integer('prodi_pilihan2').references(() => programStudi.id, { onDelete: 'restrict' }),
  status: applicationStatusEnum('status').notNull().default('draft'),
  nik: varchar('nik', { length: 16 }),
  namaLengkap: varchar('nama_lengkap', { length: 255 }),
  tempatLahir: varchar('tempat_lahir', { length: 100 }),
  tanggalLahir: date('tanggal_lahir', { mode: 'string' }),
  jenisKelamin: jenisKelaminEnum('jenis_kelamin'),
  idAgama: integer('id_agama'),
  kewarganegaraan: varchar('kewarganegaraan', { length: 5 }).default('ID'),
  jalan: text('jalan'),
  rt: varchar('rt', { length: 5 }),
  rw: varchar('rw', { length: 5 }),
  kodePos: varchar('kode_pos', { length: 10 }),
  telepon: varchar('telepon', { length: 20 }),
  noHp: varchar('no_hp', { length: 25 }),
  alamat1: text('alamat_1'),
  alamat2: text('alamat_2'),
  kelurahan: varchar('kelurahan', { length: 100 }),
  kecamatan: varchar('kecamatan', { length: 100 }),
  kota: varchar('kota', { length: 100 }),
  namaIbuKandung: varchar('nama_ibu_kandung', { length: 255 }),
  asalSekolah: varchar('asal_sekolah', { length: 255 }),
  npsn: varchar('npsn', { length: 20 }),
  jenisSmta: varchar('jenis_smta', { length: 50 }),
  jurusanSekolah: varchar('jurusan_sekolah', { length: 255 }),
  tahunLulus: varchar('tahun_lulus', { length: 4 }),
  nisn: varchar('nisn', { length: 20 }),
  kotaSmta: varchar('kota_smta', { length: 100 }),
  propinsiSmta: varchar('propinsi_smta', { length: 100 }),
  nilaiRaporMtk: numeric('nilai_rapor_mtk', { precision: 5, scale: 2 }),
  nilaiRaporBing: numeric('nilai_rapor_bing', { precision: 5, scale: 2 }),
  nilaiRaporBind: numeric('nilai_rapor_bind', { precision: 5, scale: 2 }),
  nikAyah: varchar('nik_ayah', { length: 16 }),
  namaAyah: varchar('nama_ayah', { length: 255 }),
  pekerjaanAyah: varchar('pekerjaan_ayah', { length: 100 }),
  penghasilanAyah: varchar('penghasilan_ayah', { length: 100 }),
  pendidikanAyah: varchar('pendidikan_ayah', { length: 50 }),
  nikIbu: varchar('nik_ibu', { length: 16 }),
  namaIbu: varchar('nama_ibu', { length: 255 }),
  pekerjaanIbu: varchar('pekerjaan_ibu', { length: 100 }),
  penghasilanIbu: varchar('penghasilan_ibu', { length: 100 }),
  pendidikanIbu: varchar('pendidikan_ibu', { length: 50 }),
  alamatOrtu: text('alamat_ortu'),
  kotaOrtu: varchar('kota_ortu', { length: 100 }),
  noTelpOrtu: varchar('no_telp_ortu', { length: 25 }),
  penghasilanOrtu: varchar('penghasilan_ortu', { length: 100 }),
  sumberInformasi: varchar('sumber_informasi', { length: 100 }),
  sumberDana: varchar('sumber_dana', { length: 100 }),
  uktKategori: varchar('ukt_kategori', { length: 50 }),
  uktNominal: numeric('ukt_nominal', { precision: 12, scale: 2 }),
  catatanUkt: text('catatan_ukt'),
  adminPjId: integer('admin_pj_id').references(() => users.id, { onDelete: 'set null' }),
  catatanAdmin: text('catatan_admin'),
  isReRegistered: boolean('is_re_registered').default(false).notNull(),
  reRegisteredAt: timestamp('re_registered_at'),
  buktiBayarPath: text('bukti_bayar_path'),
  nimDiterbitkan: varchar('nim_diterbitkan', { length: 50 }),
  ukuranJas: varchar('ukuran_jas', { length: 10 }),
  finalScore: numeric('final_score', { precision: 5, scale: 2 }),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const applicantDocuments = pgTable('applicant_documents', {
  id: serial('id').primaryKey(),
  applicationId: integer('application_id')
    .notNull()
    .references(() => applications.id, { onDelete: 'cascade' }),
  requirementId: integer('requirement_id')
    .notNull()
    .references(() => documentRequirements.id, { onDelete: 'restrict' }),
  filePath: text('file_path'),
  fileLink: text('file_link'),
  uploadMethod: varchar('upload_method', { length: 20 }).notNull().default('upload'),
  originalName: varchar('original_name', { length: 255 }),
  fileSizeKb: integer('file_size_kb'),
  mimeType: varchar('mime_type', { length: 100 }),
  isVerified: boolean('is_verified').default(false).notNull(),
  verifiedBy: integer('verified_by').references(() => users.id, { onDelete: 'set null' }),
  verifiedAt: timestamp('verified_at'),
  rejectionNote: text('rejection_note'),
  version: integer('version').default(1).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const selectionComponents = pgTable('selection_components', {
  id: serial('id').primaryKey(),
  sessionId: integer('session_id')
    .notNull()
    .references(() => admissionSessions.id, { onDelete: 'cascade' }),
  prodiId: integer('prodi_id').references(() => programStudi.id, { onDelete: 'set null' }),
  namaKomponen: varchar('nama_komponen', { length: 255 }).notNull(),
  bobot: numeric('bobot', { precision: 5, scale: 2 }).notNull(),
  tipePenilai: varchar('tipe_penilai', { length: 20 }).notNull().default('admin'),
  urutan: integer('urutan').default(0).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const selectionScores = pgTable(
  'selection_scores',
  {
    id: serial('id').primaryKey(),
    applicationId: integer('application_id')
      .notNull()
      .references(() => applications.id, { onDelete: 'cascade' }),
    componentId: integer('component_id')
      .notNull()
      .references(() => selectionComponents.id, { onDelete: 'restrict' }),
    score: numeric('score', { precision: 5, scale: 2 }).notNull(),
    scoredBy: integer('scored_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    unq: unique('selection_scores_app_component_unique').on(t.applicationId, t.componentId),
  }),
);

export const examSchedules = pgTable('exam_schedules', {
  id: serial('id').primaryKey(),
  applicationId: integer('application_id')
    .notNull()
    .references(() => applications.id, { onDelete: 'cascade' }),
  sessionId: integer('session_id')
    .notNull()
    .references(() => admissionSessions.id, { onDelete: 'cascade' }),
  reviewerId: integer('reviewer_id').references(() => users.id, { onDelete: 'set null' }),
  tipeUjian: varchar('tipe_ujian', { length: 50 }).notNull(),
  tanggal: date('tanggal', { mode: 'string' }).notNull(),
  waktuMulai: varchar('waktu_mulai', { length: 10 }).notNull(),
  waktuSelesai: varchar('waktu_selesai', { length: 10 }),
  lokasiType: varchar('lokasi_type', { length: 20 }).notNull().default('kampus'),
  lokasiDetail: text('lokasi_detail'),
  catatan: text('catatan'),
  isCompleted: boolean('is_completed').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const applicationLogs = pgTable('application_logs', {
  id: serial('id').primaryKey(),
  applicationId: integer('application_id')
    .notNull()
    .references(() => applications.id, { onDelete: 'cascade' }),
  statusFrom: applicationStatusEnum('status_from'),
  statusTo: applicationStatusEnum('status_to').notNull(),
  message: text('message'),
  createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const reRegistrationPayments = pgTable('re_registration_payments', {
  id: serial('id').primaryKey(),
  applicationId: integer('application_id')
    .notNull()
    .references(() => applications.id, { onDelete: 'cascade' }),
  nominal: integer('nominal').notNull(),
  buktiBayar: text('bukti_bayar').notNull(),
  bankAsal: varchar('bank_asal', { length: 100 }),
  namaPengirim: varchar('nama_pengirim', { length: 255 }),
  isVerified: boolean('is_verified').default(false).notNull(),
  verifiedBy: integer('verified_by').references(() => users.id, { onDelete: 'set null' }),
  verifiedAt: timestamp('verified_at'),
  rejectionNote: text('rejection_note'),
  paidAt: timestamp('paid_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const admissionStages = pgTable(
  'admission_stages',
  {
    id: serial('id').primaryKey(),
    sessionId: integer('session_id')
      .notNull()
      .references(() => admissionSessions.id, { onDelete: 'cascade' }),
    kode: varchar('kode', { length: 50 }).notNull(),
    namaTahap: varchar('nama_tahap', { length: 255 }).notNull(),
    urutan: integer('urutan').default(1).notNull(),
    isBypass: boolean('is_bypass').default(false).notNull(),
    isScorePublished: boolean('is_score_published').default(false).notNull(),
    tanggalMulai: date('tanggal_mulai', { mode: 'string' }),
    tanggalSelesai: date('tanggal_selesai', { mode: 'string' }),
    tanggalPengumuman: timestamp('tanggal_pengumuman'),
    passingGrade: numeric('passing_grade', { precision: 5, scale: 2 }),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    uqSessionKode: unique('uq_adm_stage_session_kode').on(t.sessionId, t.kode),
    sessionIdx: index('idx_adm_stage_session').on(t.sessionId, t.urutan),
  }),
);

export const applicantStageProgress = pgTable(
  'applicant_stage_progress',
  {
    id: serial('id').primaryKey(),
    applicationId: integer('application_id')
      .notNull()
      .references(() => applications.id, { onDelete: 'cascade' }),
    stageId: integer('stage_id')
      .notNull()
      .references(() => admissionStages.id, { onDelete: 'cascade' }),
    status: varchar('status', { length: 30 }).default('MENUNGGU').notNull(),
    score: numeric('score', { precision: 5, scale: 2 }),
    catatan: text('catatan'),
    evaluatedBy: integer('evaluated_by').references(() => users.id, { onDelete: 'set null' }),
    evaluatedAt: timestamp('evaluated_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    uqAppStage: unique('uq_adm_app_stage').on(t.applicationId, t.stageId),
    appStageIdx: index('idx_adm_app_stage').on(t.applicationId, t.stageId),
  }),
);

export const admissionStageApprovals = pgTable(
  'admission_stage_approvals',
  {
    id: serial('id').primaryKey(),
    stageId: integer('stage_id')
      .notNull()
      .references(() => admissionStages.id, { onDelete: 'cascade' }),
    approverRole: varchar('approver_role', { length: 30 }).notNull(),
    urutan: integer('urutan').notNull(),
    status: varchar('status', { length: 20 }).default('MENUNGGU').notNull(),
    approverUserId: integer('approver_user_id').references(() => users.id, { onDelete: 'set null' }),
    approverNama: varchar('approver_nama', { length: 255 }),
    catatan: text('catatan'),
    signatureUuid: uuid('signature_uuid'),
    decidedAt: timestamp('decided_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    uqStageRole: unique('uq_adm_stage_approver_role').on(t.stageId, t.approverRole),
    statusIdx: index('idx_adm_stage_approval').on(t.stageId, t.status),
  }),
);

export const applicationProdiChoices = pgTable(
  'application_prodi_choices',
  {
    id: serial('id').primaryKey(),
    applicationId: integer('application_id')
      .notNull()
      .references(() => applications.id, { onDelete: 'cascade' }),
    prodiId: integer('prodi_id')
      .notNull()
      .references(() => programStudi.id, { onDelete: 'restrict' }),
    urutanPilihan: integer('urutan_pilihan').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    uqAppProdiUrutan: unique('uq_adm_app_prodi_urutan').on(t.applicationId, t.urutanPilihan),
    idxAppUrutan: index('idx_adm_prodi_choices').on(t.applicationId, t.urutanPilihan),
  }),
);

export const applicationTransferRequests = pgTable(
  'application_transfer_requests',
  {
    id: serial('id').primaryKey(),
    applicationId: integer('application_id')
      .notNull()
      .references(() => applications.id, { onDelete: 'cascade' }),
    jenisTransfer: varchar('jenis_transfer', { length: 30 }).notNull(),
    fromSessionId: integer('from_session_id').references(() => admissionSessions.id, { onDelete: 'set null' }),
    toSessionId: integer('to_session_id').references(() => admissionSessions.id, { onDelete: 'set null' }),
    fromProdiId: integer('from_prodi_id').references(() => programStudi.id, { onDelete: 'set null' }),
    toProdiId: integer('to_prodi_id').references(() => programStudi.id, { onDelete: 'set null' }),
    alasan: text('alasan').notNull(),
    status: varchar('status', { length: 20 }).default('MENUNGGU').notNull(),
    approvedBy: integer('approved_by').references(() => users.id, { onDelete: 'set null' }),
    catatanAdmin: text('catatan_admin'),
    decidedAt: timestamp('decided_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    statusIdx: index('idx_adm_transfer_req').on(t.applicationId, t.status),
  }),
);

export const applicationReportGrades = pgTable(
  'application_report_grades',
  {
    id: serial('id').primaryKey(),
    applicationId: integer('application_id')
      .notNull()
      .references(() => applications.id, { onDelete: 'cascade' }),
    namaMapel: varchar('nama_mapel', { length: 100 }).notNull(),
    semester: integer('semester').default(1),
    nilai: numeric('nilai', { precision: 5, scale: 2 }).notNull(),
    catatan: text('catatan'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    appIdx: index('idx_app_report_grades').on(t.applicationId),
  }),
);

export const applicantProfiles = pgTable(
  'applicant_profiles',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: 'cascade' }),
    nik: varchar('nik', { length: 16 }),
    namaLengkap: varchar('nama_lengkap', { length: 255 }),
    tempatLahir: varchar('tempat_lahir', { length: 100 }),
    tanggalLahir: date('tanggal_lahir', { mode: 'string' }),
    jenisKelamin: jenisKelaminEnum('jenis_kelamin'),
    idAgama: integer('id_agama'),
    kewarganegaraan: varchar('kewarganegaraan', { length: 5 }).default('ID'),
    jalan: text('jalan'),
    rt: varchar('rt', { length: 5 }),
    rw: varchar('rw', { length: 5 }),
    kodePos: varchar('kode_pos', { length: 10 }),
    telepon: varchar('telepon', { length: 20 }),
    noHp: varchar('no_hp', { length: 25 }),
    alamat1: text('alamat_1'),
    alamat2: text('alamat_2'),
    kelurahan: varchar('kelurahan', { length: 100 }),
    kecamatan: varchar('kecamatan', { length: 100 }),
    kota: varchar('kota', { length: 100 }),
    namaIbuKandung: varchar('nama_ibu_kandung', { length: 255 }),
    asalSekolah: varchar('asal_sekolah', { length: 255 }),
    npsn: varchar('npsn', { length: 20 }),
    jenisSmta: varchar('jenis_smta', { length: 50 }),
    jurusanSekolah: varchar('jurusan_sekolah', { length: 255 }),
    tahunLulus: varchar('tahun_lulus', { length: 4 }),
    nisn: varchar('nisn', { length: 20 }),
    kotaSmta: varchar('kota_smta', { length: 100 }),
    propinsiSmta: varchar('propinsi_smta', { length: 100 }),
    nilaiRaporMtk: numeric('nilai_rapor_mtk', { precision: 5, scale: 2 }),
    nilaiRaporBing: numeric('nilai_rapor_bing', { precision: 5, scale: 2 }),
    nilaiRaporBind: numeric('nilai_rapor_bind', { precision: 5, scale: 2 }),
    nikAyah: varchar('nik_ayah', { length: 16 }),
    namaAyah: varchar('nama_ayah', { length: 255 }),
    pekerjaanAyah: varchar('pekerjaan_ayah', { length: 100 }),
    penghasilanAyah: varchar('penghasilan_ayah', { length: 100 }),
    pendidikanAyah: varchar('pendidikan_ayah', { length: 50 }),
    nikIbu: varchar('nik_ibu', { length: 16 }),
    namaIbu: varchar('nama_ibu', { length: 255 }),
    pekerjaanIbu: varchar('pekerjaan_ibu', { length: 100 }),
    penghasilanIbu: varchar('penghasilan_ibu', { length: 100 }),
    pendidikanIbu: varchar('pendidikan_ibu', { length: 50 }),
    alamatOrtu: text('alamat_ortu'),
    kotaOrtu: varchar('kota_ortu', { length: 100 }),
    noTelpOrtu: varchar('no_telp_ortu', { length: 25 }),
    penghasilanOrtu: varchar('penghasilan_ortu', { length: 100 }),
    sumberInformasi: varchar('sumber_informasi', { length: 100 }),
    sumberDana: varchar('sumber_dana', { length: 100 }),
    ukuranJas: varchar('ukuran_jas', { length: 10 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    userIdx: index('idx_applicant_profiles_user').on(t.userId),
  }),
);

// ────────────────────────────────────────────────────────────────────────────
// ADMISI RELATIONS
// ────────────────────────────────────────────────────────────────────────────

export const admissionSessionsRelations = relations(admissionSessions, ({ one, many }) => ({
  periodeAkademik: one(periodeAkademik, {
    fields: [admissionSessions.periodeId],
    references: [periodeAkademik.id],
  }),
  sessionProdis: many(admissionSessionProdis),
  documentRequirements: many(documentRequirements),
  applications: many(applications),
  examSchedules: many(examSchedules),
  selectionComponents: many(selectionComponents),
  stages: many(admissionStages),
}));

export const admissionSessionProdisRelations = relations(admissionSessionProdis, ({ one }) => ({
  session: one(admissionSessions, {
    fields: [admissionSessionProdis.sessionId],
    references: [admissionSessions.id],
  }),
  prodi: one(programStudi, {
    fields: [admissionSessionProdis.prodiId],
    references: [programStudi.id],
  }),
}));

export const documentRequirementsRelations = relations(documentRequirements, ({ one, many }) => ({
  session: one(admissionSessions, {
    fields: [documentRequirements.sessionId],
    references: [admissionSessions.id],
  }),
  prodi: one(programStudi, {
    fields: [documentRequirements.prodiId],
    references: [programStudi.id],
  }),
  applicantDocuments: many(applicantDocuments),
}));

export const applicationsRelations = relations(applications, ({ one, many }) => ({
  user: one(users, {
    fields: [applications.userId],
    references: [users.id],
  }),
  session: one(admissionSessions, {
    fields: [applications.sessionId],
    references: [admissionSessions.id],
  }),
  prodi1: one(programStudi, {
    fields: [applications.prodiPilihan1],
    references: [programStudi.id],
  }),
  prodi2: one(programStudi, {
    fields: [applications.prodiPilihan2],
    references: [programStudi.id],
  }),
  adminPj: one(users, {
    fields: [applications.adminPjId],
    references: [users.id],
  }),
  documents: many(applicantDocuments),
  scores: many(selectionScores),
  examSchedules: many(examSchedules),
  logs: many(applicationLogs),
  payments: many(reRegistrationPayments),
  stagesProgress: many(applicantStageProgress),
  prodiChoices: many(applicationProdiChoices),
  transferRequests: many(applicationTransferRequests),
  reportGrades: many(applicationReportGrades),
}));

export const applicationReportGradesRelations = relations(applicationReportGrades, ({ one }) => ({
  application: one(applications, {
    fields: [applicationReportGrades.applicationId],
    references: [applications.id],
  }),
}));

export const admissionStagesRelations = relations(admissionStages, ({ one, many }) => ({
  session: one(admissionSessions, {
    fields: [admissionStages.sessionId],
    references: [admissionSessions.id],
  }),
  progressList: many(applicantStageProgress),
  approvals: many(admissionStageApprovals),
}));

export const applicantStageProgressRelations = relations(applicantStageProgress, ({ one }) => ({
  application: one(applications, {
    fields: [applicantStageProgress.applicationId],
    references: [applications.id],
  }),
  stage: one(admissionStages, {
    fields: [applicantStageProgress.stageId],
    references: [admissionStages.id],
  }),
  evaluator: one(users, {
    fields: [applicantStageProgress.evaluatedBy],
    references: [users.id],
  }),
}));

export const admissionStageApprovalsRelations = relations(admissionStageApprovals, ({ one }) => ({
  stage: one(admissionStages, {
    fields: [admissionStageApprovals.stageId],
    references: [admissionStages.id],
  }),
  approverUser: one(users, {
    fields: [admissionStageApprovals.approverUserId],
    references: [users.id],
  }),
}));

export const applicationProdiChoicesRelations = relations(applicationProdiChoices, ({ one }) => ({
  application: one(applications, {
    fields: [applicationProdiChoices.applicationId],
    references: [applications.id],
  }),
  prodi: one(programStudi, {
    fields: [applicationProdiChoices.prodiId],
    references: [programStudi.id],
  }),
}));

export const applicationTransferRequestsRelations = relations(applicationTransferRequests, ({ one }) => ({
  application: one(applications, {
    fields: [applicationTransferRequests.applicationId],
    references: [applications.id],
  }),
  fromSession: one(admissionSessions, {
    fields: [applicationTransferRequests.fromSessionId],
    references: [admissionSessions.id],
  }),
  toSession: one(admissionSessions, {
    fields: [applicationTransferRequests.toSessionId],
    references: [admissionSessions.id],
  }),
  fromProdi: one(programStudi, {
    fields: [applicationTransferRequests.fromProdiId],
    references: [programStudi.id],
  }),
  toProdi: one(programStudi, {
    fields: [applicationTransferRequests.toProdiId],
    references: [programStudi.id],
  }),
  approvedByUser: one(users, {
    fields: [applicationTransferRequests.approvedBy],
    references: [users.id],
  }),
}));

export const applicantDocumentsRelations = relations(applicantDocuments, ({ one }) => ({
  application: one(applications, {
    fields: [applicantDocuments.applicationId],
    references: [applications.id],
  }),
  requirement: one(documentRequirements, {
    fields: [applicantDocuments.requirementId],
    references: [documentRequirements.id],
  }),
  verifiedByUser: one(users, {
    fields: [applicantDocuments.verifiedBy],
    references: [users.id],
  }),
}));

export const selectionComponentsRelations = relations(selectionComponents, ({ one, many }) => ({
  session: one(admissionSessions, {
    fields: [selectionComponents.sessionId],
    references: [admissionSessions.id],
  }),
  prodi: one(programStudi, {
    fields: [selectionComponents.prodiId],
    references: [programStudi.id],
  }),
  scores: many(selectionScores),
}));

export const selectionScoresRelations = relations(selectionScores, ({ one }) => ({
  application: one(applications, {
    fields: [selectionScores.applicationId],
    references: [applications.id],
  }),
  component: one(selectionComponents, {
    fields: [selectionScores.componentId],
    references: [selectionComponents.id],
  }),
  scoredByUser: one(users, {
    fields: [selectionScores.scoredBy],
    references: [users.id],
  }),
}));

export const examSchedulesRelations = relations(examSchedules, ({ one }) => ({
  application: one(applications, {
    fields: [examSchedules.applicationId],
    references: [applications.id],
  }),
  session: one(admissionSessions, {
    fields: [examSchedules.sessionId],
    references: [admissionSessions.id],
  }),
  reviewer: one(users, {
    fields: [examSchedules.reviewerId],
    references: [users.id],
  }),
}));

export const applicationLogsRelations = relations(applicationLogs, ({ one }) => ({
  application: one(applications, {
    fields: [applicationLogs.applicationId],
    references: [applications.id],
  }),
  createdByUser: one(users, {
    fields: [applicationLogs.createdBy],
    references: [users.id],
  }),
}));

export const reRegistrationPaymentsRelations = relations(reRegistrationPayments, ({ one }) => ({
  application: one(applications, {
    fields: [reRegistrationPayments.applicationId],
    references: [applications.id],
  }),
  verifiedByUser: one(users, {
    fields: [reRegistrationPayments.verifiedBy],
    references: [users.id],
  }),
}));

// ────────────────────────────────────────────────────────────────────────────
// ANNOUNCEMENTS (Pengumuman untuk dashboard calon mahasiswa)
// ────────────────────────────────────────────────────────────────────────────

export const announcements = pgTable('announcements', {
  id: serial('id').primaryKey(),
  judul: varchar('judul', { length: 255 }).notNull(),
  isi: text('isi').notNull(),
  sessionId: integer('session_id').references(() => admissionSessions.id, { onDelete: 'set null' }),
  createdBy: integer('created_by')
    .notNull()
    .references(() => users.id, { onDelete: 'restrict' }),
  isPinned: boolean('is_pinned').default(false).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  filePath: text('file_path'),
  fileName: varchar('file_name', { length: 255 }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

// ────────────────────────────────────────────────────────────────────────────
// VA BANKS & PAYMENT VIRTUAL ACCOUNTS
// ────────────────────────────────────────────────────────────────────────────

export const vaBanks = pgTable('va_banks', {
  id: serial('id').primaryKey(),
  kode: varchar('kode', { length: 20 }).notNull().unique(),
  nama: varchar('nama', { length: 100 }).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  isMidtrans: boolean('is_midtrans').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const paymentVirtualAccounts = pgTable('payment_virtual_accounts', {
  id: serial('id').primaryKey(),
  applicationId: integer('application_id')
    .notNull()
    .references(() => applications.id, { onDelete: 'cascade' }),
  vaBankId: integer('va_bank_id')
    .notNull()
    .references(() => vaBanks.id, { onDelete: 'restrict' }),
  vaNumber: varchar('va_number', { length: 50 }).notNull().unique(),
  nominal: integer('nominal').notNull(),
  isPaid: boolean('is_paid').default(false).notNull(),
  paidAt: timestamp('paid_at'),
  verifiedBy: integer('verified_by').references(() => users.id, { onDelete: 'set null' }),
  expiredAt: timestamp('expired_at'),
  midtransTransactionId: varchar('midtrans_transaction_id', { length: 100 }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const vaBanksRelations = relations(vaBanks, ({ many }) => ({
  payments: many(paymentVirtualAccounts),
}));

export const paymentVirtualAccountsRelations = relations(paymentVirtualAccounts, ({ one }) => ({
  application: one(applications, {
    fields: [paymentVirtualAccounts.applicationId],
    references: [applications.id],
  }),
  bank: one(vaBanks, {
    fields: [paymentVirtualAccounts.vaBankId],
    references: [vaBanks.id],
  }),
  verifier: one(users, {
    fields: [paymentVirtualAccounts.verifiedBy],
    references: [users.id],
  }),
}));

export const announcementsRelations = relations(announcements, ({ one }) => ({
  session: one(admissionSessions, {
    fields: [announcements.sessionId],
    references: [admissionSessions.id],
  }),
  author: one(users, {
    fields: [announcements.createdBy],
    references: [users.id],
  }),
}));

// ────────────────────────────────────────────────────────────────────────────
// OBE PHASE 3: ASESMEN KURIKULUM (CPL-MK, CPMK ACHIEVEMENT, CPL ACHIEVEMENT, PPEPP)
// ────────────────────────────────────────────────────────────────────────────

export const cplMataKuliah = pgTable(
  'cpl_mata_kuliah',
  {
    id: serial('id').primaryKey(),
    cplId: integer('cpl_id')
      .notNull()
      .references(() => cpl.id, { onDelete: 'cascade' }),
    mataKuliahId: integer('mata_kuliah_id')
      .notNull()
      .references(() => mataKuliah.id, { onDelete: 'cascade' }),
    bobot: numeric('bobot', { precision: 5, scale: 2 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    unq: unique('cpl_mata_kuliah_unique').on(t.cplId, t.mataKuliahId),
    cplIdx: index('cpl_mata_kuliah_cpl_id_idx').on(t.cplId),
    mkIdx: index('cpl_mata_kuliah_mata_kuliah_id_idx').on(t.mataKuliahId),
  }),
);

export const capaianCpmk = pgTable(
  'capaian_cpmk',
  {
    id: serial('id').primaryKey(),
    mahasiswaId: integer('mahasiswa_id')
      .notNull()
      .references(() => mahasiswa.id, { onDelete: 'cascade' }),
    cpmkId: integer('cpmk_id')
      .notNull()
      .references(() => cpmk.id, { onDelete: 'cascade' }),
    kelasKuliahId: integer('kelas_kuliah_id')
      .notNull()
      .references(() => kelasKuliah.id, { onDelete: 'cascade' }),
    kurikulumId: integer('kurikulum_id').references(() => kurikulum.id, { onDelete: 'set null' }),
    nilai: numeric('nilai', { precision: 5, scale: 2 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    unq: unique('capaian_cpmk_unique').on(t.mahasiswaId, t.cpmkId, t.kelasKuliahId),
    mhsIdx: index('capaian_cpmk_mahasiswa_id_idx').on(t.mahasiswaId),
    cpmkIdx: index('capaian_cpmk_cpmk_id_idx').on(t.cpmkId),
    kelasIdx: index('capaian_cpmk_kelas_kuliah_id_idx').on(t.kelasKuliahId),
  }),
);

export const capaianCpl = pgTable(
  'capaian_cpl',
  {
    id: serial('id').primaryKey(),
    mahasiswaId: integer('mahasiswa_id')
      .notNull()
      .references(() => mahasiswa.id, { onDelete: 'cascade' }),
    cplId: integer('cpl_id')
      .notNull()
      .references(() => cpl.id, { onDelete: 'cascade' }),
    kurikulumId: integer('kurikulum_id').references(() => kurikulum.id, { onDelete: 'set null' }),
    periodeId: varchar('periode_id', { length: 5 }).references(() => periodeAkademik.id, { onDelete: 'set null' }),
    nilai: numeric('nilai', { precision: 5, scale: 2 }).notNull(),
    predikat: varchar('predikat', { length: 20 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    mhsIdx: index('capaian_cpl_mahasiswa_id_idx').on(t.mahasiswaId),
    cplIdx: index('capaian_cpl_cpl_id_idx').on(t.cplId),
    kurIdx: index('capaian_cpl_kurikulum_id_idx').on(t.kurikulumId),
  }),
);

export const versiKurikulum = pgTable(
  'versi_kurikulum',
  {
    id: serial('id').primaryKey(),
    kurikulumId: integer('kurikulum_id')
      .notNull()
      .references(() => kurikulum.id, { onDelete: 'cascade' }),
    programStudiId: integer('program_studi_id')
      .notNull()
      .references(() => programStudi.id, { onDelete: 'cascade' }),
    nomor: varchar('nomor', { length: 100 }).notNull(),
    status: versiKurikulumStatusEnum('status').default('draft').notNull(),
    snapshotJson: jsonb('snapshot_json'),
    catatanPengajuan: text('catatan_pengajuan'),
    alasanTolak: text('alasan_tolak'),
    diajukanOleh: integer('diajukan_oleh').references(() => users.id, { onDelete: 'set null' }),
    diajukanAt: timestamp('diajukan_at'),
    disetujuiOleh: integer('disetujui_oleh').references(() => users.id, { onDelete: 'set null' }),
    disetujuiAt: timestamp('disetujui_at'),
    tteUuid: uuid('tte_uuid'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    nomorUnique: unique('versi_kurikulum_nomor_unique').on(t.kurikulumId, t.nomor),
    kurikulumIdx: index('versi_kurikulum_kurikulum_idx').on(t.kurikulumId),
    prodiIdx: index('versi_kurikulum_prodi_idx').on(t.programStudiId, t.status),
  }),
);

export const versiKurikulumStatusLog = pgTable(
  'versi_kurikulum_status_log',
  {
    id: serial('id').primaryKey(),
    versiKurikulumId: integer('versi_kurikulum_id')
      .notNull()
      .references(() => versiKurikulum.id, { onDelete: 'cascade' }),
    dariStatus: versiKurikulumStatusEnum('dari_status'),
    keStatus: versiKurikulumStatusEnum('ke_status').notNull(),
    alasan: text('alasan'),
    olehUserId: integer('oleh_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    versiIdx: index('versi_kurikulum_status_log_versi_idx').on(t.versiKurikulumId),
  }),
);

export const versiKurikulumRelations = relations(versiKurikulum, ({ one, many }) => ({
  kurikulum: one(kurikulum, {
    fields: [versiKurikulum.kurikulumId],
    references: [kurikulum.id],
  }),
  programStudi: one(programStudi, {
    fields: [versiKurikulum.programStudiId],
    references: [programStudi.id],
  }),
  statusLog: many(versiKurikulumStatusLog),
}));

export const versiKurikulumStatusLogRelations = relations(versiKurikulumStatusLog, ({ one }) => ({
  versi: one(versiKurikulum, {
    fields: [versiKurikulumStatusLog.versiKurikulumId],
    references: [versiKurikulum.id],
  }),
}));

export const evaluasiKurikulum = pgTable('evaluasi_kurikulum', {
  id: serial('id').primaryKey(),
  kurikulumId: integer('kurikulum_id')
    .notNull()
    .references(() => kurikulum.id, { onDelete: 'cascade' }),
  periodeId: varchar('periode_id', { length: 5 }).references(() => periodeAkademik.id, { onDelete: 'set null' }),
  sumber: varchar('sumber', { length: 50 }).notNull().default('kaprodi'),
  aspek: varchar('aspek', { length: 100 }).notNull(),
  temuan: text('temuan').notNull(),
  rekomendasi: text('rekomendasi'),
  tindakLanjut: text('tindak_lanjut'),
  status: varchar('status', { length: 20 }).default('open'),
  createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

// ────────────────────────────────────────────────────────────────────────────
// OBE PHASE 3 RELATIONS
// ────────────────────────────────────────────────────────────────────────────

export const cplMataKuliahRelations = relations(cplMataKuliah, ({ one }) => ({
  cpl: one(cpl, {
    fields: [cplMataKuliah.cplId],
    references: [cpl.id],
  }),
  mataKuliah: one(mataKuliah, {
    fields: [cplMataKuliah.mataKuliahId],
    references: [mataKuliah.id],
  }),
}));

export const capaianCpmkRelations = relations(capaianCpmk, ({ one }) => ({
  mahasiswa: one(mahasiswa, {
    fields: [capaianCpmk.mahasiswaId],
    references: [mahasiswa.id],
  }),
  cpmk: one(cpmk, {
    fields: [capaianCpmk.cpmkId],
    references: [cpmk.id],
  }),
  kelasKuliah: one(kelasKuliah, {
    fields: [capaianCpmk.kelasKuliahId],
    references: [kelasKuliah.id],
  }),
  kurikulum: one(kurikulum, {
    fields: [capaianCpmk.kurikulumId],
    references: [kurikulum.id],
  }),
}));

export const capaianCplRelations = relations(capaianCpl, ({ one }) => ({
  mahasiswa: one(mahasiswa, {
    fields: [capaianCpl.mahasiswaId],
    references: [mahasiswa.id],
  }),
  cpl: one(cpl, {
    fields: [capaianCpl.cplId],
    references: [cpl.id],
  }),
  kurikulum: one(kurikulum, {
    fields: [capaianCpl.kurikulumId],
    references: [kurikulum.id],
  }),
  periode: one(periodeAkademik, {
    fields: [capaianCpl.periodeId],
    references: [periodeAkademik.id],
  }),
}));

export const evaluasiKurikulumRelations = relations(evaluasiKurikulum, ({ one }) => ({
  kurikulum: one(kurikulum, {
    fields: [evaluasiKurikulum.kurikulumId],
    references: [kurikulum.id],
  }),
  periode: one(periodeAkademik, {
    fields: [evaluasiKurikulum.periodeId],
    references: [periodeAkademik.id],
  }),
  createdByUser: one(users, {
    fields: [evaluasiKurikulum.createdBy],
    references: [users.id],
  }),
}));

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    timestamp: timestamp('timestamp', { withTimezone: true }).defaultNow().notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    userName: text('user_name'),
    userRole: varchar('user_role', { length: 50 }),
    ipAddress: varchar('ip_address', { length: 45 }),
    userAgent: text('user_agent'),
    actionType: varchar('action_type', { length: 20 }).notNull(),
    module: varchar('module', { length: 50 }).notNull(),
    tableName: varchar('table_name', { length: 100 }),
    entityId: varchar('entity_id', { length: 100 }),
    entityName: varchar('entity_name', { length: 255 }),
    description: text('description').notNull(),
    detail: text('detail'),
    metadata: jsonb('metadata'),
    statusCode: integer('status_code').default(200),
    isSuccess: boolean('is_success').default(true),
  },
  (table) => ({
    timestampIdx: index('idx_audit_logs_timestamp').on(table.timestamp),
    userModuleIdx: index('idx_audit_logs_user_module').on(table.userId, table.module),
    actionModuleIdx: index('idx_audit_logs_action_module').on(table.actionType, table.module),
    tableNameIdx: index('idx_audit_logs_table_name').on(table.tableName),
    userTimestampIdx: index('idx_audit_logs_user_timestamp').on(table.userId, table.timestamp),
    statusTimestampIdx: index('idx_audit_logs_status_timestamp').on(table.statusCode, table.timestamp),
    successTimestampIdx: index('idx_audit_logs_success_timestamp').on(table.isSuccess, table.timestamp),
  }),
);

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  user: one(users, {
    fields: [auditLogs.userId],
    references: [users.id],
  }),
}));
export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: varchar('title', { length: 255 }).notNull(),
    message: text('message').notNull(),
    link: text('link'),
    isRead: boolean('is_read').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    userIdIdx: index('idx_notifications_user_id').on(table.userId),
  }),
);

export const notificationsRelations = relations(notifications, ({ one }) => ({
  user: one(users, {
    fields: [notifications.userId],
    references: [users.id],
  }),
}));

// --- MULTI TOPIK BAP ---
export const bapTopik = pgTable('bap_topik', {
  id: serial('id').primaryKey(),
  bapId: integer('bap_id')
    .notNull()
    .references(() => bap.id, { onDelete: 'cascade' }),
  topikId: integer('topik_id').references(() => rpsTopik.id, { onDelete: 'cascade' }),
  cpmkId: integer('cpmk_id').references(() => cpmk.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const bapTopikRelations = relations(bapTopik, ({ one }) => ({
  bap: one(bap, {
    fields: [bapTopik.bapId],
    references: [bap.id],
  }),
  topik: one(rpsTopik, {
    fields: [bapTopik.topikId],
    references: [rpsTopik.id],
  }),
  cpmk: one(cpmk, {
    fields: [bapTopik.cpmkId],
    references: [cpmk.id],
  }),
}));

// --- KELAS PRAKTIKUM & ROMBEL ---
export const rombelPraktikum = pgTable('rombel_praktikum', {
  id: serial('id').primaryKey(),
  kelasKuliahId: integer('kelas_kuliah_id')
    .notNull()
    .references(() => kelasKuliah.id, { onDelete: 'cascade' }),
  namaGroup: varchar('nama_group', { length: 255 }).notNull(),
  instrukturId: integer('instruktur_id').references(() => dosen.id, { onDelete: 'set null' }),
  keterangan: text('keterangan'),
  enrollmentToken: varchar('enrollment_token', { length: 64 }).unique(),
  enrollmentEnabled: boolean('enrollment_enabled').default(false).notNull(),
  enrollmentMaxStudents: integer('enrollment_max_students'),
  enrollmentExpiresAt: timestamp('enrollment_expires_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const rombelPraktikumMahasiswa = pgTable('rombel_praktikum_mahasiswa', {
  id: serial('id').primaryKey(),
  rombelPraktikumId: integer('rombel_praktikum_id')
    .notNull()
    .references(() => rombelPraktikum.id, { onDelete: 'cascade' }),
  mahasiswaId: integer('mahasiswa_id')
    .notNull()
    .references(() => mahasiswa.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const rombelEnrollmentLog = pgTable(
  'rombel_enrollment_log',
  {
    id: serial('id').primaryKey(),
    rombelPraktikumId: integer('rombel_praktikum_id')
      .notNull()
      .references(() => rombelPraktikum.id, { onDelete: 'cascade' }),
    mahasiswaId: integer('mahasiswa_id')
      .notNull()
      .references(() => mahasiswa.id, { onDelete: 'cascade' }),
    enrolledAt: timestamp('enrolled_at').defaultNow().notNull(),
    ipAddress: varchar('ip_address', { length: 45 }),
    userAgent: text('user_agent'),
  },
  (t) => ({
    uniqueEnrollment: unique('rombel_enrollment_log_unique').on(t.rombelPraktikumId, t.mahasiswaId),
  }),
);

export const bapPraktikum = pgTable('bap_praktikum', {
  id: serial('id').primaryKey(),
  rombelPraktikumId: integer('rombel_praktikum_id')
    .notNull()
    .references(() => rombelPraktikum.id, { onDelete: 'cascade' }),
  tanggal: date('tanggal', { mode: 'string' }).notNull(),
  sesiKe: integer('sesi_ke').default(1).notNull(),
  tema: varchar('tema', { length: 255 }),
  materi: text('materi').notNull(),
  catatan: text('catatan'),
  durasiMenit: integer('durasi_menit').default(100).notNull(),
  instrukturId: integer('instruktur_id').references(() => dosen.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const presensiPraktikum = pgTable('presensi_praktikum', {
  id: serial('id').primaryKey(),
  bapPraktikumId: integer('bap_praktikum_id')
    .notNull()
    .references(() => bapPraktikum.id, { onDelete: 'cascade' }),
  mahasiswaId: integer('mahasiswa_id')
    .notNull()
    .references(() => mahasiswa.id, { onDelete: 'cascade' }),
  status: presensiStatusEnum('status').notNull(),
  durasiMangkir: integer('durasi_mangkir').default(0).notNull(),
  keterangan: text('keterangan'),
  lampiranEvidens: text('lampiran_evidens'),
  keteranganAdmin: text('keterangan_admin'),
  resolvedBy: integer('resolved_by').references(() => users.id, { onDelete: 'set null' }),
  resolvedAt: timestamp('resolved_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const rombelPraktikumRelations = relations(rombelPraktikum, ({ one, many }) => ({
  kelasKuliah: one(kelasKuliah, {
    fields: [rombelPraktikum.kelasKuliahId],
    references: [kelasKuliah.id],
  }),
  instruktur: one(dosen, {
    fields: [rombelPraktikum.instrukturId],
    references: [dosen.id],
  }),
  mahasiswaList: many(rombelPraktikumMahasiswa),
  bapList: many(bapPraktikum),
  enrollmentLog: many(rombelEnrollmentLog),
}));

export const rombelEnrollmentLogRelations = relations(rombelEnrollmentLog, ({ one }) => ({
  rombelPraktikum: one(rombelPraktikum, {
    fields: [rombelEnrollmentLog.rombelPraktikumId],
    references: [rombelPraktikum.id],
  }),
  mahasiswa: one(mahasiswa, {
    fields: [rombelEnrollmentLog.mahasiswaId],
    references: [mahasiswa.id],
  }),
}));

export const rombelPraktikumMahasiswaRelations = relations(rombelPraktikumMahasiswa, ({ one }) => ({
  rombelPraktikum: one(rombelPraktikum, {
    fields: [rombelPraktikumMahasiswa.rombelPraktikumId],
    references: [rombelPraktikum.id],
  }),
  mahasiswa: one(mahasiswa, {
    fields: [rombelPraktikumMahasiswa.mahasiswaId],
    references: [mahasiswa.id],
  }),
}));

export const bapPraktikumRelations = relations(bapPraktikum, ({ one, many }) => ({
  rombelPraktikum: one(rombelPraktikum, {
    fields: [bapPraktikum.rombelPraktikumId],
    references: [rombelPraktikum.id],
  }),
  instruktur: one(dosen, {
    fields: [bapPraktikum.instrukturId],
    references: [dosen.id],
  }),
  presensiList: many(presensiPraktikum),
}));

export const presensiPraktikumRelations = relations(presensiPraktikum, ({ one }) => ({
  bapPraktikum: one(bapPraktikum, {
    fields: [presensiPraktikum.bapPraktikumId],
    references: [bapPraktikum.id],
  }),
  mahasiswa: one(mahasiswa, {
    fields: [presensiPraktikum.mahasiswaId],
    references: [mahasiswa.id],
  }),
}));

// --- KOMPENSASI MANUAL ---
export const kompensasiManual = pgTable(
  'kompensasi_manual',
  {
    id: serial('id').primaryKey(),
    mahasiswaId: integer('mahasiswa_id')
      .notNull()
      .references(() => mahasiswa.id, { onDelete: 'cascade' }),
    tanggal: date('tanggal', { mode: 'string' }).notNull(),
    jenisKompen: varchar('jenis_kompen', { length: 20 }).notNull(),
    durasiMenit: integer('durasi_menit').notNull().default(0),
    keterangan: text('keterangan'),
    createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (table) => {
    return {
      mahasiswaTanggalIdx: index('idx_kompensasi_manual_mhs_tgl').on(table.mahasiswaId, table.tanggal),
      jenisIdx: index('idx_kompensasi_manual_jenis').on(table.jenisKompen),
    };
  },
);

// --- KETIDAKHADIRAN MAHASISWA (Unified Absence Table) ---
export const ketidakhadiranMahasiswa = pgTable(
  'ketidakhadiran_mahasiswa',
  {
    id: serial('id').primaryKey(),
    mahasiswaId: integer('mahasiswa_id')
      .notNull()
      .references(() => mahasiswa.id, { onDelete: 'cascade' }),
    tanggal: date('tanggal', { mode: 'string' }).notNull(),
    sumber: ketidakhadiranSumberEnum('sumber').notNull(),
    sumberId: integer('sumber_id'),
    status: ketidakhadiranStatusEnum('status').notNull(),
    durasiMenit: integer('durasi_menit').notNull().default(0),
    keterangan: text('keterangan'),
    isVerified: boolean('is_verified').notNull().default(false),
    verifiedBy: integer('verified_by').references(() => users.id, { onDelete: 'set null' }),
    verifiedAt: timestamp('verified_at'),
    createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (table) => {
    return {
      sumberUnique: unique('idx_ketidakhadiran_sumber').on(table.sumber, table.sumberId),
      mhsTanggalIdx: index('idx_ketidakhadiran_mhs_tgl').on(table.mahasiswaId, table.tanggal),
    };
  },
);

export const nilaiPraktik = pgTable(
  'nilai_praktik',
  {
    id: serial('id').primaryKey(),
    rombelPraktikumId: integer('rombel_praktikum_id')
      .notNull()
      .references(() => rombelPraktikum.id, { onDelete: 'cascade' }),
    mahasiswaId: integer('mahasiswa_id')
      .notNull()
      .references(() => mahasiswa.id, { onDelete: 'cascade' }),
    komponenNilaiId: integer('komponen_nilai_id').references(() => komponenNilai.id, { onDelete: 'set null' }),
    nilaiAngka: numeric('nilai_angka', { precision: 5, scale: 2 }).notNull(),
    keterangan: text('keterangan'),
    createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (table) => {
    return {
      rombelMahasiswaKomponenUnique: unique('nilai_praktik_rombel_mhs_komponen_unique').on(
        table.rombelPraktikumId,
        table.mahasiswaId,
        table.komponenNilaiId,
      ),
    };
  },
);

export const kompensasiManualRelations = relations(kompensasiManual, ({ one }) => ({
  mahasiswa: one(mahasiswa, {
    fields: [kompensasiManual.mahasiswaId],
    references: [mahasiswa.id],
  }),
  createdByUser: one(users, {
    fields: [kompensasiManual.createdBy],
    references: [users.id],
  }),
}));

export const nilaiPraktikRelations = relations(nilaiPraktik, ({ one }) => ({
  rombelPraktikum: one(rombelPraktikum, {
    fields: [nilaiPraktik.rombelPraktikumId],
    references: [rombelPraktikum.id],
  }),
  mahasiswa: one(mahasiswa, {
    fields: [nilaiPraktik.mahasiswaId],
    references: [mahasiswa.id],
  }),
  komponenNilai: one(komponenNilai, {
    fields: [nilaiPraktik.komponenNilaiId],
    references: [komponenNilai.id],
  }),
}));

// --- SYSTEM FEEDBACK & EVALUASI ---
export const systemFeedback = pgTable('system_feedback', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  kategori: varchar('kategori', { length: 50 }).notNull(),
  judul: varchar('judul', { length: 255 }).notNull(),
  pesan: text('pesan').notNull(),
  rating: integer('rating'),
  status: varchar('status', { length: 50 }).default('pending').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const systemFeedbackRelations = relations(systemFeedback, ({ one, many }) => ({
  user: one(users, {
    fields: [systemFeedback.userId],
    references: [users.id],
  }),
  comments: many(feedbackComments),
  likes: many(feedbackLikes),
}));

export const feedbackComments = pgTable(
  'feedback_comments',
  {
    id: serial('id').primaryKey(),
    feedbackId: integer('feedback_id')
      .notNull()
      .references(() => systemFeedback.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    pesan: text('pesan').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (table) => ({
    feedbackIdIdx: index('idx_feedback_comments_feedback_id').on(table.feedbackId),
    userIdIdx: index('idx_feedback_comments_user_id').on(table.userId),
  }),
);

export const feedbackCommentsRelations = relations(feedbackComments, ({ one }) => ({
  feedback: one(systemFeedback, {
    fields: [feedbackComments.feedbackId],
    references: [systemFeedback.id],
  }),
  user: one(users, {
    fields: [feedbackComments.userId],
    references: [users.id],
  }),
}));

export const feedbackLikes = pgTable(
  'feedback_likes',
  {
    id: serial('id').primaryKey(),
    feedbackId: integer('feedback_id')
      .notNull()
      .references(() => systemFeedback.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    feedbackUserIdUnique: unique('feedback_likes_feedback_user_unique').on(table.feedbackId, table.userId),
    feedbackIdIdx: index('idx_feedback_likes_feedback_id').on(table.feedbackId),
  }),
);

export const feedbackLikesRelations = relations(feedbackLikes, ({ one }) => ({
  feedback: one(systemFeedback, {
    fields: [feedbackLikes.feedbackId],
    references: [systemFeedback.id],
  }),
  user: one(users, {
    fields: [feedbackLikes.userId],
    references: [users.id],
  }),
}));

export const systemSettings = pgTable('system_settings', {
  key: varchar('key', { length: 100 }).primaryKey(),
  value: text('value').notNull(),
  paramType: varchar('param_type', { length: 20 }).default('string').notNull(),
  description: text('description'),
  updatedBy: integer('updated_by'),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const roleGroups = pgTable('role_groups', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 100 }).notNull().unique(),
  description: text('description'),
  roleType: varchar('role_type', { length: 20 }).default('rbac_group').notNull(),
  roleValue: varchar('role_value', { length: 50 }),
  isSystem: boolean('is_system').default(false).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const permissions = pgTable('permissions', {
  id: serial('id').primaryKey(),
  module: varchar('module', { length: 100 }).notNull(),
  action: varchar('action', { length: 50 }).notNull(),
  description: text('description'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const roleGroupPermissions = pgTable(
  'role_group_permissions',
  {
    id: serial('id').primaryKey(),
    roleGroupId: integer('role_group_id')
      .notNull()
      .references(() => roleGroups.id, { onDelete: 'cascade' }),
    permissionId: integer('permission_id')
      .notNull()
      .references(() => permissions.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [unique('role_group_permissions_group_permission_unique').on(table.roleGroupId, table.permissionId)],
);

export const userProdiScopes = pgTable(
  'user_prodi_scopes',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    programStudiId: integer('program_studi_id')
      .notNull()
      .references(() => programStudi.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [unique('user_prodi_scopes_user_prodi_unique').on(table.userId, table.programStudiId)],
);

// TTE Fase 1 (QR Signed-Hash): menyimpan jejak tanda tangan dokumen cetak
// (mis. KHS). `docHash` = SHA-256 kanonik snapshot; `signature` = HMAC-SHA256
// dari `<kid>:<docHash>` dengan kunci kampus aktif; `verifyUuid` dipakai QR
// untuk verifikasi publik. Bersifat multi-tenant agar dapat dipakai ERP kelak.
export const documentSignatures = pgTable(
  'document_signatures',
  {
    id: serial('id').primaryKey(),
    tenant: varchar('tenant', { length: 32 }).notNull().default('simak'),
    docType: varchar('doc_type', { length: 32 }).notNull(),
    refId: varchar('ref_id', { length: 128 }).notNull(),
    docHash: varchar('doc_hash', { length: 64 }).notNull(),
    signature: text('signature').notNull(),
    kid: varchar('kid', { length: 32 }).notNull(),
    verifyUuid: uuid('verify_uuid').notNull().unique().defaultRandom(),
    signerUserId: integer('signer_user_id').references(() => users.id, { onDelete: 'set null' }),
    signerNama: varchar('signer_nama', { length: 255 }).notNull(),
    signerJabatan: varchar('signer_jabatan', { length: 100 }),
    payloadSnapshot: jsonb('payload_snapshot').$type<Record<string, unknown>>().notNull(),
    signedAt: timestamp('signed_at').defaultNow().notNull(),
    revokedAt: timestamp('revoked_at'),
    revokedBy: integer('revoked_by').references(() => users.id, { onDelete: 'set null' }),
    revokeReason: text('revoke_reason'),
  },
  (table) => [index('document_signatures_ref_idx').on(table.tenant, table.docType, table.refId)],
);

// Prosedur approval berjenjang KHS: Tahap 1 Kaprodi -> Tahap 2 Wakil Direktur I Bidang Akademik
// Setelah Tahap 2 selesai, signature_id & verify_uuid menunjuk baris document_signatures resmi.
export const khsApprovals = pgTable(
  'khs_approvals',
  {
    id: serial('id').primaryKey(),
    mahasiswaId: integer('mahasiswa_id')
      .notNull()
      .references(() => mahasiswa.id, { onDelete: 'cascade' }),
    periodeId: varchar('periode_id', { length: 5 })
      .notNull()
      .references(() => periodeAkademik.id, { onDelete: 'cascade' }),
    status: varchar('status', { length: 32 }).notNull().default('BELUM_DISETUJUI'),
    kaprodiUserId: integer('kaprodi_user_id').references(() => users.id, { onDelete: 'set null' }),
    kaprodiActorUserId: integer('kaprodi_actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    kaprodiNama: varchar('kaprodi_nama', { length: 255 }),
    kaprodiJabatan: varchar('kaprodi_jabatan', { length: 150 }),
    kaprodiNip: varchar('kaprodi_nip', { length: 50 }),
    kaprodiApprovedAt: timestamp('kaprodi_approved_at'),
    kaprodiDocHash: varchar('kaprodi_doc_hash', { length: 64 }),
    wadir1UserId: integer('wadir1_user_id').references(() => users.id, { onDelete: 'set null' }),
    wadir1ActorUserId: integer('wadir1_actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    wadir1Nama: varchar('wadir1_nama', { length: 255 }),
    wadir1Jabatan: varchar('wadir1_jabatan', { length: 150 }),
    wadir1Nip: varchar('wadir1_nip', { length: 50 }),
    wadir1ApprovedAt: timestamp('wadir1_approved_at'),
    signatureId: integer('signature_id').references(() => documentSignatures.id, { onDelete: 'set null' }),
    verifyUuid: uuid('verify_uuid'),
    revokedAt: timestamp('revoked_at'),
    revokedBy: integer('revoked_by').references(() => users.id, { onDelete: 'set null' }),
    revokeReason: text('revoke_reason'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('khs_approvals_mhs_periode_uidx').on(table.mahasiswaId, table.periodeId),
    index('khs_approvals_periode_status_idx').on(table.periodeId, table.status),
  ],
);

// Distribusi kredit BAP praktikum (ditetapkan Prodi/Admin): kredit penuh rombel
// dialihkan ke dosen pengampu. Mode SPLIT ditangguhkan; enum disiapkan agar mudah diperluas.
export const bkdDistribusiBap = pgTable(
  'bkd_distribusi_bap',
  {
    id: serial('id').primaryKey(),
    rombelPraktikumId: integer('rombel_praktikum_id')
      .notNull()
      .references(() => rombelPraktikum.id, { onDelete: 'cascade' }),
    kelasKuliahId: integer('kelas_kuliah_id')
      .notNull()
      .references(() => kelasKuliah.id, { onDelete: 'cascade' }),
    periodeId: varchar('periode_id', { length: 5 })
      .notNull()
      .references(() => periodeAkademik.id, { onDelete: 'cascade' }),
    dosenPengampuId: integer('dosen_pengampu_id')
      .notNull()
      .references(() => dosen.id, { onDelete: 'cascade' }),
    instrukturId: integer('instruktur_id').references(() => dosen.id, { onDelete: 'set null' }),
    mode: varchar('mode', { length: 16 }).notNull().default('PENUH'),
    catatan: text('catatan'),
    status: varchar('status', { length: 16 }).notNull().default('DITETAPKAN'),
    ditetapkanBy: integer('ditetapkan_by').references(() => users.id, { onDelete: 'set null' }),
    ditetapkanAt: timestamp('ditetapkan_at').defaultNow().notNull(),
    dicabutBy: integer('dicabut_by').references(() => users.id, { onDelete: 'set null' }),
    dicabutAt: timestamp('dicabut_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index('bkd_distribusi_bap_periode_status_idx').on(table.periodeId, table.status),
    index('bkd_distribusi_bap_rombel_periode_idx').on(table.rombelPraktikumId, table.periodeId),
  ],
);

// Approval berjenjang TTE BKD (Tahap 1: Dosen Pengampu -> Tahap 2: Kaprodi/Prodi).
export const bkdApprovals = pgTable(
  'bkd_approvals',
  {
    id: serial('id').primaryKey(),
    dosenId: integer('dosen_id')
      .notNull()
      .references(() => dosen.id, { onDelete: 'cascade' }),
    periodeId: varchar('periode_id', { length: 5 })
      .notNull()
      .references(() => periodeAkademik.id, { onDelete: 'cascade' }),
    status: varchar('status', { length: 32 }).notNull().default('BELUM_DITANDATANGANI'),
    dosenUserId: integer('dosen_user_id').references(() => users.id, { onDelete: 'set null' }),
    dosenActorUserId: integer('dosen_actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    dosenNama: varchar('dosen_nama', { length: 255 }),
    dosenJabatan: varchar('dosen_jabatan', { length: 150 }),
    dosenNip: varchar('dosen_nip', { length: 50 }),
    dosenSignedAt: timestamp('dosen_signed_at'),
    dosenDocHash: varchar('dosen_doc_hash', { length: 64 }),
    kaprodiUserId: integer('kaprodi_user_id').references(() => users.id, { onDelete: 'set null' }),
    kaprodiActorUserId: integer('kaprodi_actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    kaprodiNama: varchar('kaprodi_nama', { length: 255 }),
    kaprodiJabatan: varchar('kaprodi_jabatan', { length: 150 }),
    kaprodiNip: varchar('kaprodi_nip', { length: 50 }),
    kaprodiApprovedAt: timestamp('kaprodi_approved_at'),
    signatureId: integer('signature_id').references(() => documentSignatures.id, { onDelete: 'set null' }),
    verifyUuid: uuid('verify_uuid'),
    revokedAt: timestamp('revoked_at'),
    revokedBy: integer('revoked_by').references(() => users.id, { onDelete: 'set null' }),
    revokeReason: text('revoke_reason'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('bkd_approvals_dosen_periode_uidx').on(table.dosenId, table.periodeId),
    index('bkd_approvals_periode_status_idx').on(table.periodeId, table.status),
  ],
);

export const roleGroupsRelations = relations(roleGroups, ({ many }) => ({
  permissions: many(roleGroupPermissions),
}));

export const permissionsRelations = relations(permissions, ({ many }) => ({
  roleGroups: many(roleGroupPermissions),
}));

export const roleGroupPermissionsRelations = relations(roleGroupPermissions, ({ one }) => ({
  roleGroup: one(roleGroups, {
    fields: [roleGroupPermissions.roleGroupId],
    references: [roleGroups.id],
  }),
  permission: one(permissions, {
    fields: [roleGroupPermissions.permissionId],
    references: [permissions.id],
  }),
}));

export const userProdiScopesRelations = relations(userProdiScopes, ({ one }) => ({
  user: one(users, {
    fields: [userProdiScopes.userId],
    references: [users.id],
  }),
  programStudi: one(programStudi, {
    fields: [userProdiScopes.programStudiId],
    references: [programStudi.id],
  }),
}));

export const systemSettingsRelations = relations(systemSettings, ({ one }) => ({
  updatedByUser: one(users, {
    fields: [systemSettings.updatedBy],
    references: [users.id],
  }),
}));

// ─── PENGUMUMAN AKADEMIK & SISTEM ──────────────────────────────────────────

export const pengumumanStatusEnum = pgEnum('pengumuman_status', [
  'draft',
  'scheduled',
  'published',
  'withdrawn',
  'archived',
]);

export const pengumumanTargetRoleEnum = pgEnum('pengumuman_target_role', ['semua', 'mahasiswa', 'dosen', 'admin']);

export const pengumumanTargetProdiTypeEnum = pgEnum('pengumuman_target_prodi_type', ['semua', 'spesifik']);

export const pengumumanTargetScopeTypeEnum = pgEnum('pengumuman_target_scope_type', ['umum', 'kelas', 'rombel']);

export const pengumumanLampiranTypeEnum = pgEnum('pengumuman_lampiran_type', ['file', 'gambar', 'link']);

export const pengumuman = pgTable(
  'pengumuman',
  {
    id: serial('id').primaryKey(),
    judul: varchar('judul', { length: 255 }).notNull(),
    konten: text('konten').notNull().default(''),
    ringkasan: varchar('ringkasan', { length: 500 }),
    authorId: integer('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    authorRole: varchar('author_role', { length: 50 }).notNull(),
    status: pengumumanStatusEnum('status').default('draft').notNull(),
    targetRole: pengumumanTargetRoleEnum('target_role').default('semua').notNull(),
    targetRoles: text('target_roles').array().default(['semua']).notNull(),
    targetProdiType: pengumumanTargetProdiTypeEnum('target_prodi_type').default('semua').notNull(),
    targetScopeType: pengumumanTargetScopeTypeEnum('target_scope_type').default('umum').notNull(),
    isPinned: boolean('is_pinned').default(false).notNull(),
    showModalOnLogin: boolean('show_modal_on_login').default(false).notNull(),
    thumbnailUrl: varchar('thumbnail_url', { length: 500 }),
    publishedAt: timestamp('published_at'),
    withdrawnAt: timestamp('withdrawn_at'),
    withdrawnReason: text('withdrawn_reason'),
    expiresAt: timestamp('expires_at'),
    lastAutoSavedAt: timestamp('last_autosaved_at'),
    viewCount: integer('view_count').default(0).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (table) => ({
    statusPublishedIdx: index('idx_pengumuman_status_published').on(table.status, table.publishedAt),
    targetRoleIdx: index('idx_pengumuman_target_role').on(table.targetRole),
    targetRolesGinIdx: index('idx_pengumuman_target_roles_gin').using('gin', table.targetRoles),
    authorIdx: index('idx_pengumuman_author').on(table.authorId),
  }),
);

export const pengumumanTargetProdi = pgTable(
  'pengumuman_target_prodi',
  {
    id: serial('id').primaryKey(),
    pengumumanId: integer('pengumuman_id')
      .notNull()
      .references(() => pengumuman.id, { onDelete: 'cascade' }),
    programStudiId: integer('program_studi_id')
      .notNull()
      .references(() => programStudi.id, { onDelete: 'cascade' }),
  },
  (table) => ({
    pengumumanProdiIdx: index('idx_pengumuman_target_prodi_pair').on(table.pengumumanId, table.programStudiId),
  }),
);

export const pengumumanTargetKelas = pgTable(
  'pengumuman_target_kelas',
  {
    id: serial('id').primaryKey(),
    pengumumanId: integer('pengumuman_id')
      .notNull()
      .references(() => pengumuman.id, { onDelete: 'cascade' }),
    kelasKuliahId: integer('kelas_kuliah_id')
      .notNull()
      .references(() => kelasKuliah.id, { onDelete: 'cascade' }),
  },
  (table) => ({
    pengumumanKelasIdx: index('idx_pengumuman_target_kelas_pair').on(table.pengumumanId, table.kelasKuliahId),
  }),
);

export const pengumumanTargetRombel = pgTable(
  'pengumuman_target_rombel',
  {
    id: serial('id').primaryKey(),
    pengumumanId: integer('pengumuman_id')
      .notNull()
      .references(() => pengumuman.id, { onDelete: 'cascade' }),
    rombelPraktikumId: integer('rombel_praktikum_id')
      .notNull()
      .references(() => rombelPraktikum.id, { onDelete: 'cascade' }),
  },
  (table) => ({
    pengumumanRombelIdx: index('idx_pengumuman_target_rombel_pair').on(table.pengumumanId, table.rombelPraktikumId),
  }),
);

export const pengumumanLampiran = pgTable(
  'pengumuman_lampiran',
  {
    id: serial('id').primaryKey(),
    pengumumanId: integer('pengumuman_id')
      .notNull()
      .references(() => pengumuman.id, { onDelete: 'cascade' }),
    tipe: pengumumanLampiranTypeEnum('tipe').notNull(),
    nama: varchar('nama', { length: 255 }).notNull(),
    url: text('url').notNull(),
    ukuran: integer('ukuran'),
    mimeType: varchar('mime_type', { length: 100 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    pengumumanLampiranIdx: index('idx_pengumuman_lampiran_pengumuman_id').on(table.pengumumanId),
  }),
);

export const pengumumanDibaca = pgTable(
  'pengumuman_dibaca',
  {
    id: serial('id').primaryKey(),
    pengumumanId: integer('pengumuman_id')
      .notNull()
      .references(() => pengumuman.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    readAt: timestamp('read_at').defaultNow().notNull(),
  },
  (table) => ({
    userPengumumanUnique: unique('pengumuman_dibaca_user_unique').on(table.pengumumanId, table.userId),
    pengumumanUserIdx: index('idx_pengumuman_dibaca_user').on(table.userId, table.pengumumanId),
  }),
);

// Relations
export const pengumumanRelations = relations(pengumuman, ({ one, many }) => ({
  author: one(users, {
    fields: [pengumuman.authorId],
    references: [users.id],
  }),
  targetProdis: many(pengumumanTargetProdi),
  targetKelas: many(pengumumanTargetKelas),
  targetRombel: many(pengumumanTargetRombel),
  lampiran: many(pengumumanLampiran),
  dibaca: many(pengumumanDibaca),
}));

export const pengumumanTargetProdiRelations = relations(pengumumanTargetProdi, ({ one }) => ({
  pengumuman: one(pengumuman, {
    fields: [pengumumanTargetProdi.pengumumanId],
    references: [pengumuman.id],
  }),
  programStudi: one(programStudi, {
    fields: [pengumumanTargetProdi.programStudiId],
    references: [programStudi.id],
  }),
}));

export const pengumumanTargetKelasRelations = relations(pengumumanTargetKelas, ({ one }) => ({
  pengumuman: one(pengumuman, {
    fields: [pengumumanTargetKelas.pengumumanId],
    references: [pengumuman.id],
  }),
  kelasKuliah: one(kelasKuliah, {
    fields: [pengumumanTargetKelas.kelasKuliahId],
    references: [kelasKuliah.id],
  }),
}));

export const pengumumanTargetRombelRelations = relations(pengumumanTargetRombel, ({ one }) => ({
  pengumuman: one(pengumuman, {
    fields: [pengumumanTargetRombel.pengumumanId],
    references: [pengumuman.id],
  }),
  rombelPraktikum: one(rombelPraktikum, {
    fields: [pengumumanTargetRombel.rombelPraktikumId],
    references: [rombelPraktikum.id],
  }),
}));

export const pengumumanLampiranRelations = relations(pengumumanLampiran, ({ one }) => ({
  pengumuman: one(pengumuman, {
    fields: [pengumumanLampiran.pengumumanId],
    references: [pengumuman.id],
  }),
}));

export const pengumumanDibacaRelations = relations(pengumumanDibaca, ({ one }) => ({
  pengumuman: one(pengumuman, {
    fields: [pengumumanDibaca.pengumumanId],
    references: [pengumuman.id],
  }),
  user: one(users, {
    fields: [pengumumanDibaca.userId],
    references: [users.id],
  }),
}));

// ─── SKPI — PENCAPIAIAN KEGIATAN MAHASISWA ──────────────────────────────────
// Basis data rekaman kegiatan (pelatihan/seminar/organisasi/prestasi) sebagai
// bahan penyusunan Surat Keterangan Pendamping Ijazah (SKPI). Rekaman diinput
// mahasiswa/staf, diverifikasi Dosen PA / kemahasiswaan / admin / prodi, lalu
// masuk ke dokumen SKPI bertanda tangan digital (document_signatures).

export const kategoriKegiatanSkpi = pgTable('kategori_kegiatan_skpi', {
  id: serial('id').primaryKey(),
  nama: varchar('nama', { length: 100 }).notNull().unique(),
  // 'pelatihan', 'seminar', 'organisasi', 'prestasi', 'lainnya'
  jenis: varchar('jenis', { length: 20 }).notNull().default('lainnya'),
  poinDefault: integer('poin_default').notNull().default(0),
  isAktif: boolean('is_aktif').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const kegiatanMahasiswaSkpi = pgTable(
  'kegiatan_mahasiswa_skpi',
  {
    id: serial('id').primaryKey(),
    mahasiswaId: integer('mahasiswa_id')
      .notNull()
      .references(() => mahasiswa.id, { onDelete: 'cascade' }),
    kategoriKegiatanId: integer('kategori_kegiatan_id')
      .notNull()
      .references(() => kategoriKegiatanSkpi.id, { onDelete: 'restrict' }),
    namaKegiatan: varchar('nama_kegiatan', { length: 255 }).notNull(),
    penyelenggara: varchar('penyelenggara', { length: 255 }),
    // Calendar date 'YYYY-MM-DD' (mode string) — jangan new Date().toISOString()
    tanggalMulai: date('tanggal_mulai', { mode: 'string' }).notNull(),
    tanggalSelesai: date('tanggal_selesai', { mode: 'string' }),
    lokasi: varchar('lokasi', { length: 255 }),
    deskripsi: text('deskripsi'),
    nomorSertifikat: varchar('nomor_sertifikat', { length: 100 }),
    poin: integer('poin').notNull().default(0),
    // 'pending', 'diverifikasi', 'ditolak'
    status: varchar('status', { length: 20 }).notNull().default('pending'),
    catatanVerifikator: text('catatan_verifikator'),
    verifiedById: integer('verified_by_id').references(() => users.id, { onDelete: 'set null' }),
    verifiedAt: timestamp('verified_at'),
    createdById: integer('created_by_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index('idx_skpi_kegiatan_mahasiswa_status').on(table.mahasiswaId, table.status),
    index('idx_skpi_kegiatan_status').on(table.status),
  ],
);

export const lampiranKegiatanSkpi = pgTable(
  'lampiran_kegiatan_skpi',
  {
    id: serial('id').primaryKey(),
    kegiatanId: integer('kegiatan_id')
      .notNull()
      .references(() => kegiatanMahasiswaSkpi.id, { onDelete: 'cascade' }),
    fileName: varchar('file_name', { length: 255 }).notNull(),
    storageKey: varchar('storage_key', { length: 255 }).notNull(),
    mimeType: varchar('mime_type', { length: 100 }).notNull(),
    fileSize: integer('file_size').notNull(),
    keterangan: varchar('keterangan', { length: 255 }),
    uploadedById: integer('uploaded_by_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_skpi_lampiran_kegiatan').on(table.kegiatanId)],
);

export const kategoriKegiatanSkpiRelations = relations(kategoriKegiatanSkpi, ({ many }) => ({
  kegiatan: many(kegiatanMahasiswaSkpi),
}));

export const kegiatanMahasiswaSkpiRelations = relations(kegiatanMahasiswaSkpi, ({ one, many }) => ({
  mahasiswa: one(mahasiswa, {
    fields: [kegiatanMahasiswaSkpi.mahasiswaId],
    references: [mahasiswa.id],
  }),
  kategori: one(kategoriKegiatanSkpi, {
    fields: [kegiatanMahasiswaSkpi.kategoriKegiatanId],
    references: [kategoriKegiatanSkpi.id],
  }),
  verifiedBy: one(users, {
    fields: [kegiatanMahasiswaSkpi.verifiedById],
    references: [users.id],
  }),
  createdBy: one(users, {
    fields: [kegiatanMahasiswaSkpi.createdById],
    references: [users.id],
  }),
  lampiran: many(lampiranKegiatanSkpi),
}));

export const lampiranKegiatanSkpiRelations = relations(lampiranKegiatanSkpi, ({ one }) => ({
  kegiatan: one(kegiatanMahasiswaSkpi, {
    fields: [lampiranKegiatanSkpi.kegiatanId],
    references: [kegiatanMahasiswaSkpi.id],
  }),
}));

// ─── PENETAPAN PEMBIMBING MAHASISWA (PKL / MAGANG & TUGAS AKHIR) ─────────────
// PA tetap memakai kolom `mahasiswa.dosenPaId` (tidak diubah demi kompatibilitas
// scoping Bimbingan/KRS/Cuti/SKPI). Modul ini menangani jenis pembimbing lain:
//   - `PKL`            : pembimbing PKL/magang — dapat berupa dosen kampus
//                        maupun pembimbing lapangan eksternal (industri).
//   - `TA_UTAMA`       : Pembimbing 1 Tugas Akhir.
//   - `TA_PENDAMPING`  : Pembimbing 2 Tugas Akhir.
// Pembimbing eksternal dicatat terstruktur (`nama_eksternal` + `instansi_eksternal`)
// sehingga pembimbing lapangan industri tetap punya identitas meski bukan dosen
// di tabel `dosen`. Validasi "dosen internal ⇒ kolom eksternal kosong" ditegakkan di
// service (`pembimbing.service.ts`) karena bersyarat nilai.
//
// Pergantian pembimbing tidak menghapus riwayat: baris lama dinonaktifkan
// (`status_aktif = false`) dan baris baru di-insert. Unik parsial
// `(mahasiswa_id, jenis) WHERE status_aktif` dibuat di SQL migrasi (Drizzle tidak
// mendukung unique index parsial).

/** Jenis penetapan pembimbing yang dikelola modul ini (PA bukan termasuk; lihat `mahasiswa.dosenPaId`). */
export const PEMBIMBING_JENIS = ['PKL', 'TA_UTAMA', 'TA_PENDAMPING'] as const;

export type PembimbingJenis = (typeof PEMBIMBING_JENIS)[number];

export const pembimbingMahasiswa = pgTable(
  'pembimbing_mahasiswa',
  {
    id: serial('id').primaryKey(),
    mahasiswaId: integer('mahasiswa_id')
      .notNull()
      .references(() => mahasiswa.id, { onDelete: 'cascade' }),
    // null = pembimbing eksternal (industri/noncek), identitas ada di kolom *_eksternal.
    dosenId: integer('dosen_id').references(() => dosen.id, { onDelete: 'set null' }),
    namaEksternal: varchar('nama_eksternal', { length: 100 }),
    instansiEksternal: varchar('instansi_eksternal', { length: 255 }),
    jenis: varchar('jenis', { length: 20 }).notNull(), // 'PKL' | 'TA_UTAMA' | 'TA_PENDAMPING'
    statusAktif: boolean('status_aktif').default(true).notNull(),
    ditetapkanOlehId: integer('ditetapkan_oleh_id').references(() => users.id, { onDelete: 'set null' }),
    catatan: text('catatan'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index('idx_pembimbing_mhs_jenis').on(t.mahasiswaId, t.jenis),
    index('idx_pembimbing_dosen').on(t.dosenId),
    index('idx_pembimbing_aktif').on(t.statusAktif),
  ],
);

export const pembimbingMahasiswaRelations = relations(pembimbingMahasiswa, ({ one }) => ({
  mahasiswa: one(mahasiswa, {
    fields: [pembimbingMahasiswa.mahasiswaId],
    references: [mahasiswa.id],
  }),
  dosen: one(dosen, {
    fields: [pembimbingMahasiswa.dosenId],
    references: [dosen.id],
  }),
  ditetapkanOleh: one(users, {
    fields: [pembimbingMahasiswa.ditetapkanOlehId],
    references: [users.id],
  }),
}));

// ─── AKTIVITAS MAHASISWA (MBKM) ───────────────────────────────────────────────
// Mirror model data Neo Feeder PDDIKTI `aktivitas_mahasiswa` beserta tabel
// turunannya: `anggota_aktivitas_mahasiswa` (peserta),
// `bimbing_mahasiswa` (dosen pembimbing), dan `konversi_aktivitas`
// (rekognisi SKS ke mata kuliah). MBKM pada Feeder BUKAN atribut mata kuliah —
// ia adalah entitas kegiatan, sehingga tidak ada flag/tag MBKM di `mata_kuliah`.
//
// Alur lokal:
//   draft → diajukan → disetujui | ditolak → selesai
// Saat aktivitas disetujui, sistem membuat/menaut baris `bimbingan` kategori
// `MAGANG` per (pembimbing × anggota) sehingga sesi bimbingannya otomatis
// tercatat dan tetap ter-kredit ke rekap BKD lewat `sesi_bimbingan.status_bkd`
// (logika BKD sendiri tidak diubah).
//
// `id_pddikti` menyimpan UUID aktivitas dari Feeder sebagai kunci sinkron; unik
// parsial agar nilai NULL tidak saling bentrok (feed pulled lewat
// `POST /pddikti/pull/apply` entitas `aktivitas-mahasiswa`).

export const JENIS_AKTIVITAS_MBKM_FLAGSHP = [
  'Magang',
  'Praktik Kerja Lapangan',
  'Praktik Kerja Lapangan (Industri)',
  'Kuliah Kerja Praktik',
  'Kuliah Kerja Nyanyi',
  'Kuliah Kerja Wichakana',
  'Kuliah Kerja Taruna',
  'Proyek Pengairedan',
] as const;

export const jenisAktivitasMbkm = pgTable(
  'jenis_aktivitas_mbkm',
  {
    id: serial('id').primaryKey(),
    nama: varchar('nama', { length: 100 }).notNull().unique(),
    kode: varchar('kode', { length: 50 }),
    // Kode `id_jenis_aktivitas` dari Feeder; null untuk jenis lokal/non-flagship.
    idJenisFeeder: varchar('id_jenis_aktivitas_feeder', { length: 100 }),
    isFlagship: boolean('is_flagship').default(false).notNull(),
    isAktif: boolean('is_aktif').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [index('idx_jenis_aktivitas_kode').on(t.kode)],
);

export const aktivitasMbkm = pgTable(
  'aktivitas_mbkm',
  {
    id: serial('id').primaryKey(),
    judul: varchar('judul', { length: 255 }).notNull(),
    jenisId: integer('jenis_id')
      .notNull()
      .references(() => jenisAktivitasMbkm.id, { onDelete: 'restrict' }),
    periodeId: varchar('periode_id', { length: 5 }).references(() => periodeAkademik.id, { onDelete: 'set null' }),
    programStudiId: integer('program_studi_id').references(() => programStudi.id, { onDelete: 'set null' }),
    lokasi: varchar('lokasi', { length: 255 }),
    institusi: varchar('institusi', { length: 255 }),
    // Calendar date 'YYYY-MM-DD' (mode string) — jangan new Date().toISOString()
    tanggalMulai: date('tanggal_mulai', { mode: 'string' }),
    tanggalSelesai: date('tanggal_selesai', { mode: 'string' }),
    sks: integer('sks').default(0).notNull(),
    // 'draft' | 'diajukan' | 'disetujui' | 'ditolak' | 'selesai'
    status: varchar('status', { length: 20 }).notNull().default('draft'),
    deskripsi: text('deskripsi'),
    // UUID aktivitas dari Feeder (kunci sinkron; unik parsial bila tidak null).
    idPddikti: varchar('id_pddikti', { length: 50 }),
    createdById: integer('created_by_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    disetujuiOlehId: integer('disetujui_oleh_id').references(() => users.id, { onDelete: 'set null' }),
    disetujuiAt: timestamp('disetujui_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index('idx_aktivitas_mbkm_status').on(t.status),
    index('idx_aktivitas_mbkm_periode').on(t.periodeId),
    index('idx_aktivitas_mbkm_prodi').on(t.programStudiId),
  ],
);

export const anggotaAktivitasMbkm = pgTable(
  'anggota_aktivitas_mbkm',
  {
    id: serial('id').primaryKey(),
    aktivitasId: integer('aktivitas_id')
      .notNull()
      .references(() => aktivitasMbkm.id, { onDelete: 'cascade' }),
    mahasiswaId: integer('mahasiswa_id')
      .notNull()
      .references(() => mahasiswa.id, { onDelete: 'cascade' }),
    // 'ketua' | 'anggota'
    peran: varchar('peran', { length: 20 }).notNull().default('anggota'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    unique('anggota_aktivitas_mhs_unique').on(t.aktivitasId, t.mahasiswaId),
    index('idx_anggota_aktivitas_mhs').on(t.mahasiswaId),
  ],
);

export const bimbinganAktivitasMbkm = pgTable(
  'bimbing_aktivitas_mbkm',
  {
    id: serial('id').primaryKey(),
    aktivitasId: integer('aktivitas_id')
      .notNull()
      .references(() => aktivitasMbkm.id, { onDelete: 'cascade' }),
    dosenId: integer('dosen_id')
      .notNull()
      .references(() => dosen.id, { onDelete: 'cascade' }),
    // 'pembimbing' | 'pendamping'
    kategori: varchar('kategori', { length: 20 }).notNull().default('pembimbing'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    unique('bimbing_aktivitas_dosen_unique').on(t.aktivitasId, t.dosenId),
    index('idx_bimbing_aktivitas_dosen').on(t.dosenId),
  ],
);

/** Rekognisi SKS aktivitas ke mata kuliah (cerminan `konversi_aktivitas` Feeder). */
export const konversiAktivitasMbkm = pgTable(
  'konversi_aktivitas_mbkm',
  {
    id: serial('id').primaryKey(),
    aktivitasId: integer('aktivitas_id')
      .notNull()
      .references(() => aktivitasMbkm.id, { onDelete: 'cascade' }),
    mataKuliahId: integer('mata_kuliah_id')
      .notNull()
      .references(() => mataKuliah.id, { onDelete: 'restrict' }),
    sksDiakui: integer('sks_diakui').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    unique('konversi_aktivitas_mk_unique').on(t.aktivitasId, t.mataKuliahId),
    index('idx_konversi_aktivitas_mk').on(t.mataKuliahId),
  ],
);

/**
 * Jejak perubahan status yang dilakukan manual oleh admin/super_admin/prodi/
 * kaprodi lewat endpoint override. Alur normal tidak menulis di sini karena
 * transisinya sudah dapat direkonstruksi dari `status` + `disetujui_at`;
 * yang tidak terekam di sana adalah alasan override — karena itu alasannya
 * disimpan permanen bersama pelaku dan waktu.
 */
export const aktivitasMbkmStatusLog = pgTable(
  'aktivitas_mbkm_status_log',
  {
    id: serial('id').primaryKey(),
    aktivitasId: integer('aktivitas_id')
      .notNull()
      .references(() => aktivitasMbkm.id, { onDelete: 'cascade' }),
    dariStatus: varchar('dari_status', { length: 20 }),
    keStatus: varchar('ke_status', { length: 20 }).notNull(),
    alasan: text('alasan').notNull(),
    olehUserId: integer('oleh_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_aktivitas_mbkm_status_log_aktivitas').on(t.aktivitasId)],
);

export const jenisAktivitasMbkmRelations = relations(jenisAktivitasMbkm, ({ many }) => ({
  aktivitas: many(aktivitasMbkm),
}));

export const aktivitasMbkmRelations = relations(aktivitasMbkm, ({ one, many }) => ({
  jenis: one(jenisAktivitasMbkm, {
    fields: [aktivitasMbkm.jenisId],
    references: [jenisAktivitasMbkm.id],
  }),
  periode: one(periodeAkademik, {
    fields: [aktivitasMbkm.periodeId],
    references: [periodeAkademik.id],
  }),
  programStudi: one(programStudi, {
    fields: [aktivitasMbkm.programStudiId],
    references: [programStudi.id],
  }),
  createdBy: one(users, {
    fields: [aktivitasMbkm.createdById],
    references: [users.id],
  }),
  anggota: many(anggotaAktivitasMbkm),
  pembimbing: many(bimbinganAktivitasMbkm),
  konversi: many(konversiAktivitasMbkm),
  statusLog: many(aktivitasMbkmStatusLog),
}));

export const anggotaAktivitasMbkmRelations = relations(anggotaAktivitasMbkm, ({ one }) => ({
  aktivitas: one(aktivitasMbkm, {
    fields: [anggotaAktivitasMbkm.aktivitasId],
    references: [aktivitasMbkm.id],
  }),
  mahasiswa: one(mahasiswa, {
    fields: [anggotaAktivitasMbkm.mahasiswaId],
    references: [mahasiswa.id],
  }),
}));

export const bimbinganAktivitasMbkmRelations = relations(bimbinganAktivitasMbkm, ({ one }) => ({
  aktivitas: one(aktivitasMbkm, {
    fields: [bimbinganAktivitasMbkm.aktivitasId],
    references: [aktivitasMbkm.id],
  }),
  dosen: one(dosen, {
    fields: [bimbinganAktivitasMbkm.dosenId],
    references: [dosen.id],
  }),
}));

export const konversiAktivitasMbkmRelations = relations(konversiAktivitasMbkm, ({ one }) => ({
  aktivitas: one(aktivitasMbkm, {
    fields: [konversiAktivitasMbkm.aktivitasId],
    references: [aktivitasMbkm.id],
  }),
  mataKuliah: one(mataKuliah, {
    fields: [konversiAktivitasMbkm.mataKuliahId],
    references: [mataKuliah.id],
  }),
}));

export const aktivitasMbkmStatusLogRelations = relations(aktivitasMbkmStatusLog, ({ one }) => ({
  aktivitas: one(aktivitasMbkm, {
    fields: [aktivitasMbkmStatusLog.aktivitasId],
    references: [aktivitasMbkm.id],
  }),
  oleh: one(users, {
    fields: [aktivitasMbkmStatusLog.olehUserId],
    references: [users.id],
  }),
}));

// ─── TUGAS AKHIR / SKRIPSI ───────────────────────────────────────────────────

export const TUGAS_AKHIR_TIPE = ['individu', 'kelompok'] as const;
export type TugasAkhirTipe = (typeof TUGAS_AKHIR_TIPE)[number];

export const TUGAS_AKHIR_STATUS = [
  'draft',
  'diajukan',
  'revisi_proposal_topik',
  'disetujui',
  'ditolak',
  'bimbingan',
  'siap_sidang_proposal',
  'seminar_proposal',
  'revisi_proposal',
  'penelitian_berjalan',
  'siap_sidang_akhir',
  'sidang_akhir',
  'revisi_naskah_akhir',
  'lulus',
  'tidak_lulus',
  'dibatalkan',
] as const;
export type TugasAkhirStatus = (typeof TUGAS_AKHIR_STATUS)[number];

export const TUGAS_AKHIR_JENIS_KARYA = ['skripsi', 'prototipe', 'proyek_rekayasa', 'rancang_bangun'] as const;
export type TugasAkhirJenisKarya = (typeof TUGAS_AKHIR_JENIS_KARYA)[number];

export const tugasAkhir = pgTable(
  'tugas_akhir',
  {
    id: serial('id').primaryKey(),
    kodeTa: varchar('kode_ta', { length: 50 }).notNull().unique(),
    tipe: varchar('tipe', { length: 20 }).default('individu').notNull(), // 'individu' | 'kelompok'
    jenisKarya: varchar('jenis_karya', { length: 50 }).default('skripsi').notNull(),
    judul: text('judul').notNull(),
    judulInggris: text('judul_inggris'),
    bidangKajian: varchar('bidang_kajian', { length: 100 }),
    latarBelakang: text('latar_belakang'),
    rumusanMasalah: text('rumusan_masalah'),
    tujuan: text('tujuan'),
    metodologi: text('metodologi'),
    mitraIndustri: varchar('mitra_industri', { length: 255 }),
    programStudiId: integer('program_studi_id')
      .notNull()
      .references(() => programStudi.id, { onDelete: 'restrict' }),
    periodeId: varchar('periode_id', { length: 5 }).references(() => periodeAkademik.id, { onDelete: 'set null' }),
    status: varchar('status', { length: 40 }).default('draft').notNull(),
    createdById: integer('created_by_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    disetujuiOlehId: integer('disetujui_oleh_id').references(() => users.id, { onDelete: 'set null' }),
    disetujuiAt: timestamp('disetujui_at'),
    catatanProdi: text('catatan_prodi'),
    fileProposalTopikUrl: text('file_proposal_topik_url'),
    fileLaporanFinalUrl: text('file_laporan_final_url'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index('idx_tugas_akhir_status').on(t.status),
    index('idx_tugas_akhir_prodi').on(t.programStudiId),
    index('idx_tugas_akhir_periode').on(t.periodeId),
    index('idx_tugas_akhir_created_by').on(t.createdById),
  ],
);

export const tugasAkhirAnggota = pgTable(
  'tugas_akhir_anggota',
  {
    id: serial('id').primaryKey(),
    tugasAkhirId: integer('tugas_akhir_id')
      .notNull()
      .references(() => tugasAkhir.id, { onDelete: 'cascade' }),
    mahasiswaId: integer('mahasiswa_id')
      .notNull()
      .references(() => mahasiswa.id, { onDelete: 'cascade' }),
    peran: varchar('peran', { length: 20 }).default('anggota').notNull(), // 'ketua' | 'anggota'
    statusKonfirmasi: varchar('status_konfirmasi', { length: 20 }).default('menunggu').notNull(), // 'menunggu' | 'diterima' | 'ditolak'
    bagianPengerjaan: text('bagian_pengerjaan'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    unique('tugas_akhir_anggota_unique').on(t.tugasAkhirId, t.mahasiswaId),
    index('idx_tugas_akhir_anggota_mhs').on(t.mahasiswaId),
  ],
);

export const tugasAkhirPembimbing = pgTable(
  'tugas_akhir_pembimbing',
  {
    id: serial('id').primaryKey(),
    tugasAkhirId: integer('tugas_akhir_id')
      .notNull()
      .references(() => tugasAkhir.id, { onDelete: 'cascade' }),
    dosenId: integer('dosen_id').references(() => dosen.id, { onDelete: 'set null' }),
    namaEksternal: varchar('nama_eksternal', { length: 100 }),
    instansiEksternal: varchar('instansi_eksternal', { length: 255 }),
    peran: varchar('peran', { length: 20 }).notNull(), // 'pembimbing_1' | 'pembimbing_2'
    statusPersetujuan: varchar('status_persetujuan', { length: 20 }).default('usulan').notNull(), // 'usulan' | 'disetujui' | 'ditolak'
    catatan: text('catatan'),
    accSidangProposal: boolean('acc_sidang_proposal').default(false).notNull(),
    accSidangProposalAt: timestamp('acc_sidang_proposal_at'),
    accSidangAkhir: boolean('acc_sidang_akhir').default(false).notNull(),
    accSidangAkhirAt: timestamp('acc_sidang_akhir_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    unique('tugas_akhir_pembimbing_peran_unq').on(t.tugasAkhirId, t.peran),
    index('idx_tugas_akhir_pembimbing_dosen').on(t.dosenId),
  ],
);

export const tugasAkhirStatusLog = pgTable(
  'tugas_akhir_status_log',
  {
    id: serial('id').primaryKey(),
    tugasAkhirId: integer('tugas_akhir_id')
      .notNull()
      .references(() => tugasAkhir.id, { onDelete: 'cascade' }),
    dariStatus: varchar('dari_status', { length: 40 }),
    keStatus: varchar('ke_status', { length: 40 }).notNull(),
    alasan: text('alasan').notNull(),
    olehUserId: integer('oleh_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_tugas_akhir_status_log_ta').on(t.tugasAkhirId)],
);

export const tugasAkhirLogbook = pgTable(
  'tugas_akhir_logbook',
  {
    id: serial('id').primaryKey(),
    tugasAkhirId: integer('tugas_akhir_id')
      .notNull()
      .references(() => tugasAkhir.id, { onDelete: 'cascade' }),
    mahasiswaId: integer('mahasiswa_id')
      .notNull()
      .references(() => mahasiswa.id, { onDelete: 'cascade' }),
    dosenId: integer('dosen_id').references(() => dosen.id, { onDelete: 'set null' }),
    pertemuanKe: integer('pertemuan_ke').notNull(),
    tanggalBimbingan: date('tanggal_bimbingan', { mode: 'string' }).notNull(),
    topik: text('topik').notNull(),
    deskripsiKemajuan: text('deskripsi_kemajuan').notNull(),
    kendala: text('kendala'),
    catatanDosen: text('catatan_dosen'),
    statusBimbingan: varchar('status_bimbingan', { length: 20 }).default('menunggu').notNull(), // 'menunggu' | 'disetujui' | 'perlu_revisi'
    fileDraftUrl: text('file_draft_url'),
    fileRevisiUrl: text('file_revisi_url'),
    statusBkd: boolean('status_bkd').default(true).notNull(),
    bimbinganId: integer('bimbingan_id').references(() => bimbingan.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index('idx_ta_logbook_ta').on(t.tugasAkhirId),
    index('idx_ta_logbook_dosen').on(t.dosenId),
    index('idx_ta_logbook_mhs').on(t.mahasiswaId),
  ],
);

export const tugasAkhirSidang = pgTable(
  'tugas_akhir_sidang',
  {
    id: serial('id').primaryKey(),
    tugasAkhirId: integer('tugas_akhir_id')
      .notNull()
      .references(() => tugasAkhir.id, { onDelete: 'cascade' }),
    jenisSidang: varchar('jenis_sidang', { length: 20 }).notNull(), // 'proposal' | 'kemajuan' | 'akhir'
    periodeId: varchar('periode_id', { length: 5 }).references(() => periodeAkademik.id, { onDelete: 'set null' }),
    tanggalPengajuan: date('tanggal_pengajuan', { mode: 'string' }),
    status: varchar('status', { length: 30 }).default('diajukan').notNull(), // 'diajukan' | 'diverifikasi' | 'dijadwalkan' | 'selesai' | 'dibatalkan'
    berkasSyarat: jsonb('berkas_syarat').$type<Record<string, unknown>>(),
    tanggalSidang: date('tanggal_sidang', { mode: 'string' }),
    jamMulai: varchar('jam_mulai', { length: 10 }),
    jamSelesai: varchar('jam_selesai', { length: 10 }),
    ruangan: varchar('ruangan', { length: 100 }),
    statusHasil: varchar('status_hasil', { length: 30 }).default('menunggu').notNull(), // 'menunggu' | 'lulus_tanpa_revisi' | 'lulus_dengan_revisi' | 'sidang_ulang' | 'tidak_lulus'
    nilaiAkhirAngka: numeric('nilai_akhir_angka', { precision: 5, scale: 2 }),
    nilaiAkhirHuruf: varchar('nilai_akhir_huruf', { length: 5 }),
    batasWaktuRevisi: date('batas_waktu_revisi', { mode: 'string' }),
    statusRevisi: varchar('status_revisi', { length: 30 }).default('belum_selesai').notNull(), // 'belum_selesai' | 'diverifikasi_penguji' | 'tuntas'
    catatanSidang: text('catatan_sidang'),
    beritaAcaraSignatureId: integer('berita_acara_signature_id').references(() => documentSignatures.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index('idx_ta_sidang_ta').on(t.tugasAkhirId),
    index('idx_ta_sidang_status').on(t.status),
    index('idx_ta_sidang_tanggal').on(t.tanggalSidang),
  ],
);

export const tugasAkhirPenguji = pgTable(
  'tugas_akhir_penguji',
  {
    id: serial('id').primaryKey(),
    sidangId: integer('sidang_id')
      .notNull()
      .references(() => tugasAkhirSidang.id, { onDelete: 'cascade' }),
    dosenId: integer('dosen_id')
      .notNull()
      .references(() => dosen.id, { onDelete: 'cascade' }),
    peranPenguji: varchar('peran_penguji', { length: 30 }).notNull(), // 'ketua_penguji' | 'sekretaris' | 'penguji_1' | 'penguji_2' | 'pembimbing_1' | 'pembimbing_2'
    kehadiran: boolean('kehadiran').default(false).notNull(),
    nilaiTotal: numeric('nilai_total', { precision: 5, scale: 2 }),
    catatanRevisi: text('catatan_revisi'),
    statusAccRevisi: boolean('status_acc_revisi').default(false).notNull(),
    accRevisiAt: timestamp('acc_revisi_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [unique('ta_sidang_penguji_dosen_unq').on(t.sidangId, t.dosenId), index('idx_ta_penguji_dosen').on(t.dosenId)],
);

export const tugasAkhirRubrikKriteria = pgTable(
  'tugas_akhir_rubrik_kriteria',
  {
    id: serial('id').primaryKey(),
    programStudiId: integer('program_studi_id').references(() => programStudi.id, { onDelete: 'cascade' }),
    jenisSidang: varchar('jenis_sidang', { length: 20 }).notNull(), // 'proposal' | 'kemajuan' | 'akhir'
    kode: varchar('kode', { length: 20 }).notNull(),
    nama: varchar('nama', { length: 150 }).notNull(),
    kategori: varchar('kategori', { length: 30 }).default('umum').notNull(), // 'pembimbingan' | 'alat_mesin' | 'laporan' | 'umum'
    deskripsi: text('deskripsi'),
    bobot: integer('bobot').notNull(), // e.g. 20 (percent)
    isIndividu: boolean('is_individu').default(false).notNull(), // true = nilai per individu mahasiswa; false = nilai kelompok
    urutan: integer('urutan').default(0).notNull(),
    isAktif: boolean('is_aktif').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    index('idx_ta_rubrik_prodi').on(t.programStudiId),
    index('idx_ta_rubrik_jenis').on(t.jenisSidang),
    index('idx_ta_rubrik_kategori').on(t.kategori),
  ],
);

export const tugasAkhirNilaiDetail = pgTable(
  'tugas_akhir_nilai_detail',
  {
    id: serial('id').primaryKey(),
    pengujiId: integer('penguji_id')
      .notNull()
      .references(() => tugasAkhirPenguji.id, { onDelete: 'cascade' }),
    mahasiswaId: integer('mahasiswa_id')
      .notNull()
      .references(() => mahasiswa.id, { onDelete: 'cascade' }),
    kriteriaId: integer('kriteria_id')
      .notNull()
      .references(() => tugasAkhirRubrikKriteria.id, { onDelete: 'restrict' }),
    nilai: numeric('nilai', { precision: 5, scale: 2 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [unique('ta_nilai_penguji_mhs_kriteria_unq').on(t.pengujiId, t.mahasiswaId, t.kriteriaId)],
);

export const tugasAkhirRelations = relations(tugasAkhir, ({ one, many }) => ({
  programStudi: one(programStudi, {
    fields: [tugasAkhir.programStudiId],
    references: [programStudi.id],
  }),
  periode: one(periodeAkademik, {
    fields: [tugasAkhir.periodeId],
    references: [periodeAkademik.id],
  }),
  createdBy: one(users, {
    fields: [tugasAkhir.createdById],
    references: [users.id],
  }),
  disetujuiOleh: one(users, {
    fields: [tugasAkhir.disetujuiOlehId],
    references: [users.id],
  }),
  anggota: many(tugasAkhirAnggota),
  pembimbing: many(tugasAkhirPembimbing),
  logbook: many(tugasAkhirLogbook),
  sidang: many(tugasAkhirSidang),
  statusLog: many(tugasAkhirStatusLog),
}));

export const tugasAkhirAnggotaRelations = relations(tugasAkhirAnggota, ({ one }) => ({
  tugasAkhir: one(tugasAkhir, {
    fields: [tugasAkhirAnggota.tugasAkhirId],
    references: [tugasAkhir.id],
  }),
  mahasiswa: one(mahasiswa, {
    fields: [tugasAkhirAnggota.mahasiswaId],
    references: [mahasiswa.id],
  }),
}));

export const tugasAkhirPembimbingRelations = relations(tugasAkhirPembimbing, ({ one }) => ({
  tugasAkhir: one(tugasAkhir, {
    fields: [tugasAkhirPembimbing.tugasAkhirId],
    references: [tugasAkhir.id],
  }),
  dosen: one(dosen, {
    fields: [tugasAkhirPembimbing.dosenId],
    references: [dosen.id],
  }),
}));

export const tugasAkhirStatusLogRelations = relations(tugasAkhirStatusLog, ({ one }) => ({
  tugasAkhir: one(tugasAkhir, {
    fields: [tugasAkhirStatusLog.tugasAkhirId],
    references: [tugasAkhir.id],
  }),
  oleh: one(users, {
    fields: [tugasAkhirStatusLog.olehUserId],
    references: [users.id],
  }),
}));

export const tugasAkhirLogbookRelations = relations(tugasAkhirLogbook, ({ one }) => ({
  tugasAkhir: one(tugasAkhir, {
    fields: [tugasAkhirLogbook.tugasAkhirId],
    references: [tugasAkhir.id],
  }),
  mahasiswa: one(mahasiswa, {
    fields: [tugasAkhirLogbook.mahasiswaId],
    references: [mahasiswa.id],
  }),
  dosen: one(dosen, {
    fields: [tugasAkhirLogbook.dosenId],
    references: [dosen.id],
  }),
}));

export const tugasAkhirSidangRelations = relations(tugasAkhirSidang, ({ one, many }) => ({
  tugasAkhir: one(tugasAkhir, {
    fields: [tugasAkhirSidang.tugasAkhirId],
    references: [tugasAkhir.id],
  }),
  periode: one(periodeAkademik, {
    fields: [tugasAkhirSidang.periodeId],
    references: [periodeAkademik.id],
  }),
  penguji: many(tugasAkhirPenguji),
}));

export const tugasAkhirPengujiRelations = relations(tugasAkhirPenguji, ({ one, many }) => ({
  sidang: one(tugasAkhirSidang, {
    fields: [tugasAkhirPenguji.sidangId],
    references: [tugasAkhirSidang.id],
  }),
  dosen: one(dosen, {
    fields: [tugasAkhirPenguji.dosenId],
    references: [dosen.id],
  }),
  nilaiDetail: many(tugasAkhirNilaiDetail),
}));

export const tugasAkhirNilaiDetailRelations = relations(tugasAkhirNilaiDetail, ({ one }) => ({
  penguji: one(tugasAkhirPenguji, {
    fields: [tugasAkhirNilaiDetail.pengujiId],
    references: [tugasAkhirPenguji.id],
  }),
  mahasiswa: one(mahasiswa, {
    fields: [tugasAkhirNilaiDetail.mahasiswaId],
    references: [mahasiswa.id],
  }),
  kriteria: one(tugasAkhirRubrikKriteria, {
    fields: [tugasAkhirNilaiDetail.kriteriaId],
    references: [tugasAkhirRubrikKriteria.id],
  }),
}));

// ────────────────────────────────────────────────────────────────────────────
// PAYMENT MASTER DATA: REKENING, PROVIDER CONFIG, JENIS TRANSAKSI, MUTASI
// ────────────────────────────────────────────────────────────────────────────

export const paymentKategoriEnum = pgEnum('payment_kategori', ['ukt', 'pmb_pendaftaran', 'pmb_daftar_ulang']);
export const paymentProviderTypeEnum = pgEnum('payment_provider_type', [
  'kopra_h2h',
  'snap',
  'midtrans',
  'statement_import',
  'mock',
]);

export const paymentProviderConfig = pgTable(
  'payment_provider_config',
  {
    id: serial('id').primaryKey(),
    provider: paymentProviderTypeEnum('provider').notNull(),
    baseUrl: varchar('base_url', { length: 255 }),
    clientId: varchar('client_id', { length: 150 }),
    configJson: jsonb('config_json').$type<Record<string, unknown>>().default({}).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    providerUniqueIdx: uniqueIndex('payment_provider_config_provider_uidx').on(t.provider),
  }),
);

export const rekeningPembayaran = pgTable(
  'rekening_pembayaran',
  {
    id: serial('id').primaryKey(),
    kategori: paymentKategoriEnum('kategori').notNull(),
    namaRekening: varchar('nama_rekening', { length: 150 }).notNull(),
    nomorRekening: varchar('nomor_rekening', { length: 50 }).notNull(),
    bank: varchar('bank', { length: 100 }).notNull(),
    merchantId: varchar('merchant_id', { length: 100 }),
    vaPrefix: varchar('va_prefix', { length: 30 }),
    providerId: integer('provider_id').references(() => paymentProviderConfig.id, { onDelete: 'set null' }),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    kategoriUniqueIdx: uniqueIndex('rekening_pembayaran_kategori_uidx').on(t.kategori),
    activeIdx: index('rekening_pembayaran_active_idx').on(t.isActive),
  }),
);

export const paymentProviderConfigRelations = relations(paymentProviderConfig, ({ many }) => ({
  rekening: many(rekeningPembayaran),
}));

export const rekeningPembayaranRelations = relations(rekeningPembayaran, ({ one }) => ({
  providerConfig: one(paymentProviderConfig, {
    fields: [rekeningPembayaran.providerId],
    references: [paymentProviderConfig.id],
  }),
}));

export const jenisTransaksi = pgTable(
  'jenis_transaksi',
  {
    id: serial('id').primaryKey(),
    kode: varchar('kode', { length: 30 }).notNull(),
    nama: varchar('nama', { length: 100 }).notNull(),
    refType: varchar('ref_type', { length: 20 }).default('none').notNull(), // 'tagihan' | 'application' | 'mahasiswa' | 'none'
    kelompok: varchar('kelompok', { length: 20 }).default('lainnya').notNull(), // 'ukt' | 'pmb' | 'lainnya'
    isSystem: boolean('is_system').default(false).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    kodeUniqueIdx: uniqueIndex('jenis_transaksi_kode_uidx').on(t.kode),
    refTypeIdx: index('jenis_transaksi_ref_type_idx').on(t.refType),
    kelompokIdx: index('jenis_transaksi_kelompok_idx').on(t.kelompok),
  }),
);

// UNIFIED ONLINE & MANUAL PAYMENT ORDERS (UKT & PMB)
export const paymentOrders = pgTable('payment_orders', {
  id: serial('id').primaryKey(),
  orderId: varchar('order_id', { length: 60 }).notNull().unique(),
  kategori: varchar('kategori', { length: 30 }).notNull(), // 'ukt', 'pmb_pendaftaran', 'pmb_daftar_ulang'
  tagihanId: integer('tagihan_id').references(() => tagihan.id, { onDelete: 'cascade' }),
  terminKe: integer('termin_ke'),
  applicationId: integer('application_id').references(() => applications.id, { onDelete: 'cascade' }),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  mahasiswaId: integer('mahasiswa_id').references(() => mahasiswa.id, { onDelete: 'set null' }),
  nominal: integer('nominal').notNull(),
  metodePembayaran: varchar('metode_pembayaran', { length: 30 }).notNull(), // 'qris', 'va', 'transfer_manual', 'kasir'
  channelKode: varchar('channel_kode', { length: 50 }), // 'gopay', 'bca', 'bni', 'bri', 'mandiri', 'manual'
  status: varchar('status', { length: 30 }).default('pending').notNull(), // 'pending', 'paid', 'expired', 'failed', 'rejected'
  qrString: text('qr_string'),
  vaNumber: varchar('va_number', { length: 60 }),
  buktiBayarUrl: text('bukti_bayar_url'),
  catatanPembayar: text('catatan_pembayar'),
  verifiedBy: integer('verified_by').references(() => users.id, { onDelete: 'set null' }),
  verifiedAt: timestamp('verified_at'),
  catatanVerifikasi: text('catatan_verifikasi'),
  gatewayRef: varchar('gateway_ref', { length: 100 }),
  provider: paymentProviderTypeEnum('provider'),
  rekeningId: integer('rekening_id').references(() => rekeningPembayaran.id, { onDelete: 'set null' }),
  externalRef: varchar('external_ref', { length: 150 }),
  paidAt: timestamp('paid_at'),
  expiredAt: timestamp('expired_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const paymentOrdersRelations = relations(paymentOrders, ({ one }) => ({
  tagihan: one(tagihan, {
    fields: [paymentOrders.tagihanId],
    references: [tagihan.id],
  }),
  application: one(applications, {
    fields: [paymentOrders.applicationId],
    references: [applications.id],
  }),
  mahasiswa: one(mahasiswa, {
    fields: [paymentOrders.mahasiswaId],
    references: [mahasiswa.id],
  }),
  user: one(users, {
    fields: [paymentOrders.userId],
    references: [users.id],
  }),
  verifier: one(users, {
    fields: [paymentOrders.verifiedBy],
    references: [users.id],
  }),
  rekening: one(rekeningPembayaran, {
    fields: [paymentOrders.rekeningId],
    references: [rekeningPembayaran.id],
  }),
}));

export const paymentStatementImports = pgTable('payment_statement_imports', {
  id: serial('id').primaryKey(),
  rekeningId: integer('rekening_id').references(() => rekeningPembayaran.id, { onDelete: 'set null' }),
  fileName: varchar('file_name', { length: 255 }),
  totalRows: integer('total_rows').default(0).notNull(),
  matchedCount: integer('matched_count').default(0).notNull(),
  unmatchedCount: integer('unmatched_count').default(0).notNull(),
  mismatchCount: integer('mismatch_count').default(0).notNull(),
  errorCount: integer('error_count').default(0).notNull(),
  importedBy: integer('imported_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const paymentStatementRows = pgTable(
  'payment_statement_rows',
  {
    id: serial('id').primaryKey(),
    importId: integer('import_id')
      .notNull()
      .references(() => paymentStatementImports.id, { onDelete: 'cascade' }),
    rowNumber: integer('row_number').notNull(),
    tanggal: varchar('tanggal', { length: 20 }),
    vaNumber: varchar('va_number', { length: 100 }),
    nominal: integer('nominal'),
    direction: varchar('direction', { length: 20 }),
    rawStatus: varchar('raw_status', { length: 50 }),
    berita: text('berita'),
    classification: varchar('classification', { length: 20 }).notNull(), // matched | unmatched | mismatch | error
    message: text('message'),
    matchedOrderId: integer('matched_order_id').references(() => paymentOrders.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    importIdx: index('payment_statement_rows_import_idx').on(t.importId),
    classificationIdx: index('payment_statement_rows_classification_idx').on(t.classification),
  }),
);

export const paymentStatementRowsRelations = relations(paymentStatementRows, ({ one }) => ({
  import: one(paymentStatementImports, {
    fields: [paymentStatementRows.importId],
    references: [paymentStatementImports.id],
  }),
  matchedOrder: one(paymentOrders, {
    fields: [paymentStatementRows.matchedOrderId],
    references: [paymentOrders.id],
  }),
}));

export const paymentStatementImportsRelations = relations(paymentStatementImports, ({ one, many }) => ({
  rekening: one(rekeningPembayaran, {
    fields: [paymentStatementImports.rekeningId],
    references: [rekeningPembayaran.id],
  }),
  importer: one(users, {
    fields: [paymentStatementImports.importedBy],
    references: [users.id],
  }),
  rows: many(paymentStatementRows),
}));

// ────────────────────────────────────────────────────────────────────────────
// STATIC VA ALLOCATIONS, CALLBACK LOG & DAILY RECONCILIATION
// ────────────────────────────────────────────────────────────────────────────

export const paymentVaAllocations = pgTable(
  'payment_va_allocations',
  {
    id: serial('id').primaryKey(),
    vaNumber: varchar('va_number', { length: 64 }).notNull(),
    mahasiswaId: integer('mahasiswa_id').references(() => mahasiswa.id, { onDelete: 'set null' }),
    applicationId: integer('application_id').references(() => applications.id, { onDelete: 'set null' }),
    kategori: paymentKategoriEnum('kategori').notNull(),
    rekeningId: integer('rekening_id').references(() => rekeningPembayaran.id, { onDelete: 'set null' }),
    status: varchar('status', { length: 20 }).default('active').notNull(), // active | released
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    vaUniqueIdx: uniqueIndex('payment_va_allocations_va_number_uidx').on(t.vaNumber),
    mahasiswaIdx: index('payment_va_allocations_mahasiswa_idx').on(t.mahasiswaId),
    applicationIdx: index('payment_va_allocations_application_idx').on(t.applicationId),
    statusIdx: index('payment_va_allocations_status_idx').on(t.status),
    rekeningIdx: index('payment_va_allocations_rekening_idx').on(t.rekeningId),
  }),
);

export const paymentVaAllocationsRelations = relations(paymentVaAllocations, ({ one }) => ({
  mahasiswa: one(mahasiswa, {
    fields: [paymentVaAllocations.mahasiswaId],
    references: [mahasiswa.id],
  }),
  application: one(applications, {
    fields: [paymentVaAllocations.applicationId],
    references: [applications.id],
  }),
  rekening: one(rekeningPembayaran, {
    fields: [paymentVaAllocations.rekeningId],
    references: [rekeningPembayaran.id],
  }),
}));

export const paymentCallbacks = pgTable(
  'payment_callbacks',
  {
    id: serial('id').primaryKey(),
    idempotencyKey: varchar('idempotency_key', { length: 150 }).notNull(),
    provider: paymentProviderTypeEnum('provider'),
    orderId: varchar('order_id', { length: 60 }),
    vaNumber: varchar('va_number', { length: 64 }),
    nominal: integer('nominal'),
    status: varchar('status', { length: 20 }).default('received').notNull(), // received | processed | unmatched | mismatch | failed
    rawPayload: jsonb('raw_payload').$type<Record<string, unknown>>().default({}).notNull(),
    signatureValid: boolean('signature_valid').default(false).notNull(),
    errorMessage: text('error_message'),
    processedAt: timestamp('processed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    idempotencyKeyIdx: uniqueIndex('payment_callbacks_idempotency_key_uidx').on(t.idempotencyKey),
    orderIdx: index('payment_callbacks_order_idx').on(t.orderId),
    vaNumberIdx: index('payment_callbacks_va_number_idx').on(t.vaNumber),
    statusIdx: index('payment_callbacks_status_idx').on(t.status),
  }),
);

export const paymentReconciliations = pgTable(
  'payment_reconciliations',
  {
    id: serial('id').primaryKey(),
    rekeningId: integer('rekening_id').references(() => rekeningPembayaran.id, { onDelete: 'set null' }),
    tanggal: date('tanggal', { mode: 'string' }).notNull(),
    saldoAwal: integer('saldo_awal').default(0).notNull(),
    totalMasuk: integer('total_masuk').default(0).notNull(),
    totalKeluar: integer('total_keluar').default(0).notNull(),
    totalSistem: integer('total_sistem').default(0).notNull(),
    selisih: integer('selisih').default(0).notNull(),
    matchedCount: integer('matched_count').default(0).notNull(),
    unmatchedCount: integer('unmatched_count').default(0).notNull(),
    mismatchCount: integer('mismatch_count').default(0).notNull(),
    status: varchar('status', { length: 20 }).default('unmatched').notNull(), // matched | unmatched | mismatch
    catatan: text('catatan'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    rekeningTanggalIdx: uniqueIndex('payment_reconciliations_rekening_tanggal_uidx').on(t.rekeningId, t.tanggal),
    tanggalIdx: index('payment_reconciliations_tanggal_idx').on(t.tanggal),
    statusIdx: index('payment_reconciliations_status_idx').on(t.status),
  }),
);

export const paymentReconciliationsRelations = relations(paymentReconciliations, ({ one }) => ({
  rekening: one(rekeningPembayaran, {
    fields: [paymentReconciliations.rekeningId],
    references: [rekeningPembayaran.id],
  }),
}));
