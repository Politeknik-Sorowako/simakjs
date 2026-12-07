import { useNavigate } from '@solidjs/router';
import { createSignal, For, onMount, Show } from 'solid-js';
import { MainLayout } from '../../components/MainLayout';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { useAuth } from '../../contexts/AuthContext';
import { API_URL } from '../../utils/api';
import { nudgeCbtClientUpdate } from '../../utils/cbt-client-update';
import { getOrCreateCbtDeviceId } from '../../utils/cbt-device';

interface StudentSessionItem {
  scheduleId: number;
  namaSesi: string;
  ruangan: string | null;
  waktuMulai: string;
  waktuSelesai: string | null;
  statusSesi: 'TERJADWAL' | 'BERLANGSUNG' | 'SELESAI' | 'DITUTUP';
  examJudul: string;
  examKode: string;
  durasiMenit: number;
  passingGrade: number;
  contextType: string;
  attemptStatus: 'NOT_STARTED' | 'IN_PROGRESS' | 'LOCKED' | 'SUBMITTED' | 'GRADED' | 'DISQUALIFIED';
  startedAt: string | null;
  submittedAt: string | null;
  objectiveScore: number | null;
  essayScore: number | null;
  finalScore: number | null;
  rawScore?: number | null;
  maxScore?: number;
  scaledScore?: number | null;
  isPassed: boolean | null;
  isScoreVisible: boolean;
  isAssignmentMode?: boolean;
  deadlineOnly?: boolean;
  tokenRuang?: string;
  canEnterExam?: boolean;
  isWindowExpired?: boolean;
}

interface StudentSessionsData {
  studentInfo: {
    nama: string;
    nim: string;
  };
  upcoming: StudentSessionItem[];
  history: StudentSessionItem[];
}

export default function CbtStudentDashboard() {
  const auth = useAuth();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = createSignal<'upcoming' | 'history'>('upcoming');
  const [data, setData] = createSignal<StudentSessionsData | null>(null);
  const [loading, setLoading] = createSignal(true);
  const [error, setError] = createSignal('');
  const [tokenInputs, setTokenInputs] = createSignal<Record<number, string>>({});
  const [enteringScheduleId, setEnteringScheduleId] = createSignal<number | null>(null);
  const [alertModal, setAlertModal] = createSignal<{
    title: string;
    message: string;
    type?: 'warning' | 'error';
  } | null>(null);

  const fetchStudentSessions = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/cbt/student/sessions`, {
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Gagal memuat jadwal ujian CBT.');

      setData(resJson.data);
      setError('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan sistem.');
    } finally {
      setLoading(false);
    }
  };

  onMount(() => {
    nudgeCbtClientUpdate();
    fetchStudentSessions();
  });

  const handleEnterExam = async (schedule: StudentSessionItem) => {
    const inputToken = (schedule.tokenRuang || tokenInputs()[schedule.scheduleId] || '').trim().toUpperCase();
    if (!inputToken) {
      setAlertModal({
        title: 'Token Ruangan Diperlukan',
        message: 'Silakan masukkan Token Ruang Ujian yang diberikan oleh Pengawas di tempat ujian.',
        type: 'warning',
      });
      return;
    }

    setEnteringScheduleId(schedule.scheduleId);
    try {
      const currentUser = auth.user();
      const deviceId = getOrCreateCbtDeviceId();
      const payload: Record<string, unknown> = {
        tokenRuang: inputToken,
        deviceFingerprint: deviceId,
      };

      if (currentUser) {
        payload.simakUserId = currentUser.id;
        payload.identifier = currentUser.email;
      }

      const res = await fetch(`${API_URL}/cbt/portal/auth/login`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'x-cbt-device-id': deviceId,
        },
        body: JSON.stringify(payload),
      });

      const loginData = await res.json();
      if (!res.ok) {
        throw new Error(loginData.error || loginData.message || 'Gagal masuk ke ruang ujian.');
      }

      sessionStorage.setItem('cbt_session_data', JSON.stringify(loginData));
      sessionStorage.setItem('cbt_session_token', loginData.sessionToken as string);

      navigate('/cbt/exam');
    } catch (err: unknown) {
      setAlertModal({
        title: 'Gagal Masuk Ruang Ujian',
        message: err instanceof Error ? err.message : 'Gagal mengakses ruang ujian.',
        type: 'error',
      });
    } finally {
      setEnteringScheduleId(null);
    }
  };

  const formatDatetime = (dtStr?: string | null) => {
    if (!dtStr) return '-';
    const d = new Date(dtStr);
    return d.toLocaleString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <MainLayout>
      <div class="space-y-6 pb-12">
        {/* Header Section */}
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200/80 dark:border-secondary-800 pb-5">
          <div>
            <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 text-caption font-semibold mb-2 border border-blue-200/60">
              <span class="w-2 h-2 rounded-full bg-blue-600 animate-pulse" />
              Portal Ujian CBT Mahasiswa
            </div>
            <h1 class="text-title-1 font-bold text-secondary-900 dark:text-secondary-100 tracking-tight">
              Jadwal & Riwayat Ujian CBT
            </h1>
            <p class="text-caption text-secondary-500 dark:text-secondary-400 mt-0.5">
              Pantau jadwal ujian perkuliahan yang akan datang dan periksa riwayat perolehan skor ujian online Anda.
            </p>
          </div>

          <div class="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              class="rounded-full text-caption"
              onClick={() => fetchStudentSessions()}
            >
              🔄 Segarkan
            </Button>
          </div>
        </div>

        {/* Ringkasan Statistik Siswa */}
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div class="p-5 rounded-3xl bg-pearl dark:bg-secondary-900 border border-secondary-200/80 dark:border-secondary-800 shadow-sm">
            <span class="text-caption text-secondary-500 font-medium">Sesi Akan Datang / Aktif</span>
            <div class="text-title-2 font-bold text-blue-600 dark:text-blue-400 mt-1">
              {data()?.upcoming.length || 0}
            </div>
            <span class="text-caption text-secondary-400 text-[11px] mt-0.5 block">Jadwal siap dikerjakan</span>
          </div>

          <div class="p-5 rounded-3xl bg-pearl dark:bg-secondary-900 border border-secondary-200/80 dark:border-secondary-800 shadow-sm">
            <span class="text-caption text-secondary-500 font-medium">Ujian Selesai Diikuti</span>
            <div class="text-title-2 font-bold text-emerald-600 dark:text-emerald-400 mt-1">
              {data()?.history.length || 0}
            </div>
            <span class="text-caption text-secondary-400 text-[11px] mt-0.5 block">Riwayat pengerjaan</span>
          </div>

          <div class="p-5 rounded-3xl bg-pearl dark:bg-secondary-900 border border-secondary-200/80 dark:border-secondary-800 shadow-sm">
            <span class="text-caption text-secondary-500 font-medium">Akun Mahasiswa</span>
            <div class="text-body font-bold text-secondary-900 dark:text-secondary-100 mt-1 truncate">
              {data()?.studentInfo.nama || 'Civitas SIMAK'}
            </div>
            <span class="text-caption text-secondary-400 text-[11px] mt-0.5 block">
              NIM: {data()?.studentInfo.nim || '-'}
            </span>
          </div>
        </div>

        {/* Error Alert */}
        <Show when={error()}>
          <div class="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-caption font-semibold">
            {error()}
          </div>
        </Show>

        {/* Tabs Control */}
        <div class="flex items-center gap-2 border-b border-secondary-200 dark:border-secondary-800 pb-2">
          <button
            type="button"
            onClick={() => setActiveTab('upcoming')}
            class={`px-5 py-2 rounded-full text-caption font-semibold transition active:scale-95 ${
              activeTab() === 'upcoming'
                ? 'bg-action text-white shadow-sm'
                : 'bg-secondary-100 text-secondary-700 hover:bg-secondary-200 dark:bg-secondary-800 dark:text-secondary-300'
            }`}
          >
            📅 Sesi Akan Datang & Berlangsung ({data()?.upcoming.length || 0})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            class={`px-5 py-2 rounded-full text-caption font-semibold transition active:scale-95 ${
              activeTab() === 'history'
                ? 'bg-action text-white shadow-sm'
                : 'bg-secondary-100 text-secondary-700 hover:bg-secondary-200 dark:bg-secondary-800 dark:text-secondary-300'
            }`}
          >
            📜 Riwayat Ujian Diikuti ({data()?.history.length || 0})
          </button>
        </div>

        {/* Tab 1: Upcoming Sessions */}
        <Show when={activeTab() === 'upcoming'}>
          <Show
            when={!loading()}
            fallback={<div class="p-12 text-center text-secondary-400 text-caption">Memuat jadwal ujian...</div>}
          >
            <Show
              when={(data()?.upcoming || []).length > 0}
              fallback={
                <div class="p-12 text-center text-secondary-400 text-caption bg-pearl dark:bg-secondary-900 rounded-3xl border border-secondary-200/80 dark:border-secondary-800">
                  Tidak ada jadwal ujian CBT yang akan datang atau aktif saat ini.
                </div>
              }
            >
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <For each={data()?.upcoming}>
                  {(item) => (
                    <div class="p-6 rounded-3xl bg-pearl dark:bg-secondary-900 border border-secondary-200/80 dark:border-secondary-800 shadow-sm flex flex-col justify-between gap-4">
                      <div class="space-y-2">
                        <div class="flex items-center justify-between gap-2">
                          <span
                            class={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider ${
                              item.statusSesi === 'BERLANGSUNG'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300'
                                : 'bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/40 dark:text-blue-300'
                            }`}
                          >
                            {item.statusSesi}
                          </span>
                          <span class="text-[11px] px-2 py-0.5 rounded-md bg-action/10 text-action font-semibold">
                            {item.durasiMenit} Menit
                          </span>
                        </div>

                        <h3 class="text-body font-bold text-secondary-900 dark:text-secondary-100">{item.examJudul}</h3>
                        <p class="text-caption text-secondary-500 dark:text-secondary-400 font-medium">
                          {item.namaSesi} • Ruangan: {item.ruangan || 'Online / Fleksibel'}
                        </p>

                        <div class="p-3 rounded-2xl bg-secondary-50 dark:bg-secondary-800/60 border border-secondary-200/60 dark:border-secondary-700/60 text-caption space-y-1">
                          <div class="flex justify-between text-secondary-600 dark:text-secondary-300">
                            <span>Waktu Mulai:</span>
                            <span class="font-semibold">{formatDatetime(item.waktuMulai)}</span>
                          </div>
                          <div class="flex justify-between text-secondary-600 dark:text-secondary-300">
                            <span>Batas Selesai:</span>
                            <span class="font-semibold">
                              {item.waktuSelesai ? formatDatetime(item.waktuSelesai) : 'Tanpa batas (ditutup pengawas)'}
                            </span>
                          </div>
                          <div class="flex justify-between text-secondary-600 dark:text-secondary-300">
                            <span>Passing Grade:</span>
                            <span class="font-bold text-action">{item.passingGrade}</span>
                          </div>
                        </div>
                      </div>

                      {/* Kontrol Masuk Ujian */}
                      <div class="pt-3 border-t border-secondary-100 dark:border-secondary-800 flex flex-col gap-2.5">
                        <Show
                          when={item.isAssignmentMode}
                          fallback={
                            <Show
                              when={item.statusSesi === 'BERLANGSUNG'}
                              fallback={
                                <div class="text-center py-2 text-[11px] text-secondary-400 font-medium bg-secondary-100/50 dark:bg-secondary-800/40 rounded-xl">
                                  ⏳ Sesi belum dibuka oleh Pengawas / Jadwal Terjadwal
                                </div>
                              }
                            >
                              <div class="space-y-1.5">
                                <div class="flex items-center gap-2">
                                  <input
                                    type="text"
                                    placeholder="Minta Token pada Pengawas..."
                                    value={tokenInputs()[item.scheduleId] || ''}
                                    onInput={(e) => {
                                      setTokenInputs({
                                        ...tokenInputs(),
                                        [item.scheduleId]: e.currentTarget.value.toUpperCase(),
                                      });
                                    }}
                                    class="flex-1 px-3.5 py-2 text-caption font-mono font-bold uppercase tracking-wider rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 focus:outline-none focus:ring-2 focus:ring-action"
                                  />
                                  <Button
                                    variant="primary"
                                    class="rounded-full text-caption font-semibold px-5"
                                    disabled={enteringScheduleId() === item.scheduleId}
                                    onClick={() => handleEnterExam(item)}
                                  >
                                    {enteringScheduleId() === item.scheduleId ? 'Memasuki...' : 'Mulai / Masuk Ujian'}
                                  </Button>
                                </div>
                                <span class="text-[11px] text-secondary-500 dark:text-secondary-400 block">
                                  🔒 Minta 6 digit token ruang ujian kepada Pengawas di ruangan Anda.
                                </span>
                              </div>
                            </Show>
                          }
                        >
                          <div class="space-y-2">
                            <div class="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-medium border border-blue-200 dark:border-blue-800 flex items-center justify-between">
                              <span>
                                📋 Penugasan Mandiri (Batas Akhir:{' '}
                                {item.waktuSelesai ? formatDatetime(item.waktuSelesai) : 'Tanpa batas waktu sesi'})
                              </span>
                              <span class="text-[11px] font-bold">Tanpa Pengawas</span>
                            </div>
                            <Button
                              variant="primary"
                              class="w-full rounded-full text-caption font-semibold py-2.5 bg-action hover:bg-action-focus text-white"
                              disabled={enteringScheduleId() === item.scheduleId}
                              onClick={() => handleEnterExam(item)}
                            >
                              {enteringScheduleId() === item.scheduleId
                                ? 'Memasuki Penugasan...'
                                : '📝 Mulai / Lanjutkan Penugasan'}
                            </Button>
                          </div>
                        </Show>
                      </div>
                    </div>
                  )}
                </For>
              </div>
            </Show>
          </Show>
        </Show>

        {/* Tab 2: History Sessions */}
        <Show when={activeTab() === 'history'}>
          <Show
            when={!loading()}
            fallback={<div class="p-12 text-center text-secondary-400 text-caption">Memuat riwayat ujian...</div>}
          >
            <Show
              when={(data()?.history || []).length > 0}
              fallback={
                <div class="p-12 text-center text-secondary-400 text-caption bg-pearl dark:bg-secondary-900 rounded-3xl border border-secondary-200/80 dark:border-secondary-800">
                  Belum ada riwayat ujian CBT yang pernah diikuti.
                </div>
              }
            >
              <div class="space-y-3">
                <For each={data()?.history}>
                  {(item) => (
                    <div class="p-5 rounded-3xl bg-pearl dark:bg-secondary-900 border border-secondary-200/80 dark:border-secondary-800 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div class="space-y-1 flex-1">
                        <div class="flex items-center gap-2 flex-wrap">
                          <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-secondary-100 text-secondary-700 dark:bg-secondary-800 dark:text-secondary-300 uppercase">
                            {item.attemptStatus}
                          </span>
                          <span class="px-2 py-0.5 rounded-md bg-action/10 text-action text-[11px] font-semibold">
                            {item.contextType}
                          </span>
                          <h4 class="text-body font-bold text-secondary-900 dark:text-secondary-100">
                            {item.examJudul}
                          </h4>
                        </div>
                        <p class="text-caption text-secondary-500 dark:text-secondary-400">
                          {item.namaSesi} • Dikumpulkan: {formatDatetime(item.submittedAt || item.waktuSelesai)} •
                          Passing Grade: <span class="font-bold text-action">{item.passingGrade}</span>
                        </p>
                      </div>

                      {/* Display Score */}
                      <div class="flex items-center gap-4 shrink-0">
                        <Show
                          when={item.isScoreVisible && item.finalScore !== null}
                          fallback={
                            <div class="text-right">
                              <span class="text-caption text-secondary-400 block font-medium">Status Nilai:</span>
                              <span class="text-[11px] px-2.5 py-1 rounded-full bg-secondary-100 text-secondary-600 dark:bg-secondary-800 dark:text-secondary-400 font-semibold">
                                Diumumkan Panitia / Menunggu Koreksi
                              </span>
                            </div>
                          }
                        >
                          <div class="text-right">
                            <span class="text-caption text-secondary-500 block text-[11px]">Nilai (Skala 0-100):</span>
                            <div class="text-title-2 font-bold text-action">
                              {item.scaledScore !== null && item.scaledScore !== undefined
                                ? item.scaledScore.toFixed(2)
                                : item.finalScore}
                            </div>
                            <Show when={item.maxScore}>
                              <div class="text-[11px] text-secondary-400 font-mono">
                                Total Skor: {item.finalScore} / {item.maxScore} Poin
                              </div>
                            </Show>
                            <span
                              class={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold mt-1 ${
                                item.isPassed
                                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                                  : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                              }`}
                            >
                              {item.isPassed ? 'LULUS' : 'BELUM MEMENUHI'}
                            </span>
                          </div>
                        </Show>
                      </div>
                    </div>
                  )}
                </For>
              </div>
            </Show>
          </Show>
        </Show>
      </div>

      {/* Modal Peringatan / Kendala */}
      <Modal
        show={Boolean(alertModal())}
        onClose={() => setAlertModal(null)}
        title={alertModal()?.title || 'Pemberitahuan'}
        maxWidth="sm"
      >
        <div class="space-y-4">
          <div
            class={`flex items-start gap-3 p-4 rounded-2xl border text-caption ${
              alertModal()?.type === 'error'
                ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-900'
                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-900'
            }`}
          >
            <span class="text-xl leading-none">{alertModal()?.type === 'error' ? '⚠️' : 'ℹ️'}</span>
            <p class="leading-relaxed">{alertModal()?.message}</p>
          </div>

          <div class="flex items-center justify-end pt-2 border-t border-secondary-200 dark:border-secondary-800">
            <Button type="button" variant="primary" class="rounded-full px-5 py-2" onClick={() => setAlertModal(null)}>
              Mengerti
            </Button>
          </div>
        </div>
      </Modal>
    </MainLayout>
  );
}
