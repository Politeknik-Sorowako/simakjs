import { A, useParams } from '@solidjs/router';
import { createSignal, For, onMount, Show } from 'solid-js';
import { MainLayout } from '../../components/MainLayout';
import { Button } from '../../components/ui/Button';
import { MarkdownViewer } from '../../components/ui/MarkdownViewer';
import { API_URL } from '../../utils/api';
import { cycleMathScale, initMathScale, mathScale, setMathScale } from '../../utils/cbtMathScale';

interface GradingOverviewData {
  schedule: {
    id: number;
    namaSesi: string;
    ruangan: string | null;
    examJudul: string;
    passingGrade: number;
    contextType: string;
    kelasKuliahId?: number | null;
    maxScore?: number;
    simakScaleMax?: number;
    parentScheduleId?: number | null;
    parentScheduleName?: string | null;
    sessionType?: 'REGULAR' | 'REMEDIAL' | 'SUSULAN';
  };
  statistics: {
    totalParticipants: number;
    submittedCount: number;
    averageScore: number;
    highestScore: number;
    lowestScore: number;
    passCount: number;
    failCount: number;
    passRate: number;
    isRemedial?: boolean;
    remedialStats?: {
      improvedCount: number;
      declinedCount: number;
      unchangedCount: number;
    } | null;
  };
  results: Array<{
    participantId: number;
    nomorPeserta: string;
    namaLengkap: string;
    tipePeserta: string;
    email: string | null;
    status: string;
    attemptId: number | null;
    objectiveScore: number | null;
    essayScore: number | null;
    finalScore: number | null;
    rawScore?: number | null;
    maxScore?: number;
    scaledScore?: number | null;
    previousScaledScore?: number | null;
    scoreDelta?: number | null;
    scoreTrend?: 'UP' | 'DOWN' | 'SAME' | null;
    isPassed: boolean | null;
    pendingEssayCount: number;
    submittedAt: string | null;
  }>;
}

interface PendingEssayItem {
  answerId: number;
  attemptId: number;
  participantName: string;
  nomorPeserta: string;
  questionId: number;
  pertanyaanMarkdown: string;
  rubrikPenskoran: string | null;
  maxBobot: number;
  answerText: string;
  attachmentUrl: string | null;
  currentScore: number;
  graderFeedback: string | null;
  isGraded: boolean;
  tipeSoal?: 'ESSAY' | 'SHORT_ANSWER';
  kunciIsianSingkat?: string[] | string | null;
  similarityPercentage?: number | null;
  bestMatchedKey?: string | null;
}

interface SyncModalResult {
  scheduleId: number;
  contextType: string;
  totalParticipants: number;
  syncedCount: number;
  skippedCount: number;
  targetDetails: {
    targetType: string;
    komponenNama?: string;
    kelasNama?: string;
  };
  logs: string[];
}

interface AcademicTargetItem {
  id: number;
  kelasId?: number;
  nama: string;
  namaKelas?: string;
  kodeMk: string;
  namaMk: string;
  semester: string;
  tahunAjaran?: string;
  prodiNama: string;
  components?: Array<{
    id: number;
    nama: string;
    bobot: number;
    subComponents?: Array<{
      id: number;
      nama: string;
      bobot: number;
    }>;
    subKomponenList?: Array<{
      id: number;
      nama: string;
      bobot: number;
    }>;
  }>;
  komponenList?: Array<{
    id: number;
    nama: string;
    bobot: number;
    subComponents?: Array<{
      id: number;
      nama: string;
      bobot: number;
    }>;
    subKomponenList?: Array<{
      id: number;
      nama: string;
      bobot: number;
    }>;
  }>;
}

export default function CbtGradingView() {
  const params = useParams();
  const scheduleId = params.scheduleId;

  const [activeTab, setActiveTab] = createSignal<'overview' | 'essays'>('overview');
  const [data, setData] = createSignal<GradingOverviewData | null>(null);
  const [essays, setEssays] = createSignal<PendingEssayItem[]>([]);
  const [loading, setLoading] = createSignal(true);
  const [loadingEssays, setLoadingEssays] = createSignal(false);
  const [error, setError] = createSignal('');
  const [searchQuery, setSearchQuery] = createSignal('');

  // Sync Modal State
  const [showSyncModal, setShowSyncModal] = createSignal(false);
  const [isSyncing, setIsSyncing] = createSignal(false);
  const [syncResult, setSyncResult] = createSignal<SyncModalResult | null>(null);
  const [syncTargetType, setSyncTargetType] = createSignal<'AUTO' | 'AKADEMIK' | 'PMB'>('AUTO');
  const [academicTargets, setAcademicTargets] = createSignal<AcademicTargetItem[]>([]);
  const [loadingTargets, setLoadingTargets] = createSignal(false);
  const [selectedKelasId, setSelectedKelasId] = createSignal<number | null>(null);
  const [syncTier, setSyncTier] = createSignal<'MAIN' | 'SUB'>('MAIN');
  const [selectedComponentId, setSelectedComponentId] = createSignal<number | null>(null);
  const [selectedSubComponentId, setSelectedSubComponentId] = createSignal<number | null>(null);
  const [academicSyncMode, setAcademicSyncMode] = createSignal<'EXISTING' | 'NEW'>('EXISTING');
  const [newComponentName, setNewComponentName] = createSignal('');
  const [createNewSubComponent, setCreateNewSubComponent] = createSignal(false);
  const [newSubComponentName, setNewSubComponentName] = createSignal('');
  const [syncScaleMode, setSyncScaleMode] = createSignal<'AUTO' | '0-10' | '0-100'>('AUTO');

  const fetchAcademicTargets = async (includeKelasId?: number) => {
    setLoadingTargets(true);
    try {
      const token = localStorage.getItem('token');
      const url = new URL(`${API_URL}/cbt/academic-targets`);
      if (includeKelasId) {
        url.searchParams.set('includeKelasId', String(includeKelasId));
      }
      const res = await fetch(url.toString(), {
        credentials: 'include',
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      const resJson = (await res.json()) as Record<string, unknown>;
      if (res.ok && resJson.data) {
        setAcademicTargets(resJson.data as AcademicTargetItem[]);
      }
    } catch {
      // ignore
    } finally {
      setLoadingTargets(false);
    }
  };

  const openSyncModal = async () => {
    setShowSyncModal(true);
    setSyncResult(null);
    const linkedKelasId = data()?.schedule.kelasKuliahId;
    await fetchAcademicTargets(linkedKelasId || undefined);
    if (linkedKelasId) {
      setSelectedKelasId(linkedKelasId);
    }
  };

  // Input State Koreksi Esai
  const [essayScores, setEssayScores] = createSignal<Record<number, number>>({});
  const [essayFeedbacks, setEssayFeedbacks] = createSignal<Record<number, string>>({});
  const [savingEssayId, setSavingEssayId] = createSignal<number | null>(null);

  // View Mode Koreksi Esai (Preview KaTeX vs Teks Mentah)
  const [essayViewModes, setEssayViewModes] = createSignal<Record<number, 'preview' | 'raw'>>({});

  const hasEquation = (text?: string | null): boolean => {
    if (!text) return false;
    return /(\$\$[\s\S]+?\$\$|(?<!\\)\$[^\$\n]+?\$|\\\[[\s\S]+?\\\]|\\\([^\n]+?\\\))/.test(text);
  };

  const fetchOverview = async () => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/grading`, {
        credentials: 'include',
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      let resJson: Record<string, unknown> | null = null;
      try {
        resJson = (await res.json()) as Record<string, unknown>;
      } catch {
        // non-json
      }
      if (!res.ok) throw new Error((resJson?.error as string) || 'Gagal memuat rekap nilai.');

      setData(resJson?.data as unknown as GradingOverviewData);
      setError('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan sistem.');
    } finally {
      setLoading(false);
    }
  };

  const fetchEssays = async () => {
    setLoadingEssays(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/grading/essays`, {
        credentials: 'include',
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      let resJson: Record<string, unknown> | null = null;
      try {
        resJson = (await res.json()) as Record<string, unknown>;
      } catch {
        // non-json
      }
      if (!res.ok) throw new Error((resJson?.error as string) || 'Gagal memuat lembar esai.');

      const items: PendingEssayItem[] = (resJson?.data as unknown as PendingEssayItem[]) || [];
      setEssays(items);

      // Inisialisasi form values
      const initialScores: Record<number, number> = {};
      const initialFeedbacks: Record<number, string> = {};
      items.forEach((item) => {
        initialScores[item.answerId] = item.currentScore;
        initialFeedbacks[item.answerId] = item.graderFeedback || '';
      });
      setEssayScores(initialScores);
      setEssayFeedbacks(initialFeedbacks);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal memuat daftar esai.');
    } finally {
      setLoadingEssays(false);
    }
  };

  onMount(() => {
    initMathScale();
    fetchOverview();
  });

  const handleTabChange = (tab: 'overview' | 'essays') => {
    setActiveTab(tab);
    if (tab === 'essays' && essays().length === 0) {
      fetchEssays();
    }
  };

  // Simpan Penilaian Esai
  const handleSaveEssayGrade = async (answerId: number, maxBobot: number) => {
    const score = essayScores()[answerId] ?? 0;
    if (score < 0 || score > maxBobot) {
      alert(`Skor harus berada di antara 0 dan ${maxBobot}`);
      return;
    }

    setSavingEssayId(answerId);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/grading/essays`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          attemptAnswerId: answerId,
          score,
          feedback: essayFeedbacks()[answerId] || undefined,
        }),
      });

      let resJson: Record<string, unknown> | null = null;
      try {
        resJson = (await res.json()) as Record<string, unknown>;
      } catch {
        // non-json
      }
      if (!res.ok) throw new Error((resJson?.error as string) || 'Gagal menyimpan nilai esai.');

      // Refresh list esai dan data overview
      await fetchEssays();
      await fetchOverview();
      alert('Nilai esai berhasil disimpan dan nilai akhir peserta diperbarui!');
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal menyimpan nilai esai.');
    } finally {
      setSavingEssayId(null);
    }
  };

  const [isRegrading, setIsRegrading] = createSignal(false);

  // Unduh CSV
  const handleDownloadCsv = async (mode: 'summary' | 'detailed' = 'summary') => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/export-scores?mode=${mode}`, {
        credentials: 'include',
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      if (!res.ok) throw new Error('Gagal mengunduh berkas CSV rekap nilai.');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rekap-nilai-cbt-sesi-${scheduleId}-${mode}.csv`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal mengunduh CSV.');
    }
  };

  // Hitung Ulang Nilai Objektif (Re-grading)
  const handleRegrade = async () => {
    if (
      !confirm(
        'Apakah Anda yakin ingin menghitung ulang seluruh skor objektif peserta? Gunakan ini jika terdapat revisi kunci jawaban atau opsi soal.',
      )
    )
      return;
    setIsRegrading(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/regrade`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({}),
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Gagal menghitung ulang nilai.');
      alert(resJson.message || 'Perhitungan ulang nilai objektif berhasil!');
      await fetchOverview();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Terjadi kesalahan saat menghitung ulang.');
    } finally {
      setIsRegrading(false);
    }
  };

  // Eksekusi Sinkronisasi Nilai ke SIMAK
  const handleSyncScores = async () => {
    setIsSyncing(true);
    setSyncResult(null);

    try {
      const token = localStorage.getItem('token');
      const payload: Record<string, unknown> = {
        targetType: syncTargetType(),
        targetScale: syncScaleMode(),
      };

      if (syncTargetType() === 'AKADEMIK' || syncTargetType() === 'AUTO') {
        if (selectedKelasId()) {
          payload.kelasKuliahId = selectedKelasId();
        }

        if (syncTier() === 'MAIN') {
          if (academicSyncMode() === 'NEW') {
            payload.createNewComponent = true;
            payload.newComponentName =
              newComponentName().trim() || `Ujian CBT: ${data()?.schedule.examJudul || 'Hasil Ujian'}`;
          } else if (selectedComponentId()) {
            payload.componentId = selectedComponentId();
          }
        } else {
          // SUB-KOMPONEN
          if (selectedComponentId()) {
            payload.componentId = selectedComponentId();
          }
          if (createNewSubComponent()) {
            payload.createNewSubComponent = true;
            payload.newSubComponentName =
              newSubComponentName().trim() || `Sub CBT - ${data()?.schedule.examJudul || 'Nilai'}`;
          } else if (selectedSubComponentId()) {
            payload.subComponentId = selectedSubComponentId();
          }
        }
      }

      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/sync-scores`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });

      let resJson: Record<string, unknown> | null = null;
      try {
        resJson = (await res.json()) as Record<string, unknown>;
      } catch {
        // non-json
      }
      if (!res.ok) throw new Error((resJson?.error as string) || 'Gagal menyinkronkan nilai.');

      setSyncResult(resJson?.data as unknown as SyncModalResult);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal sinkronisasi nilai.');
    } finally {
      setIsSyncing(false);
    }
  };

  // Pagination State Rekap Nilai
  const [currentPage, setCurrentPage] = createSignal(1);
  const [pageSize, setPageSize] = createSignal(25);

  const filteredResults = () => {
    const d = data();
    if (!d) return [];

    const q = searchQuery().toLowerCase().trim();
    if (!q) return d.results;

    return d.results.filter(
      (r) =>
        r.namaLengkap.toLowerCase().includes(q) ||
        r.nomorPeserta.toLowerCase().includes(q) ||
        (r.email && r.email.toLowerCase().includes(q)),
    );
  };

  const totalPages = () => Math.max(1, Math.ceil(filteredResults().length / pageSize()));
  const paginatedResults = () => {
    const list = filteredResults();
    const start = (currentPage() - 1) * pageSize();
    return list.slice(start, start + pageSize());
  };

  // Filter & Grouping Koreksi Esai / Isian Singkat Manual
  const [essaySearchQuery, setEssaySearchQuery] = createSignal('');
  const [essayStatusFilter, setEssayStatusFilter] = createSignal<'ALL' | 'UNGRADED' | 'GRADED'>('ALL');
  const [essayTypeFilter, setEssayTypeFilter] = createSignal<'ALL' | 'ESSAY' | 'SHORT_ANSWER'>('ALL');

  interface GroupedParticipantEssays {
    attemptId: number;
    nomorPeserta: string;
    participantName: string;
    items: PendingEssayItem[];
    gradedCount: number;
    totalCount: number;
    totalMaxScore: number;
    totalScoreEarned: number;
  }

  const groupedEssays = () => {
    const list = essays();
    const q = essaySearchQuery().toLowerCase().trim();
    const status = essayStatusFilter();
    const type = essayTypeFilter();

    const filtered = list.filter((item) => {
      if (q) {
        const matchName = item.participantName.toLowerCase().includes(q);
        const matchNim = item.nomorPeserta.toLowerCase().includes(q);
        if (!matchName && !matchNim) return false;
      }
      if (status === 'UNGRADED' && item.isGraded) return false;
      if (status === 'GRADED' && !item.isGraded) return false;
      if (type !== 'ALL') {
        const itemType = item.tipeSoal || 'ESSAY';
        if (itemType !== type) return false;
      }
      return true;
    });

    const groupsMap = new Map<number, GroupedParticipantEssays>();
    for (const it of filtered) {
      let group = groupsMap.get(it.attemptId);
      if (!group) {
        group = {
          attemptId: it.attemptId,
          nomorPeserta: it.nomorPeserta,
          participantName: it.participantName,
          items: [],
          gradedCount: 0,
          totalCount: 0,
          totalMaxScore: 0,
          totalScoreEarned: 0,
        };
        groupsMap.set(it.attemptId, group);
      }
      group.items.push(it);
      group.totalCount++;
      group.totalMaxScore += it.maxBobot;
      if (it.isGraded) {
        group.gradedCount++;
        group.totalScoreEarned += it.currentScore;
      }
    }

    return Array.from(groupsMap.values());
  };

  return (
    <MainLayout>
      <div class="space-y-6 pb-12">
        {/* Header Rekap Penilaian */}
        <div class="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200/80 pb-5">
          <div>
            <div class="flex items-center gap-2 mb-1">
              <A
                href={`/cbt/proctor/${scheduleId}`}
                class="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-800 transition-colors"
              >
                <span>← Kembali ke Ruang Pengawas</span>
              </A>
              <span class="text-xs text-slate-400">• Sesi #{scheduleId}</span>
            </div>
            <h1 class="text-2xl font-bold tracking-tight text-slate-900">Rekapitulasi Nilai & Penilaian Ujian</h1>
            <p class="text-sm text-slate-500 mt-0.5">
              {data()?.schedule.examJudul} • Passing Grade:{' '}
              <span class="font-bold text-slate-700">{data()?.schedule.passingGrade}</span>{' '}
              <span class="text-xs text-slate-400">(Skala 0 - 100)</span>
              <Show when={data()?.schedule.maxScore}>
                <span class="ml-2 text-xs text-slate-400">
                  • Total Bobot Soal: <span class="font-bold text-slate-700">{data()?.schedule.maxScore}</span> Poin
                </span>
              </Show>
            </p>
          </div>

          <div class="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleRegrade}
              disabled={isRegrading()}
              class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 hover:bg-amber-100 shadow-sm transition-all active:scale-95 disabled:opacity-50"
              title="Hitung ulang otomatis seluruh skor objektif (misal setelah revisi kunci jawaban)"
            >
              <span>🔄</span>
              <span>{isRegrading() ? 'Menghitung Ulang...' : 'Hitung Ulang Nilai (Re-Grade)'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleDownloadCsv('summary')}
              class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold text-slate-700 bg-white border border-slate-200/80 hover:bg-slate-50 shadow-sm transition-all active:scale-95"
              title="Unduh Rekapitulasi Nilai Ringkas CSV"
            >
              <span>📥</span>
              <span>Rekap Ringkas (CSV)</span>
            </button>

            <button
              type="button"
              onClick={() => handleDownloadCsv('detailed')}
              class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200/80 hover:bg-indigo-100 shadow-sm transition-all active:scale-95"
              title="Unduh Matriks Rincian Jawaban Per Butir Soal Lengkap CSV"
            >
              <span>📊</span>
              <span>Matriks Butir Soal (CSV)</span>
            </button>

            <Button
              onClick={openSyncModal}
              class="rounded-full text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-sm flex items-center gap-1.5 px-4"
            >
              <span>⚡</span>
              <span>Sinkronkan ke SIMAK</span>
            </Button>
          </div>
        </div>

        {/* Error Alert */}
        <Show when={error()}>
          <div class="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">{error()}</div>
        </Show>

        <Show
          when={!loading()}
          fallback={<div class="p-8 text-center text-slate-500">Memuat rekapitulasi nilai...</div>}
        >
          {/* Kartu Evaluasi Khusus Sesi Remedial */}
          <Show when={data()?.statistics.isRemedial || data()?.schedule.sessionType === 'REMEDIAL'}>
            <div class="p-4 rounded-2xl bg-gradient-to-r from-emerald-50 via-teal-50 to-blue-50 border border-emerald-200 dark:border-emerald-900 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-600 text-white shadow-2xs">
                  <span>📈</span>
                  <span>Evaluasi Sesi Remedial</span>
                </span>
                <h4 class="text-subheadline font-bold text-secondary-900 mt-1.5">
                  Perbandingan Nilai Terhadap Sesi Induk{' '}
                  <Show when={data()?.schedule.parentScheduleName}>
                    <span class="text-secondary-600 font-normal">({data()?.schedule.parentScheduleName})</span>
                  </Show>
                </h4>
                <p class="text-caption text-secondary-600">
                  Sistem melacak selisih peningkatan atau penurunan skor peserta dibanding sesi ujian awal.
                </p>
              </div>

              <div class="flex items-center gap-2 sm:gap-3 flex-wrap">
                <div class="px-3.5 py-2 rounded-xl bg-white/90 border border-emerald-200 shadow-2xs text-center min-w-[90px]">
                  <div class="text-[11px] font-semibold text-emerald-700">↑ Meningkat</div>
                  <div class="text-lg font-bold text-emerald-600">
                    {data()?.statistics.remedialStats?.improvedCount ?? 0}
                  </div>
                </div>
                <div class="px-3.5 py-2 rounded-xl bg-white/90 border border-rose-200 shadow-2xs text-center min-w-[90px]">
                  <div class="text-[11px] font-semibold text-rose-700">↓ Menurun</div>
                  <div class="text-lg font-bold text-rose-600">
                    {data()?.statistics.remedialStats?.declinedCount ?? 0}
                  </div>
                </div>
                <div class="px-3.5 py-2 rounded-xl bg-white/90 border border-secondary-200 shadow-2xs text-center min-w-[90px]">
                  <div class="text-[11px] font-semibold text-secondary-700">= Tetap</div>
                  <div class="text-lg font-bold text-secondary-800">
                    {data()?.statistics.remedialStats?.unchangedCount ?? 0}
                  </div>
                </div>
              </div>
            </div>
          </Show>

          {/* Kartu Statistik Hasil Ujian */}
          <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div class="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-sm">
              <div class="text-xs font-semibold text-slate-500 uppercase tracking-wider">Tingkat Kelulusan</div>
              <div class="mt-2 text-2xl font-bold text-slate-900">{data()?.statistics.passRate}%</div>
              <div class="text-xs text-emerald-600 font-medium mt-1">
                {data()?.statistics.passCount} lulus dari {data()?.statistics.submittedCount} peserta
              </div>
            </div>

            <div class="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-sm">
              <div class="text-xs font-semibold text-slate-500 uppercase tracking-wider">Rata-Rata Nilai</div>
              <div class="mt-2 text-2xl font-bold text-blue-600">{data()?.statistics.averageScore}</div>
              <div class="text-xs text-slate-500 mt-1">Skala 0 - 100</div>
            </div>

            <div class="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-sm">
              <div class="text-xs font-semibold text-slate-500 uppercase tracking-wider">Nilai Tertinggi</div>
              <div class="mt-2 text-2xl font-bold text-slate-900">{data()?.statistics.highestScore}</div>
              <div class="text-xs text-slate-500 mt-1">Skor maksimum ujian</div>
            </div>

            <div class="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-sm">
              <div class="text-xs font-semibold text-slate-500 uppercase tracking-wider">Nilai Terendah</div>
              <div class="mt-2 text-2xl font-bold text-slate-900">{data()?.statistics.lowestScore}</div>
              <div class="text-xs text-slate-500 mt-1">Skor minimum peserta</div>
            </div>
          </div>

          {/* Capsule Tab Switcher */}
          <div class="flex items-center gap-2 border-b border-slate-200">
            <button
              type="button"
              onClick={() => handleTabChange('overview')}
              class={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-all ${
                activeTab() === 'overview'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              Rekap Nilai Peserta ({data()?.results.length})
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('essays')}
              class={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-all flex items-center gap-1.5 ${
                activeTab() === 'essays'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <span>Koreksi Esai Manual</span>
              <Show when={data()?.results.some((r) => r.pendingEssayCount > 0)}>
                <span class="h-2 w-2 rounded-full bg-amber-500" />
              </Show>
            </button>
          </div>

          {/* TAB 1: REKAP NILAI PESERTA */}
          <Show when={activeTab() === 'overview'}>
            <div class="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm space-y-4">
              <div class="flex items-center justify-between">
                <div class="text-sm font-semibold text-slate-800">Daftar Hasil Nilai Peserta</div>
                <div class="relative w-64">
                  <input
                    type="text"
                    placeholder="Cari nama / NIM..."
                    value={searchQuery()}
                    onInput={(e) => {
                      setSearchQuery(e.currentTarget.value);
                      setCurrentPage(1);
                    }}
                    class="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-full focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                  <span class="absolute left-2.5 top-2 text-slate-400 text-xs">🔍</span>
                </div>
              </div>

              <div class="overflow-x-auto rounded-xl border border-slate-200/70">
                <table class="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr class="bg-slate-50/80 text-slate-500 text-xs font-semibold uppercase tracking-wider border-b border-slate-200">
                      <th class="py-3 px-4">Peserta</th>
                      <th class="py-3 px-4">Status Pengerjaan</th>
                      <th class="py-3 px-4 text-center">Skor Objektif</th>
                      <th class="py-3 px-4 text-center">Skor Esai</th>
                      <th class="py-3 px-4 text-center">Total Skor</th>
                      <th class="py-3 px-4 text-center">Nilai Skala (0 - 100)</th>
                      <th class="py-3 px-4 text-center">Kelulusan</th>
                      <th class="py-3 px-4 text-right">Esai Pending</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    <For each={paginatedResults()}>
                      {(r) => (
                        <tr class="hover:bg-slate-50/60 transition-colors">
                          <td class="py-3.5 px-4">
                            <div class="font-semibold text-slate-900">{r.namaLengkap}</div>
                            <div class="text-xs text-slate-500 font-mono mt-0.5">{r.nomorPeserta}</div>
                          </td>

                          <td class="py-3.5 px-4">
                            <span
                              class={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                                r.status === 'GRADED' || r.status === 'SUBMITTED'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : r.status === 'LOCKED'
                                    ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                    : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {r.status}
                            </span>
                          </td>

                          <td class="py-3.5 px-4 text-center font-mono text-slate-700">
                            {r.objectiveScore !== null ? r.objectiveScore.toFixed(2) : '-'}
                          </td>

                          <td class="py-3.5 px-4 text-center font-mono text-slate-700">
                            {r.essayScore !== null ? r.essayScore.toFixed(2) : '-'}
                          </td>

                          <td class="py-3.5 px-4 text-center">
                            <Show
                              when={r.finalScore !== null}
                              fallback={<span class="font-mono text-slate-400">-</span>}
                            >
                              <span class="font-bold font-mono text-slate-900">{r.finalScore?.toFixed(2)}</span>
                              <span class="text-xs text-slate-400 font-mono">
                                {' '}
                                / {r.maxScore ?? data()?.schedule.maxScore ?? 100}
                              </span>
                            </Show>
                          </td>

                          <td class="py-3.5 px-4 text-center">
                            <Show
                              when={r.scaledScore !== null && r.scaledScore !== undefined}
                              fallback={<span class="font-mono text-slate-400">-</span>}
                            >
                              <div class="flex flex-col items-center gap-1">
                                <span class="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold font-mono bg-blue-50 text-blue-700 border border-blue-200">
                                  {r.scaledScore?.toFixed(2)}
                                </span>
                                <Show when={r.scoreTrend}>
                                  <span
                                    class={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                      r.scoreTrend === 'UP'
                                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                        : r.scoreTrend === 'DOWN'
                                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                          : 'bg-secondary-100 text-secondary-600 border border-secondary-200'
                                    }`}
                                    title={`Nilai Sesi Induk: ${r.previousScaledScore ?? '-'}`}
                                  >
                                    <span>{r.scoreTrend === 'UP' ? '↑' : r.scoreTrend === 'DOWN' ? '↓' : '='}</span>
                                    <span>
                                      {typeof r.scoreDelta === 'number' && r.scoreDelta > 0
                                        ? `+${r.scoreDelta}`
                                        : (r.scoreDelta ?? '0')}
                                    </span>
                                  </span>
                                </Show>
                              </div>
                            </Show>
                          </td>

                          <td class="py-3.5 px-4 text-center">
                            <Show when={r.isPassed !== null} fallback={<span class="text-xs text-slate-400">-</span>}>
                              <span
                                class={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${
                                  r.isPassed ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                                }`}
                              >
                                {r.isPassed ? 'LULUS' : 'TIDAK LULUS'}
                              </span>
                            </Show>
                          </td>

                          <td class="py-3.5 px-4 text-right">
                            <Show when={r.pendingEssayCount > 0}>
                              <button
                                type="button"
                                onClick={() => handleTabChange('essays')}
                                class="inline-flex items-center gap-1 text-xs font-bold text-amber-600 hover:underline"
                              >
                                <span>✍️ {r.pendingEssayCount} belum dinilai</span>
                              </button>
                            </Show>
                          </td>
                        </tr>
                      )}
                    </For>
                  </tbody>
                </table>
              </div>

              {/* Pagination Controls Rekap Nilai */}
              <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs text-slate-500">
                <div class="flex items-center gap-3">
                  <span>
                    Menampilkan{' '}
                    <strong class="text-slate-700">
                      {filteredResults().length === 0 ? 0 : (currentPage() - 1) * pageSize() + 1}
                    </strong>{' '}
                    -{' '}
                    <strong class="text-slate-700">
                      {Math.min(currentPage() * pageSize(), filteredResults().length)}
                    </strong>{' '}
                    dari <strong class="text-slate-700">{filteredResults().length}</strong> peserta
                  </span>

                  <div class="flex items-center gap-1.5">
                    <span>Baris:</span>
                    <select
                      value={pageSize()}
                      onChange={(e) => {
                        setPageSize(Number(e.currentTarget.value));
                        setCurrentPage(1);
                      }}
                      class="px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 font-semibold text-slate-700 focus:ring-1 focus:ring-blue-500"
                    >
                      <option value={10}>10</option>
                      <option value={25}>25</option>
                      <option value={50}>50</option>
                      <option value={100}>100</option>
                    </select>
                  </div>
                </div>

                <div class="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={currentPage() === 1}
                    onClick={() => setCurrentPage(1)}
                    class="px-2 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium"
                    title="Halaman Pertama"
                  >
                    ⏮
                  </button>
                  <button
                    type="button"
                    disabled={currentPage() === 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    class="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium"
                  >
                    ◀ Sebelumnya
                  </button>
                  <span class="px-3 py-1 font-semibold text-slate-700">
                    {currentPage()} / {totalPages()}
                  </span>
                  <button
                    type="button"
                    disabled={currentPage() >= totalPages()}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages(), p + 1))}
                    class="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium"
                  >
                    Selanjutnya ▶
                  </button>
                  <button
                    type="button"
                    disabled={currentPage() >= totalPages()}
                    onClick={() => setCurrentPage(totalPages())}
                    class="px-2 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium"
                    title="Halaman Terakhir"
                  >
                    ⏭
                  </button>
                </div>
              </div>
            </div>
          </Show>

          {/* TAB 2: KOREKSI ESAI & ISIAN SINGKAT MANUAL */}
          <Show when={activeTab() === 'essays'}>
            <div class="space-y-4">
              {/* Filtering Controls Bar */}
              <div class="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div class="flex items-center gap-2 flex-1 max-w-md">
                  <div class="relative flex-1">
                    <input
                      type="text"
                      placeholder="Cari nama atau NIM peserta..."
                      value={essaySearchQuery()}
                      onInput={(e) => setEssaySearchQuery(e.currentTarget.value)}
                      class="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-full focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                    <span class="absolute left-2.5 top-2 text-slate-400 text-xs">🔍</span>
                  </div>
                </div>

                <div class="flex items-center gap-2 flex-wrap text-xs">
                  {/* Filter Status Koreksi */}
                  <div class="flex items-center gap-1 bg-slate-100 p-0.5 rounded-full">
                    <button
                      type="button"
                      onClick={() => setEssayStatusFilter('ALL')}
                      class={`px-3 py-1 rounded-full font-semibold transition ${
                        essayStatusFilter() === 'ALL'
                          ? 'bg-white text-blue-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Semua
                    </button>
                    <button
                      type="button"
                      onClick={() => setEssayStatusFilter('UNGRADED')}
                      class={`px-3 py-1 rounded-full font-semibold transition ${
                        essayStatusFilter() === 'UNGRADED'
                          ? 'bg-white text-amber-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Belum Dinilai
                    </button>
                    <button
                      type="button"
                      onClick={() => setEssayStatusFilter('GRADED')}
                      class={`px-3 py-1 rounded-full font-semibold transition ${
                        essayStatusFilter() === 'GRADED'
                          ? 'bg-white text-emerald-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Sudah Dinilai
                    </button>
                  </div>

                  {/* Filter Tipe Soal */}
                  <select
                    value={essayTypeFilter()}
                    onChange={(e) => setEssayTypeFilter(e.currentTarget.value as 'ALL' | 'ESSAY' | 'SHORT_ANSWER')}
                    class="px-3 py-1 rounded-full border border-slate-200 bg-slate-50 font-semibold text-slate-700 focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="ALL">Semua Tipe Soal</option>
                    <option value="ESSAY">Hanya Esai</option>
                    <option value="SHORT_ANSWER">Hanya Isian Singkat</option>
                  </select>

                  {/* Pengaturan Ukuran Notasi KaTeX */}
                  <div class="flex items-center gap-1.5 bg-blue-50/90 border border-blue-200 px-3 py-1 rounded-full text-xs shadow-2xs">
                    <span class="font-bold font-mono text-blue-700 text-[11px]">∑ Notasi:</span>
                    <button
                      type="button"
                      onClick={() => setMathScale(Math.max(0.9, Math.round((mathScale() - 0.25) * 100) / 100))}
                      class="w-5 h-5 rounded-full flex items-center justify-center font-bold bg-white text-blue-800 hover:bg-blue-100 active:scale-95 transition shadow-2xs"
                      title="Perkecil Ukuran Rumus KaTeX (-25%)"
                    >
                      -
                    </button>
                    <button
                      type="button"
                      onClick={cycleMathScale}
                      class="font-mono font-bold text-blue-900 hover:underline px-1 text-[11px] min-w-[36px] text-center cursor-pointer"
                      title="Klik untuk siklus ukuran rumus (100% - 200%)"
                    >
                      {Math.round(mathScale() * 100)}%
                    </button>
                    <button
                      type="button"
                      onClick={() => setMathScale(Math.min(2.0, Math.round((mathScale() + 0.25) * 100) / 100))}
                      class="w-5 h-5 rounded-full flex items-center justify-center font-bold bg-white text-blue-800 hover:bg-blue-100 active:scale-95 transition shadow-2xs"
                      title="Perbesar Ukuran Rumus KaTeX (+25%)"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              {/* Daftar Jawaban Terkelompok per Peserta */}
              <Show
                when={!loadingEssays()}
                fallback={
                  <div class="p-8 text-center text-slate-500">Memuat lembar jawaban esai & isian singkat...</div>
                }
              >
                <For
                  each={groupedEssays()}
                  fallback={
                    <div class="p-12 text-center bg-white rounded-2xl border border-slate-200/80 text-slate-400 space-y-1">
                      <p class="font-semibold text-slate-600">Tidak ada lembar jawaban yang cocok dengan filter.</p>
                      <p class="text-xs">Silakan periksa kriteria pencarian atau pilih sesi ujian lainnya.</p>
                    </div>
                  }
                >
                  {(group) => (
                    <div class="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden space-y-0">
                      {/* Header Kartu Peserta */}
                      <div class="p-5 bg-slate-50/80 border-b border-slate-200/80 flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div class="flex items-center gap-3">
                          <div class="w-10 h-10 rounded-2xl bg-blue-100 text-blue-700 font-bold flex items-center justify-center text-sm shadow-2xs">
                            👤
                          </div>
                          <div>
                            <div class="text-sm font-bold text-slate-900">{group.participantName}</div>
                            <div class="text-xs text-slate-500 font-mono">
                              NIM / Nomor Peserta: <span class="font-bold text-slate-700">{group.nomorPeserta}</span>
                            </div>
                          </div>
                        </div>

                        <div class="flex items-center gap-2 flex-wrap">
                          <span class="px-3 py-1 rounded-full text-xs font-semibold bg-white border border-slate-200 text-slate-700 shadow-2xs">
                            {group.totalCount} Butir Jawaban ({group.gradedCount} selesai)
                          </span>
                          <Show
                            when={group.gradedCount === group.totalCount}
                            fallback={
                              <span class="px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200 shadow-2xs">
                                ✍️ Perlu Diperiksa
                              </span>
                            }
                          >
                            <span class="px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-2xs">
                              ✓ Seluruhnya Dinilai
                            </span>
                          </Show>
                        </div>
                      </div>

                      {/* Daftar Butir Soal & Lembar Jawaban Mahasiswa Ini */}
                      <div class="p-5 space-y-6 divide-y divide-slate-100">
                        <For each={group.items}>
                          {(item, itemIdx) => (
                            <div class={`space-y-4 ${itemIdx() > 0 ? 'pt-6' : ''}`}>
                              {/* Sub-header Butir Soal */}
                              <div class="flex items-center justify-between gap-2 flex-wrap">
                                <div class="flex items-center gap-2">
                                  <span class="px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 text-slate-700 font-mono">
                                    Soal #{item.questionId}
                                  </span>
                                  <span
                                    class={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                      item.tipeSoal === 'SHORT_ANSWER'
                                        ? 'bg-purple-100 text-purple-800 border border-purple-200'
                                        : 'bg-blue-100 text-blue-800 border border-blue-200'
                                    }`}
                                  >
                                    {item.tipeSoal === 'SHORT_ANSWER' ? 'ISIAN SINGKAT' : 'ESAI'}
                                  </span>
                                  <span class="text-xs font-semibold text-slate-500">
                                    Bobot Maks: <strong class="text-slate-800">{item.maxBobot}</strong> Poin
                                  </span>
                                </div>

                                <Show when={item.isGraded}>
                                  <span class="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                    ✓ Sudah Disimpan ({item.currentScore} Poin)
                                  </span>
                                </Show>
                              </div>

                              {/* Teks Pertanyaan & Pedoman Penskoran */}
                              <div class="p-4 rounded-2xl bg-slate-50/70 border border-slate-200/60 space-y-2">
                                <div class="flex items-center justify-between">
                                  <div class="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                                    Pertanyaan Ujian:
                                  </div>
                                  <Show
                                    when={hasEquation(item.pertanyaanMarkdown) || hasEquation(item.rubrikPenskoran)}
                                  >
                                    <button
                                      type="button"
                                      onClick={cycleMathScale}
                                      class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 hover:bg-blue-200 active:scale-95 flex items-center gap-1 transition cursor-pointer"
                                      title="Klik untuk memperbesar / mengubah ukuran rumus KaTeX"
                                    >
                                      <span>∑</span>
                                      <span>Perbesar Rumus ({Math.round(mathScale() * 100)}%) 🔍</span>
                                    </button>
                                  </Show>
                                </div>
                                <div class="text-sm text-slate-900 leading-relaxed">
                                  <MarkdownViewer content={item.pertanyaanMarkdown} class="text-sm leading-relaxed" />
                                </div>
                                <Show when={item.rubrikPenskoran}>
                                  <div class="pt-2 mt-2 border-t border-slate-200/60 text-xs text-slate-600 flex items-start gap-1.5 flex-wrap">
                                    <span class="font-bold">Pedoman Penskoran:</span>
                                    <div class="flex-1 min-w-[200px]">
                                      <MarkdownViewer
                                        content={item.rubrikPenskoran}
                                        class="text-xs inline leading-normal"
                                      />
                                    </div>
                                  </div>
                                </Show>
                              </div>

                              {/* Info Isian Singkat: Kemiripan & Alternatif Kunci */}
                              <Show when={item.tipeSoal === 'SHORT_ANSWER'}>
                                <div class="p-3.5 rounded-2xl bg-purple-50/60 border border-purple-200/80 space-y-1.5 text-xs">
                                  <div class="flex items-center gap-2 flex-wrap">
                                    <span class="font-bold text-purple-900">🤖 Evaluasi Kemiripan Otomatis:</span>
                                    <Show
                                      when={
                                        item.similarityPercentage !== null && item.similarityPercentage !== undefined
                                      }
                                    >
                                      <span class="inline-flex items-center px-2 py-0.5 rounded-md font-bold font-mono bg-purple-200 text-purple-900">
                                        {item.similarityPercentage}% Cocok
                                      </span>
                                    </Show>
                                    <Show when={item.bestMatchedKey}>
                                      <span class="text-secondary-600 text-[11px]">
                                        (Kunci terdekat:{' '}
                                        <code class="font-mono bg-white px-1.5 py-0.5 rounded border border-purple-200 font-bold text-purple-800">
                                          {item.bestMatchedKey}
                                        </code>
                                        )
                                      </span>
                                    </Show>
                                  </div>
                                  <Show when={item.kunciIsianSingkat}>
                                    <div class="text-[11px] text-purple-800/90">
                                      <strong>Alternatif Kunci Resmi:</strong>{' '}
                                      {Array.isArray(item.kunciIsianSingkat)
                                        ? item.kunciIsianSingkat.join(' • ')
                                        : item.kunciIsianSingkat}
                                    </div>
                                  </Show>
                                </div>
                              </Show>

                              {/* Jawaban Peserta */}
                              <div class="p-4 rounded-2xl bg-blue-50/30 border border-blue-200/60 space-y-2.5">
                                <div class="flex items-center justify-between flex-wrap gap-2">
                                  <div class="text-[11px] font-bold text-blue-900 uppercase tracking-wider flex items-center gap-1.5">
                                    <span>Jawaban Peserta:</span>
                                    <Show when={hasEquation(item.answerText)}>
                                      <button
                                        type="button"
                                        onClick={cycleMathScale}
                                        class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200 hover:bg-blue-200 active:scale-95 flex items-center gap-1 transition cursor-pointer"
                                        title="Klik untuk memperbesar / mengubah skala notasi rumus KaTeX"
                                      >
                                        <span>∑</span>
                                        <span>Perbesar Rumus ({Math.round(mathScale() * 100)}%) 🔍</span>
                                      </button>
                                    </Show>
                                  </div>

                                  {/* Toggle View: Pratinjau Terformat vs Teks Mentah (Raw) */}
                                  <div class="flex items-center bg-white rounded-full p-0.5 border border-blue-200/80 text-[11px] shadow-2xs">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEssayViewModes({
                                          ...essayViewModes(),
                                          [item.answerId]: 'preview',
                                        })
                                      }
                                      class={`px-2.5 py-0.5 rounded-full font-medium transition active:scale-95 ${
                                        (essayViewModes()[item.answerId] ?? 'preview') === 'preview'
                                          ? 'bg-blue-600 text-white font-semibold shadow-xs'
                                          : 'text-slate-600 hover:text-slate-900'
                                      }`}
                                      title="Tampilkan rumus matematika & format teks ter-render rapi"
                                    >
                                      📐 Pratinjau
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEssayViewModes({
                                          ...essayViewModes(),
                                          [item.answerId]: 'raw',
                                        })
                                      }
                                      class={`px-2.5 py-0.5 rounded-full font-medium transition active:scale-95 ${
                                        essayViewModes()[item.answerId] === 'raw'
                                          ? 'bg-blue-600 text-white font-semibold shadow-xs'
                                          : 'text-slate-600 hover:text-slate-900'
                                      }`}
                                      title="Tampilkan teks sintaks mentah apa adanya"
                                    >
                                      📝 Teks Mentah
                                    </button>
                                  </div>
                                </div>

                                <Show
                                  when={essayViewModes()[item.answerId] === 'raw'}
                                  fallback={
                                    <div class="text-sm text-slate-900 bg-white p-4 rounded-xl border border-blue-100 leading-relaxed min-h-[56px]">
                                      <Show
                                        when={item.answerText && item.answerText.trim().length > 0}
                                        fallback={
                                          <span class="italic text-slate-400 text-xs">
                                            (Peserta tidak mengisi jawaban teks)
                                          </span>
                                        }
                                      >
                                        <MarkdownViewer content={item.answerText} class="text-sm leading-relaxed" />
                                      </Show>
                                    </div>
                                  }
                                >
                                  <div class="text-xs text-slate-900 whitespace-pre-wrap bg-white p-4 rounded-xl border border-blue-100 font-mono leading-relaxed min-h-[56px] selection:bg-blue-100">
                                    {item.answerText || '(Peserta tidak mengisi jawaban teks)'}
                                  </div>
                                </Show>

                                <Show when={item.attachmentUrl}>
                                  <div class="pt-1">
                                    <a
                                      href={item.attachmentUrl!}
                                      target="_blank"
                                      rel="noreferrer"
                                      class="inline-flex items-center gap-1.5 text-xs text-blue-700 font-semibold hover:underline"
                                    >
                                      <span>📎 Buka Berkas Lampiran Jawaban</span>
                                    </a>
                                  </div>
                                </Show>
                              </div>

                              {/* Form Input Penilaian & Catatan Feedback */}
                              <div class="flex flex-col md:flex-row items-end gap-3 pt-1">
                                <div class="w-full md:w-44">
                                  <label class="block text-xs font-bold text-slate-700 mb-1">
                                    Beri Skor (0 - {item.maxBobot})
                                  </label>
                                  <input
                                    type="number"
                                    min="0"
                                    max={item.maxBobot}
                                    step="0.5"
                                    value={essayScores()[item.answerId] ?? 0}
                                    onInput={(e) => {
                                      const val = Number.parseFloat(e.currentTarget.value) || 0;
                                      setEssayScores({ ...essayScores(), [item.answerId]: val });
                                    }}
                                    class="w-full px-3 py-2 text-sm font-bold font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                  />
                                </div>

                                <div class="w-full flex-1">
                                  <label class="block text-xs font-bold text-slate-700 mb-1">
                                    Catatan Korektor / Feedback Mahasiswa
                                  </label>
                                  <input
                                    type="text"
                                    placeholder="Tuliskan catatan perbaikan atau apresiasi jawaban..."
                                    value={essayFeedbacks()[item.answerId] ?? ''}
                                    onInput={(e) => {
                                      setEssayFeedbacks({
                                        ...essayFeedbacks(),
                                        [item.answerId]: e.currentTarget.value,
                                      });
                                    }}
                                    class="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                  />
                                </div>

                                <Button
                                  onClick={() => handleSaveEssayGrade(item.answerId, item.maxBobot)}
                                  disabled={savingEssayId() === item.answerId}
                                  class="rounded-xl text-xs bg-blue-600 hover:bg-blue-700 text-white font-semibold px-4 py-2"
                                >
                                  {savingEssayId() === item.answerId ? 'Menyimpan...' : 'Simpan Nilai'}
                                </Button>
                              </div>
                            </div>
                          )}
                        </For>
                      </div>
                    </div>
                  )}
                </For>
              </Show>
            </div>
          </Show>
        </Show>

        {/* Modal Sinkronisasi Nilai ke SIMAK / PMB */}
        <Show when={showSyncModal()}>
          <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fade-in">
            <div class="w-full max-w-xl bg-white rounded-3xl p-6 shadow-2xl border border-slate-200/80 space-y-4 max-h-[90vh] overflow-y-auto">
              <div class="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 class="text-base font-bold text-slate-900 flex items-center gap-2">
                  <span>⚡</span> Sinkronisasi Nilai ke Sistem Inti SIMAK
                </h3>
                <button
                  type="button"
                  onClick={() => setShowSyncModal(false)}
                  class="text-slate-400 hover:text-slate-600 p-1 text-sm font-semibold"
                >
                  ✕
                </button>
              </div>

              <p class="text-xs text-slate-500">
                Fitur ini akan menyinkronkan seluruh nilai akhir peserta ujian CBT ke basis data perkuliahan SIMAK
                (Komponen/Sub-Komponen Nilai KHS Mahasiswa) atau Seleksi PMB secara atomik.
              </p>

              <div class="space-y-3">
                <label class="block text-xs font-semibold text-slate-700">Target Sistem Tujuan</label>
                <div class="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setSyncTargetType('AUTO')}
                    class={`py-2 text-xs font-semibold rounded-xl border transition-all ${
                      syncTargetType() === 'AUTO'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    Otomatis ({data()?.schedule.contextType})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSyncTargetType('AKADEMIK')}
                    class={`py-2 text-xs font-semibold rounded-xl border transition-all ${
                      syncTargetType() === 'AKADEMIK'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    KHS Perkuliahan
                  </button>
                  <button
                    type="button"
                    onClick={() => setSyncTargetType('PMB')}
                    class={`py-2 text-xs font-semibold rounded-xl border transition-all ${
                      syncTargetType() === 'PMB'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    Seleksi PMB
                  </button>
                </div>
              </div>

              {/* Opsi Komponen Nilai Kelas Perkuliahan */}
              <Show when={syncTargetType() === 'AKADEMIK' || syncTargetType() === 'AUTO'}>
                <div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3.5">
                  <span class="block text-xs font-semibold text-slate-800">Target Kelas & Komponen KHS:</span>

                  {/* Dropdown Kelas Kuliah */}
                  <div>
                    <label class="block text-[11px] font-semibold text-slate-700 mb-1">Pilih Kelas Perkuliahan:</label>
                    <select
                      value={selectedKelasId() || ''}
                      onChange={(e) => {
                        const val = e.currentTarget.value ? Number(e.currentTarget.value) : null;
                        setSelectedKelasId(val);
                        setSelectedComponentId(null);
                        setSelectedSubComponentId(null);
                      }}
                      class="w-full px-3 py-1.5 rounded-xl text-xs border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                    >
                      <option value="">-- Gunakan Kelas Bawaan Sesi ({data()?.schedule.namaSesi}) --</option>
                      <For each={academicTargets()}>
                        {(target) => {
                          const rawKelas = (target.nama || '').trim();
                          const kelasDisplay = rawKelas
                            ? rawKelas.toLowerCase().startsWith('kelas')
                              ? rawKelas
                              : `Kelas ${rawKelas}`
                            : '';
                          return (
                            <option value={target.id}>
                              [{target.kodeMk}] {target.namaMk}
                              {kelasDisplay ? ` - ${kelasDisplay}` : ''} ({target.prodiNama})
                              {target.tahunAjaran ? ` • ${target.tahunAjaran}` : ''}
                            </option>
                          );
                        }}
                      </For>
                    </select>
                  </div>

                  {/* Pilihan Tingkatan Target (Komponen Utama vs Sub-Komponen) */}
                  <div>
                    <label class="block text-[11px] font-semibold text-slate-700 mb-1">
                      Tingkatan Penilaian Target:
                    </label>
                    <div class="flex items-center gap-3">
                      <label class="flex items-center gap-1.5 text-xs text-slate-800 cursor-pointer">
                        <input
                          type="radio"
                          name="syncTier"
                          checked={syncTier() === 'MAIN'}
                          onChange={() => setSyncTier('MAIN')}
                          class="text-blue-600"
                        />
                        <span>Komponen Utama (UTS / UAS / dsb)</span>
                      </label>
                      <label class="flex items-center gap-1.5 text-xs text-slate-800 cursor-pointer">
                        <input
                          type="radio"
                          name="syncTier"
                          checked={syncTier() === 'SUB'}
                          onChange={() => setSyncTier('SUB')}
                          class="text-blue-600"
                        />
                        <span>Sub-Komponen Nilai (Tugas / Kuis)</span>
                      </label>
                    </div>
                  </div>

                  {/* KONDISI KOMPONEN UTAMA */}
                  <Show when={syncTier() === 'MAIN'}>
                    <div class="space-y-2 border-t border-slate-200/80 pt-2">
                      <label class="flex items-start gap-2.5 text-xs cursor-pointer">
                        <input
                          type="radio"
                          name="syncMode"
                          checked={academicSyncMode() === 'EXISTING'}
                          onChange={() => setAcademicSyncMode('EXISTING')}
                          class="mt-0.5 text-blue-600"
                        />
                        <div>
                          <span class="font-semibold text-slate-900">Sinkronkan ke Komponen Utama yang Ada</span>
                          <p class="text-slate-500 text-[11px] mt-0.5">
                            Menyinkronkan langsung ke komponen nilai yang terdaftar pada kelas mata kuliah.
                          </p>
                        </div>
                      </label>

                      <Show when={academicSyncMode() === 'EXISTING'}>
                        <div class="pl-6">
                          <select
                            value={selectedComponentId() || ''}
                            onChange={(e) =>
                              setSelectedComponentId(e.currentTarget.value ? Number(e.currentTarget.value) : null)
                            }
                            class="w-full px-3 py-1.5 rounded-xl text-xs border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                          >
                            <option value="">-- Pilih Komponen Nilai Kelas --</option>
                            <For
                              each={
                                academicTargets().find(
                                  (t) => (t.id || t.kelasId) === (selectedKelasId() || data()?.schedule.kelasKuliahId),
                                )?.components || []
                              }
                            >
                              {(comp) => (
                                <option value={comp.id}>
                                  {comp.nama} (Bobot: {comp.bobot}%)
                                </option>
                              )}
                            </For>
                          </select>
                        </div>
                      </Show>

                      <label class="flex items-start gap-2.5 text-xs cursor-pointer">
                        <input
                          type="radio"
                          name="syncMode"
                          checked={academicSyncMode() === 'NEW'}
                          onChange={() => setAcademicSyncMode('NEW')}
                          class="mt-0.5 text-blue-600"
                        />
                        <div>
                          <span class="font-semibold text-slate-900">Buat Komponen Baru Otomatis (Bobot Awal 0%)</span>
                          <p class="text-slate-500 text-[11px] mt-0.5">
                            Membuat komponen baru di kelas perkuliahan dengan bobot awal 0%. Nilai CBT langsung terekam
                            tanpa merusak proporsi bobot nilai perkuliahan yang sudah berjalan.
                          </p>
                        </div>
                      </label>

                      <Show when={academicSyncMode() === 'NEW'}>
                        <div class="pl-6">
                          <input
                            type="text"
                            placeholder={`Contoh: Ujian CBT - ${data()?.schedule.examJudul || 'Mandiri'}`}
                            value={newComponentName()}
                            onInput={(e) => setNewComponentName(e.currentTarget.value)}
                            class="w-full px-3 py-1.5 rounded-xl text-xs border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                          />
                        </div>
                      </Show>
                    </div>
                  </Show>

                  {/* KONDISI SUB-KOMPONEN */}
                  <Show when={syncTier() === 'SUB'}>
                    <div class="space-y-2.5 border-t border-slate-200/80 pt-2">
                      <div>
                        <label class="block text-[11px] font-semibold text-slate-700 mb-1">
                          Pilih Komponen Induk (Tempat Sub-Komponen Berada):
                        </label>
                        <select
                          value={selectedComponentId() || ''}
                          onChange={(e) => {
                            setSelectedComponentId(e.currentTarget.value ? Number(e.currentTarget.value) : null);
                            setSelectedSubComponentId(null);
                          }}
                          class="w-full px-3 py-1.5 rounded-xl text-xs border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                        >
                          <option value="">-- Pilih Komponen Induk --</option>
                          <For
                            each={
                              academicTargets().find(
                                (t) => (t.id || t.kelasId) === (selectedKelasId() || data()?.schedule.kelasKuliahId),
                              )?.components || []
                            }
                          >
                            {(comp) => (
                              <option value={comp.id}>
                                {comp.nama} (Bobot Induk: {comp.bobot}%)
                              </option>
                            )}
                          </For>
                        </select>
                      </div>

                      <div class="space-y-2">
                        <label class="flex items-start gap-2.5 text-xs cursor-pointer">
                          <input
                            type="radio"
                            name="subSyncMode"
                            checked={!createNewSubComponent()}
                            onChange={() => setCreateNewSubComponent(false)}
                            class="mt-0.5 text-blue-600"
                          />
                          <div>
                            <span class="font-semibold text-slate-900">Sinkronkan ke Sub-Komponen yang Sudah Ada</span>
                          </div>
                        </label>

                        <Show when={!createNewSubComponent()}>
                          <div class="pl-6">
                            <select
                              value={selectedSubComponentId() || ''}
                              onChange={(e) =>
                                setSelectedSubComponentId(e.currentTarget.value ? Number(e.currentTarget.value) : null)
                              }
                              class="w-full px-3 py-1.5 rounded-xl text-xs border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                            >
                              <option value="">-- Pilih Sub-Komponen --</option>
                              <For
                                each={
                                  academicTargets()
                                    .find(
                                      (t) =>
                                        (t.id || t.kelasId) === (selectedKelasId() || data()?.schedule.kelasKuliahId),
                                    )
                                    ?.components?.find((c) => c.id === selectedComponentId())?.subComponents || []
                                }
                              >
                                {(sub) => (
                                  <option value={sub.id}>
                                    {sub.nama} (Bobot: {sub.bobot}%)
                                  </option>
                                )}
                              </For>
                            </select>
                          </div>
                        </Show>

                        <label class="flex items-start gap-2.5 text-xs cursor-pointer">
                          <input
                            type="radio"
                            name="subSyncMode"
                            checked={createNewSubComponent()}
                            onChange={() => setCreateNewSubComponent(true)}
                            class="mt-0.5 text-blue-600"
                          />
                          <div>
                            <span class="font-semibold text-slate-900">Buat Sub-Komponen Baru (Bobot Awal 0%)</span>
                            <p class="text-slate-500 text-[11px] mt-0.5">
                              Membuat butir penilaian sub-komponen baru pada komponen induk terpilih.
                            </p>
                          </div>
                        </label>

                        <Show when={createNewSubComponent()}>
                          <div class="pl-6">
                            <input
                              type="text"
                              placeholder={`Contoh: Kuis CBT - ${data()?.schedule.examJudul || 'Pertemuan 1'}`}
                              value={newSubComponentName()}
                              onInput={(e) => setNewSubComponentName(e.currentTarget.value)}
                              class="w-full px-3 py-1.5 rounded-xl text-xs border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                            />
                          </div>
                        </Show>
                      </div>
                    </div>
                  </Show>
                </div>
              </Show>

              {/* Pilihan Skala Konversi Nilai ke SIMAK */}
              <div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div class="flex items-center justify-between">
                  <label class="block text-xs font-semibold text-slate-800">Skala Target Konversi Nilai:</label>
                  <span class="text-[11px] text-slate-500">
                    Skala Sistem SIMAK:{' '}
                    <strong class="text-slate-700">0 - {data()?.schedule.simakScaleMax ?? 100}</strong>
                  </span>
                </div>
                <div class="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setSyncScaleMode('AUTO')}
                    class={`py-2 px-2 text-xs font-semibold rounded-xl border transition-all text-center ${
                      syncScaleMode() === 'AUTO'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div>Otomatis</div>
                    <div class="text-[10px] opacity-80 font-normal">
                      Ikuti SIMAK (0 - {data()?.schedule.simakScaleMax ?? 100})
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSyncScaleMode('0-100')}
                    class={`py-2 px-2 text-xs font-semibold rounded-xl border transition-all text-center ${
                      syncScaleMode() === '0-100'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div>Skala 0 - 100</div>
                    <div class="text-[10px] opacity-80 font-normal">Contoh: 85.50</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSyncScaleMode('0-10')}
                    class={`py-2 px-2 text-xs font-semibold rounded-xl border transition-all text-center ${
                      syncScaleMode() === '0-10'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div>Skala 0 - 10</div>
                    <div class="text-[10px] opacity-80 font-normal">Contoh: 8.55</div>
                  </button>
                </div>
                <p class="text-[11px] text-slate-500">
                  Nilai akhir peserta ujian CBT (skor skala 0-100) akan otomatis dikonversi sesuai skala di atas saat
                  disimpan ke KHS mahasiswa.
                </p>
              </div>

              {/* Tampilan Hasil Sinkronisasi */}
              <Show when={syncResult()}>
                <div class="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2 text-xs text-emerald-800">
                  <div class="font-bold flex items-center gap-1.5 text-sm">
                    <span>✓</span> Sinkronisasi Berhasil!
                  </div>
                  <div>
                    Disinkronkan: <span class="font-bold">{syncResult()?.syncedCount}</span> peserta • Dilewati:{' '}
                    <span class="font-bold">{syncResult()?.skippedCount}</span>
                  </div>
                  <Show when={syncResult()?.targetDetails.komponenNama}>
                    <div>
                      Komponen Target: <span class="font-semibold">{syncResult()?.targetDetails.komponenNama}</span>
                    </div>
                  </Show>
                  <div class="max-h-32 overflow-y-auto space-y-1 pt-1 font-mono text-[11px] text-slate-600">
                    <For each={syncResult()?.logs}>{(log) => <div>• {log}</div>}</For>
                  </div>
                </div>
              </Show>

              <div class="flex justify-end gap-2 pt-2">
                <Button
                  variant="secondary"
                  onClick={() => setShowSyncModal(false)}
                  disabled={isSyncing()}
                  class="rounded-full text-xs"
                >
                  Tutup
                </Button>
                <Button
                  onClick={handleSyncScores}
                  disabled={isSyncing()}
                  class="rounded-full text-xs bg-blue-600 hover:bg-blue-700 text-white"
                >
                  {isSyncing() ? 'Menyinkronkan...' : 'Mulai Sinkronisasi Sekarang'}
                </Button>
              </div>
            </div>
          </div>
        </Show>
      </div>
    </MainLayout>
  );
}
