import { createResource, createSignal, For, onCleanup, Show } from 'solid-js';
import TabFeeder from '../components/konfigurasi/TabFeeder';
import TabKopSurat from '../components/konfigurasi/TabKopSurat';
import TabPejabatAkademik from '../components/konfigurasi/TabPejabatAkademik';
import { MainLayout } from '../components/MainLayout';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Input } from '../components/ui/Input';
import { Tabs } from '../components/ui/Tabs';
import { type SystemParameter, systemController } from '../controllers/systemController';

const TYPE_LABEL: Record<string, string> = {
  number: 'Angka',
  boolean: 'Ya/Tidak',
  string: 'Teks',
};

const TIMEZONE_OPTIONS: { value: string; label: string }[] = [
  { value: 'Asia/Makassar', label: 'Asia/Makassar (WITA - UTC+8) [Default]' },
  { value: 'Asia/Jakarta', label: 'Asia/Jakarta (WIB - UTC+7)' },
  { value: 'Asia/Jayapura', label: 'Asia/Jayapura (WIT - UTC+9)' },
  { value: 'UTC', label: 'UTC (Universal Coordinated Time)' },
];

const SESSION_PRESETS: { value: number; label: string }[] = [
  { value: 30, label: '30 menit' },
  { value: 60, label: '1 jam' },
  { value: 240, label: '4 jam' },
  { value: 480, label: '8 jam (Default)' },
  { value: 1440, label: '24 jam' },
  { value: 10080, label: '7 hari' },
];

interface ToggleCardProps {
  title: string;
  parameterKey: string;
  description: string;
  enabled: boolean;
  saving: boolean;
  onToggle: (value: string) => void;
  onSave: () => void;
  trueLabel?: string;
  falseLabel?: string;
}

function ToggleCard(props: ToggleCardProps) {
  return (
    <Card>
      <div class="flex items-start justify-between gap-4">
        <div class="flex-1">
          <div class="flex items-center gap-2">
            <span class="text-sm font-semibold text-secondary-800 dark:text-secondary-100">{props.title}</span>
            <Badge variant={props.enabled ? 'success' : 'warning'}>{props.enabled ? 'Aktif' : 'Nonaktif'}</Badge>
          </div>
          <p class="mt-1 text-xs text-secondary-500 dark:text-secondary-400">{props.description}</p>
          <p class="mt-0.5 text-xs text-secondary-400 font-mono">{props.parameterKey}</p>
        </div>

        <div class="flex items-center gap-2 shrink-0">
          <select
            value={props.enabled ? 'true' : 'false'}
            onChange={(e) => props.onToggle(e.currentTarget.value)}
            class="rounded-xl border border-secondary-200 bg-white px-3 py-2.5 text-sm text-secondary-800 dark:bg-secondary-900 dark:border-secondary-700 dark:text-secondary-100"
          >
            <option value="true">{props.trueLabel || 'Ya — Blokir'}</option>
            <option value="false">{props.falseLabel || 'Tidak — Izinkan'}</option>
          </select>
          <Button size="sm" loading={props.saving} onClick={props.onSave}>
            Simpan
          </Button>
        </div>
      </div>
    </Card>
  );
}

/** Tab"Parameter" — isi pengaturan parameter (dulu seluruh isi halaman). */
function TabParameter() {
  const [params, { refetch }] = createResource(() => systemController.getParameters());
  const [edits, setEdits] = createSignal<Record<string, string>>({});
  const [savingKey, setSavingKey] = createSignal<string | null>(null);
  const [notice, setNotice] = createSignal('');

  const valueFor = (p: SystemParameter) => {
    if (p.paramType === 'boolean') {
      return (edits()[p.key] ?? p.value) === 'true' ? 'true' : 'false';
    }
    return edits()[p.key] ?? p.value;
  };

  const setField = (key: string, value: string) => setEdits((prev) => ({ ...prev, [key]: value }));

  const save = async (p: SystemParameter) => {
    setSavingKey(p.key);
    try {
      await systemController.updateParameter(p.key, valueFor(p));
      await refetch();
      setEdits((prev) => {
        const next = { ...prev };
        delete next[p.key];
        return next;
      });
      setNotice(`Parameter ${p.key} berhasil diperbarui.`);
    } catch (e: unknown) {
      setNotice(e instanceof Error ? e.message : `Gagal memperbarui ${p.key}.`);
    } finally {
      setSavingKey(null);
    }
  };

  const hasChanges = (p: SystemParameter) =>
    p.paramType !== 'boolean' && edits()[p.key] !== undefined && edits()[p.key] !== p.value;

  // Dedicated, admin-friendly control for the KRS self-service toggle.
  const krsParam = () => params()?.find((p) => p.key === 'KRS_MANDIRI_ENABLED') ?? null;
  const krsMandiriEnabled = () => (edits().KRS_MANDIRI_ENABLED ?? krsParam()?.value ?? 'true') === 'true';
  const saveKrsMandiri = async () => {
    setSavingKey('KRS_MANDIRI_ENABLED');
    try {
      await systemController.updateParameter('KRS_MANDIRI_ENABLED', krsMandiriEnabled() ? 'true' : 'false');
      await refetch();
      setEdits((prev) => {
        const next = { ...prev };
        delete next.KRS_MANDIRI_ENABLED;
        return next;
      });
      setNotice('Pengaturan KRS mandiri berhasil diperbarui.');
    } catch (e: unknown) {
      setNotice(e instanceof Error ? e.message : 'Gagal memperbarui pengaturan KRS mandiri.');
    } finally {
      setSavingKey(null);
    }
  };

  // Toggle blocking KHS & KRS karena tunggakan (pola sama dengan KRS mandiri).
  const boolValue = (key: string, fallback: string) =>
    (edits()[key] ?? String(params()?.find((p) => p.key === key)?.value ?? fallback)) === 'true';

  const khsBlockEnabled = () => boolValue('BLOCK_KHS_JIKA_TANGGUNGAN', 'true');
  const krsBlockEnabled = () => boolValue('BLOCK_KRS_JIKA_TANGGUNGAN', 'false');
  const allowBayarOverDaily = () => boolValue('IZINKAN_BAYAR_KOMPEN_LEBIH_HARIAN', 'false');
  const registrationEnabled = () => boolValue('REGISTRATION_ENABLED', 'true');
  const loginTurnstileEnabled = () => boolValue('LOGIN_TURNSTILE_ENABLED', 'false');
  const cbtLoginTurnstileEnabled = () => boolValue('CBT_LOGIN_TURNSTILE_ENABLED', 'false');
  const spNotifAdminEnabled = () => boolValue('SP_NOTIF_ADMIN_ENABLED', 'true');

  const saveBoolParam = async (key: string, label: string, enabled: () => boolean) => {
    setSavingKey(key);
    try {
      await systemController.updateParameter(key, enabled() ? 'true' : 'false');
      await refetch();
      setEdits((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      setNotice(`${label} berhasil diperbarui.`);
    } catch (e: unknown) {
      setNotice(e instanceof Error ? e.message : `Gagal memperbarui ${label}.`);
    } finally {
      setSavingKey(null);
    }
  };

  // Durasi sesi login (idle timeout) — preset + custom.
  const sessionParam = () => params()?.find((p) => p.key === 'SESSION_DURATION_MINUTES') ?? null;
  const sessionValue = () => edits().SESSION_DURATION_MINUTES ?? String(sessionParam()?.value ?? '480');
  const sessionIsPreset = () => SESSION_PRESETS.some((p) => String(p.value) === sessionValue());
  const sessionHasChanges = () => {
    const current = edits().SESSION_DURATION_MINUTES;
    return current !== undefined && current !== String(sessionParam()?.value ?? '480');
  };

  const saveSessionDuration = async () => {
    setSavingKey('SESSION_DURATION_MINUTES');
    try {
      await systemController.updateParameter('SESSION_DURATION_MINUTES', sessionValue());
      await refetch();
      setEdits((prev) => {
        const next = { ...prev };
        delete next.SESSION_DURATION_MINUTES;
        return next;
      });
      setNotice('Durasi sesi login berhasil diperbarui. Berlaku untuk login/refresh token berikutnya.');
    } catch (e: unknown) {
      setNotice(e instanceof Error ? e.message : 'Gagal memperbarui durasi sesi login.');
    } finally {
      setSavingKey(null);
    }
  };

  // Kill-switch: paksa logout semua sesi via SESSION_EPOCH.
  const [confirmBump, setConfirmBump] = createSignal(false);
  const [bumping, setBumping] = createSignal(false);
  const epochParam = () => params()?.find((p) => p.key === 'SESSION_EPOCH') ?? null;
  let confirmResetTimer: ReturnType<typeof setTimeout> | undefined;

  onCleanup(() => {
    if (confirmResetTimer) clearTimeout(confirmResetTimer);
  });

  const bumpSessionEpoch = async () => {
    if (!confirmBump()) {
      setConfirmBump(true);
      confirmResetTimer = setTimeout(() => setConfirmBump(false), 4000);
      return;
    }
    setBumping(true);
    try {
      const res = await systemController.bumpSessionEpoch();
      setNotice(res.message || 'Semua sesi pengguna dipaksa logout.');
      setConfirmBump(false);
      // Sesi admin sendiri ikut diinvalidasi oleh bump → arahkan ke login.
      setTimeout(() => {
        window.location.href = '/login';
      }, 2000);
    } catch (e: unknown) {
      setNotice(e instanceof Error ? e.message : 'Gagal memaksa logout semua sesi.');
    } finally {
      setBumping(false);
    }
  };

  return (
    <>
      <div class="mb-6">
        <p class="text-sm text-secondary-500 dark:text-secondary-400">
          Aturan dinamis sistem Vokasi. Nilai diinjeksikan ke layanan kompensasi secara langsung, tanpa hardcode.
        </p>
      </div>

      <Show when={notice()}>
        <div class="mb-4 rounded-xl bg-success-50 border border-success-200 dark:bg-success-900/30 dark:border-success-800 px-4 py-3 text-sm text-success-700 dark:text-success-400">
          {notice()}
        </div>
      </Show>

      {/* Kontrol KRS Mandiri */}
      <div class="mb-6">
        <Card>
          <div class="flex items-start justify-between gap-4">
            <div class="flex-1">
              <div class="flex items-center gap-2">
                <span class="text-sm font-semibold text-secondary-800 dark:text-secondary-100">
                  Kontrol KRS Mandiri
                </span>
                <Badge variant={krsMandiriEnabled() ? 'success' : 'warning'}>
                  {krsMandiriEnabled() ? 'Aktif' : 'Nonaktif'}
                </Badge>
              </div>
              <p class="mt-1 text-xs text-secondary-500 dark:text-secondary-400">
                Jika nonaktif, mahasiswa tidak dapat melakukan pengisian KRS mandiri (tombol Kontrak KRS disembunyikan).
                Staff (admin/dosen/prodi) tidak terpengaruh.
              </p>
              <p class="mt-0.5 text-xs text-secondary-400 font-mono">KRS_MANDIRI_ENABLED</p>
            </div>

            <div class="flex items-center gap-2 shrink-0">
              <select
                value={krsMandiriEnabled() ? 'true' : 'false'}
                onChange={(e) => setField('KRS_MANDIRI_ENABLED', e.currentTarget.value)}
                class="rounded-xl border border-secondary-200 bg-white px-3 py-2.5 text-sm text-secondary-800 dark:bg-secondary-900 dark:border-secondary-700 dark:text-secondary-100"
              >
                <option value="true">Ya — Izinkan</option>
                <option value="false">Tidak — Nonaktifkan</option>
              </select>
              <Button size="sm" loading={savingKey() === 'KRS_MANDIRI_ENABLED'} onClick={saveKrsMandiri}>
                Simpan
              </Button>
            </div>
          </div>
        </Card>
      </div>

      {/* Kontrol Blocking KHS & KRS karena tunggakan */}
      <div class="mb-6 space-y-3">
        <ToggleCard
          title="Pendaftaran Akun Baru"
          parameterKey="REGISTRATION_ENABLED"
          description="Jika aktif, tombol 'Daftar' tampil di halaman login dan pengguna baru dapat mendaftarkan akun. Jika nonaktif, registrasi mandiri ditutup."
          enabled={registrationEnabled()}
          saving={savingKey() === 'REGISTRATION_ENABLED'}
          onToggle={(val) => setField('REGISTRATION_ENABLED', val)}
          onSave={() => saveBoolParam('REGISTRATION_ENABLED', 'Pendaftaran Akun Baru', registrationEnabled)}
        />
        <ToggleCard
          title="Verifikasi Turnstile pada Login"
          parameterKey="LOGIN_TURNSTILE_ENABLED"
          description="Jika aktif, form login menampilkan captcha Cloudflare Turnstile. Pastikan TURNSTILE_SECRET_KEY (backend) dan VITE_TURNSTILE_SITE_KEY (build frontend) sudah terisi — tanpa secret, login di production ditolak. Efek berlaku ±10 detik setelah disimpan."
          enabled={loginTurnstileEnabled()}
          saving={savingKey() === 'LOGIN_TURNSTILE_ENABLED'}
          onToggle={(val) => setField('LOGIN_TURNSTILE_ENABLED', val)}
          onSave={() =>
            saveBoolParam('LOGIN_TURNSTILE_ENABLED', 'Verifikasi Turnstile pada Login', loginTurnstileEnabled)
          }
          trueLabel="Ya — Wajibkan"
          falseLabel="Tidak — Nonaktifkan"
        />
        <ToggleCard
          title="Verifikasi Turnstile pada Login CBT"
          parameterKey="CBT_LOGIN_TURNSTILE_ENABLED"
          description="Jika aktif, portal login CBT (/cbt) mewajibkan captcha Cloudflare Turnstile sebelum peserta masuk ruang ujian. Pastikan TURNSTILE_SECRET_KEY (backend) dan VITE_TURNSTILE_SITE_KEY (build frontend) sudah terisi — tanpa secret, login CBT di production ditolak. Efek berlaku ±10 detik setelah disimpan."
          enabled={cbtLoginTurnstileEnabled()}
          saving={savingKey() === 'CBT_LOGIN_TURNSTILE_ENABLED'}
          onToggle={(val) => setField('CBT_LOGIN_TURNSTILE_ENABLED', val)}
          onSave={() =>
            saveBoolParam(
              'CBT_LOGIN_TURNSTILE_ENABLED',
              'Verifikasi Turnstile pada Login CBT',
              cbtLoginTurnstileEnabled,
            )
          }
          trueLabel="Ya — Wajibkan"
          falseLabel="Tidak — Nonaktifkan"
        />
        <ToggleCard
          title="Pemblokiran KHS karena Tunggakan"
          parameterKey="BLOCK_KHS_JIKA_TANGGUNGAN"
          description="Jika aktif, mahasiswa tidak dapat melihat KHS saat masih memiliki tunggakan SPP/kompensasi. Staff tidak terpengaruh."
          enabled={khsBlockEnabled()}
          saving={savingKey() === 'BLOCK_KHS_JIKA_TANGGUNGAN'}
          onToggle={(val) => setField('BLOCK_KHS_JIKA_TANGGUNGAN', val)}
          onSave={() => saveBoolParam('BLOCK_KHS_JIKA_TANGGUNGAN', 'Pemblokiran KHS', khsBlockEnabled)}
        />
        <ToggleCard
          title="Pemblokiran KRS karena Tunggakan"
          parameterKey="BLOCK_KRS_JIKA_TANGGUNGAN"
          description="Jika aktif, mahasiswa tidak dapat melakukan pengisian KRS mandiri saat masih memiliki tunggakan SPP/kompensasi. Staff tidak terpengaruh."
          enabled={krsBlockEnabled()}
          saving={savingKey() === 'BLOCK_KRS_JIKA_TANGGUNGAN'}
          onToggle={(val) => setField('BLOCK_KRS_JIKA_TANGGUNGAN', val)}
          onSave={() => saveBoolParam('BLOCK_KRS_JIKA_TANGGUNGAN', 'Pemblokiran KRS', krsBlockEnabled)}
        />
        <ToggleCard
          title="Pembayaran Kompensasi Melebihi Batas Harian"
          parameterKey="IZINKAN_BAYAR_KOMPEN_LEBIH_HARIAN"
          description="Jika aktif, petugas pengelola pembayaran (Super Admin, Admin, Prodi, Kemahasiswaan, Keuangan) diizinkan menginput, mengubah, atau mengimpor pembayaran kompensasi melebihi batas durasi harian (DURASI_HARIAN_MENIT, default 480 menit/hari). Jika nonaktif, total pembayaran per mahasiswa per hari dibatasi maksimal sesuai DURASI_HARIAN_MENIT."
          enabled={allowBayarOverDaily()}
          saving={savingKey() === 'IZINKAN_BAYAR_KOMPEN_LEBIH_HARIAN'}
          onToggle={(val) => setField('IZINKAN_BAYAR_KOMPEN_LEBIH_HARIAN', val)}
          onSave={() =>
            saveBoolParam(
              'IZINKAN_BAYAR_KOMPEN_LEBIH_HARIAN',
              'Batas Harian Pembayaran Kompensasi',
              allowBayarOverDaily,
            )
          }
          trueLabel="Ya — Izinkan (> batas harian)"
          falseLabel="Tidak — Batasi maks harian"
        />
      </div>

      {/* Durasi Sesi Login (Idle Timeout) */}
      <div class="mb-6">
        <Card>
          <div class="flex items-start justify-between gap-4">
            <div class="flex-1">
              <div class="flex items-center gap-2">
                <span class="text-sm font-semibold text-secondary-800 dark:text-secondary-100">
                  Durasi Sesi Login (Idle Timeout)
                </span>
                <Badge variant="info">SESSION_DURATION_MINUTES</Badge>
              </div>
              <p class="mt-1 text-xs text-secondary-500 dark:text-secondary-400">
                Mengatur berapa lama pengguna harus login kembali setelah tidak ada aktivitas. Sesi berakhir jika
                pengguna tidak beraktivitas selama durasi ini (idle). Berlaku efektif untuk login/refresh token
                berikutnya.
              </p>
              <p class="mt-0.5 text-xs text-secondary-400">Rentang: 15 – 10080 menit. Default: 480 menit (8 jam).</p>
            </div>

            <div class="flex items-center gap-2 shrink-0">
              <select
                value={sessionIsPreset() ? sessionValue() : 'custom'}
                onChange={(e) => {
                  const v = e.currentTarget.value;
                  if (v === 'custom') return;
                  setField('SESSION_DURATION_MINUTES', v);
                }}
                class="rounded-xl border border-secondary-200 bg-white px-3 py-2.5 text-sm text-secondary-800 dark:bg-secondary-900 dark:border-secondary-700 dark:text-secondary-100"
              >
                <For each={SESSION_PRESETS}>{(opt) => <option value={opt.value}>{opt.label}</option>}</For>
                <option value="custom">Lainnya (custom)</option>
              </select>
              <Show when={!sessionIsPreset()}>
                <Input
                  type="number"
                  min={15}
                  max={10080}
                  value={sessionValue()}
                  onInput={(e) => setField('SESSION_DURATION_MINUTES', e.currentTarget.value)}
                  class="w-28"
                />
              </Show>
              <Button
                size="sm"
                loading={savingKey() === 'SESSION_DURATION_MINUTES'}
                disabled={!sessionHasChanges()}
                onClick={saveSessionDuration}
              >
                Simpan
              </Button>
            </div>
          </div>
        </Card>
      </div>

      {/* Paksa Logout Semua Sesi (Kill-Switch) */}
      <div class="mb-6">
        <Card>
          <div class="flex items-start justify-between gap-4">
            <div class="flex-1">
              <div class="flex items-center gap-2">
                <span class="text-sm font-semibold text-secondary-800 dark:text-secondary-100">
                  Paksa Logout Semua Sesi
                </span>
                <Badge variant="danger">SESSION_EPOCH</Badge>
              </div>
              <p class="mt-1 text-xs text-secondary-500 dark:text-secondary-400">
                Memaksa semua pengguna yang sedang login untuk login ulang (kill-switch). Gunakan setelah mengubah
                durasi sesi atau saat terjadi insiden keamanan. Token yang diterbitkan sebelum epoch ini langsung
                ditolak pada request berikutnya.
              </p>
              <p class="mt-0.5 text-xs text-secondary-400">
                Epoch sesi saat ini: <span class="font-mono">{epochParam()?.value ?? '1'}</span>
              </p>
            </div>

            <div class="flex items-center gap-2 shrink-0">
              <Button
                size="sm"
                variant={confirmBump() ? 'danger' : 'secondary'}
                loading={bumping()}
                onClick={bumpSessionEpoch}
              >
                {confirmBump() ? 'Yakin? Klik lagi untuk konfirmasi' : 'Paksa Logout Semua Sesi'}
              </Button>
            </div>
          </div>
        </Card>
      </div>

      {/* Notifikasi SP ke Admin */}
      <div class="mb-6">
        <ToggleCard
          title="Notifikasi Peringatan (SP) ke Admin"
          parameterKey="SP_NOTIF_ADMIN_ENABLED"
          description="Jika aktif, setiap penerbitan Surat Peringatan (Lisan maupun Tertulis) akan mengirimkan notifikasi lonceng ke seluruh pengguna dengan role Admin."
          enabled={spNotifAdminEnabled()}
          saving={savingKey() === 'SP_NOTIF_ADMIN_ENABLED'}
          onToggle={(val) => setField('SP_NOTIF_ADMIN_ENABLED', val)}
          onSave={() => saveBoolParam('SP_NOTIF_ADMIN_ENABLED', 'Notifikasi SP ke Admin', spNotifAdminEnabled)}
          trueLabel="Ya — Kirim ke Admin"
          falseLabel="Tidak — Hanya Staff/Prodi"
        />
      </div>

      {/* Bagian Parameter Alur Tindak Lanjut SP & Pembinaan BPA */}
      <div class="mb-6">
        <div class="mb-3">
          <h2 class="text-sm font-semibold uppercase tracking-wider text-secondary-500 dark:text-secondary-400">
            Parameter Alur Tindak Lanjut SP & Pembinaan Berjenjang (BPA)
          </h2>
          <p class="text-xs text-secondary-500 dark:text-secondary-400">
            Pengaturan ambang batas Peringatan Tertulis (T) per semester dan akumulasi untuk eskalasi pembinaan
            berjenjang (Coaching, Pemanggilan Orang Tua, dan Sidang Komisi Disiplin).
          </p>
        </div>
        <div class="space-y-3">
          <For
            each={(params() || []).filter((p) =>
              [
                'SP_LV1_SEMESTER_T',
                'SP_LV2_SEMESTER_T',
                'SP_LV2_AKUMULASI_T',
                'SP_LV3_SEMESTER_T',
                'SP_LV3_AKUMULASI_T_LIST',
                'SP_LV4_SEMESTER_T',
                'SP_LV4_AKUMULASI_T_LIST',
              ].includes(p.key),
            )}
          >
            {(p) => (
              <Card>
                <div class="flex items-start justify-between gap-4">
                  <div class="flex-1">
                    <div class="flex items-center gap-2">
                      <span class="font-mono text-sm font-semibold text-secondary-800 dark:text-secondary-100">
                        {p.key}
                      </span>
                      <Badge variant="info">{TYPE_LABEL[p.paramType] || p.paramType}</Badge>
                    </div>
                    <p class="mt-1 text-xs text-secondary-500 dark:text-secondary-400">{p.description}</p>
                    <p class="mt-0.5 text-xs text-secondary-400">Default: {p.defaultValue || '—'}</p>
                  </div>

                  <div class="flex items-center gap-2 shrink-0">
                    <Show
                      when={p.paramType === 'string'}
                      fallback={
                        <Input
                          type="number"
                          value={valueFor(p)}
                          onInput={(e) => setField(p.key, e.currentTarget.value)}
                          class="w-24 text-center font-mono"
                        />
                      }
                    >
                      <Input
                        type="text"
                        value={valueFor(p)}
                        onInput={(e) => setField(p.key, e.currentTarget.value)}
                        class="w-36 text-center font-mono"
                      />
                    </Show>
                    <Button size="sm" loading={savingKey() === p.key} disabled={!hasChanges(p)} onClick={() => save(p)}>
                      Simpan
                    </Button>
                  </div>
                </div>
              </Card>
            )}
          </For>
        </div>
      </div>

      <div class="mb-3">
        <h2 class="text-sm font-semibold uppercase tracking-wider text-secondary-500 dark:text-secondary-400">
          Parameter Sistem Lainnya
        </h2>
      </div>

      <div class="space-y-3">
        <For
          each={(params() || []).filter(
            (p) =>
              p.key !== 'KRS_MANDIRI_ENABLED' &&
              p.key !== 'REGISTRATION_ENABLED' &&
              p.key !== 'BLOCK_KHS_JIKA_TANGGUNGAN' &&
              p.key !== 'BLOCK_KRS_JIKA_TANGGUNGAN' &&
              p.key !== 'IZINKAN_BAYAR_KOMPEN_LEBIH_HARIAN' &&
              p.key !== 'SESSION_DURATION_MINUTES' &&
              p.key !== 'SESSION_EPOCH' &&
              p.key !== 'SP_NOTIF_ADMIN_ENABLED' &&
              p.key !== 'SP_LV1_SEMESTER_T' &&
              p.key !== 'SP_LV2_SEMESTER_T' &&
              p.key !== 'SP_LV2_AKUMULASI_T' &&
              p.key !== 'SP_LV3_SEMESTER_T' &&
              p.key !== 'SP_LV3_AKUMULASI_T_LIST' &&
              p.key !== 'SP_LV4_SEMESTER_T' &&
              p.key !== 'SP_LV4_AKUMULASI_T_LIST' &&
              // Parameter boolean/string ber-UI khusus (toggle khusus / tab Kop Surat / tab Pejabat).
              p.key !== 'LOGIN_TURNSTILE_ENABLED' &&
              p.key !== 'CBT_LOGIN_TURNSTILE_ENABLED' &&
              p.key !== 'surat_kop_global' &&
              p.key !== 'pejabat_akademik_global' &&
              // Parameter Feeder ber-UI khusus (tab Feeder PDDIKTI).
              p.key !== 'FEEDER_URL' &&
              p.key !== 'FEEDER_USERNAME' &&
              p.key !== 'FEEDER_PASSWORD' &&
              p.key !== 'FEEDER_TIMEOUT_MS' &&
              p.key !== 'FEEDER_PAGE_SIZE' &&
              p.key !== 'FEEDER_AUTO_APPROVE_KRS',
          )}
        >
          {(p) => (
            <Card>
              <div class="flex items-start justify-between gap-4">
                <div class="flex-1">
                  <div class="flex items-center gap-2">
                    <span class="font-mono text-sm font-semibold text-secondary-800 dark:text-secondary-100">
                      {p.key}
                    </span>
                    <Badge variant="info">{TYPE_LABEL[p.paramType] || p.paramType}</Badge>
                  </div>
                  <p class="mt-1 text-xs text-secondary-500 dark:text-secondary-400">{p.description}</p>
                  <p class="mt-0.5 text-xs text-secondary-400">Default: {p.defaultValue || '—'}</p>
                </div>

                <div class="flex items-center gap-2 shrink-0">
                  <Show
                    when={p.paramType === 'boolean'}
                    fallback={
                      <Show
                        when={p.key === 'TIMEZONE'}
                        fallback={
                          <Show
                            when={p.paramType === 'string'}
                            fallback={
                              <Input
                                type="number"
                                value={valueFor(p)}
                                onInput={(e) => setField(p.key, e.currentTarget.value)}
                                class="w-28"
                              />
                            }
                          >
                            <Input
                              type="text"
                              value={valueFor(p)}
                              onInput={(e) => setField(p.key, e.currentTarget.value)}
                              class="w-64"
                            />
                          </Show>
                        }
                      >
                        <select
                          value={valueFor(p)}
                          onChange={(e) => setField(p.key, e.currentTarget.value)}
                          class="rounded-xl border border-secondary-200 bg-white px-3 py-2.5 text-sm text-secondary-800 dark:bg-secondary-900 dark:border-secondary-700 dark:text-secondary-100"
                        >
                          <For each={TIMEZONE_OPTIONS}>{(opt) => <option value={opt.value}>{opt.label}</option>}</For>
                        </select>
                      </Show>
                    }
                  >
                    <select
                      value={valueFor(p)}
                      onChange={(e) => setField(p.key, e.currentTarget.value)}
                      class="rounded-xl border border-secondary-200 bg-white px-3 py-2.5 text-sm text-secondary-800 dark:bg-secondary-900 dark:border-secondary-700 dark:text-secondary-100"
                    >
                      <option value="true">Ya</option>
                      <option value="false">Tidak</option>
                    </select>
                  </Show>
                  <Button
                    size="sm"
                    loading={savingKey() === p.key}
                    disabled={p.paramType !== 'boolean' && !hasChanges(p)}
                    onClick={() => save(p)}
                  >
                    Simpan
                  </Button>
                </div>
              </div>
            </Card>
          )}
        </For>
      </div>
    </>
  );
}

const TABS: { key: 'parameter' | 'feeder' | 'kop' | 'pejabat'; label: string; desc: string }[] = [
  { key: 'parameter', label: 'Parameter', desc: 'Parameter dinamis sistem (kompensasi, akademik, sesi, dst.)' },
  { key: 'feeder', label: 'Feeder PDDIKTI', desc: 'Alamat & kredensial Web Service Neo Feeder PDDIKTI' },
  { key: 'kop', label: 'Kop Surat', desc: 'Kop surat global semua dokumen cetak (KHS, SKPI, BKD, dst.)' },
  {
    key: 'pejabat',
    label: 'Pejabat Penandatangan',
    desc: 'Nama & NIP Wakil Direktur I serta Kaprodi masing-masing Prodi untuk pengesahan dokumen KHS',
  },
];

/**
 * Halaman Pengaturan Sistem — shell empat tab:
 * Parameter + Feeder PDDIKTI + Kop Surat + Pejabat Penandatangan.
 */
export default function KonfigurasiParameter() {
  const [tab, setTab] = createSignal<'parameter' | 'feeder' | 'kop' | 'pejabat'>('parameter');

  return (
    <MainLayout>
      <div class="max-w-3xl mx-auto">
        <div class="mb-6">
          <h1 class="text-2xl font-bold text-secondary-800 dark:text-secondary-100">Pengaturan Sistem</h1>
          <p class="text-sm text-secondary-500 dark:text-secondary-400">
            Konfigurasi parameter dinamis & tampilan dokumen resmi institusi.
          </p>
        </div>

        {/* Tab bar pill */}
        <div class="mb-6">
          <Tabs
            active={tab()}
            onChange={setTab}
            tabs={TABS.map((t) => ({ key: t.key, label: t.label, title: t.desc }))}
          />
        </div>

        <Show
          when={tab() === 'parameter'}
          fallback={
            <Show
              when={tab() === 'feeder'}
              fallback={
                <Show when={tab() === 'kop'} fallback={<TabPejabatAkademik />}>
                  <TabKopSurat />
                </Show>
              }
            >
              <TabFeeder />
            </Show>
          }
        >
          <TabParameter />
        </Show>
      </div>
    </MainLayout>
  );
}
