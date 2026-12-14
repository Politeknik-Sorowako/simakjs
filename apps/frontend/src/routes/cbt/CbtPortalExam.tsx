import { useNavigate } from '@solidjs/router';
import { createEffect, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import type { CbtEssayCameraAttachment } from '../../components/cbt/CbtEssayCameraCapture';
import { CbtEssayEditor } from '../../components/cbt/CbtEssayEditor';
import { CbtReadinessCheck, fullscreenCapabilityLabel } from '../../components/cbt/CbtReadinessCheck';
import { Button } from '../../components/ui/Button';
import { MarkdownViewer } from '../../components/ui/MarkdownViewer';
import { Modal } from '../../components/ui/Modal';
import { useTheme } from '../../contexts/ThemeContext';
import { API_URL } from '../../utils/api';
import { collectCbtClientInfo, formatCbtClientSummary, isIosTouchDevice } from '../../utils/cbt-client-info';
import { getOrCreateCbtDeviceId } from '../../utils/cbt-device';
import { type FullscreenCapability, isFullscreenActive, requestExamFullscreen } from '../../utils/cbt-fullscreen';
import { groupQuestionsForPalette, resolveQuestionGroupMeta } from '../../utils/cbt-group';
import { isCbtKioskApp, requestCbtKioskStart, requestCbtKioskStop, subscribeCbtCapture } from '../../utils/cbt-kiosk';
import { cycleMathScale, initMathScale, mathScale, setMathScale } from '../../utils/cbtMathScale';

interface CbtOption {
  id: number;
  label: string;
  teksMarkdown: string;
  mediaUrl: string | null;
}

interface CbtQuestion {
  id: number;
  urutan: number;
  tipeSoal: string;
  pertanyaanMarkdown: string;
  mediaUrl: string | null;
  bobot: number;
  topicId?: number | null;
  topicNama?: string | null;
  sectionKey?: string | null;
  passage?: {
    id?: number;
    judul: string;
    kontenMarkdown: string;
    audioUrl: string | null;
    maxAudioPlay: number;
  } | null;
  opsi: CbtOption[];
}

interface CbtSectionState {
  key: string;
  nama: string;
  urutan: number;
  durasiMenit: number | null;
  status: 'PENDING' | 'ACTIVE' | 'COMPLETED' | 'EXPIRED';
  startedAt: string | null;
  expiresAt: string | null;
  remainingSeconds: number | null;
}

interface StudentAnswerState {
  selectedOptionIds: number[];
  answerText: string;
  isDoubtful: boolean;
  isSaved: boolean;
  attachments: CbtEssayCameraAttachment[];
}

interface CbtSessionData {
  sessionToken: string;
  participant: {
    id: number;
    nomorPeserta: string;
    namaLengkap: string;
    participantType: string;
    extraTimeMinutes: number;
  };
  schedule: {
    id: number;
    namaSesi: string;
    ruangan: string | null;
    waktuMulai: string;
    waktuSelesai: string | null;
  };
  exam: {
    id: number;
    judul: string;
    deskripsi: string | null;
    label?: string | null;
    durasiMenit: number;
    totalWaktuMenit: number;
    requireFullscreen: boolean;
    navigationMode: string;
    passingGrade: number;
  };
  proctorSettings?: {
    allowedBrowsers?: string[];
    blockMobile?: boolean;
    maxCheatViolations?: number;
    requireFullscreen?: boolean;
    disableRightClick?: boolean;
    preventAppSwitch?: boolean;
    preventScreenCapture?: boolean;
    requireCamera?: boolean;
    isAssignmentMode?: boolean;
    deadlineOnly?: boolean;
    forceLightMode?: boolean;
  };
}

interface CbtFinishResult {
  success: boolean;
  submittedAt: string;
  objectiveScore: number;
  finalScore: number;
  rawScore?: number;
  maxScore?: number;
  scaledScore?: number;
  nilaiMax?: number;
  passingGrade?: number;
  isPassed: boolean;
  resultVisibility: string;
  showResultImmediate: boolean;
  hasEssayQuestions?: boolean;
  disclaimer?: string;
}

/** Baca kebijakan mode terang dari sesi tersimpan agar tidak berkedip gelap saat reload. */
function readInitialForceLightMode(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    const raw = sessionStorage.getItem('cbt_session_data');
    if (!raw) return false;
    return Boolean(JSON.parse(raw)?.proctorSettings?.forceLightMode);
  } catch {
    return false;
  }
}

export default function CbtPortalExam() {
  const navigate = useNavigate();
  const { effectiveTheme, toggleTheme, setForcedTheme } = useTheme();

  // Kapabilitas fullscreen ditentukan dari HASIL PERCOBAAN nyata, bukan User-Agent:
  // - iPhone/iPod tidak memiliki `Element.requestFullscreen()` untuk elemen umum.
  // - iPadOS 13+ memakai UA macOS secara default, sehingga deteksi UA justru
  //   menolak fitur fullscreen yang sebenarnya didukung iPad 16.4+.
  // Aturan fullscreen hanya ditegakkan setelah perangkat terbukti bisa masuk.
  const [fullscreenCapability, setFullscreenCapability] = createSignal<FullscreenCapability | 'checking'>('checking');
  const [showFullscreenPrompt, setShowFullscreenPrompt] = createSignal(false);
  const isIosTouch = isIosTouchDevice();
  const isAndroidTouch = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
  const isMobileTouch = isIosTouch || isAndroidTouch;
  const clientInfoSnapshot = collectCbtClientInfo();

  // State Utama
  const [sessionData, setSessionData] = createSignal<CbtSessionData | null>(null);
  const [isExamStarted, setIsExamStarted] = createSignal(false);
  const [isHeaderExpanded, setIsHeaderExpanded] = createSignal(false);
  const [showNavPalette, setShowNavPalette] = createSignal(true);
  const [isSubmitting, setIsSubmitting] = createSignal(false);
  const [isFinished, setIsFinished] = createSignal(false);
  const [isLocked, setIsLocked] = createSignal(false);
  const [lockReason, setLockReason] = createSignal('');
  const [isSessionClosing, setIsSessionClosing] = createSignal(false);
  const [sessionClosingMessage, setSessionClosingMessage] = createSignal(
    'Sesi ujian ditutup oleh pengawas. Menyimpan jawaban terakhir Anda...',
  );

  // Data Soal & Jawaban
  const [questions, setQuestions] = createSignal<CbtQuestion[]>([]);
  const [currentIndex, setCurrentIndex] = createSignal(0);
  const [answersMap, setAnswersMap] = createSignal<Record<number, StudentAnswerState>>({});
  const [attemptId, setAttemptId] = createSignal<number | null>(null);

  // Timer & Security
  const [remainingSeconds, setRemainingSeconds] = createSignal(0);
  const [sections, setSections] = createSignal<CbtSectionState[]>([]);
  const [currentSectionKey, setCurrentSectionKey] = createSignal<string | null>(null);
  const [sectionRemainingSeconds, setSectionRemainingSeconds] = createSignal<number | null>(null);
  const [allowSectionNavigation, setAllowSectionNavigation] = createSignal(false);
  const [pendingSectionKey, setPendingSectionKey] = createSignal<string | null>(null);
  const [showSectionSwitchModal, setShowSectionSwitchModal] = createSignal(false);
  const [clockNow, setClockNow] = createSignal(Date.now());
  const [showSectionAdvanceModal, setShowSectionAdvanceModal] = createSignal(false);
  const [isAdvancingSection, setIsAdvancingSection] = createSignal(false);
  const [sectionNotice, setSectionNotice] = createSignal<string | null>(null);
  const [violationCount, setViolationCount] = createSignal(0);
  const [maxViolations, setMaxViolations] = createSignal(3);
  const [overlayGraceSeconds, setOverlayGraceSeconds] = createSignal(1);
  const [overlayViolationSeconds, setOverlayViolationSeconds] = createSignal(2);
  const [showFinishModal, setShowFinishModal] = createSignal(false);
  const [showTimeoutModal, setShowTimeoutModal] = createSignal(false);
  const [isTimeoutSubmitted, setIsTimeoutSubmitted] = createSignal(false);
  const [submitError, setSubmitError] = createSignal<string | null>(null);
  const [finishResult, setFinishResult] = createSignal<CbtFinishResult | null>(null);
  const [cheatWarning, setCheatWarning] = createSignal<{
    eventType: string;
    keterangan: string;
    count: number;
    max: number;
  } | null>(null);
  const [isCheckingLock, setIsCheckingLock] = createSignal(false);
  const [startError, setStartError] = createSignal<string | null>(null);
  const [isFilePickerActive, setIsFilePickerActive] = createSignal(false);
  const [isCameraModalActive, setIsCameraModalActive] = createSignal(false);
  const [proctorSettings, setProctorSettings] = createSignal<CbtSessionData['proctorSettings']>(undefined);
  // Kebijakan pengawas: paksa mode terang tanpa mengubah preferensi tema peserta.
  const [forceLightMode, setForceLightMode] = createSignal(readInitialForceLightMode());
  createEffect(() => setForcedTheme(forceLightMode() ? 'light' : null));
  onCleanup(() => setForcedTheme(null));
  const [cameraStream, setCameraStream] = createSignal<MediaStream | null>(null);
  const [isOffline, setIsOffline] = createSignal(typeof navigator !== 'undefined' ? !navigator.onLine : false);
  // Notifikasi singkat saat aplikasi kiosk mendeteksi tangkapan layar.
  const [captureNotice, setCaptureNotice] = createSignal(false);
  const [pendingViolationCount, setPendingViolationCount] = createSignal(0);
  const [deviceConflictError, setDeviceConflictError] = createSignal<string | null>(null);
  const CAMERA_PANEL_POS_KEY = 'cbt_camera_panel_pos';
  const [cameraPanelPos, setCameraPanelPos] = createSignal<{ x: number; y: number } | null>(null);
  const [isCameraMinimized, setIsCameraMinimized] = createSignal(false);
  let cameraPanelRef: HTMLDivElement | undefined;
  let webcamVideoRef: HTMLVideoElement | undefined;

  const clampCameraPanelPos = (x: number, y: number) => {
    if (typeof window === 'undefined') return { x, y };
    const panelWidth = cameraPanelRef?.offsetWidth || (isCameraMinimized() ? 160 : 184);
    const panelHeight = cameraPanelRef?.offsetHeight || (isCameraMinimized() ? 40 : 160);
    const padding = 8;
    const maxX = Math.max(padding, window.innerWidth - panelWidth - padding);
    const maxY = Math.max(padding, window.innerHeight - panelHeight - padding);
    return {
      x: Math.min(maxX, Math.max(padding, Math.round(x))),
      y: Math.min(maxY, Math.max(padding, Math.round(y))),
    };
  };

  const persistCameraPanelPos = (pos: { x: number; y: number } | null) => {
    try {
      if (pos) {
        sessionStorage.setItem(CAMERA_PANEL_POS_KEY, JSON.stringify(pos));
      } else {
        sessionStorage.removeItem(CAMERA_PANEL_POS_KEY);
      }
    } catch {
      // Abaikan error quota sessionStorage
    }
  };

  // Sinkronisasi cameraStream ke elemen video jika video sudah terpasang di DOM
  createEffect(() => {
    const stream = cameraStream();
    if (webcamVideoRef && stream) {
      if (webcamVideoRef.srcObject !== stream) {
        webcamVideoRef.srcObject = stream;
        webcamVideoRef.play().catch(() => {});
      }
    }
  });

  const captureWebcamSnapshot = async (): Promise<string | null> => {
    const stream = cameraStream();
    if (!stream) return null;

    // 1. Coba ImageCapture API (Chromium / Chrome / Edge) langsung dari MediaStreamTrack
    try {
      const tracks = stream.getVideoTracks();
      if (tracks.length > 0 && tracks[0].readyState === 'live') {
        // biome-ignore lint/suspicious/noExplicitAny: Standard ImageCapture API polyfill/check
        const win = window as any;
        if (typeof win !== 'undefined' && win.ImageCapture) {
          const imageCapture = new win.ImageCapture(tracks[0]);
          const bitmap = await imageCapture.grabFrame();
          const canvas = document.createElement('canvas');
          canvas.width = 320;
          canvas.height = 240;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(bitmap, 0, 0, 320, 240);
            return canvas.toDataURL('image/jpeg', 0.6);
          }
        }
      }
    } catch {
      // Fallback ke elemen video di bawah
    }

    // 2. Fallback via elemen video (Safari / Firefox / browser tanpa ImageCapture)
    if (webcamVideoRef) {
      try {
        if (webcamVideoRef.videoWidth > 0 || webcamVideoRef.readyState >= 2) {
          const canvas = document.createElement('canvas');
          canvas.width = 320;
          canvas.height = 240;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(webcamVideoRef, 0, 0, 320, 240);
            return canvas.toDataURL('image/jpeg', 0.6);
          }
        }
      } catch {
        return null;
      }
    }

    return null;
  };

  const stopCamera = () => {
    const stream = cameraStream();
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      setCameraStream(null);
    }
  };

  const clearClipboardAndBlock = () => {
    // 1. Modern Async Clipboard API
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText('⚠️ DILARANG MENGAMBIL TANGKAPAN LAYAR. Sistem CBT SIMAK Vokasi terlindungi.')
        .catch(() => {});
    }

    // 2. Synchronous execCommand copy fallback (efektif memotong clipboard OS saat keydown/blur)
    try {
      const textarea = document.createElement('textarea');
      textarea.value = '⚠️ DILARANG MENGAMBIL TANGKAPAN LAYAR. Sistem CBT SIMAK Vokasi terlindungi.';
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      textarea.style.top = '-9999px';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    } catch {
      // abaikan jika tidak diizinkan browser
    }
  };

  const obfuscateScreen = () => {
    document.body.classList.add('cbt-screen-blur');
    window.setTimeout(() => {
      if (document.hasFocus()) {
        document.body.classList.remove('cbt-screen-blur');
      }
    }, 1500);
  };

  const isPrintScreenKey = (e: KeyboardEvent) =>
    e.key === 'PrintScreen' ||
    e.key === 'Snapshot' ||
    e.key === 'PrtScn' ||
    e.key === 'Print' ||
    e.code === 'PrintScreen' ||
    e.keyCode === 44 ||
    e.which === 44;

  let timerInterval: number | undefined;
  let heartbeatInterval: number | undefined;
  let watchdogInterval: number | undefined;
  let statusInterval: number | undefined;
  let lastFullscreenViolationAt = 0;
  let fullscreenEnteredAt = 0;
  let lastHiddenViolationAt = 0;
  /** Waktu mulai peserta keluar dari halaman ujian (blur/tab/fullscreen). */
  let awayStartedAtMs: number | null = null;
  let lastAwayEventType: string | null = null;
  /** Deteksi overlay OS (Control Center/AssistiveTouch): fokus hilang tapi halaman tetap visible. */
  let overlayLostAtMs: number | null = null;
  let overlayViolationRecorded = false;
  const dirtyQuestionIds = new Set<number>();
  let syncTimer: number | undefined;
  let syncRetryTimer: number | undefined;
  let isFlushingAnswers = false;
  let needsReflush = false;
  let isSendingHeartbeat = false;
  let needsHeartbeatReflush = false;
  let isProctoringAttached = false;
  let filePickerEndedAt = 0;
  let cameraEndedAt = 0;
  let wakeLockSentinel: WakeLockSentinel | null = null;

  /**
   * Aturan fullscreen hanya ditegakkan bila perangkat terbukti berhasil masuk
   * mode layar penuh pada sesi ini. iPhone selalu `absent`, sehingga tidak
   * pernah menghasilkan pelanggaran palsu.
   */
  const shouldEnforceFullscreen = () => fullscreenCapability() === 'entered';

  /** Keyboard iPad/Android dapat mengeluarkan fullscreen; jangan dihitung pelanggaran. */
  const isTextInputFocused = () => {
    const active = document.activeElement as HTMLElement | null;
    if (!active) return false;
    return active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable;
  };

  interface PendingCheatEvent {
    clientEventId: string;
    eventType: string;
    keterangan: string;
    occurredAt: string;
    wasOffline: boolean;
    metadata?: Record<string, unknown>;
  }

  const getDraftStorageKey = (attId: number) => `cbt_answers_draft_${attId}`;
  const getPendingViolationsKey = (attId: number) => `cbt_pending_violations_${attId}`;
  const getLocalLockKey = (attId: number) => `cbt_local_lock_${attId}`;

  const createClientEventId = () =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `ev_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

  const readPendingViolations = (attId: number): PendingCheatEvent[] => {
    try {
      const raw = localStorage.getItem(getPendingViolationsKey(attId));
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as PendingCheatEvent[]) : [];
    } catch {
      return [];
    }
  };

  const writePendingViolations = (attId: number, items: PendingCheatEvent[]) => {
    try {
      if (items.length === 0) {
        localStorage.removeItem(getPendingViolationsKey(attId));
      } else {
        localStorage.setItem(getPendingViolationsKey(attId), JSON.stringify(items.slice(-50)));
      }
      setPendingViolationCount(items.length);
    } catch {
      // Abaikan error quota localStorage
    }
  };

  const clearOfflineProctorStorage = (attId: number) => {
    try {
      localStorage.removeItem(getPendingViolationsKey(attId));
      localStorage.removeItem(getLocalLockKey(attId));
      setPendingViolationCount(0);
    } catch {
      // Abaikan
    }
  };

  const stopAllExamIntervals = () => {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = undefined;
    }
    if (heartbeatInterval) {
      clearInterval(heartbeatInterval);
      heartbeatInterval = undefined;
    }
    if (watchdogInterval) {
      clearInterval(watchdogInterval);
      watchdogInterval = undefined;
    }
    if (statusInterval) {
      clearInterval(statusInterval);
      statusInterval = undefined;
    }
    if (syncTimer) {
      clearTimeout(syncTimer);
      syncTimer = undefined;
    }
    if (syncRetryTimer) {
      clearTimeout(syncRetryTimer);
      syncRetryTimer = undefined;
    }
  };

  /** Cegah layar perangkat mati selama ujian (terutama di ponsel). */
  const acquireWakeLock = async () => {
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    try {
      wakeLockSentinel = await navigator.wakeLock.request('screen');
    } catch {
      wakeLockSentinel = null;
    }
  };

  const releaseWakeLock = () => {
    try {
      void wakeLockSentinel?.release();
    } catch {
      // Abaikan
    }
    wakeLockSentinel = null;
  };

  const handleDeviceConflictResponse = (status: number, data: Record<string, unknown> | null): boolean => {
    if (status === 409 && (data?.code === 'DEVICE_MISMATCH' || data?.code === 'SESSION_REVOKED')) {
      stopAllExamIntervals();
      stopCamera();
      setDeviceConflictError(
        (data?.error as string) ||
          'Sesi ujian Anda sedang aktif di perangkat lain atau telah dipindahkan oleh Pengawas Ruang.',
      );
      return true;
    }
    return false;
  };

  const recordViolationLocally = async (
    eventType: string,
    keterangan: string,
    options?: { metadata?: Record<string, unknown>; countsAsViolation?: boolean },
  ) => {
    const attId = attemptId();
    if (!attId || !isExamStarted() || isFinished() || isLocked() || deviceConflictError()) return;

    const ps = proctorSettings();
    if (ps?.isAssignmentMode || ps?.deadlineOnly) return;

    const offlineNow = typeof navigator !== 'undefined' ? !navigator.onLine : false;
    setIsOffline(offlineNow);

    const newEv: PendingCheatEvent = {
      clientEventId: createClientEventId(),
      eventType,
      keterangan,
      occurredAt: new Date().toISOString(),
      wasOffline: offlineNow,
      ...(options?.metadata ? { metadata: options.metadata } : {}),
    };

    const existingQueue = readPendingViolations(attId);
    const updatedQueue = [...existingQueue, newEv];
    writePendingViolations(attId, updatedQueue);

    // Event non-pelanggaran (mis. peserta kembali mengerjakan) tetap dicatat
    // untuk kebutuhan review pengawas, tetapi tidak menambah hitungan lock.
    if (options?.countsAsViolation === false) {
      if (!offlineNow) {
        await sendHeartbeat();
      }
      return;
    }

    const maxV = maxViolations();
    const projectedCount = Math.max(violationCount(), 0) + updatedQueue.length;

    if (maxV > 0 && projectedCount >= maxV) {
      const reason = `Layar terkunci otomatis karena terdeteksi ${projectedCount} kali pelanggaran integritas ujian (termasuk saat perangkat offline/idle). Hubungi Pengawas Ruang untuk membuka kunci.`;
      setIsLocked(true);
      setLockReason(reason);
      setCheatWarning(null);
      sessionStorage.setItem('cbt_is_locked', 'true');
      sessionStorage.setItem('cbt_lock_reason', reason);
      try {
        localStorage.setItem(getLocalLockKey(attId), reason);
      } catch {
        // Abaikan
      }
    } else {
      setCheatWarning({
        eventType,
        keterangan,
        count: projectedCount,
        max: maxV,
      });
    }

    if (!offlineNow) {
      await sendHeartbeat();
    }
  };

  /** Tandai awal peserta keluar dari halaman ujian (sekali per kejadian). */
  const markAwayFromExam = (eventType: string) => {
    if (awayStartedAtMs === null) {
      awayStartedAtMs = Date.now();
      lastAwayEventType = eventType;
    }
  };

  /**
   * Catat peserta kembali mengerjakan. Durasi dihitung lokal untuk tampilan
   * cepat; server menghitung ulang dari awayStartedAt dan meng-clamp-nya.
   */
  const recordReturnToExam = (options?: { osOverlayLikely?: boolean }) => {
    if (awayStartedAtMs === null) return;
    const endedAt = Date.now();
    const durationMs = endedAt - awayStartedAtMs;
    const relatedEventType = lastAwayEventType || 'TAB_SWITCH';
    const startedAtIso = new Date(endedAt - durationMs).toISOString();
    awayStartedAtMs = null;
    lastAwayEventType = null;

    // Abaikan kedip fokus yang terlalu singkat (di bawah grace pengawas).
    const graceMs = Math.max(500, overlayGraceSeconds() * 1000);
    if (durationMs < graceMs) return;

    const seconds = Math.max(1, Math.round(durationMs / 1000));
    void recordViolationLocally(
      'RETURN_TO_EXAM',
      `Peserta kembali mengerjakan ujian setelah ${seconds} detik di luar ujian.`,
      {
        countsAsViolation: false,
        metadata: {
          durationMs,
          awayStartedAt: startedAtIso,
          relatedEventType,
          ...(options?.osOverlayLikely && !overlayViolationRecorded ? { osOverlayLikely: true } : {}),
        },
      },
    );
  };

  const saveDraftToStorage = (attId: number, dirtyIds: Set<number>, map: Record<number, StudentAnswerState>) => {
    try {
      const payload: Record<
        number,
        {
          selectedOptionIds: number[];
          answerText: string;
          isDoubtful: boolean;
          attachments?: CbtEssayCameraAttachment[];
        }
      > = {};
      for (const qId of dirtyIds) {
        const item = map[qId];
        if (item) {
          payload[qId] = {
            selectedOptionIds: item.selectedOptionIds || [],
            answerText: item.answerText || '',
            isDoubtful: item.isDoubtful || false,
            attachments: item.attachments || [],
          };
        }
      }
      if (Object.keys(payload).length === 0) {
        sessionStorage.removeItem(getDraftStorageKey(attId));
      } else {
        sessionStorage.setItem(getDraftStorageKey(attId), JSON.stringify(payload));
      }
    } catch {
      // Abaikan error quota sessionStorage
    }
  };

  const clearDraftStorage = (attId: number) => {
    try {
      sessionStorage.removeItem(getDraftStorageKey(attId));
    } catch {
      // Abaikan
    }
  };

  onMount(() => {
    initMathScale();
    const rawData = sessionStorage.getItem('cbt_session_data');
    if (!rawData) {
      navigate('/cbt/login');
      return;
    }

    try {
      const data = JSON.parse(rawData);
      setSessionData(data);
      if (data.proctorSettings) {
        setProctorSettings(data.proctorSettings);
        setForceLightMode(Boolean(data.proctorSettings.forceLightMode));
        if (data.proctorSettings.maxCheatViolations !== undefined) {
          setMaxViolations(data.proctorSettings.maxCheatViolations);
        }
      }
    } catch {
      navigate('/cbt/login');
      return;
    }

    // Periksa apakah sebelumnya terkunci
    if (sessionStorage.getItem('cbt_is_locked') === 'true') {
      setIsLocked(true);
      setLockReason(
        sessionStorage.getItem('cbt_lock_reason') ||
          'Sesi ujian Anda sedang TERKUNCI karena pelanggaran integritas ujian. Harap hubungi Pengawas Ruang / Admin.',
      );
    }

    // Pasang Security Listener (Prevent Context Menu, Copy, Shortcuts & PrintScreen)
    const handleContextMenu = (e: MouseEvent) => {
      if (proctorSettings()?.disableRightClick !== false) {
        e.preventDefault();
      }
    };
    const handleCopy = (e: ClipboardEvent) => {
      if (proctorSettings()?.disableRightClick !== false || proctorSettings()?.preventScreenCapture !== false) {
        e.preventDefault();
        clearClipboardAndBlock();
      }
    };
    const handleCut = (e: ClipboardEvent) => {
      if (proctorSettings()?.disableRightClick !== false || proctorSettings()?.preventScreenCapture !== false) {
        e.preventDefault();
        clearClipboardAndBlock();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      const ps = proctorSettings();

      // Screen capture prevention
      if (ps?.preventScreenCapture !== false) {
        if (
          isPrintScreenKey(e) ||
          (e.ctrlKey && (e.key === 'p' || e.key === 'P')) ||
          (e.metaKey && e.shiftKey && (e.key === '3' || e.key === '4' || e.key === 's' || e.key === 'S')) ||
          (e.shiftKey && isPrintScreenKey(e)) ||
          (e.altKey && isPrintScreenKey(e)) ||
          (e.ctrlKey && isPrintScreenKey(e))
        ) {
          e.preventDefault();
          clearClipboardAndBlock();
          obfuscateScreen();
          void recordViolationLocally(
            'DEVTOOLS',
            'Peserta mencoba mengambil tangkapan layar (PrintScreen / Shortcut Screenshot).',
          );
          return;
        }
      }

      // DevTools & Shortcuts blocking
      if (ps?.disableRightClick !== false) {
        if (
          e.key === 'F12' ||
          (e.ctrlKey && e.shiftKey && (e.key === 'I' || e.key === 'J' || e.key === 'C')) ||
          (e.metaKey && e.altKey && (e.key === 'i' || e.key === 'j' || e.key === 'c')) ||
          (e.ctrlKey && (e.key === 'u' || e.key === 's'))
        ) {
          e.preventDefault();
          void recordViolationLocally('DEVTOOLS', 'Peserta mencoba membuka Inspect Element / Developer Tools.');
          return;
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const ps = proctorSettings();
      if (ps?.preventScreenCapture !== false) {
        if (isPrintScreenKey(e)) {
          e.preventDefault();
          clearClipboardAndBlock();
          obfuscateScreen();
          void recordViolationLocally(
            'DEVTOOLS',
            'Peserta mencoba mengambil tangkapan layar (Tombol PrintScreen / PrtScn).',
          );
        }
      }
    };

    const handleOnline = () => {
      setIsOffline(false);
      if (isExamStarted() && !isFinished() && !deviceConflictError()) {
        void sendHeartbeat();
        if (dirtyQuestionIds.size > 0) {
          void flushDirtyAnswers();
        }
      }
    };

    const handleOffline = () => {
      setIsOffline(true);
    };

    try {
      const savedCamPos = sessionStorage.getItem(CAMERA_PANEL_POS_KEY);
      if (savedCamPos) {
        const parsedPos = JSON.parse(savedCamPos) as { x?: unknown; y?: unknown };
        if (typeof parsedPos.x === 'number' && typeof parsedPos.y === 'number') {
          setCameraPanelPos(clampCameraPanelPos(parsedPos.x, parsedPos.y));
        }
      }
    } catch {
      // Abaikan jika posisi tersimpan tidak valid
    }

    const handleWindowResize = () => {
      const curPos = cameraPanelPos();
      if (curPos) {
        const clamped = clampCameraPanelPos(curPos.x, curPos.y);
        setCameraPanelPos(clamped);
        persistCameraPanelPos(clamped);
      }
    };

    window.addEventListener('contextmenu', handleContextMenu);
    window.addEventListener('copy', handleCopy);
    window.addEventListener('cut', handleCut);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('keyup', handleKeyUp, true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('resize', handleWindowResize);

    // Sinyal aplikasi kiosk (Android/iOS): tangkapan layar/recording dicatat
    // sebagai bahan review pengawas. Sengaja TIDAK menambah hitungan lock—
    // perangkat BYOD tidak dapat dicegah sepenuhnya oleh aplikasi.
    const unsubscribeCapture = subscribeCbtCapture(() => {
      setCaptureNotice(true);
      window.setTimeout(() => setCaptureNotice(false), 8000);
      void recordViolationLocally(
        'SCREEN_CAPTURE',
        'Terdeteksi tangkapan layar / perekaman layar pada aplikasi kiosk.',
        { countsAsViolation: false, metadata: { source: 'kiosk' } },
      );
    });
    if (isCbtKioskApp()) {
      void requestCbtKioskStart();
    }

    onCleanup(() => {
      window.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('copy', handleCopy);
      window.removeEventListener('cut', handleCut);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('keyup', handleKeyUp, true);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('resize', handleWindowResize);
      unsubscribeCapture();
      if (isCbtKioskApp()) {
        void requestCbtKioskStop();
      }
      stopCamera();
      stopAllExamIntervals();
      releaseWakeLock();
    });
  });

  // Mulai Ujian (Request Start Attempt & Fullscreen)
  const handleServerSessionClosing = async () => {
    if (isSessionClosing() || isFinished()) return;
    setIsSessionClosing(true);
    setSessionClosingMessage('Sesi ujian ditutup oleh pengawas. Menyimpan jawaban terakhir Anda...');
    stopAllExamIntervals();
    stopCamera();
    await handleFinishExam();
    if (!isFinished()) {
      setSessionClosingMessage(
        'Sesi ujian ditutup. Koneksi terputus saat menyimpan jawaban terakhir; jawaban yang sudah tersimpan akan dikumpulkan otomatis. Anda tidak dapat melanjutkan pengerjaan.',
      );
    }
  };

  const checkSessionStatus = async () => {
    const attId = attemptId();
    if (!attId || isFinished() || isSessionClosing() || deviceConflictError()) return;
    const sess = sessionData();
    const deviceId = getOrCreateCbtDeviceId();
    try {
      const res = await fetch(`${API_URL}/cbt/portal/session/status?attemptId=${attId}`, {
        method: 'GET',
        credentials: 'include',
        headers: {
          ...(sess?.sessionToken ? { 'x-cbt-session-token': sess.sessionToken } : {}),
          'x-cbt-device-id': deviceId,
        },
      });
      if (!res.ok) return;
      const data = (await res.json()) as Record<string, unknown>;
      if (data.sessionClosing) {
        await handleServerSessionClosing();
        return;
      }
      // Proctor dapat mengubah kebijakan tampilan kapan saja selama ujian.
      if (typeof data.forceLightMode === 'boolean') {
        setForceLightMode(data.forceLightMode);
      }
      const overlayGuard = data.overlayGuard as { graceSeconds?: unknown; violationSeconds?: unknown } | undefined;
      if (typeof overlayGuard?.graceSeconds === 'number' && overlayGuard.graceSeconds > 0) {
        setOverlayGraceSeconds(overlayGuard.graceSeconds);
      }
      if (typeof overlayGuard?.violationSeconds === 'number' && overlayGuard.violationSeconds > 0) {
        setOverlayViolationSeconds(overlayGuard.violationSeconds);
      }
      if (data.finalized || data.attemptStatus === 'SUBMITTED' || data.attemptStatus === 'GRADED') {
        stopAllExamIntervals();
        stopCamera();
        setIsSessionClosing(false);
        setIsFinished(true);
        setFinishResult(null);
      }
    } catch {
      // Status polling bersifat best-effort; heartbeat tetap berjalan.
    }
  };

  const handleStartExam = async () => {
    const sess = sessionData();
    if (!sess) return;

    try {
      // Masuk ke Mode Fullscreen. Hasil nyata disimpan: iPhone mengembalikan
      // 'absent' sehingga aturan fullscreen tidak pernah ditegakkan di sana.
      const capability = await requestExamFullscreen();
      setFullscreenCapability(capability);
      // `rejected` bukan berarti layar penuh "terlepas": peserta tidak pernah
      // masuk mode layar penuh. Jangan tampilkan ajakan "kembali ke layar penuh".
      setShowFullscreenPrompt(false);
      if (capability === 'entered' || capability === 'standalone') {
        fullscreenEnteredAt = Date.now();
      }
      void acquireWakeLock();

      const deviceId = getOrCreateCbtDeviceId();
      const res = await fetch(`${API_URL}/cbt/portal/session/start`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'x-cbt-session-token': sess.sessionToken,
          'x-cbt-device-id': deviceId,
        },
        body: JSON.stringify({
          participantId: sess.participant.id,
          scheduleId: sess.schedule.id,
          sessionToken: sess.sessionToken,
          deviceFingerprint: deviceId,
          clientInfo: collectCbtClientInfo({ fullscreenCapability: capability }),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (handleDeviceConflictResponse(res.status, data as Record<string, unknown>)) {
          return;
        }
        throw new Error(data.error || 'Gagal memulai sesi ujian.');
      }

      setAttemptId(data.attemptId);
      setQuestions(data.questions || []);
      setRemainingSeconds(data.remainingSeconds);
      setSections(Array.isArray(data.sections) ? data.sections : []);
      setCurrentSectionKey(data.currentSectionKey ?? null);
      setAllowSectionNavigation(Boolean(data.allowSectionNavigation));
      setSectionRemainingSeconds(
        typeof data.sectionRemainingSeconds === 'number' ? data.sectionRemainingSeconds : null,
      );
      if (data.currentSectionKey) {
        const sectionStartIndex = (data.questions || []).findIndex(
          (question: CbtQuestion) => question.sectionKey === data.currentSectionKey,
        );
        if (sectionStartIndex >= 0) setCurrentIndex(sectionStartIndex);
      }
      setViolationCount(data.cheatViolationCount || 0);
      setStartError(null);

      const pendingFromStorage = readPendingViolations(data.attemptId);
      setPendingViolationCount(pendingFromStorage.length);

      const effectiveMaxViolations =
        data.proctorSettings?.maxCheatViolations ?? proctorSettings()?.maxCheatViolations ?? maxViolations();
      const projectedViolations = (data.cheatViolationCount || 0) + pendingFromStorage.length;

      // Jika antrean offline kosong dan server mengizinkan start/resume (attempt tidak LOCKED di backend),
      // pastikan kunci lokal yang tersisa dibersihkan (mis. setelah dibuka oleh pengawas di ruang proctor)
      let shouldLockLocally = false;
      let lockReasonMessage = '';

      if (pendingFromStorage.length === 0) {
        try {
          localStorage.removeItem(getLocalLockKey(data.attemptId));
        } catch {
          // Abaikan
        }
        sessionStorage.removeItem('cbt_is_locked');
        sessionStorage.removeItem('cbt_lock_reason');
        setIsLocked(false);
      } else {
        let persistedLocalLock: string | null = null;
        try {
          persistedLocalLock = localStorage.getItem(getLocalLockKey(data.attemptId));
        } catch {
          persistedLocalLock = null;
        }

        shouldLockLocally =
          Boolean(persistedLocalLock) ||
          (effectiveMaxViolations > 0 &&
            projectedViolations >= effectiveMaxViolations &&
            !(data.proctorSettings?.isAssignmentMode || data.proctorSettings?.deadlineOnly));

        if (shouldLockLocally) {
          lockReasonMessage =
            persistedLocalLock ||
            `Layar terkunci otomatis karena terdeteksi ${projectedViolations} kali pelanggaran integritas ujian. Hubungi Pengawas Ruang untuk membuka kunci.`;
        }
      }

      if (shouldLockLocally) {
        setIsLocked(true);
        setLockReason(lockReasonMessage);
        sessionStorage.setItem('cbt_is_locked', 'true');
        sessionStorage.setItem('cbt_lock_reason', lockReasonMessage);
      }

      if (data.proctorSettings) {
        setProctorSettings(data.proctorSettings);
        setForceLightMode(Boolean(data.proctorSettings.forceLightMode));
        if (data.proctorSettings.maxCheatViolations !== undefined) {
          setMaxViolations(data.proctorSettings.maxCheatViolations);
        }
      }

      // Aktifkan Webcam jika diwajibkan oleh aturan pengawas
      const effectivePs = data.proctorSettings || proctorSettings();
      if (effectivePs?.requireCamera) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { width: 320, height: 240, facingMode: 'user' },
            audio: false,
          });
          setCameraStream(stream);
        } catch {
          throw new Error(
            isCbtKioskApp()
              ? 'Kamera pengawasan wajib diizinkan. Buka Pengaturan perangkat → Aplikasi → SIMAK CBT Kiosk → Izin → Kamera, aktifkan, lalu muat ulang ujian.'
              : 'Kamera web pengawasan wajib diizinkan untuk memulai ujian ini. Mohon berikan izin kamera pada browser Anda.',
          );
        }
      }

      // Inisialisasi peta jawaban & pulihkan draf lokal yang belum tersinkronisasi
      dirtyQuestionIds.clear();
      const map: Record<number, StudentAnswerState> = {};
      for (const q of data.questions || []) {
        const saved = (
          data.answers as Array<{
            questionId: number;
            selectedOptionIds?: number[];
            answerText?: string;
            isDoubtful?: boolean;
            attachments?: CbtEssayCameraAttachment[];
          }>
        )?.find((a) => a.questionId === q.id);
        map[q.id] = {
          selectedOptionIds: saved?.selectedOptionIds || [],
          answerText: saved?.answerText || '',
          isDoubtful: saved?.isDoubtful || false,
          isSaved: true,
          attachments: saved?.attachments || [],
        };
      }
      try {
        const rawDraft = sessionStorage.getItem(getDraftStorageKey(data.attemptId));
        if (rawDraft) {
          const parsedDraft = JSON.parse(rawDraft) as Record<
            string,
            {
              selectedOptionIds?: number[];
              answerText?: string;
              isDoubtful?: boolean;
              attachments?: CbtEssayCameraAttachment[];
            }
          >;
          for (const [qIdStr, draft] of Object.entries(parsedDraft)) {
            const qId = Number(qIdStr);
            if (map[qId]) {
              map[qId] = {
                selectedOptionIds: draft.selectedOptionIds || [],
                answerText: draft.answerText || '',
                isDoubtful: draft.isDoubtful || false,
                isSaved: false,
                attachments: draft.attachments || [],
              };
              dirtyQuestionIds.add(qId);
            }
          }
        }
      } catch {
        // Abaikan jika draf lokal rusak
      }
      setAnswersMap(map);
      setIsExamStarted(true);

      if (dirtyQuestionIds.size > 0) {
        window.setTimeout(() => {
          void flushDirtyAnswers();
        }, 1200);
      }

      stopAllExamIntervals();

      // Jalankan Timer 1 Detik (Timer dibekukan otomatis jika layar terkunci/dijeda kendala teknis)
      timerInterval = window.setInterval(() => {
        if (isLocked() || deviceConflictError()) return;
        setRemainingSeconds((prev) => {
          if (prev <= 1) {
            if (timerInterval) clearInterval(timerInterval);
            handleAutoSubmitOnTimeout();
            return 0;
          }
          return prev - 1;
        });

        setClockNow(Date.now());

        // Timer kelompok berjalan terpisah dari timer total ujian.
        if (sections().length > 0 && currentSection()?.status === 'ACTIVE' && currentSection()?.durasiMenit != null) {
          setSectionRemainingSeconds((prev) => {
            if (prev == null) return prev;
            if (prev <= 1) {
              if (allowSectionNavigation()) {
                // Mode bebas: kelompok habis dikunci, peserta memilih kelompok lain.
                void handleFreeSectionTimeout();
              } else {
                void advanceSection('TIMEOUT');
              }
              return 0;
            }
            return prev - 1;
          });
        }
      }, 1000);

      // Jalankan Heartbeat 25-30 Detik (dengan Jitter) & Snapshot Kamera
      const heartbeatPeriodMs = 25000 + Math.floor(Math.random() * 5000);
      heartbeatInterval = window.setInterval(() => {
        void sendHeartbeat();
      }, heartbeatPeriodMs);
      window.setTimeout(() => {
        void sendHeartbeat();
      }, 2500);

      // Polling status sesi ringan (3 detik) untuk mendeteksi penutupan sesi.
      statusInterval = window.setInterval(() => {
        void checkSessionStatus();
      }, 3000);
      window.setTimeout(() => {
        void checkSessionStatus();
      }, 1200);

      // Proctor Watchdog (Tetap berjalan saat perangkat idle / offline).
      // 1 detik agar overlay OS (Control Center/AssistiveTouch) cepat terdeteksi.
      watchdogInterval = window.setInterval(() => {
        const offlineNow = typeof navigator !== 'undefined' ? !navigator.onLine : false;
        setIsOffline(offlineNow);

        if (!isExamStarted() || isFinished() || isLocked() || deviceConflictError()) return;

        if (document.hidden || !document.hasFocus()) {
          clearClipboardAndBlock();
          document.body.classList.add('cbt-screen-blur');
        }

        const ps = proctorSettings();

        // Overlay OS (Control Center / AssistiveTouch / pusat notifikasi) bisa
        // membuat halaman kehilangan fokus meski tetap `visible`. Blur langsung
        // dipasang agar konten tidak ikut terpotret; pelanggaran baru dicatat
        // setelah melewati ambang agar ketukan singkat tidak dihukum.
        const overlayLikely = !document.hidden && !document.hasFocus() && ps?.preventAppSwitch !== false;
        if (overlayLikely) {
          if (overlayLostAtMs === null) {
            overlayLostAtMs = Date.now();
            overlayViolationRecorded = false;
            markAwayFromExam('WINDOW_BLUR');
          }
          const overlayElapsed = Date.now() - overlayLostAtMs;
          if (!overlayViolationRecorded && overlayElapsed >= overlayViolationSeconds() * 1000) {
            overlayViolationRecorded = true;
            lastHiddenViolationAt = Date.now();
            void recordViolationLocally(
              'WINDOW_BLUR',
              'Peserta kehilangan fokus karena overlay sistem (Control Center / notifikasi) melewati batas toleransi.',
              { metadata: { osOverlayLikely: true, overlaySeconds: Math.round(overlayElapsed / 1000) } },
            );
          }
        } else if (overlayLostAtMs !== null) {
          const wasViolation = overlayViolationRecorded;
          overlayLostAtMs = null;
          overlayViolationRecorded = false;
          recordReturnToExam({ osOverlayLikely: !wasViolation });
        }
        if (
          ps?.requireFullscreen !== false &&
          shouldEnforceFullscreen() &&
          !ps?.isAssignmentMode &&
          !ps?.deadlineOnly &&
          !isFullscreenActive() &&
          !document.hidden &&
          Date.now() - lastHiddenViolationAt >= 8000 &&
          !isFilePickerActive() &&
          !isCameraModalActive() &&
          Date.now() - cameraEndedAt >= 8000 &&
          !isTextInputFocused() &&
          Date.now() - filePickerEndedAt >= 8000 &&
          Date.now() - fullscreenEnteredAt >= 10000
        ) {
          const nowMs = Date.now();
          if (nowMs - lastFullscreenViolationAt >= 60000) {
            lastFullscreenViolationAt = nowMs;
            setShowFullscreenPrompt(true);
            markAwayFromExam('EXIT_FULLSCREEN');
            void recordViolationLocally(
              'EXIT_FULLSCREEN',
              'Peserta tidak berada pada mode layar penuh (terdeteksi oleh pengawasan berkala).',
            );
          }
        }
      }, 1000);

      // Pasang Event Proctoring (Pindah Tab / Keluar Fullscreen)
      setupProctoringListeners();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal memulai ujian.';
      setStartError(msg);
      if (msg.includes('TERKUNCI') || msg.toLowerCase().includes('terkunci')) {
        setIsLocked(true);
        setLockReason(msg);
        sessionStorage.setItem('cbt_is_locked', 'true');
        sessionStorage.setItem('cbt_lock_reason', msg);
      }
    }
  };

  const checkLockOrResume = async () => {
    setIsCheckingLock(true);
    try {
      await handleStartExam();
    } catch {
      // status error akan mengupdate lockReason
    } finally {
      setIsCheckingLock(false);
    }
  };

  const setupProctoringListeners = () => {
    if (isProctoringAttached) return;
    isProctoringAttached = true;

    let filePickerTimer: number | undefined;

    const handleFilePickerStart = () => {
      setIsFilePickerActive(true);
      if (filePickerTimer) clearTimeout(filePickerTimer);
      // Timeout pengaman maksimal 60 detik jika browser tidak memicu focus / end
      filePickerTimer = window.setTimeout(() => {
        setIsFilePickerActive(false);
      }, 60000);
    };

    const handleFilePickerEnd = () => {
      if (filePickerTimer) clearTimeout(filePickerTimer);
      // Grace period 2.5 detik agar pengguna kembali ke window
      filePickerTimer = window.setTimeout(() => {
        setIsFilePickerActive(false);
        filePickerEndedAt = Date.now();
        // Jangan meminta fullscreen dari timer: iOS menolak `requestFullscreen()`
        // tanpa gesture pengguna. Tampilkan tombol satu-tap agar peserta
        // memulihkannya sendiri tanpa dihukum.
        if (shouldEnforceFullscreen() && !isFullscreenActive() && isExamStarted() && !isFinished()) {
          setShowFullscreenPrompt(true);
        }
      }, 2500);
    };

    const handleCameraStart = () => {
      setIsCameraModalActive(true);
      if (filePickerTimer) clearTimeout(filePickerTimer);
      filePickerTimer = window.setTimeout(() => {
        setIsCameraModalActive(false);
      }, 300000);
    };

    const handleCameraEnd = () => {
      if (filePickerTimer) clearTimeout(filePickerTimer);
      filePickerTimer = window.setTimeout(() => {
        setIsCameraModalActive(false);
        cameraEndedAt = Date.now();
        if (shouldEnforceFullscreen() && !isFullscreenActive() && isExamStarted() && !isFinished()) {
          setShowFullscreenPrompt(true);
        }
      }, 2500);
    };

    const handleWindowFocus = () => {
      if (isFilePickerActive()) {
        handleFilePickerEnd();
      }
      if (isExamStarted() && !isFinished()) {
        const wasOverlay = overlayLostAtMs !== null;
        if (wasOverlay) {
          overlayLostAtMs = null;
          overlayViolationRecorded = false;
        }
        recordReturnToExam({ osOverlayLikely: wasOverlay });
        clearClipboardAndBlock();
        if (isFullscreenActive()) setShowFullscreenPrompt(false);
        window.setTimeout(() => {
          document.body.classList.remove('cbt-screen-blur');
        }, 300);
      }
    };

    const handleWindowBlur = () => {
      if (isFilePickerActive() || isCameraModalActive()) return;
      if (isExamStarted() && !isFinished()) {
        clearClipboardAndBlock();
        document.body.classList.add('cbt-screen-blur');
        if (proctorSettings()?.preventAppSwitch !== false) {
          // Di perangkat sentuh, Control Center / pusat notifikasi / keyboard
          // hanya memicu blur tanpa menyembunyikan halaman. Bukan pelanggaran.
          if (isMobileTouch && document.visibilityState === 'visible') return;
          // Satu aksi pindah aplikasi menghasilkan visibilitychange + blur;
          // hitung sekali saja agar perangkat seluler tidak terkunci 2x lebih cepat.
          if (Date.now() - lastHiddenViolationAt < 1500) return;
          markAwayFromExam('WINDOW_BLUR');
          void recordViolationLocally(
            'WINDOW_BLUR',
            'Peserta memindahkan fokus ke jendela atau aplikasi lain (Window Blur).',
          );
        }
      }
    };

    const handleVisibilityChange = () => {
      // Abaikan pelanggaran jika peserta sedang membuka dialog file upload/gambar
      if (isFilePickerActive() || isCameraModalActive()) return;

      if (isExamStarted() && !isFinished()) {
        if (document.hidden) {
          lastHiddenViolationAt = Date.now();
          if (dirtyQuestionIds.size > 0) {
            void flushDirtyAnswers();
          }
          clearClipboardAndBlock();
          document.body.classList.add('cbt-screen-blur');
          markAwayFromExam('TAB_SWITCH');
          void recordViolationLocally('TAB_SWITCH', 'Peserta beralih tab atau meminimumkan jendela ujian.');
        } else {
          const wasOverlay = overlayLostAtMs !== null;
          if (wasOverlay) {
            overlayLostAtMs = null;
            overlayViolationRecorded = false;
          }
          recordReturnToExam({ osOverlayLikely: wasOverlay });
          clearClipboardAndBlock();
          void acquireWakeLock();
          if (isFullscreenActive()) {
            setShowFullscreenPrompt(false);
          } else if (shouldEnforceFullscreen()) {
            // Perpindahan aplikasi dapat mengeluarkan fullscreen; beri tombol
            // pemulihan satu-tap tanpa menambah pelanggaran kedua.
            setShowFullscreenPrompt(true);
          }
          // Sinkronkan ulang sisa waktu dengan server setelah perangkat bangun
          // dari sleep / berpindah aplikasi.
          void sendHeartbeat();
          window.setTimeout(() => {
            document.body.classList.remove('cbt-screen-blur');
          }, 300);
        }
      }
    };

    const handleFullscreenChange = () => {
      // Abaikan pelanggaran jika peserta sedang membuka dialog file upload/gambar
      if (isFilePickerActive() || isCameraModalActive()) return;

      if (isFullscreenActive()) {
        fullscreenEnteredAt = Date.now();
        setFullscreenCapability((prev) => (prev === 'standalone' ? prev : 'entered'));
        setShowFullscreenPrompt(false);
        recordReturnToExam();
        return;
      }

      if (!shouldEnforceFullscreen() || !isExamStarted() || isFinished()) return;

      // Perpindahan aplikasi di sebagian browser (Android) sekaligus menutup
      // fullscreen. Jangan hitung dua pelanggaran untuk satu aksi; cukup beri
      // tombol pemulihan.
      if (Date.now() - lastHiddenViolationAt < 1500) {
        setShowFullscreenPrompt(true);
        return;
      }

      if (isTextInputFocused()) return;
      if (Date.now() - filePickerEndedAt < 8000) return;
      if (Date.now() - fullscreenEnteredAt < 10000) return;
      if (Date.now() - lastFullscreenViolationAt < 60000) return;

      lastFullscreenViolationAt = Date.now();
      setShowFullscreenPrompt(true);
      markAwayFromExam('EXIT_FULLSCREEN');
      void recordViolationLocally('EXIT_FULLSCREEN', 'Peserta keluar dari mode layar penuh (fullscreen).');
    };

    window.addEventListener('cbt:file-picker-start', handleFilePickerStart);
    window.addEventListener('cbt:file-picker-end', handleFilePickerEnd);
    window.addEventListener('cbt:camera-start', handleCameraStart);
    window.addEventListener('cbt:camera-end', handleCameraEnd);
    window.addEventListener('focus', handleWindowFocus);
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange as EventListener);

    onCleanup(() => {
      isProctoringAttached = false;
      if (filePickerTimer) clearTimeout(filePickerTimer);
      window.removeEventListener('cbt:file-picker-start', handleFilePickerStart);
      window.removeEventListener('cbt:file-picker-end', handleFilePickerEnd);
      window.removeEventListener('cbt:camera-start', handleCameraStart);
      window.removeEventListener('cbt:camera-end', handleCameraEnd);
      window.removeEventListener('focus', handleWindowFocus);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange as EventListener);
    });
  };

  // Kirim Heartbeat & Sinkronisasi Antrean Pelanggaran Offline
  const sendHeartbeat = async () => {
    const attId = attemptId();
    const sess = sessionData();
    if (!attId || isFinished() || deviceConflictError()) return;

    if (isSendingHeartbeat) {
      needsHeartbeatReflush = true;
      return;
    }

    isSendingHeartbeat = true;
    try {
      const pendingQueue = readPendingViolations(attId);
      const webcamSnapshot = await captureWebcamSnapshot();
      const deviceId = getOrCreateCbtDeviceId();

      const res = await fetch(`${API_URL}/cbt/portal/session/heartbeat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(sess?.sessionToken ? { 'x-cbt-session-token': sess.sessionToken } : {}),
          'x-cbt-device-id': deviceId,
        },
        body: JSON.stringify({
          attemptId: attId,
          sessionToken: sess?.sessionToken,
          deviceFingerprint: deviceId,
          clientInfo: collectCbtClientInfo({
            fullscreenCapability:
              fullscreenCapability() === 'checking' ? undefined : (fullscreenCapability() as FullscreenCapability),
          }),
          pendingCheatEvents: pendingQueue.length > 0 ? pendingQueue : undefined,
          webcamSnapshot: webcamSnapshot || undefined,
        }),
      });

      let data: Record<string, unknown> | null = null;
      try {
        data = (await res.json()) as Record<string, unknown>;
      } catch {
        // ignore non-json
      }

      if (handleDeviceConflictResponse(res.status, data)) {
        return;
      }

      if (res.ok && data) {
        setIsOffline(false);

        const syncedIds = Array.isArray(data.syncedEventIds) ? (data.syncedEventIds as string[]) : [];
        let remainingQueue = readPendingViolations(attId);
        if (syncedIds.length > 0) {
          const syncedSet = new Set(syncedIds);
          remainingQueue = remainingQueue.filter((ev) => !syncedSet.has(ev.clientEventId));
          writePendingViolations(attId, remainingQueue);
        }

        if (data.isLocked) {
          setIsLocked(true);
          const reason =
            (data.lockReason as string) ||
            'Layar ujian terkunci otomatis karena melebihi batas toleransi pelanggaran integritas ujian.';
          setLockReason(reason);
          sessionStorage.setItem('cbt_is_locked', 'true');
          sessionStorage.setItem('cbt_lock_reason', reason);
          try {
            localStorage.setItem(getLocalLockKey(attId), reason);
          } catch {
            // Abaikan
          }
          setCheatWarning(null);
        } else if (remainingQueue.length === 0) {
          sessionStorage.removeItem('cbt_is_locked');
          sessionStorage.removeItem('cbt_lock_reason');
          try {
            localStorage.removeItem(getLocalLockKey(attId));
          } catch {
            // Abaikan
          }
          if (isLocked()) {
            setIsLocked(false);
          }
        }

        // Sisa waktu selalu disinkronkan dengan server saat tidak terkunci.
        // Penting untuk perangkat seluler yang timer-nya dibekukan OS saat
        // berpindah aplikasi / layar mati.
        if (!data.isLocked && typeof data.remainingSeconds === 'number') {
          setRemainingSeconds(data.remainingSeconds);
        }
        applySectionSync(data as Record<string, unknown>);
        if (!data.isLocked && data.mustSubmit && !isFinished() && !isSubmitting()) {
          handleAutoSubmitOnTimeout();
        }
        setViolationCount((data.violationCount as number) || 0);
        setMaxViolations(typeof data.maxCheatViolations === 'number' ? data.maxCheatViolations : 5);
      }
    } catch {
      setIsOffline(true);
    } finally {
      isSendingHeartbeat = false;
      if (needsHeartbeatReflush) {
        needsHeartbeatReflush = false;
        void sendHeartbeat();
      }
    }
  };

  // Sinkronisasi Batch Jawaban Kotor (Debounced Queue + Draft Storage + Single In-Flight Guard)
  const flushDirtyAnswers = async () => {
    const attId = attemptId();
    if (!attId || dirtyQuestionIds.size === 0) return;

    if (isFlushingAnswers) {
      needsReflush = true;
      return;
    }

    if (syncTimer) {
      window.clearTimeout(syncTimer);
      syncTimer = undefined;
    }
    if (syncRetryTimer) {
      window.clearTimeout(syncRetryTimer);
      syncRetryTimer = undefined;
    }

    isFlushingAnswers = true;
    const batchIds = Array.from(dirtyQuestionIds);
    const snapshotMap = answersMap();
    const payload = batchIds.map((qId) => {
      const ans = snapshotMap[qId];
      return {
        questionId: qId,
        selectedOptionIds: ans?.selectedOptionIds || [],
        answerText: ans?.answerText || '',
        attachmentIds: (ans?.attachments || []).map((attachment) => attachment.id),
        isDoubtful: ans?.isDoubtful || false,
      };
    });

    try {
      const sess = sessionData();
      const deviceId = getOrCreateCbtDeviceId();
      const res = await fetch(`${API_URL}/cbt/portal/session/answers`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(sess?.sessionToken ? { 'x-cbt-session-token': sess.sessionToken } : {}),
          'x-cbt-device-id': deviceId,
        },
        body: JSON.stringify({
          attemptId: attId,
          answers: payload,
          sessionToken: sess?.sessionToken,
          deviceFingerprint: deviceId,
        }),
      });

      if (!res.ok) {
        if (res.status === 409) {
          const errData = (await res.json().catch(() => null)) as Record<string, unknown> | null;
          handleDeviceConflictResponse(res.status, errData);
          return;
        }
        throw new Error(`HTTP ${res.status}`);
      }

      const currentMap = answersMap();
      const syncedIds: number[] = [];
      for (let i = 0; i < batchIds.length; i++) {
        const qId = batchIds[i];
        const sent = payload[i];
        const latest = currentMap[qId];
        const stillMatches =
          latest &&
          (latest.answerText || '') === sent.answerText &&
          Boolean(latest.isDoubtful) === sent.isDoubtful &&
          JSON.stringify(latest.selectedOptionIds || []) === JSON.stringify(sent.selectedOptionIds) &&
          JSON.stringify((latest.attachments || []).map((attachment) => attachment.id)) ===
            JSON.stringify(sent.attachmentIds || []);
        if (stillMatches) {
          dirtyQuestionIds.delete(qId);
          syncedIds.push(qId);
        }
      }

      if (syncedIds.length > 0) {
        setAnswersMap((prev) => {
          const next = { ...prev };
          for (const qId of syncedIds) {
            if (next[qId]) {
              next[qId] = { ...next[qId], isSaved: true };
            }
          }
          return next;
        });
      }

      saveDraftToStorage(attId, dirtyQuestionIds, answersMap());
    } catch {
      if (dirtyQuestionIds.size > 0 && !isFinished()) {
        syncRetryTimer = window.setTimeout(
          () => {
            void flushDirtyAnswers();
          },
          4000 + Math.floor(Math.random() * 2000),
        );
      }
    } finally {
      isFlushingAnswers = false;
      if (needsReflush && dirtyQuestionIds.size > 0) {
        needsReflush = false;
        void flushDirtyAnswers();
      } else {
        needsReflush = false;
      }
    }
  };

  const scheduleAnswerSync = (qId: number, baseDelayMs: number) => {
    dirtyQuestionIds.add(qId);
    const attId = attemptId();
    if (attId) {
      saveDraftToStorage(attId, dirtyQuestionIds, answersMap());
    }

    if (syncTimer) {
      window.clearTimeout(syncTimer);
      syncTimer = undefined;
    }

    if (dirtyQuestionIds.size >= 10) {
      void flushDirtyAnswers();
      return;
    }

    const jitterMs = Math.floor(Math.random() * 450);
    syncTimer = window.setTimeout(() => {
      syncTimer = undefined;
      void flushDirtyAnswers();
    }, baseDelayMs + jitterMs);
  };

  // Simpan Jawaban Esai via Antrian Batch
  const saveCurrentAnswerToServer = async (qId: number, customText?: string) => {
    const attId = attemptId();
    if (!attId) return;

    if (customText !== undefined) {
      setAnswersMap((prev) => {
        const current = prev[qId] || {
          selectedOptionIds: [],
          answerText: '',
          isDoubtful: false,
          isSaved: false,
          attachments: [],
        };
        return {
          ...prev,
          [qId]: { ...current, answerText: customText, isSaved: false },
        };
      });
    }

    dirtyQuestionIds.add(qId);
    saveDraftToStorage(attId, dirtyQuestionIds, answersMap());
    await flushDirtyAnswers();
  };

  const handleAttachmentsChange = (qId: number, attachments: CbtEssayCameraAttachment[]) => {
    setAnswersMap((prev) => {
      const current = prev[qId] || {
        selectedOptionIds: [],
        answerText: '',
        isDoubtful: false,
        isSaved: false,
        attachments: [],
      };
      return {
        ...prev,
        [qId]: { ...current, attachments, isSaved: false },
      };
    });
    scheduleAnswerSync(qId, 400);
  };

  /**
   * Maju ke kelompok berikutnya. Jawaban dirty di-flush lebih dulu agar tidak
   * hilang saat section lama dikunci server.
   */
  const advanceSection = async (reason: 'MANUAL' | 'TIMEOUT' = 'MANUAL') => {
    const attId = attemptId();
    if (!attId || isAdvancingSection() || isFinished()) return;
    setIsAdvancingSection(true);
    setShowSectionAdvanceModal(false);
    try {
      await flushDirtyAnswers();
      const sess = sessionData();
      const deviceId = getOrCreateCbtDeviceId();
      const res = await fetch(`${API_URL}/cbt/portal/session/advance`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'x-cbt-session-token': sess?.sessionToken || '',
          'x-cbt-device-id': deviceId,
        },
        body: JSON.stringify({
          attemptId: attId,
          currentSectionKey: currentSectionKey(),
          reason,
          sessionToken: sess?.sessionToken,
          deviceFingerprint: deviceId,
        }),
      });
      const data = (await res.json()) as Record<string, unknown>;
      if (!res.ok) throw new Error((data.error as string) || 'Gagal berpindah kelompok soal.');

      if (data.finish) {
        stopAllExamIntervals();
        setFinishResult(data.finish as CbtFinishResult);
        setIsFinished(true);
        setSectionNotice(null);
        return;
      }

      applySectionSync({ ...data, autoAdvanced: true });
      const nextName = currentSection()?.nama;
      setSectionNotice(
        reason === 'TIMEOUT'
          ? `Waktu kelompok soal habis. Jawaban dikunci dan Anda dipindahkan ke ${nextName || 'kelompok berikutnya'}.`
          : `Anda sekarang mengerjakan ${nextName || 'kelompok soal berikutnya'}.`,
      );
    } catch (err: unknown) {
      setSectionNotice(err instanceof Error ? err.message : 'Gagal berpindah kelompok soal.');
    } finally {
      setIsAdvancingSection(false);
    }
  };

  /**
   * Mode bebas pindah kelompok: kelompok yang sedang dibuka habis waktunya.
   * Server mengunci kelompok itu; peserta diberi pilihan kelompok lain.
   */
  const handleFreeSectionTimeout = async () => {
    const expiredName = currentSection()?.nama;
    setSectionNotice(
      `Waktu kelompok "${expiredName || 'saat ini'}" habis dan jawabannya terkunci. Pilih kelompok lain yang masih tersedia.`,
    );
    await sendHeartbeat();
    if (openSections().length === 0 && !isFinished()) {
      setShowTimeoutModal(true);
      void handleFinishExam();
    }
  };

  const handleSelectOption = (optionId: number) => {
    const q = currentQuestion();
    if (!q || isFinished() || isLocked() || isQuestionLocked(q)) return;

    setAnswersMap((prev) => {
      const current = prev[q.id] || {
        selectedOptionIds: [],
        answerText: '',
        isDoubtful: false,
        isSaved: false,
        attachments: [],
      };

      let newSelected: number[];
      if (q.tipeSoal === 'MULTIPLE_CHOICE') {
        newSelected = current.selectedOptionIds.includes(optionId)
          ? current.selectedOptionIds.filter((id) => id !== optionId)
          : [...current.selectedOptionIds, optionId];
      } else {
        newSelected = [optionId];
      }

      return {
        ...prev,
        [q.id]: {
          ...current,
          selectedOptionIds: newSelected,
          isSaved: false,
        },
      };
    });

    scheduleAnswerSync(q.id, 850);
  };

  const handleToggleDoubtful = () => {
    const q = currentQuestion();
    if (!q || isFinished() || isLocked() || isQuestionLocked(q)) return;

    setAnswersMap((prev) => {
      const current = prev[q.id] || {
        selectedOptionIds: [],
        answerText: '',
        isDoubtful: false,
        isSaved: false,
        attachments: [],
      };
      return {
        ...prev,
        [q.id]: {
          ...current,
          isDoubtful: !current.isDoubtful,
          isSaved: false,
        },
      };
    });

    scheduleAnswerSync(q.id, 850);
  };

  const handleInputText = (text: string) => {
    const q = currentQuestion();
    if (!q || isFinished() || isLocked() || isQuestionLocked(q)) return;

    setAnswersMap((prev) => {
      const current = prev[q.id] || {
        selectedOptionIds: [],
        answerText: '',
        isDoubtful: false,
        isSaved: false,
        attachments: [],
      };
      return {
        ...prev,
        [q.id]: {
          ...current,
          answerText: text,
          isSaved: false,
        },
      };
    });

    scheduleAnswerSync(q.id, 1600);
  };

  const handleEssayDraftChange = (qId: number, text: string) => {
    if (isFinished() || isLocked()) return;
    const essayQuestion = questions().find((item) => item.id === qId);
    if (essayQuestion && isQuestionLocked(essayQuestion)) return;
    const current = answersMap()[qId] || {
      selectedOptionIds: [],
      answerText: '',
      isDoubtful: false,
      isSaved: false,
      attachments: [],
    };
    const nextMap = {
      ...answersMap(),
      [qId]: { ...current, answerText: text, isSaved: false },
    };
    setAnswersMap(nextMap);
    dirtyQuestionIds.add(qId);
    const attId = attemptId();
    // Pakai map yang sudah diperbarui, bukan answersMap() yang masih basi.
    if (attId) saveDraftToStorage(attId, dirtyQuestionIds, nextMap);
  };

  const handleAutoSubmitOnTimeout = () => {
    setIsTimeoutSubmitted(true);
    setShowFinishModal(false);
    setShowTimeoutModal(true);
    handleFinishExam();
  };

  const handleFinishExam = async () => {
    const attId = attemptId();
    if (!attId) return;

    if (syncTimer) {
      window.clearTimeout(syncTimer);
      syncTimer = undefined;
    }
    if (syncRetryTimer) {
      window.clearTimeout(syncRetryTimer);
      syncRetryTimer = undefined;
    }

    setIsSubmitting(true);
    setShowFinishModal(false);
    setSubmitError(null);

    try {
      const latestMap = answersMap();
      const unsavedIds = new Set<number>(dirtyQuestionIds);
      for (const [idStr, ans] of Object.entries(latestMap)) {
        if (!ans.isSaved) {
          unsavedIds.add(Number(idStr));
        }
      }
      const pendingAnswers = Array.from(unsavedIds).map((qId) => {
        const ans = latestMap[qId];
        return {
          questionId: qId,
          selectedOptionIds: ans?.selectedOptionIds || [],
          answerText: ans?.answerText || '',
          attachmentIds: (ans?.attachments || []).map((attachment) => attachment.id),
          isDoubtful: ans?.isDoubtful || false,
        };
      });

      const sess = sessionData();
      const deviceId = getOrCreateCbtDeviceId();
      const res = await fetch(`${API_URL}/cbt/portal/session/finish`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(sess?.sessionToken ? { 'x-cbt-session-token': sess.sessionToken } : {}),
          'x-cbt-device-id': deviceId,
        },
        body: JSON.stringify({
          attemptId: attId,
          answers: pendingAnswers.length > 0 ? pendingAnswers : undefined,
          sessionToken: sess?.sessionToken,
          deviceFingerprint: deviceId,
        }),
      });

      let data: Record<string, unknown> | null = null;
      try {
        data = (await res.json()) as Record<string, unknown>;
      } catch {
        // non-json
      }

      if (!res.ok) {
        if (handleDeviceConflictResponse(res.status, data)) {
          return;
        }
        throw new Error(
          (data?.error as string) ||
            (data?.message as string) ||
            `Gagal mengirimkan ujian (${res.status} ${res.statusText}).`,
        );
      }

      dirtyQuestionIds.clear();
      clearDraftStorage(attId);
      clearOfflineProctorStorage(attId);
      stopAllExamIntervals();
      stopCamera();
      setShowTimeoutModal(false);
      setIsFinished(true);
      setFinishResult(data as unknown as CbtFinishResult);
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Terjadi kendala saat mengumpulkan ujian.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Helper Pertanyaan Aktif
  const currentQuestion = () => questions()[currentIndex()];
  const currentAnswer = () => (currentQuestion() ? answersMap()[currentQuestion().id] : null);

  const sectionsEnabled = () => sections().length > 0;
  const currentSection = () => sections().find((section) => section.key === currentSectionKey()) || null;
  const nextSection = () => {
    const list = sections();
    const index = list.findIndex((section) => section.key === currentSectionKey());
    return index >= 0 ? list[index + 1] || null : null;
  };
  const currentSectionRange = () => {
    const list = questions();
    let start = -1;
    let end = -1;
    for (let i = 0; i < list.length; i++) {
      if (list[i].sectionKey === currentSectionKey()) {
        if (start < 0) start = i;
        end = i;
      }
    }
    return { start, end };
  };
  const isQuestionLocked = (question: CbtQuestion) => {
    if (!sectionsEnabled() || !question.sectionKey) return false;
    if (allowSectionNavigation()) {
      const section = sections().find((item) => item.key === question.sectionKey);
      return !section || section.status === 'EXPIRED' || section.status === 'COMPLETED';
    }
    return question.sectionKey !== currentSectionKey();
  };

  const isSectionClosed = (section: CbtSectionState) => section.status === 'EXPIRED' || section.status === 'COMPLETED';
  const isSectionOpen = (section: CbtSectionState) => section.status === 'ACTIVE' || section.status === 'PENDING';
  const openSections = () => sections().filter((section) => isSectionOpen(section));
  const sectionRemainingFor = (section: CbtSectionState): number | null => {
    if (section.status !== 'ACTIVE') return null;
    if (!section.expiresAt) return null;
    const deadline = Date.parse(section.expiresAt);
    if (!Number.isFinite(deadline)) return null;
    return Math.max(0, Math.floor((deadline - clockNow()) / 1000));
  };

  const applySectionSync = (data: Record<string, unknown>) => {
    const incomingSections = Array.isArray(data.sections) ? (data.sections as CbtSectionState[]) : null;
    if (incomingSections) setSections(incomingSections);
    if (typeof data.allowSectionNavigation === 'boolean') {
      setAllowSectionNavigation(data.allowSectionNavigation);
    }

    const hasIncomingKey = Object.prototype.hasOwnProperty.call(data, 'currentSectionKey');
    if (hasIncomingKey) {
      const incomingKey = typeof data.currentSectionKey === 'string' ? data.currentSectionKey : null;
      const previousKey = currentSectionKey();
      setCurrentSectionKey(incomingKey);
      if (incomingKey && previousKey && incomingKey !== previousKey) {
        const nextIndex = questions().findIndex((question) => question.sectionKey === incomingKey);
        if (nextIndex >= 0) setCurrentIndex(nextIndex);
        if (data.autoAdvanced) {
          const nextName = incomingSections?.find((section) => section.key === incomingKey)?.nama;
          setSectionNotice(
            `Waktu kelompok soal sebelumnya habis. Anda dipindahkan ke ${nextName || 'kelompok berikutnya'}.`,
          );
        }
      }
    }

    if (typeof data.sectionRemainingSeconds === 'number') {
      setSectionRemainingSeconds(data.sectionRemainingSeconds);
    } else if (data.sectionRemainingSeconds === null) {
      setSectionRemainingSeconds(null);
    }
  };

  /** Pindah kelompok pada mode bebas (server tidak mengunci kelompok lama). */
  const switchSection = async (targetKey: string, options?: { goToFirstQuestion?: boolean }): Promise<boolean> => {
    const attId = attemptId();
    if (!attId || isAdvancingSection() || isFinished() || isLocked()) return false;
    if (targetKey === currentSectionKey()) return true;
    setIsAdvancingSection(true);
    try {
      await flushDirtyAnswers();
      const sess = sessionData();
      const deviceId = getOrCreateCbtDeviceId();
      const res = await fetch(`${API_URL}/cbt/portal/session/advance`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'x-cbt-session-token': sess?.sessionToken || '',
          'x-cbt-device-id': deviceId,
        },
        body: JSON.stringify({
          attemptId: attId,
          currentSectionKey: currentSectionKey(),
          targetSectionKey: targetKey,
          reason: 'MANUAL',
          sessionToken: sess?.sessionToken,
          deviceFingerprint: deviceId,
        }),
      });
      const data = (await res.json()) as Record<string, unknown>;
      if (!res.ok) throw new Error((data.error as string) || 'Gagal berpindah kelompok soal.');

      if (data.finish) {
        stopAllExamIntervals();
        setFinishResult(data.finish as CbtFinishResult);
        setIsFinished(true);
        setSectionNotice(null);
        return false;
      }

      const incomingSections = Array.isArray(data.sections) ? (data.sections as CbtSectionState[]) : null;
      if (incomingSections) setSections(incomingSections);
      if (typeof data.allowSectionNavigation === 'boolean') setAllowSectionNavigation(data.allowSectionNavigation);
      const incomingKey = typeof data.currentSectionKey === 'string' ? data.currentSectionKey : targetKey;
      setCurrentSectionKey(incomingKey);
      if (typeof data.sectionRemainingSeconds === 'number') {
        setSectionRemainingSeconds(data.sectionRemainingSeconds);
      } else if (data.sectionRemainingSeconds === null) {
        setSectionRemainingSeconds(null);
      }
      const nextName = incomingSections?.find((section) => section.key === incomingKey)?.nama;
      setSectionNotice(`Anda sekarang mengerjakan kelompok "${nextName || 'tujuan'}".`);
      if (options?.goToFirstQuestion !== false) {
        const nextIndex = questions().findIndex((question) => question.sectionKey === incomingKey);
        if (nextIndex >= 0) setCurrentIndex(nextIndex);
      }
      return true;
    } catch (err: unknown) {
      setSectionNotice(err instanceof Error ? err.message : 'Gagal berpindah kelompok soal.');
      return false;
    } finally {
      setIsAdvancingSection(false);
    }
  };

  const openSectionSwitch = (targetKey: string) => {
    setPendingSectionKey(targetKey);
    setShowSectionSwitchModal(true);
  };

  const goToQuestion = (index: number) => {
    const question = questions()[index];
    if (!question || isQuestionLocked(question)) return;
    if (allowSectionNavigation() && question.sectionKey && question.sectionKey !== currentSectionKey()) {
      void switchSection(question.sectionKey, { goToFirstQuestion: false }).then((ok) => {
        if (ok) setCurrentIndex(index);
      });
      return;
    }
    setCurrentIndex(index);
  };

  const goToNextQuestion = () => {
    if (sectionsEnabled() && allowSectionNavigation()) {
      if (currentIndex() >= questions().length - 1) {
        setShowFinishModal(true);
        return;
      }
      const nextIndex = currentIndex() + 1;
      const nextQuestion = questions()[nextIndex];
      if (nextQuestion?.sectionKey && nextQuestion.sectionKey !== currentSectionKey()) {
        if (isQuestionLocked(nextQuestion)) {
          setSectionNotice('Kelompok soal berikutnya sudah berakhir waktunya.');
          return;
        }
        void switchSection(nextQuestion.sectionKey).then((ok) => {
          if (ok) setCurrentIndex(nextIndex);
        });
        return;
      }
      setCurrentIndex(nextIndex);
      return;
    }
    if (sectionsEnabled() && currentIndex() >= currentSectionRange().end) {
      if (currentSection()?.status === 'ACTIVE') setShowSectionAdvanceModal(true);
      return;
    }
    setCurrentIndex((prev) => Math.min(questions().length - 1, prev + 1));
  };

  const goToPreviousQuestion = () => {
    if (sectionsEnabled() && allowSectionNavigation()) {
      if (currentIndex() <= 0) return;
      const prevIndex = currentIndex() - 1;
      const prevQuestion = questions()[prevIndex];
      if (prevQuestion?.sectionKey && prevQuestion.sectionKey !== currentSectionKey()) {
        if (isQuestionLocked(prevQuestion)) return;
        void switchSection(prevQuestion.sectionKey).then((ok) => {
          if (ok) setCurrentIndex(prevIndex);
        });
        return;
      }
      setCurrentIndex(prevIndex);
      return;
    }
    if (sectionsEnabled() && currentIndex() <= currentSectionRange().start) return;
    setCurrentIndex((prev) => Math.max(0, prev - 1));
  };

  // Rekap Jawaban
  const countAnswered = () => {
    let count = 0;
    for (const q of questions()) {
      const ans = answersMap()[q.id];
      if (
        ans &&
        (ans.selectedOptionIds.length > 0 || ans.answerText.trim().length > 0 || (ans.attachments?.length || 0) > 0)
      ) {
        count++;
      }
    }
    return count;
  };

  const countDoubtful = () => {
    let count = 0;
    for (const q of questions()) {
      if (answersMap()[q.id]?.isDoubtful) count++;
    }
    return count;
  };

  const countUnansweredInCurrentSection = () => {
    const { start, end } = currentSectionRange();
    if (start < 0 || end < 0) return 0;
    let count = 0;
    for (let i = start; i <= end; i++) {
      const ans = answersMap()[questions()[i]?.id];
      if (
        !ans ||
        (ans.selectedOptionIds.length === 0 &&
          ans.answerText.trim().length === 0 &&
          (ans.attachments?.length || 0) === 0)
      ) {
        count++;
      }
    }
    return count;
  };

  // Format Timer Jam:Menit:Detik
  const formatTimer = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return `${h > 0 ? `${h.toString().padStart(2, '0')}:` : ''}${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div class="min-h-dvh pb-[env(safe-area-inset-bottom)] bg-parchment dark:bg-secondary-950 text-secondary-900 dark:text-secondary-100 flex flex-col select-none">
      <style>{`
        @media print {
          body, html {
            display: none !important;
            visibility: hidden !important;
          }
        }
        .cbt-screen-blur {
          filter: blur(40px) brightness(0.2) !important;
          pointer-events: none !important;
          user-select: none !important;
        }
      `}</style>

      {/* 1. Layar Konfirmasi Awal (Sebelum Mulai) */}
      <Show when={!isExamStarted() && !isFinished()}>
        <div class="flex-1 flex flex-col items-center justify-center p-6 relative">
          {/* Tombol Tema Mode Gelap/Terang */}
          <div class="absolute top-4 right-4">
            <Show
              when={!forceLightMode()}
              fallback={
                <span
                  role="status"
                  aria-live="polite"
                  class="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full border border-secondary-200 bg-white text-secondary-700 text-xs font-semibold shadow-2xs cursor-not-allowed"
                  title="Pengawas mewajibkan mode terang selama ujian berlangsung."
                >
                  <span aria-hidden="true">☀️</span>
                  <span>Mode terang wajib</span>
                </span>
              }
            >
              <button
                type="button"
                onClick={toggleTheme}
                class="h-9 px-3.5 rounded-full border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-700 dark:text-secondary-200 hover:bg-secondary-50 dark:hover:bg-secondary-700 flex items-center gap-1.5 text-xs font-semibold shadow-2xs active:scale-95 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action"
                title={effectiveTheme() === 'dark' ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap'}
              >
                <span aria-hidden="true">{effectiveTheme() === 'dark' ? '☀️' : '🌙'}</span>
                <span>{effectiveTheme() === 'dark' ? 'Mode Terang' : 'Mode Gelap'}</span>
              </button>
            </Show>
          </div>

          <div class="max-w-xl w-full bg-pearl dark:bg-secondary-900 rounded-3xl p-8 border border-secondary-200/80 dark:border-secondary-800 shadow-xl">
            <div class="text-center mb-6">
              <span class="inline-block px-3 py-1 rounded-full bg-action/10 text-action text-caption font-semibold uppercase tracking-wider mb-2">
                Konfirmasi Peserta Ujian
              </span>
              <h2 class="text-title-2 font-bold text-secondary-900 dark:text-secondary-100">
                {sessionData()?.exam.judul}
              </h2>
              <p class="text-caption text-secondary-500 mt-1">{sessionData()?.schedule.namaSesi}</p>
            </div>

            <div class="space-y-3 bg-secondary-50 dark:bg-secondary-800/50 p-5 rounded-2xl mb-6 text-body border border-secondary-200/50 dark:border-secondary-700/50">
              <div class="flex justify-between">
                <span class="text-secondary-500">Nama Peserta:</span>
                <span class="font-semibold">{sessionData()?.participant.namaLengkap}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-secondary-500">Nomor Peserta:</span>
                <span class="font-mono font-semibold">{sessionData()?.participant.nomorPeserta}</span>
              </div>
              <Show when={sessionData()?.exam.label}>
                <div class="flex justify-between">
                  <span class="text-secondary-500">Paket Soal:</span>
                  <span class="font-semibold">Paket {sessionData()?.exam.label}</span>
                </div>
              </Show>
              <div class="flex justify-between">
                <span class="text-secondary-500">Durasi Ujian:</span>
                <span class="font-semibold text-action">{sessionData()?.exam.totalWaktuMenit} Menit</span>
              </div>
              <div class="flex justify-between">
                <span class="text-secondary-500">Nilai Ambang Batas:</span>
                <span class="font-semibold">{sessionData()?.exam.passingGrade}</span>
              </div>
              <div class="flex justify-between gap-4">
                <span class="text-secondary-500 shrink-0">Perangkat:</span>
                <span class="font-semibold text-right truncate" title={formatCbtClientSummary(clientInfoSnapshot)}>
                  {formatCbtClientSummary(clientInfoSnapshot)}
                </span>
              </div>
            </div>

            <CbtReadinessCheck
              fullscreenCapability={fullscreenCapability()}
              requireCamera={proctorSettings()?.requireCamera === true}
              onRequestFullscreen={() => {
                void requestExamFullscreen().then((capability) => {
                  setFullscreenCapability(capability);
                  setShowFullscreenPrompt(false);
                  if (capability === 'entered' || capability === 'standalone') {
                    fullscreenEnteredAt = Date.now();
                  }
                });
              }}
            />

            <div class="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-900 text-caption mb-6 space-y-1.5">
              <p class="font-bold flex items-center gap-1.5">
                <span>🛡️</span> Tata Tertib & Batasan Proctor Ujian:
              </p>
              <ul class="list-disc list-inside space-y-0.5 text-caption">
                <Show when={fullscreenCapability() === 'entered'}>
                  <li>Ujian dijalankan dalam mode layar penuh (Fullscreen).</li>
                </Show>
                <Show when={fullscreenCapability() === 'checking'}>
                  <li>
                    Mode layar penuh akan diaktifkan otomatis saat Anda menekan "Mulai" (bila didukung perangkat).
                  </li>
                </Show>
                <Show when={fullscreenCapability() === 'absent' || fullscreenCapability() === 'rejected'}>
                  <li>
                    Perangkat ini tidak menyediakan mode layar penuh browser. Ujian tetap terpantau melalui deteksi
                    perpindahan aplikasi dan watermark identitas — jangan berpindah aplikasi selama ujian.
                  </li>
                </Show>
                <li>Dilarang berpindah tab peramban atau meminimumkan jendela ujian.</li>
                <li>
                  Toleransi pelanggaran pindah jendela: maksimal <strong>{maxViolations()} kali</strong> (layar otomatis
                  terkunci jika terlampaui).
                </li>
                <Show when={proctorSettings()?.disableRightClick !== false}>
                  <li>Klik kanan, salin teks, dan pintasan Developer Tools dinonaktifkan.</li>
                </Show>
                <Show when={proctorSettings()?.preventScreenCapture !== false}>
                  <li>
                    {isIosTouch
                      ? 'Di perangkat iOS tangkapan layar tidak dapat diblokir oleh browser; setiap halaman ujian diberi watermark nomor peserta dan nama.'
                      : 'Tangkapan layar (PrintScreen / Shortcut) dilarang dan otomatis tercatat sebagai pelanggaran.'}
                  </li>
                </Show>
                <Show when={isIosTouch}>
                  <li>
                    Untuk pengawasan setara layar penuh, aktifkan Guided Access pada perangkat (lihat panduan "Kesiapan
                    Perangkat" di atas).
                  </li>
                </Show>
                <Show when={proctorSettings()?.requireCamera}>
                  <li class="font-semibold text-rose-700 dark:text-rose-400">
                    📷 Kamera web wajib diaktifkan selama ujian berlangsung untuk verifikasi pengawas.
                  </li>
                </Show>
              </ul>
            </div>

            <Show when={startError()}>
              <div class="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-900 text-caption mb-5 space-y-2">
                <div class="flex items-start gap-2.5">
                  <span class="text-base">⚠️</span>
                  <div>
                    <p class="font-bold text-body">Pemberitahuan Sistem Ujian</p>
                    <p class="mt-0.5">{startError()}</p>
                  </div>
                </div>
                <div class="pt-2 border-t border-rose-200 dark:border-rose-900/60 text-[11px] text-rose-600 dark:text-rose-400">
                  Jika Anda mengalami kendala teknis atau sesi terkunci, hubungi Pengawas Ruang untuk membuka kembali
                  akses tanpa kehilangan jawaban.
                </div>
              </div>
            </Show>

            <div class="flex flex-col gap-3">
              <Button
                type="button"
                variant="primary"
                size="lg"
                class="w-full py-4 rounded-full font-bold text-body"
                onClick={handleStartExam}
              >
                Mulai Pengerjaan Ujian Sekarang
              </Button>
            </div>
          </div>
        </div>
      </Show>

      {/* 2. Layar Selesai Ujian */}
      <Show when={isFinished()}>
        <div class="flex-1 flex items-center justify-center p-6">
          <div class="max-w-md w-full bg-pearl dark:bg-secondary-900 rounded-3xl p-8 border border-secondary-200/80 dark:border-secondary-800 shadow-xl text-center">
            <div class="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400 mx-auto flex items-center justify-center mb-4">
              <svg class="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <Show when={isTimeoutSubmitted()}>
              <div class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/80 text-xs font-semibold mb-3">
                <span>⏱️</span>
                <span>Dikumpulkan otomatis (Batas Waktu Telah Berakhir)</span>
              </div>
            </Show>
            <h2 class="text-title-2 font-bold mb-2">Ujian Berhasil Dikumpulkan</h2>
            <p class="text-caption text-secondary-500 mb-6">
              Terima kasih telah mengikuti ujian ini. Seluruh respon jawaban Anda telah tersimpan secara aman di sistem.
            </p>

            <Show
              when={finishResult()?.showResultImmediate}
              fallback={
                <div class="p-5 rounded-2xl bg-secondary-100/70 dark:bg-secondary-800/60 border border-secondary-200 dark:border-secondary-700 mb-6 text-caption text-secondary-600 dark:text-secondary-300 space-y-2">
                  <div class="font-bold text-secondary-900 dark:text-secondary-100 text-body flex items-center justify-center gap-1.5">
                    <span>📊</span>
                    <span>Hasil Ujian Disembunyikan</span>
                  </div>
                  <p class="text-caption text-secondary-500 leading-relaxed">
                    Sesuai kebijakan pengawas dan panitia ujian, perolehan nilai tidak ditampilkan secara langsung.
                    Nilai resmi akan diumumkan setelah seluruh sesi dan proses penilaian selesai.
                  </p>
                  <p class="text-[11px] text-secondary-400 italic">
                    Seluruh berkas jawaban dan naskah esai Anda telah tersimpan secara permanen.
                  </p>
                  <p class="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                    Nilai masih dapat berubah sampai dosen merilis nilai final.
                  </p>
                </div>
              }
            >
              <div class="p-5 rounded-2xl bg-action/5 border border-action/20 mb-4 space-y-2">
                <p class="text-caption font-semibold text-secondary-600 dark:text-secondary-400">
                  Nilai Akhir Sementara:
                </p>
                <div class="flex items-baseline justify-center gap-1.5">
                  <p class="text-title-1 font-bold text-action">
                    {finishResult()?.scaledScore ?? finishResult()?.finalScore}
                  </p>
                  <span class="text-xs text-secondary-500 font-medium">
                    (Skala 0 - {finishResult()?.nilaiMax ?? 100})
                  </span>
                </div>
                <Show when={finishResult()?.maxScore}>
                  <p class="text-xs text-secondary-500 font-mono">
                    Total Skor: {finishResult()?.finalScore?.toFixed(2)} / {finishResult()?.maxScore} Poin
                  </p>
                </Show>
                <span
                  class={`inline-block px-3 py-1 rounded-full text-caption font-semibold ${
                    finishResult()?.isPassed
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                      : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                  }`}
                >
                  {finishResult()?.isPassed ? 'MEMENUHI AMBANG BATAS' : 'BELUM MEMENUHI AMBANG BATAS'}
                </span>
                <p class="text-[11px] text-secondary-400">
                  Ambang Batas (Passing Grade):{' '}
                  <span class="font-semibold text-secondary-700 dark:text-secondary-300">
                    {finishResult()?.passingGrade ?? 60} Poin (Skala 0 - {finishResult()?.nilaiMax ?? 100})
                  </span>
                </p>
              </div>

              {/* Catatan / Pernyataan Profesional */}
              <div class="p-4 rounded-2xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/50 mb-3 text-left">
                <p class="text-[11px] font-semibold text-sky-800 dark:text-sky-200">
                  Nilai masih dapat berubah sampai dosen merilis nilai final, misalnya setelah koreksi esai atau
                  verifikasi pengawas.
                </p>
              </div>
              <div class="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 mb-6 text-left">
                <div class="flex items-start gap-2.5">
                  <span class="text-amber-600 dark:text-amber-400 text-base leading-none mt-0.5">ℹ️</span>
                  <div class="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                    <strong class="font-semibold block mb-0.5 text-amber-900 dark:text-amber-200">
                      Pernyataan Resmi Nilai:
                    </strong>
                    {finishResult()?.disclaimer ||
                      'Nilai yang tercantum merupakan kalkulasi sementara untuk butir soal objektif. Nilai akhir resmi masih dapat mengalami penyesuaian setelah dosen atau pengawas menyelesaikan koreksi dan penilaian manual pada butir soal esai.'}
                  </div>
                </div>
              </div>
            </Show>

            <div class="p-3.5 rounded-2xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 text-left mb-4">
              <p class="text-[11px] text-blue-800 dark:text-blue-300 leading-relaxed">
                <strong class="font-semibold">Ingin melanjutkan pekerjaan?</strong> Jika pengawas mengizinkan Anda
                melanjutkan setelah submit tidak sengaja, tekan <strong>Muat Ulang Ujian</strong>. Jawaban yang sudah
                tersimpan tetap ada dan timer akan memakai sisa waktu terakhir.
              </p>
            </div>

            <div class="space-y-2">
              <Button
                type="button"
                variant="primary"
                class="w-full rounded-full font-semibold"
                onClick={() => window.location.reload()}
              >
                Muat Ulang Ujian
              </Button>
              <Button
                type="button"
                variant="secondary"
                class="w-full rounded-full"
                onClick={() => {
                  sessionStorage.clear();
                  navigate('/cbt/login');
                }}
              >
                Keluar ke Halaman Login
              </Button>
            </div>
          </div>
        </div>
      </Show>

      {/* 2b. Overlay Sesi Ditutup (Auto-save & submit) */}
      <Show when={isSessionClosing() && !isFinished()}>
        <div class="fixed inset-0 z-[115] bg-black/85 backdrop-blur-md flex items-center justify-center p-6 text-center">
          <div class="max-w-md w-full bg-pearl dark:bg-secondary-900 rounded-3xl p-8 border border-amber-400 shadow-2xl space-y-4">
            <div class="w-16 h-16 rounded-full bg-amber-100 text-amber-600 dark:bg-amber-950 dark:text-amber-400 mx-auto flex items-center justify-center">
              <span class="w-8 h-8 rounded-full border-2 border-amber-500 border-t-transparent animate-spin" />
            </div>
            <h3 class="text-title-2 font-bold text-secondary-900 dark:text-secondary-100">Sesi Ujian Ditutup</h3>
            <p class="text-caption text-secondary-600 dark:text-secondary-300 leading-relaxed">
              {sessionClosingMessage()}
            </p>
            <p class="text-[11px] text-secondary-400 italic">
              Jangan tutup halaman ini sampai proses pengumpulan selesai.
            </p>
          </div>
        </div>
      </Show>

      {/* 3. Layar Terkunci (Screen Lock Modal) */}
      <Show when={isLocked() && !isFinished()}>
        <div class="fixed inset-0 z-[110] bg-black/80 backdrop-blur-md flex items-center justify-center p-6 text-center">
          <div class="max-w-md w-full bg-pearl dark:bg-secondary-900 rounded-3xl p-8 border border-rose-500 shadow-2xl">
            <div class="w-16 h-16 rounded-full bg-rose-100 text-rose-600 dark:bg-rose-950 dark:text-rose-400 mx-auto flex items-center justify-center mb-4 animate-pulse">
              <svg class="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M12 15v2m0 0v2m0-2h2m-2 0H10m11-3.5V17a2 2 0 01-2 2H5a2 2 0 01-2-2v-5.5a2 2 0 012-2h14a2 2 0 012 2z"
                />
              </svg>
            </div>
            <h3 class="text-title-2 font-bold text-rose-600 mb-2">Layar Ujian Terkunci Sementara</h3>
            <p class="text-caption text-secondary-600 dark:text-secondary-300 mb-4">{lockReason()}</p>
            <div class="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-900 text-caption text-left mb-6 space-y-1.5">
              <p class="font-bold flex items-center gap-1.5 text-xs">
                <span>🛡️</span>
                <span>Integritas Ujian & Jawaban Anda Tersimpan Aman:</span>
              </p>
              <p class="text-[12px] leading-relaxed">
                Layar ujian terkunci otomatis karena batas pelanggaran terlampaui.{' '}
                <strong>Seluruh jawaban Anda sebelumnya tetap tersimpan utuh di server.</strong>
              </p>
              <p class="text-[12px] leading-relaxed">
                Silakan laporkan kepada Pengawas Ruang ujian untuk diverifikasi. Pengawas akan membuka kunci dari meja
                pengawasan, lalu tekan tombol di bawah untuk langsung melanjutkan pengerjaan soal.
              </p>
            </div>
            <Button
              type="button"
              variant="primary"
              class="w-full rounded-full font-semibold shadow-sm"
              disabled={isCheckingLock()}
              onClick={checkLockOrResume}
            >
              {isCheckingLock() ? 'Memeriksa Izin Pengawas...' : 'Periksa Izin Pengawas / Lanjutkan Ujian'}
            </Button>
          </div>
        </div>
      </Show>

      {/* Modal Peringatan Pelanggaran Real-Time */}
      <Show when={cheatWarning() && !isLocked() && !isFinished()}>
        <div class="fixed inset-0 z-[105] bg-black/60 backdrop-blur-sm flex items-center justify-center p-6 text-center animate-fade-in">
          <div class="max-w-md w-full bg-pearl dark:bg-secondary-900 rounded-3xl p-6 border-2 border-amber-500 shadow-2xl">
            <div class="w-14 h-14 rounded-full bg-amber-100 text-amber-600 dark:bg-amber-950 dark:text-amber-400 mx-auto flex items-center justify-center mb-3">
              <svg class="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                />
              </svg>
            </div>
            <h3 class="text-headline font-bold text-amber-600 dark:text-amber-400 mb-1">
              Peringatan Integritas Ujian!
            </h3>
            <p class="text-caption text-secondary-600 dark:text-secondary-300 mb-4">{cheatWarning()?.keterangan}</p>
            <div class="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 mb-5 text-caption text-left">
              <span class="font-bold text-amber-800 dark:text-amber-300 block">
                Pelanggaran ke-{cheatWarning()?.count} dari batas maksimal {cheatWarning()?.max}.
              </span>
              <p class="text-secondary-500 dark:text-secondary-400 mt-1">
                Jika Anda kembali melakukan pelanggaran hingga batas maksimal, layar akan TERKUNCI permanen dan hanya
                dapat dibuka oleh Pengawas Ruang.
              </p>
            </div>
            <Button
              type="button"
              variant="primary"
              class="w-full rounded-full bg-amber-600 hover:bg-amber-700 text-white font-semibold"
              onClick={async () => {
                setCheatWarning(null);
                if (!isFullscreenActive()) {
                  const capability = await requestExamFullscreen();
                  setFullscreenCapability(capability);
                  if (capability === 'entered' || capability === 'standalone') {
                    fullscreenEnteredAt = Date.now();
                    setShowFullscreenPrompt(false);
                  }
                }
              }}
            >
              Saya Mengerti dan Kembali ke Ujian
            </Button>
          </div>
        </div>
      </Show>

      {/* 4. Layar Pengerjaan Soal (Header + Main + Sidebar Grid) */}
      <Show when={isExamStarted() && !isFinished()}>
        {/* Dynamic Security Anti-Screenshot Watermark */}
        <div class="pointer-events-none fixed inset-0 z-20 flex flex-wrap items-center justify-around overflow-hidden opacity-[0.08] dark:opacity-[0.1] select-none text-slate-900 dark:text-white font-mono font-bold text-xs rotate-[-15deg] gap-24 p-8">
          <For each={Array(32).fill(0)}>
            {() => (
              <div class="whitespace-nowrap tracking-wider text-center">
                <div>
                  <span>{sessionData()?.participant.nomorPeserta}</span> •{' '}
                  <span>{sessionData()?.participant.namaLengkap}</span> • CBT SIMAK
                </div>
                <div class="text-[9px] font-semibold opacity-80">
                  {new Date().toLocaleString('id-ID', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                </div>
              </div>
            )}
          </For>
        </div>

        <Show
          when={showFullscreenPrompt() || fullscreenCapability() === 'absent' || fullscreenCapability() === 'rejected'}
        >
          <div
            class={`sticky top-0 z-40 px-4 py-2 text-white text-xs font-semibold flex flex-wrap items-center justify-center gap-2 text-center shadow-sm ${
              showFullscreenPrompt() ? 'bg-amber-600' : 'bg-sky-600'
            }`}
          >
            <span aria-hidden="true">{showFullscreenPrompt() ? '⚠️' : 'ℹ️'}</span>
            <span>
              {showFullscreenPrompt()
                ? 'Mode layar penuh terlepas. Kembali ke layar penuh agar tidak tercatat sebagai pelanggaran.'
                : fullscreenCapability() === 'rejected'
                  ? 'Browser ini menolak mode layar penuh. Ujian tetap berjalan dan tetap terpantau — jangan berpindah aplikasi.'
                  : isIosTouch
                    ? 'iPhone/iPad tidak menyediakan layar penuh untuk halaman web. Ujian tetap terpantau melalui deteksi perpindahan aplikasi dan watermark identitas.'
                    : 'Perangkat ini tidak mendukung mode layar penuh browser. Ujian tetap diawasi melalui deteksi perpindahan aplikasi.'}
            </span>
            <Show when={showFullscreenPrompt() && fullscreenCapability() === 'entered'}>
              <button
                type="button"
                onClick={() => {
                  void requestExamFullscreen().then((capability) => {
                    if (capability === 'entered' || capability === 'standalone') {
                      fullscreenEnteredAt = Date.now();
                      setShowFullscreenPrompt(false);
                    }
                  });
                }}
                class="rounded-full bg-white/20 px-3 py-1 font-bold hover:bg-white/30 active:scale-95 transition"
              >
                Ketuk untuk Layar Penuh
              </button>
            </Show>
            <span class="text-[10px] font-normal opacity-80">{fullscreenCapabilityLabel(fullscreenCapability())}</span>
          </div>
        </Show>

        <Show when={isOffline() || pendingViolationCount() > 0}>
          <div class="sticky top-0 z-40 px-4 py-2 bg-amber-600 text-white text-xs font-semibold flex items-center justify-center gap-2 text-center shadow-sm">
            <span>📡</span>
            <span>
              {isOffline()
                ? 'Koneksi terputus (Offline) — Pengawasan proctor tetap aktif dan catatan akan disinkronkan otomatis saat kembali online.'
                : `Menyinkronkan ${pendingViolationCount()} catatan pengawasan tertunda ke server...`}
            </span>
          </div>
        </Show>

        <Show when={captureNotice()}>
          <div class="sticky top-0 z-40 px-4 py-2 bg-rose-600 text-white text-xs font-semibold flex items-center justify-center gap-2 text-center shadow-sm">
            <span>⚠️</span>
            <span>Tangkapan layar terdeteksi dan dilaporkan ke pengawas ruang.</span>
          </div>
        </Show>

        {/* Pull-down pill handle when header is collapsed (Default) */}
        <Show when={!isHeaderExpanded()}>
          <div class="sticky top-0 z-30 flex justify-center pt-1.5 pb-1 px-4 pointer-events-none">
            <button
              type="button"
              onClick={() => setIsHeaderExpanded(true)}
              class="pointer-events-auto px-4 py-1 rounded-full bg-pearl/95 dark:bg-secondary-900/95 backdrop-blur-md border border-secondary-200/80 dark:border-secondary-700 shadow-sm flex items-center gap-2 text-xs font-semibold hover:border-action active:scale-95 transition"
              title="Tampilkan panel atas (Timer & Selesai Ujian)"
            >
              <div
                class={`flex items-center gap-1 font-mono font-bold ${
                  remainingSeconds() < 300
                    ? 'text-rose-600 dark:text-rose-400 animate-pulse'
                    : 'text-action dark:text-action-light'
                }`}
              >
                <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
                <span>{formatTimer(remainingSeconds())}</span>
              </div>
              <span class="text-secondary-400">•</span>
              <span class="text-secondary-600 dark:text-secondary-300 flex items-center gap-1">
                <span>Panel & Submit</span>
                <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" />
                </svg>
              </span>
            </button>
          </div>
        </Show>

        {/* Header Frosted Bar (Expanded) */}
        <Show when={isHeaderExpanded()}>
          <header class="sticky top-0 z-30 bg-pearl/95 dark:bg-secondary-900/95 backdrop-blur-md border-b border-secondary-200/80 dark:border-secondary-800 px-3 sm:px-6 py-2.5 flex items-center justify-between gap-2 transition-all">
            {/* Left: 1-Line Exam Title & 1-Line Participant ID */}
            <div class="min-w-0 flex-1 pr-1 sm:pr-3">
              <h3
                class="text-xs sm:text-subheadline font-bold tracking-tight text-secondary-900 dark:text-secondary-100 truncate whitespace-nowrap overflow-hidden text-ellipsis"
                title={sessionData()?.exam.judul}
              >
                {sessionData()?.exam.judul}
              </h3>
              <p
                class="text-[11px] sm:text-caption text-secondary-500 truncate whitespace-nowrap overflow-hidden text-ellipsis"
                title={`${sessionData()?.participant.namaLengkap} (${sessionData()?.participant.nomorPeserta})`}
              >
                {sessionData()?.participant.namaLengkap} ({sessionData()?.participant.nomorPeserta})
              </p>
            </div>

            <div class="flex items-center gap-1.5 sm:gap-3 shrink-0">
              {/* KaTeX Math Scale Controls */}
              <div class="hidden sm:flex items-center gap-1 bg-secondary-100 dark:bg-secondary-800 px-2 py-1 rounded-full border border-secondary-200 dark:border-secondary-700 text-xs text-secondary-700 dark:text-secondary-300">
                <span class="font-mono font-bold text-action text-[11px] pl-0.5">∑</span>
                <button
                  type="button"
                  onClick={() => setMathScale(Math.max(0.9, Math.round((mathScale() - 0.25) * 100) / 100))}
                  class="w-5 h-5 rounded-full flex items-center justify-center font-bold hover:bg-white dark:hover:bg-secondary-700 active:scale-95 transition"
                  title="Perkecil Notasi Rumus KaTeX (-25%)"
                >
                  -
                </button>
                <button
                  type="button"
                  onClick={cycleMathScale}
                  class="font-mono font-bold text-[11px] min-w-[34px] text-center hover:underline cursor-pointer"
                  title="Klik untuk siklus ukuran rumus (100% - 200%)"
                >
                  {Math.round(mathScale() * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => setMathScale(Math.min(2.0, Math.round((mathScale() + 0.25) * 100) / 100))}
                  class="w-5 h-5 rounded-full flex items-center justify-center font-bold hover:bg-white dark:hover:bg-secondary-700 active:scale-95 transition"
                  title="Perbesar Notasi Rumus KaTeX (+25%)"
                >
                  +
                </button>
              </div>

              {/* Theme Toggle Button (Terang / Gelap) */}
              <Show
                when={!forceLightMode()}
                fallback={
                  <span
                    role="status"
                    aria-live="polite"
                    class="w-11 h-11 sm:w-auto sm:px-3 sm:py-1.5 rounded-full border border-secondary-200 bg-white text-secondary-700 flex items-center justify-center gap-1.5 text-xs font-semibold shadow-2xs cursor-not-allowed"
                    title="Pengawas mewajibkan mode terang selama ujian berlangsung."
                  >
                    <span aria-hidden="true">☀️</span>
                    <span class="hidden md:inline">Mode terang wajib</span>
                  </span>
                }
              >
                <button
                  type="button"
                  onClick={toggleTheme}
                  class="w-11 h-11 sm:w-auto sm:px-3 sm:py-1.5 rounded-full border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-700 dark:text-secondary-200 hover:bg-secondary-50 dark:hover:bg-secondary-700 flex items-center justify-center gap-1.5 text-xs font-semibold shadow-2xs active:scale-95 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action"
                  title={effectiveTheme() === 'dark' ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap'}
                >
                  <span aria-hidden="true">{effectiveTheme() === 'dark' ? '☀️' : '🌙'}</span>
                  <span class="hidden md:inline">{effectiveTheme() === 'dark' ? 'Mode Terang' : 'Mode Gelap'}</span>
                </button>
              </Show>

              {/* Toggle Panel Navigasi Butir Soal */}
              <button
                type="button"
                onClick={() => setShowNavPalette(!showNavPalette())}
                aria-expanded={showNavPalette()}
                class={`w-11 h-11 sm:w-auto sm:px-3 sm:py-1.5 rounded-full border flex items-center justify-center gap-1.5 text-xs font-semibold shadow-2xs active:scale-95 transition ${
                  showNavPalette()
                    ? 'bg-action/10 text-action border-action/30 dark:text-action-ondark'
                    : 'bg-white dark:bg-secondary-800 text-secondary-700 dark:text-secondary-200 border-secondary-200 dark:border-secondary-700 hover:bg-secondary-50 dark:hover:bg-secondary-700'
                }`}
                title={showNavPalette() ? 'Sembunyikan Panel Navigasi Soal' : 'Tampilkan Panel Navigasi Soal'}
              >
                <span>🧭</span>
                <span class="hidden md:inline">Navigasi</span>
              </button>

              {/* Timer Badge */}
              <div
                class={`px-2.5 sm:px-3 py-1.5 rounded-full font-mono text-xs sm:text-subheadline font-bold flex items-center gap-1.5 whitespace-nowrap ${
                  remainingSeconds() < 300
                    ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400 animate-pulse border border-rose-300 dark:border-rose-800'
                    : 'bg-secondary-100 dark:bg-secondary-800 text-secondary-800 dark:text-secondary-100'
                }`}
              >
                <svg class="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="2"
                    d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
                <span>{formatTimer(remainingSeconds())}</span>
              </div>

              {/* Submit Button (Icon on mobile, Icon+Text on desktop) */}
              <button
                type="button"
                onClick={() => setShowFinishModal(true)}
                class="h-11 sm:h-9 px-3 sm:px-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition shrink-0"
                title="Selesai & Kumpulkan Ujian"
              >
                <svg
                  class="w-3.5 h-3.5 shrink-0"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  stroke-width="2.2"
                >
                  <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
                </svg>
                <span class="hidden sm:inline whitespace-nowrap">Selesai Ujian</span>
              </button>

              {/* Button to collapse header up */}
              <button
                type="button"
                onClick={() => setIsHeaderExpanded(false)}
                class="w-11 h-11 sm:w-8 sm:h-8 rounded-full border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-600 dark:text-secondary-300 hover:text-secondary-900 flex items-center justify-center active:scale-95 transition shrink-0"
                title="Sembunyikan Header ke Atas"
              >
                <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M5 15l7-7 7 7" />
                </svg>
              </button>
            </div>
          </header>
        </Show>

        {/* Content Area */}
        <div class="flex-1 flex flex-col md:flex-row max-w-7xl w-full mx-auto p-3 sm:p-4 md:p-6 gap-4 sm:gap-6">
          {/* Main Question Box */}
          <div class="flex-1 flex flex-col bg-pearl dark:bg-secondary-900 rounded-2xl sm:rounded-3xl p-4 sm:p-6 md:p-8 border border-secondary-200/80 dark:border-secondary-800 shadow-sm">
            <Show when={currentQuestion()}>
              {(q) => (
                <div class="flex-1 flex flex-col">
                  {/* Question Header */}
                  <div class="flex items-center justify-between gap-2 flex-wrap pb-4 mb-4 border-b border-secondary-200/60 dark:border-secondary-800">
                    <div class="flex items-center gap-2 flex-wrap">
                      <span class="text-title-3 font-bold text-secondary-900 dark:text-secondary-100">
                        Soal No. {currentIndex() + 1}
                      </span>
                      <Show when={q().topicNama}>
                        <span class="text-caption font-semibold px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800">
                          📂 {q().topicNama}
                        </span>
                      </Show>
                    </div>
                    <div class="flex items-center gap-2 flex-wrap">
                      <span class="text-caption font-semibold px-2.5 py-1 rounded-full bg-secondary-100 dark:bg-secondary-800 text-secondary-600 dark:text-secondary-300">
                        Bobot: {q().bobot} Poin
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowNavPalette(!showNavPalette())}
                        aria-expanded={showNavPalette()}
                        class={`px-3 py-1 rounded-full text-xs font-semibold border transition active:scale-95 flex items-center gap-1.5 ${
                          showNavPalette()
                            ? 'bg-action/10 text-action border-action/30 dark:text-action-ondark'
                            : 'bg-secondary-100 text-secondary-700 border-secondary-200 dark:bg-secondary-800 dark:text-secondary-300 dark:border-secondary-700'
                        }`}
                        title="Tampilkan atau sembunyikan panel navigasi butir soal"
                      >
                        <span>🧭</span>
                        <span>
                          {showNavPalette()
                            ? 'Sembunyikan Navigasi'
                            : `Navigasi (${currentIndex() + 1}/${questions().length})`}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Bar Kelompok Soal & Timer */}
                  <Show when={sectionsEnabled() && currentSection()}>
                    {(section) => (
                      <div class="mb-4 rounded-2xl border border-secondary-200/80 dark:border-secondary-800 bg-secondary-50/80 dark:bg-secondary-800/40 px-4 py-3 space-y-2.5">
                        <Show
                          when={allowSectionNavigation()}
                          fallback={
                            <div class="flex items-center justify-between gap-3 flex-wrap">
                              <div class="min-w-0">
                                <div class="flex items-center gap-2 flex-wrap">
                                  <span class="text-[11px] font-bold uppercase tracking-wide text-secondary-500 dark:text-secondary-400">
                                    Kelompok
                                  </span>
                                  <span class="text-caption font-bold text-secondary-900 dark:text-secondary-100 truncate">
                                    {section().nama}
                                  </span>
                                  <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-secondary-200/80 dark:bg-secondary-700 text-secondary-600 dark:text-secondary-300">
                                    Soal {currentSectionRange().start + 1}–{currentSectionRange().end + 1}
                                  </span>
                                </div>
                                <p class="text-[11px] text-secondary-500 dark:text-secondary-400 mt-0.5">
                                  {section().durasiMenit == null
                                    ? 'Tanpa batas waktu kelompok — lanjutkan manual ke kelompok berikutnya.'
                                    : `Batas waktu kelompok ${section().durasiMenit} menit. Sisa waktu tidak dibawa ke kelompok berikutnya.`}
                                </p>
                              </div>
                              <Show when={section().durasiMenit != null}>
                                <div
                                  class={`px-3 py-1.5 rounded-full font-mono text-caption font-bold flex items-center gap-1.5 shrink-0 ${
                                    (sectionRemainingSeconds() ?? 0) <= 60
                                      ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400 border border-rose-300 dark:border-rose-800 animate-pulse'
                                      : (sectionRemainingSeconds() ?? 0) <= 300
                                        ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400 border border-amber-300 dark:border-amber-800'
                                        : 'bg-white dark:bg-secondary-900 text-secondary-700 dark:text-secondary-200 border border-secondary-200 dark:border-secondary-700'
                                  }`}
                                >
                                  <span>⏱</span>
                                  <span>{formatTimer(sectionRemainingSeconds() ?? 0)}</span>
                                </div>
                              </Show>
                            </div>
                          }
                        >
                          <div class="flex items-center justify-between gap-2 flex-wrap">
                            <div class="flex items-center gap-2 flex-wrap">
                              <span class="text-[11px] font-bold uppercase tracking-wide text-secondary-500 dark:text-secondary-400">
                                Kelompok
                              </span>
                              <span class="text-caption font-bold text-secondary-900 dark:text-secondary-100 truncate">
                                {section().nama}
                              </span>
                              <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-action/10 text-action">
                                Bebas pindah
                              </span>
                            </div>
                            <span class="text-[10px] text-secondary-500 dark:text-secondary-400">
                              Timer tiap kelompok berjalan sejak dibuka
                            </span>
                          </div>
                          <div class="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                            <For each={sections()}>
                              {(item) => {
                                const isCurrent = () => item.key === currentSectionKey();
                                const closed = () => isSectionClosed(item);
                                const remaining = () => sectionRemainingFor(item);
                                return (
                                  <button
                                    type="button"
                                    disabled={closed() || isCurrent() || isAdvancingSection()}
                                    onClick={() => openSectionSwitch(item.key)}
                                    title={
                                      closed()
                                        ? `Kelompok "${item.nama}" sudah berakhir waktunya`
                                        : isCurrent()
                                          ? `Anda sedang di kelompok "${item.nama}"`
                                          : `Pindah ke kelompok "${item.nama}"`
                                    }
                                    class={`shrink-0 rounded-xl border px-3 py-2 text-left transition active:scale-95 disabled:active:scale-100 ${
                                      isCurrent()
                                        ? 'border-action bg-action/10 text-action-dark dark:text-action-ondark ring-1 ring-action/30'
                                        : closed()
                                          ? 'border-secondary-200 dark:border-secondary-700 bg-secondary-100/60 dark:bg-secondary-800/60 text-secondary-400 dark:text-secondary-500 cursor-not-allowed'
                                          : 'border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 text-secondary-700 dark:text-secondary-200 hover:border-action/60'
                                    }`}
                                  >
                                    <span class="block text-[11px] font-bold truncate max-w-[11rem]">{item.nama}</span>
                                    <span class="block text-[10px] font-mono mt-0.5">
                                      {closed()
                                        ? 'Waktu habis'
                                        : item.status === 'PENDING'
                                          ? 'Belum dibuka · tap untuk mulai'
                                          : remaining() != null
                                            ? `Sisa ${formatTimer(remaining() as number)}`
                                            : item.status === 'ACTIVE'
                                              ? 'Aktif · tanpa batas'
                                              : '—'}
                                    </span>
                                  </button>
                                );
                              }}
                            </For>
                          </div>
                        </Show>
                      </div>
                    )}
                  </Show>

                  <Show when={currentSection() && isSectionClosed(currentSection()!)}>
                    <div class="mb-4 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 px-4 py-2.5 text-caption font-semibold flex items-start gap-2">
                      <span>🔒</span>
                      <span>
                        Waktu kelompok ini sudah habis sehingga jawabannya terkunci. Pilih kelompok lain yang masih
                        tersedia pada bar kelompok di atas untuk melanjutkan.
                      </span>
                    </div>
                  </Show>

                  <Show when={sectionNotice()}>
                    <div class="mb-4 rounded-xl border border-action/30 bg-action/10 text-action dark:text-action-ondark px-4 py-2.5 text-caption font-semibold flex items-center justify-between gap-3">
                      <span>{sectionNotice()}</span>
                      <button
                        type="button"
                        class="text-xs font-bold hover:underline shrink-0"
                        onClick={() => setSectionNotice(null)}
                      >
                        Tutup
                      </button>
                    </div>
                  </Show>

                  {/* Wacana / Stimulus (Jika ada) */}
                  <Show when={q().passage}>
                    {(pas) => (
                      <div class="p-4 rounded-2xl bg-secondary-50 dark:bg-secondary-800/40 border border-secondary-200 dark:border-secondary-800 mb-6">
                        <h4 class="text-caption font-bold text-secondary-700 dark:text-secondary-300 mb-2">
                          {pas().judul}
                        </h4>
                        <div class="prose dark:prose-invert max-w-none text-body">
                          <MarkdownViewer content={pas().kontenMarkdown} imagePreset="question" />
                        </div>
                        <Show when={pas().audioUrl}>
                          <div class="mt-3">
                            <audio controls src={pas().audioUrl!} class="w-full" />
                          </div>
                        </Show>
                      </div>
                    )}
                  </Show>

                  {/* Pertanyaan */}
                  <div class="prose dark:prose-invert max-w-none text-body mb-8">
                    <MarkdownViewer content={q().pertanyaanMarkdown} imagePreset="question" />
                  </div>

                  {/* Opsi Jawaban (Pilihan Ganda) */}
                  <Show
                    when={['SINGLE_CHOICE', 'WEIGHTED_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE'].includes(q().tipeSoal)}
                  >
                    <div class="grid grid-cols-1 md:grid-cols-2 gap-3 mb-8">
                      <For each={q().opsi}>
                        {(opt, idx) => {
                          const isSelected = () => currentAnswer()?.selectedOptionIds.includes(opt.id) || false;
                          const fixedLetter = () => String.fromCharCode(65 + idx());
                          return (
                            <div
                              onClick={() => handleSelectOption(opt.id)}
                              class={`p-4 rounded-2xl border transition-all cursor-pointer flex items-start gap-3.5 ${
                                isSelected()
                                  ? 'bg-action/5 border-action ring-2 ring-action/20 text-action-dark dark:text-action-ondark'
                                  : 'bg-white dark:bg-secondary-800 border-secondary-200 dark:border-secondary-700 hover:border-secondary-300 dark:hover:border-secondary-600'
                              }`}
                            >
                              <div
                                class={`w-7 h-7 shrink-0 rounded-full flex items-center justify-center font-bold text-caption transition-colors mt-0.5 ${
                                  isSelected()
                                    ? 'bg-action text-white'
                                    : 'bg-secondary-100 dark:bg-secondary-700 text-secondary-700 dark:text-secondary-300'
                                }`}
                              >
                                {fixedLetter()}
                              </div>
                              <div class="flex-1 min-w-0 text-body">
                                <MarkdownViewer content={opt.teksMarkdown} imagePreset="option" />
                              </div>
                            </div>
                          );
                        }}
                      </For>
                    </div>
                  </Show>

                  {/* Input Isian Singkat / Esai */}
                  <Show when={q().tipeSoal === 'ESSAY' ? q().id : false} keyed>
                    <div class="mb-8">
                      <CbtEssayEditor
                        attemptId={attemptId() || 0}
                        questionId={q().id}
                        value={currentAnswer()?.answerText || ''}
                        disabled={isFinished() || isLocked() || isQuestionLocked(q())}
                        sessionToken={sessionData()?.sessionToken}
                        deviceFingerprint={getOrCreateCbtDeviceId()}
                        attachments={currentAnswer()?.attachments || []}
                        onAttachmentsChange={(attachments) => handleAttachmentsChange(q().id, attachments)}
                        onContentChange={(text) => handleEssayDraftChange(q().id, text)}
                        onSaveToServer={async (text) => {
                          await saveCurrentAnswerToServer(q().id, text);
                        }}
                      />
                    </div>
                  </Show>

                  <Show when={q().tipeSoal === 'SHORT_ANSWER'}>
                    <div class="mb-8">
                      <label class="block text-caption font-semibold text-secondary-600 dark:text-secondary-400 mb-2">
                        Tulis Jawaban Singkat Anda:
                      </label>
                      <input
                        type="text"
                        value={currentAnswer()?.answerText || ''}
                        onInput={(e) => handleInputText(e.currentTarget.value)}
                        placeholder="Ketik jawaban singkat di sini..."
                        disabled={isFinished() || isLocked() || isQuestionLocked(q())}
                        spellcheck={false}
                        autocorrect="off"
                        autocapitalize="off"
                        autocomplete="off"
                        class="w-full p-4 rounded-2xl border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-body focus:outline-none focus:ring-2 focus:ring-action/30 focus:border-action"
                      />
                    </div>
                  </Show>

                  {/* Navigasi Bawah */}
                  <div class="mt-auto pt-6 border-t border-secondary-200/60 dark:border-secondary-800 flex items-center justify-between gap-2 sm:gap-4">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={
                        currentIndex() === 0 ||
                        (sectionsEnabled() &&
                          !allowSectionNavigation() &&
                          currentIndex() <= currentSectionRange().start)
                      }
                      onClick={goToPreviousQuestion}
                      class="rounded-full px-3.5 py-2 sm:px-5 sm:py-2.5 flex items-center justify-center gap-1.5"
                      title="Soal Sebelumnya"
                    >
                      <span class="text-base leading-none">←</span>
                      <span class="hidden sm:inline">Sebelumnya</span>
                    </Button>

                    <Button
                      type="button"
                      variant={currentAnswer()?.isDoubtful ? 'warning' : 'secondary'}
                      onClick={handleToggleDoubtful}
                      class="rounded-full px-3.5 py-2 sm:px-5 sm:py-2.5 flex items-center justify-center gap-1.5"
                      title={currentAnswer()?.isDoubtful ? 'Tandai Yakin' : 'Tandai Ragu-ragu'}
                    >
                      <span class="text-base leading-none">{currentAnswer()?.isDoubtful ? '★' : '☆'}</span>
                      <span class="hidden sm:inline">
                        {currentAnswer()?.isDoubtful ? 'Ragu-ragu (Ditandai)' : 'Ragu-ragu'}
                      </span>
                    </Button>

                    <Button
                      type="button"
                      variant="primary"
                      disabled={
                        allowSectionNavigation() && sectionsEnabled()
                          ? currentIndex() >= questions().length - 1
                          : !sectionsEnabled() && currentIndex() >= questions().length - 1
                            ? true
                            : sectionsEnabled() && currentIndex() >= currentSectionRange().end
                              ? currentSection()?.status !== 'ACTIVE'
                              : false
                      }
                      onClick={goToNextQuestion}
                      class="rounded-full px-3.5 py-2 sm:px-5 sm:py-2.5 flex items-center justify-center gap-1.5"
                      title="Soal Selanjutnya"
                    >
                      <span class="hidden sm:inline">
                        {sectionsEnabled() && allowSectionNavigation()
                          ? currentIndex() >= questions().length - 1
                            ? 'Selesai & Kumpulkan'
                            : 'Selanjutnya'
                          : sectionsEnabled() && currentIndex() >= currentSectionRange().end
                            ? nextSection()
                              ? `Lanjut ke ${nextSection()!.nama}`
                              : 'Selesai & Kumpulkan'
                            : 'Selanjutnya'}
                      </span>
                      <span class="text-base leading-none">
                        {sectionsEnabled() && currentIndex() >= questions().length - 1
                          ? '➜'
                          : sectionsEnabled() &&
                              !allowSectionNavigation() &&
                              currentIndex() >= currentSectionRange().end
                            ? '➜'
                            : '→'}
                      </span>
                    </Button>
                  </div>
                </div>
              )}
            </Show>
          </div>

          {/* Sidebar Drawer Grid Nomor Soal */}
          <Show when={showNavPalette()}>
            <div class="w-full md:w-80 bg-pearl dark:bg-secondary-900 rounded-3xl p-6 border border-secondary-200/80 dark:border-secondary-800 shadow-sm flex flex-col">
              <div class="flex items-center justify-between gap-2 mb-4">
                <h4 class="text-subheadline font-bold text-secondary-900 dark:text-secondary-100 flex items-center gap-1.5">
                  <span>🧭</span>
                  <span>Navigasi Butir Soal</span>
                </h4>
                <button
                  type="button"
                  onClick={() => setShowNavPalette(false)}
                  class="px-2.5 py-1 rounded-full text-xs font-semibold text-secondary-500 hover:text-secondary-800 dark:hover:text-secondary-200 bg-secondary-100 hover:bg-secondary-200 dark:bg-secondary-800 dark:hover:bg-secondary-700 transition active:scale-95"
                  title="Sembunyikan panel navigasi soal"
                >
                  ✕ Tutup
                </button>
              </div>

              {/* Grid 1..N (Tersegmentasi per Kelompok/Topik & Wacana jika ada soal bergrup) */}
              {(() => {
                const renderNavBtn = (q: CbtQuestion, idx: number) => {
                  const locked = () => isQuestionLocked(q);
                  const getBtnClass = () => {
                    const ans = answersMap()[q.id];
                    const isAnswered =
                      ans &&
                      (ans.selectedOptionIds.length > 0 ||
                        ans.answerText?.trim().length > 0 ||
                        (ans.attachments?.length || 0) > 0);
                    const isDoubtful = ans?.isDoubtful;
                    const isCurrent = idx === currentIndex();

                    if (locked()) {
                      return 'h-11 rounded-xl text-caption font-semibold flex items-center justify-center transition-all bg-secondary-100/70 dark:bg-secondary-800/50 text-secondary-400 dark:text-secondary-600 border border-dashed border-secondary-300 dark:border-secondary-700 cursor-not-allowed';
                    }

                    let bg =
                      'bg-secondary-100 dark:bg-secondary-800 text-secondary-700 dark:text-secondary-300 hover:bg-secondary-200 dark:hover:bg-secondary-700';
                    if (isDoubtful) {
                      bg = 'bg-amber-400 dark:bg-amber-500 text-amber-950 font-bold shadow-sm ring-1 ring-amber-600';
                    } else if (isAnswered) {
                      bg = 'bg-emerald-600 dark:bg-emerald-500 text-white font-bold shadow-sm';
                    }

                    const ring = isCurrent
                      ? 'ring-2 ring-action ring-offset-2 dark:ring-offset-secondary-900 scale-105 z-10'
                      : 'border border-secondary-200 dark:border-secondary-700';

                    return `h-11 rounded-xl text-caption font-semibold flex items-center justify-center transition-all active:scale-95 ${bg} ${ring}`;
                  };

                  const groupLabel = q.topicNama || q.passage?.judul;

                  return (
                    <button
                      type="button"
                      onClick={() => goToQuestion(idx)}
                      disabled={locked()}
                      class={getBtnClass()}
                      title={
                        locked()
                          ? `Soal No. ${idx + 1} terkunci — selesaikan kelompok soal aktif terlebih dahulu`
                          : groupLabel
                            ? `Soal No. ${idx + 1} (${groupLabel})`
                            : `Soal No. ${idx + 1}`
                      }
                    >
                      {locked() ? '🔒' : idx + 1}
                    </button>
                  );
                };

                const palette = () => groupQuestionsForPalette(questions(), (q) => resolveQuestionGroupMeta(q));

                return (
                  <Show
                    when={palette().hasPassageGroups}
                    fallback={
                      <div class="grid grid-cols-5 gap-2.5 max-h-96 overflow-y-auto pr-1 mb-6">
                        <For each={questions()}>{(q, idx) => renderNavBtn(q, idx())}</For>
                      </div>
                    }
                  >
                    <div class="space-y-3 max-h-96 overflow-y-auto pr-1 mb-6">
                      <For each={palette().groups}>
                        {(group) => {
                          const isActiveGroup = () => group.items.some((entry) => entry.globalIndex === currentIndex());
                          const groupLocked = () => group.items.every((entry) => isQuestionLocked(entry.item));
                          const answeredInGroup = () =>
                            group.items.filter((entry) => {
                              const ans = answersMap()[entry.item.id];
                              return Boolean(
                                ans &&
                                  (ans.selectedOptionIds.length > 0 ||
                                    ans.answerText?.trim().length > 0 ||
                                    (ans.attachments?.length || 0) > 0),
                              );
                            }).length;
                          const rangeLabel = group.isContiguous
                            ? group.startNumber === group.endNumber
                              ? `No. ${group.startNumber}`
                              : `No. ${group.startNumber}–${group.endNumber}`
                            : `${group.items.length} Soal`;
                          const groupIcon =
                            group.groupType === 'passage' ? '📖' : group.groupType === 'topic' ? '📂' : '📝';

                          return (
                            <div
                              class={`rounded-2xl p-2.5 border transition ${
                                group.groupType === 'passage'
                                  ? isActiveGroup()
                                    ? 'bg-action/10 dark:bg-action/20 border-action/40 shadow-xs'
                                    : 'bg-action/5 dark:bg-action/10 border-action/20 dark:border-action/30'
                                  : group.groupType === 'topic'
                                    ? isActiveGroup()
                                      ? 'bg-indigo-50 dark:bg-indigo-950/35 border-indigo-400 dark:border-indigo-700 shadow-xs'
                                      : 'bg-indigo-50/50 dark:bg-indigo-950/15 border-indigo-200/70 dark:border-indigo-900/40'
                                    : isActiveGroup()
                                      ? 'bg-white dark:bg-secondary-800 border-action/40 shadow-xs'
                                      : 'bg-secondary-50/70 dark:bg-secondary-800/40 border-secondary-200/70 dark:border-secondary-700/70'
                              }`}
                            >
                              <div class="flex items-center justify-between gap-2 mb-2 px-0.5">
                                <span
                                  class={`text-[11px] font-bold uppercase tracking-wide truncate ${
                                    group.groupType === 'passage'
                                      ? 'text-action dark:text-action-ondark'
                                      : group.groupType === 'topic'
                                        ? 'text-indigo-800 dark:text-indigo-300'
                                        : 'text-secondary-500 dark:text-secondary-400'
                                  }`}
                                  title={group.title}
                                >
                                  {groupIcon} {group.groupType === 'passage' ? `Wacana: ${group.title}` : group.title}
                                </span>
                                <span class="text-[10px] font-mono text-secondary-500 dark:text-secondary-400 shrink-0">
                                  {groupLocked() ? '🔒 Terkunci • ' : ''}
                                  {answeredInGroup()}/{group.items.length} • {rangeLabel}
                                </span>
                              </div>
                              <div class="grid grid-cols-5 gap-2">
                                <For each={group.items}>{(entry) => renderNavBtn(entry.item, entry.globalIndex)}</For>
                              </div>
                            </div>
                          );
                        }}
                      </For>
                    </div>
                  </Show>
                );
              })()}

              {/* Legend */}
              <div class="space-y-2 text-caption text-secondary-600 dark:text-secondary-400 border-t border-secondary-200 dark:border-secondary-800 pt-4 mt-auto">
                <div class="flex items-center gap-2">
                  <span class="w-3.5 h-3.5 rounded bg-emerald-600 dark:bg-emerald-500 shadow-sm" />
                  <span>Sudah dijawab ({countAnswered()})</span>
                </div>
                <div class="flex items-center gap-2">
                  <span class="w-3.5 h-3.5 rounded bg-amber-400 dark:bg-amber-500 shadow-sm" />
                  <span>Ragu-ragu ({countDoubtful()})</span>
                </div>
                <div class="flex items-center gap-2">
                  <span class="w-3.5 h-3.5 rounded bg-secondary-200 dark:bg-secondary-700" />
                  <span>Belum dijawab ({questions().length - countAnswered()})</span>
                </div>
                <div class="flex items-center gap-2">
                  <span class="w-3.5 h-3.5 rounded border-2 border-action bg-white dark:bg-secondary-800" />
                  <span>Sedang aktif / dipilih</span>
                </div>
              </div>
            </div>
          </Show>
        </div>

        {/* Floating Webcam Monitor Preview (Draggable & Collapsible) */}
        <Show when={proctorSettings()?.requireCamera && cameraStream()}>
          {(() => {
            let isDraggingCam = false;
            let dragOffsetX = 0;
            let dragOffsetY = 0;

            const handleCamPointerDown = (e: PointerEvent) => {
              if (e.target instanceof HTMLElement && e.target.closest('button')) return;
              if (!cameraPanelRef) return;
              isDraggingCam = true;
              const rect = cameraPanelRef.getBoundingClientRect();
              dragOffsetX = e.clientX - rect.left;
              dragOffsetY = e.clientY - rect.top;
              const clamped = clampCameraPanelPos(rect.left, rect.top);
              setCameraPanelPos(clamped);
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            };

            const handleCamPointerMove = (e: PointerEvent) => {
              if (!isDraggingCam) return;
              const nextPos = clampCameraPanelPos(e.clientX - dragOffsetX, e.clientY - dragOffsetY);
              setCameraPanelPos(nextPos);
            };

            const handleCamPointerUp = () => {
              if (!isDraggingCam) return;
              isDraggingCam = false;
              const pos = cameraPanelPos();
              if (pos) persistCameraPanelPos(pos);
            };

            return (
              <div
                ref={cameraPanelRef}
                style={
                  cameraPanelPos() ? { left: `${cameraPanelPos()!.x}px`, top: `${cameraPanelPos()!.y}px` } : undefined
                }
                class={`fixed z-40 bg-slate-900/90 dark:bg-black/90 backdrop-blur-md p-2 rounded-2xl border border-slate-700/80 shadow-2xl flex flex-col gap-1.5 pointer-events-auto touch-none select-none transition-shadow ${
                  cameraPanelPos() ? '' : 'right-4 bottom-[calc(1rem+env(safe-area-inset-bottom))]'
                } ${isCameraMinimized() ? 'w-40' : 'w-44 sm:w-48'}`}
              >
                {/* Header Drag Handle */}
                <div
                  onPointerDown={handleCamPointerDown}
                  onPointerMove={handleCamPointerMove}
                  onPointerUp={handleCamPointerUp}
                  onPointerCancel={handleCamPointerUp}
                  class="flex items-center justify-between gap-1.5 px-1 py-0.5 rounded-lg cursor-grab active:cursor-grabbing text-[10px] text-white"
                  title="Seret untuk memindahkan posisi panel kamera"
                >
                  <span class="flex items-center gap-1 font-mono font-bold">
                    <span class="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse"></span>
                    <span>⠿ LIVE</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setIsCameraMinimized((prev) => !prev);
                      window.requestAnimationFrame(() => {
                        const pos = cameraPanelPos();
                        if (pos) {
                          const clamped = clampCameraPanelPos(pos.x, pos.y);
                          setCameraPanelPos(clamped);
                          persistCameraPanelPos(clamped);
                        }
                      });
                    }}
                    class="min-h-9 px-2.5 py-1 rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-600/80 text-[10px] font-semibold text-slate-200 transition active:scale-95"
                  >
                    {isCameraMinimized() ? 'Perbesar' : 'Perkecil'}
                  </button>
                </div>

                {/* Video tetap ter-mount agar captureWebcamSnapshot() tetap bekerja saat panel diperkecil */}
                <div
                  class={
                    isCameraMinimized()
                      ? 'w-px h-px opacity-0 pointer-events-none overflow-hidden absolute -z-10'
                      : 'relative w-full aspect-video bg-black rounded-xl overflow-hidden border border-slate-800'
                  }
                >
                  <video
                    ref={(el) => {
                      webcamVideoRef = el;
                      if (el && cameraStream()) {
                        el.srcObject = cameraStream();
                        el.play().catch(() => {});
                      }
                    }}
                    autoplay
                    playsinline
                    muted
                    class="w-full h-full object-cover -scale-x-100"
                  />
                </div>

                <Show when={!isCameraMinimized()}>
                  <span class="text-[10px] text-center text-slate-300 font-medium">📷 Pengawasan Kamera Aktif</span>
                </Show>
              </div>
            );
          })()}
        </Show>
      </Show>

      {/* Modal Konfirmasi Selesai Ujian */}
      <Modal show={showFinishModal()} onClose={() => setShowFinishModal(false)} title="Konfirmasi Selesai Ujian">
        <div class="space-y-4">
          <p class="text-body text-secondary-700 dark:text-secondary-300">
            Apakah Anda yakin ingin menyelesaikan dan mengumpulkan ujian ini sekarang? Setelah dikumpulkan, Anda tidak
            dapat mengubah jawaban lagi.
          </p>

          <div class="p-4 rounded-2xl bg-secondary-50 dark:bg-secondary-800/50 space-y-2 text-caption">
            <div class="flex justify-between">
              <span>Total Butir Soal:</span>
              <span class="font-bold">{questions().length}</span>
            </div>
            <div class="flex justify-between text-emerald-600 dark:text-emerald-400">
              <span>Sudah Dijawab:</span>
              <span class="font-bold">{countAnswered()}</span>
            </div>
            <div class="flex justify-between text-amber-600 dark:text-amber-400">
              <span>Ditandai Ragu-ragu:</span>
              <span class="font-bold">{countDoubtful()}</span>
            </div>
            <div class="flex justify-between text-rose-600 dark:text-rose-400">
              <span>Belum Dijawab:</span>
              <span class="font-bold">{questions().length - countAnswered()}</span>
            </div>
          </div>

          <div class="flex items-center justify-end gap-3 pt-4">
            <Button type="button" variant="secondary" class="rounded-full" onClick={() => setShowFinishModal(false)}>
              Kembali Periksa
            </Button>
            <Button
              type="button"
              variant="danger"
              class="rounded-full"
              disabled={isSubmitting()}
              onClick={handleFinishExam}
            >
              {isSubmitting() ? 'Mengumpulkan...' : 'Ya, Selesaikan Ujian'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal Konfirmasi Pindah Kelompok (mode bebas pindah kelompok) */}
      <Modal
        show={showSectionSwitchModal()}
        onClose={() => setShowSectionSwitchModal(false)}
        title="Pindah Kelompok Soal"
        maxWidth="sm"
      >
        <div class="space-y-5">
          <div class="w-14 h-14 rounded-full bg-action/10 text-action mx-auto flex items-center justify-center text-2xl">
            ⇄
          </div>
          <div class="text-center">
            <h4 class="text-headline font-bold text-secondary-900 dark:text-secondary-100">
              Pindah ke {sections().find((item) => item.key === pendingSectionKey())?.nama || 'kelompok lain'}
            </h4>
            <p class="text-caption text-secondary-600 dark:text-secondary-400 mt-1 leading-relaxed">
              Timer kelompok ini mulai berjalan saat dibuka dan <strong>tetap berjalan</strong> meskipun Anda kembali ke
              kelompok lain.
            </p>
          </div>

          <div class="p-3.5 rounded-2xl bg-secondary-50 dark:bg-secondary-800/60 border border-secondary-200/80 dark:border-secondary-700/80 text-caption space-y-1.5">
            <div class="flex items-center justify-between gap-3">
              <span class="text-secondary-500 dark:text-secondary-400">Kelompok saat ini</span>
              <span class="font-semibold text-secondary-800 dark:text-secondary-200">
                {currentSection()?.nama || '—'}
              </span>
            </div>
            <div class="flex items-center justify-between gap-3">
              <span class="text-secondary-500 dark:text-secondary-400">Status kelompok tujuan</span>
              <span class="font-semibold text-secondary-800 dark:text-secondary-200">
                {sections().find((item) => item.key === pendingSectionKey())?.status === 'PENDING'
                  ? 'Belum dibuka (timer mulai sekarang)'
                  : 'Aktif (timer tetap berjalan)'}
              </span>
            </div>
            <Show when={currentSection()?.durasiMenit != null}>
              <div class="flex items-center justify-between gap-3">
                <span class="text-secondary-500 dark:text-secondary-400">Sisa waktu kelompok ini</span>
                <span class="font-mono font-semibold text-secondary-800 dark:text-secondary-200">
                  {formatTimer(sectionRemainingSeconds() ?? 0)}
                </span>
              </div>
            </Show>
          </div>

          <div class="flex items-center justify-end gap-3 pt-2 border-t border-secondary-200 dark:border-secondary-800">
            <Button
              type="button"
              variant="secondary"
              class="rounded-full"
              disabled={isAdvancingSection()}
              onClick={() => setShowSectionSwitchModal(false)}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="primary"
              class="rounded-full"
              disabled={isAdvancingSection() || !pendingSectionKey()}
              onClick={() => {
                const target = pendingSectionKey();
                if (!target) return;
                void switchSection(target).then((ok) => {
                  if (ok) setShowSectionSwitchModal(false);
                });
              }}
            >
              {isAdvancingSection() ? 'Memproses...' : 'Ya, Pindah'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal Konfirmasi Pindah Kelompok Soal */}
      <Modal
        show={showSectionAdvanceModal()}
        onClose={() => setShowSectionAdvanceModal(false)}
        title={nextSection() ? 'Lanjut ke Kelompok Berikutnya' : 'Selesaikan Ujian'}
        maxWidth="sm"
      >
        <div class="space-y-5">
          <div class="w-14 h-14 rounded-full bg-action/10 text-action mx-auto flex items-center justify-center text-2xl">
            {nextSection() ? '➜' : '✅'}
          </div>
          <div class="text-center">
            <h4 class="text-headline font-bold text-secondary-900 dark:text-secondary-100">
              {nextSection() ? `Pindah ke ${nextSection()!.nama}` : 'Kumpulkan jawaban sekarang?'}
            </h4>
            <p class="text-caption text-secondary-600 dark:text-secondary-400 mt-1 leading-relaxed">
              {nextSection()
                ? 'Kelompok saat ini akan dikunci dan tidak dapat dibuka kembali. Sisa waktu kelompok tidak dibawa ke kelompok berikutnya.'
                : 'Anda berada di kelompok terakhir. Ujian akan dikumpulkan dan tidak dapat diubah lagi.'}
            </p>
          </div>

          <div class="p-3.5 rounded-2xl bg-secondary-50 dark:bg-secondary-800/60 border border-secondary-200/80 dark:border-secondary-700/80 text-caption space-y-1.5">
            <div class="flex items-center justify-between gap-3">
              <span class="text-secondary-500 dark:text-secondary-400">Kelompok saat ini</span>
              <span class="font-semibold text-secondary-800 dark:text-secondary-200">{currentSection()?.nama}</span>
            </div>
            <div class="flex items-center justify-between gap-3">
              <span class="text-secondary-500 dark:text-secondary-400">Belum dijawab di kelompok ini</span>
              <span class="font-semibold text-rose-600 dark:text-rose-400">
                {countUnansweredInCurrentSection()} soal
              </span>
            </div>
            <Show when={currentSection()?.durasiMenit != null}>
              <div class="flex items-center justify-between gap-3">
                <span class="text-secondary-500 dark:text-secondary-400">Sisa waktu kelompok</span>
                <span class="font-mono font-semibold text-secondary-800 dark:text-secondary-200">
                  {formatTimer(sectionRemainingSeconds() ?? 0)}
                </span>
              </div>
            </Show>
          </div>

          <div class="flex items-center justify-end gap-3 pt-2 border-t border-secondary-200 dark:border-secondary-800">
            <Button
              type="button"
              variant="secondary"
              class="rounded-full"
              disabled={isAdvancingSection()}
              onClick={() => setShowSectionAdvanceModal(false)}
            >
              Kembali Periksa
            </Button>
            <Button
              type="button"
              variant="primary"
              class="rounded-full"
              disabled={isAdvancingSection()}
              onClick={() => {
                if (nextSection()) void advanceSection('MANUAL');
                else {
                  setShowSectionAdvanceModal(false);
                  setShowFinishModal(true);
                }
              }}
            >
              {isAdvancingSection() ? 'Memproses...' : nextSection() ? 'Ya, Lanjut' : 'Ya, Kumpulkan'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal Notifikasi Waktu Habis & Auto Submit */}
      <Modal show={showTimeoutModal()} title="Waktu Ujian Berakhir" maxWidth="sm">
        <div class="space-y-5 text-center py-2">
          <div class="w-16 h-16 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 mx-auto flex items-center justify-center text-3xl shadow-xs animate-pulse">
            ⏱️
          </div>
          <div>
            <h4 class="text-headline font-bold text-secondary-900 dark:text-secondary-100">Waktu Pengerjaan Selesai</h4>
            <p class="text-caption text-secondary-600 dark:text-secondary-400 mt-1 leading-relaxed">
              Waktu ujian Anda telah habis. Sistem sedang mengumpulkan seluruh respon jawaban Anda secara otomatis.
            </p>
          </div>

          <div class="p-3.5 rounded-2xl bg-secondary-50 dark:bg-secondary-800/60 border border-secondary-200/80 dark:border-secondary-700/80 flex items-center justify-center gap-3">
            <span class="w-4 h-4 rounded-full border-2 border-action border-t-transparent animate-spin" />
            <span class="text-caption font-medium text-secondary-700 dark:text-secondary-300">
              Mengamankan lembar jawaban ke server...
            </span>
          </div>

          <p class="text-[11px] text-secondary-400 italic">
            Mohon jangan menutup jendela peramban hingga proses pengumpulan selesai.
          </p>
        </div>
      </Modal>

      {/* Modal Kendala Pengumpulan Jawaban */}
      <Modal show={Boolean(submitError())} onClose={() => setSubmitError(null)} title="Kendala Pengumpulan Ujian">
        <div class="space-y-4">
          <div class="flex items-start gap-3 p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-900">
            <span class="text-2xl leading-none">⚠️</span>
            <div class="text-caption space-y-1">
              <p class="font-bold text-body">Gagal Mengumpulkan Ujian</p>
              <p>{submitError()}</p>
            </div>
          </div>

          <p class="text-caption text-secondary-600 dark:text-secondary-400 leading-relaxed">
            Jawaban butir soal yang telah tersimpan di server tetap aman. Silakan pastikan koneksi internet Anda stabil,
            lalu tekan tombol di bawah untuk mencoba mengumpulkan kembali.
          </p>

          <div class="flex items-center justify-end gap-3 pt-2 border-t border-secondary-200 dark:border-secondary-800">
            <Button type="button" variant="secondary" class="rounded-full" onClick={() => setSubmitError(null)}>
              Tutup
            </Button>
            <Button
              type="button"
              variant="primary"
              class="rounded-full flex items-center gap-2"
              disabled={isSubmitting()}
              onClick={handleFinishExam}
            >
              <Show when={isSubmitting()}>
                <span class="w-3.5 h-3.5 rounded-full border-2 border-white border-t-transparent animate-spin" />
              </Show>
              <span>{isSubmitting() ? 'Mengumpulkan Ulang...' : 'Coba Kumpulkan Lagi'}</span>
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal Konflik Perangkat (Pembatasan 1 Perangkat per Sesi / Anti-Joki) */}
      <Show when={Boolean(deviceConflictError())}>
        <div class="fixed inset-0 z-[120] bg-black/85 backdrop-blur-md flex items-center justify-center p-6 text-center">
          <div class="max-w-md w-full bg-pearl dark:bg-secondary-900 rounded-3xl p-8 border border-rose-500 shadow-2xl space-y-4">
            <div class="w-16 h-16 rounded-full bg-rose-100 text-rose-600 dark:bg-rose-950 dark:text-rose-400 mx-auto flex items-center justify-center text-3xl">
              🚫
            </div>
            <h3 class="text-title-2 font-bold text-rose-600">Akses Perangkat Dibatasi</h3>
            <p class="text-caption text-secondary-600 dark:text-secondary-300 leading-relaxed">
              {deviceConflictError()}
            </p>
            <Button
              type="button"
              variant="primary"
              class="w-full rounded-full font-semibold"
              onClick={() => {
                sessionStorage.clear();
                navigate('/cbt/login');
              }}
            >
              Kembali ke Halaman Login CBT
            </Button>
          </div>
        </div>
      </Show>
    </div>
  );
}
