import { A, useParams } from '@solidjs/router';
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { CbtDialogModal, createCbtDialog } from '../../components/cbt/CbtDialogModal';
import { ProctorViolationAlarm } from '../../components/cbt/ProctorViolationAlarm';
import { MainLayout } from '../../components/MainLayout';
import { Button } from '../../components/ui/Button';
import { DropdownMenu, type DropdownMenuItem } from '../../components/ui/DropdownMenu';
import { API_URL } from '../../utils/api';
import { cbtFetch } from '../../utils/cbt-api';
import { cheatLogDurationMs, cheatLogLockedDurationMs, summarizeCheatLogs } from '../../utils/cbt-cheat-summary';
import {
  assessProctorAttention,
  type CbtProctorAlertSeverity,
  type CbtProctorViolationAlert,
  collectViolationBaseline,
  scanViolationAlerts,
} from '../../utils/cbt-proctor-alert';

interface ProctorSettingsData {
  allowedBrowsers?: string[];
  blockMobile?: boolean;
  maxCheatViolations?: number;
  requireFullscreen?: boolean;
  disableRightClick?: boolean;
  preventAppSwitch?: boolean;
  preventScreenCapture?: boolean;
  requireCamera?: boolean;
  forceLightMode?: boolean;
  autoFreezeIdleTimer?: boolean;
  idleThresholdSeconds?: number;
}

interface ProctorData {
  schedule: {
    id: number;
    namaSesi: string;
    ruangan: string | null;
    waktuMulai: string;
    waktuSelesai: string | null;
    tokenRuang: string;
    tokenUpdatedAt: string;
    statusSesi: string;
    closingAt?: string | null;
    finalizedAt?: string | null;
    closingGraceEndsAt?: string | null;
    examId?: number;
    examJudul: string;
    examKode: string;
    durasiMenit: number;
    maxCheatViolations: number;
    examOwnerNamaSnapshot?: string | null;
    passingGrade?: string | number | null;
    resultVisibility?: 'IMMEDIATE' | 'AFTER_SESSION_END' | 'HIDDEN' | string | null;
    shuffleQuestions?: boolean | null;
    shuffleOptions?: boolean | null;
    sessionType?: 'REGULAR' | 'REMEDIAL' | 'SUSULAN' | string | null;
    parentScheduleName?: string | null;
    isAssignmentMode?: boolean;
    accessRole?: 'ADMIN' | 'OWNER' | 'PROCTOR';
    proctorPasscode?: string | null;
    kelasKuliahId?: number | null;
    kelasNama?: string | null;
    mataKuliahKode?: string | null;
    mataKuliahNama?: string | null;
    periodeId?: string | null;
    proctorSettings?: ProctorSettingsData;
  };
  /** Daftar pengawas ruang dikirim di root respons (bukan di dalam schedule). */
  proctors?: Array<{
    id: number;
    userId: number;
    namaPengawasSnapshot: string | null;
    isKoordinator: boolean;
  }>;
  statistics: {
    totalParticipants: number;
    notStarted: number;
    inProgress: number;
    locked: number;
    submitted: number;
    idle?: number;
    paused?: number;
  };
  packages?: Array<{
    examId: number;
    label: string;
    urutan?: number;
    durasiMenit?: number | null;
    passingGrade?: string | number | null;
    resultVisibility?: string | null;
    shuffleQuestions?: boolean | null;
    shuffleOptions?: boolean | null;
    jumlahPeserta: number;
  }>;
  participants: Array<{
    participantId: number;
    nomorPeserta: string;
    namaLengkap: string;
    tipePeserta: string;
    examId: number | null;
    examLabel: string | null;
    email: string | null;
    instansiAtauProdi: string | null;
    accessPin?: string | null;
    isEligibleOverride?: boolean;
    overrideReason?: string | null;
    proctorOverride?: {
      bypassCamera?: boolean;
      bypassBrowser?: boolean;
      bypassDevice?: boolean;
      reason?: string;
      grantedByName?: string;
      grantedAt?: string;
    } | null;
    attempt: {
      id: number;
      status: string;
      examId?: number | null;
      examLabel?: string | null;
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
      isSyncedToTarget?: boolean;
      remainingAtSubmitSeconds?: number | null;
      ipAddress: string | null;
      deviceFingerprint: string | null;
      userAgent?: string | null;
      deviceInfo?: {
        deviceType: 'mobile' | 'tablet' | 'desktop' | 'unknown';
        os: { name: string; version: string | null };
        browser: { name: string; version: string | null };
        model: string | null;
        screen: { width: number; height: number; dpr: number } | null;
        viewport: { width: number; height: number } | null;
        timezone: string | null;
        language: string | null;
        touch: boolean;
        standalone: boolean;
        displayMode?: 'browser' | 'standalone';
        fullscreenSupported: boolean;
        fullscreenCapability?: 'standalone' | 'entered' | 'rejected' | 'absent' | null;
        kiosk?: {
          app: string | null;
          appVersion: string | null;
          mode: boolean;
          type: string | null;
          captureDetected: boolean;
        } | null;
        label: string;
      } | null;
      lastWebcamSnapshot?: string | null;
      lastWebcamCapturedAt?: string | null;
      lastHeartbeatAt?: string | null;
      heartbeatGapCount?: number;
      lastHeartbeatGapSeconds?: number | null;
      needsReview?: boolean;
      lockedAt?: string | null;
      idleSeconds?: number;
      isIdle?: boolean;
      isPaused?: boolean;
      lastViolationAt?: string | null;
      lastViolationType?: string | null;
      currentSectionKey?: string | null;
      currentSectionName?: string | null;
      sectionRemainingSeconds?: number | null;
      sectionStatus?: string | null;
    } | null;
  }>;
  contentChanges?: Array<{
    id: number;
    questionId: number | null;
    action: string;
    actorUserId: number | null;
    createdAt: string;
  }>;
}

type ProctorParticipant = ProctorData['participants'][number];

type BulkParticipantAction =
  | 'UNLOCK'
  | 'RESUME'
  | 'PAUSE'
  | 'FORCE_SUBMIT'
  | 'EXTRA_TIME'
  | 'RESET_DEVICE'
  | 'RESET_ATTEMPT'
  | 'RESUME_SUBMITTED'
  | 'REMOVE_PARTICIPANT';

interface CheatLogItem {
  id: number;
  eventType: string;
  keterangan: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

const formatCheatDuration = (ms: number): string => {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  if (totalSeconds < 60) return `${totalSeconds} dtk`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) return seconds > 0 ? `${minutes} mnt ${seconds} dtk` : `${minutes} mnt`;
  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  return remMinutes > 0 ? `${hours} jam ${remMinutes} mnt` : `${hours} jam`;
};

const cheatLogLabel = (log: CheatLogItem): string => {
  if (log.eventType === 'RETURN_TO_EXAM') return 'KEMBALI MENGERJAKAN';
  if (log.eventType === 'PROCTOR_UNLOCK') {
    if (log.metadata?.isDeviceReset === true) return 'IZIN PINDAH PERANGKAT';
    if (log.metadata?.resumeAfterSubmit === true) return 'DILANJUTKAN SETELAH SUBMIT';
    return 'DIBUKA PENGAWAS';
  }
  if (log.metadata?.autoRebind === true) return 'PERPINDAHAN MODE APLIKASI';
  return log.eventType;
};

export default function CbtLiveProctor() {
  const params = useParams();
  const scheduleId = params.scheduleId;
  const cbtDialog = createCbtDialog();

  const [data, setData] = createSignal<ProctorData | null>(null);
  const [loading, setLoading] = createSignal(true);
  const [error, setError] = createSignal('');
  const [autoRefresh, setAutoRefresh] = createSignal(true);
  const [searchQuery, setSearchQuery] = createSignal('');
  const [statusFilter, setStatusFilter] = createSignal<
    'ALL' | 'IN_PROGRESS' | 'LOCKED' | 'SUBMITTED' | 'NOT_STARTED' | 'IDLE' | 'PAUSED' | 'ATTENTION'
  >('ALL');
  const [packageFilter, setPackageFilter] = createSignal<'ALL' | number>('ALL');

  // ==================== ALARM PELANGGARAN ====================
  const [proctorViewMode, setProctorViewMode] = createSignal<'table' | 'camera'>('table');
  const [alarmEnabled, setAlarmEnabled] = createSignal(false);
  const [violationAlerts, setViolationAlerts] = createSignal<CbtProctorViolationAlert[]>([]);
  const MAX_PROCTOR_ALERTS = 50;

  /** Baseline timestamp pelanggaran per attempt (non-reaktif). */
  let violationBaseline = new Map<number, number>();
  let violationBaselineReady = false;
  let alarmAudioContext: AudioContext | null = null;
  let lastBeepAt = 0;
  let beepWindowStart = 0;
  let beepWindowCount = 0;
  let originalDocumentTitle: string | null = null;

  // Modal State untuk Audit Pelanggaran
  const [activeCheatAttemptId, setActiveCheatAttemptId] = createSignal<number | null>(null);
  const [cheatLogs, setCheatLogs] = createSignal<CheatLogItem[]>([]);
  const [loadingLogs, setLoadingLogs] = createSignal(false);

  const activeCheatAttempt = createMemo(() => {
    const id = activeCheatAttemptId();
    if (id === null) return null;
    for (const participant of data()?.participants || []) {
      if (participant.attempt?.id === id) return participant.attempt;
    }
    return null;
  });

  // Jika peserta masih terkunci, periode berjalan tetap dihitung di ringkasan.
  const ongoingLockStartedAtMs = createMemo(() => {
    const attempt = activeCheatAttempt();
    if (!attempt || attempt.status !== 'LOCKED' || !attempt.lockedAt) return null;
    const parsed = Date.parse(attempt.lockedAt);
    return Number.isFinite(parsed) ? parsed : null;
  });

  const cheatSummary = createMemo(() => summarizeCheatLogs(cheatLogs(), ongoingLockStartedAtMs()));

  // Modal Tambah Waktu
  const [showExtraTimeModal, setShowExtraTimeModal] = createSignal(false);
  const [extraTimeAttemptId, setExtraTimeAttemptId] = createSignal<number | null>(null);
  const [bulkExtraTimeAttemptIds, setBulkExtraTimeAttemptIds] = createSignal<number[]>([]);
  const [extraMinutes, setExtraMinutes] = createSignal(10);
  const [extraTimeReason, setExtraTimeReason] = createSignal('');
  const [isSubmittingAction, setIsSubmittingAction] = createSignal(false);

  // Aksi massal peserta (selection + konfirmasi + progres)
  const [selectedParticipantIds, setSelectedParticipantIds] = createSignal<number[]>([]);
  const [bulkActionLoading, setBulkActionLoading] = createSignal(false);
  const [bulkProgress, setBulkProgress] = createSignal<{ done: number; total: number } | null>(null);
  const [bulkReason, setBulkReason] = createSignal('');
  const [bulkConfirm, setBulkConfirm] = createSignal<{
    action: BulkParticipantAction;
    attemptIds: number[];
    participantIds: number[];
    title: string;
    message: string;
    danger: boolean;
    requireReason: boolean;
  } | null>(null);
  let selectAllFilteredRef: HTMLInputElement | undefined;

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
  const [newMahasiswaId, setNewMahasiswaId] = createSignal<number | null>(null);
  const [studentCandidates, setStudentCandidates] = createSignal<
    Array<{
      mahasiswaId: number;
      nim: string;
      nama: string;
      email: string | null;
      prodi: string;
      userId: number | null;
    }>
  >([]);
  const [isSearchingStudents, setIsSearchingStudents] = createSignal(false);

  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  const searchStudents = (query: string) => {
    if (searchTimer) clearTimeout(searchTimer);
    if (!query || query.trim().length < 2) {
      setStudentCandidates([]);
      setIsSearchingStudents(false);
      return;
    }
    setIsSearchingStudents(true);
    searchTimer = setTimeout(async () => {
      try {
        const res = await fetch(`${API_URL}/cbt/student-candidates?q=${encodeURIComponent(query.trim())}`, {
          credentials: 'include',
        });
        if (!res.ok) return;
        const resJson = await res.json();
        setStudentCandidates(resJson.data || []);
      } catch {
        setStudentCandidates([]);
      } finally {
        setIsSearchingStudents(false);
      }
    }, 250);
  };

  onCleanup(() => {
    if (searchTimer) clearTimeout(searchTimer);
  });

  const selectStudentCandidate = (cand: {
    mahasiswaId: number;
    nim: string;
    nama: string;
    email: string | null;
    prodi: string;
  }) => {
    setNewNomorPeserta(cand.nim);
    setNewNamaPeserta(cand.nama);
    setNewEmail(cand.email || '');
    setNewProdi(cand.prodi);
    setNewMahasiswaId(cand.mahasiswaId);
    setStudentCandidates([]);
  };

  // Dropdown Komando Pengawas
  const [isActionsDropdownOpen, setIsActionsDropdownOpen] = createSignal(false);
  // Dropdown aksi per-peserta: refresh data dijeda selama menu terbuka agar baris
  // tidak dibuat ulang oleh polling 6 detik dan menu tidak tertutup sendiri.
  const [isParticipantMenuOpen, setIsParticipantMenuOpen] = createSignal(false);

  // Modal Batasan Proctor & Keamanan
  const [showSecurityModal, setShowSecurityModal] = createSignal(false);
  const [secAllowedBrowsers, setSecAllowedBrowsers] = createSignal<string[]>(['CHROME', 'EDGE', 'FIREFOX', 'SAFARI']);
  const [secBlockMobile, setSecBlockMobile] = createSignal(false);
  const [secMaxCheatViolations, setSecMaxCheatViolations] = createSignal(3);
  const [secRequireFullscreen, setSecRequireFullscreen] = createSignal(true);
  const [secDisableRightClick, setSecDisableRightClick] = createSignal(true);
  const [secPreventAppSwitch, setSecPreventAppSwitch] = createSignal(true);
  const [secPreventScreenCapture, setSecPreventScreenCapture] = createSignal(true);
  const [secRequireCamera, setSecRequireCamera] = createSignal(false);
  const [secForceLightMode, setSecForceLightMode] = createSignal(true);
  const [secAutoFreezeIdleTimer, setSecAutoFreezeIdleTimer] = createSignal(true);
  const [secIdleThresholdSeconds, setSecIdleThresholdSeconds] = createSignal(120);
  const [isSavingSecurity, setIsSavingSecurity] = createSignal(false);

  // Tampilan Pengawas (Tabel vs Galeri Kamera) & Modal Inspeksi
  const [inspectParticipant, setInspectParticipant] = createSignal<ProctorData['participants'][0] | null>(null);

  // Modal Dispensasi Batasan Proctor per Peserta
  const [showOverrideModal, setShowOverrideModal] = createSignal(false);
  const [overrideParticipantIds, setOverrideParticipantIds] = createSignal<number[]>([]);
  const [overrideBypassCamera, setOverrideBypassCamera] = createSignal(true);
  const [overrideBypassBrowser, setOverrideBypassBrowser] = createSignal(true);
  const [overrideBypassDevice, setOverrideBypassDevice] = createSignal(false);
  const [overrideReasonInput, setOverrideReasonInput] = createSignal('Kamera / browser terkendala teknis');
  const [isSavingOverride, setIsSavingOverride] = createSignal(false);

  const handleOpenOverrideModal = (participantId?: number) => {
    if (participantId) {
      setOverrideParticipantIds([participantId]);
      const p = data()?.participants.find((item) => item.participantId === participantId);
      if (p?.proctorOverride) {
        setOverrideBypassCamera(p.proctorOverride.bypassCamera !== false);
        setOverrideBypassBrowser(p.proctorOverride.bypassBrowser !== false);
        setOverrideBypassDevice(Boolean(p.proctorOverride.bypassDevice));
        setOverrideReasonInput(p.proctorOverride.reason || p.overrideReason || 'Kamera / browser terkendala teknis');
      } else {
        setOverrideBypassCamera(true);
        setOverrideBypassBrowser(true);
        setOverrideBypassDevice(false);
        setOverrideReasonInput('Kamera / browser terkendala teknis');
      }
    } else {
      setOverrideParticipantIds([]);
      setOverrideBypassCamera(true);
      setOverrideBypassBrowser(true);
      setOverrideBypassDevice(false);
      setOverrideReasonInput('Dispensasi teknis pengawas');
    }
    setShowOverrideModal(true);
  };

  const handleSaveProctorOverride = async (enabled = true) => {
    const ids = overrideParticipantIds();
    if (ids.length === 0) {
      cbtDialog.alert({
        title: 'Perhatian',
        message: 'Pilih minimal 1 peserta untuk dispensasi.',
        variant: 'warning',
      });
      return;
    }
    setIsSavingOverride(true);
    try {
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/participants/proctor-override`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          participantIds: ids,
          bypassCamera: overrideBypassCamera(),
          bypassBrowser: overrideBypassBrowser(),
          bypassDevice: overrideBypassDevice(),
          enabled,
          reason: overrideReasonInput().trim() || undefined,
        }),
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Gagal menyimpan dispensasi.');
      cbtDialog.alert({
        title: 'Dispensasi Disimpan',
        message: resJson.message || 'Status dispensasi proctor peserta berhasil diperbarui!',
        variant: 'success',
      });
      setShowOverrideModal(false);
      fetchRoomData();
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Gagal Memperbarui Dispensasi',
        message: err instanceof Error ? err.message : 'Gagal memperbarui dispensasi.',
        variant: 'danger',
      });
    } finally {
      setIsSavingOverride(false);
    }
  };

  const handleOpenSecurityModal = () => {
    const cur = data()?.schedule?.proctorSettings;
    if (cur) {
      setSecAllowedBrowsers(
        cur.allowedBrowsers && cur.allowedBrowsers.length > 0
          ? cur.allowedBrowsers
          : ['CHROME', 'EDGE', 'FIREFOX', 'SAFARI'],
      );
      setSecBlockMobile(Boolean(cur.blockMobile));
      setSecMaxCheatViolations(cur.maxCheatViolations ?? data()?.schedule?.maxCheatViolations ?? 3);
      setSecRequireFullscreen(cur.requireFullscreen !== false);
      setSecDisableRightClick(cur.disableRightClick !== false);
      setSecPreventAppSwitch(cur.preventAppSwitch !== false);
      setSecPreventScreenCapture(cur.preventScreenCapture !== false);
      setSecRequireCamera(Boolean(cur.requireCamera));
      setSecForceLightMode(cur.forceLightMode !== false);
      setSecAutoFreezeIdleTimer(cur.autoFreezeIdleTimer !== false);
      setSecIdleThresholdSeconds(cur.idleThresholdSeconds ?? 120);
    } else {
      setSecAllowedBrowsers(['CHROME', 'EDGE', 'FIREFOX', 'SAFARI']);
      setSecBlockMobile(false);
      setSecMaxCheatViolations(data()?.schedule?.maxCheatViolations ?? 3);
      setSecRequireFullscreen(true);
      setSecDisableRightClick(true);
      setSecPreventAppSwitch(true);
      setSecPreventScreenCapture(true);
      setSecRequireCamera(false);
      setSecForceLightMode(true);
      setSecAutoFreezeIdleTimer(true);
      setSecIdleThresholdSeconds(120);
    }
    setShowSecurityModal(true);
  };

  const handleToggleBrowser = (browserCode: string) => {
    const list = [...secAllowedBrowsers()];
    const idx = list.indexOf(browserCode);
    if (idx > -1) {
      if (list.length > 1) {
        list.splice(idx, 1);
      }
    } else {
      list.push(browserCode);
    }
    setSecAllowedBrowsers(list);
  };

  const handleSetBrowserPreset = (preset: 'all' | 'standard' | 'seb_only') => {
    if (preset === 'all') {
      setSecAllowedBrowsers(['CHROME', 'EDGE', 'FIREFOX', 'SAFARI', 'SEB']);
    } else if (preset === 'standard') {
      setSecAllowedBrowsers(['CHROME', 'EDGE', 'FIREFOX', 'SAFARI']);
    } else if (preset === 'seb_only') {
      setSecAllowedBrowsers(['SEB']);
    }
  };

  const handleSaveSecuritySettings = async () => {
    setIsSavingSecurity(true);
    try {
      const payload = {
        proctorSettings: {
          allowedBrowsers: secAllowedBrowsers(),
          blockMobile: secBlockMobile(),
          maxCheatViolations: Number(secMaxCheatViolations()),
          requireFullscreen: secRequireFullscreen(),
          disableRightClick: secDisableRightClick(),
          preventAppSwitch: secPreventAppSwitch(),
          preventScreenCapture: secPreventScreenCapture(),
          requireCamera: secRequireCamera(),
          forceLightMode: secForceLightMode(),
          autoFreezeIdleTimer: secAutoFreezeIdleTimer(),
          idleThresholdSeconds: Number(secIdleThresholdSeconds()) || 120,
        },
      };

      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/settings`, {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Gagal menyimpan pengaturan batasan proctor.');

      setShowSecurityModal(false);
      await fetchRoomData();
      cbtDialog.alert({
        title: 'Batasan Proctor Diterapkan',
        message: 'Pengaturan batasan proctor & browser berhasil diperbarui dan diterapkan ke seluruh peserta!',
        variant: 'success',
      });
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Terjadi Kesalahan',
        message: err instanceof Error ? err.message : 'Terjadi kesalahan sistem.',
        variant: 'danger',
      });
    } finally {
      setIsSavingSecurity(false);
    }
  };

  // Handler Jeda Peserta Idle / Terputus Koneksi (Bekukan Timer)
  const handlePauseIdleParticipants = () => {
    const idleCount = data()?.statistics.idle || 0;
    const promptMsg =
      idleCount > 0
        ? `Jeda ujian dan bekukan sisa durasi timer untuk ${idleCount} peserta yang terdeteksi idle / terputus koneksi?`
        : 'Deteksi & jeda timer seluruh peserta yang idle / terputus koneksi lebih dari 120 detik?';

    cbtDialog.confirm({
      title: 'Bekukan Timer Peserta Idle',
      message: promptMsg,
      submessage: 'Timer ujian peserta yang dibekukan tidak akan berkurang hingga pengawas melanjutkan kembali.',
      variant: 'warning',
      confirmText: 'Jeda & Bekukan Timer',
      onConfirm: async () => {
        setIsSubmittingAction(true);
        try {
          const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor/pause-idle`, {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              idleThresholdSeconds: 120,
              reason: 'Ujian dijeda oleh Pengawas karena kendala koneksi/hardware (Timer Dibekukan)',
            }),
          });

          const resJson = await res.json();
          if (!res.ok) throw new Error(resJson.error || 'Gagal menjeda peserta idle.');

          cbtDialog.alert({
            title: 'Timer Dibekukan',
            message: resJson.message || `Berhasil membekukan timer untuk ${resJson.pausedCount ?? 0} peserta.`,
            variant: 'success',
          });
          await fetchRoomData();
        } catch (err: unknown) {
          cbtDialog.alert({
            title: 'Gagal Menjeda Peserta',
            message: err instanceof Error ? err.message : 'Gagal menjeda peserta idle.',
            variant: 'danger',
          });
        } finally {
          setIsSubmittingAction(false);
        }
      },
    });
  };

  // Real-time countdown clock
  const [nowTime, setNowTime] = createSignal(Date.now());
  const [emergencyPasscode, setEmergencyPasscode] = createSignal('');
  const [isJoiningWithPasscode, setIsJoiningWithPasscode] = createSignal(false);

  const handleJoinWithPasscode = async (e: Event) => {
    e.preventDefault();
    if (!emergencyPasscode().trim()) return;
    setIsJoiningWithPasscode(true);
    try {
      const res = await fetch(`${API_URL}/cbt/schedules/join-proctor`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          passcode: emergencyPasscode().trim(),
          scheduleId: Number(scheduleId),
        }),
      });
      const resJson = await res.json();
      if (!res.ok) {
        throw new Error(resJson.error || 'Passcode salah atau sesi tidak ditemukan.');
      }
      setError('');
      setEmergencyPasscode('');
      await fetchRoomData();
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Akses Gagal',
        message: err instanceof Error ? err.message : 'Gagal mengakses ruangan dengan passcode.',
        variant: 'danger',
      });
    } finally {
      setIsJoiningWithPasscode(false);
    }
  };

  let pollTimer: number | undefined;
  let secondTickTimer: number | undefined;

  const fetchRoomData = async () => {
    try {
      const res = await cbtFetch(`/cbt/schedules/${scheduleId}/proctor`);

      let resJson: Record<string, unknown> | null = null;
      try {
        resJson = (await res.json()) as Record<string, unknown>;
      } catch {
        // non-json
      }

      if (!res.ok) {
        throw new Error((resJson?.error as string) || `Gagal mengambil data pengawasan ujian (${res.status}).`);
      }

      const payload = resJson?.data as unknown as ProctorData;
      setData(payload);
      if (payload?.participants) {
        handleViolationScan(payload.participants);
        const availableIds = new Set(payload.participants.map((participant) => participant.participantId));
        setSelectedParticipantIds((prev) => prev.filter((id) => availableIds.has(id)));
      }
      setError('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan sistem.');
    } finally {
      setLoading(false);
    }
  };

  // ==================== ALARM PELANGGARAN: DETEKSI & SUARA ====================
  const ensureAlarmAudioContext = (): AudioContext | null => {
    if (alarmAudioContext) return alarmAudioContext;
    const Ctor =
      typeof window !== 'undefined'
        ? window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;
    if (!Ctor) return null;
    try {
      alarmAudioContext = new Ctor();
    } catch {
      alarmAudioContext = null;
    }
    return alarmAudioContext;
  };

  /** Beep dua nada singkat, maksimal 3 kali tiap 10 detik. */
  const playViolationBeep = () => {
    if (!alarmEnabled()) return;
    const ctx = ensureAlarmAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') void ctx.resume();

    const now = Date.now();
    if (now - beepWindowStart > 10_000) {
      beepWindowStart = now;
      beepWindowCount = 0;
    }
    if (beepWindowCount >= 3 || now - lastBeepAt < 800) return;
    beepWindowCount += 1;
    lastBeepAt = now;

    const tones = [
      { frequency: 880, offset: 0 },
      { frequency: 660, offset: 0.22 },
    ];
    for (const tone of tones) {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = tone.frequency;
      const startAt = ctx.currentTime + tone.offset;
      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.exponentialRampToValueAtTime(0.12, startAt + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.18);
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start(startAt);
      oscillator.stop(startAt + 0.2);
    }
  };

  const handleViolationScan = (participants: ProctorData['participants']) => {
    if (!violationBaselineReady) {
      violationBaseline = collectViolationBaseline(participants);
      violationBaselineReady = true;
      return;
    }
    const { alerts, baseline } = scanViolationAlerts(participants, violationBaseline);
    violationBaseline = baseline;
    if (alerts.length === 0) return;

    // Satu bunyi per batch poll, bukan per peserta.
    playViolationBeep();

    setViolationAlerts((prev) => {
      const known = new Set(prev.map((alert) => alert.id));
      const fresh = alerts.filter((alert) => !known.has(alert.id));
      if (fresh.length === 0) return prev;
      return [...fresh, ...prev].slice(0, MAX_PROCTOR_ALERTS);
    });
  };

  const acknowledgeViolationAlert = (alertId: string) => {
    setViolationAlerts((prev) => prev.filter((alert) => alert.id !== alertId));
  };

  const acknowledgeAllViolationAlerts = () => setViolationAlerts([]);

  const focusViolationAlert = (alert: CbtProctorViolationAlert) => {
    // Fokus ke peserta: tampilkan filter Perlu Pengawasan + cari nomor peserta.
    setStatusFilter('ATTENTION');
    setSearchQuery(alert.nomorPeserta);
  };

  const toggleAlarm = () => {
    const next = !alarmEnabled();
    setAlarmEnabled(next);
    if (next) {
      // Gesture pengguna: aman membuat/melanjutkan AudioContext.
      const ctx = ensureAlarmAudioContext();
      if (ctx?.state === 'suspended') void ctx.resume();
    }
  };

  const testAlarm = () => {
    if (!alarmEnabled()) return;
    const ctx = ensureAlarmAudioContext();
    if (ctx?.state === 'suspended') void ctx.resume();
    if (ctx) {
      // Uji tetap berbunyi walau batas 3×/10 dtk tercapai.
      beepWindowStart = Date.now();
      beepWindowCount = 0;
      lastBeepAt = 0;
    }
    playViolationBeep();
  };

  // Judul tab: tandai jumlah alarm yang belum diakui.
  createEffect(() => {
    if (typeof document === 'undefined') return;
    if (originalDocumentTitle === null) originalDocumentTitle = document.title;
    const pending = violationAlerts().length;
    document.title = pending > 0 ? `(${pending}) ${originalDocumentTitle}` : originalDocumentTitle;
  });

  // Preferensi alarm (default mati) disimpan lokal.
  onMount(() => {
    try {
      setAlarmEnabled(window.localStorage.getItem('cbt_proctor_alarm_enabled') === '1');
    } catch {
      // localStorage tidak tersedia; biarkan default mati.
    }
  });
  createEffect(() => {
    try {
      window.localStorage.setItem('cbt_proctor_alarm_enabled', alarmEnabled() ? '1' : '0');
    } catch {
      // abaikan
    }
  });

  onMount(() => {
    fetchRoomData();

    // Detik realtime countdown
    secondTickTimer = window.setInterval(() => {
      setNowTime(Date.now());
    }, 1000);

    // Auto-refresh interval setiap 6 detik (dijeda saat menu aksi peserta terbuka)
    pollTimer = window.setInterval(() => {
      if (autoRefresh() && !isParticipantMenuOpen()) {
        fetchRoomData();
      }
    }, 6000);

    const handleOutsideClick = () => {
      setIsActionsDropdownOpen(false);
    };
    window.addEventListener('click', handleOutsideClick);
    onCleanup(() => {
      window.removeEventListener('click', handleOutsideClick);
    });
  });

  onCleanup(() => {
    if (pollTimer) clearInterval(pollTimer);
    if (secondTickTimer) clearInterval(secondTickTimer);
    if (originalDocumentTitle !== null && typeof document !== 'undefined') {
      document.title = originalDocumentTitle;
    }
    if (alarmAudioContext) {
      void alarmAudioContext.close().catch(() => undefined);
      alarmAudioContext = null;
    }
  });

  // Handler Buka Kunci Peserta
  const handleUnlock = (attemptId: number, nama: string) => {
    cbtDialog.confirm({
      title: 'Buka Kunci Layar Peserta',
      message: `Buka kunci layar untuk peserta ${nama}? Peserta akan dapat melanjutkan pengerjaan ujian.`,
      variant: 'primary',
      confirmText: 'Buka Kunci',
      onConfirm: async () => {
        setIsSubmittingAction(true);
        try {
          const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor/unlock`, {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ attemptId, reason: 'Pengawas verifikasi situasi ruang' }),
          });

          const resJson = await res.json();
          if (!res.ok) throw new Error(resJson.error || 'Gagal membuka kunci.');

          await fetchRoomData();
        } catch (err: unknown) {
          cbtDialog.alert({
            title: 'Gagal Membuka Kunci',
            message: err instanceof Error ? err.message : 'Gagal membuka kunci.',
            variant: 'danger',
          });
        } finally {
          setIsSubmittingAction(false);
        }
      },
    });
  };

  // Handler Tambah Waktu
  const handleAddExtraTime = async () => {
    const bulkIds = bulkExtraTimeAttemptIds();
    if (bulkIds.length > 0) {
      await runBulkAction('EXTRA_TIME', {
        attemptIds: bulkIds,
        extraMinutes: extraMinutes(),
        reason: extraTimeReason() || undefined,
      });
      return;
    }

    setIsSubmittingAction(true);
    try {
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor/extra-time`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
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
      cbtDialog.alert({
        title: 'Gagal Menambah Waktu',
        message: err instanceof Error ? err.message : 'Gagal menambah waktu.',
        variant: 'danger',
      });
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Handler Kumpulkan Paksa
  const handleForceSubmit = (attemptId: number, nama: string) => {
    cbtDialog.confirm({
      title: 'Kumpulkan Paksa Ujian',
      message: `PERINGATAN: Kumpulkan paksa ujian untuk ${nama}? Berkas jawaban akan langsung dikunci dan dinilai.`,
      submessage: 'Peserta tidak akan dapat mengubah respon jawabannya kembali.',
      variant: 'danger',
      confirmText: 'Kumpulkan Paksa',
      onConfirm: async () => {
        setIsSubmittingAction(true);
        try {
          const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor/force-submit`, {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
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
          cbtDialog.alert({
            title: 'Gagal Force Submit',
            message: err instanceof Error ? err.message : 'Gagal force submit.',
            variant: 'danger',
          });
        } finally {
          setIsSubmittingAction(false);
        }
      },
    });
  };

  // Handler Lanjutkan Peserta Setelah Submit Tidak Sengaja
  const handleResumeSubmitted = (attempt: NonNullable<ProctorParticipant['attempt']>, nama: string) => {
    const remainingSeconds = attempt.remainingAtSubmitSeconds ?? 0;
    const minutes = Math.floor(remainingSeconds / 60);
    const seconds = remainingSeconds % 60;
    const submittedLabel = attempt.submittedAt
      ? new Date(attempt.submittedAt).toLocaleString('id-ID', {
          timeZone: 'Asia/Makassar',
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '-';

    cbtDialog.confirm({
      title: 'Lanjutkan Peserta Setelah Submit',
      message: `Peserta ${nama} submit pada ${submittedLabel} WITA. Sisa waktu saat submit: ${minutes} menit ${seconds} detik. Lanjutkan pengerjaan dengan sisa waktu tersebut? Seluruh jawaban yang sudah tersimpan tidak akan dihapus.`,
      submessage:
        'Timer peserta akan kembali berjalan dari sisa waktu terakhir. Minta peserta memuat ulang halaman ujian setelah dilanjutkan.',
      variant: 'warning',
      confirmText: 'Lanjutkan Pekerjaan',
      onConfirm: async () => {
        setIsSubmittingAction(true);
        try {
          const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor/resume-submitted`, {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ attemptId: attempt.id, reason: 'Submit tidak sengaja' }),
          });

          let resJson: Record<string, unknown> | null = null;
          try {
            resJson = (await res.json()) as Record<string, unknown>;
          } catch {
            // non-json
          }
          if (!res.ok) throw new Error((resJson?.error as string) || 'Gagal melanjutkan peserta.');

          cbtDialog.alert({
            title: 'Peserta Dilanjutkan',
            message:
              (resJson?.message as string) ||
              `Peserta ${nama} dapat melanjutkan dengan sisa waktu terakhir. Minta peserta memuat ulang halaman ujian.`,
            variant: 'success',
          });
          await fetchRoomData();
        } catch (err: unknown) {
          cbtDialog.alert({
            title: 'Gagal Melanjutkan Peserta',
            message: err instanceof Error ? err.message : 'Gagal melanjutkan peserta.',
            variant: 'danger',
          });
        } finally {
          setIsSubmittingAction(false);
        }
      },
    });
  };

  // Handler Reset Sesi (Ganti native browser prompt dengan pop-up modal estetik)
  const handleResetAttempt = (attemptId: number, nama: string) => {
    cbtDialog.prompt({
      title: 'Reset Sesi Ujian Peserta',
      message: `Masukkan alasan me-reset sesi ujian ${nama}. Peserta akan mengulang dari awal dan seluruh respon jawaban sebelumnya akan dibersihkan.`,
      inputLabel: 'Alasan me-reset sesi ujian:',
      inputPlaceholder: 'Contoh: Kendala teknis laptop mati / izin pengawas...',
      inputType: 'textarea',
      variant: 'warning',
      confirmText: 'Reset Sesi Ujian',
      onConfirm: async (reason) => {
        if (!reason || reason.trim().length < 3) {
          cbtDialog.alert({
            title: 'Alasan Tidak Valid',
            message: 'Alasan reset sesi ujian wajib diisi minimal 3 karakter.',
            variant: 'warning',
          });
          return;
        }

        setIsSubmittingAction(true);
        try {
          const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor/reset-attempt`, {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ attemptId, reason: reason.trim() }),
          });

          let resJson: Record<string, unknown> | null = null;
          try {
            resJson = (await res.json()) as Record<string, unknown>;
          } catch {
            // non-json
          }
          if (!res.ok) throw new Error((resJson?.error as string) || 'Gagal me-reset sesi.');

          cbtDialog.alert({
            title: 'Sesi Berhasil Direset',
            message: `Sesi ujian untuk ${nama} berhasil direset. Peserta dapat login dan mulai mengerjakan ulang dari awal.`,
            variant: 'success',
          });
          await fetchRoomData();
        } catch (err: unknown) {
          cbtDialog.alert({
            title: 'Gagal Me-reset Sesi',
            message: err instanceof Error ? err.message : 'Gagal me-reset sesi.',
            variant: 'danger',
          });
        } finally {
          setIsSubmittingAction(false);
        }
      },
    });
  };

  // Handler Izinkan Pindah Perangkat (Reset Device Binding)
  const handleResetDevice = (attemptId: number, nama: string) => {
    cbtDialog.confirm({
      title: 'Izinkan Peserta Pindah Perangkat',
      message: `Konfirmasi Pengawas: Putuskan ikatan perangkat lama untuk ${nama}? Perangkat sebelumnya akan otomatis tertendang dan peserta dapat masuk kembali dari 1 perangkat baru.`,
      variant: 'warning',
      confirmText: 'Izinkan Pindah Perangkat',
      onConfirm: async () => {
        setIsSubmittingAction(true);
        try {
          const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor/reset-device`, {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ attemptId, reason: 'Izin pindah perangkat oleh pengawas ruang' }),
          });

          let resJson: Record<string, unknown> | null = null;
          try {
            resJson = (await res.json()) as Record<string, unknown>;
          } catch {
            // non-json
          }
          if (!res.ok) throw new Error((resJson?.error as string) || 'Gagal mengizinkan pindah perangkat.');

          cbtDialog.alert({
            title: 'Izin Pindah Perangkat Aktif',
            message:
              (resJson?.message as string) ||
              `Perangkat lama ${nama} telah diputus. Peserta dapat login kembali dari perangkat baru.`,
            variant: 'success',
          });
          await fetchRoomData();
        } catch (err: unknown) {
          cbtDialog.alert({
            title: 'Gagal Pindah Perangkat',
            message: err instanceof Error ? err.message : 'Gagal mengizinkan pindah perangkat.',
            variant: 'danger',
          });
        } finally {
          setIsSubmittingAction(false);
        }
      },
    });
  };

  // Handler Buka Modal Cheat Logs
  const handleViewCheatLogs = async (attemptId: number) => {
    setActiveCheatAttemptId(attemptId);
    setLoadingLogs(true);
    try {
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor/attempts/${attemptId}/cheat-logs`, {
        credentials: 'include',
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
    // Jika timer attempt dijeda/dibekukan oleh pengawas, pertahankan remainingSeconds statis/dibekukan
    if (att.isPaused) {
      return att.remainingSeconds ?? 0;
    }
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
      cbtDialog.alert({
        title: 'Token Tidak Valid',
        message: 'Token manual harus terdiri dari 4 sampai 10 karakter.',
        variant: 'warning',
      });
      return;
    }

    setIsSubmittingAction(true);
    try {
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor/regenerate-token`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ customToken }),
      });

      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Gagal memperbarui token ruangan.');

      cbtDialog.alert({
        title: 'Token Berhasil Diperbarui',
        message: resJson.message || 'Token ruangan berhasil diperbarui!',
        variant: 'success',
      });
      setShowTokenModal(false);
      setManualTokenInput('');
      await fetchRoomData();
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Gagal Memperbarui Token',
        message: err instanceof Error ? err.message : 'Gagal memperbarui token ruangan.',
        variant: 'danger',
      });
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Handler Jeda Ujian (Per Peserta atau Serentak)
  const handlePauseExam = (attemptId?: number, nama?: string) => {
    const promptMsg = attemptId
      ? `Jeda ujian untuk ${nama}? Layar peserta akan dikunci sementara.`
      : 'PERINGATAN: Jeda ujian SERENTAK untuk seluruh peserta aktif? Layar seluruh peserta akan dikunci sementara.';

    cbtDialog.confirm({
      title: attemptId ? 'Jeda Ujian Peserta' : 'Jeda Ujian Serentak',
      message: promptMsg,
      variant: 'warning',
      confirmText: 'Jeda Ujian',
      onConfirm: async () => {
        setIsSubmittingAction(true);
        try {
          const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor/pause`, {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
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
          cbtDialog.alert({
            title: 'Gagal Menjeda Ujian',
            message: err instanceof Error ? err.message : 'Gagal menjeda ujian.',
            variant: 'danger',
          });
        } finally {
          setIsSubmittingAction(false);
        }
      },
    });
  };

  // Handler Lanjutkan Ujian (Per Peserta atau Serentak)
  const handleResumeExam = (attemptId?: number, nama?: string) => {
    const promptMsg = attemptId
      ? `Lanjutkan ujian untuk ${nama}? Peserta akan dapat kembali mengerjakan.`
      : 'Lanjutkan kembali ujian SERENTAK untuk seluruh peserta yang terkunci / terjeda?';

    cbtDialog.confirm({
      title: attemptId ? 'Lanjutkan Ujian Peserta' : 'Lanjutkan Ujian Serentak',
      message: promptMsg,
      variant: 'primary',
      confirmText: 'Lanjutkan Ujian',
      onConfirm: async () => {
        setIsSubmittingAction(true);
        try {
          const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor/resume`, {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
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
          cbtDialog.alert({
            title: 'Gagal Melanjutkan Ujian',
            message: err instanceof Error ? err.message : 'Gagal melanjutkan ujian.',
            variant: 'danger',
          });
        } finally {
          setIsSubmittingAction(false);
        }
      },
    });
  };

  // Handler Kumpulkan Serentak
  const handleForceSubmitAll = () => {
    cbtDialog.confirm({
      title: 'Kumpulkan Ujian Serentak',
      message:
        'PERHATIAN KRITIS: Apakah Anda yakin ingin mengumpulkan & mengakhiri ujian SERENTAK untuk SELURUH peserta yang masih aktif? Jawaban akan langsung dikunci dan dinilai.',
      variant: 'danger',
      confirmText: 'Kumpulkan Seluruh Peserta',
      onConfirm: async () => {
        setIsSubmittingAction(true);
        try {
          const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor/force-submit`, {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              reason: 'Ujian serentak diakhiri oleh Pengawas ruang',
            }),
          });

          const resJson = await res.json();
          if (!res.ok) throw new Error(resJson.error || 'Gagal mengakhiri ujian serentak.');

          cbtDialog.alert({
            title: 'Ujian Berhasil Dikumpulkan',
            message: resJson.message || 'Seluruh ujian aktif berhasil dikumpulkan.',
            variant: 'success',
          });
          await fetchRoomData();
        } catch (err: unknown) {
          cbtDialog.alert({
            title: 'Gagal Mengakhiri Ujian',
            message: err instanceof Error ? err.message : 'Gagal mengakhiri ujian serentak',
            variant: 'danger',
          });
        } finally {
          setIsSubmittingAction(false);
        }
      },
    });
  };

  // Handler Tambah Peserta
  const handleAddParticipant = async (e: Event) => {
    e.preventDefault();
    const nomor = newNomorPeserta().trim();
    const nama = newNamaPeserta().trim();
    if (!nomor || !nama) {
      cbtDialog.alert({
        title: 'Data Belum Lengkap',
        message: 'NIM / Nomor peserta dan nama lengkap wajib diisi.',
        variant: 'warning',
      });
      return;
    }

    setIsSubmittingAction(true);
    try {
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor/participants`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          nomorPeserta: nomor,
          namaLengkap: nama,
          participantType: newTipePeserta(),
          email: newEmail().trim() || undefined,
          instansiAtauProdi: newProdi().trim() || undefined,
          mahasiswaId: newMahasiswaId() || undefined,
        }),
      });

      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Gagal menambahkan peserta.');

      cbtDialog.alert({
        title: 'Peserta Berhasil Didaftarkan',
        message: resJson.message || 'Peserta berhasil didaftarkan ke sesi ujian.',
        variant: 'success',
      });
      setShowAddParticipantModal(false);
      setNewNomorPeserta('');
      setNewNamaPeserta('');
      setNewEmail('');
      setNewProdi('');
      setNewMahasiswaId(null);
      setStudentCandidates([]);
      await fetchRoomData();
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Gagal Mendaftarkan Peserta',
        message: err instanceof Error ? err.message : 'Gagal mendaftarkan peserta',
        variant: 'danger',
      });
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Handler Tambah Peserta Secara Massal (Paste CSV/NIM atau Impor Kelas Kuliah)
  const handleAddBulkParticipants = async (sourceType: 'RAW_TEXT' | 'KELAS_KULIAH') => {
    if (sourceType === 'RAW_TEXT' && !bulkRawText().trim()) {
      cbtDialog.alert({
        title: 'Daftar Masih Kosong',
        message: 'Masukkan atau tempel daftar NIM / peserta terlebih dahulu.',
        variant: 'warning',
      });
      return;
    }

    setIsSubmittingAction(true);
    try {
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor/participants/bulk`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sourceType,
          rawText: sourceType === 'RAW_TEXT' ? bulkRawText().trim() : undefined,
        }),
      });

      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Gagal menambahkan peserta secara massal.');

      cbtDialog.alert({
        title: 'Peserta Massal Didaftarkan',
        message: resJson.message || 'Peserta massal berhasil didaftarkan ke sesi ujian.',
        variant: 'success',
      });
      setShowAddParticipantModal(false);
      setBulkRawText('');
      await fetchRoomData();
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Gagal Mendaftarkan Peserta Massal',
        message: err instanceof Error ? err.message : 'Gagal memproses pendaftaran peserta massal',
        variant: 'danger',
      });
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Handler Keluarkan Peserta
  const handleRemoveParticipant = (participantId: number, nama: string) => {
    cbtDialog.confirm({
      title: 'Keluarkan Peserta',
      message: `Keluarkan peserta ${nama} dari jadwal sesi ujian ini? Seluruh data pengerjaan peserta ini akan dihapus. Peserta tidak akan melihat sesi ini di portal CBT dan tidak bisa masuk memakai token ruang ini sampai ditambahkan kembali.`,
      variant: 'danger',
      confirmText: 'Ya, Keluarkan',
      onConfirm: async () => {
        setIsSubmittingAction(true);
        try {
          const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor/participants/${participantId}`, {
            method: 'DELETE',
            credentials: 'include',
          });

          const resJson = await res.json();
          if (!res.ok) throw new Error(resJson.error || 'Gagal mengeluarkan peserta.');

          cbtDialog.alert({
            title: 'Peserta Dikeluarkan',
            message: resJson.message || 'Peserta berhasil dikeluarkan.',
            variant: 'success',
          });
          await fetchRoomData();
        } catch (err: unknown) {
          cbtDialog.alert({
            title: 'Gagal Mengeluarkan Peserta',
            message: err instanceof Error ? err.message : 'Gagal mengeluarkan peserta',
            variant: 'danger',
          });
        } finally {
          setIsSubmittingAction(false);
        }
      },
    });
  };

  // Buka Sesi atau Tutup & Kumpulkan Sesi Ujian oleh Pengawas
  const handleToggleScheduleStatus = (targetStatus: 'BERLANGSUNG' | 'SELESAI') => {
    const actionText =
      targetStatus === 'BERLANGSUNG'
        ? 'Membuka Sesi Ujian (peserta dapat langsung login & mulai pengerjaan)'
        : 'Menutup sesi dan mengumpulkan seluruh peserta aktif';
    const sName = data()?.schedule.namaSesi || 'Sesi Ujian';
    const activeCount = (data()?.statistics.inProgress || 0) + (data()?.statistics.locked || 0);

    cbtDialog.confirm({
      title: targetStatus === 'BERLANGSUNG' ? 'Buka Sesi Ujian' : 'Tutup & Kumpulkan Sesi',
      message:
        targetStatus === 'BERLANGSUNG'
          ? `Konfirmasi Pengawas: Apakah Anda yakin ingin ${actionText} untuk "${sName}" sekarang?`
          : `Sesi "${sName}" akan ditutup permanen. ${activeCount} peserta yang masih mengerjakan/terkunci akan dikumpulkan otomatis beserta seluruh progres jawaban yang tersimpan.`,
      variant: targetStatus === 'BERLANGSUNG' ? 'primary' : 'danger',
      confirmText: targetStatus === 'BERLANGSUNG' ? 'Buka Sesi' : 'Tutup & Kumpulkan',
      onConfirm: async () => {
        setIsSubmittingAction(true);
        try {
          const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}`, {
            method: 'PUT',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ statusSesi: targetStatus }),
          });
          const resJson = await res.json();
          if (!res.ok) throw new Error(resJson.error || 'Gagal mengubah status sesi ujian.');
          cbtDialog.alert({
            title: targetStatus === 'BERLANGSUNG' ? 'Sesi Dibuka' : 'Sesi Ditutup',
            message: resJson.message || `Status sesi ujian berhasil diubah menjadi ${targetStatus}!`,
            variant: 'success',
          });
          await fetchRoomData();
        } catch (err: unknown) {
          cbtDialog.alert({
            title: 'Gagal Mengubah Status Sesi',
            message: err instanceof Error ? err.message : 'Gagal mengubah status sesi ujian.',
            variant: 'danger',
          });
        } finally {
          setIsSubmittingAction(false);
        }
      },
    });
  };

  const handleGeneratePins = () => {
    cbtDialog.confirm({
      title: 'Generate PIN Peserta Non-SIMAK',
      message:
        'Generate PIN acak otomatis untuk semua peserta Non-SIMAK yang belum memiliki PIN? PIN akan dibuat dengan format acak 6 karakter.',
      variant: 'primary',
      confirmText: 'Generate PIN',
      onConfirm: async () => {
        setIsSubmittingAction(true);
        try {
          const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/participants/generate-pins`, {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ target: 'NON_SIMAK', overwriteExisting: false }),
          });
          const resJson = await res.json();
          if (!res.ok) throw new Error(resJson.error || 'Gagal men-generate PIN.');

          cbtDialog.alert({
            title: 'PIN Berhasil Digenerate',
            message: resJson.message || 'PIN berhasil digenerate.',
            variant: 'success',
          });
          await fetchRoomData();
        } catch (err: unknown) {
          cbtDialog.alert({
            title: 'Gagal Generate PIN',
            message: err instanceof Error ? err.message : 'Gagal men-generate PIN',
            variant: 'danger',
          });
        } finally {
          setIsSubmittingAction(false);
        }
      },
    });
  };

  const handleDownloadPinsCsv = async () => {
    try {
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/participants/export-pins`, {
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Gagal mengunduh CSV PIN.');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `daftar-pin-cbt-sesi-${scheduleId}.csv`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Gagal Mengunduh File',
        message: err instanceof Error ? err.message : 'Gagal mengunduh CSV PIN',
        variant: 'danger',
      });
    }
  };

  // Filter Peserta
  const filteredParticipants = () => {
    const d = data();
    if (!d) return [];

    return d.participants.filter((p) => {
      // Filter paket soal (paket efektif: snapshot attempt > pemetaan > utama)
      if (packageFilter() !== 'ALL') {
        const effectiveExamId = p.attempt?.examId ?? p.examId ?? d.schedule.examId;
        if (effectiveExamId !== packageFilter()) return false;
      }

      // Filter status
      const attStatus = p.attempt ? p.attempt.status : 'NOT_STARTED';
      if (statusFilter() !== 'ALL') {
        if (statusFilter() === 'NOT_STARTED' && p.attempt !== null) return false;
        if (statusFilter() === 'IDLE' && !p.attempt?.isIdle) return false;
        if (statusFilter() === 'PAUSED' && !p.attempt?.isPaused) return false;
        if (statusFilter() === 'ATTENTION' && !participantNeedsAttention(p.participantId)) return false;
        if (
          statusFilter() !== 'NOT_STARTED' &&
          statusFilter() !== 'IDLE' &&
          statusFilter() !== 'PAUSED' &&
          statusFilter() !== 'ATTENTION' &&
          attStatus !== statusFilter()
        )
          return false;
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

  // ==================== PESERTA YANG PERLU PENGAWASAN ====================
  /**
   * Peta participantId → tingkat keparahan. Dipakai filter "Perlu Pengawasan"
   * serta penanda border merah pada tabel & kartu kamera.
   */
  const attentionSeverityByParticipant = createMemo(() => {
    const map = new Map<number, CbtProctorAlertSeverity>();
    const d = data();
    if (!d) return map;
    const maxCheat = d.schedule.maxCheatViolations || 3;
    for (const participant of d.participants) {
      const assessment = assessProctorAttention(participant.attempt, maxCheat);
      if (assessment.severity) map.set(participant.participantId, assessment.severity);
    }
    return map;
  });

  const attentionCount = createMemo(() => attentionSeverityByParticipant().size);

  const participantNeedsAttention = (participantId: number) => attentionSeverityByParticipant().has(participantId);

  // ==================== AKSI MASSAL PESERTA ====================
  const BULK_ACTION_LABEL: Record<BulkParticipantAction, string> = {
    UNLOCK: 'Buka Kunci',
    RESUME: 'Lanjutkan Ujian',
    PAUSE: 'Jeda Ujian',
    FORCE_SUBMIT: 'Kumpulkan Paksa',
    EXTRA_TIME: 'Tambah Waktu',
    RESET_DEVICE: 'Pindah Perangkat',
    RESET_ATTEMPT: 'Reset Sesi',
    RESUME_SUBMITTED: 'Lanjutkan Pekerjaan',
    REMOVE_PARTICIPANT: 'Keluarkan Peserta',
  };

  const selectedParticipants = createMemo(() =>
    (data()?.participants || []).filter((p) => selectedParticipantIds().includes(p.participantId)),
  );

  const isParticipantSelected = (participantId: number) => selectedParticipantIds().includes(participantId);

  const toggleParticipantSelection = (participantId: number) => {
    setSelectedParticipantIds((prev) =>
      prev.includes(participantId) ? prev.filter((id) => id !== participantId) : [...prev, participantId],
    );
  };

  const clearParticipantSelection = () => setSelectedParticipantIds([]);

  // ==================== PAKET SOAL SESI (MULTI-PAKET) ====================
  const schedulePackages = () => data()?.packages || [];
  const [assigningPackage, setAssigningPackage] = createSignal(false);

  const packageLabel = (p: ProctorParticipant) => p.examLabel || 'Utama';
  const hasAttemptStarted = (p: ProctorParticipant) => Boolean(p.attempt);
  const isExamSelectDisabled = (p: ProctorParticipant) =>
    assigningPackage() ||
    Boolean(p.attempt && ['IN_PROGRESS', 'LOCKED', 'SUBMITTED', 'GRADED'].includes(p.attempt.status));

  const assignPackageToParticipants = async (participantIds: number[], examId: number | null, label: string) => {
    if (participantIds.length === 0) return;
    setAssigningPackage(true);
    try {
      const res = await cbtFetch(`/cbt/schedules/${scheduleId}/participants/assign-exam`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ participantIds, examId }),
      });
      const json = (await res.json()) as { error?: string; updated?: number };
      if (!res.ok) throw new Error(json.error || 'Gagal memetakan paket soal peserta.');
      await fetchRoomData();
      cbtDialog.alert({
        title: 'Paket Soal Diperbarui',
        message: `${json.updated ?? participantIds.length} peserta dipetakan ke paket "${label}".`,
        variant: 'success',
      });
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Gagal Memetakan Paket',
        message: err instanceof Error ? err.message : 'Gagal memetakan paket soal peserta.',
        variant: 'danger',
      });
    } finally {
      setAssigningPackage(false);
    }
  };

  const allFilteredSelected = createMemo(() => {
    const list = filteredParticipants();
    return list.length > 0 && list.every((p) => isParticipantSelected(p.participantId));
  });

  const someFilteredSelected = createMemo(() =>
    filteredParticipants().some((p) => isParticipantSelected(p.participantId)),
  );

  createEffect(() => {
    if (selectAllFilteredRef) {
      selectAllFilteredRef.indeterminate = !allFilteredSelected() && someFilteredSelected();
    }
  });

  const toggleSelectAllFiltered = () => {
    const list = filteredParticipants();
    if (allFilteredSelected()) {
      const visibleIds = new Set(list.map((p) => p.participantId));
      setSelectedParticipantIds((prev) => prev.filter((id) => !visibleIds.has(id)));
      return;
    }
    setSelectedParticipantIds((prev) => Array.from(new Set([...prev, ...list.map((p) => p.participantId)])));
  };

  const isParticipantEligibleFor = (p: ProctorParticipant, action: BulkParticipantAction): boolean => {
    if (action === 'REMOVE_PARTICIPANT') return true;
    const att = p.attempt;
    if (!att) return false;
    switch (action) {
      case 'UNLOCK':
      case 'RESUME':
        return att.status === 'LOCKED';
      case 'PAUSE':
        return att.status === 'IN_PROGRESS';
      case 'FORCE_SUBMIT':
      case 'EXTRA_TIME':
      case 'RESET_DEVICE':
        return att.status === 'IN_PROGRESS' || att.status === 'LOCKED';
      case 'RESET_ATTEMPT':
        return true;
      case 'RESUME_SUBMITTED':
        return (
          att.status === 'SUBMITTED' &&
          data()?.schedule.statusSesi === 'BERLANGSUNG' &&
          (att.remainingAtSubmitSeconds ?? 0) > 0 &&
          !att.isSyncedToTarget
        );
      default:
        return false;
    }
  };

  const eligibleParticipantsFor = (action: BulkParticipantAction) =>
    selectedParticipants().filter((p) => isParticipantEligibleFor(p, action));

  const eligibleSelectedCount = (action: BulkParticipantAction) => eligibleParticipantsFor(action).length;

  const bulkConfirmNames = () => {
    const current = bulkConfirm();
    if (!current) return [];
    return selectedParticipants()
      .filter(
        (p) =>
          (p.attempt && current.attemptIds.includes(p.attempt.id)) || current.participantIds.includes(p.participantId),
      )
      .map((p) => p.namaLengkap);
  };

  const openBulkExtraTime = () => {
    const eligible = eligibleParticipantsFor('EXTRA_TIME');
    if (eligible.length === 0) {
      cbtDialog.alert({
        title: 'Tidak Ada Peserta yang Memenuhi Syarat',
        message: 'Tambah waktu hanya dapat diterapkan pada peserta yang sedang mengerjakan atau terkunci.',
        variant: 'warning',
      });
      return;
    }
    setExtraTimeAttemptId(null);
    setBulkExtraTimeAttemptIds(eligible.map((p) => p.attempt!.id));
    setExtraMinutes(10);
    setExtraTimeReason('');
    setShowExtraTimeModal(true);
  };

  const openBulkConfirm = (action: BulkParticipantAction) => {
    if (action === 'EXTRA_TIME') {
      openBulkExtraTime();
      return;
    }

    const eligible = eligibleParticipantsFor(action);
    if (eligible.length === 0) {
      cbtDialog.alert({
        title: 'Tidak Ada Peserta yang Memenuhi Syarat',
        message: `Tidak ada peserta terpilih yang dapat diproses untuk aksi ${BULK_ACTION_LABEL[action]}.`,
        variant: 'warning',
      });
      return;
    }

    const isRemove = action === 'REMOVE_PARTICIPANT';
    const message =
      action === 'FORCE_SUBMIT'
        ? 'Jawaban peserta akan langsung dikunci dan dinilai. Tindakan ini tidak dapat dibatalkan.'
        : action === 'RESET_ATTEMPT'
          ? 'Seluruh jawaban dan log peserta akan dihapus. Peserta harus memulai ujian dari awal. Peserta yang nilainya sudah GRADED atau tersinkron ke KHS akan ditolak server per peserta.'
          : isRemove
            ? 'Peserta beserta attempt, jawaban, dan log pelanggaran akan dihapus permanen dari sesi ini. Peserta tidak akan melihat sesi ini di portal CBT dan tidak bisa masuk dengan token ruang ini sampai ditambahkan kembali.'
            : action === 'RESET_DEVICE'
              ? 'Ikatan perangkat lama akan dilepas sehingga peserta dapat masuk dari perangkat baru.'
              : action === 'PAUSE'
                ? 'Timer peserta akan dibekukan sampai pengawas melanjutkannya kembali.'
                : action === 'RESUME_SUBMITTED'
                  ? 'Peserta yang sudah mengumpulkan akan dapat melanjutkan dengan sisa waktu saat submit.'
                  : 'Aksi akan diterapkan ke seluruh peserta terpilih yang memenuhi syarat.';

    setBulkReason('');
    setBulkConfirm({
      action,
      attemptIds: isRemove ? [] : eligible.map((p) => p.attempt!.id),
      participantIds: isRemove ? eligible.map((p) => p.participantId) : [],
      title: `${BULK_ACTION_LABEL[action]} ${eligible.length} Peserta?`,
      message,
      danger: action === 'FORCE_SUBMIT' || action === 'RESET_ATTEMPT' || isRemove,
      requireReason: action === 'RESET_ATTEMPT',
    });
  };

  const chunkArray = <T,>(items: T[], size: number): T[][] => {
    const chunks: T[][] = [];
    for (let i = 0; i < items.length; i += size) {
      chunks.push(items.slice(i, i + size));
    }
    return chunks;
  };

  const runBulkAction = async (
    action: BulkParticipantAction,
    payload: { attemptIds?: number[]; participantIds?: number[]; extraMinutes?: number; reason?: string },
  ) => {
    const isRemove = action === 'REMOVE_PARTICIPANT';
    const ids = isRemove ? (payload.participantIds ?? []) : (payload.attemptIds ?? []);
    if (ids.length === 0) return;

    setBulkActionLoading(true);
    setBulkProgress({ done: 0, total: ids.length });
    let succeeded = 0;
    let processed = 0;
    const failed: Array<{ attemptId?: number; participantId?: number; nama: string; error: string }> = [];

    try {
      // Chunk 25 ID per request agar tidak menabrak timeout reverse proxy.
      for (const part of chunkArray(ids, 25)) {
        const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/proctor/bulk-action`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action,
            attemptIds: isRemove ? undefined : part,
            participantIds: isRemove ? part : undefined,
            extraMinutes: payload.extraMinutes,
            reason: payload.reason,
          }),
        });

        const resJson = (await res.json().catch(() => null)) as {
          error?: string;
          succeeded?: number;
          failed?: Array<{ attemptId?: number; participantId?: number; nama: string; error: string }>;
        } | null;

        if (!res.ok) throw new Error(resJson?.error || 'Gagal memproses aksi massal.');
        succeeded += Number(resJson?.succeeded || 0);
        failed.push(...(resJson?.failed || []));
        processed += part.length;
        setBulkProgress({ done: processed, total: ids.length });
      }

      await fetchRoomData();

      const failedParticipantIds = new Set(
        failed.map((item) => item.participantId).filter((id): id is number => typeof id === 'number'),
      );
      const failedAttemptIds = new Set(
        failed.map((item) => item.attemptId).filter((id): id is number => typeof id === 'number'),
      );
      const remaining = (data()?.participants || [])
        .filter(
          (p) => failedParticipantIds.has(p.participantId) || (p.attempt ? failedAttemptIds.has(p.attempt.id) : false),
        )
        .map((p) => p.participantId);
      setSelectedParticipantIds(remaining);

      const preview = failed
        .slice(0, 3)
        .map((item) => `• ${item.nama}: ${item.error}`)
        .join('\n');
      cbtDialog.alert({
        title: failed.length > 0 ? 'Aksi Massal Selesai (Sebagian)' : 'Aksi Massal Berhasil',
        message: `${succeeded} dari ${ids.length} peserta berhasil diproses.${
          preview ? `\n\nKegagalan:\n${preview}${failed.length > 3 ? `\n+${failed.length - 3} lainnya` : ''}` : ''
        }`,
        variant: failed.length > 0 ? 'warning' : 'success',
      });
    } catch (err: unknown) {
      // Chunk terhenti di tengah jalan: laporkan yang belum sempat diproses agar
      // pengawas tahu pesertanya (seleksi tetap dipertahankan untuk diulang).
      const pending = ids.length - processed;
      cbtDialog.alert({
        title: 'Aksi Massal Gagal',
        message: `${succeeded} dari ${ids.length} peserta berhasil diproses.${
          pending > 0 ? ` ${pending} peserta belum diproses karena request terhenti.` : ''
        } ${err instanceof Error ? err.message : 'Gagal memproses aksi massal.'}`,
        variant: 'danger',
      });
    } finally {
      setBulkActionLoading(false);
      setBulkProgress(null);
      setBulkConfirm(null);
      setBulkReason('');
      setBulkExtraTimeAttemptIds([]);
      setExtraTimeAttemptId(null);
    }
  };

  const isBulkBusy = () => isSubmittingAction() || bulkActionLoading();

  const bulkButtonClass = (tone: 'default' | 'primary' | 'danger' = 'default') => {
    const base =
      'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-semibold border transition active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed';
    if (tone === 'danger') {
      return `${base} bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900`;
    }
    if (tone === 'primary') {
      return `${base} bg-blue-600 text-white border-blue-600 hover:bg-blue-700`;
    }
    return `${base} bg-white text-slate-700 border-slate-200 hover:bg-slate-50 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700`;
  };

  const openBulkDispensasi = () => {
    if (selectedParticipants().length === 0) return;
    setOverrideParticipantIds(selectedParticipants().map((p) => p.participantId));
    setOverrideBypassCamera(true);
    setOverrideBypassBrowser(true);
    setOverrideBypassDevice(false);
    setOverrideReasonInput('Dispensasi teknis pengawas (massal)');
    setShowOverrideModal(true);
  };

  const formatTimer = (seconds: number) => {
    if (seconds <= 0) return '00:00:00';
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };
  const formatWitaDate = (iso: string) =>
    new Date(iso).toLocaleDateString('id-ID', {
      timeZone: 'Asia/Makassar',
      weekday: 'long',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });

  const formatWitaTime = (iso: string) =>
    new Date(iso).toLocaleTimeString('id-ID', {
      timeZone: 'Asia/Makassar',
      hour: '2-digit',
      minute: '2-digit',
    });

  const scheduleWindowLabel = () => {
    const start = data()?.schedule.waktuMulai;
    if (!start) return '-';
    const end = data()?.schedule.waktuSelesai;
    if (!end) return `${formatWitaDate(start)} • ${formatWitaTime(start)} WITA • Tanpa batas`;
    const sameDay =
      new Date(start).toLocaleDateString('en-CA', { timeZone: 'Asia/Makassar' }) ===
      new Date(end).toLocaleDateString('en-CA', { timeZone: 'Asia/Makassar' });
    if (sameDay) {
      return `${formatWitaDate(start)} • ${formatWitaTime(start)}–${formatWitaTime(end)} WITA`;
    }
    return `${formatWitaDate(start)} ${formatWitaTime(start)} – ${formatWitaDate(end)} ${formatWitaTime(end)} WITA`;
  };

  const proctorNamesLabel = () => {
    const proctors = data()?.proctors || [];
    if (proctors.length === 0) return 'Belum ada pengawas ditugaskan';
    return proctors
      .map(
        (proctor) =>
          `${proctor.namaPengawasSnapshot || `Pengguna #${proctor.userId}`}${proctor.isKoordinator ? ' (Koordinator)' : ''}`,
      )
      .join(', ');
  };

  const kelasLabel = () => {
    const schedule = data()?.schedule;
    if (!schedule?.kelasNama && !schedule?.mataKuliahKode && !schedule?.mataKuliahNama) {
      return 'Tidak terhubung ke kelas kuliah';
    }
    const mataKuliah = [schedule.mataKuliahKode, schedule.mataKuliahNama].filter(Boolean).join(' - ');
    return [schedule.kelasNama, mataKuliah].filter(Boolean).join(' • ');
  };

  const formatRelativeHeartbeat = (iso: string | null | undefined) => {
    if (!iso) return 'belum ada heartbeat';
    const diff = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (diff < 60) return `${diff} dtk lalu`;
    return `${Math.floor(diff / 60)} mnt lalu`;
  };

  const kioskTypeLabel = (type: string | null | undefined): string => {
    switch (type) {
      case 'aac':
        return 'AAC';
      case 'guided_access':
        return 'Guided Access';
      case 'device_owner':
        return 'Kiosk Perangkat';
      default:
        return 'Kiosk';
    }
  };

  const deviceTooltip = (att: NonNullable<ProctorParticipant['attempt']>) => {
    const info = att.deviceInfo;
    const parts = [
      info?.os?.name ? `OS: ${info.os.name}${info.os.version ? ` ${info.os.version}` : ''}` : null,
      info?.browser?.name
        ? `Browser: ${info.browser.name}${info.browser.version ? ` ${info.browser.version}` : ''}`
        : null,
      info?.model ? `Model: ${info.model}` : null,
      info?.kiosk?.mode
        ? `Kiosk: ${kioskTypeLabel(info.kiosk.type)}${info.kiosk.appVersion ? ` v${info.kiosk.appVersion}` : ''}`
        : null,
      info?.kiosk?.captureDetected ? 'Tangkapan layar terdeteksi (bahan review)' : null,
      info?.displayMode
        ? `Mode tampilan: ${info.displayMode === 'standalone' ? 'Aplikasi (PWA)' : 'Tab browser'}`
        : null,
      info?.fullscreenCapability
        ? `Layar penuh: ${
            info.fullscreenCapability === 'entered'
              ? 'berhasil'
              : info.fullscreenCapability === 'standalone'
                ? 'mode aplikasi'
                : info.fullscreenCapability === 'rejected'
                  ? 'ditolak browser'
                  : 'tidak tersedia'
          }`
        : null,
      info?.screen ? `Layar: ${info.screen.width}×${info.screen.height} @${info.screen.dpr}x` : null,
      info?.viewport ? `Viewport: ${info.viewport.width}×${info.viewport.height}` : null,
      info?.timezone ? `Timezone: ${info.timezone}` : null,
      `IP: ${att.ipAddress || 'tidak diketahui'}`,
      att.deviceFingerprint ? `Device ID: ${att.deviceFingerprint.slice(0, 18)}` : null,
      att.userAgent ? `UA: ${att.userAgent}` : null,
    ];
    return parts.filter(Boolean).join('\n');
  };

  const DeviceTypeIcon = (props: { type?: string }) => {
    const common = {
      width: 14,
      height: 14,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 1.8,
      'stroke-linecap': 'round' as const,
      'stroke-linejoin': 'round' as const,
      'aria-hidden': true,
    };
    if (props.type === 'mobile') {
      return (
        <svg {...common}>
          <rect x="7" y="2" width="10" height="20" rx="2" />
          <path d="M11 18h2" />
        </svg>
      );
    }
    if (props.type === 'tablet') {
      return (
        <svg {...common}>
          <rect x="4" y="2" width="16" height="20" rx="2" />
          <path d="M11 18h2" />
        </svg>
      );
    }
    if (props.type === 'desktop') {
      return (
        <svg {...common}>
          <rect x="2" y="3" width="20" height="14" rx="2" />
          <path d="M8 21h8M12 17v4" />
        </svg>
      );
    }
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="9" />
        <path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.7v.3" />
        <path d="M12 17h.01" />
      </svg>
    );
  };

  /** Susun aksi pengawas per peserta ke dalam satu dropdown (mengurangi tombol berjejal). */
  const buildParticipantActions = (p: ProctorParticipant): DropdownMenuItem[] => {
    const att = p.attempt;
    const items: DropdownMenuItem[] = [];

    if (!att) {
      items.push({
        label: 'Dispensasi',
        onClick: () => handleOpenOverrideModal(p.participantId),
      });
      items.push({ separator: true });
      items.push({
        label: 'Keluarkan Peserta',
        danger: true,
        onClick: () => handleRemoveParticipant(p.participantId, p.namaLengkap),
      });
      return items;
    }

    if (att.status === 'LOCKED') {
      items.push({
        label: 'Buka Kunci Layar',
        onClick: () => handleUnlock(att.id, p.namaLengkap),
      });
      items.push({
        label: 'Lanjutkan Ujian',
        onClick: () => handleResumeExam(att.id, p.namaLengkap),
      });
    } else if (att.status === 'IN_PROGRESS') {
      items.push({
        label: att.isPaused ? 'Lanjutkan Timer' : 'Jeda Timer',
        onClick: () =>
          att.isPaused ? handleResumeExam(att.id, p.namaLengkap) : handlePauseExam(att.id, p.namaLengkap),
      });
    } else if (att.status === 'SUBMITTED') {
      const remainingAtSubmit = att.remainingAtSubmitSeconds ?? 0;
      const sessionActive = data()?.schedule.statusSesi === 'BERLANGSUNG';
      const canResume = sessionActive && remainingAtSubmit > 0 && !att.isSyncedToTarget;
      items.push({
        label: !sessionActive
          ? 'Tidak Dapat Dilanjutkan — Sesi Ditutup'
          : att.isSyncedToTarget
            ? 'Terkunci — Nilai Sudah Disinkronkan'
            : remainingAtSubmit <= 0
              ? 'Tidak Dapat Dilanjutkan — Waktu Habis'
              : 'Lanjutkan Pekerjaan',
        disabled: !canResume,
        onClick: () => handleResumeSubmitted(att, p.namaLengkap),
      });
      items.push({ separator: true });
    }

    if (att.status === 'IN_PROGRESS' || att.status === 'LOCKED') {
      items.push({
        label: 'Tambah Waktu',
        onClick: () => {
          setExtraTimeAttemptId(att.id);
          setBulkExtraTimeAttemptIds([]);
          setShowExtraTimeModal(true);
        },
      });
      items.push({
        label: 'Kumpulkan Paksa',
        danger: true,
        onClick: () => handleForceSubmit(att.id, p.namaLengkap),
      });
      items.push({ separator: true });
      items.push({
        label: 'Pindah Perangkat',
        onClick: () => handleResetDevice(att.id, p.namaLengkap),
      });
    }

    items.push({
      label: 'Reset Sesi Ujian',
      danger: true,
      onClick: () => handleResetAttempt(att.id, p.namaLengkap),
    });

    items.push({ separator: true });
    items.push({
      label: 'Log Pelanggaran',
      onClick: () => handleViewCheatLogs(att.id),
    });
    if (att.status !== 'SUBMITTED' && att.status !== 'GRADED') {
      items.push({
        label: 'Dispensasi',
        onClick: () => handleOpenOverrideModal(p.participantId),
      });
    }
    items.push({
      label: 'Keluarkan Peserta',
      danger: true,
      onClick: () => handleRemoveParticipant(p.participantId, p.namaLengkap),
    });

    return items;
  };

  return (
    <MainLayout>
      <div class="space-y-6 pb-12">
        <Show when={(data()?.contentChanges?.length ?? 0) > 0}>
          <div class="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
            <p class="text-sm font-semibold">Konten ujian pernah diubah setelah sesi ini dipakai.</p>
            <p class="mt-0.5 text-xs text-amber-800">
              Peserta yang sudah mulai tetap memakai snapshot konten masing-masing. Perubahan terakhir:{' '}
              <strong>
                {new Date(data()?.contentChanges?.[0]?.createdAt || '').toLocaleString('id-ID', {
                  timeZone: 'Asia/Makassar',
                })}
              </strong>
              . Periksa kebenaran soal/kunci sebelum menilai ulang.
            </p>
          </div>
        </Show>
        <Show when={data()?.schedule.closingAt}>
          <div
            class={`rounded-2xl border px-4 py-3 ${
              data()?.schedule.finalizedAt
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-amber-200 bg-amber-50 text-amber-900'
            }`}
          >
            <p class="text-sm font-semibold">
              {data()?.schedule.finalizedAt
                ? 'Sesi ditutup dan seluruh attempt telah difinalisasi.'
                : 'Menyimpan jawaban peserta…'}
            </p>
            <p class="mt-0.5 text-xs">
              {data()?.schedule.finalizedAt
                ? `Attempt sisa sudah dikumpulkan otomatis pada ${new Date(
                    data()?.schedule.finalizedAt || '',
                  ).toLocaleString('id-ID', { timeZone: 'Asia/Makassar' })} WITA.`
                : 'Peserta diberi grace period singkat untuk mengirim jawaban terakhir. Attempt yang belum submit akan dikumpulkan otomatis setelah grace berakhir.'}
            </p>
          </div>
        </Show>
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

            {/* Metadata Waktu, Durasi, Pengawas & Kelas */}
            <div class="mt-2 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-slate-600">
              <span>
                <strong class="font-semibold text-slate-700">Waktu:</strong> {scheduleWindowLabel()}
              </span>
              <span>
                <strong class="font-semibold text-slate-700">Durasi:</strong> {data()?.schedule.durasiMenit ?? '-'}{' '}
                menit
              </span>
              <span>
                <strong class="font-semibold text-slate-700">Pengawas:</strong> {proctorNamesLabel()}
              </span>
              <span>
                <strong class="font-semibold text-slate-700">Kelas:</strong> {kelasLabel()}
              </span>
            </div>

            {/* Badges Kebijakan Keamanan Proctoring */}
            <div class="flex items-center gap-2 flex-wrap text-xs mt-2">
              <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                <span>🛡️</span> Max Curang:{' '}
                <strong>
                  {data()?.schedule.proctorSettings?.maxCheatViolations ?? data()?.schedule.maxCheatViolations ?? 3}x
                </strong>
              </span>
              <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200/80">
                <span>🌐</span> Browser:{' '}
                <strong>
                  {data()?.schedule.proctorSettings?.allowedBrowsers?.join(', ') || 'Chrome, Edge, Firefox, Safari'}
                </strong>
              </span>
              <Show when={data()?.schedule.proctorSettings?.requireFullscreen !== false}>
                <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/80">
                  <span>🖥️</span> Fullscreen Aktif
                </span>
              </Show>
              <Show when={data()?.schedule.proctorSettings?.requireCamera}>
                <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200/80">
                  <span>📷</span> Kamera Monitor
                </span>
              </Show>
              <Show when={data()?.schedule.proctorSettings?.forceLightMode}>
                <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200/80">
                  <span>☀️</span> Mode terang wajib
                </span>
              </Show>
              <Show when={data()?.schedule.accessRole}>
                <span
                  class={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-xs font-bold ${
                    data()?.schedule.accessRole === 'PROCTOR'
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}
                >
                  <span>
                    {data()?.schedule.accessRole === 'PROCTOR' ? '👮 Pengawas Ditugaskan' : '👑 Hak Akses Penuh'}
                  </span>
                </span>
              </Show>
              <Show when={data()?.schedule.proctorPasscode}>
                <span class="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200/80 font-mono font-bold text-xs">
                  <span>🔑</span> Passcode: {data()?.schedule.proctorPasscode}
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(data()?.schedule.proctorPasscode || '');
                      cbtDialog.alert({
                        title: 'Passcode Tersalin',
                        message: 'Passcode akses pengawas ruang ujian berhasil disalin ke papan klip.',
                        variant: 'success',
                      });
                    }}
                    class="hover:text-purple-900 transition ml-1"
                    title="Salin Passcode Pengawas"
                  >
                    📋
                  </button>
                </span>
              </Show>
            </div>

            {/* Informasi Sesi (detail dipindah dari daftar sesi) */}
            <details class="mt-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/40 px-3.5 py-2 text-xs">
              <summary class="cursor-pointer select-none font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <span aria-hidden="true">ℹ️</span>
                <span>Informasi Sesi</span>
              </summary>
              <dl class="mt-2.5 grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-2">
                <div>
                  <dt class="text-slate-500">Tipe Sesi</dt>
                  <dd class="font-medium text-slate-700 dark:text-slate-200">
                    {data()?.schedule.isAssignmentMode
                      ? 'Penugasan'
                      : data()?.schedule.sessionType === 'REMEDIAL'
                        ? 'Remedial'
                        : data()?.schedule.sessionType === 'SUSULAN'
                          ? 'Susulan'
                          : 'Reguler'}
                    <Show when={data()?.schedule.parentScheduleName}>
                      <span class="block text-[10px] font-normal text-slate-500">
                        Induk: {data()?.schedule.parentScheduleName}
                      </span>
                    </Show>
                  </dd>
                </div>
                <div>
                  <dt class="text-slate-500">Jumlah Peserta</dt>
                  <dd class="font-medium text-slate-700 dark:text-slate-200">
                    {data()?.statistics.totalParticipants ?? 0} peserta
                  </dd>
                </div>
                <div>
                  <dt class="text-slate-500">Rilis Nilai</dt>
                  <dd class="font-medium text-slate-700 dark:text-slate-200">
                    {data()?.schedule.resultVisibility === 'IMMEDIATE'
                      ? 'Langsung'
                      : data()?.schedule.resultVisibility === 'HIDDEN'
                        ? 'Disembunyikan'
                        : 'Selesai Sesi'}
                  </dd>
                </div>
                <div>
                  <dt class="text-slate-500">Passing Grade</dt>
                  <dd class="font-medium text-slate-700 dark:text-slate-200">{data()?.schedule.passingGrade ?? 60}</dd>
                </div>
                <div>
                  <dt class="text-slate-500">Pengacakan</dt>
                  <dd class="font-medium text-slate-700 dark:text-slate-200">
                    {data()?.schedule.shuffleQuestions !== false ? 'Soal acak' : 'Soal tetap'} ·{' '}
                    {data()?.schedule.shuffleOptions !== false ? 'Opsi acak' : 'Opsi tetap'}
                  </dd>
                </div>
                <div class="col-span-2">
                  <dt class="text-slate-500">Dosen Pemilik</dt>
                  <dd class="font-medium text-slate-700 dark:text-slate-200 truncate">
                    {data()?.schedule.examOwnerNamaSnapshot || '-'}
                  </dd>
                </div>
              </dl>
            </details>
          </div>

          <div class="flex items-center gap-2.5 flex-wrap">
            {/* Tombol Aksi Pengawas Buka / Selesaikan Sesi */}
            <Show when={data()?.schedule.statusSesi === 'TERJADWAL'}>
              <button
                type="button"
                onClick={() => handleToggleScheduleStatus('BERLANGSUNG')}
                class="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 shadow-sm transition-all active:scale-95"
                title="Buka sesi ujian sekarang agar seluruh peserta dapat langsung masuk"
              >
                <span>🚀</span>
                <span>Buka Sesi Ujian Sekarang</span>
              </button>
            </Show>
            <Show when={data()?.schedule.statusSesi === 'BERLANGSUNG'}>
              <button
                type="button"
                disabled={isSubmittingAction()}
                onClick={() => handleToggleScheduleStatus('SELESAI')}
                class="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 shadow-sm transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                title="Tutup sesi dan kumpulkan seluruh peserta yang masih aktif"
              >
                <span>🏁</span>
                <span>{isSubmittingAction() ? 'Mengumpulkan...' : 'Tutup & Kumpulkan Sesi'}</span>
              </button>
            </Show>

            <button
              type="button"
              onClick={handleOpenSecurityModal}
              class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 shadow-sm transition-all active:scale-95"
              title="Atur Batasan Proctoring & Browser yang Diperkenankan"
            >
              <span>🛡️</span>
              <span>Batasan Proctor</span>
            </button>

            <A
              href={`/cbt/grading/${scheduleId}`}
              class="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold text-slate-700 bg-white border border-slate-200/80 hover:bg-slate-50 shadow-sm transition-all"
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

        {/* Error Alert & Emergency Passcode Join */}
        <Show when={error()}>
          <div class="p-6 rounded-3xl bg-rose-50 border border-rose-200 text-rose-800 space-y-4 shadow-sm">
            <div class="flex items-center gap-2 font-bold text-base text-rose-900">
              <span>🚨</span>
              <span>{error()}</span>
            </div>
            <Show when={error().toLowerCase().includes('akses ditolak') || error().toLowerCase().includes('pengawas')}>
              <div class="p-4 bg-white rounded-2xl border border-rose-200 text-slate-700 space-y-3">
                <p class="text-xs font-semibold text-slate-800">
                  🔑 Masukkan Passcode Akses Darurat Pengawas untuk masuk ke ruangan ini:
                </p>
                <form onSubmit={handleJoinWithPasscode} class="flex items-center gap-2 max-w-md">
                  <input
                    type="text"
                    value={emergencyPasscode()}
                    onInput={(e) => setEmergencyPasscode(e.currentTarget.value.toUpperCase())}
                    placeholder="Contoh: A9B2C1"
                    maxLength={10}
                    class="flex-1 px-3.5 py-2 text-xs font-mono font-bold uppercase rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                    required
                  />
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    class="rounded-xl text-xs bg-purple-600 hover:bg-purple-700 text-white font-bold"
                    disabled={isJoiningWithPasscode()}
                  >
                    {isJoiningWithPasscode() ? 'Memvalidasi...' : 'Masuk Pengawas'}
                  </Button>
                </form>
              </div>
            </Show>
          </div>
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
                      cbtDialog.alert({
                        title: 'Token Tersalin',
                        message: 'Token ruang ujian berhasil disalin ke papan klip.',
                        variant: 'success',
                      });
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
              <div class="mt-3 text-xs text-slate-500 flex justify-end items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setExtraTimeAttemptId(null);
                    setBulkExtraTimeAttemptIds([]);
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

          {/* Alarm Pelanggaran Peserta */}
          <ProctorViolationAlarm
            alerts={violationAlerts()}
            alarmEnabled={alarmEnabled()}
            nowMs={nowTime()}
            onToggleAlarm={toggleAlarm}
            onTestAlarm={testAlarm}
            onAcknowledge={acknowledgeViolationAlert}
            onAcknowledgeAll={acknowledgeAllViolationAlerts}
            onFocusParticipant={focusViolationAlert}
          />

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
                <button
                  type="button"
                  onClick={() => setStatusFilter('IDLE')}
                  class={`px-3.5 py-1.5 rounded-full transition-all flex items-center gap-1.5 ${
                    statusFilter() === 'IDLE'
                      ? 'bg-amber-500 text-white shadow-sm font-semibold'
                      : 'text-amber-700 hover:text-amber-900'
                  }`}
                >
                  <span>⚠️</span>
                  <span>Idle ({data()?.statistics.idle || 0})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('PAUSED')}
                  class={`px-3.5 py-1.5 rounded-full transition-all flex items-center gap-1.5 ${
                    statusFilter() === 'PAUSED'
                      ? 'bg-blue-600 text-white shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>⏸️</span>
                  <span>Dijeda ({data()?.statistics.paused || 0})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('ATTENTION')}
                  aria-pressed={statusFilter() === 'ATTENTION'}
                  title="Tampilkan peserta yang terkunci, melanggar, idle, atau heartbeat-nya bolong"
                  class={`px-3.5 py-1.5 rounded-full transition-all flex items-center gap-1.5 ${
                    statusFilter() === 'ATTENTION'
                      ? 'bg-rose-600 text-white shadow-sm font-semibold'
                      : 'text-rose-700 hover:text-rose-900'
                  }`}
                >
                  <span aria-hidden="true">🚨</span>
                  <span>Perlu Pengawasan ({attentionCount()})</span>
                </button>
              </div>

              {/* Filter Paket Soal (multi-paket) */}
              <Show when={schedulePackages().length > 1}>
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Paket
                  </span>
                  <div class="inline-flex flex-wrap gap-1 p-1 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() => setPackageFilter('ALL')}
                      class={`px-3 py-1 rounded-full text-[11px] font-semibold transition-all ${
                        packageFilter() === 'ALL'
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                      }`}
                    >
                      Semua ({data()?.statistics.totalParticipants ?? 0})
                    </button>
                    <For each={schedulePackages()}>
                      {(pkg) => (
                        <button
                          type="button"
                          onClick={() => setPackageFilter(pkg.examId)}
                          title={`${pkg.jumlahPeserta} peserta mengerjakan paket ${pkg.label}`}
                          class={`px-3 py-1 rounded-full text-[11px] font-semibold transition-all whitespace-nowrap ${
                            packageFilter() === pkg.examId
                              ? 'bg-action text-white shadow-sm'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                          }`}
                        >
                          Paket {pkg.label} ({pkg.jumlahPeserta})
                        </button>
                      )}
                    </For>
                  </div>
                </div>
              </Show>

              {/* Toolbar Kanan: Switcher Tampilan, Pencarian & Dropdown Komando Pengawas */}
              <div class="flex items-center gap-2.5 w-full md:w-auto justify-between md:justify-end flex-wrap">
                {/* Switcher Tampilan Tabel vs Galeri Kamera */}
                <div class="inline-flex p-0.5 bg-slate-100 dark:bg-slate-800 rounded-full border border-slate-200/80 dark:border-slate-700 text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => setProctorViewMode('table')}
                    class={`px-3 py-1.5 rounded-full transition-all flex items-center gap-1 ${
                      proctorViewMode() === 'table'
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-bold'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    <span>📋</span>
                    <span>Tabel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setProctorViewMode('camera')}
                    class={`px-3 py-1.5 rounded-full transition-all flex items-center gap-1.5 ${
                      proctorViewMode() === 'camera'
                        ? 'bg-indigo-600 text-white shadow-xs font-bold'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    <span
                      class={`w-2 h-2 rounded-full ${
                        data()?.schedule.proctorSettings?.requireCamera
                          ? 'bg-emerald-400 animate-pulse'
                          : 'bg-slate-400'
                      }`}
                    />
                    <span>📸 Kamera</span>
                  </button>
                </div>

                {/* Pencarian Peserta */}
                <div class="relative w-full md:w-60">
                  <input
                    type="text"
                    placeholder="Cari nama / NIM peserta..."
                    value={searchQuery()}
                    onInput={(e) => setSearchQuery(e.currentTarget.value)}
                    class="w-full pl-9 pr-4 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-full focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all text-slate-900 dark:text-slate-100"
                  />
                  <span class="absolute left-3 top-2.5 text-slate-400 text-xs">🔍</span>
                </div>

                {/* Komponen Dropdown Button: Aksi Pengawas */}
                <div class="relative inline-block text-left shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsActionsDropdownOpen(!isActionsDropdownOpen());
                    }}
                    class="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-sm active:scale-95 transition-all focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                    title="Menu Aksi Komando Pengawas & Pengaturan Keamanan"
                  >
                    <span>⚡</span>
                    <span>Aksi Pengawas</span>
                    <svg
                      class={`w-3.5 h-3.5 transition-transform duration-200 ${
                        isActionsDropdownOpen() ? 'transform rotate-180' : ''
                      }`}
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M19 9l-7 7-7-7" />
                    </svg>
                  </button>

                  <Show when={isActionsDropdownOpen()}>
                    <div
                      onClick={(e) => e.stopPropagation()}
                      class="absolute right-0 mt-2 w-64 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl z-50 py-1.5 text-xs divide-y divide-slate-100 dark:divide-slate-800"
                    >
                      {/* Group 1: Peserta & Waktu */}
                      <div class="px-1 py-1 space-y-0.5">
                        <div class="px-3 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                          Manajemen Peserta & Waktu
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setIsActionsDropdownOpen(false);
                            setShowAddParticipantModal(true);
                          }}
                          class="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-950/40 hover:text-blue-600 dark:hover:text-blue-300 transition"
                        >
                          <span class="w-6 h-6 rounded-lg bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 flex items-center justify-center text-xs font-bold">
                            +
                          </span>
                          <div>
                            <div class="font-semibold">Tambah Peserta</div>
                            <div class="text-[11px] text-slate-400">Input manual, paste NIM, atau KRS</div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setIsActionsDropdownOpen(false);
                            setExtraTimeAttemptId(null);
                            setBulkExtraTimeAttemptIds([]);
                            setExtraMinutes(10);
                            setShowExtraTimeModal(true);
                          }}
                          class="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 hover:text-indigo-600 dark:hover:text-indigo-300 transition"
                        >
                          <span class="w-6 h-6 rounded-lg bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300 flex items-center justify-center text-xs font-bold">
                            ⏱️
                          </span>
                          <div>
                            <div class="font-semibold">+ Waktu Massal</div>
                            <div class="text-[11px] text-slate-400">Kompensasi waktu serentak</div>
                          </div>
                        </button>
                      </div>

                      {/* Group 2: Kartu Peserta & PIN Akses */}
                      <div class="px-1 py-1 space-y-0.5">
                        <div class="px-3 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                          Kartu Peserta & Kredensial PIN
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setIsActionsDropdownOpen(false);
                            window.open(`/cbt/cards/${scheduleId}`, '_blank');
                          }}
                          class="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-950/40 hover:text-blue-600 dark:hover:text-blue-300 transition"
                        >
                          <span class="w-6 h-6 rounded-lg bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 flex items-center justify-center text-xs font-bold">
                            🖨️
                          </span>
                          <div>
                            <div class="font-semibold">Cetak Kartu Peserta</div>
                            <div class="text-[11px] text-slate-400">Cetak kartu ujian berisi nomor & PIN</div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setIsActionsDropdownOpen(false);
                            window.open('/cbt/manage', '_blank');
                          }}
                          class="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 hover:text-emerald-600 dark:hover:text-emerald-300 transition"
                          title="Buka opsi cetak naskah soal / LJK di manajemen CBT"
                        >
                          <span class="w-6 h-6 rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300 flex items-center justify-center text-xs font-bold">
                            📄
                          </span>
                          <div>
                            <div class="font-semibold">Cetak Naskah Soal (PBT)</div>
                            <div class="text-[11px] text-slate-400">Alternatif jika CBT terkendala teknis</div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setIsActionsDropdownOpen(false);
                            handleGeneratePins();
                          }}
                          class="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-purple-50 dark:hover:bg-purple-950/40 hover:text-purple-600 dark:hover:text-purple-300 transition"
                        >
                          <span class="w-6 h-6 rounded-lg bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300 flex items-center justify-center text-xs font-bold">
                            🔑
                          </span>
                          <div>
                            <div class="font-semibold">Generate PIN Non-SIMAK</div>
                            <div class="text-[11px] text-slate-400">Buat PIN acak peserta non-SIMAK</div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setIsActionsDropdownOpen(false);
                            handleDownloadPinsCsv();
                          }}
                          class="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 hover:text-emerald-600 dark:hover:text-emerald-300 transition"
                        >
                          <span class="w-6 h-6 rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300 flex items-center justify-center text-xs font-bold">
                            📥
                          </span>
                          <div>
                            <div class="font-semibold">Unduh CSV PIN</div>
                            <div class="text-[11px] text-slate-400">Daftar nomor, nama & PIN akses</div>
                          </div>
                        </button>
                      </div>

                      {/* Group 3: Kontrol Sesi Serentak */}
                      <div class="px-1 py-1 space-y-0.5">
                        <div class="px-3 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                          Kontrol Ruang Serentak
                        </div>
                        <button
                          type="button"
                          disabled={isSubmittingAction()}
                          onClick={() => {
                            setIsActionsDropdownOpen(false);
                            handlePauseIdleParticipants();
                          }}
                          class="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-xl text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition"
                        >
                          <span class="w-6 h-6 rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300 flex items-center justify-center text-xs font-bold">
                            ⚠️
                          </span>
                          <div class="flex-1 min-w-0">
                            <div class="font-semibold flex items-center justify-between">
                              <span>Jeda Peserta Idle</span>
                              <Show when={(data()?.statistics.idle ?? 0) > 0}>
                                <span class="text-[10px] bg-amber-200 dark:bg-amber-800 text-amber-900 dark:text-white font-bold px-1.5 py-0.5 rounded-full">
                                  {data()?.statistics.idle} Peserta
                                </span>
                              </Show>
                            </div>
                            <div class="text-[11px] text-slate-400">Jeda timer khusus peserta kendala offline/idle</div>
                          </div>
                        </button>

                        <button
                          type="button"
                          disabled={isSubmittingAction()}
                          onClick={() => {
                            setIsActionsDropdownOpen(false);
                            handlePauseExam();
                          }}
                          class="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-amber-50 dark:hover:bg-amber-950/40 hover:text-amber-600 dark:hover:text-amber-300 transition"
                        >
                          <span class="w-6 h-6 rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300 flex items-center justify-center text-xs font-bold">
                            ⏸️
                          </span>
                          <div>
                            <div class="font-semibold">Jeda Serentak</div>
                            <div class="text-[11px] text-slate-400">Bekukan pengerjaan seluruh peserta</div>
                          </div>
                        </button>

                        <button
                          type="button"
                          disabled={isSubmittingAction()}
                          onClick={() => {
                            setIsActionsDropdownOpen(false);
                            handleResumeExam();
                          }}
                          class="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 hover:text-emerald-600 dark:hover:text-emerald-300 transition"
                        >
                          <span class="w-6 h-6 rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300 flex items-center justify-center text-xs font-bold">
                            ▶️
                          </span>
                          <div>
                            <div class="font-semibold">Lanjutkan Semua</div>
                            <div class="text-[11px] text-slate-400">Buka jeda peserta aktif</div>
                          </div>
                        </button>

                        <button
                          type="button"
                          disabled={isSubmittingAction()}
                          onClick={() => {
                            setIsActionsDropdownOpen(false);
                            handleForceSubmitAll();
                          }}
                          class="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
                        >
                          <span class="w-6 h-6 rounded-lg bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300 flex items-center justify-center text-xs font-bold">
                            🛑
                          </span>
                          <div>
                            <div class="font-semibold">Kumpulkan Semua</div>
                            <div class="text-[11px] text-slate-400">Kumpulkan paksa & selesaikan</div>
                          </div>
                        </button>
                      </div>

                      {/* Group 3: Batasan Proctor & Keamanan */}
                      <div class="px-1 py-1">
                        <button
                          type="button"
                          onClick={() => {
                            setIsActionsDropdownOpen(false);
                            handleOpenSecurityModal();
                          }}
                          class="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-white transition font-medium"
                        >
                          <span class="w-6 h-6 rounded-lg bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300 flex items-center justify-center text-xs font-bold">
                            ⚙️
                          </span>
                          <div class="flex-1 min-w-0">
                            <div class="font-semibold flex items-center justify-between">
                              <span>Batasan Proctor</span>
                              <span class="text-[10px] text-purple-600 dark:text-purple-400 font-bold bg-purple-50 dark:bg-purple-950/50 px-1.5 py-0.5 rounded">
                                Setup
                              </span>
                            </div>
                            <div class="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              Browser, kamera, anti-curang
                            </div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setIsActionsDropdownOpen(false);
                            handleOpenOverrideModal();
                          }}
                          class="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-300 transition font-medium mt-1"
                        >
                          <span class="w-6 h-6 rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300 flex items-center justify-center text-xs font-bold">
                            🛡️
                          </span>
                          <div class="flex-1 min-w-0">
                            <div class="font-semibold flex items-center justify-between">
                              <span>Dispensasi Akses</span>
                              <span class="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold bg-emerald-50 dark:bg-emerald-950/50 px-1.5 py-0.5 rounded">
                                Bypass
                              </span>
                            </div>
                            <div class="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              Bebaskan kamera / browser peserta
                            </div>
                          </div>
                        </button>
                      </div>
                    </div>
                  </Show>
                </div>
              </div>
            </div>

            {/* Bulk Action Bar: Aksi Massal Peserta Terpilih */}
            <Show when={selectedParticipantIds().length > 0}>
              <div
                role="region"
                aria-label="Aksi massal peserta"
                class="mb-3 rounded-2xl border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 px-3.5 py-3"
              >
                <div class="flex flex-col xl:flex-row xl:items-center gap-2.5 xl:gap-3">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span
                      role="status"
                      aria-live="polite"
                      class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-600 text-white text-[11px] font-bold"
                    >
                      <span aria-hidden="true">✓</span>
                      {selectedParticipantIds().length} peserta dipilih
                    </span>
                    <button
                      type="button"
                      onClick={clearParticipantSelection}
                      class="text-[11px] font-semibold text-blue-700 dark:text-blue-300 hover:underline"
                    >
                      Kosongkan
                    </button>
                    <span class="text-[11px] text-slate-500 dark:text-slate-400">
                      dari {filteredParticipants().length} peserta terfilter
                    </span>
                  </div>

                  <div class="flex items-center gap-1.5 flex-wrap xl:ml-auto">
                    <button
                      type="button"
                      onClick={() => openBulkConfirm('UNLOCK')}
                      disabled={isBulkBusy() || eligibleSelectedCount('UNLOCK') === 0}
                      class={bulkButtonClass()}
                      title="Buka kunci layar peserta yang terkunci"
                    >
                      <span aria-hidden="true">🔓</span> Buka Kunci ({eligibleSelectedCount('UNLOCK')})
                    </button>
                    <button
                      type="button"
                      onClick={() => openBulkConfirm('PAUSE')}
                      disabled={isBulkBusy() || eligibleSelectedCount('PAUSE') === 0}
                      class={bulkButtonClass()}
                      title="Jeda timer peserta yang sedang mengerjakan"
                    >
                      <span aria-hidden="true">⏸️</span> Jeda ({eligibleSelectedCount('PAUSE')})
                    </button>
                    <button
                      type="button"
                      onClick={() => openBulkConfirm('RESUME')}
                      disabled={isBulkBusy() || eligibleSelectedCount('RESUME') === 0}
                      class={bulkButtonClass()}
                      title="Lanjutkan peserta yang terkunci"
                    >
                      <span aria-hidden="true">▶️</span> Lanjutkan ({eligibleSelectedCount('RESUME')})
                    </button>
                    <button
                      type="button"
                      onClick={openBulkExtraTime}
                      disabled={isBulkBusy() || eligibleSelectedCount('EXTRA_TIME') === 0}
                      class={bulkButtonClass()}
                      title="Tambah waktu peserta yang sedang mengerjakan / terkunci"
                    >
                      <span aria-hidden="true">⏱️</span> + Waktu ({eligibleSelectedCount('EXTRA_TIME')})
                    </button>
                    <button
                      type="button"
                      onClick={() => openBulkConfirm('FORCE_SUBMIT')}
                      disabled={isBulkBusy() || eligibleSelectedCount('FORCE_SUBMIT') === 0}
                      class={bulkButtonClass('danger')}
                      title="Kumpulkan paksa jawaban peserta"
                    >
                      <span aria-hidden="true">🏁</span> Kumpulkan ({eligibleSelectedCount('FORCE_SUBMIT')})
                    </button>

                    <DropdownMenu
                      trigger={
                        <span class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                          Aksi Lainnya <span class="text-[9px] opacity-70">▼</span>
                        </span>
                      }
                      triggerAriaLabel="Aksi massal lainnya"
                      triggerClass="min-h-11 sm:min-h-0 p-0 border-0 bg-transparent"
                      items={[
                        {
                          label: 'Pindah Perangkat',
                          disabled: isBulkBusy() || eligibleSelectedCount('RESET_DEVICE') === 0,
                          onClick: () => openBulkConfirm('RESET_DEVICE'),
                        },
                        {
                          label: 'Lanjutkan yang Terkumpul',
                          disabled: isBulkBusy() || eligibleSelectedCount('RESUME_SUBMITTED') === 0,
                          onClick: () => openBulkConfirm('RESUME_SUBMITTED'),
                        },
                        {
                          label: 'Dispensasi Massal',
                          onClick: openBulkDispensasi,
                        },
                        { separator: true },
                        ...schedulePackages().map((pkg) => ({
                          label: `Tetapkan Paket ${pkg.label}`,
                          disabled: isBulkBusy() || selectedParticipantIds().length === 0,
                          onClick: () => assignPackageToParticipants(selectedParticipantIds(), pkg.examId, pkg.label),
                        })),
                        {
                          label: 'Paket Utama (kosongkan)',
                          disabled: isBulkBusy() || selectedParticipantIds().length === 0,
                          onClick: () => assignPackageToParticipants(selectedParticipantIds(), null, 'Utama'),
                        },
                        { separator: true },
                        {
                          label: 'Reset Sesi Ujian',
                          danger: true,
                          disabled: isBulkBusy() || eligibleSelectedCount('RESET_ATTEMPT') === 0,
                          onClick: () => openBulkConfirm('RESET_ATTEMPT'),
                        },
                        {
                          label: 'Keluarkan Peserta',
                          danger: true,
                          disabled: isBulkBusy(),
                          onClick: () => openBulkConfirm('REMOVE_PARTICIPANT'),
                        },
                      ]}
                    />
                  </div>
                </div>

                <Show when={bulkActionLoading()}>
                  <div class="mt-2 flex items-center gap-2 text-[11px] text-blue-800 dark:text-blue-200">
                    <span class="inline-block h-3 w-3 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
                    <span>
                      Memproses {bulkProgress()?.done ?? 0}/{bulkProgress()?.total ?? 0} peserta...
                    </span>
                  </div>
                </Show>
              </div>
            </Show>

            {/* TAMPILAN 1: Tabel Monitoring Peserta */}
            <Show when={proctorViewMode() === 'table'}>
              <div class="overflow-x-auto rounded-xl border border-slate-200/70">
                <table class="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr class="bg-slate-50/80 text-slate-500 text-xs font-semibold uppercase tracking-wider border-b border-slate-200">
                      <th class="py-3 px-3 w-10">
                        <input
                          ref={selectAllFilteredRef}
                          type="checkbox"
                          checked={allFilteredSelected()}
                          onChange={toggleSelectAllFiltered}
                          aria-label="Pilih semua peserta yang sedang terfilter"
                          title="Pilih semua peserta yang sedang terfilter"
                          class="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-2 focus:ring-blue-500/40 cursor-pointer"
                        />
                      </th>
                      <th class="py-3 px-4">Peserta</th>
                      <th class="py-3 px-4">Paket Soal</th>
                      <th class="py-3 px-4">Status & Waktu</th>
                      <th class="py-3 px-4">Perangkat</th>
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
                          <td colspan={8} class="py-8 text-center text-slate-400">
                            Tidak ada peserta yang cocok dengan filter.
                          </td>
                        </tr>
                      }
                    >
                      {(p) => {
                        const att = p.attempt;
                        const needsAttention = () => attentionSeverityByParticipant().has(p.participantId);
                        const attentionSeverity = () => attentionSeverityByParticipant().get(p.participantId);
                        return (
                          <tr
                            class={`hover:bg-slate-50/60 transition-colors ${
                              needsAttention()
                                ? 'bg-rose-50/60 dark:bg-rose-950/20'
                                : att?.status === 'LOCKED'
                                  ? 'bg-amber-50/40'
                                  : ''
                            }`}
                          >
                            <td
                              class={`py-3.5 px-3 ${needsAttention() ? 'border-l-4 border-l-rose-500' : ''}`}
                              title={
                                needsAttention()
                                  ? attentionSeverity() === 'critical'
                                    ? 'Kritis: perlu tindakan pengawas'
                                    : 'Perlu pengawasan'
                                  : undefined
                              }
                            >
                              <input
                                type="checkbox"
                                checked={isParticipantSelected(p.participantId)}
                                onChange={() => toggleParticipantSelection(p.participantId)}
                                aria-label={`Pilih ${p.namaLengkap}`}
                                class="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-2 focus:ring-blue-500/40 cursor-pointer"
                              />
                            </td>
                            <td class="py-3.5 px-4">
                              <div class="font-semibold text-slate-900">{p.namaLengkap}</div>
                              <div class="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5 flex-wrap">
                                <span class="font-mono text-slate-700">{p.nomorPeserta}</span>
                                <span>•</span>
                                <span>{p.tipePeserta}</span>
                                <Show when={p.accessPin}>
                                  <span>•</span>
                                  <span
                                    class="px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300 font-mono text-[11px] font-bold border border-purple-200 dark:border-purple-800"
                                    title="PIN Akses Masuk Portal CBT"
                                  >
                                    PIN: {p.accessPin}
                                  </span>
                                </Show>
                                <Show when={p.isEligibleOverride || p.proctorOverride}>
                                  <span>•</span>
                                  <span
                                    class="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 text-[11px] font-bold border border-emerald-200 dark:border-emerald-800"
                                    title={`Dispensasi Aktif: ${p.overrideReason || p.proctorOverride?.reason || 'Kamera/Browser'}`}
                                  >
                                    🛡️ Dispensasi
                                  </span>
                                </Show>
                              </div>
                            </td>

                            <td class="py-3.5 px-4">
                              <Show
                                when={schedulePackages().length > 0}
                                fallback={<span class="text-xs text-slate-400 italic">Paket tunggal</span>}
                              >
                                <label class="sr-only" for={`exam-${p.participantId}`}>
                                  Paket soal {p.namaLengkap}
                                </label>
                                <select
                                  id={`exam-${p.participantId}`}
                                  value={p.examId ?? ''}
                                  disabled={isExamSelectDisabled(p)}
                                  title={
                                    isExamSelectDisabled(p)
                                      ? 'Paket terkunci karena peserta sudah memulai pengerjaan'
                                      : 'Pilih paket soal untuk peserta ini'
                                  }
                                  onChange={(e) =>
                                    assignPackageToParticipants(
                                      [p.participantId],
                                      e.currentTarget.value ? Number(e.currentTarget.value) : null,
                                      schedulePackages().find((pkg) => String(pkg.examId) === e.currentTarget.value)
                                        ?.label || 'Utama',
                                    )
                                  }
                                  class="w-full max-w-[150px] px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-60 disabled:cursor-not-allowed"
                                >
                                  <For each={schedulePackages()}>
                                    {(pkg) => (
                                      <option value={pkg.examId}>
                                        {`Paket ${pkg.label}`}
                                        {att?.examId === pkg.examId ? ' ✓' : ''}
                                      </option>
                                    )}
                                  </For>
                                </select>
                                <div class="mt-1 text-[10px] text-slate-500">
                                  {hasAttemptStarted(p)
                                    ? `Dikerjakan: ${p.attempt?.examLabel || packageLabel(p)}`
                                    : `Dipetakan: ${packageLabel(p)}`}
                                </div>
                              </Show>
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
                                  <div class="flex items-center gap-1 flex-wrap">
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
                                    <Show when={att?.isPaused}>
                                      <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border border-blue-300">
                                        ⏸️ Timer Dijeda
                                      </span>
                                    </Show>
                                    <Show when={att?.isIdle && !att?.isPaused}>
                                      <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-300">
                                        <span class="h-1.5 w-1.5 rounded-full bg-amber-500 animate-ping" />
                                        ⚠️ Idle ({Math.floor((att?.idleSeconds || 0) / 60)}m{' '}
                                        {(att?.idleSeconds || 0) % 60}s)
                                      </span>
                                    </Show>
                                  </div>
                                  <Show when={att?.status === 'IN_PROGRESS' || att?.status === 'LOCKED'}>
                                    <span
                                      class={`text-xs font-mono font-medium flex items-center gap-1 ${
                                        att?.isPaused
                                          ? 'text-blue-700 dark:text-blue-300 font-bold'
                                          : getRemainingSeconds(att) <= 180
                                            ? 'text-rose-600 font-bold animate-pulse'
                                            : getRemainingSeconds(att) <= 600
                                              ? 'text-amber-600 font-semibold'
                                              : 'text-slate-600'
                                      }`}
                                    >
                                      <span>⏱️</span>
                                      <span>
                                        {att?.isPaused
                                          ? `Sisa: ${formatTimer(getRemainingSeconds(att))} (Dijeda)`
                                          : getRemainingSeconds(att) <= 0
                                            ? 'Waktu Habis'
                                            : `Sisa: ${formatTimer(getRemainingSeconds(att))}`}
                                      </span>
                                    </span>
                                    <Show when={att?.currentSectionName}>
                                      <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                                        📂 {att?.currentSectionName}
                                        <Show when={att?.sectionRemainingSeconds != null}>
                                          <span class="font-mono">
                                            · {formatTimer(att?.sectionRemainingSeconds || 0)}
                                          </span>
                                        </Show>
                                      </span>
                                    </Show>
                                  </Show>
                                </div>
                              </Show>
                            </td>

                            <td class="py-3.5 px-4">
                              <Show
                                when={att?.deviceInfo}
                                fallback={<span class="text-xs text-slate-400">Belum terhubung</span>}
                              >
                                <div class="flex flex-col gap-0.5 min-w-0 max-w-[190px]">
                                  <span
                                    class="inline-flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-300 truncate"
                                    title={att ? deviceTooltip(att) : ''}
                                  >
                                    <span class="text-slate-500 dark:text-slate-400 shrink-0">
                                      <DeviceTypeIcon type={att?.deviceInfo?.deviceType} />
                                    </span>
                                    <span class="truncate">{att?.deviceInfo?.label}</span>
                                  </span>
                                  <span class="text-[10px] text-slate-400 font-mono truncate">
                                    {att?.deviceInfo?.screen
                                      ? `${att.deviceInfo.screen.width}×${att.deviceInfo.screen.height}`
                                      : (att?.ipAddress ?? '-')}
                                    {att?.lastHeartbeatAt ? ` · ${formatRelativeHeartbeat(att.lastHeartbeatAt)}` : ''}
                                  </span>
                                  <div class="flex flex-wrap items-center gap-1">
                                    <Show when={att?.deviceInfo?.screen === null}>
                                      <span
                                        class="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 text-[10px] font-bold"
                                        title="Klien ini belum melaporkan kapabilitas perangkat (kemungkinan bundle lama). Minta peserta menutup tab lama atau muat ulang aplikasi."
                                      >
                                        Klien lama
                                      </span>
                                    </Show>
                                    <Show when={att?.deviceInfo?.fullscreenSupported === false}>
                                      <span
                                        class="px-1.5 py-0.5 rounded-full bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-300 text-[10px] font-bold"
                                        title="Perangkat tidak mendukung Fullscreen API (mis. iPhone). Pelanggaran EXIT_FULLSCREEN diabaikan server."
                                      >
                                        Tanpa Fullscreen
                                      </span>
                                    </Show>
                                    <Show when={att?.deviceInfo?.displayMode === 'standalone'}>
                                      <span
                                        class="px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 text-[10px] font-bold"
                                        title="Dibuka sebagai aplikasi (Add to Home Screen / PWA) tanpa toolbar browser."
                                      >
                                        Mode aplikasi
                                      </span>
                                    </Show>
                                    <Show when={att?.deviceInfo?.kiosk?.mode}>
                                      <span
                                        class="px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300 text-[10px] font-bold"
                                        title="Peserta mengerjakan ujian dari aplikasi kiosk SIMAK (Android/iOS)."
                                      >
                                        {kioskTypeLabel(att?.deviceInfo?.kiosk?.type)}
                                      </span>
                                    </Show>
                                    <Show when={att?.deviceInfo?.kiosk?.captureDetected}>
                                      <span
                                        class="px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300 text-[10px] font-bold"
                                        title="Aplikasi kiosk mendeteksi tangkapan layar/recording. Tidak menambah hitungan lock; perlu review pengawas."
                                      >
                                        Tangkapan layar
                                      </span>
                                    </Show>
                                  </div>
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
                                  <Show when={att?.needsReview === true}>
                                    <span
                                      class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-200"
                                      title={`Heartbeat bolong ${att?.heartbeatGapCount || 0}× (gap terbesar ${
                                        att?.lastHeartbeatGapSeconds ?? 0
                                      } dtk). Perlu ditinjau.`}
                                    >
                                      Perlu ditinjau
                                    </span>
                                  </Show>
                                </div>
                              </Show>
                            </td>

                            <td class="py-3.5 px-4 text-right">
                              <div class="inline-flex items-center gap-1.5 flex-wrap justify-end">
                                <Show when={att?.status === 'LOCKED'}>
                                  <Button
                                    size="sm"
                                    variant="primary"
                                    onClick={() => att && handleUnlock(att.id, p.namaLengkap)}
                                    disabled={isSubmittingAction()}
                                    class="bg-amber-500 hover:bg-amber-600 text-white rounded-full text-xs px-3"
                                    title="Buka kunci layar peserta"
                                  >
                                    Buka Kunci
                                  </Button>
                                </Show>

                                <Show when={att?.status === 'IN_PROGRESS'}>
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() =>
                                      att &&
                                      (att.isPaused
                                        ? handleResumeExam(att.id, p.namaLengkap)
                                        : handlePauseExam(att.id, p.namaLengkap))
                                    }
                                    disabled={isSubmittingAction()}
                                    class="bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800 rounded-full text-xs px-2.5"
                                    title={
                                      att?.isPaused ? 'Lanjutkan timer peserta' : 'Jeda ujian dan bekukan timer peserta'
                                    }
                                  >
                                    {att?.isPaused ? 'Lanjutkan' : 'Jeda'}
                                  </Button>
                                </Show>

                                <Show when={p.isEligibleOverride || p.proctorOverride}>
                                  <span
                                    class="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 text-[11px] font-bold border border-emerald-200 dark:border-emerald-800"
                                    title={`Dispensasi Aktif: ${p.overrideReason || p.proctorOverride?.reason || 'Kamera/Browser'}`}
                                  >
                                    Dispensasi
                                  </span>
                                </Show>

                                <DropdownMenu
                                  trigger={<span class="text-lg leading-none tracking-widest">⋯</span>}
                                  triggerAriaLabel={`Aksi pengawas untuk ${p.namaLengkap}`}
                                  triggerClass="min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 p-1 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                                  itemClass="min-h-11 sm:min-h-0"
                                  items={buildParticipantActions(p)}
                                  onOpenChange={setIsParticipantMenuOpen}
                                />
                              </div>
                            </td>
                          </tr>
                        );
                      }}
                    </For>
                  </tbody>
                </table>
              </div>
            </Show>

            {/* TAMPILAN 2: Galeri Kamera Pemantauan Mahasiswa (Webcam Grid Monitoring) */}
            <Show when={proctorViewMode() === 'camera'}>
              <div class="space-y-3">
                <div class="flex items-center justify-between text-xs text-slate-500 bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-200/70 flex-wrap gap-2">
                  <span class="flex items-center gap-1.5 font-medium">
                    <span>📷</span>
                    <span>Galeri Pemantauan Kamera Mahasiswa (Live Grid Monitoring)</span>
                  </span>
                  <span class="font-mono text-[11px] text-emerald-600 dark:text-emerald-400 font-bold">
                    Snapshot Real-Time: Auto Refresh Aktif
                  </span>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  <For
                    each={filteredParticipants()}
                    fallback={
                      <div class="col-span-full py-12 text-center text-slate-400 text-xs">
                        Tidak ada peserta yang cocok dengan filter.
                      </div>
                    }
                  >
                    {(p) => {
                      const att = p.attempt;
                      const isLocked = att?.status === 'LOCKED';
                      const isInProgress = att?.status === 'IN_PROGRESS';
                      const isSubmitted = att?.status === 'SUBMITTED' || att?.status === 'GRADED';
                      const hasViolations = (att?.cheatViolationCount || 0) > 0;
                      const needsAttention = () => attentionSeverityByParticipant().has(p.participantId);

                      return (
                        <div
                          class={`rounded-2xl border transition-all overflow-hidden flex flex-col bg-white dark:bg-slate-900 shadow-sm hover:shadow-md ${
                            needsAttention() || hasViolations
                              ? 'border-rose-400 ring-2 ring-rose-200 dark:ring-rose-950'
                              : isLocked
                                ? 'border-amber-400 ring-2 ring-amber-200 dark:ring-amber-950'
                                : 'border-slate-200/80 dark:border-slate-800'
                          }`}
                        >
                          {/* Webcam Frame Box */}
                          <div class="relative aspect-video bg-slate-950 flex items-center justify-center overflow-hidden">
                            <Show
                              when={p.attempt?.lastWebcamSnapshot}
                              fallback={
                                <div class="w-full h-full bg-gradient-to-tr from-slate-900 to-slate-800 flex items-center justify-center relative">
                                  <span class="text-4xl select-none">
                                    {isSubmitted ? '✅' : isLocked ? '🔒' : isInProgress ? '👨‍🎓' : '⏳'}
                                  </span>
                                </div>
                              }
                            >
                              <img
                                src={p.attempt?.lastWebcamSnapshot || ''}
                                alt={p.namaLengkap}
                                class="w-full h-full object-cover -scale-x-100"
                              />
                            </Show>

                            {/* Status Badge Over Webcam */}
                            <div class="absolute top-2 left-2 flex items-center gap-1 flex-wrap">
                              <Show when={isInProgress}>
                                <span class="px-2 py-0.5 rounded-full bg-emerald-500/90 text-white font-mono text-[10px] font-bold flex items-center gap-1 shadow-sm">
                                  <span class="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                                  LIVE
                                </span>
                              </Show>
                              <Show when={isLocked}>
                                <span class="px-2 py-0.5 rounded-full bg-amber-500 text-white font-bold text-[10px] shadow-sm">
                                  TERKUNCI
                                </span>
                              </Show>
                              <Show when={isSubmitted}>
                                <span class="px-2 py-0.5 rounded-full bg-emerald-600 text-white font-bold text-[10px] shadow-sm">
                                  TERKUMPUL
                                </span>
                              </Show>
                              <Show when={att?.isPaused}>
                                <span class="px-2 py-0.5 rounded-full bg-blue-600 text-white font-bold text-[10px] shadow-sm">
                                  ⏸️ DIJEDA
                                </span>
                              </Show>
                              <Show when={att?.isIdle && !att?.isPaused}>
                                <span class="px-2 py-0.5 rounded-full bg-amber-600 text-white font-bold text-[10px] shadow-sm animate-pulse">
                                  ⚠️ IDLE
                                </span>
                              </Show>
                              <Show when={!att}>
                                <span class="px-2 py-0.5 rounded-full bg-slate-700 text-slate-300 font-bold text-[10px] shadow-sm">
                                  BELUM MULAI
                                </span>
                              </Show>
                            </div>

                            {/* Violations Warning Pill */}
                            <Show when={hasViolations}>
                              <div class="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-rose-600 text-white font-bold text-[10px] shadow-sm animate-pulse">
                                ⚠️ {att?.cheatViolationCount}x Curang
                              </div>
                            </Show>
                            <Show
                              when={needsAttention() && !hasViolations && !isLocked && !att?.isIdle && !att?.isPaused}
                            >
                              <div class="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-rose-500 text-white font-bold text-[10px] shadow-sm">
                                PERLU PENGAWASAN
                              </div>
                            </Show>

                            {/* Info Waktu Snapshot Terakhir di Kiri Bawah */}
                            <Show when={att?.lastWebcamCapturedAt}>
                              <div class="absolute bottom-2 left-2 text-[9px] font-mono bg-black/75 px-1.5 py-0.5 rounded text-slate-300 backdrop-blur-xs flex items-center gap-1">
                                <span>📷</span>
                                <span>
                                  {new Date(att?.lastWebcamCapturedAt || '').toLocaleTimeString('id-ID', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                    second: '2-digit',
                                  })}
                                </span>
                              </div>
                            </Show>

                            {/* Sisa Waktu di Pojok Kanan Bawah */}
                            <Show when={(isInProgress || isLocked) && att}>
                              <div
                                class={`absolute bottom-2 right-2 text-[10px] font-mono px-2 py-0.5 rounded ${
                                  att?.isPaused ? 'bg-blue-900/80 text-blue-200' : 'bg-black/70 text-slate-200'
                                }`}
                              >
                                ⏱️ {formatTimer(getRemainingSeconds(att))}
                                <Show when={att?.isPaused}> (Dijeda)</Show>
                              </div>
                            </Show>
                          </div>

                          {/* Info & Aksi Kartu */}
                          <div class="p-3.5 space-y-2 flex-1 flex flex-col justify-between">
                            <div>
                              <div class="flex items-center justify-between gap-1">
                                <h4
                                  class="font-bold text-xs text-slate-900 dark:text-slate-100 truncate"
                                  title={p.namaLengkap}
                                >
                                  {p.namaLengkap}
                                </h4>
                                <span class="text-[10px] font-mono text-slate-500 shrink-0">{p.nomorPeserta}</span>
                              </div>
                              <Show when={p.accessPin}>
                                <div class="mt-0.5">
                                  <span
                                    class="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300 font-mono text-[10px] font-bold border border-purple-200"
                                    title="PIN Akses Masuk Portal CBT"
                                  >
                                    PIN: {p.accessPin}
                                  </span>
                                </div>
                              </Show>
                              <p class="text-[11px] text-slate-500 truncate mt-0.5">
                                Progres: {att?.answeredCount || 0}/{att?.totalQuestions || '-'} Soal
                              </p>
                            </div>

                            <div class="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-1.5">
                              <label class="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={isParticipantSelected(p.participantId)}
                                  onChange={() => toggleParticipantSelection(p.participantId)}
                                  aria-label={`Pilih ${p.namaLengkap}`}
                                  class="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-2 focus:ring-blue-500/40"
                                />
                                <span>Pilih</span>
                              </label>
                              <Show when={isLocked && att}>
                                <button
                                  type="button"
                                  onClick={() => att && handleUnlock(att.id, p.namaLengkap)}
                                  class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500 hover:bg-amber-600 text-white transition active:scale-95 shadow-xs"
                                >
                                  🔓 Buka Kunci
                                </button>
                              </Show>
                              <Show when={isInProgress && att}>
                                <button
                                  type="button"
                                  onClick={() => att && handlePauseExam(att.id, p.namaLengkap)}
                                  class="px-2 py-1 rounded-full text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 transition"
                                >
                                  ⏸️ Jeda
                                </button>
                              </Show>
                              <button
                                type="button"
                                onClick={() => setInspectParticipant(p)}
                                class="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300 transition active:scale-95 ml-auto"
                              >
                                🔍 Inspeksi
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  </For>
                </div>
              </div>
            </Show>
          </div>
        </Show>

        {/* Modal Tambah Waktu Ujian */}
        <Show when={showExtraTimeModal()}>
          <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fade-in">
            <div class="w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl border border-slate-200/80 space-y-4">
              <h3 class="text-lg font-bold text-slate-900">
                {extraTimeAttemptId()
                  ? 'Tambah Waktu Peserta'
                  : bulkExtraTimeAttemptIds().length > 0
                    ? `Tambah Waktu ${bulkExtraTimeAttemptIds().length} Peserta Terpilih`
                    : 'Tambah Waktu Serentak Seluruh Peserta'}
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
                  disabled={isSubmittingAction() || bulkActionLoading()}
                  class="rounded-full text-xs bg-blue-600 hover:bg-blue-700 text-white"
                >
                  {isSubmittingAction() || bulkActionLoading() ? 'Menyimpan...' : 'Terapkan Tambah Waktu'}
                </Button>
              </div>
            </div>
          </div>
        </Show>

        {/* Modal Konfirmasi Aksi Massal Peserta */}
        <Show when={bulkConfirm()} keyed>
          {(confirm) => {
            const names = () => bulkConfirmNames();
            return (
              <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-fade-in">
                <div class="w-full max-w-lg bg-white dark:bg-slate-900 rounded-3xl p-6 shadow-2xl border border-slate-200/80 dark:border-slate-800 space-y-4">
                  <div class="flex items-start justify-between gap-3">
                    <div>
                      <h3 class="text-lg font-bold text-slate-900 dark:text-white">{confirm.title}</h3>
                      <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">{confirm.message}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setBulkConfirm(null)}
                      disabled={bulkActionLoading()}
                      class="p-1.5 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                      aria-label="Tutup konfirmasi aksi massal"
                    >
                      ✕
                    </button>
                  </div>

                  <div class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-3 text-xs">
                    <p class="font-semibold text-slate-700 dark:text-slate-200">
                      Peserta yang akan diproses ({names().length}):
                    </p>
                    <ul class="mt-1.5 space-y-0.5 text-slate-600 dark:text-slate-300">
                      <For each={names().slice(0, 5)}>{(nama) => <li>• {nama}</li>}</For>
                    </ul>
                    <Show when={names().length > 5}>
                      <p class="mt-1 text-slate-500">+{names().length - 5} peserta lainnya</p>
                    </Show>
                  </div>

                  <Show when={confirm.requireReason}>
                    <div>
                      <label class="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                        Alasan Reset Sesi <span class="text-rose-600">*</span>
                      </label>
                      <textarea
                        rows={3}
                        value={bulkReason()}
                        onInput={(e) => setBulkReason(e.currentTarget.value)}
                        placeholder="Contoh: Peserta salah memilih paket sesi ujian"
                        spellcheck={false}
                        autocorrect="off"
                        autocapitalize="off"
                        autocomplete="off"
                        class="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                      />
                      <p class="text-[11px] text-slate-500 mt-1">
                        Minimal 3 karakter. Tindakan ini menghapus jawaban peserta.
                      </p>
                    </div>
                  </Show>

                  <Show when={confirm.danger}>
                    <p class="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-[11px] text-rose-700 dark:text-rose-300">
                      Tindakan ini tidak dapat dibatalkan. Pastikan pilihan peserta sudah benar.
                    </p>
                  </Show>

                  <div class="flex items-center justify-end gap-2 pt-1">
                    <Button
                      variant="secondary"
                      onClick={() => setBulkConfirm(null)}
                      disabled={bulkActionLoading()}
                      class="rounded-full text-xs"
                    >
                      Batal
                    </Button>
                    <Button
                      onClick={() =>
                        runBulkAction(confirm.action, {
                          attemptIds: confirm.attemptIds,
                          participantIds: confirm.participantIds,
                          reason: confirm.requireReason ? bulkReason().trim() : undefined,
                        })
                      }
                      disabled={bulkActionLoading() || (confirm.requireReason && bulkReason().trim().length < 3)}
                      class={`rounded-full text-xs text-white ${
                        confirm.danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-blue-600 hover:bg-blue-700'
                      }`}
                    >
                      {bulkActionLoading()
                        ? 'Memproses...'
                        : `${BULK_ACTION_LABEL[confirm.action]} ${
                            confirm.action === 'REMOVE_PARTICIPANT'
                              ? confirm.participantIds.length
                              : confirm.attemptIds.length
                          } Peserta`}
                    </Button>
                  </div>
                </div>
              </div>
            );
          }}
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
                        placeholder={`NIM202400306\nNIM202400307\n\natau format CSV (NIM, Nama, Email):\nNIM202400306, Mahasiswa 306, mhs306@politekniksorowako.ac.id\nNIM202400307, Mahasiswa 307, mhs307@politekniksorowako.ac.id`}
                        value={bulkRawText()}
                        onInput={(e) => setBulkRawText(e.currentTarget.value)}
                        spellcheck={false}
                        autocorrect="off"
                        autocapitalize="off"
                        autocomplete="off"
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
                      <label class="block font-semibold text-slate-700 mb-1">
                        NIM / Nomor Peserta:
                        <Show when={newTipePeserta() === 'MAHASISWA'}>
                          <span class="text-slate-400 font-normal ml-1">
                            (Ketik NIM / nama untuk pencarian otomatis)
                          </span>
                        </Show>
                      </label>
                      <div class="relative">
                        <input
                          type="text"
                          placeholder={
                            newTipePeserta() === 'MAHASISWA'
                              ? 'Contoh: NIM202400306 atau nama'
                              : 'Contoh: 2101002 atau PMB-2026-09'
                          }
                          value={newNomorPeserta()}
                          onInput={(e) => {
                            const val = e.currentTarget.value;
                            setNewNomorPeserta(val);
                            setNewMahasiswaId(null);
                            if (newTipePeserta() === 'MAHASISWA') {
                              searchStudents(val);
                            }
                          }}
                          class="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl font-mono focus:ring-2 focus:ring-blue-500/20"
                          required
                        />
                        <Show when={isSearchingStudents()}>
                          <div class="absolute right-3 top-2.5 text-xs text-slate-400">⏳</div>
                        </Show>

                        {/* Dropdown Hasil Pencarian Mahasiswa */}
                        <Show when={newTipePeserta() === 'MAHASISWA' && studentCandidates().length > 0}>
                          <div class="absolute left-0 right-0 top-full mt-1 max-h-48 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-lg z-30 divide-y divide-slate-100">
                            <For each={studentCandidates()}>
                              {(cand) => (
                                <button
                                  type="button"
                                  onClick={() => selectStudentCandidate(cand)}
                                  class="w-full text-left px-3.5 py-2 hover:bg-blue-50 transition flex items-center justify-between gap-2"
                                >
                                  <div>
                                    <div class="font-bold text-slate-900 text-xs">
                                      {cand.nim} — {cand.nama}
                                    </div>
                                    <div class="text-[11px] text-slate-500">
                                      {cand.prodi} • {cand.email || 'Tanpa Email'}
                                    </div>
                                  </div>
                                  <span class="text-[10px] px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-semibold shrink-0">
                                    Pilih
                                  </span>
                                </button>
                              )}
                            </For>
                          </div>
                        </Show>
                      </div>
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
                        onChange={(e) => {
                          setNewTipePeserta(e.currentTarget.value as 'MAHASISWA' | 'PMB' | 'EXTERNAL');
                          setStudentCandidates([]);
                          setNewMahasiswaId(null);
                        }}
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

              <Show when={!loadingLogs() && cheatLogs().length > 0}>
                <div class="grid grid-cols-3 gap-2">
                  <div class="rounded-xl bg-slate-50 border border-slate-200/60 p-2.5">
                    <div class="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">Total di luar</div>
                    <div class="text-sm font-bold font-mono text-slate-800">
                      {formatCheatDuration(cheatSummary().totalAwayMs)}
                    </div>
                  </div>
                  <div class="rounded-xl bg-slate-50 border border-slate-200/60 p-2.5">
                    <div class="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">Pelanggaran</div>
                    <div class="text-sm font-bold font-mono text-slate-800">{cheatSummary().violationCount}×</div>
                  </div>
                  <div class="rounded-xl bg-slate-50 border border-slate-200/60 p-2.5">
                    <div class="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">Terlama</div>
                    <div class="text-sm font-bold font-mono text-slate-800">
                      {formatCheatDuration(cheatSummary().longestAwayMs)}
                    </div>
                  </div>
                </div>
              </Show>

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
                          <div class="flex items-center justify-between gap-2">
                            <span
                              class={`font-bold font-mono ${
                                log.eventType === 'RETURN_TO_EXAM'
                                  ? 'text-emerald-700'
                                  : log.metadata?.autoRebind === true
                                    ? 'text-sky-700'
                                    : 'text-slate-800'
                              }`}
                            >
                              {cheatLogLabel(log)}
                            </span>
                            <span class="text-slate-400 text-[11px] whitespace-nowrap">
                              {new Date(log.createdAt).toLocaleTimeString('id-ID')}
                            </span>
                          </div>
                          <p class="text-slate-600">{log.keterangan}</p>
                          <Show when={cheatLogDurationMs(log) !== null}>
                            <span class="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                              ⏱ {formatCheatDuration(cheatLogDurationMs(log) as number)} di luar ujian
                            </span>
                          </Show>
                          <Show when={cheatLogLockedDurationMs(log) !== null}>
                            <span class="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                              ⏳ {formatCheatDuration(cheatLogLockedDurationMs(log) as number)} terkunci menunggu
                              pengawas
                            </span>
                          </Show>
                          <Show when={log.metadata?.durationMismatch === true}>
                            <span class="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                              Perkiraan (data klien tidak konsisten)
                            </span>
                          </Show>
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

        {/* Modal Pengaturan Batasan Proctor & Browser */}
        <Show when={showSecurityModal()}>
          <div class="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-fade-in">
            <div class="bg-white dark:bg-slate-900 w-full max-w-2xl rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[90vh]">
              {/* Modal Header */}
              <div class="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <div class="flex items-center gap-3">
                  <div class="w-10 h-10 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-lg font-bold">
                    🛡️
                  </div>
                  <div>
                    <h3 class="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                      Pengaturan Batasan Proctor & Browser
                    </h3>
                    <p class="text-xs text-slate-500">
                      Konfigurasi kebijakan keamanan ruang ujian dan deteksi kecurangan real-time.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSecurityModal(false)}
                  class="p-1.5 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                >
                  ✕
                </button>
              </div>

              {/* Modal Body */}
              <div class="p-5 sm:p-6 overflow-y-auto space-y-6 text-xs sm:text-sm">
                {/* BAGIAN 1: BROWSER YANG DIPERKENANKAN */}
                <div class="space-y-3">
                  <div class="flex items-center justify-between flex-wrap gap-2">
                    <div>
                      <h4 class="font-bold text-slate-900 dark:text-white flex items-center gap-2 text-xs sm:text-sm">
                        <span>🌐</span> Jenis Browser yang Diperkenankan
                      </h4>
                      <p class="text-xs text-slate-500">
                        Peserta yang membuka ujian selain dari browser yang dicentang akan ditolak masuk.
                      </p>
                    </div>
                    {/* Quick presets */}
                    <div class="flex items-center gap-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() => handleSetBrowserPreset('all')}
                        class="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 text-[11px]"
                      >
                        Semua
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSetBrowserPreset('standard')}
                        class="px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 font-semibold text-[11px]"
                      >
                        Standar Desktop
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSetBrowserPreset('seb_only')}
                        class="px-2.5 py-1 rounded-full bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300 font-semibold text-[11px]"
                      >
                        Hanya SEB
                      </button>
                    </div>
                  </div>

                  {/* Browser Grid */}
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {/* Chrome */}
                    <label class="flex items-center justify-between p-3 rounded-2xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition">
                      <div class="flex items-center gap-2.5">
                        <span class="text-lg">🟡</span>
                        <div>
                          <div class="font-semibold text-slate-900 dark:text-white text-xs">Google Chrome</div>
                          <div class="text-[11px] text-slate-400">Desktop v90+</div>
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={secAllowedBrowsers().includes('CHROME')}
                        onChange={() => handleToggleBrowser('CHROME')}
                        class="w-4 h-4 rounded text-blue-600"
                      />
                    </label>

                    {/* Edge */}
                    <label class="flex items-center justify-between p-3 rounded-2xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition">
                      <div class="flex items-center gap-2.5">
                        <span class="text-lg">🔵</span>
                        <div>
                          <div class="font-semibold text-slate-900 dark:text-white text-xs">Microsoft Edge</div>
                          <div class="text-[11px] text-slate-400">Chromium v90+</div>
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={secAllowedBrowsers().includes('EDGE')}
                        onChange={() => handleToggleBrowser('EDGE')}
                        class="w-4 h-4 rounded text-blue-600"
                      />
                    </label>

                    {/* Firefox */}
                    <label class="flex items-center justify-between p-3 rounded-2xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition">
                      <div class="flex items-center gap-2.5">
                        <span class="text-lg">🦊</span>
                        <div>
                          <div class="font-semibold text-slate-900 dark:text-white text-xs">Mozilla Firefox</div>
                          <div class="text-[11px] text-slate-400">Quantum v90+</div>
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={secAllowedBrowsers().includes('FIREFOX')}
                        onChange={() => handleToggleBrowser('FIREFOX')}
                        class="w-4 h-4 rounded text-blue-600"
                      />
                    </label>

                    {/* Safari */}
                    <label class="flex items-center justify-between p-3 rounded-2xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition">
                      <div class="flex items-center gap-2.5">
                        <span class="text-lg">🧭</span>
                        <div>
                          <div class="font-semibold text-slate-900 dark:text-white text-xs">Apple Safari</div>
                          <div class="text-[11px] text-slate-400">macOS Safari 14+</div>
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={secAllowedBrowsers().includes('SAFARI')}
                        onChange={() => handleToggleBrowser('SAFARI')}
                        class="w-4 h-4 rounded text-blue-600"
                      />
                    </label>

                    {/* SEB */}
                    <label class="col-span-1 sm:col-span-2 flex items-center justify-between p-3 rounded-2xl border border-purple-200 dark:border-purple-800 bg-purple-50/40 dark:bg-purple-950/20 cursor-pointer transition">
                      <div class="flex items-center gap-2.5">
                        <span class="text-lg">🔒</span>
                        <div>
                          <div class="font-semibold text-purple-900 dark:text-purple-200 text-xs flex items-center gap-2">
                            <span>Safe Exam Browser (SEB)</span>
                            <span class="px-2 py-0.5 rounded-full text-[10px] bg-purple-200 text-purple-800 font-bold">
                              Kiosk Mode
                            </span>
                          </div>
                          <div class="text-[11px] text-purple-700/80 dark:text-purple-300/70">
                            Wajib menggunakan aplikasi SEB resmi terinstal pada laptop peserta (kiosk terkunci tanpa
                            taskbar).
                          </div>
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={secAllowedBrowsers().includes('SEB')}
                        onChange={() => handleToggleBrowser('SEB')}
                        class="w-4 h-4 rounded text-purple-600"
                      />
                    </label>
                  </div>

                  {/* Blokir Mobile */}
                  <label class="flex items-center gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/80 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={secBlockMobile()}
                      onChange={(e) => setSecBlockMobile(e.currentTarget.checked)}
                      class="w-4 h-4 rounded text-blue-600"
                    />
                    <div class="text-xs">
                      <span class="font-semibold text-slate-900 dark:text-white">
                        Tolak Perangkat Seluler (Smartphone / Tablet)
                      </span>
                      <p class="text-slate-500 text-[11px]">
                        Hanya perkenankan laptop/PC desktop dengan keyboard fisik dan layar standar.
                      </p>
                      <Show when={secBlockMobile()}>
                        <p class="text-amber-600 dark:text-amber-400 text-[10px] flex items-start gap-1 mt-0.5">
                          <span aria-hidden="true">⚠️</span>
                          <span>
                            Opsi ini juga menolak iPhone/iPad. Matikan bila peserta boleh memakai ponsel — layar penuh
                            tidak tersedia di iPhone.
                          </span>
                        </p>
                      </Show>
                    </div>
                  </label>
                </div>

                <hr class="border-slate-100 dark:border-slate-800" />

                {/* BAGIAN 2: BATASAN PELANGGARAN */}
                <div class="space-y-3">
                  <div>
                    <h4 class="font-bold text-slate-900 dark:text-white flex items-center gap-2 text-xs sm:text-sm">
                      <span>⚖️</span> Batasan Pelanggaran & Toleransi
                    </h4>
                    <p class="text-xs text-slate-500">
                      Tentukan berapa kali peserta diizinkan berpindah tab/jendela sebelum layar ujian otomatis
                      terkunci.
                    </p>
                  </div>

                  <div class="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-200 dark:border-slate-700/80 space-y-3">
                    <div class="flex items-center justify-between">
                      <span class="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Batas Maksimum Pelanggaran (Alt-Tab / Blur):
                      </span>
                      <span class="font-mono text-xs font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 rounded-lg border border-blue-200 dark:border-blue-800">
                        {secMaxCheatViolations() === 0
                          ? '0x (Tanpa Toleransi / Langsung Kunci)'
                          : `${secMaxCheatViolations()} Kali`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="10"
                      step="1"
                      value={secMaxCheatViolations()}
                      onInput={(e) => setSecMaxCheatViolations(Number(e.currentTarget.value))}
                      class="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
                    />
                    <div class="flex justify-between text-[10px] text-slate-400 font-medium">
                      <span>0 (Langsung Kunci)</span>
                      <span>3x</span>
                      <span>5x (Rekomendasi)</span>
                      <span>10x (Fleksibel)</span>
                    </div>
                  </div>
                </div>

                <hr class="border-slate-100 dark:border-slate-800" />

                {/* BAGIAN 3: FITUR KEAMANAN & PENGAWASAN AKTIF */}
                <div class="space-y-3">
                  <div>
                    <h4 class="font-bold text-slate-900 dark:text-white flex items-center gap-2 text-xs sm:text-sm">
                      <span>🔒</span> Fitur Keamanan & Pengawasan Aktif
                    </h4>
                    <p class="text-xs text-slate-500">
                      Enforcement keamanan yang berjalan otomatis pada browser peserta selama ujian berlangsung.
                    </p>
                  </div>

                  <div class="space-y-2.5">
                    {/* Fullscreen */}
                    <label class="flex items-start justify-between p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition">
                      <div class="space-y-0.5 pr-4">
                        <div class="font-semibold text-slate-900 dark:text-white text-xs flex items-center gap-1.5">
                          <span>🖥️</span>
                          <span>Wajibkan Mode Layar Penuh (Fullscreen Lock)</span>
                        </div>
                        <p class="text-[11px] text-slate-500">
                          Ujian wajib dibuka dalam fullscreen API. Menekan tombol Escape atau keluar fullscreen dicatat
                          sebagai pelanggaran.
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={secRequireFullscreen()}
                        onChange={(e) => setSecRequireFullscreen(e.currentTarget.checked)}
                        class="w-4 h-4 rounded text-blue-600 mt-1"
                      />
                    </label>

                    {/* Disable Right Click & Copy */}
                    <label class="flex items-start justify-between p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition">
                      <div class="space-y-0.5 pr-4">
                        <div class="font-semibold text-slate-900 dark:text-white text-xs flex items-center gap-1.5">
                          <span>🚫</span>
                          <span>Blokir Klik Kanan, Salin Teks, & Inspect Element</span>
                        </div>
                        <p class="text-[11px] text-slate-500">
                          Mencegah menu context (klik kanan), kombinasi Ctrl+C / Ctrl+V, serta tombol Developer Tools
                          (F12, Ctrl+Shift+I).
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={secDisableRightClick()}
                        onChange={(e) => setSecDisableRightClick(e.currentTarget.checked)}
                        class="w-4 h-4 rounded text-blue-600 mt-1"
                      />
                    </label>

                    {/* Prevent App Switch / Blur */}
                    <label class="flex items-start justify-between p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition">
                      <div class="space-y-0.5 pr-4">
                        <div class="font-semibold text-slate-900 dark:text-white text-xs flex items-center gap-1.5">
                          <span>🪟</span>
                          <span>Pencegahan Berbagi Layar & Pindah Aplikasi (Blur Detection)</span>
                        </div>
                        <p class="text-[11px] text-slate-500">
                          Mendeteksi saat jendela browser kehilangan fokus ke aplikasi lain atau software
                          screen-sharing.
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={secPreventAppSwitch()}
                        onChange={(e) => setSecPreventAppSwitch(e.currentTarget.checked)}
                        class="w-4 h-4 rounded text-blue-600 mt-1"
                      />
                    </label>

                    {/* Screen Capture Prevention */}
                    <label class="flex items-start justify-between p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition">
                      <div class="space-y-0.5 pr-4">
                        <div class="font-semibold text-slate-900 dark:text-white text-xs flex items-center gap-1.5">
                          <span>📸</span>
                          <span>Pencegahan Tangkapan / Rekam Layar (Capture Prevention)</span>
                        </div>
                        <p class="text-[11px] text-slate-500">
                          Mendeteksi tombol PrintScreen / Win+Shift+S dan mengosongkan clipboard otomatis jika terjadi
                          tangkapan layar.
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={secPreventScreenCapture()}
                        onChange={(e) => setSecPreventScreenCapture(e.currentTarget.checked)}
                        class="w-4 h-4 rounded text-blue-600 mt-1"
                      />
                    </label>

                    {/* Camera Monitoring */}
                    <label class="flex items-start justify-between p-3.5 rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50/30 dark:bg-amber-950/20 hover:bg-amber-50/50 cursor-pointer transition">
                      <div class="space-y-0.5 pr-4">
                        <div class="font-semibold text-amber-900 dark:text-amber-200 text-xs flex items-center gap-1.5">
                          <span>📷</span>
                          <span>Aktifkan Pengawasan Kamera (Webcam Monitoring)</span>
                        </div>
                        <p class="text-[11px] text-amber-700/80 dark:text-amber-300/70">
                          Peserta wajib memberikan izin kamera depan saat masuk ujian untuk memvalidasi keberadaan
                          peserta dan mencegah joki ujian.
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={secRequireCamera()}
                        onChange={(e) => setSecRequireCamera(e.currentTarget.checked)}
                        class="w-4 h-4 rounded text-amber-600 mt-1"
                      />
                    </label>

                    {/* Wajib Mode Terang */}
                    <label class="flex items-start justify-between p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition">
                      <div class="space-y-0.5 pr-4">
                        <div class="font-semibold text-slate-900 dark:text-white text-xs flex items-center gap-1.5">
                          <span aria-hidden="true">☀️</span>
                          <span>Wajibkan Mode Terang (Light Mode)</span>
                        </div>
                        <p class="text-[11px] text-slate-500">
                          Peserta tidak dapat mengaktifkan mode gelap selama ujian. Preferensi tema pribadi peserta
                          tidak diubah dan kembali seperti semula setelah keluar ujian.
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={secForceLightMode()}
                        onChange={(e) => setSecForceLightMode(e.currentTarget.checked)}
                        class="w-4 h-4 rounded text-amber-600 mt-1"
                      />
                    </label>

                    {/* Auto-Freeze Idle Timer */}
                    <div class="p-3.5 rounded-2xl border border-blue-200 dark:border-blue-800 bg-blue-50/30 dark:bg-blue-950/20 space-y-3">
                      <label class="flex items-start justify-between cursor-pointer">
                        <div class="space-y-0.5 pr-4">
                          <div class="font-semibold text-blue-950 dark:text-blue-200 text-xs flex items-center gap-1.5">
                            <span>⏸️</span>
                            <span>Auto-Freeze Timer Peserta Terputus / Idle</span>
                          </div>
                          <p class="text-[11px] text-blue-700/80 dark:text-blue-300/70">
                            Otomatis membekukan sisa durasi ujian peserta jika tidak ada sinyal aktivitas (heartbeat
                            terputus akibat kendala jaringan/laptop mati), sehingga sisa waktu tidak terbuang sia-sia.
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={secAutoFreezeIdleTimer()}
                          onChange={(e) => setSecAutoFreezeIdleTimer(e.currentTarget.checked)}
                          class="w-4 h-4 rounded text-blue-600 mt-1"
                        />
                      </label>
                      <Show when={secAutoFreezeIdleTimer()}>
                        <div class="pt-2 border-t border-blue-100 dark:border-blue-900/40 flex items-center justify-between text-xs">
                          <span class="text-blue-900 dark:text-blue-300 font-medium">Batas Waktu Tanpa Aktivitas:</span>
                          <div class="flex items-center gap-2">
                            <input
                              type="number"
                              min="30"
                              max="600"
                              step="15"
                              value={secIdleThresholdSeconds()}
                              onInput={(e) => setSecIdleThresholdSeconds(Number(e.currentTarget.value) || 120)}
                              class="w-20 px-2.5 py-1 text-center font-bold text-xs rounded-lg border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                            />
                            <span class="text-slate-500 text-[11px]">
                              detik (~{(secIdleThresholdSeconds() / 60).toFixed(1)} menit)
                            </span>
                          </div>
                        </div>
                      </Show>
                    </div>
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div class="p-4 sm:p-5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-850 flex items-center justify-between gap-3">
                <div class="text-[11px] text-slate-500">
                  Perubahan langsung berlaku untuk seluruh peserta sesi ini secara real-time.
                </div>
                <div class="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowSecurityModal(false)}
                    class="px-4 py-2 rounded-full text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 transition"
                  >
                    Batal
                  </button>
                  <Button
                    type="button"
                    onClick={handleSaveSecuritySettings}
                    disabled={isSavingSecurity()}
                    class="rounded-full text-xs bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                  >
                    {isSavingSecurity() ? 'Menyimpan Pengaturan...' : 'Simpan Pengaturan Proctor'}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </Show>

        {/* Modal Inspeksi Detail & Pengawasan Kamera Peserta */}
        <Show when={inspectParticipant()}>
          {(p) => {
            const att = p().attempt;
            const isLocked = att?.status === 'LOCKED';
            const isInProgress = att?.status === 'IN_PROGRESS';
            const isSubmitted = att?.status === 'SUBMITTED' || att?.status === 'GRADED';
            const hasViolations = (att?.cheatViolationCount || 0) > 0;

            return (
              <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
                <div class="relative w-full max-w-2xl rounded-3xl bg-white dark:bg-slate-900 shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[90vh]">
                  {/* Header */}
                  <div class="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <div>
                      <h3 class="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                        <span>📷</span>
                        <span>Inspeksi Kamera & Sesi Peserta</span>
                      </h3>
                      <p class="text-xs text-slate-500 mt-0.5">
                        {p().namaLengkap} • <span class="font-mono">{p().nomorPeserta}</span>
                        {p().instansiAtauProdi ? ` • ${p().instansiAtauProdi}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setInspectParticipant(null)}
                      class="text-slate-400 hover:text-slate-600 text-xl p-1"
                    >
                      ✕
                    </button>
                  </div>

                  {/* Body Content */}
                  <div class="p-5 space-y-4 overflow-y-auto">
                    {/* Simulated / Live Camera Feed */}
                    <div class="relative aspect-video rounded-2xl bg-slate-950 flex flex-col items-center justify-center overflow-hidden border border-slate-800">
                      <Show
                        when={p().attempt?.lastWebcamSnapshot}
                        fallback={
                          <div class="text-center space-y-2 select-none">
                            <span class="text-6xl">
                              {isSubmitted ? '✅' : isLocked ? '🔒' : isInProgress ? '👨‍🎓' : '⏳'}
                            </span>
                            <div class="text-xs font-mono text-slate-400">
                              {isInProgress
                                ? 'Menunggu Snapshot Kamera Peserta...'
                                : isLocked
                                  ? 'Layar Terkunci'
                                  : isSubmitted
                                    ? 'Ujian Selesai'
                                    : 'Belum Memulai Ujian'}
                            </div>
                          </div>
                        }
                      >
                        <img
                          src={p().attempt?.lastWebcamSnapshot || ''}
                          alt={p().namaLengkap}
                          class="w-full h-full object-cover -scale-x-100"
                        />
                      </Show>

                      {/* Status Badges Overlay */}
                      <div class="absolute top-3 left-3 flex items-center gap-2">
                        <span
                          class={`px-2.5 py-1 rounded-full text-[11px] font-bold shadow-xs ${
                            isInProgress
                              ? 'bg-emerald-500 text-white flex items-center gap-1.5'
                              : isLocked
                                ? 'bg-amber-500 text-white'
                                : isSubmitted
                                  ? 'bg-blue-600 text-white'
                                  : 'bg-slate-700 text-slate-300'
                          }`}
                        >
                          <Show when={isInProgress}>
                            <span class="w-2 h-2 rounded-full bg-white animate-pulse" />
                          </Show>
                          {isInProgress
                            ? 'KAMERA LIVE'
                            : isLocked
                              ? 'TERKUNCI'
                              : isSubmitted
                                ? 'TERKUMPUL'
                                : 'BELUM MULAI'}
                        </span>

                        <Show when={hasViolations}>
                          <span class="px-2.5 py-1 rounded-full bg-rose-600 text-white font-bold text-[11px] shadow-xs">
                            ⚠️ {att?.cheatViolationCount}x Pelanggaran
                          </span>
                        </Show>
                      </div>

                      <div class="absolute bottom-3 left-3 right-3 flex items-center justify-between text-[11px] font-mono text-slate-300 bg-black/75 backdrop-blur-xs px-3 py-1.5 rounded-xl border border-white/10">
                        <span>IP: {att?.ipAddress || '127.0.0.1 (Local)'}</span>
                        <Show when={att?.lastWebcamCapturedAt}>
                          <span>
                            Foto:{' '}
                            {new Date(att?.lastWebcamCapturedAt || '').toLocaleTimeString('id-ID', {
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })}
                          </span>
                        </Show>
                        <span>Sisa Waktu: {att ? formatTimer(getRemainingSeconds(att)) : '-'}</span>
                      </div>
                    </div>

                    {/* Participant Details Grid */}
                    <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-700/50">
                        <span class="text-[10px] text-slate-500 uppercase font-semibold">Progres Soal</span>
                        <div class="text-sm font-bold text-slate-800 dark:text-slate-200 mt-1">
                          {att?.answeredCount || 0} / {att?.totalQuestions || '-'}
                        </div>
                      </div>
                      <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-700/50">
                        <span class="text-[10px] text-slate-500 uppercase font-semibold">Toleransi Curang</span>
                        <div class="text-sm font-bold text-slate-800 dark:text-slate-200 mt-1">
                          {att?.cheatViolationCount || 0} / {data()?.schedule.maxCheatViolations ?? 3}x
                        </div>
                      </div>
                      <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-700/50">
                        <span class="text-[10px] text-slate-500 uppercase font-semibold">Tipe Peserta</span>
                        <div class="text-sm font-bold text-slate-800 dark:text-slate-200 mt-1">{p().tipePeserta}</div>
                      </div>
                      <div class="p-3 rounded-xl bg-action/5 dark:bg-action/10 border border-action/20">
                        <span class="text-[10px] text-slate-500 uppercase font-semibold">Paket Soal</span>
                        <div class="text-sm font-bold text-action dark:text-action-light mt-1 truncate">
                          {packageLabel(p())}
                        </div>
                      </div>
                      <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-700/50 min-w-0">
                        <span class="text-[10px] text-slate-500 uppercase font-semibold">Perangkat</span>
                        <div
                          class="text-sm font-bold text-slate-800 dark:text-slate-200 mt-1 flex items-center gap-1.5 min-w-0"
                          title={att ? deviceTooltip(att) : ''}
                        >
                          <span class="text-slate-500 dark:text-slate-400 shrink-0">
                            <DeviceTypeIcon type={att?.deviceInfo?.deviceType} />
                          </span>
                          <span class="truncate">{att?.deviceInfo?.label || 'Belum terhubung'}</span>
                        </div>
                        <div class="text-[10px] text-slate-400 font-mono mt-0.5 truncate">
                          {att?.ipAddress || '-'}
                          {att?.deviceInfo?.screen
                            ? ` · ${att.deviceInfo.screen.width}×${att.deviceInfo.screen.height}`
                            : ''}
                        </div>
                        <div class="flex flex-wrap items-center gap-1 mt-1">
                          <Show when={att?.deviceInfo?.kiosk?.mode}>
                            <span
                              class="px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300 text-[10px] font-bold"
                              title="Peserta mengerjakan ujian dari aplikasi kiosk SIMAK (Android/iOS)."
                            >
                              {kioskTypeLabel(att?.deviceInfo?.kiosk?.type)}
                            </span>
                          </Show>
                          <Show when={att?.deviceInfo?.kiosk?.captureDetected}>
                            <span
                              class="px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300 text-[10px] font-bold"
                              title="Aplikasi kiosk mendeteksi tangkapan layar/recording."
                            >
                              Tangkapan layar
                            </span>
                          </Show>
                        </div>
                      </div>
                    </div>

                    {/* Identitas Perangkat */}
                    <Show when={att?.deviceInfo}>
                      <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-700/50">
                        <div class="flex items-center justify-between mb-2">
                          <span class="text-[10px] text-slate-500 uppercase font-semibold">Identitas Perangkat</span>
                          <span class="text-[10px] text-slate-400">
                            Heartbeat: {formatRelativeHeartbeat(att?.lastHeartbeatAt)}
                          </span>
                        </div>
                        <dl class="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1.5 text-xs">
                          <div class="min-w-0">
                            <dt class="text-slate-400 text-[10px]">Tipe</dt>
                            <dd class="font-medium text-slate-700 dark:text-slate-200 capitalize">
                              {att?.deviceInfo?.deviceType}
                            </dd>
                          </div>
                          <div class="min-w-0">
                            <dt class="text-slate-400 text-[10px]">OS</dt>
                            <dd class="font-medium text-slate-700 dark:text-slate-200 truncate">
                              {att?.deviceInfo?.os?.name}
                              {att?.deviceInfo?.os?.version ? ` ${att.deviceInfo.os.version}` : ''}
                            </dd>
                          </div>
                          <div class="min-w-0">
                            <dt class="text-slate-400 text-[10px]">Browser</dt>
                            <dd class="font-medium text-slate-700 dark:text-slate-200 truncate">
                              {att?.deviceInfo?.browser?.name}
                              {att?.deviceInfo?.browser?.version ? ` ${att.deviceInfo.browser.version}` : ''}
                            </dd>
                          </div>
                          <div class="min-w-0">
                            <dt class="text-slate-400 text-[10px]">Layar</dt>
                            <dd class="font-medium text-slate-700 dark:text-slate-200">
                              {att?.deviceInfo?.screen
                                ? `${att.deviceInfo.screen.width}×${att.deviceInfo.screen.height} @${att.deviceInfo.screen.dpr}x`
                                : '-'}
                            </dd>
                          </div>
                          <div class="min-w-0">
                            <dt class="text-slate-400 text-[10px]">Timezone</dt>
                            <dd class="font-medium text-slate-700 dark:text-slate-200 truncate">
                              {att?.deviceInfo?.timezone || '-'}
                            </dd>
                          </div>
                          <div class="min-w-0">
                            <dt class="text-slate-400 text-[10px]">IP</dt>
                            <dd class="font-medium text-slate-700 dark:text-slate-200 font-mono truncate">
                              {att?.ipAddress || '-'}
                            </dd>
                          </div>
                          <div class="min-w-0 col-span-2 sm:col-span-3">
                            <dt class="text-slate-400 text-[10px]">User Agent</dt>
                            <dd
                              class="font-medium text-slate-600 dark:text-slate-300 font-mono text-[10px] break-all line-clamp-2"
                              title={att?.userAgent || ''}
                            >
                              {att?.userAgent || '-'}
                            </dd>
                          </div>
                        </dl>
                      </div>
                    </Show>

                    {/* Alasan Terkunci jika ada */}
                    <Show when={isLocked && att?.lockReason}>
                      <div class="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200">
                        <span class="font-bold">Alasan Layar Terkunci: </span>
                        {att?.lockReason}
                      </div>
                    </Show>
                  </div>

                  {/* Actions Footer */}
                  <div class="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-850 flex items-center justify-between gap-2 flex-wrap">
                    <div class="flex items-center gap-2 flex-wrap">
                      <Show when={isLocked && att}>
                        <button
                          type="button"
                          onClick={() => {
                            const curAtt = att;
                            const curNama = p().namaLengkap;
                            setInspectParticipant(null);
                            if (curAtt) handleUnlock(curAtt.id, curNama);
                          }}
                          class="px-3 py-1.5 rounded-full text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white transition active:scale-95 shadow-xs"
                        >
                          Buka Kunci Layar
                        </button>
                      </Show>
                      <Show when={isInProgress && att}>
                        <button
                          type="button"
                          onClick={() => {
                            const curAtt = att;
                            const curNama = p().namaLengkap;
                            setInspectParticipant(null);
                            if (curAtt) handlePauseExam(curAtt.id, curNama);
                          }}
                          class="px-3 py-1.5 rounded-full text-xs font-medium bg-slate-200 hover:bg-slate-300 text-slate-800 transition"
                        >
                          Jeda Ujian
                        </button>
                      </Show>

                      <DropdownMenu
                        trigger={
                          <span class="inline-flex items-center gap-1.5 text-xs font-semibold">
                            Opsi Peserta
                            <span class="text-base leading-none tracking-widest">⋯</span>
                          </span>
                        }
                        triggerAriaLabel={`Aksi pengawas untuk ${p().namaLengkap}`}
                        triggerClass="min-h-11 sm:min-h-9 px-3 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                        itemClass="min-h-11 sm:min-h-0"
                        items={buildParticipantActions(p()).map((item) =>
                          item.separator
                            ? item
                            : {
                                ...item,
                                onClick: () => {
                                  setInspectParticipant(null);
                                  item.onClick?.();
                                },
                              },
                        )}
                        onOpenChange={setIsParticipantMenuOpen}
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => setInspectParticipant(null)}
                      class="px-4 py-1.5 rounded-full text-xs font-semibold text-slate-600 hover:bg-slate-200 transition ml-auto"
                    >
                      Tutup
                    </button>
                  </div>
                </div>
              </div>
            );
          }}
        </Show>

        {/* Modal Dispensasi Batasan Proctor Peserta */}
        <Show when={showOverrideModal()}>
          <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fade-in">
            <div class="w-full max-w-lg bg-white dark:bg-slate-900 rounded-3xl p-6 shadow-2xl border border-slate-200/80 dark:border-slate-800 space-y-4">
              <div class="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                <div class="flex items-center gap-2">
                  <span class="w-8 h-8 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 flex items-center justify-center font-bold text-sm">
                    🛡️
                  </span>
                  <h3 class="text-base font-bold text-slate-900 dark:text-white">Dispensasi Batasan Proctor</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowOverrideModal(false)}
                  class="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-lg"
                >
                  ✕
                </button>
              </div>

              <div class="p-3.5 bg-blue-50 dark:bg-blue-950/30 rounded-2xl border border-blue-200 dark:border-blue-900 text-xs text-blue-900 dark:text-blue-200 space-y-1">
                <p class="font-bold">Izin Khusus / Bypass Keamanan untuk Peserta Terkendala</p>
                <p class="text-[11px] leading-relaxed">
                  Gunakan fitur ini jika peserta mengalami kendala teknis (kamera laptop rusak/tidak terdeteksi, browser
                  tidak kompatibel, atau keterbatasan perangkat) agar tetap dapat masuk dan mengerjakan ujian.
                </p>
              </div>

              <Show when={overrideParticipantIds().length === 1}>
                {(() => {
                  const p = data()?.participants.find((item) => item.participantId === overrideParticipantIds()[0]);
                  return (
                    <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs flex items-center justify-between">
                      <div>
                        <div class="font-bold text-slate-900 dark:text-white">{p?.namaLengkap}</div>
                        <div class="text-[11px] text-slate-500 font-mono">{p?.nomorPeserta}</div>
                      </div>
                      <Show when={p?.isEligibleOverride || p?.proctorOverride}>
                        <span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                          Dispensasi Aktif
                        </span>
                      </Show>
                    </div>
                  );
                })()}
              </Show>

              <Show when={overrideParticipantIds().length === 0}>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Pilih Peserta yang Memerlukan Dispensasi:
                  </label>
                  <div class="max-h-40 overflow-y-auto space-y-1.5 p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30">
                    <For each={data()?.participants}>
                      {(p) => {
                        const isChecked = () => overrideParticipantIds().includes(p.participantId);
                        return (
                          <label class="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-800 text-xs cursor-pointer">
                            <input
                              type="checkbox"
                              checked={isChecked()}
                              onChange={(e) => {
                                if (e.currentTarget.checked) {
                                  setOverrideParticipantIds([...overrideParticipantIds(), p.participantId]);
                                } else {
                                  setOverrideParticipantIds(
                                    overrideParticipantIds().filter((id) => id !== p.participantId),
                                  );
                                }
                              }}
                              class="rounded text-blue-600"
                            />
                            <span class="font-medium truncate flex-1">{p.namaLengkap}</span>
                            <span class="font-mono text-slate-400 text-[11px]">{p.nomorPeserta}</span>
                          </label>
                        );
                      }}
                    </For>
                  </div>
                </div>
              </Show>

              <div class="space-y-2">
                <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Cakupan Dispensasi:
                </label>

                <label class="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={overrideBypassCamera()}
                    onChange={(e) => setOverrideBypassCamera(e.currentTarget.checked)}
                    class="rounded text-blue-600"
                  />
                  <div>
                    <span class="text-xs font-semibold block text-slate-800 dark:text-slate-200">
                      Bebaskan Wajib Kamera (Bypass Webcam)
                    </span>
                    <span class="text-[11px] text-slate-500">Peserta dapat masuk ujian tanpa webcam aktif</span>
                  </div>
                </label>

                <label class="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={overrideBypassBrowser()}
                    onChange={(e) => setOverrideBypassBrowser(e.currentTarget.checked)}
                    class="rounded text-blue-600"
                  />
                  <div>
                    <span class="text-xs font-semibold block text-slate-800 dark:text-slate-200">
                      Bebaskan Batasan Browser / SEB
                    </span>
                    <span class="text-[11px] text-slate-500">
                      Peserta diizinkan login melalui browser standar (Chrome, Edge, Firefox, dll)
                    </span>
                  </div>
                </label>

                <label class="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={overrideBypassDevice()}
                    onChange={(e) => setOverrideBypassDevice(e.currentTarget.checked)}
                    class="rounded text-blue-600"
                  />
                  <div>
                    <span class="text-xs font-semibold block text-slate-800 dark:text-slate-200">
                      Bebaskan Batasan Perangkat / Fullscreen
                    </span>
                    <span class="text-[11px] text-slate-500">
                      Bolehkan pengerjaan darurat di smartphone tanpa wajib layar penuh
                    </span>
                  </div>
                </label>
              </div>

              <div>
                <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Alasan / Catatan Pengawas:
                </label>
                <input
                  type="text"
                  value={overrideReasonInput()}
                  onInput={(e) => setOverrideReasonInput(e.currentTarget.value)}
                  placeholder="Contoh: Kamera laptop peserta rusak / browser terkendala"
                  class="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div class="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  class="rounded-full text-xs"
                  disabled={isSavingOverride()}
                  onClick={() => handleSaveProctorOverride(false)}
                  title="Cabut status dispensasi agar batasan pengawasan berlaku penuh kembali"
                >
                  Cabut Dispensasi
                </Button>

                <div class="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    class="rounded-full text-xs"
                    onClick={() => setShowOverrideModal(false)}
                  >
                    Batal
                  </Button>
                  <Button
                    type="button"
                    class="rounded-full text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                    disabled={isSavingOverride()}
                    onClick={() => handleSaveProctorOverride(true)}
                  >
                    {isSavingOverride() ? 'Menyimpan...' : 'Berikan Dispensasi'}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </Show>

        {/* Modal Dialog Interaktif Apple-Inspired Pengganti Window Alert/Confirm/Prompt */}
        <CbtDialogModal dialog={cbtDialog.dialog()} onClose={cbtDialog.close} />
      </div>
    </MainLayout>
  );
}
