import { useNavigate } from '@solidjs/router';
import { createResource, createSignal, Show } from 'solid-js';
import { MainLayout } from '../components/MainLayout';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { PekerjaanSuggestionInput } from '../components/ui/PekerjaanSuggestionInput';
import { SekolahSuggestionInput } from '../components/ui/SekolahSuggestionInput';
import { WilayahSuggestionInput } from '../components/ui/WilayahSuggestionInput';
import { useToast } from '../contexts/ToastContext';
import { admisiController } from '../controllers/admisiController';

export default function AdmisiBiodata() {
  const navigate = useNavigate();
  const toast = useToast();

  const [profile, { refetch }] = createResource(() => admisiController.getProfile().then((r) => r.data));

  const [form, setForm] = createSignal<Record<string, string>>({});
  const [saving, setSaving] = createSignal(false);

  const getValue = (field: string): string => {
    if (field in form()) return form()[field] || '';
    const p = profile();
    if (p && field in p && p[field] !== null && p[field] !== undefined) {
      return String(p[field]);
    }
    return '';
  };

  const handleChange = (field: string, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    setSaving(true);
    try {
      const merged: Record<string, unknown> = { ...(profile() || {}), ...form() };
      delete merged.id;
      delete merged.userId;
      delete merged.createdAt;
      delete merged.updatedAt;

      // Clean empty string or undefined to null for clean database storage
      for (const key of Object.keys(merged)) {
        if (merged[key] === '' || merged[key] === undefined) {
          merged[key] = null;
        }
      }

      await admisiController.updateProfile(merged);
      toast.showToast(
        'Biodata berhasil disimpan! Data ini akan otomatis digunakan saat mendaftar sesi PMB.',
        'success',
      );
      refetch();
    } catch (err: unknown) {
      toast.showToast((err as Error).message || 'Gagal menyimpan biodata', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <MainLayout>
      <div class="p-4 md:p-6 max-w-4xl mx-auto space-y-6">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 class="text-2xl font-bold tracking-tight text-ink dark:text-white">Formulir Biodata Calon Mahasiswa</h1>
            <p class="text-sm text-secondary-500 mt-1">
              Lengkapi biodata Anda kapan saja. Data ini tersimpan di profil Anda dan otomatis digunakan di setiap
              sesi/jalur PMB tanpa perlu mengisi ulang.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => navigate('/admisi/pendaftaran/baru')}
            class="rounded-full"
          >
            + Pilih Sesi & Daftar ➔
          </Button>
        </div>

        {/* Info Banner */}
        <div class="bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/50 rounded-2xl p-4 flex items-start gap-3">
          <span class="text-xl">💡</span>
          <div class="text-xs text-blue-800 dark:text-blue-300 space-y-1">
            <p class="font-semibold">Bisa Diisi Sebelum Sesi PMB Dibuka & Digunakan Berulang Kali</p>
            <p>
              Meskipun jadwal pendaftaran jalur yang Anda tuju belum dibuka, Anda dapat mengisi dan menyimpan formulir
              ini terlebih dahulu. Saat sesi dibuka, cukup pilih program studi dan unggah berkas persyaratan.
            </p>
          </div>
        </div>

        <Show when={profile.loading}>
          <div class="text-center py-12 text-sm text-secondary-400">Memuat data biodata...</div>
        </Show>

        <Show when={!profile.loading}>
          <form onSubmit={handleSubmit} class="space-y-6">
            {/* Seksi 1: Identitas Pribadi */}
            <div class="bg-white dark:bg-secondary-800/40 border border-secondary-200 dark:border-secondary-700 rounded-2xl p-6 space-y-4 shadow-sm">
              <h2 class="text-base font-bold text-ink dark:text-white border-b border-secondary-100 dark:border-secondary-700 pb-2">
                1. Identitas Pribadi
              </h2>
              <div class="grid md:grid-cols-2 gap-4">
                <Input
                  label="NIK / No. KTP (16 digit) *"
                  maxLength={16}
                  required
                  value={getValue('nik')}
                  onInput={(e) => handleChange('nik', e.currentTarget.value)}
                />
                <Input
                  label="Nama Lengkap (Sesuai Ijazah/KTP) *"
                  required
                  value={getValue('namaLengkap')}
                  onInput={(e) => handleChange('namaLengkap', e.currentTarget.value)}
                />
                <WilayahSuggestionInput
                  label="Tempat Lahir *"
                  type="kabupaten"
                  required
                  placeholder="Ketik/Pilih Kabupaten atau Kota Kelahiran"
                  value={getValue('tempatLahir')}
                  onInput={(val) => handleChange('tempatLahir', val)}
                />
                <Input
                  label="Tanggal Lahir *"
                  type="date"
                  required
                  value={getValue('tanggalLahir')}
                  onInput={(e) => handleChange('tanggalLahir', e.currentTarget.value)}
                />
                <div>
                  <label class="text-xs font-semibold text-secondary-600 dark:text-secondary-400 block mb-1.5 uppercase tracking-wider">
                    Jenis Kelamin *
                  </label>
                  <select
                    required
                    value={getValue('jenisKelamin')}
                    onChange={(e) => handleChange('jenisKelamin', e.currentTarget.value)}
                    class="w-full px-3.5 py-2.5 border border-secondary-300 dark:border-secondary-600 rounded-xl bg-white dark:bg-secondary-800 text-sm"
                  >
                    <option value="">-- Pilih Jenis Kelamin --</option>
                    <option value="L">Laki-laki</option>
                    <option value="P">Perempuan</option>
                  </select>
                </div>
                <div>
                  <label class="text-xs font-semibold text-secondary-600 dark:text-secondary-400 block mb-1.5 uppercase tracking-wider">
                    Ukuran Jas Almamater
                  </label>
                  <select
                    value={getValue('ukuranJas')}
                    onChange={(e) => handleChange('ukuranJas', e.currentTarget.value)}
                    class="w-full px-3.5 py-2.5 border border-secondary-300 dark:border-secondary-600 rounded-xl bg-white dark:bg-secondary-800 text-sm"
                  >
                    <option value="">-- Pilih Ukuran --</option>
                    <option value="S">S</option>
                    <option value="M">M</option>
                    <option value="L">L</option>
                    <option value="XL">XL</option>
                    <option value="XXL">XXL</option>
                    <option value="XXXL">XXXL</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Seksi 2: Alamat & Kontak */}
            <div class="bg-white dark:bg-secondary-800/40 border border-secondary-200 dark:border-secondary-700 rounded-2xl p-6 space-y-4 shadow-sm">
              <h2 class="text-base font-bold text-ink dark:text-white border-b border-secondary-100 dark:border-secondary-700 pb-2">
                2. Alamat Domisili & Kontak
              </h2>
              <div class="grid md:grid-cols-2 gap-4">
                <Input
                  label="No. Handphone / WhatsApp Aktif *"
                  required
                  value={getValue('noHp')}
                  onInput={(e) => handleChange('noHp', e.currentTarget.value)}
                />
                <Input
                  label="Telepon Rumah / Alternatif"
                  value={getValue('telepon')}
                  onInput={(e) => handleChange('telepon', e.currentTarget.value)}
                />
              </div>
              <Input
                label="Alamat Lengkap (Jalan / Dusun / Perumahan)"
                value={getValue('alamat1') || getValue('jalan')}
                onInput={(e) => {
                  handleChange('alamat1', e.currentTarget.value);
                  handleChange('jalan', e.currentTarget.value);
                }}
              />
              <div class="grid md:grid-cols-3 gap-4">
                <WilayahSuggestionInput
                  label="Kabupaten / Kota *"
                  type="kabupaten"
                  required
                  placeholder="Ketik/Pilih Kab atau Kota"
                  value={getValue('kota')}
                  onInput={(val) => {
                    handleChange('kota', val);
                  }}
                />
                <WilayahSuggestionInput
                  label="Kecamatan *"
                  type="kecamatan"
                  required
                  placeholder={getValue('kota') ? 'Ketik/Pilih Kecamatan' : 'Pilih Kab/Kota dahulu'}
                  kabupaten={getValue('kota')}
                  value={getValue('kecamatan')}
                  onInput={(val) => {
                    handleChange('kecamatan', val);
                  }}
                />
                <WilayahSuggestionInput
                  label="Kelurahan / Desa *"
                  type="kelurahan"
                  required
                  placeholder={getValue('kecamatan') ? 'Ketik/Pilih Kelurahan/Desa' : 'Pilih Kecamatan dahulu'}
                  kabupaten={getValue('kota')}
                  kecamatan={getValue('kecamatan')}
                  value={getValue('kelurahan')}
                  onInput={(val) => {
                    handleChange('kelurahan', val);
                  }}
                  onSelectOption={(item) => {
                    if (item.postalCode) {
                      handleChange('kodePos', item.postalCode);
                    }
                  }}
                />
              </div>
              <div class="grid md:grid-cols-3 gap-4">
                <Input label="RT" value={getValue('rt')} onInput={(e) => handleChange('rt', e.currentTarget.value)} />
                <Input label="RW" value={getValue('rw')} onInput={(e) => handleChange('rw', e.currentTarget.value)} />
                <Input
                  label="Kode Pos"
                  value={getValue('kodePos')}
                  onInput={(e) => handleChange('kodePos', e.currentTarget.value)}
                />
              </div>
            </div>

            {/* Seksi 3: Pendidikan Asal (SMTA) */}
            <div class="bg-white dark:bg-secondary-800/40 border border-secondary-200 dark:border-secondary-700 rounded-2xl p-6 space-y-4 shadow-sm">
              <h2 class="text-base font-bold text-ink dark:text-white border-b border-secondary-100 dark:border-secondary-700 pb-2">
                3. Pendidikan Asal (SMTA)
              </h2>
              <div class="grid md:grid-cols-2 gap-4">
                <div class="space-y-1">
                  <div class="flex items-center justify-between">
                    <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 uppercase tracking-wider">
                      NISN (10 digit)
                    </label>
                    <a
                      href="https://nisn.data.kemdikbud.go.id/"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="text-[11px] font-medium text-primary hover:underline"
                    >
                      Cek NISN di Kemendikbud ↗
                    </a>
                  </div>
                  <Input
                    placeholder="Contoh: 0071234567"
                    maxLength={10}
                    value={getValue('nisn')}
                    onInput={(e) => {
                      const numeric = e.currentTarget.value.replace(/\D/g, '');
                      handleChange('nisn', numeric);
                    }}
                  />
                  <Show when={getValue('tanggalLahir')}>
                    {(() => {
                      const year = getValue('tanggalLahir').split('-')[0];
                      const prefix = year ? year.slice(-3) : '';
                      const currentNisn = getValue('nisn');
                      const isValidLength = currentNisn.length === 10;
                      const matchesYear = prefix && currentNisn.startsWith(prefix);
                      return (
                        <div class="text-[11px] text-secondary-500 flex items-center justify-between pt-0.5">
                          <span>
                            Lahir {year}: NISN resmi umumnya diawali{' '}
                            <button
                              type="button"
                              onClick={() => {
                                if (!currentNisn || currentNisn.length < 3) {
                                  handleChange('nisn', prefix);
                                }
                              }}
                              class="font-mono font-semibold text-primary hover:underline cursor-pointer"
                            >
                              {prefix}
                            </button>
                          </span>
                          <span class={isValidLength ? 'text-emerald-600 font-medium' : 'text-secondary-400'}>
                            {currentNisn.length}/10 digit
                            {matchesYear ? ' (Sesuai tahun lahir)' : ''}
                          </span>
                        </div>
                      );
                    })()}
                  </Show>
                </div>

                <SekolahSuggestionInput
                  label="Nama Sekolah Asal (SMA/SMK/MA) *"
                  required
                  placeholder="Ketik nama sekolah asal atau NPSN..."
                  value={getValue('asalSekolah')}
                  npsnValue={getValue('npsn')}
                  onInput={(val) => handleChange('asalSekolah', val)}
                  onSelectSchool={(school) => {
                    handleChange('asalSekolah', school.nama);
                    if (school.npsn) handleChange('npsn', school.npsn);
                    if (school.bentuk) {
                      const b = school.bentuk.toUpperCase();
                      if (b.includes('SMK')) handleChange('jenisSmta', 'SMK');
                      else if (b.includes('MA')) handleChange('jenisSmta', 'MA');
                      else if (b.includes('SMA')) handleChange('jenisSmta', 'SMA');
                    }
                    if (school.kabupatenKota) handleChange('kotaSmta', school.kabupatenKota);
                    if (school.provinsi) handleChange('propinsiSmta', school.provinsi);
                  }}
                />
                <div>
                  <label class="text-xs font-semibold text-secondary-600 dark:text-secondary-400 block mb-1.5 uppercase tracking-wider">
                    Jenis SMTA
                  </label>
                  <select
                    value={getValue('jenisSmta')}
                    onChange={(e) => handleChange('jenisSmta', e.currentTarget.value)}
                    class="w-full px-3.5 py-2.5 border border-secondary-300 dark:border-secondary-600 rounded-xl bg-white dark:bg-secondary-800 text-sm"
                  >
                    <option value="">-- Pilih Jenis --</option>
                    <option value="SMA">SMA</option>
                    <option value="SMK">SMK</option>
                    <option value="MA">MA</option>
                    <option value="Paket C">Paket C / Lainnya</option>
                  </select>
                </div>
                <Input
                  label="Jurusan Sekolah (IPA / IPS / Teknik / dll)"
                  value={getValue('jurusanSekolah')}
                  onInput={(e) => handleChange('jurusanSekolah', e.currentTarget.value)}
                />
                <WilayahSuggestionInput
                  label="Kabupaten/Kota Sekolah Asal"
                  placeholder="Ketik nama kab/kota sekolah..."
                  type="kabupaten"
                  value={getValue('kotaSmta')}
                  onInput={(val) => handleChange('kotaSmta', val)}
                  onSelectOption={(item) => {
                    if (item.provinceName && !getValue('propinsiSmta')) {
                      handleChange('propinsiSmta', item.provinceName);
                    }
                  }}
                />
                <WilayahSuggestionInput
                  label="Provinsi Sekolah Asal"
                  placeholder="Ketik nama provinsi sekolah..."
                  type="provinsi"
                  value={getValue('propinsiSmta')}
                  onInput={(val) => handleChange('propinsiSmta', val)}
                />
                <Input
                  label="Tahun Lulus (Contoh: 2026)"
                  maxLength={4}
                  value={getValue('tahunLulus')}
                  onInput={(e) => handleChange('tahunLulus', e.currentTarget.value)}
                />
              </div>
            </div>

            {/* Seksi 4: Data Orang Tua / Wali */}
            <div class="bg-white dark:bg-secondary-800/40 border border-secondary-200 dark:border-secondary-700 rounded-2xl p-6 space-y-4 shadow-sm">
              <h2 class="text-base font-bold text-ink dark:text-white border-b border-secondary-100 dark:border-secondary-700 pb-2">
                4. Data Orang Tua & Pembiayaan
              </h2>
              <div class="grid md:grid-cols-2 gap-4">
                <Input
                  label="Nama Ibu Kandung *"
                  required
                  value={getValue('namaIbuKandung') || getValue('namaIbu')}
                  onInput={(e) => {
                    handleChange('namaIbuKandung', e.currentTarget.value);
                    handleChange('namaIbu', e.currentTarget.value);
                  }}
                />
                <Input
                  label="NIK Ibu"
                  maxLength={16}
                  value={getValue('nikIbu')}
                  onInput={(e) => handleChange('nikIbu', e.currentTarget.value)}
                />
                <PekerjaanSuggestionInput
                  label="Pekerjaan Ibu"
                  placeholder="Pilih atau ketik pekerjaan ibu..."
                  value={getValue('pekerjaanIbu')}
                  onInput={(val) => handleChange('pekerjaanIbu', val)}
                  onSelect={(val) => {
                    if (val === 'Tidak Bekerja / Wafat' && !getValue('penghasilanIbu')) {
                      handleChange('penghasilanIbu', 'Tidak Berpenghasilan / Wafat');
                    }
                  }}
                />
                <div>
                  <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1.5 uppercase tracking-wider">
                    Penghasilan Ibu
                  </label>
                  <select
                    value={getValue('penghasilanIbu')}
                    onChange={(e) => handleChange('penghasilanIbu', e.currentTarget.value)}
                    class="w-full px-3.5 py-2.5 border border-secondary-300 dark:border-secondary-600 rounded-xl bg-white dark:bg-secondary-800 text-sm"
                  >
                    <option value="">-- Pilih Rentang Penghasilan --</option>
                    <option value="< Rp 1.000.000">&lt; Rp 1.000.000</option>
                    <option value="Rp 1.000.000 - Rp 2.500.000">Rp 1.000.000 - Rp 2.500.000</option>
                    <option value="Rp 2.500.000 - Rp 5.000.000">Rp 2.500.000 - Rp 5.000.000</option>
                    <option value="Rp 5.000.000 - Rp 10.000.000">Rp 5.000.000 - Rp 10.000.000</option>
                    <option value="Rp 10.000.000 - Rp 20.000.000">Rp 10.000.000 - Rp 20.000.000</option>
                    <option value="> Rp 20.000.000">&gt; Rp 20.000.000</option>
                    <option value="Tidak Berpenghasilan / Wafat">Tidak Berpenghasilan / Wafat</option>
                  </select>
                </div>

                <Input
                  label="Nama Ayah"
                  value={getValue('namaAyah')}
                  onInput={(e) => handleChange('namaAyah', e.currentTarget.value)}
                />
                <Input
                  label="NIK Ayah"
                  maxLength={16}
                  value={getValue('nikAyah')}
                  onInput={(e) => handleChange('nikAyah', e.currentTarget.value)}
                />
                <PekerjaanSuggestionInput
                  label="Pekerjaan Ayah"
                  placeholder="Pilih atau ketik pekerjaan ayah..."
                  value={getValue('pekerjaanAyah')}
                  onInput={(val) => handleChange('pekerjaanAyah', val)}
                  onSelect={(val) => {
                    if (val === 'Tidak Bekerja / Wafat' && !getValue('penghasilanAyah')) {
                      handleChange('penghasilanAyah', 'Tidak Berpenghasilan / Wafat');
                    }
                  }}
                />
                <div>
                  <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1.5 uppercase tracking-wider">
                    Penghasilan Ayah
                  </label>
                  <select
                    value={getValue('penghasilanAyah')}
                    onChange={(e) => handleChange('penghasilanAyah', e.currentTarget.value)}
                    class="w-full px-3.5 py-2.5 border border-secondary-300 dark:border-secondary-600 rounded-xl bg-white dark:bg-secondary-800 text-sm"
                  >
                    <option value="">-- Pilih Rentang Penghasilan --</option>
                    <option value="< Rp 1.000.000">&lt; Rp 1.000.000</option>
                    <option value="Rp 1.000.000 - Rp 2.500.000">Rp 1.000.000 - Rp 2.500.000</option>
                    <option value="Rp 2.500.000 - Rp 5.000.000">Rp 2.500.000 - Rp 5.000.000</option>
                    <option value="Rp 5.000.000 - Rp 10.000.000">Rp 5.000.000 - Rp 10.000.000</option>
                    <option value="Rp 10.000.000 - Rp 20.000.000">Rp 10.000.000 - Rp 20.000.000</option>
                    <option value="> Rp 20.000.000">&gt; Rp 20.000.000</option>
                    <option value="Tidak Berpenghasilan / Wafat">Tidak Berpenghasilan / Wafat</option>
                  </select>
                </div>
              </div>

              <div class="grid md:grid-cols-2 gap-4 pt-2 border-t border-secondary-100 dark:border-secondary-700/60">
                <Input
                  label="No. Telepon Orang Tua"
                  value={getValue('noTelpOrtu')}
                  onInput={(e) => handleChange('noTelpOrtu', e.currentTarget.value)}
                />
                <div class="space-y-1">
                  <div class="flex items-center justify-between">
                    <label class="block text-xs font-semibold text-secondary-700 dark:text-secondary-300 uppercase tracking-wider">
                      Kota Tempat Tinggal Orang Tua
                    </label>
                    <Show when={getValue('kota')}>
                      <button
                        type="button"
                        onClick={() => handleChange('kotaOrtu', getValue('kota'))}
                        class="text-[11px] font-medium text-primary hover:underline cursor-pointer"
                      >
                        Sama dengan Kota Domisili
                      </button>
                    </Show>
                  </div>
                  <WilayahSuggestionInput
                    label=""
                    placeholder="Ketik kab/kota orang tua..."
                    type="kabupaten"
                    value={getValue('kotaOrtu')}
                    onInput={(val) => handleChange('kotaOrtu', val)}
                  />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1.5 uppercase tracking-wider">
                    Sumber Dana Kuliah
                  </label>
                  <select
                    value={getValue('sumberDana')}
                    onChange={(e) => handleChange('sumberDana', e.currentTarget.value)}
                    class="w-full px-3.5 py-2.5 border border-secondary-300 dark:border-secondary-600 rounded-xl bg-white dark:bg-secondary-800 text-sm"
                  >
                    <option value="">-- Pilih Sumber Dana --</option>
                    <option value="Orang Tua / Wali">Orang Tua / Wali</option>
                    <option value="Biaya Sendiri / Mandiri">Biaya Sendiri / Mandiri</option>
                    <option value="Beasiswa KIP-Kuliah (Kemendikbud)">Beasiswa KIP-Kuliah (Kemendikbud)</option>
                    <option value="Beasiswa Pemerintah Daerah (Pemkab / Pemprov)">
                      Beasiswa Pemerintah Daerah (Pemkab / Pemprov)
                    </option>
                    <option value="Beasiswa Industri / Perusahaan (PT Vale / Mitra)">
                      Beasiswa Industri / Perusahaan (PT Vale / Mitra)
                    </option>
                    <option value="Beasiswa Lainnya">Beasiswa Lainnya</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1.5 uppercase tracking-wider">
                    Sumber Informasi PMB
                  </label>
                  <select
                    value={getValue('sumberInformasi')}
                    onChange={(e) => handleChange('sumberInformasi', e.currentTarget.value)}
                    class="w-full px-3.5 py-2.5 border border-secondary-300 dark:border-secondary-600 rounded-xl bg-white dark:bg-secondary-800 text-sm"
                  >
                    <option value="">-- Pilih Sumber Informasi --</option>
                    <option value="Website Resmi Politeknik Sorowako">Website Resmi Politeknik Sorowako</option>
                    <option value="Media Sosial (Instagram / Facebook / TikTok / YT)">
                      Media Sosial (Instagram / Facebook / TikTok / YT)
                    </option>
                    <option value="Sosialisasi Tim PMB ke Sekolah / Guru BK">
                      Sosialisasi Tim PMB ke Sekolah / Guru BK
                    </option>
                    <option value="Keluarga / Orang Tua / Kerabat">Keluarga / Orang Tua / Kerabat</option>
                    <option value="Mahasiswa / Alumni Politeknik Sorowako">
                      Mahasiswa / Alumni Politeknik Sorowako
                    </option>
                    <option value="Brosur / Spanduk / Baliho">Brosur / Spanduk / Baliho</option>
                    <option value="Lainnya">Lainnya</option>
                  </select>
                </div>
              </div>
            </div>

            <div class="flex items-center justify-end gap-3 pt-2">
              <Button type="button" variant="secondary" onClick={() => navigate('/admisi/dashboard')}>
                Kembali ke Dashboard
              </Button>
              <Button type="submit" disabled={saving()}>
                {saving() ? 'Menyimpan Biodata...' : '💾 Simpan Biodata Saya'}
              </Button>
            </div>
          </form>
        </Show>
      </div>
    </MainLayout>
  );
}
