import { A, useParams } from '@solidjs/router';
import { createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { MainLayout } from '../../components/MainLayout';
import { Button } from '../../components/ui/Button';
import { API_URL } from '../../utils/api';

interface ProctorData {
  schedule: {
    id: number;
    namaSesi: string;
    ruangan: string | null;
    waktuMulai: string;
    waktuSelesai: string;
    tokenRuang: string;
    tokenUpdatedAt: string;
    statusSesi: string;
    examJudul: string;
    examKode: string;
    durasiMenit: number;
    maxCheatViolations: number;
  };
  statistics: {
    totalParticipants: number;
    notStarted: number;
    inProgress: number;
    locked: number;
    submitted: number;
  };
  participants: Array<{
    participantId: number;
    nomorPeserta: string;
    namaLengkap: string;
    tipePeserta: string;
    email: string | null;
    instansiAtauProdi: string | null;
    attempt: {
      id: number;
      status: string;
      startedAt: string | null;
      expiresAt: string | null;
      submittedAt: string | null;
      remainingSeconds: number;
      cheatViolationCount: number;
      lockReason: string | null;
      answeredCount: number;
      totalQuestions: number;
      objectiveScore: number | null;
      essayScore: number | null;
      finalScore: number | null;
      isPassed: boolean | null;
      ipAddress: string | null;
      deviceFingerprint: string | null;
    } | null;
  }>;
}

interface CheatLogItem {
  id: number;
  eventType: string;
  keterangan: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export default function CbtLiveProctor() {
  const params = useParams();
  const scheduleId = params.scheduleId;

  const [data, setData] = createSignal<ProctorData | null>(null);
  const [loading, setLoading] = createSignal(true);
  const [error, setError] = createSignal('');
  const [autoRefresh, setAutoRefresh] = createSignal(true);
  const [searchQuery, setSearchQuery] = createSignal('');
  const [statusFilter, setStatusFilter] = createSignal<'ALL' | 'IN_PROGRESS' | 'LOCKED' | 'SUBMITTED' | 'NOT_STARTED'>(
    'ALL',
  );

  // Modal State untuk Audit Pelanggaran
  const [activeCheatAttemptId, setActiveCheatAttemptId] = createSignal<number | null>(null);
  const [cheatLogs, setCheatLogs] = createSignal<CheatLogItem[]>([]);
  const [loadingLogs, setLoadingLogs] = createSignal(false);

  // Modal Tambah Waktu
  const [extraTimeAttemptId, setExtraTimeAttemptId] = createSignal<number | null>(null);
  const [extraMinutes, setExtraMinutes] = createSignal(10);
  const [extraTimeReason, setExtraTimeReason] = createSignal('');
  const [isSubmittingAction, setIsSubmittingAction] = createSignal(false);

  let pollTimer: number | undefined;

  const fetchRoomData = async () => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor`, {
        credentials: 'include',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });

      let resJson: Record<string, unknown> | null = null;
      try {
        resJson = (await res.json()) as Record<string, unknown>;
      } catch {
        // non-json
      }

      if (!res.ok) {
        throw new Error((resJson?.error as string) || `Gagal mengambil data pengawasan ujian (${res.status}).`);
      }

      setData(resJson?.data as unknown as ProctorData);
      setError('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan sistem.');
    } finally {
      setLoading(false);
    }
  };

  onMount(() => {
    fetchRoomData();

    // Auto-refresh interval setiap 6 detik
    pollTimer = window.setInterval(() => {
      if (autoRefresh()) {
        fetchRoomData();
      }
    }, 6000);
  });

  onCleanup(() => {
    if (pollTimer) clearInterval(pollTimer);
  });

  // Handler Buka Kunci Peserta
  const handleUnlock = async (attemptId: number, nama: string) => {
    if (!confirm(`Buka kunci layar untuk peserta ${nama}? Peserta akan dapat melanjutkan pengerjaan.`)) {
      return;
    }

    setIsSubmittingAction(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor/unlock`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ attemptId, reason: 'Pengawas verifikasi situasi ruang' }),
      });

      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Gagal membuka kunci.');

      await fetchRoomData();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal membuka kunci');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Handler Tambah Waktu
  const handleAddExtraTime = async () => {
    setIsSubmittingAction(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor/extra-time`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          attemptId: extraTimeAttemptId() || undefined,
          extraMinutes: extraMinutes(),
          reason: extraTimeReason() || undefined,
        }),
      });

      let resJson: Record<string, unknown> | null = null;
      try {
        resJson = (await res.json()) as Record<string, unknown>;
      } catch {
        // non-json
      }
      if (!res.ok) throw new Error((resJson?.error as string) || 'Gagal menambahkan waktu.');

      setExtraTimeAttemptId(null);
      await fetchRoomData();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal menambah waktu');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Handler Kumpulkan Paksa
  const handleForceSubmit = async (attemptId: number, nama: string) => {
    if (!confirm(`PERINGATAN: Kumpulkan paksa ujian untuk ${nama}? Jawaban akan langsung dikunci dan dinilai.`)) {
      return;
    }

    setIsSubmittingAction(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor/force-submit`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ attemptId, reason: 'Waktu ujian selesai / Instruksi pengawas' }),
      });

      let resJson: Record<string, unknown> | null = null;
      try {
        resJson = (await res.json()) as Record<string, unknown>;
      } catch {
        // non-json
      }
      if (!res.ok) throw new Error((resJson?.error as string) || 'Gagal mengumpulkan ujian.');

      await fetchRoomData();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal force submit');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Handler Reset Sesi
  const handleResetAttempt = async (attemptId: number, nama: string) => {
    const reason = prompt(`Masukkan alasan me-reset sesi ujian ${nama} (Peserta akan mengulang dari awal):`);
    if (!reason || reason.trim().length < 3) return;

    setIsSubmittingAction(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor/reset-attempt`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ attemptId, reason }),
      });

      let resJson: Record<string, unknown> | null = null;
      try {
        resJson = (await res.json()) as Record<string, unknown>;
      } catch {
        // non-json
      }
      if (!res.ok) throw new Error((resJson?.error as string) || 'Gagal me-reset sesi.');

      await fetchRoomData();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal reset');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Handler Buka Modal Cheat Logs
  const handleViewCheatLogs = async (attemptId: number) => {
    setActiveCheatAttemptId(attemptId);
    setLoadingLogs(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor/attempts/${attemptId}/cheat-logs`, {
        credentials: 'include',
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      let resJson: Record<string, unknown> | null = null;
      try {
        resJson = (await res.json()) as Record<string, unknown>;
      } catch {
        // non-json
      }
      if (res.ok && resJson?.data) {
        setCheatLogs(resJson.data as unknown as CheatLogItem[]);
      }
    } catch {
      setCheatLogs([]);
    } finally {
      setLoadingLogs(false);
    }
  };

  // Handler Regenerate Room Token
  const handleRegenerateToken = async () => {
    if (!confirm('Perbarui Token Ruang Ujian? Peserta yang belum login harus menggunakan token baru.')) {
      return;
    }

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor/regenerate-token`, {
        method: 'POST',
        credentials: 'include',
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      let resJson: Record<string, unknown> | null = null;
      try {
        resJson = (await res.json()) as Record<string, unknown>;
      } catch {
        // non-json
      }
      if (!res.ok) throw new Error((resJson?.error as string) || 'Gagal update token.');

      await fetchRoomData();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal update token');
    }
  };

  // Filter Peserta
  const filteredParticipants = () => {
    const d = data();
    if (!d) return [];

    return d.participants.filter((p) => {
      // Filter status
      const attStatus = p.attempt ? p.attempt.status : 'NOT_STARTED';
      if (statusFilter() !== 'ALL') {
        if (statusFilter() === 'NOT_STARTED' && p.attempt !== null) return false;
        if (statusFilter() !== 'NOT_STARTED' && attStatus !== statusFilter()) return false;
      }

      // Filter search
      const q = searchQuery().toLowerCase().trim();
      if (!q) return true;

      return (
        p.namaLengkap.toLowerCase().includes(q) ||
        p.nomorPeserta.toLowerCase().includes(q) ||
        (p.email && p.email.toLowerCase().includes(q))
      );
    });
  };

  const formatTimer = (seconds: number) => {
    if (seconds <= 0) return '00:00:00';
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <MainLayout>
      <div class="space-y-6 pb-12">
        {/* Header Ruang Pengawas */}
        <div class="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200/80 pb-5">
          <div>
            <div class="flex items-center gap-2 mb-1">
              <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200/60">
                Live Proctoring Room
              </span>
              <span class="text-xs text-slate-500">• Ruangan: {data()?.schedule.ruangan || 'Online / Fleksibel'}</span>
            </div>
            <h1 class="text-2xl font-bold tracking-tight text-slate-900">
              {data()?.schedule.namaSesi || 'Memuat Sesi Ujian...'}
            </h1>
            <p class="text-sm text-slate-500 mt-0.5">
              Paket Soal: <span class="font-medium text-slate-700">{data()?.schedule.examJudul}</span> (
              {data()?.schedule.examKode})
            </p>
          </div>

          <div class="flex items-center gap-3">
            <A
              href={`/cbt/grading/${scheduleId}`}
              class="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-semibold text-slate-700 bg-white border border-slate-200/80 hover:bg-slate-50 shadow-sm transition-all"
            >
              <span>📊</span>
              <span>Rekap Nilai & Koreksi</span>
            </A>

            <button
              type="button"
              onClick={() => setAutoRefresh(!autoRefresh())}
              class={`inline-flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-medium border transition-all ${
                autoRefresh()
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 shadow-sm'
                  : 'bg-slate-100 text-slate-600 border-slate-200'
              }`}
            >
              <span class={`h-2 w-2 rounded-full ${autoRefresh() ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
              <span>{autoRefresh() ? 'Live Sync Aktif' : 'Sync Dijeda'}</span>
            </button>
          </div>
        </div>

        {/* Error Alert */}
        <Show when={error()}>
          <div class="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">{error()}</div>
        </Show>

        <Show when={!loading()} fallback={<div class="p-8 text-center text-slate-500">Memuat data pengawas...</div>}>
          {/* Card Info Token & Statistik */}
          <div class="grid grid-cols-1 lg:grid-cols-4 gap-4">
            {/* Card Token Ruang */}
            <div class="p-5 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white shadow-sm flex flex-col justify-between">
              <div>
                <span class="text-xs font-medium text-blue-100 uppercase tracking-wider">Token Ruang Ujian</span>
                <div class="mt-2 flex items-center justify-between">
                  <span class="text-3xl font-mono font-bold tracking-widest">{data()?.schedule.tokenRuang}</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(data()?.schedule.tokenRuang || '');
                      alert('Token ruang berhasil disalin!');
                    }}
                    class="p-2 rounded-xl bg-white/10 hover:bg-white/20 transition-all text-xs"
                    title="Salin Token"
                  >
                    📋 Salin
                  </button>
                </div>
              </div>
              <div class="mt-4 pt-3 border-t border-white/15 flex items-center justify-between text-xs text-blue-100">
                <span>Batas Toleransi: {data()?.schedule.maxCheatViolations}x keluar</span>
                <button
                  type="button"
                  onClick={handleRegenerateToken}
                  class="underline hover:text-white transition-colors"
                >
                  Ganti Token
                </button>
              </div>
            </div>

            {/* Statistik Peserta Mengerjakan */}
            <div class="p-5 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex flex-col justify-between">
              <div class="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wider">
                <span>Sedang Mengerjakan</span>
                <span class="h-2 w-2 rounded-full bg-blue-500 animate-pulse" />
              </div>
              <div class="mt-3 flex items-baseline gap-2">
                <span class="text-3xl font-bold text-slate-900">{data()?.statistics.inProgress || 0}</span>
                <span class="text-xs text-slate-500">dari {data()?.statistics.totalParticipants} peserta</span>
              </div>
              <div class="mt-3 text-xs text-slate-500">
                Belum mulai: <span class="font-medium text-slate-700">{data()?.statistics.notStarted}</span>
              </div>
            </div>

            {/* Statistik Peserta Terkunci (Warning) */}
            <div
              class={`p-5 rounded-2xl border shadow-sm flex flex-col justify-between transition-all ${
                (data()?.statistics.locked || 0) > 0
                  ? 'bg-amber-50/60 border-amber-300'
                  : 'bg-white border-slate-200/80'
              }`}
            >
              <div class="flex items-center justify-between text-xs font-semibold uppercase tracking-wider">
                <span class={(data()?.statistics.locked || 0) > 0 ? 'text-amber-800' : 'text-slate-500'}>
                  Layar Terkunci
                </span>
                <Show when={(data()?.statistics.locked || 0) > 0}>
                  <span class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-amber-500 text-white">
                    Perlu Tindakan
                  </span>
                </Show>
              </div>
              <div class="mt-3 flex items-baseline gap-2">
                <span
                  class={`text-3xl font-bold ${(data()?.statistics.locked || 0) > 0 ? 'text-amber-700' : 'text-slate-900'}`}
                >
                  {data()?.statistics.locked || 0}
                </span>
                <span class="text-xs text-slate-500">peserta melanggar</span>
              </div>
              <div class="mt-3 text-xs text-slate-500">Pindah tab / keluar fullscreen melebihi batas</div>
            </div>

            {/* Statistik Peserta Selesai */}
            <div class="p-5 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex flex-col justify-between">
              <div class="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wider">
                <span>Sudah Mengumpulkan</span>
                <span class="text-emerald-500 font-bold">✓</span>
              </div>
              <div class="mt-3 flex items-baseline gap-2">
                <span class="text-3xl font-bold text-slate-900">{data()?.statistics.submitted || 0}</span>
                <span class="text-xs text-emerald-600 font-medium">selesai</span>
              </div>
              <div class="mt-3 text-xs text-slate-500 flex justify-between items-center">
                <span>Durasi: {data()?.schedule.durasiMenit} Menit</span>
                <button
                  type="button"
                  onClick={() => {
                    setExtraTimeAttemptId(null);
                    setExtraMinutes(10);
                  }}
                  class="text-blue-600 font-semibold hover:underline"
                >
                  + Waktu Masal
                </button>
              </div>
            </div>
          </div>

          {/* Filter & Kontrol Tabel */}
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm space-y-4">
            <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
              {/* Capsule Filter Tabs */}
              <div class="inline-flex p-1 bg-slate-100 rounded-full border border-slate-200/60 overflow-x-auto text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setStatusFilter('ALL')}
                  class={`px-4 py-1.5 rounded-full transition-all ${
                    statusFilter() === 'ALL'
                      ? 'bg-white text-slate-900 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Semua ({data()?.statistics.totalParticipants})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('IN_PROGRESS')}
                  class={`px-4 py-1.5 rounded-full transition-all ${
                    statusFilter() === 'IN_PROGRESS'
                      ? 'bg-white text-blue-700 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Mengerjakan ({data()?.statistics.inProgress})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('LOCKED')}
                  class={`px-4 py-1.5 rounded-full transition-all ${
                    statusFilter() === 'LOCKED'
                      ? 'bg-amber-500 text-white shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Terkunci ({data()?.statistics.locked})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('SUBMITTED')}
                  class={`px-4 py-1.5 rounded-full transition-all ${
                    statusFilter() === 'SUBMITTED'
                      ? 'bg-white text-emerald-700 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Selesai ({data()?.statistics.submitted})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('NOT_STARTED')}
                  class={`px-4 py-1.5 rounded-full transition-all ${
                    statusFilter() === 'NOT_STARTED'
                      ? 'bg-white text-slate-900 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Belum Mulai ({data()?.statistics.notStarted})
                </button>
              </div>

              {/* Pencarian Peserta */}
              <div class="relative w-full md:w-72">
                <input
                  type="text"
                  placeholder="Cari nama / NIM peserta..."
                  value={searchQuery()}
                  onInput={(e) => setSearchQuery(e.currentTarget.value)}
                  class="w-full pl-9 pr-4 py-2 text-sm bg-slate-50 border border-slate-200 rounded-full focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                />
                <span class="absolute left-3 top-2.5 text-slate-400 text-sm">🔍</span>
              </div>
            </div>

            {/* Tabel Monitoring Peserta */}
            <div class="overflow-x-auto rounded-xl border border-slate-200/70">
              <table class="w-full text-left border-collapse text-sm">
                <thead>
                  <tr class="bg-slate-50/80 text-slate-500 text-xs font-semibold uppercase tracking-wider border-b border-slate-200">
                    <th class="py-3 px-4">Peserta</th>
                    <th class="py-3 px-4">Status & Waktu</th>
                    <th class="py-3 px-4">Progres Soal</th>
                    <th class="py-3 px-4">Pelanggaran</th>
                    <th class="py-3 px-4 text-right">Aksi Pengawas</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  <For
                    each={filteredParticipants()}
                    fallback={
                      <tr>
                        <td colspan={5} class="py-8 text-center text-slate-400">
                          Tidak ada peserta yang cocok dengan filter.
                        </td>
                      </tr>
                    }
                  >
                    {(p) => {
                      const att = p.attempt;
                      return (
                        <tr
                          class={`hover:bg-slate-50/60 transition-colors ${att?.status === 'LOCKED' ? 'bg-amber-50/40' : ''}`}
                        >
                          <td class="py-3.5 px-4">
                            <div class="font-semibold text-slate-900">{p.namaLengkap}</div>
                            <div class="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                              <span class="font-mono text-slate-700">{p.nomorPeserta}</span>
                              <span>•</span>
                              <span>{p.tipePeserta}</span>
                            </div>
                          </td>

                          <td class="py-3.5 px-4">
                            <Show
                              when={att}
                              fallback={
                                <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600">
                                  Belum Memulai
                                </span>
                              }
                            >
                              <div class="flex flex-col gap-1">
                                <div>
                                  <Show when={att?.status === 'IN_PROGRESS'}>
                                    <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                                      <span class="h-1.5 w-1.5 rounded-full bg-blue-600 animate-pulse" />
                                      Mengerjakan
                                    </span>
                                  </Show>
                                  <Show when={att?.status === 'LOCKED'}>
                                    <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-500 text-white">
                                      🔒 Terkunci
                                    </span>
                                  </Show>
                                  <Show when={att?.status === 'SUBMITTED' || att?.status === 'GRADED'}>
                                    <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                      ✓ Terkumpul
                                    </span>
                                  </Show>
                                </div>
                                <Show when={att?.status === 'IN_PROGRESS' || att?.status === 'LOCKED'}>
                                  <span class="text-xs font-mono font-medium text-slate-600">
                                    Sisa: {formatTimer(att?.remainingSeconds || 0)}
                                  </span>
                                </Show>
                              </div>
                            </Show>
                          </td>

                          <td class="py-3.5 px-4">
                            <Show when={att} fallback={<span class="text-xs text-slate-400">-</span>}>
                              <div class="flex items-center gap-2">
                                <div class="w-24 bg-slate-100 rounded-full h-2 overflow-hidden">
                                  <div
                                    class="bg-blue-600 h-2 rounded-full transition-all"
                                    style={{
                                      width: `${
                                        att?.totalQuestions
                                          ? Math.min(100, (att.answeredCount / att.totalQuestions) * 100)
                                          : 0
                                      }%`,
                                    }}
                                  />
                                </div>
                                <span class="text-xs font-mono text-slate-600">
                                  {att?.answeredCount}/{att?.totalQuestions}
                                </span>
                              </div>
                            </Show>
                          </td>

                          <td class="py-3.5 px-4">
                            <Show when={att} fallback={<span class="text-xs text-slate-400">-</span>}>
                              <div class="flex items-center gap-2">
                                <span
                                  class={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${
                                    (att?.cheatViolationCount || 0) > 0
                                      ? 'bg-rose-100 text-rose-700 border border-rose-200'
                                      : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {att?.cheatViolationCount || 0}x
                                </span>
                                <Show when={(att?.cheatViolationCount || 0) > 0}>
                                  <button
                                    type="button"
                                    onClick={() => att && handleViewCheatLogs(att.id)}
                                    class="text-xs text-blue-600 hover:underline font-medium"
                                  >
                                    Log
                                  </button>
                                </Show>
                              </div>
                            </Show>
                          </td>

                          <td class="py-3.5 px-4 text-right">
                            <Show when={att}>
                              <div class="inline-flex items-center gap-1.5">
                                {/* Tombol Buka Kunci (Jika Locked) */}
                                <Show when={att?.status === 'LOCKED'}>
                                  <Button
                                    size="sm"
                                    onClick={() => att && handleUnlock(att.id, p.namaLengkap)}
                                    disabled={isSubmittingAction()}
                                    class="bg-amber-600 hover:bg-amber-700 text-white rounded-full text-xs px-3"
                                  >
                                    🔓 Buka Kunci
                                  </Button>
                                </Show>

                                {/* Tombol Tambah Waktu */}
                                <Show when={att?.status === 'IN_PROGRESS' || att?.status === 'LOCKED'}>
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => att && setExtraTimeAttemptId(att.id)}
                                    class="rounded-full text-xs px-2.5"
                                  >
                                    + Waktu
                                  </Button>

                                  {/* Tombol Kumpulkan Paksa */}
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => att && handleForceSubmit(att.id, p.namaLengkap)}
                                    disabled={isSubmittingAction()}
                                    class="rounded-full text-xs px-2.5 text-rose-600 border-rose-200 hover:bg-rose-50"
                                  >
                                    Kumpulkan
                                  </Button>
                                </Show>

                                {/* Tombol Reset Sesi */}
                                <button
                                  type="button"
                                  onClick={() => att && handleResetAttempt(att.id, p.namaLengkap)}
                                  class="text-xs text-slate-400 hover:text-slate-600 p-1"
                                  title="Reset sesi ujian peserta"
                                >
                                  🔄
                                </button>
                              </div>
                            </Show>
                          </td>
                        </tr>
                      );
                    }}
                  </For>
                </tbody>
              </table>
            </div>
          </div>
        </Show>

        {/* Modal Tambah Waktu Ujian */}
        <Show
          when={
            extraTimeAttemptId() !== null || (data() && extraTimeAttemptId() === null && extraMinutes() > 0 && false)
          }
        >
          <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fade-in">
            <div class="w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl border border-slate-200/80 space-y-4">
              <h3 class="text-lg font-bold text-slate-900">
                {extraTimeAttemptId() ? 'Tambah Waktu Peserta' : 'Tambah Waktu Masal Seluruh Peserta'}
              </h3>
              <p class="text-xs text-slate-500">
                Waktu pengerjaan akan diperpanjang secara otomatis di server dan layar peserta.
              </p>

              <div class="space-y-3">
                <label class="block text-xs font-semibold text-slate-700">Durasi Tambahan (Menit)</label>
                <div class="grid grid-cols-4 gap-2">
                  {[5, 10, 15, 30].map((m) => (
                    <button
                      type="button"
                      onClick={() => setExtraMinutes(m)}
                      class={`py-2 text-xs font-semibold rounded-xl border transition-all ${
                        extraMinutes() === m
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      +{m} Menit
                    </button>
                  ))}
                </div>

                <label class="block text-xs font-semibold text-slate-700 mt-2">Alasan Kompensasi</label>
                <input
                  type="text"
                  placeholder="Misal: Pemadaman listrik / WiFi terputus"
                  value={extraTimeReason()}
                  onInput={(e) => setExtraTimeReason(e.currentTarget.value)}
                  class="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div class="flex justify-end gap-2 pt-2">
                <Button
                  variant="secondary"
                  onClick={() => setExtraTimeAttemptId(null)}
                  disabled={isSubmittingAction()}
                  class="rounded-full text-xs"
                >
                  Batal
                </Button>
                <Button
                  onClick={handleAddExtraTime}
                  disabled={isSubmittingAction()}
                  class="rounded-full text-xs bg-blue-600 hover:bg-blue-700 text-white"
                >
                  {isSubmittingAction() ? 'Menyimpan...' : 'Terapkan Tambah Waktu'}
                </Button>
              </div>
            </div>
          </div>
        </Show>

        {/* Modal Log Pelanggaran Anti-Cheat */}
        <Show when={activeCheatAttemptId() !== null}>
          <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fade-in">
            <div class="w-full max-w-lg bg-white rounded-3xl p-6 shadow-2xl border border-slate-200/80 space-y-4">
              <div class="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 class="text-base font-bold text-slate-900 flex items-center gap-2">
                  <span>🚨</span> Log Kejadian Pelanggaran
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveCheatAttemptId(null)}
                  class="text-slate-400 hover:text-slate-600 p-1 text-sm font-semibold"
                >
                  ✕
                </button>
              </div>

              <Show
                when={loadingLogs()}
                fallback={
                  <div class="max-h-72 overflow-y-auto space-y-2 pr-1">
                    <For
                      each={cheatLogs()}
                      fallback={
                        <div class="p-4 text-center text-xs text-slate-400">Tidak ada riwayat pelanggaran.</div>
                      }
                    >
                      {(log) => (
                        <div class="p-3 rounded-xl bg-slate-50 border border-slate-200/60 text-xs space-y-1">
                          <div class="flex items-center justify-between">
                            <span class="font-bold text-slate-800 font-mono">{log.eventType}</span>
                            <span class="text-slate-400 text-[11px]">
                              {new Date(log.createdAt).toLocaleTimeString('id-ID')}
                            </span>
                          </div>
                          <p class="text-slate-600">{log.keterangan}</p>
                        </div>
                      )}
                    </For>
                  </div>
                }
              >
                <div class="p-6 text-center text-slate-400 text-xs">Memuat riwayat log...</div>
              </Show>

              <div class="flex justify-end pt-2">
                <Button variant="secondary" onClick={() => setActiveCheatAttemptId(null)} class="rounded-full text-xs">
                  Tutup
                </Button>
              </div>
            </div>
          </div>
        </Show>
      </div>
    </MainLayout>
  );
}
