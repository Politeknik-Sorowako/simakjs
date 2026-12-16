import { A, useParams } from '@solidjs/router';
import { createEffect, createSignal, For, onMount, Show } from 'solid-js';
import { CbtDialogModal, createCbtDialog } from '../../components/cbt/CbtDialogModal';
import {
  type EssayImportMode,
  type EssayImportRow,
  EssayScoreImportModal,
} from '../../components/cbt/EssayScoreImportModal';
import { MainLayout } from '../../components/MainLayout';
import { Button } from '../../components/ui/Button';
import { DropdownMenu } from '../../components/ui/DropdownMenu';
import { MarkdownViewer } from '../../components/ui/MarkdownViewer';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { API_URL, getAbsoluteStorageUrl } from '../../utils/api';
import { cycleMathScale, initMathScale, mathScale, setMathScale } from '../../utils/cbtMathScale';
import { exportAoaToExcel } from '../../utils/export';

type ScoreExportMode = 'summary' | 'detailed';
type ScoreExportFormat = 'csv' | 'xlsx';

interface ScoreExportPayload {
  meta: {
    scheduleId: number;
    namaSesi: string;
    judulUjian: string;
    kodeUjian: string;
    passingGrade: string;
    mode: ScoreExportMode;
    totalParticipants: number;
    generatedAtWita: string;
  };
  sheets: Array<{
    name: string;
    headers: string[];
    rows: Array<Array<string | number | null>>;
    numericHeaders: string[];
  }>;
}

interface GradingOverviewData {
  accessRole?: 'ADMIN' | 'OWNER' | 'PROCTOR' | 'GRADER';
  canSyncScores?: boolean;
  syncScopeMessage?: string;
  schedule: {
    id: number;
    namaSesi: string;
    ruangan: string | null;
    examJudul: string;
    passingGrade: number;
    nilaiMax?: number;
    hasilDirilis?: boolean | null;
    contextType: string;
    kelasKuliahId?: number | null;
    komponenNilaiId?: number | null;
    subKomponenNilaiId?: number | null;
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
    examId?: number | null;
    examLabel?: string | null;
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
  examId?: number | null;
  examLabel?: string | null;
  questionId: number;
  nomorSoal?: number | null;
  pertanyaanMarkdown: string;
  rubrikPenskoran: string | null;
  maxBobot: number;
  answerText: string;
  attachmentUrl: string | null;
  attachments?: Array<{
    id: string;
    url: string;
    fileName: string;
    mimeType: string;
    size: number;
    width?: number | null;
    height?: number | null;
    source: string;
    capturedAt: string;
    blurScore?: number | null;
  }>;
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

interface AcademicPeriodOption {
  id: string;
  nama: string;
  aktif: boolean;
}

interface AcademicTargetItem {
  id: number;
  kelasId?: number;
  nama: string;
  namaKelas?: string;
  kodeMk: string;
  namaMk: string;
  periodeId?: string;
  semester: string;
  tahunAjaran?: string;
  isPeriodeAktif?: boolean;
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

interface ReviewData {
  participant: {
    id: number;
    nomorPeserta: string;
    namaLengkap: string;
    tipePeserta: string;
    email: string | null;
    instansiAtauProdi: string | null;
  };
  attempt: {
    id: number;
    status: string;
    startedAt: string;
    expiresAt: string;
    submittedAt: string | null;
    objectiveScore: number;
    essayScore: number;
    finalScore: number;
    rawScore: number;
    maxScore: number;
    scaledScore: number;
    isPassed: boolean;
    cheatViolationCount: number;
    ipAddress: string | null;
    deviceFingerprint: string | null;
  };
  exam: {
    id: number;
    judul: string;
    kodeUjian: string;
    durasiMenit: number;
    passingGrade: number;
  };
  schedule: {
    id: number;
    namaSesi: string;
    ruangan: string | null;
  };
  summary: {
    totalQuestions: number;
    correctCount: number;
    incorrectCount: number;
    unansweredCount: number;
    doubtfulCount: number;
  };
  questions: Array<{
    urutan: number;
    questionId: number;
    tipeSoal: string;
    tingkatKesulitan: string;
    pertanyaanMarkdown: string;
    mediaUrl: string | null;
    bobot: number;
    scoringMode: string;
    passage: {
      judul: string;
      kontenMarkdown: string;
      audioUrl?: string | null;
    } | null;
    kunciIsianSingkat: unknown;
    pedomanPenskoranMarkdown: string | null;
    options: Array<{
      id: number;
      label: string;
      teksMarkdown: string;
      mediaUrl: string | null;
      isCorrect: boolean;
      scoreWeight: number;
      isSelected: boolean;
    }>;
    studentAnswer: {
      answerId: number;
      selectedOptionIds: number[] | null;
      answerText: string | null;
      attachmentUrl: string | null;
      attachments?: Array<{
        id: string;
        url: string;
        fileName: string;
        mimeType: string;
        size: number;
        width?: number | null;
        height?: number | null;
        source: string;
        capturedAt: string;
        blurScore?: number | null;
      }>;
      isDoubtful: boolean;
      isCorrect: boolean;
      scoreEarned: number;
      graderUserId: number | null;
      graderFeedback: string | null;
      clientUpdatedAt: string | null;
    } | null;
  }>;
}

interface ItemAnalysisData {
  schedule: {
    id: number;
    namaSesi: string;
    ruangan: string | null;
  };
  exam: {
    id: number;
    judul: string;
    kodeUjian: string;
    durasiMenit: number;
    passingGrade: number;
  };
  summary: {
    totalQuestions: number;
    totalParticipants: number;
    scoredCount: number;
    goodCount: number;
    reviewCount: number;
    reviseCount: number;
    averageDifficulty: number;
    averageDiscrimination: number;
  };
  items: Array<{
    urutan: number;
    questionId: number;
    tipeSoal: string;
    tingkatKesulitan: string;
    bobot: number;
    scoringMode: string;
    pertanyaanSnippet: string;
    pertanyaanMarkdown: string;
    totalParticipants: number;
    totalAnswered: number;
    totalCorrect: number;
    correctPercentage: number;
    unansweredCount: number;
    unansweredPercentage: number;
    doubtfulCount: number;
    difficultyIndex: number;
    difficultyCategory: 'MUDAH' | 'SEDANG' | 'SUKAR';
    discriminationIndex: number;
    discriminationCategory: 'SANGAT_BAIK' | 'BAIK' | 'CUKUP' | 'BURUK' | 'NEGATIF';
    recommendation: 'PERTAHANKAN' | 'TINJAU' | 'REVISI';
    recommendationReason: string;
    optionStats: Array<{
      id: number;
      label: string;
      teksMarkdown: string;
      isCorrect: boolean;
      scoreWeight: number;
      count: number;
      percentage: number;
      upperCount: number;
      lowerCount: number;
    }>;
  }>;
}

export default function CbtGradingView() {
  const params = useParams();
  const scheduleId = params.scheduleId;
  const cbtDialog = createCbtDialog();

  const [activeTab, setActiveTab] = createSignal<'overview' | 'essays' | 'analysis'>('overview');
  const [data, setData] = createSignal<GradingOverviewData | null>(null);
  const [essays, setEssays] = createSignal<PendingEssayItem[]>([]);
  const [loading, setLoading] = createSignal(true);
  const [loadingEssays, setLoadingEssays] = createSignal(false);
  const [showEssayImport, setShowEssayImport] = createSignal(false);
  const [error, setError] = createSignal('');
  const [searchQuery, setSearchQuery] = createSignal('');

  // Review Modal State
  const [showReviewModal, setShowReviewModal] = createSignal(false);
  const [loadingReview, setLoadingReview] = createSignal(false);
  const [reviewData, setReviewData] = createSignal<ReviewData | null>(null);
  const [reviewFilter, setReviewFilter] = createSignal<'ALL' | 'CORRECT' | 'INCORRECT' | 'UNANSWERED' | 'DOUBTFUL'>(
    'ALL',
  );
  const [reviewScoreInputs, setReviewScoreInputs] = createSignal<Record<number, number>>({});
  const [reviewFeedbackInputs, setReviewFeedbackInputs] = createSignal<Record<number, string>>({});
  const [isSavingReviewId, setIsSavingReviewId] = createSignal<number | null>(null);

  // Item Analysis State
  const [itemAnalysisData, setItemAnalysisData] = createSignal<ItemAnalysisData | null>(null);
  const [loadingItemAnalysis, setLoadingItemAnalysis] = createSignal(false);
  const [analysisFilter, setAnalysisFilter] = createSignal<'ALL' | 'GOOD' | 'REVIEW' | 'REVISE'>('ALL');
  const [analysisSearch, setAnalysisSearch] = createSignal('');

  // Sync Modal State
  const [showSyncModal, setShowSyncModal] = createSignal(false);
  const [isSyncing, setIsSyncing] = createSignal(false);
  const [syncResult, setSyncResult] = createSignal<SyncModalResult | null>(null);
  const [syncTargetType, setSyncTargetType] = createSignal<'AUTO' | 'AKADEMIK' | 'PMB'>('AUTO');
  const [academicPeriods, setAcademicPeriods] = createSignal<AcademicPeriodOption[]>([]);
  const [selectedPeriodeId, setSelectedPeriodeId] = createSignal<string>('');
  const [academicTargets, setAcademicTargets] = createSignal<AcademicTargetItem[]>([]);
  const [loadingTargets, setLoadingTargets] = createSignal(false);
  const [targetsError, setTargetsError] = createSignal('');
  const [selectedKelasId, setSelectedKelasId] = createSignal<number | null>(null);
  const [syncTier, setSyncTier] = createSignal<'MAIN' | 'SUB'>('MAIN');
  const [selectedComponentId, setSelectedComponentId] = createSignal<number | null>(null);
  const [selectedSubComponentId, setSelectedSubComponentId] = createSignal<number | null>(null);
  const [academicSyncMode, setAcademicSyncMode] = createSignal<'EXISTING' | 'NEW'>('EXISTING');
  const [newComponentName, setNewComponentName] = createSignal('');
  const [createNewSubComponent, setCreateNewSubComponent] = createSignal(false);
  const [newSubComponentName, setNewSubComponentName] = createSignal('');
  const [syncScaleMode, setSyncScaleMode] = createSignal<'AUTO' | '0-10' | '0-100'>('AUTO');
  const [useHighestAggregation, setUseHighestAggregation] = createSignal(false);
  const [sessionNilaiMaxInput, setSessionNilaiMaxInput] = createSignal('');
  const [sessionHasilDirilis, setSessionHasilDirilis] = createSignal<'AUTO' | 'RILIS' | 'SEMBUNYIKAN'>('AUTO');
  const [isSavingSessionSettings, setIsSavingSessionSettings] = createSignal(false);

  const effectiveKelasId = () => selectedKelasId() || data()?.schedule.kelasKuliahId || null;

  // Sesi remedial/susulan: tawarkan agregasi nilai tertinggi agar nilai baru
  // tidak menurunkan nilai sebelumnya (nilai lama & baru tetap tersimpan).
  const isRemedialOrSusulanSession = () => {
    const sessionType = data()?.schedule.sessionType;
    return (
      sessionType === 'REMEDIAL' ||
      sessionType === 'SUSULAN' ||
      Boolean(data()?.schedule.parentScheduleId) ||
      Boolean(data()?.statistics.isRemedial)
    );
  };

  const canUseHighestAggregation = () => {
    if (syncTargetType() !== 'AKADEMIK' || !isRemedialOrSusulanSession()) return false;
    if (!selectedComponentId()) return false;
    if (syncTier() === 'MAIN') return academicSyncMode() === 'EXISTING';
    return true;
  };

  const formatSyncClassLabel = (target: AcademicTargetItem): string => {
    const rawKelas = (target.namaKelas || target.nama || '').trim();
    const kodeKelas = rawKelas ? rawKelas.replace(/^kelas\s+/i, '').trim() : target.kodeMk || '-';
    return `[${kodeKelas}] ${target.namaMk}`;
  };

  const selectedTargetClass = () => {
    const kId = effectiveKelasId();
    if (!kId) return undefined;
    return academicTargets().find((t) => t.id === kId || t.kelasId === kId);
  };

  const availableComponents = () => {
    const target = selectedTargetClass();
    return target?.components || target?.komponenList || [];
  };

  const availableSubComponents = () => {
    const comp = availableComponents().find((c) => c.id === selectedComponentId());
    return comp?.subComponents || comp?.subKomponenList || [];
  };

  const fetchAcademicPeriods = async () => {
    try {
      const res = await fetch(`${API_URL}/cbt/academic-periods`, {
        credentials: 'include',
      });
      const resJson = (await res.json()) as { data?: AcademicPeriodOption[] };
      if (res.ok && Array.isArray(resJson.data)) {
        setAcademicPeriods(resJson.data);
      }
    } catch {
      // Periode bersifat opsional untuk filter; fallback ke semester aktif backend
    }
  };

  const fetchAcademicTargets = async (includeKelasId?: number, periodeIdOverride?: string) => {
    setLoadingTargets(true);
    setTargetsError('');
    try {
      const params = new URLSearchParams();
      if (includeKelasId) {
        params.set('includeKelasId', String(includeKelasId));
      }
      const pId = periodeIdOverride !== undefined ? periodeIdOverride : selectedPeriodeId();
      if (pId) {
        params.set('periodeId', pId);
      }
      const qs = params.toString();
      const res = await fetch(`${API_URL}/cbt/academic-targets${qs ? `?${qs}` : ''}`, {
        credentials: 'include',
      });
      const resJson = (await res.json()) as { data?: AcademicTargetItem[]; error?: string };
      if (!res.ok) {
        setTargetsError(resJson.error || `Gagal memuat daftar kelas & kode mata kuliah (${res.status}).`);
        setAcademicTargets([]);
        return;
      }
      setAcademicTargets(Array.isArray(resJson.data) ? resJson.data : []);
    } catch (err: unknown) {
      setTargetsError(err instanceof Error ? err.message : 'Gagal memuat daftar kelas perkuliahan.');
      setAcademicTargets([]);
    } finally {
      setLoadingTargets(false);
    }
  };

  const openSyncModal = async () => {
    setShowSyncModal(true);
    setSyncResult(null);
    const sched = data()?.schedule;
    const linkedKelasId = sched?.kelasKuliahId ?? null;
    setSelectedKelasId(linkedKelasId);
    if (sched?.subKomponenNilaiId) {
      setSyncTier('SUB');
      setSelectedComponentId(sched.komponenNilaiId ?? null);
      setSelectedSubComponentId(sched.subKomponenNilaiId);
      setCreateNewSubComponent(false);
    } else if (sched?.komponenNilaiId) {
      setSyncTier('MAIN');
      setAcademicSyncMode('EXISTING');
      setSelectedComponentId(sched.komponenNilaiId);
      setSelectedSubComponentId(null);
    } else {
      setSelectedComponentId(null);
      setSelectedSubComponentId(null);
    }
    await Promise.all([fetchAcademicPeriods(), fetchAcademicTargets(linkedKelasId || undefined)]);
  };

  // Input State Koreksi Esai
  const [essayScores, setEssayScores] = createSignal<Record<number, number>>({});
  const [essayFeedbacks, setEssayFeedbacks] = createSignal<Record<number, string>>({});
  const [savingEssayId, setSavingEssayId] = createSignal<number | null>(null);

  // View Mode Koreksi Esai (Preview KaTeX vs Teks Mentah)
  const [essayViewModes, setEssayViewModes] = createSignal<Record<number, 'preview' | 'raw'>>({});

  // Visibilitas teks soal pada tab Koreksi Esai. Default global disimpan agar
  // pemeriksa esai yang ingin fokus pada jawaban tidak perlu mengulang tiap sesi.
  const ESSAY_HIDE_QUESTIONS_KEY = 'cbt_grading_hide_questions';
  const readHideQuestionsPreference = (): boolean => {
    try {
      return localStorage.getItem(ESSAY_HIDE_QUESTIONS_KEY) === '1';
    } catch {
      return false;
    }
  };
  const [essayQuestionsHiddenByDefault, setEssayQuestionsHiddenByDefault] = createSignal<boolean>(
    readHideQuestionsPreference(),
  );
  // Override per butir; tidak diisi berarti mengikuti preferensi global.
  const [essayQuestionOverrides, setEssayQuestionOverrides] = createSignal<Record<number, boolean>>({});

  const isEssayQuestionHidden = (answerId: number): boolean => {
    const override = essayQuestionOverrides()[answerId];
    return override === undefined ? essayQuestionsHiddenByDefault() : override;
  };

  const toggleEssayQuestionVisibility = (answerId: number) => {
    const nextHidden = !isEssayQuestionHidden(answerId);
    setEssayQuestionOverrides({ ...essayQuestionOverrides(), [answerId]: nextHidden });
  };

  const toggleAllEssayQuestions = () => {
    const nextHidden = !essayQuestionsHiddenByDefault();
    setEssayQuestionsHiddenByDefault(nextHidden);
    setEssayQuestionOverrides({});
    try {
      localStorage.setItem(ESSAY_HIDE_QUESTIONS_KEY, nextHidden ? '1' : '0');
    } catch {
      // Preferensi gagal disimpan (mode privat) — abaikan, state tetap berlaku.
    }
  };

  const hasEquation = (text?: string | null): boolean => {
    if (!text) return false;
    return /(\$\$[\s\S]+?\$\$|(?<!\\)\$[^\$\n]+?\$|\\\[[\s\S]+?\\\]|\\\([^\n]+?\\\))/.test(text);
  };

  const fetchOverview = async () => {
    try {
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/grading`, {
        credentials: 'include',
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
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/grading/essays`, {
        credentials: 'include',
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
      cbtDialog.alert({
        title: 'Gagal Memuat Esai',
        message: err instanceof Error ? err.message : 'Gagal memuat daftar esai.',
        variant: 'danger',
      });
    } finally {
      setLoadingEssays(false);
    }
  };

  const normalizeParticipantKey = (value: string) => value.trim().toLowerCase();

  const essayQuestionNumbers = () => {
    const set = new Set<number>();
    for (const item of essays()) {
      if (typeof item.nomorSoal === 'number') set.add(item.nomorSoal);
    }
    return Array.from(set).sort((a, b) => a - b);
  };

  const essayImportParticipants = () => {
    const map = new Map<string, string>();
    for (const item of essays()) {
      const key = normalizeParticipantKey(item.nomorPeserta);
      if (!map.has(key)) map.set(key, item.nomorPeserta);
    }
    return Array.from(map.values());
  };

  const perNumberTemplateRows = () => {
    const rows: string[][] = [['NIM / Nomor Peserta', 'Nomor Soal', 'Skor', 'Feedback (opsional)']];
    const firstParticipant = essayImportParticipants()[0] ?? '2024001';
    const numbers = essayQuestionNumbers();
    if (numbers.length === 0) {
      rows.push([firstParticipant, '1', '0', '']);
    } else {
      for (const nomor of numbers.slice(0, 20)) rows.push([firstParticipant, String(nomor), '0', '']);
    }
    return rows;
  };

  const finalScoreTemplateRows = () => {
    const rows: string[][] = [['NIM / Nomor Peserta', 'Skor Akhir Esai', 'Feedback (opsional)']];
    const participants = essayImportParticipants();
    if (participants.length === 0) {
      rows.push(['2024001', '0', '']);
    } else {
      for (const peserta of participants.slice(0, 50)) rows.push([peserta, '0', '']);
    }
    return rows;
  };

  const round2 = (value: number) => Math.round(value * 100) / 100;

  const handleEssayImport = async (mode: EssayImportMode, rows: EssayImportRow[]) => {
    const list = essays();
    const errors: { line: number; error: string }[] = [];
    const items: Array<{ attemptAnswerId: number; score: number; feedback?: string }> = [];

    const byNumberKey = new Map<string, PendingEssayItem>();
    for (const item of list) {
      const nomor = item.nomorSoal ?? item.questionId;
      byNumberKey.set(`${normalizeParticipantKey(item.nomorPeserta)}|${nomor}`, item);
    }
    const byParticipant = new Map<string, PendingEssayItem[]>();
    for (const item of list) {
      const key = normalizeParticipantKey(item.nomorPeserta);
      const group = byParticipant.get(key) ?? [];
      group.push(item);
      byParticipant.set(key, group);
    }

    rows.forEach((row, index) => {
      const line = index + 2;
      const key = normalizeParticipantKey(row.nomorPeserta);

      if (mode === 'PER_SOAL') {
        const item = byNumberKey.get(`${key}|${row.nomorSoal}`);
        if (!item) {
          errors.push({
            line,
            error: `Peserta ${row.nomorPeserta} / soal ${row.nomorSoal} tidak ditemukan pada sesi ini.`,
          });
          return;
        }
        if (row.score < 0 || row.score > item.maxBobot) {
          errors.push({ line, error: `Skor harus 0 - ${item.maxBobot} (soal ${row.nomorSoal}).` });
          return;
        }
        items.push({ attemptAnswerId: item.answerId, score: row.score, feedback: row.feedback });
        return;
      }

      // Mode SKOR_AKHIR: distribusikan proporsional menurut bobot maksimal butir.
      const group = byParticipant.get(key);
      if (!group || group.length === 0) {
        errors.push({ line, error: `Peserta ${row.nomorPeserta} tidak ditemukan pada sesi ini.` });
        return;
      }
      const totalBobot = group.reduce((sum, item) => sum + item.maxBobot, 0);
      if (totalBobot <= 0) {
        errors.push({ line, error: `Peserta ${row.nomorPeserta} tidak memiliki butir esai berbobot.` });
        return;
      }
      if (row.score < 0 || row.score > totalBobot + 0.001) {
        errors.push({ line, error: `Skor akhir harus 0 - ${round2(totalBobot)}.` });
        return;
      }

      let distributed = 0;
      group.forEach((item, itemIndex) => {
        const isLast = itemIndex === group.length - 1;
        const share = isLast
          ? Math.min(item.maxBobot, Math.max(0, round2(row.score - distributed)))
          : round2((row.score * item.maxBobot) / totalBobot);
        const clamped = Math.min(item.maxBobot, Math.max(0, share));
        distributed = round2(distributed + clamped);
        items.push({ attemptAnswerId: item.answerId, score: clamped, feedback: row.feedback });
      });
    });

    if (items.length === 0) {
      return { successCount: 0, errors };
    }

    const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/grading/essays/batch`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    });

    let resJson: Record<string, unknown> | null = null;
    try {
      resJson = (await res.json()) as Record<string, unknown>;
    } catch {
      // non-json
    }
    if (!res.ok) throw new Error((resJson?.error as string) || 'Gagal mengimpor skor esai.');

    const result = (resJson?.data as { successCount?: number; errors?: { line: number; error: string }[] }) || {};
    await fetchEssays();
    await fetchOverview();

    return {
      successCount: result.successCount ?? 0,
      errors: [...errors, ...(result.errors ?? [])],
    };
  };

  onMount(() => {
    initMathScale();
    fetchOverview();
  });

  const handleTabChange = (tab: 'overview' | 'essays' | 'analysis') => {
    setActiveTab(tab);
    if (tab === 'essays' && essays().length === 0) {
      fetchEssays();
    } else if (tab === 'analysis' && !itemAnalysisData()) {
      fetchItemAnalysis();
    }
  };

  const fetchItemAnalysis = async () => {
    setLoadingItemAnalysis(true);
    try {
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/item-analysis`, {
        credentials: 'include',
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Gagal memuat analisis butir soal.');
      setItemAnalysisData(resJson.data);
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Gagal Memuat Analisis',
        message: err instanceof Error ? err.message : 'Gagal memuat analisis kualitas butir soal.',
        variant: 'danger',
      });
    } finally {
      setLoadingItemAnalysis(false);
    }
  };

  const handleOpenReviewModal = async (attemptId: number) => {
    setShowReviewModal(true);
    setLoadingReview(true);
    setReviewFilter('ALL');
    try {
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/attempts/${attemptId}/review`, {
        credentials: 'include',
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Gagal memuat lembar jawaban peserta.');
      const d: ReviewData = resJson.data;
      setReviewData(d);

      const sMap: Record<number, number> = {};
      const fMap: Record<number, string> = {};
      for (const q of d.questions) {
        if (q.studentAnswer) {
          sMap[q.studentAnswer.answerId] = q.studentAnswer.scoreEarned;
          if (q.studentAnswer.graderFeedback) {
            fMap[q.studentAnswer.answerId] = q.studentAnswer.graderFeedback;
          }
        }
      }
      setReviewScoreInputs(sMap);
      setReviewFeedbackInputs(fMap);
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Gagal Memuat Lembar Jawaban',
        message: err instanceof Error ? err.message : 'Gagal memuat lembar jawaban peserta.',
        variant: 'danger',
      });
      setShowReviewModal(false);
    } finally {
      setLoadingReview(false);
    }
  };

  const handleSaveReviewGrade = async (answerId: number, maxBobot: number) => {
    const score = reviewScoreInputs()[answerId] ?? 0;
    if (score < 0 || score > maxBobot) {
      cbtDialog.alert({
        title: 'Skor Tidak Valid',
        message: `Skor harus berada di antara 0 dan ${maxBobot}`,
        variant: 'warning',
      });
      return;
    }

    setIsSavingReviewId(answerId);
    try {
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/grading/essays`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          attemptAnswerId: answerId,
          score,
          feedback: reviewFeedbackInputs()[answerId] || undefined,
        }),
      });

      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Gagal menyimpan nilai.');

      cbtDialog.alert({
        title: 'Nilai Diperbarui',
        message: 'Nilai butir soal berhasil diperbarui!',
        variant: 'success',
      });
      if (reviewData()?.attempt.id) {
        await handleOpenReviewModal(reviewData()!.attempt.id);
      }
      await fetchOverview();
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Gagal Menyimpan Nilai',
        message: err instanceof Error ? err.message : 'Gagal menyimpan nilai.',
        variant: 'danger',
      });
    } finally {
      setIsSavingReviewId(null);
    }
  };

  const handleExportAnalysisCsv = () => {
    const d = itemAnalysisData();
    if (!d || d.items.length === 0) {
      cbtDialog.alert({
        title: 'Data Belum Tersedia',
        message: 'Belum ada data analisis butir soal untuk diekspor.',
        variant: 'warning',
      });
      return;
    }

    const headers = [
      'No',
      'ID Soal',
      'Tipe Soal',
      'Tingkat Kesulitan',
      'Bobot',
      'Indeks Kesukaran (P)',
      'Kategori Kesukaran',
      'Daya Pembeda (D)',
      'Kategori Daya Pembeda',
      'Rekomendasi',
      'Alasan Rekomendasi',
      'Penjawab Benar (%)',
      'Tidak Menjawab (%)',
      'Tandai Ragu-ragu',
      'Cuplikan Soal',
    ];

    const rows = d.items.map((item) => [
      item.urutan,
      item.questionId,
      item.tipeSoal,
      item.tingkatKesulitan,
      item.bobot,
      item.difficultyIndex,
      item.difficultyCategory,
      item.discriminationIndex,
      item.discriminationCategory,
      item.recommendation,
      `"${item.recommendationReason.replace(/"/g, '""')}"`,
      `${item.correctPercentage}%`,
      `${item.unansweredPercentage}%`,
      item.doubtfulCount,
      `"${item.pertanyaanSnippet.replace(/"/g, '""')}"`,
    ]);

    const csvContent = `\uFEFF${[headers.join(','), ...rows.map((r) => r.join(','))].join('\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `analisis-butir-soal-${d.schedule.namaSesi.replace(/[^a-zA-Z0-9]/g, '_')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Simpan Penilaian Esai
  const handleSaveEssayGrade = async (answerId: number, maxBobot: number) => {
    const score = essayScores()[answerId] ?? 0;
    if (score < 0 || score > maxBobot) {
      cbtDialog.alert({
        title: 'Skor Tidak Valid',
        message: `Skor harus berada di antara 0 dan ${maxBobot}`,
        variant: 'warning',
      });
      return;
    }

    setSavingEssayId(answerId);
    try {
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/grading/essays`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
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
      cbtDialog.alert({
        title: 'Nilai Esai Disimpan',
        message: 'Nilai esai berhasil disimpan dan nilai akhir peserta diperbarui!',
        variant: 'success',
      });
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Gagal Menyimpan Nilai',
        message: err instanceof Error ? err.message : 'Gagal menyimpan nilai esai.',
        variant: 'danger',
      });
    } finally {
      setSavingEssayId(null);
    }
  };

  const [isRegrading, setIsRegrading] = createSignal(false);
  const [exportingKey, setExportingKey] = createSignal<string | null>(null);

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  };

  const buildExportSlug = (label: string) =>
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'sesi';

  // Unduh rekap nilai sebagai CSV atau Excel (.xlsx)
  const handleExport = async (mode: ScoreExportMode, format: ScoreExportFormat) => {
    if (exportingKey()) return;
    setExportingKey(`${mode}-${format}`);

    try {
      if (format === 'csv') {
        const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/export-scores?mode=${mode}`, {
          credentials: 'include',
        });
        if (!res.ok) throw new Error('Gagal mengunduh berkas CSV rekap nilai.');
        triggerBlobDownload(await res.blob(), `rekap-nilai-cbt-sesi-${scheduleId}-${mode}.csv`);
        return;
      }

      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/export-scores?mode=${mode}&format=json`, {
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Gagal menyiapkan data ekspor Excel.');
      const json = (await res.json()) as { data?: ScoreExportPayload };
      const payload = json?.data;
      if (!payload?.sheets?.length) throw new Error('Tidak ada data yang bisa diekspor.');

      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      exportAoaToExcel({
        filename: `rekap-nilai-cbt-${buildExportSlug(payload.meta.namaSesi)}-${mode}-${stamp}.xlsx`,
        info: {
          title: 'Rekap Nilai CBT',
          rows: [
            ['Nama Sesi', payload.meta.namaSesi],
            ['Ujian', payload.meta.judulUjian],
            ['Kode Ujian', payload.meta.kodeUjian],
            ['Passing Grade', payload.meta.passingGrade],
            ['Jenis Ekspor', mode === 'detailed' ? 'Matriks Butir Soal' : 'Rekap Ringkas'],
            ['Jumlah Peserta', payload.meta.totalParticipants],
            ['Waktu Dibuat (WITA)', payload.meta.generatedAtWita],
          ],
        },
        sheets: payload.sheets.map((sheet) => ({
          name: sheet.name,
          headers: sheet.headers,
          rows: sheet.rows,
          numericHeaders: sheet.numericHeaders,
        })),
      });
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Gagal Mengunduh File',
        message: err instanceof Error ? err.message : 'Gagal mengekspor rekap nilai.',
        variant: 'danger',
      });
    } finally {
      setExportingKey(null);
    }
  };

  // Hitung Ulang Nilai Objektif (Re-grading)
  const handleRegrade = () => {
    cbtDialog.confirm({
      title: 'Hitung Ulang Nilai Objektif',
      message:
        'Apakah Anda yakin ingin menghitung ulang seluruh skor objektif peserta? Gunakan ini jika terdapat revisi kunci jawaban atau pembobotan butir soal.',
      submessage: 'Seluruh skor objektif dan nilai akhir peserta akan dihitung kembali secara otomatis.',
      variant: 'warning',
      confirmText: 'Hitung Ulang Sekarang',
      onConfirm: async () => {
        setIsRegrading(true);
        try {
          const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/regrade`, {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({}),
          });
          const resJson = await res.json();
          if (!res.ok) throw new Error(resJson.error || 'Gagal menghitung ulang nilai.');
          cbtDialog.alert({
            title: 'Perhitungan Ulang Berhasil',
            message: resJson.message || 'Perhitungan ulang nilai objektif berhasil!',
            variant: 'success',
          });
          await fetchOverview();
        } catch (err: unknown) {
          cbtDialog.alert({
            title: 'Gagal Menghitung Ulang',
            message: err instanceof Error ? err.message : 'Terjadi kesalahan saat menghitung ulang.',
            variant: 'danger',
          });
        } finally {
          setIsRegrading(false);
        }
      },
    });
  };

  createEffect(() => {
    const schedule = data()?.schedule;
    if (!schedule) return;
    setSessionNilaiMaxInput(schedule.nilaiMax && schedule.nilaiMax !== 100 ? String(schedule.nilaiMax) : '');
    setSessionHasilDirilis(
      schedule.hasilDirilis === true ? 'RILIS' : schedule.hasilDirilis === false ? 'SEMBUNYIKAN' : 'AUTO',
    );
  });

  const handleSaveSessionSettings = async () => {
    const canManage = data()?.accessRole !== 'GRADER';
    if (!canManage) return;
    setIsSavingSessionSettings(true);
    try {
      const rawNilaiMax = sessionNilaiMaxInput().trim();
      const parsedNilaiMax = rawNilaiMax ? Number(rawNilaiMax) : null;
      if (
        parsedNilaiMax !== null &&
        (!Number.isFinite(parsedNilaiMax) || parsedNilaiMax <= 0 || parsedNilaiMax > 100)
      ) {
        throw new Error('Nilai maksimal sesi harus berada di rentang 1 - 100.');
      }

      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/settings`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nilaiMax: parsedNilaiMax,
          hasilDirilis: sessionHasilDirilis() === 'AUTO' ? null : sessionHasilDirilis() === 'RILIS' ? true : false,
        }),
      });
      let resJson: Record<string, unknown> | null = null;
      try {
        resJson = (await res.json()) as Record<string, unknown>;
      } catch {
        // non-json
      }
      if (!res.ok) throw new Error((resJson?.error as string) || 'Gagal menyimpan pengaturan nilai.');

      await fetchOverview();
      cbtDialog.alert({
        title: 'Pengaturan Nilai Disimpan',
        message:
          'Nilai maksimal dan status rilis nilai diperbarui. Nilai yang sudah tersinkron ke KHS tidak berubah otomatis — lakukan sinkronisasi ulang bila perlu.',
        variant: 'success',
      });
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Gagal Menyimpan',
        message: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan nilai.',
        variant: 'danger',
      });
    } finally {
      setIsSavingSessionSettings(false);
    }
  };

  // Eksekusi Sinkronisasi Nilai ke SIMAK
  const handleSyncScores = async () => {
    setIsSyncing(true);
    setSyncResult(null);

    try {
      const payload: Record<string, unknown> = {
        targetType: syncTargetType(),
        targetScale: syncScaleMode(),
      };

      if (syncTargetType() === 'AKADEMIK' || syncTargetType() === 'AUTO') {
        if (selectedKelasId()) {
          payload.kelasKuliahId = selectedKelasId();
        }
        if (useHighestAggregation() && canUseHighestAggregation()) {
          payload.useHighestAggregation = true;
        }

        if (syncTier() === 'MAIN') {
          if (academicSyncMode() === 'NEW') {
            payload.createNewComponent = true;
            payload.newComponentName =
              newComponentName().trim() || `Ujian CBT: ${data()?.schedule.examJudul || 'Hasil Ujian'}`;
          } else if (selectedComponentId()) {
            payload.komponenNilaiId = selectedComponentId();
          }
        } else {
          // SUB-KOMPONEN
          if (selectedComponentId()) {
            payload.komponenNilaiId = selectedComponentId();
          }
          if (createNewSubComponent()) {
            payload.createNewSubComponent = true;
            payload.newSubComponentName =
              newSubComponentName().trim() || `Sub CBT - ${data()?.schedule.examJudul || 'Nilai'}`;
          } else if (selectedSubComponentId()) {
            payload.subKomponenNilaiId = selectedSubComponentId();
          }
        }
      }

      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/sync-scores`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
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
      cbtDialog.alert({
        title: 'Sinkronisasi Gagal',
        message: err instanceof Error ? err.message : 'Gagal sinkronisasi nilai.',
        variant: 'danger',
      });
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
    examLabel?: string | null;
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
          examLabel: it.examLabel ?? null,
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
              <Show
                when={data()?.accessRole !== 'GRADER'}
                fallback={<span class="text-xs font-semibold text-teal-700">📝 Pemeriksa Esai</span>}
              >
                <A
                  href={`/cbt/proctor/${scheduleId}`}
                  class="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-800 transition-colors"
                >
                  <span>← Kembali ke Ruang Pengawas</span>
                </A>
              </Show>
              <span class="text-xs text-slate-400">• Sesi #{scheduleId}</span>
            </div>
            <h1 class="text-2xl font-bold tracking-tight text-slate-900">Rekapitulasi Nilai & Penilaian Ujian</h1>
            <p class="text-sm text-slate-500 mt-0.5">
              {data()?.schedule.examJudul} • Passing Grade:{' '}
              <span class="font-bold text-slate-700">{data()?.schedule.passingGrade}</span>{' '}
              <span class="text-xs text-slate-400">(Skala 0 - 100)</span>
              <Show when={(data()?.schedule.nilaiMax ?? 100) !== 100}>
                <span class="ml-2 text-xs text-slate-400">
                  • Nilai Maksimal Sesi: <span class="font-bold text-slate-700">{data()?.schedule.nilaiMax}</span>{' '}
                  (nilai CBT = nilai_max × skor / skor_max)
                </span>
              </Show>
              <Show when={data()?.schedule.maxScore}>
                <span class="ml-2 text-xs text-slate-400">
                  • Total Bobot Soal: <span class="font-bold text-slate-700">{data()?.schedule.maxScore}</span> Poin
                </span>
              </Show>
            </p>
          </div>

          <div class="flex items-center gap-2 flex-wrap">
            <Show when={data()?.accessRole !== 'GRADER'}>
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
            </Show>

            <DropdownMenu
              triggerAriaLabel="Ekspor nilai"
              triggerClass="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold text-slate-700 bg-white border border-slate-200/80 hover:bg-slate-50 shadow-sm transition-all active:scale-95 disabled:opacity-50"
              itemClass="min-h-11 py-2.5 sm:min-h-0 sm:py-2"
              disabled={data()?.accessRole === 'GRADER' || exportingKey() !== null}
              items={[
                {
                  label: 'Rekap Ringkas — Excel (.xlsx)',
                  iconNode: (
                    <svg class="h-4 w-4 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="1.8"
                        d="M12 4v10m0 0l-3.5-3.5M12 14l3.5-3.5M5 17.5V19a1 1 0 001 1h12a1 1 0 001-1v-1.5"
                      />
                    </svg>
                  ),
                  onClick: () => void handleExport('summary', 'xlsx'),
                },
                {
                  label: 'Rekap Ringkas — CSV (.csv)',
                  iconNode: (
                    <svg class="h-4 w-4 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="1.8"
                        d="M7 3h7l4 4v13a1 1 0 01-1 1H7a1 1 0 01-1-1V4a1 1 0 011-1zm7 0v4h4M9 12h6M9 16h6"
                      />
                    </svg>
                  ),
                  onClick: () => void handleExport('summary', 'csv'),
                },
                { separator: true },
                {
                  label: 'Matriks Butir Soal — Excel (.xlsx)',
                  iconNode: (
                    <svg class="h-4 w-4 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="1.8"
                        d="M12 4v10m0 0l-3.5-3.5M12 14l3.5-3.5M5 17.5V19a1 1 0 001 1h12a1 1 0 001-1v-1.5"
                      />
                    </svg>
                  ),
                  onClick: () => void handleExport('detailed', 'xlsx'),
                },
                {
                  label: 'Matriks Butir Soal — CSV (.csv)',
                  iconNode: (
                    <svg class="h-4 w-4 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="1.8"
                        d="M4 5h16M4 12h16M4 19h16"
                      />
                    </svg>
                  ),
                  onClick: () => void handleExport('detailed', 'csv'),
                },
              ]}
              trigger={
                <>
                  <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="1.8"
                      d="M12 4v10m0 0l-3.5-3.5M12 14l3.5-3.5M5 17.5V19a1 1 0 001 1h12a1 1 0 001-1v-1.5"
                    />
                  </svg>
                  <span>{exportingKey() ? 'Menyiapkan...' : 'Ekspor'}</span>
                  <svg class="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 9l6 6 6-6" />
                  </svg>
                </>
              }
            />

            <Show
              when={data()?.canSyncScores === true}
              fallback={
                <span class="inline-flex items-center gap-1.5 px-3 py-2 rounded-full text-[11px] font-semibold text-slate-500 bg-slate-100 border border-slate-200">
                  <span>🔒</span>
                  <span>{data()?.syncScopeMessage || 'Sinkronisasi hanya untuk kelas yang Anda ampu.'}</span>
                </span>
              }
            >
              <Button
                onClick={openSyncModal}
                class="rounded-full text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-sm flex items-center gap-1.5 px-4"
              >
                <span>⚡</span>
                <span>Sinkronkan ke SIMAK</span>
              </Button>
            </Show>
          </div>
        </div>

        {/* Error Alert */}
        <Show when={error()}>
          <div class="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">{error()}</div>
        </Show>

        {/* Pengaturan Nilai Sesi: nilai maksimal & rilis hasil */}
        <Show when={data()?.schedule}>
          <div class="p-4 rounded-2xl border border-slate-200/80 bg-white dark:bg-slate-900 dark:border-slate-800 shadow-sm space-y-4">
            <div class="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100">Pengelolaan Nilai Ujian</h3>
                <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Nilai CBT = nilai_max × skor / skor_max. Status rilis menentukan apakah peserta melihat nilainya di
                  portal.
                </p>
              </div>
              <Show when={data()?.accessRole === 'GRADER'}>
                <span class="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                  Hanya baca (pemeriksa esai)
                </span>
              </Show>
            </div>

            <div class="grid grid-cols-1 lg:grid-cols-3 gap-3.5 items-end">
              <div>
                <label class="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nilai Maksimal Sesi (nilai_max)
                </label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  step="0.5"
                  value={sessionNilaiMaxInput()}
                  onInput={(e) => setSessionNilaiMaxInput(e.currentTarget.value)}
                  disabled={data()?.accessRole === 'GRADER'}
                  placeholder="100 (default)"
                  class="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30 disabled:bg-slate-50 disabled:text-slate-400"
                />
              </div>

              <div class="lg:col-span-2">
                <label class="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Rilis Nilai ke Mahasiswa
                </label>
                <div class="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-full w-full sm:w-fit">
                  <For
                    each={[
                      { key: 'AUTO' as const, label: 'Otomatis' },
                      { key: 'RILIS' as const, label: 'Rilis' },
                      { key: 'SEMBUNYIKAN' as const, label: 'Sembunyikan' },
                    ]}
                  >
                    {(option) => (
                      <button
                        type="button"
                        disabled={data()?.accessRole === 'GRADER'}
                        aria-pressed={sessionHasilDirilis() === option.key}
                        onClick={() => setSessionHasilDirilis(option.key)}
                        class={`flex-1 sm:flex-none px-3.5 py-1.5 rounded-full text-[11px] font-semibold transition-all active:scale-95 disabled:opacity-50 ${
                          sessionHasilDirilis() === option.key
                            ? 'bg-white text-blue-700 shadow-sm dark:bg-slate-900 dark:text-blue-300'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                        }`}
                      >
                        {option.label}
                      </button>
                    )}
                  </For>
                </div>
                <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                  {sessionHasilDirilis() === 'AUTO'
                    ? 'Mengikuti kebijakan paket soal (default).'
                    : sessionHasilDirilis() === 'RILIS'
                      ? 'Peserta melihat nilai dan status kelulusan segera setelah submit.'
                      : 'Peserta tidak melihat nilai sampai diubah menjadi Rilis.'}
                </p>
              </div>
            </div>

            <Show
              when={
                Number(sessionNilaiMaxInput()) > 0 &&
                data()?.schedule.passingGrade !== undefined &&
                data()!.schedule.passingGrade > Number(sessionNilaiMaxInput())
              }
            >
              <p class="text-[11px] font-semibold text-amber-700 dark:text-amber-300" role="alert">
                ⚠️ Passing grade ({data()?.schedule.passingGrade}) lebih tinggi dari nilai maksimal sesi (
                {sessionNilaiMaxInput()}), sehingga tidak ada peserta yang dapat lulus.
              </p>
            </Show>

            <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
              <p class="text-[11px] text-slate-500 dark:text-slate-400">
                Mengubah nilai maksimal menghitung ulang status kelulusan peserta, tetapi tidak mengubah nilai yang
                sudah tersinkron ke KHS.
              </p>
              <Show when={data()?.accessRole !== 'GRADER'}>
                <Button
                  type="button"
                  onClick={() => void handleSaveSessionSettings()}
                  disabled={isSavingSessionSettings()}
                  class="rounded-full text-xs bg-blue-600 hover:bg-blue-700 text-white"
                >
                  {isSavingSessionSettings() ? 'Menyimpan...' : 'Simpan Pengaturan Nilai'}
                </Button>
              </Show>
            </div>
          </div>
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
            <button
              type="button"
              onClick={() => handleTabChange('analysis')}
              class={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-all flex items-center gap-1.5 ${
                activeTab() === 'analysis'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <span>📊 Analisis Kualitas Butir Soal</span>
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
                            <Show when={r.examLabel}>
                              <span class="inline-flex items-center mt-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 text-[10px] font-bold border border-blue-200 dark:border-blue-800 whitespace-nowrap">
                                Paket {r.examLabel}
                              </span>
                            </Show>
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
                            <div class="flex items-center justify-end gap-2 flex-wrap">
                              <Show when={r.pendingEssayCount > 0}>
                                <button
                                  type="button"
                                  onClick={() => handleTabChange('essays')}
                                  class="inline-flex items-center gap-1 text-xs font-bold text-amber-600 hover:underline"
                                >
                                  <span>✍️ {r.pendingEssayCount} esai</span>
                                </button>
                              </Show>
                              <Show when={r.attemptId}>
                                <button
                                  type="button"
                                  onClick={() => handleOpenReviewModal(r.attemptId!)}
                                  class="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold border border-blue-200 transition active:scale-95 shadow-2xs"
                                  title="Review lembar pengerjaan jawaban peserta per butir soal"
                                >
                                  <span>🔍 Review</span>
                                </button>
                              </Show>
                            </div>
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

                  {/* Toggle Visibilitas Teks Soal (fokus ke jawaban & penilaian) */}
                  <button
                    type="button"
                    onClick={toggleAllEssayQuestions}
                    aria-pressed={essayQuestionsHiddenByDefault()}
                    class={`px-3 py-1 rounded-full border font-semibold transition active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 ${
                      essayQuestionsHiddenByDefault()
                        ? 'border-blue-300 bg-blue-100 text-blue-800 hover:bg-blue-200'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                    title={
                      essayQuestionsHiddenByDefault()
                        ? 'Tampilkan teks soal pada seluruh butir'
                        : 'Sembunyikan teks soal pada seluruh butir agar fokus pada jawaban & penilaian'
                    }
                  >
                    {essayQuestionsHiddenByDefault() ? '👁️ Tampilkan Semua Soal' : '🙈 Sembunyikan Semua Soal'}
                  </button>

                  {/* Impor skor esai dari Excel/CSV/tempel */}
                  <button
                    type="button"
                    onClick={() => setShowEssayImport(true)}
                    class="px-3 py-1 rounded-full border border-blue-200 bg-blue-50 text-blue-800 font-semibold hover:bg-blue-100 active:scale-95 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
                    title="Impor skor esai per nomor soal atau skor akhir dari Excel/CSV/tempel"
                  >
                    📥 Impor Skor
                  </button>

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
                            <Show when={group.examLabel}>
                              <span class="inline-flex items-center mt-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[10px] font-bold border border-blue-200 whitespace-nowrap">
                                Paket {group.examLabel}
                              </span>
                            </Show>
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
                                    Soal #{item.nomorSoal ?? item.questionId}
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
                                <div class="flex items-center justify-between gap-2 flex-wrap">
                                  <div class="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                                    Pertanyaan Ujian:
                                  </div>
                                  <div class="flex items-center gap-1.5">
                                    <Show
                                      when={
                                        !isEssayQuestionHidden(item.answerId) &&
                                        (hasEquation(item.pertanyaanMarkdown) || hasEquation(item.rubrikPenskoran))
                                      }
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
                                    <button
                                      type="button"
                                      onClick={() => toggleEssayQuestionVisibility(item.answerId)}
                                      aria-expanded={!isEssayQuestionHidden(item.answerId)}
                                      aria-controls={`essay-question-${item.answerId}`}
                                      class="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-white text-slate-700 border border-slate-200 hover:bg-slate-100 active:scale-95 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
                                      title={
                                        isEssayQuestionHidden(item.answerId)
                                          ? 'Tampilkan kembali teks soal'
                                          : 'Sembunyikan teks soal agar fokus pada jawaban & penilaian'
                                      }
                                    >
                                      {isEssayQuestionHidden(item.answerId)
                                        ? '👁️ Tampilkan Soal'
                                        : '🙈 Sembunyikan Soal'}
                                    </button>
                                  </div>
                                </div>
                                <Show
                                  when={!isEssayQuestionHidden(item.answerId)}
                                  fallback={
                                    <p class="text-[11px] italic text-slate-400">
                                      Teks soal disembunyikan — fokus pada jawaban peserta & penilaian.
                                    </p>
                                  }
                                >
                                  <div
                                    id={`essay-question-${item.answerId}`}
                                    class="text-sm text-slate-900 leading-relaxed"
                                  >
                                    <MarkdownViewer
                                      content={item.pertanyaanMarkdown}
                                      class="text-sm leading-relaxed"
                                      imagePreset="question"
                                    />
                                  </div>
                                </Show>
                                <Show when={item.rubrikPenskoran}>
                                  <div class="pt-2 mt-2 border-t border-slate-200/60 text-xs text-slate-600 flex items-start gap-1.5 flex-wrap">
                                    <span class="font-bold">Pedoman Penskoran:</span>
                                    <div class="flex-1 min-w-[200px]">
                                      <MarkdownViewer
                                        content={item.rubrikPenskoran}
                                        class="text-xs leading-normal"
                                        imagePreset="question"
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

                                <Show when={(item.attachments || []).length > 0}>
                                  <div class="mb-2 p-2.5 rounded-xl bg-blue-50/60 border border-blue-200/70">
                                    <div class="text-[11px] font-bold text-blue-800 mb-2 flex items-center gap-1.5">
                                      <span>📷</span> Foto Jawaban ({item.attachments?.length})
                                    </div>
                                    <div class="flex flex-wrap gap-2">
                                      <For each={item.attachments || []}>
                                        {(attachment) => (
                                          <a
                                            href={getAbsoluteStorageUrl(attachment.url)}
                                            target="_blank"
                                            rel="noreferrer"
                                            class="relative block w-24 h-24 rounded-xl overflow-hidden border border-blue-200 bg-white hover:ring-2 hover:ring-blue-400 transition"
                                            title={`${attachment.fileName} • ${attachment.source}`}
                                          >
                                            <Show
                                              when={attachment.mimeType.startsWith('image/')}
                                              fallback={
                                                <div class="w-full h-full flex flex-col items-center justify-center text-blue-500 gap-1">
                                                  <span class="text-3xl">📄</span>
                                                  <span class="text-[9px] font-semibold">PDF</span>
                                                </div>
                                              }
                                            >
                                              <img
                                                src={getAbsoluteStorageUrl(attachment.url)}
                                                alt={attachment.fileName}
                                                class="w-full h-full object-cover"
                                                loading="lazy"
                                              />
                                            </Show>
                                            <Show when={attachment.blurScore != null && attachment.blurScore < 100}>
                                              <span class="absolute bottom-0 left-0 right-0 bg-amber-500/90 text-white text-[9px] font-bold text-center py-0.5">
                                                Buram
                                              </span>
                                            </Show>
                                            <span class="absolute top-1 left-1 px-1.5 py-0.5 rounded-full bg-black/55 text-white text-[8px] font-bold">
                                              {attachment.source === 'CAMERA_REAR'
                                                ? 'Belakang'
                                                : attachment.source === 'CAMERA_FRONT'
                                                  ? 'Depan'
                                                  : attachment.source === 'WEBCAM'
                                                    ? 'Webcam'
                                                    : attachment.source === 'SCANNER'
                                                      ? 'Scanner'
                                                      : 'Unggah'}
                                            </span>
                                          </a>
                                        )}
                                      </For>
                                    </div>
                                  </div>
                                </Show>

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
                                        <MarkdownViewer
                                          content={item.answerText}
                                          class="text-sm leading-relaxed"
                                          imagePreset="question"
                                        />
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

          {/* TAB 3: ANALISIS KUALITAS BUTIR SOAL (CLASSICAL TEST THEORY) */}
          <Show when={activeTab() === 'analysis'}>
            <div class="space-y-6">
              <Show
                when={!loadingItemAnalysis()}
                fallback={
                  <div class="p-12 text-center text-slate-500 text-sm">
                    Menghitung analisis psikometrik butir soal...
                  </div>
                }
              >
                {/* Ringkasan Kualitas Naskah Soal */}
                <div class="p-6 rounded-3xl bg-pearl dark:bg-secondary-900 border border-secondary-200/80 dark:border-secondary-800 shadow-sm space-y-5">
                  <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                      <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                        <span>📊</span>
                        <span>Item Analysis (Classical Test Theory)</span>
                      </span>
                      <h3 class="text-xl font-bold text-secondary-900 dark:text-secondary-100 mt-2">
                        Analisis Mutu & Daya Pembeda Butir Soal
                      </h3>
                      <p class="text-caption text-secondary-500">
                        Evaluasi psikometrik untuk mengukur tingkat kesukaran ($P$), daya pembeda ($D$), dan fungsi
                        pengecoh setiap butir soal.
                      </p>
                    </div>

                    <div class="flex items-center gap-2 flex-wrap">
                      <Button
                        variant="secondary"
                        onClick={fetchItemAnalysis}
                        class="rounded-full text-xs flex items-center gap-1.5"
                      >
                        <span>🔄</span>
                        <span>Segarkan Data</span>
                      </Button>
                      <Button
                        onClick={handleExportAnalysisCsv}
                        disabled={!itemAnalysisData() || itemAnalysisData()?.items.length === 0}
                        class="rounded-full text-xs bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5"
                      >
                        <span>📥</span>
                        <span>Ekspor Analisis (CSV)</span>
                      </Button>
                    </div>
                  </div>

                  {/* Metrik Statistik Naskah */}
                  <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                    <div class="p-3.5 rounded-2xl bg-white dark:bg-secondary-800/80 border border-secondary-200/70 dark:border-secondary-700/70 text-center">
                      <div class="text-[11px] font-semibold text-secondary-500">Total Butir Soal</div>
                      <div class="text-xl font-bold text-secondary-900 dark:text-secondary-100 mt-1">
                        {itemAnalysisData()?.summary.totalQuestions ?? 0}
                      </div>
                    </div>
                    <div class="p-3.5 rounded-2xl bg-white dark:bg-secondary-800/80 border border-secondary-200/70 dark:border-secondary-700/70 text-center">
                      <div class="text-[11px] font-semibold text-secondary-500">Peserta Teruji</div>
                      <div class="text-xl font-bold text-secondary-900 dark:text-secondary-100 mt-1">
                        {itemAnalysisData()?.summary.totalParticipants ?? 0}
                      </div>
                    </div>
                    <div class="p-3.5 rounded-2xl bg-white dark:bg-secondary-800/80 border border-secondary-200/70 dark:border-secondary-700/70 text-center">
                      <div class="text-[11px] font-semibold text-secondary-500">Rata-rata Kesukaran ($P$)</div>
                      <div class="text-xl font-bold text-blue-600 mt-1">
                        {itemAnalysisData()?.summary.averageDifficulty ?? 0}
                      </div>
                    </div>
                    <div class="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-center">
                      <div class="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">🟢 Pertahankan</div>
                      <div class="text-xl font-bold text-emerald-600 mt-1">
                        {itemAnalysisData()?.summary.goodCount ?? 0}
                      </div>
                    </div>
                    <div class="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-center">
                      <div class="text-[11px] font-bold text-amber-700 dark:text-amber-300">🟡 Perlu Ditinjau</div>
                      <div class="text-xl font-bold text-amber-600 mt-1">
                        {itemAnalysisData()?.summary.reviewCount ?? 0}
                      </div>
                    </div>
                    <div class="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-center">
                      <div class="text-[11px] font-bold text-rose-700 dark:text-rose-300">🔴 Perlu Revisi</div>
                      <div class="text-xl font-bold text-rose-600 mt-1">
                        {itemAnalysisData()?.summary.reviseCount ?? 0}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Filter Rekomendasi & Pencarian Soal */}
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div class="flex items-center gap-1.5 overflow-x-auto pb-1">
                    <button
                      type="button"
                      onClick={() => setAnalysisFilter('ALL')}
                      class={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition active:scale-95 ${
                        analysisFilter() === 'ALL'
                          ? 'bg-secondary-900 text-white dark:bg-white dark:text-secondary-900'
                          : 'bg-secondary-100 hover:bg-secondary-200 text-secondary-700 dark:bg-secondary-800 dark:text-secondary-300'
                      }`}
                    >
                      Semua ({itemAnalysisData()?.items.length ?? 0})
                    </button>
                    <button
                      type="button"
                      onClick={() => setAnalysisFilter('GOOD')}
                      class={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition active:scale-95 ${
                        analysisFilter() === 'GOOD'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300'
                      }`}
                    >
                      🟢 Pertahankan ({itemAnalysisData()?.summary.goodCount ?? 0})
                    </button>
                    <button
                      type="button"
                      onClick={() => setAnalysisFilter('REVIEW')}
                      class={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition active:scale-95 ${
                        analysisFilter() === 'REVIEW'
                          ? 'bg-amber-500 text-white'
                          : 'bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300'
                      }`}
                    >
                      🟡 Perlu Ditinjau ({itemAnalysisData()?.summary.reviewCount ?? 0})
                    </button>
                    <button
                      type="button"
                      onClick={() => setAnalysisFilter('REVISE')}
                      class={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition active:scale-95 ${
                        analysisFilter() === 'REVISE'
                          ? 'bg-rose-600 text-white'
                          : 'bg-rose-50 text-rose-800 hover:bg-rose-100 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300'
                      }`}
                    >
                      🔴 Perlu Revisi ({itemAnalysisData()?.summary.reviseCount ?? 0})
                    </button>
                  </div>

                  <input
                    type="text"
                    placeholder="Cari butir soal berdasarkan kata kunci..."
                    value={analysisSearch()}
                    onInput={(e) => setAnalysisSearch(e.currentTarget.value)}
                    class="px-4 py-1.5 text-xs rounded-full border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 w-full sm:w-72 focus:outline-none focus:ring-2 focus:ring-action/30"
                  />
                </div>

                {/* List Butir Soal Teranalisis */}
                <div class="space-y-4">
                  <For
                    each={(itemAnalysisData()?.items || []).filter((it) => {
                      if (analysisFilter() === 'GOOD' && it.recommendation !== 'PERTAHANKAN') return false;
                      if (analysisFilter() === 'REVIEW' && it.recommendation !== 'TINJAU') return false;
                      if (analysisFilter() === 'REVISE' && it.recommendation !== 'REVISI') return false;
                      if (analysisSearch().trim()) {
                        const q = analysisSearch().toLowerCase();
                        return it.pertanyaanMarkdown.toLowerCase().includes(q) || String(it.urutan).includes(q);
                      }
                      return true;
                    })}
                  >
                    {(item) => (
                      <div class="p-5 rounded-3xl bg-white dark:bg-secondary-900 border border-secondary-200/80 dark:border-secondary-800 shadow-sm space-y-4">
                        {/* Header Soal & Rekomendasi Badge */}
                        <div class="flex items-center justify-between gap-3 flex-wrap border-b border-secondary-100 dark:border-secondary-800 pb-3">
                          <div class="flex items-center gap-2 flex-wrap">
                            <span class="w-7 h-7 rounded-full bg-secondary-100 dark:bg-secondary-800 font-bold text-xs flex items-center justify-center text-secondary-800 dark:text-secondary-200">
                              {item.urutan}
                            </span>
                            <span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 border border-blue-200">
                              {item.tipeSoal}
                            </span>
                            <span class="text-xs text-secondary-500 font-semibold">Bobot: {item.bobot} Poin</span>
                            <Show when={item.doubtfulCount > 0}>
                              <span class="text-[11px] font-semibold text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                                ★ {item.doubtfulCount} peserta ragu
                              </span>
                            </Show>
                          </div>

                          <div class="flex items-center gap-2">
                            <span
                              class={`px-3 py-1 rounded-full text-xs font-bold border ${
                                item.recommendation === 'PERTAHANKAN'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300'
                                  : item.recommendation === 'TINJAU'
                                    ? 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300'
                                    : 'bg-rose-50 text-rose-800 border-rose-300 dark:bg-rose-950/40 dark:text-rose-300'
                              }`}
                            >
                              {item.recommendation === 'PERTAHANKAN'
                                ? '🟢 Pertahankan'
                                : item.recommendation === 'TINJAU'
                                  ? '🟡 Perlu Ditinjau'
                                  : '🔴 Perlu Revisi / Cek Kunci'}
                            </span>
                          </div>
                        </div>

                        {/* Kartu Evaluasi 2 Kolom (Kesukaran P & Daya Pembeda D) */}
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div class="p-3.5 rounded-2xl bg-secondary-50/70 dark:bg-secondary-800/40 border border-secondary-200/60 dark:border-secondary-700/60 space-y-1.5">
                            <div class="flex items-center justify-between text-xs">
                              <span class="font-bold text-secondary-700 dark:text-secondary-300">
                                Tingkat Kesukaran ($P$):
                              </span>
                              <span
                                class={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                  item.difficultyCategory === 'MUDAH'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : item.difficultyCategory === 'SEDANG'
                                      ? 'bg-blue-100 text-blue-800'
                                      : 'bg-purple-100 text-purple-800'
                                }`}
                              >
                                {item.difficultyIndex} ({item.difficultyCategory})
                              </span>
                            </div>
                            <div class="w-full bg-secondary-200 dark:bg-secondary-700 h-2 rounded-full overflow-hidden">
                              <div
                                class="bg-blue-600 h-full rounded-full transition-all"
                                style={{ width: `${Math.round(item.difficultyIndex * 100)}%` }}
                              />
                            </div>
                            <div class="text-[11px] text-secondary-500">
                              Penjawab Benar: <strong>{item.correctPercentage}%</strong> ({item.totalCorrect} dari{' '}
                              {item.totalParticipants} peserta)
                            </div>
                          </div>

                          <div class="p-3.5 rounded-2xl bg-secondary-50/70 dark:bg-secondary-800/40 border border-secondary-200/60 dark:border-secondary-700/60 space-y-1.5">
                            <div class="flex items-center justify-between text-xs">
                              <span class="font-bold text-secondary-700 dark:text-secondary-300">
                                Daya Pembeda ($D$):
                              </span>
                              <span
                                class={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                  item.discriminationIndex >= 0.3
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : item.discriminationIndex >= 0.2
                                      ? 'bg-blue-100 text-blue-800'
                                      : item.discriminationIndex >= 0.0
                                        ? 'bg-amber-100 text-amber-800'
                                        : 'bg-rose-100 text-rose-800'
                                }`}
                              >
                                {item.discriminationIndex > 0
                                  ? `+${item.discriminationIndex}`
                                  : item.discriminationIndex}{' '}
                                ({item.discriminationCategory})
                              </span>
                            </div>
                            <div class="text-[11px] text-secondary-600 dark:text-secondary-400">
                              {item.recommendationReason}
                            </div>
                          </div>
                        </div>

                        {/* Pertanyaan Markdown */}
                        <div class="p-4 rounded-2xl bg-slate-50 dark:bg-secondary-800/50 border border-secondary-200/60 dark:border-secondary-800 text-sm leading-relaxed">
                          <MarkdownViewer content={item.pertanyaanMarkdown} imagePreset="question" />
                        </div>

                        {/* Distribusi Opsi & Pengecoh */}
                        <Show when={item.optionStats && item.optionStats.length > 0}>
                          <div class="space-y-2 pt-1">
                            <div class="text-xs font-bold text-secondary-700 dark:text-secondary-300">
                              Distribusi Pilihan & Efektivitas Pengecoh:
                            </div>
                            <div class="space-y-1.5">
                              <For each={item.optionStats}>
                                {(opt) => (
                                  <div
                                    class={`p-2.5 rounded-xl border text-xs flex items-start justify-between gap-3 ${
                                      opt.isCorrect
                                        ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-300 dark:border-emerald-800/80 font-semibold'
                                        : 'bg-white dark:bg-secondary-800 border-secondary-200/80 dark:border-secondary-700/60'
                                    }`}
                                  >
                                    <div class="flex items-start gap-2 flex-1 min-w-0">
                                      <span
                                        class={`w-5 h-5 rounded-full flex items-center justify-center font-bold text-[11px] shrink-0 mt-0.5 ${
                                          opt.isCorrect
                                            ? 'bg-emerald-600 text-white'
                                            : 'bg-secondary-100 dark:bg-secondary-700 text-secondary-700 dark:text-secondary-200'
                                        }`}
                                      >
                                        {opt.label}
                                      </span>
                                      <div class="flex-1 min-w-0">
                                        <MarkdownViewer
                                          content={opt.teksMarkdown}
                                          class="text-xs"
                                          imagePreset="option"
                                        />
                                      </div>
                                      <Show when={opt.isCorrect}>
                                        <span class="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-900/60 px-2 py-0.5 rounded-full shrink-0 mt-0.5">
                                          ★ Kunci
                                        </span>
                                      </Show>
                                    </div>

                                    <div class="flex items-center gap-3 shrink-0 mt-1">
                                      <div class="w-24 sm:w-32 bg-secondary-100 dark:bg-secondary-700 h-2 rounded-full overflow-hidden">
                                        <div
                                          class={`h-full rounded-full ${
                                            opt.isCorrect ? 'bg-emerald-500' : 'bg-blue-500'
                                          }`}
                                          style={{ width: `${opt.percentage}%` }}
                                        />
                                      </div>
                                      <span class="font-mono font-bold text-xs min-w-[50px] text-right">
                                        {opt.count} ({opt.percentage}%)
                                      </span>
                                    </div>
                                  </div>
                                )}
                              </For>
                            </div>
                          </div>
                        </Show>
                      </div>
                    )}
                  </For>
                </div>
              </Show>
            </div>
          </Show>
        </Show>

        {/* Modal Review Lembar Jawaban Peserta */}
        <Show when={showReviewModal()}>
          <div class="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/50 backdrop-blur-sm animate-fade-in">
            <div class="w-full max-w-4xl bg-white dark:bg-secondary-900 rounded-3xl p-4 sm:p-6 shadow-2xl border border-secondary-200 dark:border-secondary-700 space-y-4 max-h-[94vh] flex flex-col">
              {/* Header Modal */}
              <div class="flex items-center justify-between border-b border-secondary-200/80 dark:border-secondary-800 pb-3 shrink-0">
                <div>
                  <h3 class="text-base sm:text-lg font-bold text-secondary-900 dark:text-white flex items-center gap-2">
                    <span>🔍 Review Lembar Jawaban Peserta</span>
                  </h3>
                  <p class="text-xs text-secondary-500 mt-0.5">
                    <strong>{reviewData()?.participant.namaLengkap}</strong> ({reviewData()?.participant.nomorPeserta})
                    • {reviewData()?.schedule.namaSesi}
                  </p>
                </div>
                <div class="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const attemptId = reviewData()?.attempt.id;
                      if (attemptId) {
                        window.open(`/cbt/grading/${scheduleId}/review/${attemptId}/cetak`, '_blank');
                      }
                    }}
                    class="px-3 py-1.5 rounded-full border border-secondary-200 dark:border-secondary-700 bg-secondary-50 dark:bg-secondary-800 hover:bg-secondary-100 text-xs font-semibold text-secondary-700 dark:text-secondary-300 flex items-center gap-1 active:scale-95"
                    title="Cetak lembar jawaban peserta ini"
                  >
                    <span>🖨️ Cetak</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowReviewModal(false)}
                    class="w-8 h-8 rounded-full border border-secondary-200 dark:border-secondary-700 flex items-center justify-center text-secondary-500 hover:text-secondary-800 active:scale-95"
                  >
                    ✕
                  </button>
                </div>
              </div>

              <Show
                when={!loadingReview()}
                fallback={<div class="p-12 text-center text-slate-500 text-xs">Memuat lembar pengerjaan...</div>}
              >
                {/* Ringkasan Skor & Filter Butir Soal */}
                <div class="p-4 rounded-2xl bg-pearl dark:bg-secondary-800/60 border border-secondary-200/80 dark:border-secondary-700 space-y-3 shrink-0">
                  <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                    <div class="p-2.5 rounded-xl bg-white dark:bg-secondary-900 border border-secondary-200 dark:border-secondary-700">
                      <div class="text-[11px] text-secondary-500 font-semibold">Skor Akhir (Terskalakan)</div>
                      <div class="text-xl font-bold text-blue-600 mt-0.5">
                        {reviewData()?.attempt.scaledScore ?? 0}{' '}
                        <span class="text-xs font-normal text-secondary-400">/ 100</span>
                      </div>
                    </div>
                    <div class="p-2.5 rounded-xl bg-white dark:bg-secondary-900 border border-secondary-200 dark:border-secondary-700">
                      <div class="text-[11px] text-secondary-500 font-semibold">Skor Mentah Diperoleh</div>
                      <div class="text-xl font-bold text-secondary-800 dark:text-secondary-100 mt-0.5">
                        {reviewData()?.attempt.finalScore ?? 0}{' '}
                        <span class="text-xs font-normal text-secondary-400">
                          / {reviewData()?.attempt.maxScore ?? 0}
                        </span>
                      </div>
                    </div>
                    <div class="p-2.5 rounded-xl bg-white dark:bg-secondary-900 border border-secondary-200 dark:border-secondary-700">
                      <div class="text-[11px] text-secondary-500 font-semibold">Status Kelulusan</div>
                      <div class="mt-0.5">
                        <span
                          class={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                            reviewData()?.attempt.isPassed
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {reviewData()?.attempt.isPassed ? 'LULUS' : 'TIDAK LULUS'}
                        </span>
                      </div>
                    </div>
                    <div class="p-2.5 rounded-xl bg-white dark:bg-secondary-900 border border-secondary-200 dark:border-secondary-700">
                      <div class="text-[11px] text-secondary-500 font-semibold">Waktu Mulai / Selesai</div>
                      <div class="text-xs font-medium text-secondary-700 dark:text-secondary-300 mt-1">
                        {reviewData()?.attempt.startedAt
                          ? new Date(reviewData()!.attempt.startedAt).toLocaleTimeString('id-ID', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '-'}{' '}
                        s.d.{' '}
                        {reviewData()?.attempt.submittedAt
                          ? new Date(reviewData()!.attempt.submittedAt!).toLocaleTimeString('id-ID', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '-'}
                      </div>
                    </div>
                  </div>

                  {/* Filter Pill Seleksi Soal */}
                  <div class="flex items-center gap-1.5 overflow-x-auto pt-1">
                    <button
                      type="button"
                      onClick={() => setReviewFilter('ALL')}
                      class={`px-3 py-1 rounded-full text-xs font-semibold transition active:scale-95 ${
                        reviewFilter() === 'ALL'
                          ? 'bg-secondary-900 text-white dark:bg-white dark:text-secondary-900'
                          : 'bg-white dark:bg-secondary-700 text-secondary-700 dark:text-secondary-300'
                      }`}
                    >
                      Semua ({reviewData()?.summary.totalQuestions ?? 0})
                    </button>
                    <button
                      type="button"
                      onClick={() => setReviewFilter('CORRECT')}
                      class={`px-3 py-1 rounded-full text-xs font-semibold transition active:scale-95 ${
                        reviewFilter() === 'CORRECT'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      }`}
                    >
                      ✓ Benar ({reviewData()?.summary.correctCount ?? 0})
                    </button>
                    <button
                      type="button"
                      onClick={() => setReviewFilter('INCORRECT')}
                      class={`px-3 py-1 rounded-full text-xs font-semibold transition active:scale-95 ${
                        reviewFilter() === 'INCORRECT'
                          ? 'bg-rose-600 text-white'
                          : 'bg-rose-50 text-rose-800 border border-rose-200'
                      }`}
                    >
                      ✕ Salah ({reviewData()?.summary.incorrectCount ?? 0})
                    </button>
                    <button
                      type="button"
                      onClick={() => setReviewFilter('UNANSWERED')}
                      class={`px-3 py-1 rounded-full text-xs font-semibold transition active:scale-95 ${
                        reviewFilter() === 'UNANSWERED'
                          ? 'bg-secondary-600 text-white'
                          : 'bg-secondary-100 text-secondary-700'
                      }`}
                    >
                      - Kosong ({reviewData()?.summary.unansweredCount ?? 0})
                    </button>
                    <button
                      type="button"
                      onClick={() => setReviewFilter('DOUBTFUL')}
                      class={`px-3 py-1 rounded-full text-xs font-semibold transition active:scale-95 ${
                        reviewFilter() === 'DOUBTFUL'
                          ? 'bg-amber-500 text-white'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      ★ Ragu-ragu ({reviewData()?.summary.doubtfulCount ?? 0})
                    </button>
                  </div>
                </div>

                {/* Konten Daftar Butir Soal & Jawaban */}
                <div class="flex-1 overflow-y-auto space-y-4 pr-1">
                  <For
                    each={(reviewData()?.questions || []).filter((q) => {
                      const hasAns =
                        (q.studentAnswer?.selectedOptionIds && q.studentAnswer.selectedOptionIds.length > 0) ||
                        Boolean(q.studentAnswer?.answerText?.trim()) ||
                        Boolean((q.studentAnswer?.attachments || []).length);
                      if (reviewFilter() === 'CORRECT') return q.studentAnswer?.isCorrect === true;
                      if (reviewFilter() === 'INCORRECT') return hasAns && q.studentAnswer?.isCorrect === false;
                      if (reviewFilter() === 'UNANSWERED') return !hasAns;
                      if (reviewFilter() === 'DOUBTFUL') return q.studentAnswer?.isDoubtful === true;
                      return true;
                    })}
                  >
                    {(q) => (
                      <div class="p-4 sm:p-5 rounded-2xl bg-white dark:bg-secondary-800/80 border border-secondary-200/80 dark:border-secondary-700 space-y-3 shadow-2xs">
                        <div class="flex items-center justify-between gap-2 border-b border-secondary-100 dark:border-secondary-700/60 pb-2.5">
                          <div class="flex items-center gap-2 flex-wrap">
                            <span class="w-6 h-6 rounded-full bg-secondary-100 dark:bg-secondary-700 text-secondary-800 dark:text-secondary-200 text-xs font-bold flex items-center justify-center">
                              {q.urutan}
                            </span>
                            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                              {q.tipeSoal}
                            </span>
                            <span class="text-xs text-secondary-500">Bobot: {q.bobot} Poin</span>
                            <Show when={q.studentAnswer?.isDoubtful}>
                              <span class="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                                ★ Ditandai Ragu-ragu
                              </span>
                            </Show>
                          </div>

                          <div class="flex items-center gap-2">
                            <span
                              class={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                                q.studentAnswer?.isCorrect
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : q.studentAnswer?.scoreEarned && q.studentAnswer.scoreEarned > 0
                                    ? 'bg-blue-100 text-blue-800'
                                    : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              Skor: {q.studentAnswer?.scoreEarned ?? 0} / {q.bobot}
                            </span>
                          </div>
                        </div>

                        {/* Wacana / Stimulus Soal jika ada */}
                        <Show when={q.passage}>
                          <div class="p-3.5 rounded-xl bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200/60 dark:border-blue-900/40 text-xs space-y-1.5">
                            <div class="font-bold text-blue-900 dark:text-blue-300">📖 {q.passage?.judul}</div>
                            <MarkdownViewer content={q.passage?.kontenMarkdown || ''} imagePreset="question" />
                          </div>
                        </Show>

                        {/* Pertanyaan */}
                        <div class="text-sm text-secondary-900 dark:text-secondary-100 leading-relaxed">
                          <MarkdownViewer content={q.pertanyaanMarkdown} imagePreset="question" />
                        </div>

                        {/* Pilihan Opsi Ganda */}
                        <Show when={q.options && q.options.length > 0}>
                          <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
                            <For each={q.options}>
                              {(opt) => {
                                const isSelected = opt.isSelected;
                                const isKey = opt.isCorrect;
                                let borderClass = 'border-secondary-200 dark:border-secondary-700';
                                let bgClass = 'bg-white dark:bg-secondary-800';

                                if (isSelected && isKey) {
                                  bgClass = 'bg-emerald-50 dark:bg-emerald-950/30';
                                  borderClass = 'border-emerald-300 dark:border-emerald-800 ring-1 ring-emerald-500';
                                } else if (isSelected && !isKey) {
                                  bgClass = 'bg-rose-50 dark:bg-rose-950/30';
                                  borderClass = 'border-rose-300 dark:border-rose-800 ring-1 ring-rose-500';
                                } else if (isKey) {
                                  bgClass = 'bg-emerald-50/50 dark:bg-emerald-950/10';
                                  borderClass = 'border-emerald-300/80 dark:border-emerald-800/60';
                                }

                                return (
                                  <div
                                    class={`p-3 rounded-xl border text-xs flex items-start justify-between gap-2.5 ${bgClass} ${borderClass}`}
                                  >
                                    <div class="flex items-start gap-2 flex-1 min-w-0">
                                      <span
                                        class={`w-5 h-5 rounded-full flex items-center justify-center font-bold text-[11px] shrink-0 mt-0.5 ${
                                          isSelected
                                            ? isKey
                                              ? 'bg-emerald-600 text-white'
                                              : 'bg-rose-600 text-white'
                                            : isKey
                                              ? 'bg-emerald-600/80 text-white'
                                              : 'bg-secondary-100 dark:bg-secondary-700 text-secondary-700 dark:text-secondary-200'
                                        }`}
                                      >
                                        {opt.label}
                                      </span>
                                      <div class="flex-1 min-w-0">
                                        <MarkdownViewer content={opt.teksMarkdown} imagePreset="option" />
                                      </div>
                                    </div>

                                    <div class="flex items-center gap-2 shrink-0">
                                      <Show when={isSelected}>
                                        <span
                                          class={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                            isKey ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                                          }`}
                                        >
                                          {isKey ? '✓ Jawaban Peserta' : '✕ Jawaban Peserta'}
                                        </span>
                                      </Show>
                                      <Show when={isKey && !isSelected}>
                                        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                          ★ Kunci Benar
                                        </span>
                                      </Show>
                                    </div>
                                  </div>
                                );
                              }}
                            </For>
                          </div>
                        </Show>

                        {/* Jawaban Teks / Esai / Isian Singkat */}
                        <Show when={q.tipeSoal === 'ESSAY' || q.tipeSoal === 'SHORT_ANSWER'}>
                          <div class="p-3.5 rounded-xl bg-secondary-50 dark:bg-secondary-800/40 border border-secondary-200 dark:border-secondary-700 space-y-3">
                            <div>
                              <div class="text-[11px] font-bold text-secondary-600 dark:text-secondary-400">
                                Jawaban Tertulis Peserta:
                              </div>
                              <div class="p-3 rounded-lg bg-white dark:bg-secondary-900 border border-secondary-200 dark:border-secondary-700 text-xs text-secondary-900 dark:text-secondary-100 whitespace-pre-wrap font-sans mt-1">
                                {q.studentAnswer?.answerText || (
                                  <span class="italic text-secondary-400">Peserta tidak mengisi jawaban</span>
                                )}
                              </div>
                            </div>

                            <Show when={q.kunciIsianSingkat}>
                              <div class="text-[11px] text-secondary-600">
                                <strong>Kunci Jawaban Alternatif:</strong>{' '}
                                <code class="px-1.5 py-0.5 rounded bg-secondary-200 dark:bg-secondary-700 font-mono text-[11px]">
                                  {JSON.stringify(q.kunciIsianSingkat)}
                                </code>
                              </div>
                            </Show>

                            <Show when={q.pedomanPenskoranMarkdown}>
                              <div class="text-[11px] text-secondary-600 pt-1 border-t border-secondary-200 dark:border-secondary-700">
                                <strong>Pedoman / Rubrik Penskoran:</strong>
                                <MarkdownViewer
                                  content={q.pedomanPenskoranMarkdown!}
                                  class="text-xs mt-1"
                                  imagePreset="question"
                                />
                              </div>
                            </Show>

                            {/* Form Input Koreksi / Override Skor Langsung di Review */}
                            <Show when={q.studentAnswer?.answerId}>
                              <div class="flex items-center gap-2 pt-2 border-t border-secondary-200 dark:border-secondary-700">
                                <div class="w-28 shrink-0">
                                  <label class="block text-[11px] font-bold text-secondary-700 dark:text-secondary-300 mb-0.5">
                                    Skor (Maks {q.bobot})
                                  </label>
                                  <input
                                    type="number"
                                    min="0"
                                    max={q.bobot}
                                    step="0.5"
                                    value={
                                      reviewScoreInputs()[q.studentAnswer!.answerId] ??
                                      q.studentAnswer?.scoreEarned ??
                                      0
                                    }
                                    onInput={(e) => {
                                      const val = Number.parseFloat(e.currentTarget.value) || 0;
                                      setReviewScoreInputs({
                                        ...reviewScoreInputs(),
                                        [q.studentAnswer!.answerId]: val,
                                      });
                                    }}
                                    class="w-full px-2.5 py-1 text-xs font-mono font-bold rounded-lg border border-secondary-300 dark:border-secondary-600 bg-white dark:bg-secondary-900"
                                  />
                                </div>
                                <div class="flex-1">
                                  <label class="block text-[11px] font-bold text-secondary-700 dark:text-secondary-300 mb-0.5">
                                    Catatan Korektor / Feedback
                                  </label>
                                  <input
                                    type="text"
                                    placeholder="Catatan apresiasi / koreksi..."
                                    value={
                                      reviewFeedbackInputs()[q.studentAnswer!.answerId] ??
                                      q.studentAnswer?.graderFeedback ??
                                      ''
                                    }
                                    onInput={(e) => {
                                      setReviewFeedbackInputs({
                                        ...reviewFeedbackInputs(),
                                        [q.studentAnswer!.answerId]: e.currentTarget.value,
                                      });
                                    }}
                                    class="w-full px-2.5 py-1 text-xs rounded-lg border border-secondary-300 dark:border-secondary-600 bg-white dark:bg-secondary-900"
                                  />
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleSaveReviewGrade(q.studentAnswer!.answerId, q.bobot)}
                                  disabled={isSavingReviewId() === q.studentAnswer!.answerId}
                                  class="mt-4 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shrink-0"
                                >
                                  {isSavingReviewId() === q.studentAnswer!.answerId ? 'Menyimpan...' : 'Simpan'}
                                </button>
                              </div>
                            </Show>
                          </div>
                        </Show>
                      </div>
                    )}
                  </For>
                </div>
              </Show>
            </div>
          </div>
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
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <span class="block text-xs font-semibold text-slate-800">Target Kelas & Komponen KHS:</span>
                    <Show when={loadingTargets()}>
                      <span class="text-[11px] font-medium text-blue-600 animate-pulse">
                        Memuat daftar mata kuliah...
                      </span>
                    </Show>
                  </div>

                  {/* Filter Semester */}
                  <div>
                    <label class="block text-[11px] font-semibold text-slate-600 mb-1">Filter Semester:</label>
                    <select
                      value={selectedPeriodeId()}
                      onChange={(e) => {
                        const nextPeriode = e.currentTarget.value;
                        setSelectedPeriodeId(nextPeriode);
                        void fetchAcademicTargets(data()?.schedule.kelasKuliahId || undefined, nextPeriode);
                      }}
                      class="w-full px-2.5 py-1.5 rounded-xl text-xs border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                    >
                      <option value="">Semester Aktif</option>
                      <option value="ALL">Semua Semester</option>
                      <For each={academicPeriods()}>
                        {(p) => (
                          <option value={p.id}>
                            {p.nama}
                            {p.aktif ? ' (Aktif)' : ''}
                          </option>
                        )}
                      </For>
                    </select>
                  </div>

                  <Show when={targetsError()}>
                    <div class="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[11px] flex items-center justify-between gap-2">
                      <span>{targetsError()}</span>
                      <button
                        type="button"
                        onClick={() => void fetchAcademicTargets(data()?.schedule.kelasKuliahId || undefined)}
                        class="px-2 py-0.5 rounded-lg bg-rose-100 hover:bg-rose-200 font-semibold shrink-0"
                      >
                        Coba Lagi
                      </button>
                    </div>
                  </Show>

                  {/* Searchable Dropdown Kelas Kuliah */}
                  <div>
                    <label class="block text-[11px] font-semibold text-slate-700 mb-1">Pilih Kelas Perkuliahan:</label>
                    <SearchableSelect
                      options={[
                        {
                          value: '',
                          label: data()?.schedule.kelasKuliahId
                            ? `-- Kelas Bawaan Sesi (${data()?.schedule.namaSesi}) --`
                            : '-- Pilih Kelas Perkuliahan Target --',
                        },
                        ...academicTargets().map((target) => ({
                          value: target.id,
                          label: formatSyncClassLabel(target),
                        })),
                      ]}
                      value={selectedKelasId() ?? ''}
                      onChange={(val) => {
                        const nextVal = val ? Number(val) : null;
                        setSelectedKelasId(nextVal);
                        setSelectedComponentId(null);
                        setSelectedSubComponentId(null);
                      }}
                      placeholder={
                        data()?.schedule.kelasKuliahId
                          ? `-- Kelas Bawaan Sesi (${data()?.schedule.namaSesi}) --`
                          : 'Cari [kode kelas] atau nama mata kuliah...'
                      }
                      isLoading={loadingTargets()}
                    />

                    <Show when={!loadingTargets() && !targetsError() && academicTargets().length === 0}>
                      <div class="mt-1.5 p-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] flex flex-wrap items-center justify-between gap-2">
                        <span>Tidak ada kelas ditemukan pada filter semester saat ini.</span>
                        <Show when={selectedPeriodeId() !== 'ALL'}>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPeriodeId('ALL');
                              void fetchAcademicTargets(data()?.schedule.kelasKuliahId || undefined, 'ALL');
                            }}
                            class="px-2 py-0.5 rounded-lg bg-amber-100 hover:bg-amber-200 font-semibold"
                          >
                            Tampilkan Semua Semester
                          </button>
                        </Show>
                      </div>
                    </Show>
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

                  {/* Opsi Remedial: nilai tertinggi agar tidak menurunkan nilai lama */}
                  <Show when={canUseHighestAggregation()}>
                    <label class="flex items-start gap-2.5 text-xs cursor-pointer rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5">
                      <input
                        type="checkbox"
                        checked={useHighestAggregation()}
                        onChange={(e) => setUseHighestAggregation(e.currentTarget.checked)}
                        class="mt-0.5 rounded text-emerald-600 focus:ring-emerald-500"
                      />
                      <div>
                        <span class="font-semibold text-emerald-900">
                          Gunakan nilai tertinggi pada komponen ini (nilai remedial tidak menurunkan nilai)
                        </span>
                        <p class="text-emerald-700/90 text-[11px] mt-0.5">
                          Nilai lama dan nilai remedial tetap tercatat sebagai sub-komponen terpisah; nilai komponen
                          diambil dari yang tertinggi. Mengubah metode agregasi komponen target menjadi
                          <strong> Nilai Tertinggi</strong>.
                        </p>
                      </div>
                    </label>
                  </Show>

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
                        <div class="pl-6 space-y-1.5">
                          <select
                            value={selectedComponentId() || ''}
                            onChange={(e) =>
                              setSelectedComponentId(e.currentTarget.value ? Number(e.currentTarget.value) : null)
                            }
                            class="w-full px-3 py-1.5 rounded-xl text-xs border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                          >
                            <option value="">-- Pilih Komponen Nilai Kelas --</option>
                            <For each={availableComponents()}>
                              {(comp) => (
                                <option value={comp.id}>
                                  {comp.nama} (Bobot: {comp.bobot}%)
                                </option>
                              )}
                            </For>
                          </select>
                          <Show when={!effectiveKelasId()}>
                            <p class="text-[11px] text-amber-700">
                              Sesi ini belum terhubung ke kelas perkuliahan. Pilih kelas perkuliahan di atas untuk
                              melihat daftar komponen nilainya.
                            </p>
                          </Show>
                          <Show when={effectiveKelasId() && !loadingTargets() && availableComponents().length === 0}>
                            <p class="text-[11px] text-amber-700">
                              Kelas terpilih belum memiliki komponen nilai KHS. Pilih opsi{' '}
                              <strong>Buat Komponen Baru Otomatis</strong> di bawah agar nilai tetap dapat disinkronkan.
                            </p>
                          </Show>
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
                          <For each={availableComponents()}>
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
                          <div class="pl-6 space-y-1">
                            <select
                              value={selectedSubComponentId() || ''}
                              onChange={(e) =>
                                setSelectedSubComponentId(e.currentTarget.value ? Number(e.currentTarget.value) : null)
                              }
                              class="w-full px-3 py-1.5 rounded-xl text-xs border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                            >
                              <option value="">-- Pilih Sub-Komponen --</option>
                              <For each={availableSubComponents()}>
                                {(sub) => (
                                  <option value={sub.id}>
                                    {sub.nama} (Bobot: {sub.bobot}%)
                                  </option>
                                )}
                              </For>
                            </select>
                            <Show when={selectedComponentId() && availableSubComponents().length === 0}>
                              <p class="text-[11px] text-amber-700">
                                Komponen induk ini belum memiliki sub-komponen. Pilih{' '}
                                <strong>Buat Sub-Komponen Baru</strong> di bawah jika perlu membuat otomatis.
                              </p>
                            </Show>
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

        <EssayScoreImportModal
          show={showEssayImport()}
          onClose={() => setShowEssayImport(false)}
          perNumberTemplateRows={perNumberTemplateRows()}
          finalScoreTemplateRows={finalScoreTemplateRows()}
          onImport={handleEssayImport}
          onSuccess={() => {
            void fetchEssays();
            void fetchOverview();
          }}
        />

        {/* Modal Dialog In-App */}
        <CbtDialogModal dialog={cbtDialog.dialog()} onClose={cbtDialog.close} />
      </div>
    </MainLayout>
  );
}
