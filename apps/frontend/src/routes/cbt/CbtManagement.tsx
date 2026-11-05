import { A } from '@solidjs/router';
import { createResource, createSignal, For, Show } from 'solid-js';
import { MainLayout } from '../../components/MainLayout';
import { Button } from '../../components/ui/Button';
import { API_URL } from '../../utils/api';

interface CbtScheduleItem {
  id: number;
  namaSesi: string;
  ruangan: string | null;
  waktuMulai: string;
  waktuSelesai: string;
  tokenRuang: string;
  tokenUpdatedAt: string;
  statusSesi: 'TERJADWAL' | 'BERLANGSUNG' | 'SELESAI' | 'DITUTUP';
  kelasKuliahId: number | null;
  komponenNilaiId: number | null;
  examId: number;
  examJudul: string;
  examKode: string;
  durasiMenit: number;
  passingGrade?: number;
  resultVisibility?: 'IMMEDIATE' | 'AFTER_SESSION_END' | 'HIDDEN';
  contextType: string;
  totalPeserta: number;
}

export default function CbtManagement() {
  const [copiedToken, setCopiedToken] = createSignal<string | null>(null);
  const [showGuideModal, setShowGuideModal] = createSignal(false);
  const [showResetModal, setShowResetModal] = createSignal(false);
  const [resetScheduleId, setResetScheduleId] = createSignal<number | null>(null);
  const [resetNomorPeserta, setResetNomorPeserta] = createSignal('');
  const [resetReason, setResetReason] = createSignal('');
  const [isResetting, setIsResetting] = createSignal(false);

  // Modal Pengaturan Sesi, Durasi, Batas Gabung, Hasil & Passing Grade
  const [showSettingsModal, setShowSettingsModal] = createSignal(false);
  const [selectedSchedule, setSelectedSchedule] = createSignal<CbtScheduleItem | null>(null);
  const [settingsVisibility, setSettingsVisibility] = createSignal<'IMMEDIATE' | 'AFTER_SESSION_END' | 'HIDDEN'>(
    'AFTER_SESSION_END',
  );
  const [settingsPassingGrade, setSettingsPassingGrade] = createSignal<number>(60);
  const [settingsWaktuMulai, setSettingsWaktuMulai] = createSignal<string>('');
  const [settingsWaktuSelesai, setSettingsWaktuSelesai] = createSignal<string>('');
  const [settingsDurasiMenit, setSettingsDurasiMenit] = createSignal<number>(90);
  const [settingsBatasGabungMenit, setSettingsBatasGabungMenit] = createSignal<number>(15);
  const [isSavingSettings, setIsSavingSettings] = createSignal(false);

  const toLocalDatetime = (dateStr?: string) => {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const [schedules, { refetch }] = createResource(async (): Promise<CbtScheduleItem[]> => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/schedules`, {
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      if (!res.ok) throw new Error('Gagal memuat jadwal CBT');
      const json = await res.json();
      return json.data || [];
    } catch {
      return [];
    }
  });

  const handleCopyToken = (token: string) => {
    navigator.clipboard.writeText(token);
    setCopiedToken(token);
    setTimeout(() => setCopiedToken(null), 2000);
  };

  const handleOpenResetModal = (scheduleId?: number) => {
    if (scheduleId) {
      setResetScheduleId(scheduleId);
    } else if (schedules() && schedules()!.length > 0) {
      setResetScheduleId(schedules()![0].id);
    }
    setShowResetModal(true);
  };

  const handleResetParticipant = async (e: Event) => {
    e.preventDefault();
    const sId = resetScheduleId();
    const nomor = resetNomorPeserta().trim();
    if (!sId || !nomor) {
      alert('Pilih jadwal sesi dan masukkan NIM / Nomor Peserta / Email.');
      return;
    }

    setIsResetting(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/portal/session/reopen`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          scheduleId: sId,
          nomorPeserta: nomor,
          reason: resetReason().trim() || 'Reset sesi oleh Pengawas / Admin CBT',
        }),
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal me-reset sesi peserta.');
      alert(json.message || 'Akses ujian peserta berhasil dibuka kembali!');
      setShowResetModal(false);
      setResetNomorPeserta('');
      setResetReason('');
      refetch();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal membuka akses ujian peserta.');
    } finally {
      setIsResetting(false);
    }
  };

  const handleOpenSettingsModal = (item: CbtScheduleItem) => {
    setSelectedSchedule(item);
    setSettingsVisibility(item.resultVisibility || 'AFTER_SESSION_END');
    setSettingsPassingGrade(item.passingGrade ?? 60);
    setSettingsWaktuMulai(toLocalDatetime(item.waktuMulai));
    setSettingsWaktuSelesai(toLocalDatetime(item.waktuSelesai));
    setSettingsDurasiMenit(item.durasiMenit || 90);
    setSettingsBatasGabungMenit(15);
    setShowSettingsModal(true);
  };

  const handleSaveSettings = async (e: Event) => {
    e.preventDefault();
    const item = selectedSchedule();
    if (!item) return;

    setIsSavingSettings(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/schedules/${item.id}/settings`, {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          resultVisibility: settingsVisibility(),
          passingGrade: settingsPassingGrade(),
          waktuMulai: settingsWaktuMulai() ? new Date(settingsWaktuMulai()).toISOString() : undefined,
          waktuSelesai: settingsWaktuSelesai() ? new Date(settingsWaktuSelesai()).toISOString() : undefined,
          durasiMenit: Number(settingsDurasiMenit()),
          batasGabungMenit: Number(settingsBatasGabungMenit()),
        }),
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan pengaturan sesi.');
      alert(json.message || 'Pengaturan jadwal sesi, durasi, dan batas bergabung berhasil diperbarui!');
      setShowSettingsModal(false);
      refetch();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan sesi.');
    } finally {
      setIsSavingSettings(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'BERLANGSUNG':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800';
      case 'TERJADWAL':
        return 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800';
      case 'SELESAI':
        return 'bg-secondary-100 text-secondary-700 border-secondary-200 dark:bg-secondary-800 dark:text-secondary-300 dark:border-secondary-700';
      default:
        return 'bg-secondary-100 text-secondary-600 border-secondary-200 dark:bg-secondary-800 dark:text-secondary-400';
    }
  };

  return (
    <MainLayout>
      <div class="space-y-6">
        {/* Header Section */}
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-action/10 text-action text-caption font-semibold mb-2">
              <span class="w-2 h-2 rounded-full bg-action animate-pulse" />
              Sistem CBT Terintegrasi Politeknik Sorowako
            </div>
            <h1 class="text-title-1 font-bold text-secondary-900 dark:text-secondary-100 tracking-tight">
              Pengelolaan & Pengawas CBT
            </h1>
            <p class="text-caption text-secondary-500 dark:text-secondary-400 mt-0.5">
              Kelola sesi ujian daring, pantau ruang ujian real-time, koreksi jawaban esai, dan unduh template soal.
            </p>
          </div>

          <div class="flex items-center gap-2.5 flex-wrap">
            <Button
              variant="secondary"
              class="rounded-full text-caption flex items-center gap-1.5 border-action/30 text-action hover:bg-action/5"
              onClick={() => handleOpenResetModal()}
            >
              🔓 Buka Akses Peserta
            </Button>
            <Button variant="secondary" class="rounded-full text-caption" onClick={() => setShowGuideModal(true)}>
              📖 Panduan Naskah Soal
            </Button>
            <A
              href="/cbt"
              target="_blank"
              class="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-action hover:bg-action-focus text-white text-caption font-semibold transition active:scale-95 shadow-sm"
            >
              <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
                />
              </svg>
              Buka Portal Peserta
            </A>
          </div>
        </div>

        {/* Overview Stats */}
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div class="p-5 rounded-3xl bg-pearl dark:bg-secondary-900 border border-secondary-200/80 dark:border-secondary-800 shadow-sm">
            <span class="text-caption text-secondary-500 font-medium">Total Sesi Ujian</span>
            <div class="text-title-2 font-bold text-secondary-900 dark:text-secondary-100 mt-1">
              {schedules()?.length || 0}
            </div>
            <span class="text-caption text-secondary-400 text-[11px] mt-0.5 block">Jadwal tercatat</span>
          </div>

          <div class="p-5 rounded-3xl bg-pearl dark:bg-secondary-900 border border-secondary-200/80 dark:border-secondary-800 shadow-sm">
            <span class="text-caption text-secondary-500 font-medium">Sesi Berlangsung</span>
            <div class="text-title-2 font-bold text-emerald-600 dark:text-emerald-400 mt-1">
              {schedules()?.filter((s) => s.statusSesi === 'BERLANGSUNG').length || 0}
            </div>
            <span class="text-caption text-secondary-400 text-[11px] mt-0.5 block">Aktif menerima peserta</span>
          </div>

          <div class="p-5 rounded-3xl bg-pearl dark:bg-secondary-900 border border-secondary-200/80 dark:border-secondary-800 shadow-sm">
            <span class="text-caption text-secondary-500 font-medium">Total Peserta Terdaftar</span>
            <div class="text-title-2 font-bold text-action mt-1">
              {schedules()?.reduce((acc, curr) => acc + (curr.totalPeserta || 0), 0) || 0}
            </div>
            <span class="text-caption text-secondary-400 text-[11px] mt-0.5 block">Civitas & Calon Mahasiswa</span>
          </div>

          <div class="p-5 rounded-3xl bg-pearl dark:bg-secondary-900 border border-secondary-200/80 dark:border-secondary-800 shadow-sm flex flex-col justify-between">
            <span class="text-caption text-secondary-500 font-medium">Unduh Template Soal</span>
            <div class="flex items-center gap-1.5 mt-2">
              <a
                href={`${API_URL}/cbt/templates/docx`}
                download="template-soal-cbt.docx"
                class="flex-1 py-1 px-2 text-center rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-950/40 dark:text-blue-300 text-[11px] font-semibold transition"
              >
                Word (.docx)
              </a>
              <a
                href={`${API_URL}/cbt/templates/md`}
                download="template-soal-cbt.zip"
                class="flex-1 py-1 px-2 text-center rounded-xl bg-secondary-100 text-secondary-700 hover:bg-secondary-200 dark:bg-secondary-800 dark:text-secondary-300 text-[11px] font-semibold transition"
              >
                Markdown
              </a>
              <a
                href={`${API_URL}/cbt/templates/csv`}
                download="template-soal-cbt.csv"
                class="flex-1 py-1 px-2 text-center rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 text-[11px] font-semibold transition"
              >
                CSV
              </a>
            </div>
            <span class="text-secondary-400 text-[11px] mt-1 block">Format dinamis & fleksibel</span>
          </div>
        </div>

        {/* Schedule List */}
        <div class="bg-pearl dark:bg-secondary-900 rounded-3xl border border-secondary-200/80 dark:border-secondary-800 shadow-sm overflow-hidden">
          <div class="p-5 border-b border-secondary-100 dark:border-secondary-800 flex items-center justify-between">
            <h3 class="text-subheadline font-bold text-secondary-900 dark:text-secondary-100">Daftar Sesi Ujian CBT</h3>
            <Button variant="secondary" size="sm" class="rounded-full text-caption" onClick={() => refetch()}>
              🔄 Segarkan
            </Button>
          </div>

          <Show
            when={!schedules.loading}
            fallback={
              <div class="p-12 text-center text-secondary-400 text-caption">Memuat jadwal sesi ujian CBT...</div>
            }
          >
            <Show
              when={(schedules() || []).length > 0}
              fallback={
                <div class="p-12 text-center text-secondary-400 text-caption">
                  Belum ada sesi jadwal ujian CBT yang dibuat.
                </div>
              }
            >
              <div class="divide-y divide-secondary-100 dark:divide-secondary-800">
                <For each={schedules()}>
                  {(item) => (
                    <div class="p-5 hover:bg-secondary-50/50 dark:hover:bg-secondary-800/30 transition flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                      <div class="space-y-1.5 flex-1 min-w-0">
                        <div class="flex items-center gap-2.5 flex-wrap">
                          <span
                            class={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border uppercase tracking-wider ${getStatusBadge(
                              item.statusSesi,
                            )}`}
                          >
                            {item.statusSesi}
                          </span>
                          <span class="px-2 py-0.5 rounded-md bg-action/10 text-action text-[11px] font-semibold">
                            {item.contextType}
                          </span>
                          <h4 class="text-body font-bold text-secondary-900 dark:text-secondary-100 truncate">
                            {item.examJudul}
                          </h4>
                        </div>

                        <p class="text-caption text-secondary-600 dark:text-secondary-400">
                          <span class="font-semibold text-secondary-800 dark:text-secondary-200">{item.namaSesi}</span>{' '}
                          • Ruangan: {item.ruangan || 'Online / Lab CBT'} • Durasi: {item.durasiMenit} Menit •
                          Terdaftar:{' '}
                          <span class="font-bold text-secondary-800 dark:text-secondary-200">{item.totalPeserta}</span>{' '}
                          peserta • Passing Grade: <span class="font-bold text-action">{item.passingGrade ?? 60}</span>{' '}
                          • Nilai:{' '}
                          <span class="font-semibold text-secondary-700 dark:text-secondary-300">
                            {item.resultVisibility === 'IMMEDIATE'
                              ? 'Langsung'
                              : item.resultVisibility === 'HIDDEN'
                                ? 'Disembunyikan'
                                : 'Selesai Sesi'}
                          </span>
                        </p>
                      </div>

                      {/* Token Ruang & Action Buttons */}
                      <div class="flex items-center gap-3 flex-wrap sm:flex-nowrap">
                        <div class="flex items-center gap-2 bg-secondary-100 dark:bg-secondary-800 px-3.5 py-1.5 rounded-2xl border border-secondary-200 dark:border-secondary-700">
                          <span class="text-[11px] font-medium text-secondary-500 uppercase tracking-wider">
                            Token:
                          </span>
                          <span class="font-mono font-bold text-secondary-900 dark:text-secondary-100 tracking-wider">
                            {item.tokenRuang}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyToken(item.tokenRuang)}
                            class="text-secondary-400 hover:text-action p-1 transition"
                            title="Salin Token Ruang"
                          >
                            <Show when={copiedToken() === item.tokenRuang} fallback="📋">
                              <span class="text-emerald-600 font-bold text-xs">✓</span>
                            </Show>
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleOpenSettingsModal(item)}
                          class="inline-flex items-center gap-1 px-3 py-2 rounded-full bg-secondary-100 hover:bg-secondary-200 text-secondary-700 dark:bg-secondary-800 dark:hover:bg-secondary-700 dark:text-secondary-200 text-caption font-semibold transition active:scale-95"
                          title="Atur Opsi Tampilan Nilai dan Ambang Batas Kelulusan"
                        >
                          ⚙️ Opsi Nilai
                        </button>

                        <button
                          type="button"
                          onClick={() => handleOpenResetModal(item.id)}
                          class="inline-flex items-center gap-1 px-3 py-2 rounded-full bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-300 text-caption font-semibold transition active:scale-95"
                          title="Buka kembali akses / reset pengerjaan peserta"
                        >
                          🔓 Reset Peserta
                        </button>

                        <A
                          href={`/cbt/proctor/${item.id}`}
                          class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-950/40 dark:text-blue-300 text-caption font-semibold transition active:scale-95"
                        >
                          📡 Ruang Pengawas
                        </A>

                        <A
                          href={`/cbt/grading/${item.id}`}
                          class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 text-caption font-semibold transition active:scale-95"
                        >
                          📝 Penilaian & KHS
                        </A>
                      </div>
                    </div>
                  )}
                </For>
              </div>
            </Show>
          </Show>
        </div>

        {/* Modal Panduan Naskah Bebas & Fleksibel */}
        <Show when={showGuideModal()}>
          <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
            <div class="max-w-2xl w-full bg-pearl dark:bg-secondary-900 rounded-3xl p-6 border border-secondary-200 dark:border-secondary-800 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto">
              <div class="flex items-center justify-between border-b border-secondary-100 dark:border-secondary-800 pb-3">
                <h3 class="text-subheadline font-bold text-secondary-900 dark:text-secondary-100 flex items-center gap-2">
                  <span>📖</span> Panduan Format Naskah Soal Fleksibel CBT
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuideModal(false)}
                  class="text-secondary-400 hover:text-secondary-600 p-1 font-bold text-caption"
                >
                  ✕
                </button>
              </div>

              <div class="text-caption text-secondary-700 dark:text-secondary-300 space-y-3">
                <p>
                  Sistem SIMAK CBT Politeknik Sorowako kini mendukung format naskah bebas (Word / Markdown / CSV) yang
                  sangat fleksibel tanpa mewajibkan tabel kaku:
                </p>

                <div class="p-4 rounded-2xl bg-secondary-50 dark:bg-secondary-800/60 font-mono text-caption space-y-1.5 border border-secondary-200 dark:border-secondary-700">
                  <div class="text-action font-semibold">// Contoh Format Naskah Fleksibel:</div>
                  <div>1. Perhatikan diagram berikut. Satuan SI untuk daya listrik adalah:</div>
                  <div class="pl-4">a. Watt</div>
                  <div class="pl-4">b. Joule</div>
                  <div class="pl-4">c. Volt</div>
                  <div class="pl-4">d. Ampere</div>
                  <div class="pt-1 text-emerald-600 dark:text-emerald-400 font-semibold">#Kunci: A</div>
                  <div class="text-secondary-500">
                    #Pembahasan: Daya listrik P = V x I dinyatakan dalam Watt. (Opsional)
                  </div>
                  <div class="text-secondary-500">#Opsi: SEDANG, BOBOT=2.5 (Opsional)</div>
                </div>

                <div class="space-y-1.5">
                  <h4 class="font-bold text-secondary-900 dark:text-secondary-100">Ketentuan Praktis:</h4>
                  <ul class="list-disc list-inside space-y-1 text-secondary-600 dark:text-secondary-400">
                    <li>
                      Secara default tipe butir soal adalah <strong>SINGLE CHOICE (Pilihan Ganda)</strong>.
                    </li>
                    <li>
                      Tingkat kesulitan (MUDAH, SEDANG, SULIT) dan Bobot bersifat <strong>opsional</strong>. Bila
                      dilewati, otomatis menggunakan nilai default.
                    </li>
                    <li>
                      Pembahasan soal bersifat <strong>opsional</strong> dan dapat disertakan dengan tag{' '}
                      <code class="px-1.5 py-0.5 rounded bg-secondary-200 dark:bg-secondary-700">#Pembahasan:</code>.
                    </li>
                    <li>
                      Dosen dapat menyisipkan screenshot atau gambar diagram langsung ke dalam dokumen Word (.docx) atau
                      Markdown.
                    </li>
                  </ul>
                </div>
              </div>

              <div class="flex justify-end pt-3 border-t border-secondary-100 dark:border-secondary-800">
                <Button variant="primary" class="rounded-full text-caption" onClick={() => setShowGuideModal(false)}>
                  Tutup Panduan
                </Button>
              </div>
            </div>
          </div>
        </Show>

        {/* Modal Buka Akses / Reset Ujian Peserta */}
        <Show when={showResetModal()}>
          <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
            <div class="max-w-md w-full bg-pearl dark:bg-secondary-900 rounded-3xl p-6 border border-secondary-200 dark:border-secondary-800 shadow-2xl space-y-4">
              <div class="flex items-center justify-between border-b border-secondary-100 dark:border-secondary-800 pb-3">
                <h3 class="text-subheadline font-bold text-secondary-900 dark:text-secondary-100 flex items-center gap-2">
                  <span>🔓</span> Buka Akses / Reset Ujian Peserta
                </h3>
                <button
                  type="button"
                  onClick={() => setShowResetModal(false)}
                  class="text-secondary-400 hover:text-secondary-600 p-1 font-bold text-caption"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleResetParticipant} class="space-y-4 text-caption">
                <div class="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-900">
                  <p class="font-semibold text-caption">Catatan Pengawas / Admin:</p>
                  <p class="text-[11px] mt-0.5">
                    Tindakan ini akan mereset status attempt peserta yang terkunci (LOCKED) atau telah selesai
                    (SUBMITTED/GRADED) agar peserta dapat memulai kembali pengerjaan dari awal.
                  </p>
                </div>

                <div>
                  <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                    Jadwal Sesi Ujian:
                  </label>
                  <select
                    value={resetScheduleId() || ''}
                    onChange={(e) => setResetScheduleId(Number(e.currentTarget.value))}
                    class="w-full px-3.5 py-2.5 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 focus:ring-2 focus:ring-action"
                    required
                  >
                    <For each={schedules()}>
                      {(s) => (
                        <option value={s.id}>
                          {s.examJudul} - {s.namaSesi} (Token: {s.tokenRuang})
                        </option>
                      )}
                    </For>
                  </select>
                </div>

                <div>
                  <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                    NIM / Nomor Peserta / Email:
                  </label>
                  <input
                    type="text"
                    value={resetNomorPeserta()}
                    onInput={(e) => setResetNomorPeserta(e.currentTarget.value)}
                    placeholder="Contoh: 2101001 atau admin@simak.id"
                    class="w-full px-3.5 py-2.5 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 focus:ring-2 focus:ring-action font-mono"
                    required
                  />
                </div>

                <div>
                  <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                    Alasan Reset (Opsional):
                  </label>
                  <input
                    type="text"
                    value={resetReason()}
                    onInput={(e) => setResetReason(e.currentTarget.value)}
                    placeholder="Contoh: Kendala teknis peramban / izin pengerjaan ulang"
                    class="w-full px-3.5 py-2.5 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 focus:ring-2 focus:ring-action"
                  />
                </div>

                <div class="flex items-center justify-end gap-2.5 pt-3 mt-3 border-t border-secondary-100 dark:border-secondary-800 shrink-0 sticky bottom-0 bg-pearl dark:bg-secondary-900 pb-1">
                  <Button
                    type="button"
                    variant="secondary"
                    class="rounded-full text-caption"
                    onClick={() => setShowResetModal(false)}
                    disabled={isResetting()}
                  >
                    Batal
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    class="rounded-full text-caption font-semibold"
                    disabled={isResetting()}
                  >
                    {isResetting() ? 'Memproses Reset...' : 'Buka Akses Kembali'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        </Show>

        {/* Modal Pengaturan Hasil & Passing Grade */}
        <Show when={showSettingsModal() && selectedSchedule()}>
          <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
            <div class="max-w-lg w-full max-h-[90vh] bg-pearl dark:bg-secondary-900 rounded-3xl p-6 border border-secondary-200 dark:border-secondary-800 shadow-2xl flex flex-col overflow-hidden">
              <div class="flex items-center justify-between border-b border-secondary-100 dark:border-secondary-800 pb-3 shrink-0">
                <h3 class="text-subheadline font-bold text-secondary-900 dark:text-secondary-100 flex items-center gap-2">
                  <span>⚙️</span> Opsi Tampilan Nilai & Passing Grade
                </h3>
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(false)}
                  class="text-secondary-400 hover:text-secondary-600 p-1 font-bold text-caption"
                >
                  ✕
                </button>
              </div>

              <div class="p-3.5 my-3 rounded-2xl bg-secondary-100/70 dark:bg-secondary-800/60 text-caption text-secondary-700 dark:text-secondary-300 shrink-0">
                <span class="font-bold text-secondary-900 dark:text-secondary-100 block">
                  {selectedSchedule()?.examJudul}
                </span>
                <span class="text-secondary-500 text-[11px]">
                  Sesi: {selectedSchedule()?.namaSesi} • Token: {selectedSchedule()?.tokenRuang}
                </span>
              </div>

              <form
                id="cbt-session-settings-form"
                onSubmit={handleSaveSettings}
                class="flex-1 overflow-y-auto pr-2 space-y-4 text-caption pb-2"
              >
                {/* 1. Pengaturan Jadwal & Waktu Pelaksanaan */}
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-secondary-50 dark:bg-secondary-800/40 border border-secondary-200/80 dark:border-secondary-700/80">
                  <div>
                    <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                      Waktu Mulai Sesi:
                    </label>
                    <input
                      type="datetime-local"
                      value={settingsWaktuMulai()}
                      onInput={(e) => setSettingsWaktuMulai(e.currentTarget.value)}
                      class="w-full px-3 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-caption focus:ring-2 focus:ring-action"
                      required
                    />
                  </div>
                  <div>
                    <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                      Waktu Selesai Sesi:
                    </label>
                    <input
                      type="datetime-local"
                      value={settingsWaktuSelesai()}
                      onInput={(e) => setSettingsWaktuSelesai(e.currentTarget.value)}
                      class="w-full px-3 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-caption focus:ring-2 focus:ring-action"
                      required
                    />
                  </div>
                  <div>
                    <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                      Durasi Ujian:
                    </label>
                    <div class="flex items-center gap-2">
                      <input
                        type="number"
                        min="1"
                        max="600"
                        value={settingsDurasiMenit()}
                        onInput={(e) => setSettingsDurasiMenit(Number(e.currentTarget.value) || 90)}
                        class="w-full px-3 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 font-bold focus:ring-2 focus:ring-action"
                        required
                      />
                      <span class="text-[11px] text-secondary-500 shrink-0">Menit</span>
                    </div>
                  </div>
                  <div>
                    <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                      Toleransi Gabung:
                    </label>
                    <div class="flex items-center gap-2">
                      <input
                        type="number"
                        min="0"
                        max="180"
                        value={settingsBatasGabungMenit()}
                        onInput={(e) => setSettingsBatasGabungMenit(Number(e.currentTarget.value) || 0)}
                        class="w-full px-3 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 font-bold focus:ring-2 focus:ring-action"
                        required
                      />
                      <span class="text-[11px] text-secondary-500 shrink-0">Menit</span>
                    </div>
                    <span class="text-[10px] text-secondary-400 block mt-0.5">0 = Tanpa batas</span>
                  </div>
                </div>

                {/* 2. Visibilitas Nilai */}
                <div>
                  <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-2">
                    Tampilan Nilai ke Peserta:
                  </label>
                  <div class="space-y-2">
                    <label
                      class={`flex items-start gap-3 p-3 rounded-2xl border transition cursor-pointer ${
                        settingsVisibility() === 'IMMEDIATE'
                          ? 'border-action bg-action/5 dark:border-action dark:bg-action/10'
                          : 'border-secondary-200 dark:border-secondary-700 hover:bg-secondary-50 dark:hover:bg-secondary-800/50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="visibility"
                        value="IMMEDIATE"
                        checked={settingsVisibility() === 'IMMEDIATE'}
                        onChange={() => setSettingsVisibility('IMMEDIATE')}
                        class="mt-1 text-action focus:ring-action"
                      />
                      <div>
                        <div class="font-bold text-secondary-900 dark:text-secondary-100">Langsung Ditampilkan</div>
                        <div class="text-[11px] text-secondary-500 leading-relaxed">
                          Peserta dapat melihat perolehan skor objektif sementara & status ambang batas begitu ujian
                          diserahkan.
                        </div>
                      </div>
                    </label>

                    <label
                      class={`flex items-start gap-3 p-3 rounded-2xl border transition cursor-pointer ${
                        settingsVisibility() === 'AFTER_SESSION_END'
                          ? 'border-action bg-action/5 dark:border-action dark:bg-action/10'
                          : 'border-secondary-200 dark:border-secondary-700 hover:bg-secondary-50 dark:hover:bg-secondary-800/50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="visibility"
                        value="AFTER_SESSION_END"
                        checked={settingsVisibility() === 'AFTER_SESSION_END'}
                        onChange={() => setSettingsVisibility('AFTER_SESSION_END')}
                        class="mt-1 text-action focus:ring-action"
                      />
                      <div>
                        <div class="font-bold text-secondary-900 dark:text-secondary-100">Setelah Sesi Berakhir</div>
                        <div class="text-[11px] text-secondary-500 leading-relaxed">
                          Nilai baru dapat dilihat peserta setelah waktu sesi ujian selesai secara menyeluruh.
                        </div>
                      </div>
                    </label>

                    <label
                      class={`flex items-start gap-3 p-3 rounded-2xl border transition cursor-pointer ${
                        settingsVisibility() === 'HIDDEN'
                          ? 'border-action bg-action/5 dark:border-action dark:bg-action/10'
                          : 'border-secondary-200 dark:border-secondary-700 hover:bg-secondary-50 dark:hover:bg-secondary-800/50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="visibility"
                        value="HIDDEN"
                        checked={settingsVisibility() === 'HIDDEN'}
                        onChange={() => setSettingsVisibility('HIDDEN')}
                        class="mt-1 text-action focus:ring-action"
                      />
                      <div>
                        <div class="font-bold text-secondary-900 dark:text-secondary-100">Disembunyikan (Rahasia)</div>
                        <div class="text-[11px] text-secondary-500 leading-relaxed">
                          Nilai tidak diperlihatkan ke peserta. Hasil resmi diumumkan tersendiri oleh Dosen/Panitia
                          Ujian.
                        </div>
                      </div>
                    </label>
                  </div>
                </div>

                {/* 2. Passing Grade */}
                <div>
                  <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                    Nilai Ambang Batas Kelulusan (Passing Grade):
                  </label>
                  <div class="flex items-center gap-3">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      value={settingsPassingGrade()}
                      onInput={(e) => setSettingsPassingGrade(Number(e.currentTarget.value) || 0)}
                      class="w-32 px-3.5 py-2.5 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 focus:ring-2 focus:ring-action font-bold text-base"
                      required
                    />
                    <span class="text-caption text-secondary-500">Poin (Skala 0 - 100)</span>
                  </div>
                  <span class="text-[11px] text-secondary-400 mt-1 block">
                    Peserta dengan skor di bawah nilai ini akan berstatus "BELUM MEMENUHI AMBANG BATAS".
                  </span>
                </div>

                {/* 3. Catatan Profesional */}
                <div class="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                  <div class="font-bold text-amber-900 dark:text-amber-200 mb-1 flex items-center gap-1.5">
                    <span>ℹ️</span> Catatan Profesional Koreksi Esai:
                  </div>
                  Sistem SIMAK secara otomatis mencantumkan pernyataan resmi pada layar peserta bahwa nilai yang
                  ditampilkan bersifat sementara, khususnya bila naskah ujian memuat butir soal esai yang masih
                  membutuhkan penilaian manual oleh pengampu.
                </div>
              </form>

              <div class="flex items-center justify-end gap-2.5 pt-3.5 mt-2 border-t border-secondary-100 dark:border-secondary-800 shrink-0 bg-pearl dark:bg-secondary-900">
                <Button
                  type="button"
                  variant="secondary"
                  class="rounded-full text-caption"
                  onClick={() => setShowSettingsModal(false)}
                  disabled={isSavingSettings()}
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  form="cbt-session-settings-form"
                  variant="primary"
                  class="rounded-full text-caption font-semibold"
                  disabled={isSavingSettings()}
                >
                  {isSavingSettings() ? 'Menyimpan...' : 'Simpan Pengaturan'}
                </Button>
              </div>
            </div>
          </div>
        </Show>
      </div>
    </MainLayout>
  );
}
