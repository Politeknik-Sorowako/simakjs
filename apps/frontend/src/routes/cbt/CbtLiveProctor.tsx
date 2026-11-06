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
  const [showExtraTimeModal, setShowExtraTimeModal] = createSignal(false);
  const [extraTimeAttemptId, setExtraTimeAttemptId] = createSignal<number | null>(null);
  const [extraMinutes, setExtraMinutes] = createSignal(10);
  const [extraTimeReason, setExtraTimeReason] = createSignal('');
  const [isSubmittingAction, setIsSubmittingAction] = createSignal(false);

  // Modal Ganti Token (Auto / Manual)
  const [showTokenModal, setShowTokenModal] = createSignal(false);
  const [tokenMode, setTokenMode] = createSignal<'auto' | 'manual'>('auto');
  const [manualTokenInput, setManualTokenInput] = createSignal('');

  // Modal Tambah Peserta (Massal & Satuan)
  const [showAddParticipantModal, setShowAddParticipantModal] = createSignal(false);
  const [addParticipantMode, setAddParticipantMode] = createSignal<'bulk' | 'class' | 'single'>('bulk');
  const [bulkRawText, setBulkRawText] = createSignal('');
  const [newNomorPeserta, setNewNomorPeserta] = createSignal('');
  const [newNamaPeserta, setNewNamaPeserta] = createSignal('');
  const [newTipePeserta, setNewTipePeserta] = createSignal<'MAHASISWA' | 'PMB' | 'EXTERNAL'>('MAHASISWA');
  const [newEmail, setNewEmail] = createSignal('');
  const [newProdi, setNewProdi] = createSignal('');

  // Real-time countdown clock
  const [nowTime, setNowTime] = createSignal(Date.now());

  let pollTimer: number | undefined;
  let secondTickTimer: number | undefined;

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

    // Detik realtime countdown
    secondTickTimer = window.setInterval(() => {
      setNowTime(Date.now());
    }, 1000);

    // Auto-refresh interval setiap 6 detik
    pollTimer = window.setInterval(() => {
      if (autoRefresh()) {
        fetchRoomData();
      }
    }, 6000);
  });

  onCleanup(() => {
    if (pollTimer) clearInterval(pollTimer);
    if (secondTickTimer) clearInterval(secondTickTimer);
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

  // Helper Hitung Sisa Waktu Detik per Peserta secara Real-Time
  const getRemainingSeconds = (att: ProctorData['participants'][0]['attempt']) => {
    if (!att || !att.expiresAt) return 0;
    const exp = new Date(att.expiresAt).getTime();
    return Math.max(0, Math.floor((exp - nowTime()) / 1000));
  };

  // Handler Buka Modal Ganti Token (Auto / Manual)
  const handleOpenTokenModal = () => {
    setTokenMode('auto');
    setManualTokenInput(data()?.schedule.tokenRuang || '');
    setShowTokenModal(true);
  };

  // Handler Simpan Token (Otomatis atau Manual)
  const handleSaveRoomToken = async () => {
    const customToken = tokenMode() === 'manual' ? manualTokenInput().trim().toUpperCase() : undefined;
    if (tokenMode() === 'manual' && (!customToken || customToken.length < 4 || customToken.length > 10)) {
      alert('Token manual harus terdiri dari 4 sampai 10 karakter.');
      return;
    }

    setIsSubmittingAction(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor/regenerate-token`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ customToken }),
      });

      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Gagal memperbarui token ruangan.');

      alert(resJson.message || 'Token ruangan berhasil diperbarui!');
      setShowTokenModal(false);
      setManualTokenInput('');
      await fetchRoomData();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal memperbarui token');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Handler Jeda Ujian (Per Peserta atau Serentak)
  const handlePauseExam = async (attemptId?: number, nama?: string) => {
    const promptMsg = attemptId
      ? `Jeda ujian untuk ${nama}? Layar peserta akan dikunci sementara.`
      : 'PERINGATAN: Jeda ujian SERENTAK untuk seluruh peserta aktif? Layar seluruh peserta akan dikunci sementara.';

    if (!confirm(promptMsg)) return;

    setIsSubmittingAction(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor/pause`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          attemptId,
          reason: attemptId ? `Dijeda oleh Pengawas untuk ${nama}` : 'Ujian dijeda serentak oleh Pengawas ruang',
        }),
      });

      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Gagal menjeda ujian.');

      await fetchRoomData();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal menjeda ujian.');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Handler Lanjutkan Ujian (Per Peserta atau Serentak)
  const handleResumeExam = async (attemptId?: number, nama?: string) => {
    const promptMsg = attemptId
      ? `Lanjutkan ujian untuk ${nama}? Peserta akan dapat kembali mengerjakan.`
      : 'Lanjutkan kembali ujian SERENTAK untuk seluruh peserta yang terkunci / terjeda?';

    if (!confirm(promptMsg)) return;

    setIsSubmittingAction(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor/resume`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          attemptId,
          reason: attemptId
            ? `Dilanjutkan oleh Pengawas untuk ${nama}`
            : 'Ujian dilanjutkan serentak oleh Pengawas ruang',
        }),
      });

      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Gagal melanjutkan ujian.');

      await fetchRoomData();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal melanjutkan ujian.');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Handler Kumpulkan Serentak
  const handleForceSubmitAll = async () => {
    if (
      !confirm(
        'PERHATIAN KRITIS: Apakah Anda yakin ingin mengumpulkan & mengakhiri ujian SERENTAK untuk SELURUH peserta yang masih aktif? Jawaban akan langsung dikunci dan dinilai.',
      )
    ) {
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
        body: JSON.stringify({
          reason: 'Ujian serentak diakhiri oleh Pengawas ruang',
        }),
      });

      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Gagal mengakhiri ujian serentak.');

      alert(resJson.message || 'Seluruh ujian aktif berhasil dikumpulkan.');
      await fetchRoomData();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal mengakhiri ujian serentak');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Handler Tambah Peserta
  const handleAddParticipant = async (e: Event) => {
    e.preventDefault();
    const nomor = newNomorPeserta().trim();
    const nama = newNamaPeserta().trim();
    if (!nomor || !nama) {
      alert('NIM / Nomor peserta dan nama lengkap wajib diisi.');
      return;
    }

    setIsSubmittingAction(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor/participants`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          nomorPeserta: nomor,
          namaLengkap: nama,
          participantType: newTipePeserta(),
          email: newEmail().trim() || undefined,
          instansiAtauProdi: newProdi().trim() || undefined,
        }),
      });

      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Gagal menambahkan peserta.');

      alert(resJson.message || 'Peserta berhasil didaftarkan ke sesi ujian.');
      setShowAddParticipantModal(false);
      setNewNomorPeserta('');
      setNewNamaPeserta('');
      setNewEmail('');
      setNewProdi('');
      await fetchRoomData();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal mendaftarkan peserta');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Handler Tambah Peserta Secara Massal (Paste CSV/NIM atau Impor Kelas Kuliah)
  const handleAddBulkParticipants = async (sourceType: 'RAW_TEXT' | 'KELAS_KULIAH') => {
    if (sourceType === 'RAW_TEXT' && !bulkRawText().trim()) {
      alert('Masukkan atau tempel daftar NIM / peserta terlebih dahulu.');
      return;
    }

    setIsSubmittingAction(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor/participants/bulk`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          sourceType,
          rawText: sourceType === 'RAW_TEXT' ? bulkRawText().trim() : undefined,
        }),
      });

      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Gagal menambahkan peserta secara massal.');

      alert(resJson.message || 'Peserta massal berhasil didaftarkan ke sesi ujian.');
      setShowAddParticipantModal(false);
      setBulkRawText('');
      await fetchRoomData();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal memproses pendaftaran peserta massal');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Handler Keluarkan Peserta
  const handleRemoveParticipant = async (participantId: number, nama: string) => {
    if (
      !confirm(
        `Keluarkan peserta ${nama} dari jadwal sesi ujian ini? Seluruh data pengerjaan peserta ini akan dihapus.`,
      )
    ) {
      return;
    }

    setIsSubmittingAction(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor/participants/${participantId}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });

      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Gagal mengeluarkan peserta.');

      alert(resJson.message || 'Peserta berhasil dikeluarkan.');
      await fetchRoomData();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal mengeluarkan peserta');
    } finally {
      setIsSubmittingAction(false);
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
                  onClick={handleOpenTokenModal}
                  class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-white/20 hover:bg-white/30 text-white transition active:scale-95 shadow-sm"
                >
                  <span>🔑</span>
                  <span>Ganti Token</span>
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
              <div class="mt-3 text-xs text-slate-500 flex justify-between items-center gap-2">
                <span>Durasi: {data()?.schedule.durasiMenit} Menit</span>
                <button
                  type="button"
                  onClick={() => {
                    setExtraTimeAttemptId(null);
                    setExtraMinutes(10);
                    setShowExtraTimeModal(true);
                  }}
                  class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200/80 transition active:scale-95 shrink-0"
                >
                  <span>⏱️</span>
                  <span>+ Waktu Massal</span>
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

              {/* Kontrol Tambah & Serentak */}
              <div class="flex items-center gap-2 flex-wrap">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setShowAddParticipantModal(true)}
                  class="rounded-full text-xs font-semibold flex items-center gap-1 border-blue-200 text-blue-700 bg-blue-50/60 hover:bg-blue-100"
                >
                  <span>+</span>
                  <span>Tambah Peserta</span>
                </Button>

                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setExtraTimeAttemptId(null);
                    setExtraMinutes(10);
                    setShowExtraTimeModal(true);
                  }}
                  class="rounded-full text-xs font-semibold flex items-center gap-1 border-indigo-200 text-indigo-700 bg-indigo-50/60 hover:bg-indigo-100"
                  title="Tambah waktu ujian serentak seluruh peserta"
                >
                  <span>⏱️</span>
                  <span>+ Waktu Massal</span>
                </Button>

                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => handlePauseExam()}
                  disabled={isSubmittingAction()}
                  class="rounded-full text-xs font-semibold flex items-center gap-1 text-amber-700 border-amber-200 bg-amber-50/50 hover:bg-amber-100"
                  title="Jeda pengerjaan seluruh peserta aktif serentak"
                >
                  <span>⏸️</span>
                  <span>Jeda Serentak</span>
                </Button>

                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => handleResumeExam()}
                  disabled={isSubmittingAction()}
                  class="rounded-full text-xs font-semibold flex items-center gap-1 text-emerald-700 border-emerald-200 bg-emerald-50/50 hover:bg-emerald-100"
                  title="Lanjutkan pengerjaan seluruh peserta yang terkunci/terjeda"
                >
                  <span>▶️</span>
                  <span>Lanjutkan Semua</span>
                </Button>

                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => handleForceSubmitAll()}
                  disabled={isSubmittingAction()}
                  class="rounded-full text-xs font-semibold flex items-center gap-1 text-rose-700 border-rose-200 bg-rose-50/50 hover:bg-rose-100"
                  title="Kumpulkan & selesaikan ujian serentak untuk seluruh peserta aktif"
                >
                  <span>🛑</span>
                  <span>Kumpulkan Semua</span>
                </Button>
              </div>

              {/* Pencarian Peserta */}
              <div class="relative w-full md:w-64">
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
                                  <span
                                    class={`text-xs font-mono font-medium flex items-center gap-1 ${
                                      getRemainingSeconds(att) <= 180
                                        ? 'text-rose-600 font-bold animate-pulse'
                                        : getRemainingSeconds(att) <= 600
                                          ? 'text-amber-600 font-semibold'
                                          : 'text-slate-600'
                                    }`}
                                  >
                                    <span>⏱️</span>
                                    <span>
                                      {getRemainingSeconds(att) <= 0
                                        ? 'Waktu Habis'
                                        : `Sisa: ${formatTimer(getRemainingSeconds(att))}`}
                                    </span>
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
                            <div class="inline-flex items-center gap-1.5 flex-wrap justify-end">
                              {/* Peserta Belum Mulai: Tombol Keluarkan */}
                              <Show when={!att}>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveParticipant(p.participantId, p.namaLengkap)}
                                  class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium text-rose-600 hover:bg-rose-50 border border-rose-200 transition"
                                  title="Keluarkan peserta dari sesi ujian"
                                >
                                  ✕ Keluarkan
                                </button>
                              </Show>

                              <Show when={att}>
                                {/* Tombol Jeda (Jika In Progress) */}
                                <Show when={att?.status === 'IN_PROGRESS'}>
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => att && handlePauseExam(att.id, p.namaLengkap)}
                                    disabled={isSubmittingAction()}
                                    class="rounded-full text-xs px-2.5 text-amber-700 border-amber-200 hover:bg-amber-50"
                                    title="Jeda ujian peserta ini"
                                  >
                                    ⏸️ Jeda
                                  </Button>
                                </Show>

                                {/* Tombol Buka Kunci / Lanjutkan (Jika Locked) */}
                                <Show when={att?.status === 'LOCKED'}>
                                  <Button
                                    size="sm"
                                    onClick={() => att && handleResumeExam(att.id, p.namaLengkap)}
                                    disabled={isSubmittingAction()}
                                    class="bg-emerald-600 hover:bg-emerald-700 text-white rounded-full text-xs px-3"
                                    title="Lanjutkan ujian peserta"
                                  >
                                    ▶️ Lanjutkan
                                  </Button>
                                </Show>

                                {/* Tombol Tambah Waktu */}
                                <Show when={att?.status === 'IN_PROGRESS' || att?.status === 'LOCKED'}>
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => {
                                      if (att) {
                                        setExtraTimeAttemptId(att.id);
                                        setShowExtraTimeModal(true);
                                      }
                                    }}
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
                                  title="Reset sesi ujian peserta (mulai dari awal)"
                                >
                                  🔄
                                </button>
                              </Show>
                            </div>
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
        <Show when={showExtraTimeModal()}>
          <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fade-in">
            <div class="w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl border border-slate-200/80 space-y-4">
              <h3 class="text-lg font-bold text-slate-900">
                {extraTimeAttemptId() ? 'Tambah Waktu Peserta' : 'Tambah Waktu Serentak Seluruh Peserta'}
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
                  onClick={() => setShowExtraTimeModal(false)}
                  disabled={isSubmittingAction()}
                  class="rounded-full text-xs"
                >
                  Batal
                </Button>
                <Button
                  onClick={async () => {
                    await handleAddExtraTime();
                    setShowExtraTimeModal(false);
                  }}
                  disabled={isSubmittingAction()}
                  class="rounded-full text-xs bg-blue-600 hover:bg-blue-700 text-white"
                >
                  {isSubmittingAction() ? 'Menyimpan...' : 'Terapkan Tambah Waktu'}
                </Button>
              </div>
            </div>
          </div>
        </Show>

        {/* Modal Ganti Token Ruang Ujian */}
        <Show when={showTokenModal()}>
          <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fade-in">
            <div class="w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl border border-slate-200/80 space-y-4">
              <div class="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 class="text-base font-bold text-slate-900 flex items-center gap-2">
                  <span>🔑</span> Perbarui Token Ruang Ujian
                </h3>
                <button
                  type="button"
                  onClick={() => setShowTokenModal(false)}
                  class="text-slate-400 hover:text-slate-600 p-1 text-sm font-semibold"
                >
                  ✕
                </button>
              </div>

              <div class="space-y-3 text-xs">
                <label class="block font-semibold text-slate-700">Metode Pembaruan Token:</label>
                <div class="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTokenMode('auto')}
                    class={`p-3 rounded-2xl border text-left transition ${
                      tokenMode() === 'auto'
                        ? 'border-blue-600 bg-blue-50/50 text-blue-800 font-bold'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    🎲 Acak Otomatis
                    <span class="block text-[10px] font-normal text-slate-500 mt-0.5">
                      Generate 6 karakter alfanumerik
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTokenMode('manual')}
                    class={`p-3 rounded-2xl border text-left transition ${
                      tokenMode() === 'manual'
                        ? 'border-blue-600 bg-blue-50/50 text-blue-800 font-bold'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    ✍️ Ketik Manual
                    <span class="block text-[10px] font-normal text-slate-500 mt-0.5">Tentukan kode token sendiri</span>
                  </button>
                </div>

                <Show when={tokenMode() === 'manual'}>
                  <div class="pt-2">
                    <label class="block font-semibold text-slate-700 mb-1">Kode Token Kustom (4 - 10 Karakter):</label>
                    <input
                      type="text"
                      placeholder="Contoh: UTS2026 atau POLTEK"
                      value={manualTokenInput()}
                      onInput={(e) => setManualTokenInput(e.currentTarget.value.toUpperCase())}
                      class="w-full px-3.5 py-2.5 text-sm font-mono font-bold uppercase tracking-wider bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      maxLength={10}
                    />
                    <span class="text-[11px] text-slate-400 mt-1 block">
                      Hanya huruf kapital, angka, strip (-), dan garis bawah (_).
                    </span>
                  </div>
                </Show>
              </div>

              <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <Button variant="secondary" onClick={() => setShowTokenModal(false)} class="rounded-full text-xs">
                  Batal
                </Button>
                <Button
                  onClick={handleSaveRoomToken}
                  disabled={isSubmittingAction()}
                  class="rounded-full text-xs bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                >
                  {isSubmittingAction() ? 'Menyimpan...' : 'Simpan Token Baru'}
                </Button>
              </div>
            </div>
          </div>
        </Show>

        {/* Modal Tambah Peserta (Massal / Kelas Kuliah / Satuan) */}
        <Show when={showAddParticipantModal()}>
          <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fade-in">
            <div class="w-full max-w-lg max-h-[90vh] bg-white rounded-3xl p-6 shadow-2xl border border-slate-200/80 flex flex-col overflow-hidden">
              <div class="flex items-center justify-between border-b border-slate-100 pb-3 shrink-0">
                <h3 class="text-base font-bold text-slate-900 flex items-center gap-2">
                  <span>👥</span> Tambah Peserta Ujian
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAddParticipantModal(false)}
                  class="text-slate-400 hover:text-slate-600 p-1 text-sm font-semibold"
                >
                  ✕
                </button>
              </div>

              {/* Segmented Mode Selector */}
              <div class="inline-flex rounded-xl bg-slate-100 p-1 my-3 text-xs font-semibold shrink-0">
                <button
                  type="button"
                  onClick={() => setAddParticipantMode('bulk')}
                  class={`flex-1 py-1.5 px-3 rounded-lg transition ${
                    addParticipantMode() === 'bulk'
                      ? 'bg-white text-blue-600 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  📋 Tempel Massal (NIM)
                </button>
                <button
                  type="button"
                  onClick={() => setAddParticipantMode('class')}
                  class={`flex-1 py-1.5 px-3 rounded-lg transition ${
                    addParticipantMode() === 'class'
                      ? 'bg-white text-blue-600 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  🏫 Dari Kelas Kuliah
                </button>
                <button
                  type="button"
                  onClick={() => setAddParticipantMode('single')}
                  class={`flex-1 py-1.5 px-3 rounded-lg transition ${
                    addParticipantMode() === 'single'
                      ? 'bg-white text-blue-600 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  👤 Satuan (1 Peserta)
                </button>
              </div>

              {/* Form Body Container (Scrollable) */}
              <div class="flex-1 overflow-y-auto pr-1">
                {/* 1. Mode Bulk Paste */}
                <Show when={addParticipantMode() === 'bulk'}>
                  <div class="space-y-3 text-xs">
                    <div class="p-3 bg-blue-50/70 border border-blue-200/70 rounded-2xl text-[11px] text-blue-800 leading-relaxed">
                      <div class="font-bold flex items-center gap-1.5 mb-1">
                        <span>💡</span> Pendaftaran Cepat Massal:
                      </div>
                      Cukup salin dan tempel daftar <strong>NIM</strong> (satu baris per mahasiswa). Sistem SIMAK akan
                      otomatis mencocokkan nama, email, dan ID mahasiswa dari database akademik secara instan.
                    </div>

                    <div>
                      <label class="block font-semibold text-slate-700 mb-1">
                        Tempel Daftar NIM / Peserta (Multi-baris atau CSV):
                      </label>
                      <textarea
                        rows={7}
                        placeholder={`2101001\n2101002\n2101003\n\natau format CSV (NIM, Nama, Email):\n2101001, Budi Santoso, budi@politekniksorowako.ac.id\n2101002, Siti Rahma, siti@politekniksorowako.ac.id`}
                        value={bulkRawText()}
                        onInput={(e) => setBulkRawText(e.currentTarget.value)}
                        class="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-2xl font-mono focus:ring-2 focus:ring-blue-500/20 focus:outline-none leading-relaxed"
                      />
                      <span class="text-[11px] text-slate-400 mt-1 block">
                        Jumlah baris terdeteksi:{' '}
                        <strong>
                          {
                            bulkRawText()
                              .split('\n')
                              .filter((l) => l.trim().length > 0).length
                          }
                        </strong>{' '}
                        peserta
                      </span>
                    </div>

                    <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => setShowAddParticipantModal(false)}
                        class="rounded-full text-xs"
                      >
                        Batal
                      </Button>
                      <Button
                        type="button"
                        onClick={() => handleAddBulkParticipants('RAW_TEXT')}
                        disabled={isSubmittingAction() || !bulkRawText().trim()}
                        class="rounded-full text-xs bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                      >
                        {isSubmittingAction() ? 'Memproses Pendaftaran Massal...' : '📥 Daftarkan Seluruh Peserta'}
                      </Button>
                    </div>
                  </div>
                </Show>

                {/* 2. Mode Impor Otomatis dari Kelas Kuliah SIMAK */}
                <Show when={addParticipantMode() === 'class'}>
                  <div class="space-y-4 text-xs py-2">
                    <div class="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-emerald-900 text-xs space-y-2">
                      <div class="font-bold text-sm flex items-center gap-2">
                        <span>🏫</span> Impor Otomatis Rombel Kelas Kuliah
                      </div>
                      <p class="text-[11px] leading-relaxed text-emerald-800">
                        Sistem akan membaca daftar mahasiswa aktif yang mengambil mata kuliah pada kelas ini melalui KRS
                        terdaftar, dan otomatis mendaftarkannya sebagai peserta ujian tanpa perlu input manual.
                      </p>
                      <div class="text-[11px] font-semibold text-emerald-700 pt-1 border-t border-emerald-200/60">
                        Mahasiswa yang sudah terdaftar sebelumnya akan dilewati secara aman (tidak menimbulkan
                        duplikasi).
                      </div>
                    </div>

                    <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => setShowAddParticipantModal(false)}
                        class="rounded-full text-xs"
                      >
                        Batal
                      </Button>
                      <Button
                        type="button"
                        onClick={() => handleAddBulkParticipants('KELAS_KULIAH')}
                        disabled={isSubmittingAction()}
                        class="rounded-full text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                      >
                        {isSubmittingAction() ? 'Mengimpor dari Kelas...' : '🏫 Impor Seluruh Mahasiswa Kelas'}
                      </Button>
                    </div>
                  </div>
                </Show>

                {/* 3. Mode Satuan (1 Peserta) */}
                <Show when={addParticipantMode() === 'single'}>
                  <form onSubmit={handleAddParticipant} class="space-y-3 text-xs">
                    <div>
                      <label class="block font-semibold text-slate-700 mb-1">NIM / Nomor Peserta:</label>
                      <input
                        type="text"
                        placeholder="Contoh: 2101002 atau PMB-2026-09"
                        value={newNomorPeserta()}
                        onInput={(e) => setNewNomorPeserta(e.currentTarget.value)}
                        class="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl font-mono focus:ring-2 focus:ring-blue-500/20"
                        required
                      />
                    </div>

                    <div>
                      <label class="block font-semibold text-slate-700 mb-1">Nama Lengkap Peserta:</label>
                      <input
                        type="text"
                        placeholder="Nama mahasiswa atau peserta seleksi"
                        value={newNamaPeserta()}
                        onInput={(e) => setNewNamaPeserta(e.currentTarget.value)}
                        class="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20"
                        required
                      />
                    </div>

                    <div>
                      <label class="block font-semibold text-slate-700 mb-1">Tipe Peserta:</label>
                      <select
                        value={newTipePeserta()}
                        onChange={(e) => setNewTipePeserta(e.currentTarget.value as 'MAHASISWA' | 'PMB' | 'EXTERNAL')}
                        class="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl"
                      >
                        <option value="MAHASISWA">Mahasiswa (Akademik SIMAK)</option>
                        <option value="PMB">Calon Mahasiswa (PMB)</option>
                        <option value="EXTERNAL">Peserta Eksternal / Pelatihan</option>
                      </select>
                    </div>

                    <div>
                      <label class="block font-semibold text-slate-700 mb-1">Email (Opsional):</label>
                      <input
                        type="email"
                        placeholder="nama@politekniksorowako.ac.id"
                        value={newEmail()}
                        onInput={(e) => setNewEmail(e.currentTarget.value)}
                        class="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl"
                      />
                    </div>

                    <div>
                      <label class="block font-semibold text-slate-700 mb-1">
                        Program Studi / Instansi (Opsional):
                      </label>
                      <input
                        type="text"
                        placeholder="Contoh: D3 Teknik Perawatan Mesin"
                        value={newProdi()}
                        onInput={(e) => setNewProdi(e.currentTarget.value)}
                        class="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl"
                      />
                    </div>

                    <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => setShowAddParticipantModal(false)}
                        class="rounded-full text-xs"
                      >
                        Batal
                      </Button>
                      <Button
                        type="submit"
                        disabled={isSubmittingAction()}
                        class="rounded-full text-xs bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                      >
                        {isSubmittingAction() ? 'Mendaftarkan...' : 'Daftarkan Peserta'}
                      </Button>
                    </div>
                  </form>
                </Show>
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
