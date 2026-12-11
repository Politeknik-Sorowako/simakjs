import { A, useSearchParams } from '@solidjs/router';
import { createMemo, createResource, createSignal, For, Index, onMount, Show } from 'solid-js';
import { CbtBulkKeyImportModal } from '../../components/cbt/CbtBulkKeyImportModal';
import { CbtDialogModal, createCbtDialog } from '../../components/cbt/CbtDialogModal';
import { CbtImportModal } from '../../components/cbt/CbtImportModal';
import { MainLayout } from '../../components/MainLayout';
import { Button } from '../../components/ui/Button';
import { MarkdownViewer, renderMarkdown } from '../../components/ui/MarkdownViewer';
import { Modal } from '../../components/ui/Modal';
import { Pagination } from '../../components/ui/Pagination';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { useAuth } from '../../contexts/AuthContext';
import { API_URL, getAbsoluteStorageUrl, type SafeAny } from '../../utils/api';
import { cbtFetch } from '../../utils/cbt-api';
import {
  consolidateItemsByGroup,
  groupQuestionsForPalette,
  resolveQuestionGroupMeta,
  shuffleItemsWithinGroups,
  shuffleOptionsWithPinned,
} from '../../utils/cbt-group';
import { cycleMathScale, initMathScale, mathScale, setMathScale } from '../../utils/cbtMathScale';

interface CbtScheduleItem {
  id: number;
  namaSesi: string;
  ruangan: string | null;
  waktuMulai: string;
  waktuSelesai: string | null;
  tokenRuang: string;
  tokenUpdatedAt: string;
  statusSesi: 'TERJADWAL' | 'BERLANGSUNG' | 'SELESAI' | 'DITUTUP';
  kelasKuliahId: number | null;
  komponenNilaiId: number | null;
  examId: number;
  examJudul: string;
  examKode: string;
  createdBy?: number | null;
  examOwnerUserId?: number;
  examOwnerNamaSnapshot?: string | null;
  durasiMenit: number;
  passingGrade?: number;
  /** Nilai maksimal sesi (0-100). null/undefined = 100. */
  nilaiMax?: number | null;
  shuffleQuestions?: boolean;
  shuffleOptions?: boolean;
  resultVisibility?: 'IMMEDIATE' | 'AFTER_SESSION_END' | 'HIDDEN';
  contextType: string;
  totalPeserta: number;
  accessRole?: 'ADMIN' | 'OWNER' | 'PROCTOR' | 'GRADER';
  proctorPasscode?: string | null;
  proctors?: Array<{
    id: number;
    userId: number;
    namaPengawas: string;
    isKoordinator: boolean;
  }>;
  essayGraders?: Array<{
    userId: number;
    nama: string;
  }>;
  packages?: Array<{
    examId: number;
    label: string;
    examJudul?: string;
    examKode?: string;
    jumlahPeserta: number;
    durasiMenit?: number | null;
    passingGrade?: string | number | null;
    resultVisibility?: string | null;
    shuffleQuestions?: boolean | null;
    shuffleOptions?: boolean | null;
  }>;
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
    proctorPasscode?: string;
    parentScheduleId?: number;
    parentScheduleName?: string;
    sessionType?: 'REGULAR' | 'REMEDIAL' | 'SUSULAN';
  };
}

interface CbtExamItem {
  id: number;
  kode?: string;
  kodeUjian?: string;
  judul: string;
  deskripsi: string | null;
  kategori?: string;
  contextType?: string;
  durasiMenit: number;
  passingGrade: number;
  status?: string;
  bankId: number | null;
  ownerUserId?: number;
  ownerNamaSnapshot?: string | null;
  shuffleQuestions?: boolean;
  shuffleOptions?: boolean;
  resultVisibility?: 'IMMEDIATE' | 'AFTER_SESSION_END' | 'HIDDEN';
  totalQuestions?: number;
  totalSoal?: number;
  totalBobot?: number;
  totalPg?: number;
  totalEssay?: number;
  totalShortAnswer?: number;
  totalSesi?: number;
  isUsed?: boolean;
}

interface CbtQuestionItem {
  id: number;
  tipeSoal: 'PILIHAN_GANDA' | 'ESAI' | 'ISIAN_SINGKAT';
  rawTipeSoal?: string;
  pertanyaan: string;
  bobot: number;
  kunciJawaban: string | null;
  opsi: Array<{ id?: number; label: string; text: string; isCorrect?: boolean }>;
  rubrikPenskoran: string | null;
  scoringMode?: 'NORMAL' | 'ALL_CORRECT' | 'VOID';
  shuffleOptionsOverride?: boolean | null;
  orderPinned?: boolean;
  kunciIsianSingkat?: string[] | string | null;
  nomorUrut?: number;
  topicId?: number | null;
  topicNama?: string | null;
  passageId?: number | null;
  passageJudul?: string | null;
  passageKonten?: string | null;
}

interface CbtTopicItem {
  id: number;
  bankId: number;
  namaTopik: string;
  deskripsi: string | null;
  urutan: number;
}

interface CbtPassageItem {
  id: number;
  bankId: number;
  judul: string;
  kontenMarkdown: string;
  audioUrl: string | null;
}

interface AcademicTargetItem {
  id?: number;
  kelasId?: number;
  nama?: string;
  namaKelas?: string;
  kodeMk: string;
  namaMk: string;
  periodeId?: string;
  semester?: string;
  tahunAjaran?: string;
  isPeriodeAktif?: boolean;
  prodiNama: string;
}

const formatAcademicTargetLabel = (target: AcademicTargetItem): string => {
  const rawKelas = (target.namaKelas || target.nama || '').trim();
  const kodeKelas = rawKelas ? rawKelas.replace(/^kelas\s+/i, '').trim() : target.kodeMk || '-';
  return `[${kodeKelas}] ${target.namaMk}`;
};

// Selaras dengan SHUFFLEABLE_OPTION_TYPES di apps/backend/src/utils/cbt-shuffle.ts
const SHUFFLEABLE_RAW_QUESTION_TYPES = new Set(['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'WEIGHTED_CHOICE']);
const isShuffleableRawQuestionType = (rawType?: string | null): boolean =>
  !rawType || SHUFFLEABLE_RAW_QUESTION_TYPES.has(rawType);

export default function CbtManagement() {
  const auth = useAuth();
  const isAdmin = () => auth.hasRole(['admin', 'super_admin']);
  const cbtDialog = createCbtDialog();

  const [activeTab, setActiveTab] = createSignal<'schedules' | 'exams'>('schedules');
  const [copiedToken, setCopiedToken] = createSignal<string | null>(null);

  // ==================== STATE SESI UJIAN ====================
  const [showResetModal, setShowResetModal] = createSignal(false);
  const [resetScheduleId, setResetScheduleId] = createSignal<number | null>(null);
  const [resetNomorPeserta, setResetNomorPeserta] = createSignal('');
  const [resetReason, setResetReason] = createSignal('');
  const [isResetting, setIsResetting] = createSignal(false);

  // Create / Edit Schedule Modal (dengan Tabs Informasi Sesi vs Opsi Penilaian)
  const [searchParams] = useSearchParams();
  const [bapContextInfo, setBapContextInfo] = createSignal<{
    kelasKuliahId: number;
    materi: string;
    pertemuanKe: string;
  } | null>(null);
  const [scheduleModalTab, setScheduleModalTab] = createSignal<'general' | 'scoring'>('general');
  const [formModePelaksanaan, setFormModePelaksanaan] = createSignal<'SERENTAK' | 'MANDIRI' | 'PENUGASAN'>('SERENTAK');
  const [formProctorPasscode, setFormProctorPasscode] = createSignal('');
  const [formProctorUserIds, setFormProctorUserIds] = createSignal<number[]>([]);
  const [showScheduleModal, setShowScheduleModal] = createSignal(false);
  const [isEditingSchedule, setIsEditingSchedule] = createSignal(false);
  const [editingScheduleId, setEditingScheduleId] = createSignal<number | null>(null);
  const [formExamId, setFormExamId] = createSignal<number | null>(null);
  /** Draf paket soal sesi (multi-paket). */
  const [formPackages, setFormPackages] = createSignal<
    Array<{ examId: number | null; label: string; durasiMenit: string; passingGrade: string }>
  >([]);
  const [formNamaSesi, setFormNamaSesi] = createSignal('');
  const [formRuangan, setFormRuangan] = createSignal('Online / Lab CBT');
  const [formWaktuMulai, setFormWaktuMulai] = createSignal('');
  const [formWaktuSelesai, setFormWaktuSelesai] = createSignal('');
  const [formDurasiMenit, setFormDurasiMenit] = createSignal(90);
  const [formPassingGrade, setFormPassingGrade] = createSignal(60);
  const [formNilaiMax, setFormNilaiMax] = createSignal('');
  const [formResultVisibility, setFormResultVisibility] = createSignal<'IMMEDIATE' | 'AFTER_SESSION_END' | 'HIDDEN'>(
    'AFTER_SESSION_END',
  );
  const [formScheduleShuffleQuestions, setFormScheduleShuffleQuestions] = createSignal(true);
  const [formScheduleShuffleOptions, setFormScheduleShuffleOptions] = createSignal(true);
  const [formTokenRuang, setFormTokenRuang] = createSignal('');
  const [formKelasKuliahId, setFormKelasKuliahId] = createSignal<number | null>(null);
  const [formAutoEnrollClass, setFormAutoEnrollClass] = createSignal(true);
  const [formStatusSesi, setFormStatusSesi] = createSignal<'TERJADWAL' | 'BERLANGSUNG' | 'SELESAI' | 'DITUTUP'>(
    'TERJADWAL',
  );
  const [formAllowedBrowsers, setFormAllowedBrowsers] = createSignal<string[]>(['CHROME', 'EDGE', 'FIREFOX', 'SAFARI']);
  const [formBlockMobile, setFormBlockMobile] = createSignal(false);
  const [formMaxCheatViolations, setFormMaxCheatViolations] = createSignal(3);
  const [formRequireFullscreen, setFormRequireFullscreen] = createSignal(true);
  const [formDisableRightClick, setFormDisableRightClick] = createSignal(true);
  const [formPreventAppSwitch, setFormPreventAppSwitch] = createSignal(true);
  const [formPreventScreenCapture, setFormPreventScreenCapture] = createSignal(true);
  const [formRequireCamera, setFormRequireCamera] = createSignal(false);
  const [formForceLightMode, setFormForceLightMode] = createSignal(true);
  const [isSavingSchedule, setIsSavingSchedule] = createSignal(false);

  // Akses Pengawas, Filter & Sesi Susulan State
  const [scheduleFilter, setScheduleFilter] = createSignal<'ALL' | 'MINE' | 'PROCTOR'>('ALL');
  const [scheduleStatusFilter, setScheduleStatusFilter] = createSignal<
    'ALL' | 'BERLANGSUNG' | 'AKAN_DATANG' | 'SELESAI'
  >('ALL');
  const [scheduleSearch, setScheduleSearch] = createSignal('');
  const [scheduleTodayOnly, setScheduleTodayOnly] = createSignal(false);
  const [scheduleSort, setScheduleSort] = createSignal<
    'date_desc_time_asc' | 'date_desc_time_desc' | 'date_asc_time_asc' | 'date_asc_time_desc'
  >('date_desc_time_asc');
  const [schedulePage, setSchedulePage] = createSignal(1);
  const [schedulePerPage, setSchedulePerPage] = createSignal(10);

  // Filter & Paging Paket Soal State
  const [examSearch, setExamSearch] = createSignal('');
  const [examCategoryFilter, setExamCategoryFilter] = createSignal<'ALL' | 'AKADEMIK' | 'UMUM' | 'SELEKSI'>('ALL');
  const [examUsageFilter, setExamUsageFilter] = createSignal<'ALL' | 'USED' | 'UNUSED'>('ALL');
  const [examPage, setExamPage] = createSignal(1);
  const [examPerPage, setExamPerPage] = createSignal(10);
  const [showPasscodeModal, setShowPasscodeModal] = createSignal(false);
  const [passcodeJoinInput, setPasscodeJoinInput] = createSignal('');
  const [isJoiningPasscode, setIsJoiningPasscode] = createSignal(false);

  // Proctor Management Modal
  const [proctorModalSchedule, setProctorModalSchedule] = createSignal<CbtScheduleItem | null>(null);
  const [proctorCandidates, setProctorCandidates] = createSignal<
    Array<{ id: number; nama?: string; namaLengkap?: string; email?: string; roles?: string[]; role?: string }>
  >([]);
  const [proctorSearchQuery, setProctorSearchQuery] = createSignal('');
  const [proctorRoleFilter, setProctorRoleFilter] = createSignal<'ALL' | 'DOSEN' | 'PLP' | 'ADMIN'>('ALL');
  const [selectedProctorUserIds, setSelectedProctorUserIds] = createSignal<number[]>([]);
  const [proctorPasscodeValue, setProctorPasscodeValue] = createSignal('');
  const [essayGraderSchedule, setEssayGraderSchedule] = createSignal<CbtScheduleItem | null>(null);
  const [essayGraderCandidates, setEssayGraderCandidates] = createSignal<
    Array<{ userId: number; nama: string; email: string | null }>
  >([]);
  const [selectedEssayGraderIds, setSelectedEssayGraderIds] = createSignal<number[]>([]);
  const [essayGraderSearch, setEssayGraderSearch] = createSignal('');
  const [isSavingEssayGraders, setIsSavingEssayGraders] = createSignal(false);
  const [isSavingProctors, setIsSavingProctors] = createSignal(false);

  const normalizeCandidateRoles = (cand: { roles?: string[]; role?: string }): string[] => {
    if (Array.isArray(cand.roles) && cand.roles.length > 0) return cand.roles;
    if (cand.role) return [cand.role];
    return [];
  };

  const filteredProctorCandidates = createMemo(() => {
    const query = proctorSearchQuery().trim().toLowerCase();
    const roleFilter = proctorRoleFilter();

    return proctorCandidates().filter((cand) => {
      const displayName = (cand.nama || cand.namaLengkap || cand.email || '').toLowerCase();
      const email = (cand.email || '').toLowerCase();
      const roles = normalizeCandidateRoles(cand).map((r) => r.toLowerCase());

      if (roleFilter === 'DOSEN' && !roles.some((r) => r.includes('dosen'))) return false;
      if (roleFilter === 'PLP' && !roles.some((r) => r.includes('plp') || r.includes('instruktur'))) return false;
      if (
        roleFilter === 'ADMIN' &&
        !roles.some((r) => r.includes('admin') || r.includes('kaprodi') || r.includes('prodi'))
      ) {
        return false;
      }

      if (!query) return true;
      return displayName.includes(query) || email.includes(query) || roles.some((r) => r.includes(query));
    });
  });

  const selectedProctorList = createMemo(() => {
    const selectedSet = new Set(selectedProctorUserIds());
    const byId = new Map(proctorCandidates().map((c) => [c.id, c]));
    const scheduleProctors = proctorModalSchedule()?.proctors || [];
    const fallbackById = new Map(scheduleProctors.map((p) => [p.userId, p.namaPengawas]));

    return Array.from(selectedSet).map((id) => {
      const cand = byId.get(id);
      return {
        id,
        label: cand?.nama || cand?.namaLengkap || fallbackById.get(id) || cand?.email || `User #${id}`,
      };
    });
  });

  // Follow-Up Make-Up Schedule Modal
  const [followUpSchedule, setFollowUpSchedule] = createSignal<CbtScheduleItem | null>(null);
  const [followUpSessionType, setFollowUpSessionType] = createSignal<'REMEDIAL' | 'SUSULAN'>('SUSULAN');
  const [followUpNamaSesi, setFollowUpNamaSesi] = createSignal('');
  const [followUpWaktuMulai, setFollowUpWaktuMulai] = createSignal('');
  const [followUpWaktuSelesai, setFollowUpWaktuSelesai] = createSignal('');
  const [followUpPackageExamIds, setFollowUpPackageExamIds] = createSignal<number[]>([]);
  const [followUpPackageSearch, setFollowUpPackageSearch] = createSignal('');
  const [followUpTargetFilter, setFollowUpTargetFilter] = createSignal<
    'UNATTEMPTED_ONLY' | 'FAILED_ONLY' | 'ALL_PARTICIPANTS'
  >('UNATTEMPTED_ONLY');
  const [isCreatingFollowUp, setIsCreatingFollowUp] = createSignal(false);

  const handleToggleFormBrowser = (code: string) => {
    const list = [...formAllowedBrowsers()];
    const idx = list.indexOf(code);
    if (idx > -1) {
      if (list.length > 1) list.splice(idx, 1);
    } else {
      list.push(code);
    }
    setFormAllowedBrowsers(list);
  };

  const handleSetFormBrowserPreset = (preset: 'all' | 'standard' | 'seb_only') => {
    if (preset === 'all') setFormAllowedBrowsers(['CHROME', 'EDGE', 'FIREFOX', 'SAFARI', 'SEB']);
    else if (preset === 'standard') setFormAllowedBrowsers(['CHROME', 'EDGE', 'FIREFOX', 'SAFARI']);
    else if (preset === 'seb_only') setFormAllowedBrowsers(['SEB']);
  };

  // ==================== STATE PAKET SOAL ====================
  const [showExamModal, setShowExamModal] = createSignal(false);
  const [isEditingExam, setIsEditingExam] = createSignal(false);
  const [editingExamId, setEditingExamId] = createSignal<number | null>(null);
  const [formExamKode, setFormExamKode] = createSignal('');
  const [formExamJudul, setFormExamJudul] = createSignal('');
  const [formExamDeskripsi, setFormExamDeskripsi] = createSignal('');
  const [formExamKategori, setFormExamKategori] = createSignal('UTS');
  const [formExamDurasi, setFormExamDurasi] = createSignal(90);
  const [formExamPassingGrade, setFormExamPassingGrade] = createSignal(60);
  const [formExamShuffleQuestions, setFormExamShuffleQuestions] = createSignal(true);
  const [formExamShuffleOptions, setFormExamShuffleOptions] = createSignal(true);
  const [isSavingExam, setIsSavingExam] = createSignal(false);

  // ==================== STATE BUTIR SOAL ====================
  const [selectedExamForQuestions, setSelectedExamForQuestions] = createSignal<CbtExamItem | null>(null);
  const [showQuestionsModal, setShowQuestionsModal] = createSignal(false);
  const [examQuestions, setExamQuestions] = createSignal<CbtQuestionItem[]>([]);
  const [loadingQuestions, setLoadingQuestions] = createSignal(false);

  // State Topik & Wacana
  const [examTopics, setExamTopics] = createSignal<CbtTopicItem[]>([]);
  const [examPassages, setExamPassages] = createSignal<CbtPassageItem[]>([]);
  const [examSections, setExamSections] = createSignal<
    Array<{
      sectionKey: string;
      groupType: string;
      nama: string;
      urutan: number;
      durasiMenit: number | null;
      questionCount: number;
    }>
  >([]);
  const [examSectionsEnabled, setExamSectionsEnabled] = createSignal(false);
  const [examSectionsAllowNavigation, setExamSectionsAllowNavigation] = createSignal(false);
  const [showExamSectionsPanel, setShowExamSectionsPanel] = createSignal(false);
  const [isSavingExamSections, setIsSavingExamSections] = createSignal(false);
  const [qTopicId, setQTopicId] = createSignal<number | null>(null);
  const [qPassageId, setQPassageId] = createSignal<number | null>(null);
  const [qEditorTab, setQEditorTab] = createSignal<'edit' | 'split' | 'preview'>('edit');

  // Inline topic creation
  const [isAddingTopic, setIsAddingTopic] = createSignal(false);
  const [newTopicName, setNewTopicName] = createSignal('');
  const [isSavingTopic, setIsSavingTopic] = createSignal(false);

  // Inline passage creation (In-situ expandable drawer)
  const [isAddingPassage, setIsAddingPassage] = createSignal(false);
  const [newPassageJudul, setNewPassageJudul] = createSignal('');
  const [newPassageKonten, setNewPassageKonten] = createSignal('');
  const [isSavingPassage, setIsSavingPassage] = createSignal(false);

  // State Action Dropdown per Sesi & Duplikasi Paket
  const [openSessionDropdownId, setOpenSessionDropdownId] = createSignal<number | null>(null);
  const [openExamDropdownId, setOpenExamDropdownId] = createSignal<number | null>(null);
  const [isDuplicatingExamId, setIsDuplicatingExamId] = createSignal<number | null>(null);

  const [showUpsertQuestionModal, setShowUpsertQuestionModal] = createSignal(false);
  const [editingQuestionId, setEditingQuestionId] = createSignal<number | null>(null);
  const [qTipe, setQTipe] = createSignal<'PILIHAN_GANDA' | 'ESAI' | 'ISIAN_SINGKAT'>('PILIHAN_GANDA');
  const [qPertanyaan, setQPertanyaan] = createSignal('');
  const [qBobot, setQBobot] = createSignal<number>(1.0);
  const [qKunci, setQKunci] = createSignal('A');
  const [qRubrik, setQRubrik] = createSignal('');
  const [qRubrikEditorTab, setQRubrikEditorTab] = createSignal<'edit' | 'split' | 'preview'>('edit');
  const [qScoringMode, setQScoringMode] = createSignal<'NORMAL' | 'ALL_CORRECT' | 'VOID'>('NORMAL');
  const [qShuffleOverride, setQShuffleOverride] = createSignal<'INHERIT' | 'ON' | 'OFF'>('INHERIT');
  const [qOrderPinned, setQOrderPinned] = createSignal(false);
  const [qKunciIsianSingkat, setQKunciIsianSingkat] = createSignal('');
  const [qOpsi, setQOpsi] = createSignal<Array<{ id?: number; label: string; text: string; showPreview?: boolean }>>([
    { label: 'A', text: '', showPreview: false },
    { label: 'B', text: '', showPreview: false },
    { label: 'C', text: '', showPreview: false },
    { label: 'D', text: '', showPreview: false },
    { label: 'E', text: '', showPreview: false },
  ]);
  const [isUploadingOptionImage, setIsUploadingOptionImage] = createSignal<number | null>(null);
  const [isSavingQuestion, setIsSavingQuestion] = createSignal(false);

  // ==================== STATE ATUR BOBOT MASSAL ====================
  const [showBulkWeightModal, setShowBulkWeightModal] = createSignal(false);
  const [bulkWeightMode, setBulkWeightMode] = createSignal<'UNIFORM' | 'DISTRIBUTE_TOTAL' | 'CUSTOM'>('UNIFORM');
  const [bulkApplyScope, setBulkApplyScope] = createSignal<'ALL' | 'SELECTED'>('ALL');
  const [bulkUniformWeight, setBulkUniformWeight] = createSignal<number>(1.0);
  const [bulkTargetTotal, setBulkTargetTotal] = createSignal<number>(100);
  const [selectedQuestionIdsForBulk, setSelectedQuestionIdsForBulk] = createSignal<number[]>([]);
  const [customWeightsMap, setCustomWeightsMap] = createSignal<Record<number, number>>({});
  const [isSavingBulkWeights, setIsSavingBulkWeights] = createSignal(false);
  const [showQuestionToolsMenu, setShowQuestionToolsMenu] = createSignal(false);

  // ==================== STATE ATUR ACAK OPSI MASSAL ====================
  const [showBulkShuffleModal, setShowBulkShuffleModal] = createSignal(false);
  const [bulkShuffleScope, setBulkShuffleScope] = createSignal<'ALL' | 'SELECTED'>('ALL');
  const [bulkShuffleMode, setBulkShuffleMode] = createSignal<'INHERIT' | 'SHUFFLE' | 'FIXED'>('INHERIT');
  const [isSavingBulkShuffle, setIsSavingBulkShuffle] = createSignal(false);

  // ==================== STATE KUNCI URUTAN SOAL MASSAL ====================
  const [showBulkPinOrderModal, setShowBulkPinOrderModal] = createSignal(false);
  const [bulkPinScope, setBulkPinScope] = createSignal<'ALL' | 'SELECTED'>('ALL');
  const [bulkPinValue, setBulkPinValue] = createSignal(true);
  const [isSavingBulkPin, setIsSavingBulkPin] = createSignal(false);

  // ==================== STATE GESER URUTAN SOAL MASSAL ====================
  const [showBulkReorderModal, setShowBulkReorderModal] = createSignal(false);
  const [bulkReorderTarget, setBulkReorderTarget] = createSignal(1);
  const [isSavingBulkReorder, setIsSavingBulkReorder] = createSignal(false);

  // ==================== STATE SIMULASI / PRATINJAU PAKET SOAL ====================
  const [showExamPreviewModal, setShowExamPreviewModal] = createSignal(false);
  const [previewExam, setPreviewExam] = createSignal<CbtExamItem | null>(null);
  const [previewBaseQuestions, setPreviewBaseQuestions] = createSignal<CbtQuestionItem[]>([]);
  const [previewQuestions, setPreviewQuestions] = createSignal<CbtQuestionItem[]>([]);
  const [previewActiveIndex, setPreviewActiveIndex] = createSignal(0);
  const [previewAnswers, setPreviewAnswers] = createSignal<Record<number, string>>({});
  const [previewFlagged, setPreviewFlagged] = createSignal<Record<number, boolean>>({});
  const [previewShowTeacherKey, setPreviewShowTeacherKey] = createSignal(true);
  const [showPreviewPalette, setShowPreviewPalette] = createSignal(true);
  const [previewShuffled, setPreviewShuffled] = createSignal(false);
  const [loadingPreviewQuestions, setLoadingPreviewQuestions] = createSignal(false);

  const togglePreviewGroupShuffle = () => {
    const currentId = previewQuestions()[previewActiveIndex()]?.id;
    const nextShuffled = !previewShuffled();
    const nextList = nextShuffled
      ? shuffleItemsWithinGroups(
          previewBaseQuestions(),
          (q) => resolveQuestionGroupMeta(q).key,
          undefined,
          (q) => q.orderPinned === true,
        ).map((q) => ({
          ...q,
          opsi:
            (q.shuffleOptionsOverride ?? previewExam()?.shuffleOptions !== false)
              ? shuffleOptionsWithPinned(q.opsi)
              : [...q.opsi],
        }))
      : [...previewBaseQuestions()];
    setPreviewQuestions(nextList);
    setPreviewShuffled(nextShuffled);
    if (currentId !== undefined) {
      const nextIdx = nextList.findIndex((item) => item.id === currentId);
      setPreviewActiveIndex(nextIdx >= 0 ? nextIdx : 0);
    } else {
      setPreviewActiveIndex(0);
    }
  };

  // State Import Modal
  const [showImportModal, setShowImportModal] = createSignal(false);
  const [importBankId, setImportBankId] = createSignal<number | undefined>(undefined);
  const [importModalInitialTab, setImportModalInitialTab] = createSignal<'upload' | 'guide'>('upload');
  const [showBulkKeyModal, setShowBulkKeyModal] = createSignal(false);

  // ==================== STATE CETAK NASKAH SOAL (PBT FALLBACK) ====================
  interface PrintExamPackageData {
    exam: {
      id: number;
      kodeUjian: string;
      judul: string;
      deskripsi?: string | null;
      durasiMenit: number;
      passingGrade: number;
      contextType: string;
      totalQuestions: number;
      totalPoints: number;
      mataKuliahNama?: string | null;
      ownerNamaSnapshot?: string | null;
    };
    questions: Array<{
      urutan: number;
      questionId: number;
      tipeSoal: string;
      tingkatKesulitan: string;
      pertanyaanMarkdown: string;
      mediaUrl?: string | null;
      bobot: number;
      scoringMode: string;
      topicId?: number | null;
      topicNama?: string | null;
      passage?: {
        id?: number;
        judul?: string | null;
        kontenMarkdown?: string | null;
        audioUrl?: string | null;
      } | null;
      kunciIsianSingkat?: string[] | string | null;
      pedomanPenskoranMarkdown?: string | null;
      options: Array<{
        id: number;
        label: string;
        teksMarkdown: string;
        mediaUrl?: string | null;
        isCorrect: boolean;
        scoreWeight: number;
      }>;
    }>;
  }

  const [showPrintModal, setShowPrintModal] = createSignal(false);
  const [printExamData, setPrintExamData] = createSignal<PrintExamPackageData | null>(null);
  const [isLoadingPrintData, setIsLoadingPrintData] = createSignal(false);
  const [printMode, setPrintMode] = createSignal<'QUESTIONS_ONLY' | 'QUESTIONS_WITH_LJK' | 'QUESTIONS_WITH_KEYS'>(
    'QUESTIONS_ONLY',
  );
  const [printIncludeStudentBox, setPrintIncludeStudentBox] = createSignal(true);
  const [printIncludePoints, setPrintIncludePoints] = createSignal(true);
  const [printFontSize, setPrintFontSize] = createSignal<'sm' | 'md' | 'lg'>('md');

  const toLocalDatetime = (dateStr?: string) => {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const formatScheduleDateTime = (waktuMulaiStr?: string, waktuSelesaiStr?: string | null, statusSesi?: string) => {
    if (!waktuMulaiStr) return { dateStr: '-', timeStr: '-', statusType: 'upcoming', statusLabel: 'Terjadwal' };
    const start = new Date(waktuMulaiStr);
    const end = waktuSelesaiStr ? new Date(waktuSelesaiStr) : null;
    const now = new Date();
    const timeZone = 'Asia/Makassar';

    const dateStr = start.toLocaleDateString('id-ID', {
      timeZone,
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });

    const startHours = start.toLocaleTimeString('id-ID', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
    });
    const endHours = end
      ? end.toLocaleTimeString('id-ID', {
          timeZone,
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';
    const timeStr = end ? `${startHours} - ${endHours} WITA` : `${startHours} WITA • Tanpa batas`;

    let statusType: 'upcoming' | 'ongoing' | 'finished' = 'upcoming';
    let statusLabel = 'Akan Datang';

    if (statusSesi === 'SELESAI' || statusSesi === 'DITUTUP') {
      statusType = 'finished';
      statusLabel = 'Telah Selesai';
    } else if (statusSesi === 'BERLANGSUNG') {
      statusType = 'ongoing';
      statusLabel = 'Sedang Berlangsung';
    } else if (statusSesi === 'TERJADWAL') {
      statusType = 'upcoming';
      statusLabel = now >= start ? 'Menunggu Dibuka' : 'Akan Datang';
    } else if (end && now > end) {
      statusType = 'finished';
      statusLabel = 'Telah Selesai';
    } else if (now >= start && (!end || now <= end)) {
      statusType = 'ongoing';
      statusLabel = 'Sedang Berlangsung';
    } else {
      const diffMinutes = Math.round((start.getTime() - now.getTime()) / 60000);
      if (diffMinutes > 0 && diffMinutes <= 120) {
        statusLabel = `Mulai dlm ${diffMinutes} mnt`;
      } else if (diffMinutes > 120 && diffMinutes <= 1440) {
        const hours = Math.round(diffMinutes / 60);
        statusLabel = `Mulai dlm ${hours} jam`;
      }
    }

    return { dateStr, timeStr, statusType, statusLabel };
  };

  // Zona waktu resmi CBT (WITA). Date key dipakai untuk filter "Hari Ini" dan
  // pengurutan tanggal tanpa terkena pergeseran UTC.
  const MAKASSAR_TZ = 'Asia/Makassar';

  const makassarDateKey = (value?: string | Date | null): string => {
    if (!value) return '';
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: MAKASSAR_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  };

  const makassarMinutesOfDay = (value?: string | null): number => {
    if (!value) return Number.POSITIVE_INFINITY;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return Number.POSITIVE_INFINITY;
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: MAKASSAR_TZ,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date);
    const hour = Number(parts.find((part) => part.type === 'hour')?.value ?? 0);
    const minute = Number(parts.find((part) => part.type === 'minute')?.value ?? 0);
    return hour * 60 + minute;
  };

  const formatScheduleTime = (waktuMulaiStr?: string, waktuSelesaiStr?: string | null) => {
    if (!waktuMulaiStr) return { start: '-', end: 'Tanpa jadwal' };
    const start = new Date(waktuMulaiStr);
    const end = waktuSelesaiStr ? new Date(waktuSelesaiStr) : null;
    const startLabel = start.toLocaleTimeString('id-ID', {
      timeZone: MAKASSAR_TZ,
      hour: '2-digit',
      minute: '2-digit',
    });
    const endLabel = end
      ? end.toLocaleTimeString('id-ID', { timeZone: MAKASSAR_TZ, hour: '2-digit', minute: '2-digit' })
      : '';
    return { start: startLabel, end: endLabel ? `${endLabel} WITA` : 'Tanpa batas' };
  };

  const formatScheduleGroupLabel = (dateKey: string): string => {
    if (!dateKey) return 'Tanpa Jadwal';
    const today = makassarDateKey(new Date());
    const yesterday = makassarDateKey(new Date(Date.now() - 86_400_000));
    const tomorrow = makassarDateKey(new Date(Date.now() + 86_400_000));
    const base = new Date(`${dateKey}T12:00:00+08:00`).toLocaleDateString('id-ID', {
      timeZone: MAKASSAR_TZ,
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    if (dateKey === today) return `Hari Ini · ${base}`;
    if (dateKey === yesterday) return `Kemarin · ${base}`;
    if (dateKey === tomorrow) return `Besok · ${base}`;
    return base;
  };

  // Resources
  const [schedulesLoadError, setSchedulesLoadError] = createSignal('');
  const [schedules, { refetch: refetchSchedules }] = createResource(async (): Promise<CbtScheduleItem[]> => {
    try {
      setSchedulesLoadError('');
      const res = await cbtFetch('/cbt/schedules');
      if (!res.ok) {
        const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errJson?.error || `Gagal memuat jadwal CBT (HTTP ${res.status}).`);
      }
      const json = await res.json();
      return json.data || [];
    } catch (e: unknown) {
      setSchedulesLoadError(e instanceof Error ? e.message : 'Gagal memuat jadwal CBT.');
      return [];
    }
  });

  const [exams, { refetch: refetchExams }] = createResource(async (): Promise<CbtExamItem[]> => {
    try {
      const res = await cbtFetch('/cbt/exams');
      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        console.error('Gagal memuat paket soal CBT:', errJson || res.statusText);
        throw new Error(errJson?.error || 'Gagal memuat paket soal CBT');
      }
      const json = await res.json();
      return json.data || [];
    } catch (e) {
      console.error('Error fetching exams:', e);
      return [];
    }
  });

  const [academicTargets] = createResource(async (): Promise<AcademicTargetItem[]> => {
    try {
      const res = await cbtFetch('/cbt/academic-targets');
      const json = await res.json();
      return json.data || [];
    } catch {
      return [];
    }
  });

  /** Bersihkan artefak sesi lama (token legacy & status lock lokal CBT) lalu muat ulang. */
  const handleClearLegacyCbtSession = () => {
    try {
      localStorage.removeItem('token');
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith('cbt_pending_violations_') || key.startsWith('cbt_local_lock_')) {
          localStorage.removeItem(key);
        }
      }
      sessionStorage.removeItem('cbt_is_locked');
      sessionStorage.removeItem('cbt_lock_reason');
    } catch {
      // Abaikan bila storage tidak tersedia
    }
    refetchSchedules();
  };

  const handleCopyToken = (token: string) => {
    navigator.clipboard.writeText(token);
    setCopiedToken(token);
    setTimeout(() => setCopiedToken(null), 2000);
  };

  /** Label ringkas daftar pengawas ruang yang ditugaskan pada satu sesi. */
  const scheduleProctorLabel = (item: CbtScheduleItem): string => {
    const list = item.proctors || [];
    if (list.length === 0) return 'Belum ditugaskan';
    return list.map((p) => `${p.namaPengawas}${p.isKoordinator ? ' (Koordinator)' : ''}`).join(', ');
  };

  /** Label ringkas daftar pemeriksa esai yang ditugaskan pada satu sesi. */
  const scheduleEssayGraderLabel = (item: CbtScheduleItem): string => {
    const list = item.essayGraders || [];
    if (list.length === 0) return 'Belum ditugaskan';
    return list.map((g) => g.nama).join(', ');
  };

  // Filtered & Paginated Sesi Ujian (Schedules)
  const filteredSchedules = createMemo(() => {
    const list = schedules() || [];
    const search = scheduleSearch().trim().toLowerCase();
    const roleFilter = scheduleFilter();
    const statusFilter = scheduleStatusFilter();
    const todayOnly = scheduleTodayOnly();
    const todayKey = makassarDateKey(new Date());

    return list.filter((s) => {
      // Role filter
      if (roleFilter === 'MINE' && s.accessRole !== 'OWNER') return false;
      if (roleFilter === 'PROCTOR' && s.accessRole !== 'PROCTOR') return false;

      // Filter hari ini (zona waktu Asia/Makassar)
      if (todayOnly && makassarDateKey(s.waktuMulai) !== todayKey) return false;

      // Status filter
      if (statusFilter !== 'ALL') {
        const schedInfo = formatScheduleDateTime(s.waktuMulai, s.waktuSelesai, s.statusSesi);
        if (statusFilter === 'BERLANGSUNG' && schedInfo.statusType !== 'ongoing' && s.statusSesi !== 'BERLANGSUNG') {
          return false;
        }
        if (
          statusFilter === 'AKAN_DATANG' &&
          (schedInfo.statusType !== 'upcoming' || s.statusSesi === 'SELESAI' || s.statusSesi === 'DITUTUP')
        ) {
          return false;
        }
        if (
          statusFilter === 'SELESAI' &&
          schedInfo.statusType !== 'finished' &&
          s.statusSesi !== 'SELESAI' &&
          s.statusSesi !== 'DITUTUP'
        ) {
          return false;
        }
      }

      // Search query
      if (search) {
        const proctors = (s.proctors || [])
          .map((p) => p.namaPengawas)
          .join(' ')
          .toLowerCase();
        const essayGraders = (s.essayGraders || [])
          .map((g) => g.nama)
          .join(' ')
          .toLowerCase();
        const match =
          s.namaSesi?.toLowerCase().includes(search) ||
          s.examJudul?.toLowerCase().includes(search) ||
          s.examKode?.toLowerCase().includes(search) ||
          s.ruangan?.toLowerCase().includes(search) ||
          s.tokenRuang?.toLowerCase().includes(search) ||
          s.examOwnerNamaSnapshot?.toLowerCase().includes(search) ||
          proctors.includes(search) ||
          essayGraders.includes(search);
        if (!match) return false;
      }

      return true;
    });
  });

  const todayScheduleCount = createMemo(() => {
    const todayKey = makassarDateKey(new Date());
    return (schedules() || []).filter((schedule) => makassarDateKey(schedule.waktuMulai) === todayKey).length;
  });

  const sortedSchedules = createMemo(() => {
    const mode = scheduleSort();
    const dateDir = mode.startsWith('date_desc') ? -1 : 1;
    const timeDir = mode.endsWith('time_desc') ? -1 : 1;

    return [...filteredSchedules()].sort((a, b) => {
      const aKey = makassarDateKey(a.waktuMulai);
      const bKey = makassarDateKey(b.waktuMulai);
      if (!aKey && !bKey) return 0;
      if (!aKey) return 1;
      if (!bKey) return -1;
      if (aKey !== bKey) return dateDir * (aKey < bKey ? -1 : 1);
      const minuteDiff = makassarMinutesOfDay(a.waktuMulai) - makassarMinutesOfDay(b.waktuMulai);
      return timeDir * minuteDiff;
    });
  });

  const totalSchedulePages = createMemo(() => Math.max(1, Math.ceil(sortedSchedules().length / schedulePerPage())));

  const paginatedSchedules = createMemo(() => {
    const page = Math.min(schedulePage(), totalSchedulePages());
    const limit = schedulePerPage();
    const start = (page - 1) * limit;
    return sortedSchedules().slice(start, start + limit);
  });

  const groupedPaginatedSchedules = createMemo(() => {
    const groups: Array<{ key: string; label: string; items: CbtScheduleItem[] }> = [];
    for (const item of paginatedSchedules()) {
      const key = makassarDateKey(item.waktuMulai);
      const lastGroup = groups[groups.length - 1];
      if (lastGroup && lastGroup.key === key) {
        lastGroup.items.push(item);
      } else {
        groups.push({ key, label: formatScheduleGroupLabel(key), items: [item] });
      }
    }
    return groups;
  });

  // Filtered & Paginated Paket Soal (Exams)
  const filteredExams = createMemo(() => {
    const list = exams() || [];
    const search = examSearch().trim().toLowerCase();
    const cat = examCategoryFilter();
    const usage = examUsageFilter();

    return list.filter((ex) => {
      // Category filter
      if (cat !== 'ALL') {
        const itemCat = (ex.kategori || ex.contextType || 'AKADEMIK').toUpperCase();
        if (itemCat !== cat) return false;
      }

      // Usage filter
      if (usage === 'USED' && !ex.isUsed) return false;
      if (usage === 'UNUSED' && ex.isUsed) return false;

      // Search query
      if (search) {
        const match =
          ex.judul?.toLowerCase().includes(search) ||
          ex.kode?.toLowerCase().includes(search) ||
          ex.kodeUjian?.toLowerCase().includes(search) ||
          ex.deskripsi?.toLowerCase().includes(search) ||
          ex.ownerNamaSnapshot?.toLowerCase().includes(search);
        if (!match) return false;
      }

      return true;
    });
  });

  const totalExamPages = createMemo(() => Math.max(1, Math.ceil(filteredExams().length / examPerPage())));

  const paginatedExams = createMemo(() => {
    const page = Math.min(examPage(), totalExamPages());
    const limit = examPerPage();
    const start = (page - 1) * limit;
    return filteredExams().slice(start, start + limit);
  });

  // Unduh CSV Skor Sesi (Ringkas atau Matriks Butir Soal)
  const handleDownloadScheduleCsv = async (scheduleId: number, mode: 'summary' | 'detailed' = 'summary') => {
    try {
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/export-scores?mode=${mode}`, {
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Gagal mengunduh CSV.');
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
      cbtDialog.alert({
        title: 'Gagal Mengunduh File',
        message: err instanceof Error ? err.message : 'Gagal mengunduh CSV.',
        variant: 'danger',
      });
    }
  };

  // Unduh CSV Daftar PIN Peserta
  const handleDownloadPinsCsv = async (scheduleId: number) => {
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
        message: err instanceof Error ? err.message : 'Gagal mengunduh CSV PIN.',
        variant: 'danger',
      });
    }
  };

  // Buka Halaman Cetak Kartu Peserta
  const handleOpenCardsModal = (scheduleId: number) => {
    window.open(`/cbt/cards/${scheduleId}`, '_blank');
  };

  // Buka Modal Cetak Naskah Soal (PBT Fallback)
  const handleOpenPrintModal = async (examId: number) => {
    setIsLoadingPrintData(true);
    setShowPrintModal(true);
    setPrintExamData(null);
    try {
      const res = await fetch(`${API_URL}/cbt/exams/${examId}/print-data`, {
        credentials: 'include',
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat naskah soal');
      const payload = json?.data ?? json;
      if (!payload || !payload.exam) {
        throw new Error('Data naskah soal tidak ditemukan.');
      }
      setPrintExamData(payload);
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Gagal Memuat Naskah Soal',
        message: err instanceof Error ? err.message : 'Gagal mengambil naskah soal',
        variant: 'danger',
      });
      setShowPrintModal(false);
    } finally {
      setIsLoadingPrintData(false);
    }
  };

  // Eksekusi Cetak Naskah Ujian ke Jendela Print Preview
  const handleExecutePrintExam = () => {
    const data = printExamData();
    if (!data || !data.exam) return;

    const exam = data.exam;
    const questions = data.questions || [];
    const mode = printMode();
    const includeStudentBox = printIncludeStudentBox();
    const includePoints = printIncludePoints();
    const fontSize = printFontSize() === 'sm' ? '12px' : printFontSize() === 'lg' ? '15px' : '13.5px';

    const escapeHtml = (str: unknown) =>
      String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');

    const formatShortAnswerKey = (val?: string[] | string | null) => {
      if (!val) return '';
      if (Array.isArray(val)) {
        return val
          .map((v) => String(v).trim())
          .filter(Boolean)
          .join(', ');
      }
      return String(val).trim();
    };

    const formatQuestionTypeLabel = (tipe: string) => {
      switch (tipe) {
        case 'SINGLE_CHOICE':
          return 'Pilihan Ganda';
        case 'MULTIPLE_CHOICE':
          return 'Pilihan Ganda Kompleks';
        case 'WEIGHTED_CHOICE':
          return 'Pilihan Berbobot';
        case 'TRUE_FALSE':
          return 'Benar / Salah';
        case 'SHORT_ANSWER':
        case 'ISIAN_SINGKAT':
          return 'Isian Singkat';
        case 'ESSAY':
        case 'ESAI':
          return 'Esai / Uraian';
        default:
          return tipe;
      }
    };

    const formatText = (str?: string | null) => {
      if (!str) return '';
      return renderMarkdown(str);
    };

    const katexStylesHtml =
      typeof document !== 'undefined'
        ? Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
            .filter((el) => {
              const href = el.getAttribute('href') || '';
              const text = el.textContent || '';
              return (
                href.includes('katex') ||
                href.includes('MarkdownViewer') ||
                (el.tagName === 'STYLE' && text.includes('.katex'))
              );
            })
            .map((el) => el.outerHTML)
            .join('\n')
        : '';

    let questionsHtml = '';
    let lastTopicLabel: string | null = null;
    let lastPassageKey: string | null = null;

    questions.forEach((q, index: number) => {
      const currentTopicLabel = q.topicNama?.trim() || null;
      let topicHeaderHtml = '';
      if (currentTopicLabel !== lastTopicLabel) {
        lastTopicLabel = currentTopicLabel;
        if (currentTopicLabel) {
          topicHeaderHtml = `<div class="topic-section-header">📂 Bagian / Kelompok: ${escapeHtml(currentTopicLabel)}</div>`;
        }
      }

      const currentPassageKey = q.passage
        ? q.passage.id != null
          ? `id:${q.passage.id}`
          : `title:${q.passage.judul || '__passage__'}`
        : null;
      let passageHtml = '';
      if (q.passage && currentPassageKey !== lastPassageKey) {
        passageHtml = `
          <div class="passage-box">
            ${q.passage.judul ? `<div class="passage-title">📖 ${escapeHtml(q.passage.judul)}</div>` : ''}
            <div class="passage-content md-render">${formatText(q.passage.kontenMarkdown || '')}</div>
          </div>
        `;
      }
      lastPassageKey = currentPassageKey;

      let optionsHtml = '';
      if (q.options && q.options.length > 0) {
        optionsHtml = `
          <div class="options-grid">
            ${q.options
              .map((opt) => {
                const isKey = mode === 'QUESTIONS_WITH_KEYS' && opt.isCorrect;
                const optImgSrc = opt.mediaUrl ? getAbsoluteStorageUrl(opt.mediaUrl) : '';
                const optMediaHtml = optImgSrc
                  ? `<div class="opt-media"><img src="${escapeHtml(optImgSrc)}" alt="Gambar Opsi ${escapeHtml(opt.label)}" /></div>`
                  : '';
                return `
                <div class="option-item ${isKey ? 'correct-key' : ''}">
                  <span class="option-bubble">${isKey ? '●' : '○'}</span>
                  <strong class="option-label">${escapeHtml(opt.label)}.</strong>
                  <div class="option-body">
                    <div class="option-text-row">
                      <span class="option-text md-render">${formatText(opt.teksMarkdown)}</span>
                      ${isKey ? '<span class="key-badge">✓ KUNCI</span>' : ''}
                    </div>
                    ${optMediaHtml}
                  </div>
                </div>
              `;
              })
              .join('')}
          </div>
        `;
      } else if (q.tipeSoal === 'ESSAY' || q.tipeSoal === 'ESAI') {
        optionsHtml = `
          <div class="essay-box">
            <div class="essay-lines">
              <div class="line"></div>
              <div class="line"></div>
              <div class="line"></div>
              <div class="line"></div>
            </div>
            ${
              mode === 'QUESTIONS_WITH_KEYS' && q.pedomanPenskoranMarkdown
                ? `<div class="rubric-box md-render"><strong>Pedoman Penskoran:</strong><br/>${formatText(q.pedomanPenskoranMarkdown)}</div>`
                : ''
            }
          </div>
        `;
      } else if (q.tipeSoal === 'SHORT_ANSWER' || q.tipeSoal === 'ISIAN_SINGKAT') {
        const shortKeyText = formatShortAnswerKey(q.kunciIsianSingkat);
        optionsHtml = `
          <div class="fill-blank-box">
            Jawaban: __________________________________________________________________
            ${
              mode === 'QUESTIONS_WITH_KEYS' && shortKeyText
                ? `<div class="rubric-box"><strong>Kunci Jawaban:</strong> ${escapeHtml(shortKeyText)}</div>`
                : ''
            }
          </div>
        `;
      }

      const qImgSrc = q.mediaUrl ? getAbsoluteStorageUrl(q.mediaUrl) : '';
      const questionMediaHtml = qImgSrc
        ? `<div class="q-media"><img src="${escapeHtml(qImgSrc)}" alt="Lampiran Soal ${index + 1}" /></div>`
        : '';

      questionsHtml += `
        ${topicHeaderHtml}
        <div class="question-item">
          ${passageHtml}
          <div class="question-header">
            <span class="q-num">${index + 1}.</span>
            <div class="q-content">
              <div class="q-body-row">
                <div class="q-text md-render">${formatText(q.pertanyaanMarkdown)}</div>
                ${includePoints ? `<span class="q-points">[${q.bobot} Poin]</span>` : ''}
              </div>
              ${questionMediaHtml}
            </div>
          </div>
          ${optionsHtml}
        </div>
      `;
    });

    let ljkHtml = '';
    if (mode === 'QUESTIONS_WITH_LJK') {
      const bubbleItems = questions
        .map((q, idx: number) => {
          const isEssay = q.tipeSoal === 'ESSAY' || q.tipeSoal === 'ESAI';
          const isShort = q.tipeSoal === 'SHORT_ANSWER' || q.tipeSoal === 'ISIAN_SINGKAT';
          if (isEssay || isShort) {
            return `
              <div class="ljk-row">
                <span class="ljk-num">${idx + 1}.</span>
                <span class="ljk-note">[${isEssay ? 'Uraian' : 'Isian'}]</span>
              </div>
            `;
          }
          const optLabels =
            q.options && q.options.length > 0
              ? q.options.map((o) => `( ${escapeHtml(o.label)} )`).join(' ')
              : '( A ) ( B ) ( C ) ( D ) ( E )';
          return `
            <div class="ljk-row">
              <span class="ljk-num">${idx + 1}.</span>
              <div class="ljk-bubbles">${optLabels}</div>
            </div>
          `;
        })
        .join('');

      ljkHtml = `
        <div class="page-break"></div>
        <div class="ljk-container">
          <div class="kop">
            <h2>POLITEKNIK SOROWAKO</h2>
            <h3>LEMBAR JAWAB KOMPUTER / FORMULIR JAWABAN UJIAN</h3>
          </div>
          <div class="student-info-box" style="margin-bottom: 15px;">
            <table class="meta-table">
              <tr>
                <td><strong>Mata Kuliah</strong></td>
                <td>: ${escapeHtml(exam.mataKuliahNama || exam.judul)}</td>
                <td><strong>Nama Peserta</strong></td>
                <td>: ________________________________________</td>
              </tr>
              <tr>
                <td><strong>Kode Naskah</strong></td>
                <td>: ${escapeHtml(exam.kodeUjian)}</td>
                <td><strong>NIM / No. Peserta</strong></td>
                <td>: ________________________________________</td>
              </tr>
              <tr>
                <td><strong>Tanggal Ujian</strong></td>
                <td>: ____________________</td>
                <td><strong>Tanda Tangan</strong></td>
                <td>: ____________________</td>
              </tr>
            </table>
          </div>
          <p style="font-size: 11px; margin-bottom: 12px; color: #475569;">
            * Hitamkan atau silang (X) salah satu lingkaran pilihan jawaban yang paling tepat.
          </p>
          <div class="ljk-grid">
            ${bubbleItems}
          </div>
        </div>
      `;
    }

    let keySheetHtml = '';
    if (mode === 'QUESTIONS_WITH_KEYS') {
      keySheetHtml = `
        <div class="page-break"></div>
        <div class="key-container">
          <div class="kop">
            <h2>POLITEKNIK SOROWAKO</h2>
            <h3>KUNCI JAWABAN & RUBRIK PENSKORAN (ARSIP DOSEN)</h3>
          </div>
          <table class="key-table">
            <thead>
              <tr>
                <th style="width: 45px;">No.</th>
                <th style="width: 130px;">Kelompok</th>
                <th style="width: 115px;">Tipe Soal</th>
                <th style="width: 65px;">Bobot</th>
                <th>Kunci Jawaban / Pedoman</th>
              </tr>
            </thead>
            <tbody>
              ${questions
                .map((q, idx: number) => {
                  let ansKey = '-';
                  const shortKeyText = formatShortAnswerKey(q.kunciIsianSingkat);
                  if (q.options && q.options.length > 0) {
                    const corrects = q.options.filter((o) => o.isCorrect);
                    ansKey =
                      corrects.length > 0
                        ? corrects
                            .map(
                              (c) =>
                                `${escapeHtml(c.label)}. <span class="md-render">${formatText(c.teksMarkdown)}</span>`,
                            )
                            .join(' ; ')
                        : '-';
                  } else if (shortKeyText) {
                    ansKey = escapeHtml(shortKeyText);
                  } else if (q.pedomanPenskoranMarkdown) {
                    ansKey = `<div class="md-render">${formatText(q.pedomanPenskoranMarkdown)}</div>`;
                  }
                  return `
                  <tr>
                    <td style="text-align: center; font-weight: bold;">${idx + 1}</td>
                    <td style="font-size: 11px;">${escapeHtml(q.topicNama || '-')}</td>
                    <td style="font-size: 11px;">${escapeHtml(formatQuestionTypeLabel(q.tipeSoal))}</td>
                    <td style="text-align: center; font-weight: bold;">${q.bobot}</td>
                    <td>${ansKey}</td>
                  </tr>
                `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    const fullHtml = `
      <!DOCTYPE html>
      <html lang="id">
      <head>
        <meta charset="UTF-8">
        <title>Naskah Ujian - ${escapeHtml(exam.judul)}</title>
        ${katexStylesHtml}
        <style>
          @page {
            size: A4;
            margin: 12mm 15mm 15mm 15mm;
          }
          * {
            box-sizing: border-box;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            font-size: ${fontSize};
            line-height: 1.5;
            color: #0f172a;
            background: #fff;
            margin: 0;
            padding: 0;
          }
          .katex .katex-mathml {
            position: absolute;
            clip: rect(1px, 1px, 1px, 1px);
            padding: 0;
            border: 0;
            height: 1px;
            width: 1px;
            overflow: hidden;
          }
          .md-render p {
            margin: 0 0 4px;
          }
          .md-render p:last-child {
            margin-bottom: 0;
          }
          .md-render img,
          .q-media img,
          .opt-media img {
            max-width: 100%;
            max-height: 220px;
            height: auto;
            border-radius: 4px;
            margin-top: 6px;
            border: 1px solid #e2e8f0;
          }
          .md-render table {
            border-collapse: collapse;
            margin: 6px 0;
            font-size: 11px;
            width: auto;
          }
          .md-render th,
          .md-render td {
            border: 1px solid #cbd5e1;
            padding: 4px 6px;
          }
          .md-render code {
            background: #f1f5f9;
            padding: 1px 4px;
            border-radius: 3px;
            font-size: 12px;
          }
          .md-render pre {
            background: #f8fafc;
            border: 1px solid #e2e8f0;
            padding: 6px 8px;
            border-radius: 4px;
            overflow-x: auto;
            font-size: 11px;
          }
          .kop {
            text-align: center;
            margin-bottom: 8px;
          }
          .kop h2 {
            margin: 0;
            font-size: 17px;
            letter-spacing: 0.5px;
            font-weight: 800;
            color: #0f172a;
          }
          .kop h3 {
            margin: 3px 0 0;
            font-size: 13px;
            font-weight: 700;
            color: #334155;
            text-transform: uppercase;
          }
          .kop-divider {
            border: 0;
            border-top: 2px solid #0f172a;
            border-bottom: 0.5px solid #64748b;
            height: 3px;
            margin: 6px 0 10px;
          }
          .meta-table {
            width: 100%;
            border-collapse: collapse;
            font-size: 12px;
            margin-bottom: 8px;
          }
          .meta-table td {
            padding: 2px 4px;
            vertical-align: top;
          }
          .student-box {
            border: 1.5px solid #0f172a;
            border-radius: 4px;
            padding: 8px 12px;
            margin-bottom: 12px;
            background: #fafafc;
          }
          .instructions-box {
            border: 1px dashed #64748b;
            border-radius: 4px;
            padding: 6px 10px;
            margin-bottom: 12px;
            font-size: 11px;
            color: #334155;
            background: #f8fafc;
          }
          .topic-section-header {
            background: #f1f5f9;
            border-left: 4px solid #334155;
            padding: 5px 10px;
            margin: 14px 0 10px;
            font-size: 12px;
            font-weight: 700;
            color: #1e293b;
            text-transform: uppercase;
            letter-spacing: 0.3px;
            page-break-after: avoid;
          }
          .question-item {
            margin-bottom: 14px;
            page-break-inside: avoid;
          }
          .passage-box {
            border: 1px solid #cbd5e1;
            background: #f8fafc;
            border-radius: 4px;
            padding: 8px 12px;
            margin-bottom: 8px;
            font-size: 12px;
          }
          .passage-title {
            font-weight: bold;
            margin-bottom: 4px;
            color: #1e293b;
          }
          .question-header {
            display: flex;
            align-items: flex-start;
            gap: 6px;
            font-weight: 500;
          }
          .q-num {
            font-weight: bold;
            min-width: 22px;
          }
          .q-content {
            flex: 1;
            min-width: 0;
          }
          .q-body-row {
            display: flex;
            align-items: baseline;
            justify-content: space-between;
            gap: 8px;
          }
          .q-text {
            flex: 1;
            min-width: 0;
          }
          .q-points {
            flex-shrink: 0;
            white-space: nowrap;
            font-size: 11px;
            font-weight: bold;
            color: #475569;
          }
          .options-grid {
            margin-left: 28px;
            margin-top: 5px;
            display: flex;
            flex-direction: column;
            gap: 3px;
          }
          .option-item {
            display: flex;
            align-items: baseline;
            gap: 6px;
          }
          .option-bubble {
            font-size: 12px;
            color: #64748b;
          }
          .option-label {
            min-width: 16px;
          }
          .option-body {
            flex: 1;
            min-width: 0;
          }
          .option-text-row {
            display: flex;
            align-items: baseline;
            flex-wrap: wrap;
            gap: 6px;
          }
          .option-text.md-render p {
            display: inline;
            margin: 0;
          }
          .option-item.correct-key {
            color: #166534;
            font-weight: 600;
          }
          .key-badge {
            background: #dcfce7;
            color: #166534;
            font-size: 10px;
            padding: 1px 4px;
            border-radius: 3px;
            font-weight: bold;
          }
          .essay-box {
            margin-left: 28px;
            margin-top: 6px;
          }
          .essay-lines .line {
            border-bottom: 1px dotted #94a3b8;
            height: 22px;
          }
          .fill-blank-box {
            margin-left: 28px;
            margin-top: 6px;
            color: #334155;
          }
          .rubric-box {
            margin-top: 6px;
            padding: 6px 8px;
            background: #f0fdf4;
            border: 1px solid #bbf7d0;
            border-radius: 4px;
            font-size: 11px;
            color: #166534;
          }
          .page-break {
            page-break-before: always;
          }
          .ljk-grid {
            display: grid;
            grid-template-columns: repeat(4, 1fr);
            gap: 8px 14px;
          }
          .ljk-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            font-size: 11px;
            border-bottom: 1px dotted #e2e8f0;
            padding: 2px 0;
          }
          .ljk-num {
            font-weight: bold;
            min-width: 22px;
          }
          .ljk-note {
            color: #64748b;
            font-style: italic;
            font-size: 10px;
          }
          .ljk-bubbles {
            display: flex;
            gap: 4px;
            font-family: monospace;
          }
          .key-table {
            width: 100%;
            border-collapse: collapse;
            font-size: 12px;
            margin-top: 10px;
          }
          .key-table th, .key-table td {
            border: 1px solid #cbd5e1;
            padding: 6px 8px;
            vertical-align: top;
          }
          .key-table th {
            background: #f1f5f9;
            font-weight: 700;
          }
        </style>
      </head>
      <body>
        <div class="kop">
          <h2>POLITEKNIK SOROWAKO</h2>
          <p style="margin: 2px 0 0; font-size: 11px; color: #475569;">Pendidikan Vokasi Industri Berbasis Kompetensi</p>
          <h3>NASKAH SOAL UJIAN (PAPER-BASED TEST FALLBACK)</h3>
        </div>
        <hr class="kop-divider"/>

        <table class="meta-table">
          <tr>
            <td style="width: 18%;"><strong>Mata Kuliah</strong></td>
            <td style="width: 42%;">: ${escapeHtml(exam.mataKuliahNama || exam.judul)}</td>
            <td style="width: 18%;"><strong>Waktu / Durasi</strong></td>
            <td style="width: 22%;">: ${exam.durasiMenit} Menit</td>
          </tr>
          <tr>
            <td><strong>Kode Naskah</strong></td>
            <td>: ${escapeHtml(exam.kodeUjian)}</td>
            <td><strong>Jumlah Soal</strong></td>
            <td>: ${exam.totalQuestions} Butir (${exam.totalPoints} Poin)</td>
          </tr>
          <tr>
            <td><strong>Penyusun / Dosen</strong></td>
            <td>: ${escapeHtml(exam.ownerNamaSnapshot || '-')}</td>
            <td><strong>Passing Grade</strong></td>
            <td>: ${exam.passingGrade}</td>
          </tr>
        </table>

        ${
          includeStudentBox
            ? `
          <div class="student-box">
            <table class="meta-table" style="margin-bottom: 0;">
              <tr>
                <td style="width: 20%;"><strong>Nama Mahasiswa</strong></td>
                <td style="width: 45%;">: _________________________________________</td>
                <td style="width: 15%;"><strong>Program Studi</strong></td>
                <td style="width: 20%;">: _________________</td>
              </tr>
              <tr>
                <td><strong>NIM / No. Peserta</strong></td>
                <td>: _________________________________________</td>
                <td><strong>Tanda Tangan</strong></td>
                <td>: _________________</td>
              </tr>
            </table>
          </div>
        `
            : ''
        }

        <div class="instructions-box">
          <strong>PETUNJUK UMUM:</strong> 
          1. Bacalah basmalah / do'a sebelum mulai mengerjakan soal. 
          2. Periksa dan laporkan kepada pengawas jika terdapat tulisan yang kurang jelas, rusak, atau halaman yang kurang. 
          3. Dahulukan menjawab soal-soal yang Anda anggap mudah. 
          4. Dilarang bekerja sama atau menggunakan alat komunikasi / catatan tanpa izin pengawas.
        </div>

        <div class="questions-container">
          ${questionsHtml}
        </div>

        ${ljkHtml}
        ${keySheetHtml}
      </body>
      </html>
    `;

    const printWin = window.open('', '_blank', 'width=900,height=800');
    if (!printWin) {
      cbtDialog.alert({
        title: 'Pop-up Cetak Diblokir',
        message:
          'Browser memblokir jendela cetak baru. Izinkan pop-up untuk situs ini lalu klik Buka Lembar Cetak kembali.',
        variant: 'warning',
      });
      return;
    }
    printWin.document.open();
    printWin.document.write(fullHtml);
    printWin.document.close();
    printWin.focus();
    setTimeout(() => {
      printWin.print();
    }, 500);
  };

  // Generate PIN acak untuk peserta non-SIMAK
  const handleGeneratePinsForSchedule = (scheduleId: number, namaSesi: string) => {
    cbtDialog.confirm({
      title: 'Generate PIN Peserta Non-SIMAK',
      message: `Generate PIN acak otomatis untuk semua peserta Non-SIMAK pada sesi "${namaSesi}" yang belum memiliki PIN?`,
      variant: 'primary',
      confirmText: 'Generate PIN',
      onConfirm: async () => {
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
          if (!res.ok) throw new Error(resJson.error || 'Gagal men-generate PIN');
          cbtDialog.alert({
            title: 'PIN Berhasil Digenerate',
            message: resJson.message || 'PIN berhasil digenerate.',
            variant: 'success',
          });
          refetchSchedules();
        } catch (err: unknown) {
          cbtDialog.alert({
            title: 'Gagal Men-generate PIN',
            message: err instanceof Error ? err.message : 'Gagal men-generate PIN',
            variant: 'danger',
          });
        }
      },
    });
  };

  // 1. Join Ruang Pengawas via Passcode
  const handleJoinByPasscode = async (e: Event) => {
    e.preventDefault();
    if (!passcodeJoinInput().trim()) return;
    setIsJoiningPasscode(true);
    try {
      const res = await fetch(`${API_URL}/cbt/schedules/join-proctor`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          passcode: passcodeJoinInput().trim().toUpperCase(),
        }),
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Passcode tidak valid.');
      const targetScheduleId = resJson?.data?.scheduleId ?? resJson?.scheduleId;
      if (!targetScheduleId) throw new Error('ID sesi tidak ditemukan dalam respons.');
      setShowPasscodeModal(false);
      setPasscodeJoinInput('');
      window.location.href = `/cbt/proctor/${targetScheduleId}`;
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Akses Passcode Gagal',
        message: err instanceof Error ? err.message : 'Gagal mengakses ruangan dengan passcode.',
        variant: 'danger',
      });
    } finally {
      setIsJoiningPasscode(false);
    }
  };

  // 2. Fetch Proctor Candidates & Buka Modal Kelola Pengawas
  const handleOpenProctorModal = async (item: CbtScheduleItem) => {
    setProctorModalSchedule(item);
    setProctorSearchQuery('');
    setProctorRoleFilter('ALL');
    setProctorPasscodeValue(item.proctorPasscode || item.proctorSettings?.proctorPasscode || '');
    setSelectedProctorUserIds((item.proctors || []).map((p) => p.userId));
    try {
      const res = await fetch(`${API_URL}/cbt/proctor-candidates`, {
        credentials: 'include',
      });
      const resJson = await res.json();
      if (res.ok && resJson.data) {
        setProctorCandidates(resJson.data);
      }
    } catch {
      // ignore
    }
  };

  // 3. Simpan Daftar Pengawas Terpilih & Passcode
  const handleSaveProctors = async () => {
    const item = proctorModalSchedule();
    if (!item) return;
    setIsSavingProctors(true);
    try {
      const res = await fetch(`${API_URL}/cbt/schedules/${item.id}/proctors`, {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          proctorUserIds: selectedProctorUserIds(),
          proctorPasscode: proctorPasscodeValue().trim() || undefined,
        }),
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Gagal menyimpan data pengawas.');
      cbtDialog.alert({
        title: 'Pengawas Disimpan',
        message: 'Daftar pengawas dan passcode sesi berhasil disimpan!',
        variant: 'success',
      });
      setProctorModalSchedule(null);
      refetchSchedules();
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Gagal Menyimpan Pengawas',
        message: err instanceof Error ? err.message : 'Gagal menyimpan penugasan pengawas.',
        variant: 'danger',
      });
    } finally {
      setIsSavingProctors(false);
    }
  };

  // 3b. Kelola Dosen Pemeriksa Esai (admin only)
  const handleOpenEssayGradersModal = async (item: CbtScheduleItem) => {
    setEssayGraderSchedule(item);
    setEssayGraderSearch('');
    setSelectedEssayGraderIds([]);
    setEssayGraderCandidates([]);
    try {
      const res = await fetch(`${API_URL}/cbt/schedules/${item.id}/essay-graders`, {
        credentials: 'include',
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Gagal memuat pemeriksa esai.');
      const data = resJson.data || {};
      setEssayGraderCandidates(Array.isArray(data.candidates) ? data.candidates : []);
      setSelectedEssayGraderIds(
        Array.isArray(data.assigned) ? data.assigned.map((row: { userId: number }) => row.userId) : [],
      );
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Gagal Memuat Pemeriksa Esai',
        message: err instanceof Error ? err.message : 'Gagal memuat pemeriksa esai.',
        variant: 'danger',
      });
    }
  };

  const handleSaveEssayGraders = async () => {
    const item = essayGraderSchedule();
    if (!item) return;
    setIsSavingEssayGraders(true);
    try {
      const res = await fetch(`${API_URL}/cbt/schedules/${item.id}/essay-graders`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userIds: selectedEssayGraderIds() }),
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Gagal menyimpan pemeriksa esai.');
      cbtDialog.alert({
        title: 'Pemeriksa Esai Disimpan',
        message: 'Dosen pemeriksa esai berhasil diperbarui.',
        variant: 'success',
      });
      setEssayGraderSchedule(null);
      refetchSchedules();
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Gagal Menyimpan Pemeriksa Esai',
        message: err instanceof Error ? err.message : 'Gagal menyimpan pemeriksa esai.',
        variant: 'danger',
      });
    } finally {
      setIsSavingEssayGraders(false);
    }
  };

  const filteredEssayGraderCandidates = () => {
    const q = essayGraderSearch().trim().toLowerCase();
    if (!q) return essayGraderCandidates();
    return essayGraderCandidates().filter(
      (candidate) => candidate.nama.toLowerCase().includes(q) || (candidate.email || '').toLowerCase().includes(q),
    );
  };

  // 4. Buka Modal Sesi Remedial / Susulan
  const handleOpenFollowUpModal = (item: CbtScheduleItem, initialType: 'REMEDIAL' | 'SUSULAN' = 'SUSULAN') => {
    setFollowUpSchedule(item);
    setFollowUpSessionType(initialType);
    const suffix = initialType === 'REMEDIAL' ? '(Remedial)' : '(Susulan)';
    setFollowUpNamaSesi(`${item.namaSesi} ${suffix}`);
    const now = new Date();
    setFollowUpWaktuMulai(toLocalDatetime(now.toISOString()));
    const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
    setFollowUpWaktuSelesai(toLocalDatetime(tomorrow.toISOString()));
    setFollowUpTargetFilter(initialType === 'REMEDIAL' ? 'FAILED_ONLY' : 'UNATTEMPTED_ONLY');
    setFollowUpPackageExamIds(
      item.packages && item.packages.length > 0 ? item.packages.map((pkg) => pkg.examId) : [item.examId],
    );
    setFollowUpPackageSearch('');
  };

  const followUpAvailableExams = () => {
    const q = followUpPackageSearch().trim().toLowerCase();
    return (exams() || []).filter((exam) => {
      if (followUpSchedule()?.contextType && exam.contextType && exam.contextType !== followUpSchedule()?.contextType) {
        return false;
      }
      if (!q) return true;
      const kode = (exam.kodeUjian || exam.kode || '').toLowerCase();
      return kode.includes(q) || exam.judul.toLowerCase().includes(q);
    });
  };

  const toggleFollowUpPackage = (examId: number, checked: boolean) => {
    const current = followUpPackageExamIds();
    setFollowUpPackageExamIds(checked ? [...current, examId] : current.filter((id) => id !== examId));
  };

  const allVisibleFollowUpPackagesSelected = () => {
    const visible = followUpAvailableExams();
    return visible.length > 0 && visible.every((exam) => followUpPackageExamIds().includes(exam.id));
  };

  const toggleSelectAllVisibleFollowUpPackages = () => {
    const visible = followUpAvailableExams();
    if (allVisibleFollowUpPackagesSelected()) {
      const visibleIds = new Set(visible.map((exam) => exam.id));
      setFollowUpPackageExamIds(followUpPackageExamIds().filter((id) => !visibleIds.has(id)));
      return;
    }
    const merged = new Set([...followUpPackageExamIds(), ...visible.map((exam) => exam.id)]);
    setFollowUpPackageExamIds(Array.from(merged));
  };

  // 5. Buat Sesi Remedial / Susulan
  const handleCreateFollowUp = async (e: Event) => {
    e.preventDefault();
    const item = followUpSchedule();
    if (!item) return;
    if (!followUpNamaSesi().trim() || !followUpWaktuMulai()) {
      cbtDialog.alert({
        title: 'Data Belum Lengkap',
        message: 'Nama sesi dan waktu mulai wajib diisi.',
        variant: 'warning',
      });
      return;
    }
    if (followUpPackageExamIds().length === 0) {
      cbtDialog.alert({
        title: 'Paket Soal Belum Dipilih',
        message: 'Pilih minimal satu paket soal untuk sesi remedial/susulan.',
        variant: 'warning',
      });
      return;
    }
    setIsCreatingFollowUp(true);
    try {
      const res = await fetch(`${API_URL}/cbt/schedules/${item.id}/followup`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          namaSesi: followUpNamaSesi().trim(),
          sessionType: followUpSessionType(),
          waktuMulai: new Date(followUpWaktuMulai()).toISOString(),
          waktuSelesai: followUpWaktuSelesai() ? new Date(followUpWaktuSelesai()).toISOString() : undefined,
          targetFilter: followUpTargetFilter(),
          packages: followUpPackageExamIds().map((examId) => ({ examId })),
        }),
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || 'Gagal membuat sesi remedial / susulan.');
      const count = resJson.data?.enrolledCount ?? resJson.enrolledCount ?? 0;
      const typeLabel = followUpSessionType() === 'REMEDIAL' ? 'Remedial' : 'Susulan';
      cbtDialog.alert({
        title: `Sesi ${typeLabel} Dibuat`,
        message: `Sesi ${typeLabel} berhasil dibuat dengan ${count} peserta terpilih!`,
        variant: 'success',
      });
      setFollowUpSchedule(null);
      refetchSchedules();
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Terjadi Kesalahan',
        message: err instanceof Error ? err.message : 'Terjadi kesalahan sistem.',
        variant: 'danger',
      });
    } finally {
      setIsCreatingFollowUp(false);
    }
  };

  // Tangkap query param dari halaman BAP Perkuliahan
  onMount(() => {
    initMathScale();
    if (searchParams.fromBap || searchParams.kelasKuliahId) {
      const kId = Number(searchParams.kelasKuliahId) || null;
      const pKe = (searchParams.pertemuanKe as string) || '';
      const mat = (searchParams.materi as string) || '';
      if (kId) {
        setBapContextInfo({ kelasKuliahId: kId, materi: mat, pertemuanKe: pKe });
        handleOpenCreateScheduleModal();
        setFormKelasKuliahId(kId);
        if (mat || pKe) {
          setFormNamaSesi(`Evaluasi CBT - P${pKe}: ${mat}`);
        }
      }
    }
  });

  // ==================== CRUD SESI UJIAN ====================
  const packageLabelForIndex = (index: number): string => String.fromCharCode(65 + index);

  const updateFormPackage = (
    index: number,
    patch: Partial<{ examId: number | null; label: string; durasiMenit: string; passingGrade: string }>,
  ) => {
    setFormPackages((prev) => prev.map((pkg, i) => (i === index ? { ...pkg, ...patch } : pkg)));
  };

  const addFormPackage = () => {
    setFormPackages((prev) => {
      const used = new Set(prev.map((pkg) => pkg.label.trim().toUpperCase()).filter(Boolean));
      let nextLabel = '';
      for (let i = 0; i < 26; i++) {
        const candidate = String.fromCharCode(65 + i);
        if (!used.has(candidate)) {
          nextLabel = candidate;
          break;
        }
      }
      if (!nextLabel) {
        for (let i = 26; i < 200; i++) {
          const candidate = `P${i + 1}`;
          if (!used.has(candidate)) {
            nextLabel = candidate;
            break;
          }
        }
      }
      return [
        ...prev,
        {
          examId: null,
          label: nextLabel || `P${prev.length + 1}`,
          durasiMenit: '',
          passingGrade: '',
        },
      ];
    });
  };

  const removeFormPackage = (index: number) => {
    setFormPackages((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== index)));
  };

  const syncScheduleFormFromExam = (examId: number | null) => {
    const selectedExam = (exams() || []).find((ex) => ex.id === examId);
    if (!selectedExam) return;
    setFormDurasiMenit(selectedExam.durasiMenit || 90);
    setFormPassingGrade(selectedExam.passingGrade ?? 60);
    setFormResultVisibility(selectedExam.resultVisibility || 'AFTER_SESSION_END');
    setFormScheduleShuffleQuestions(selectedExam.shuffleQuestions !== false);
    setFormScheduleShuffleOptions(selectedExam.shuffleOptions !== false);
  };

  const handleOpenCreateScheduleModal = () => {
    setIsEditingSchedule(false);
    setEditingScheduleId(null);
    setScheduleModalTab('general');
    setFormModePelaksanaan('SERENTAK');
    const initialExamId = exams() && exams()!.length > 0 ? exams()![0].id : null;
    setFormExamId(initialExamId);
    setFormPackages([
      {
        examId: initialExamId,
        label: 'Utama',
        durasiMenit: '',
        passingGrade: '',
      },
    ]);
    setFormNamaSesi('Sesi Ujian Semester');
    setFormRuangan('Lab Komputer / Online');

    const now = new Date();
    setFormWaktuMulai(toLocalDatetime(now.toISOString()));
    setFormWaktuSelesai(''); // Opsional pada mode Serentak
    setFormDurasiMenit(90);
    setFormPassingGrade(60);
    setFormNilaiMax('');
    setFormResultVisibility('AFTER_SESSION_END');
    setFormScheduleShuffleQuestions(true);
    setFormScheduleShuffleOptions(true);
    syncScheduleFormFromExam(initialExamId);
    setFormTokenRuang('');
    setFormKelasKuliahId(null);
    setFormAutoEnrollClass(true);
    setFormStatusSesi('TERJADWAL');
    setFormAllowedBrowsers(['CHROME', 'EDGE', 'FIREFOX', 'SAFARI']);
    setFormBlockMobile(false);
    setFormMaxCheatViolations(3);
    setFormRequireFullscreen(true);
    setFormDisableRightClick(true);
    setFormPreventAppSwitch(true);
    setFormPreventScreenCapture(true);
    setFormRequireCamera(false);
    setFormForceLightMode(false);
    setShowScheduleModal(true);
  };

  const handleOpenEditScheduleModal = (item: CbtScheduleItem, initialTab: 'general' | 'scoring' = 'general') => {
    setIsEditingSchedule(true);
    setEditingScheduleId(item.id);
    setScheduleModalTab(initialTab);
    setFormExamId(item.examId);
    setFormPackages(
      item.packages && item.packages.length > 0
        ? item.packages.map((pkg) => ({
            examId: pkg.examId,
            label: pkg.label,
            durasiMenit: pkg.durasiMenit != null ? String(pkg.durasiMenit) : '',
            passingGrade: pkg.passingGrade != null ? String(pkg.passingGrade) : '',
          }))
        : [{ examId: item.examId, label: 'Utama', durasiMenit: '', passingGrade: '' }],
    );
    setFormNamaSesi(item.namaSesi);
    setFormRuangan(item.ruangan || 'Online / Lab CBT');
    setFormWaktuMulai(toLocalDatetime(item.waktuMulai));
    setFormWaktuSelesai(item.waktuSelesai ? toLocalDatetime(item.waktuSelesai) : '');
    setFormModePelaksanaan('SERENTAK');
    setFormDurasiMenit(item.durasiMenit || 90);
    setFormPassingGrade(item.passingGrade ?? 60);
    setFormNilaiMax(item.nilaiMax != null ? String(item.nilaiMax) : '');
    setFormResultVisibility(item.resultVisibility || 'AFTER_SESSION_END');
    setFormScheduleShuffleQuestions(item.shuffleQuestions !== false);
    setFormScheduleShuffleOptions(item.shuffleOptions !== false);
    setFormTokenRuang(item.tokenRuang);
    setFormKelasKuliahId(item.kelasKuliahId);
    setFormAutoEnrollClass(false);
    setFormStatusSesi(item.statusSesi);

    const ps = item.proctorSettings;
    if (ps) {
      setFormAllowedBrowsers(
        ps.allowedBrowsers && ps.allowedBrowsers.length > 0
          ? ps.allowedBrowsers
          : ['CHROME', 'EDGE', 'FIREFOX', 'SAFARI'],
      );
      setFormBlockMobile(Boolean(ps.blockMobile));
      setFormMaxCheatViolations(ps.maxCheatViolations ?? 3);
      setFormRequireFullscreen(ps.requireFullscreen !== false);
      setFormDisableRightClick(ps.disableRightClick !== false);
      setFormPreventAppSwitch(ps.preventAppSwitch !== false);
      setFormPreventScreenCapture(ps.preventScreenCapture !== false);
      setFormRequireCamera(Boolean(ps.requireCamera));
      setFormForceLightMode(ps.forceLightMode !== false);
    } else {
      setFormAllowedBrowsers(['CHROME', 'EDGE', 'FIREFOX', 'SAFARI']);
      setFormBlockMobile(false);
      setFormMaxCheatViolations(3);
      setFormRequireFullscreen(true);
      setFormDisableRightClick(true);
      setFormPreventAppSwitch(true);
      setFormPreventScreenCapture(true);
      setFormRequireCamera(false);
      setFormForceLightMode(true);
    }

    setShowScheduleModal(true);
  };

  const handleSaveSchedule = async (e: Event) => {
    e.preventDefault();
    if (!formNamaSesi().trim()) {
      cbtDialog.alert({
        title: 'Data Belum Lengkap',
        message: 'Nama sesi ujian wajib diisi.',
        variant: 'warning',
      });
      return;
    }

    if (formWaktuSelesai() && formWaktuMulai() && new Date(formWaktuSelesai()) <= new Date(formWaktuMulai())) {
      cbtDialog.alert({
        title: 'Rentang Waktu Tidak Valid',
        message: 'Waktu selesai harus setelah waktu mulai.',
        variant: 'warning',
      });
      return;
    }

    setIsSavingSchedule(true);
    try {
      const payload: Record<string, unknown> = {
        namaSesi: formNamaSesi().trim(),
        ruangan: formRuangan().trim() || null,
        waktuMulai: formWaktuMulai() ? new Date(formWaktuMulai()).toISOString() : undefined,
        waktuSelesai: formWaktuSelesai() ? new Date(formWaktuSelesai()).toISOString() : null,
        modePelaksanaan: formModePelaksanaan(),
        durasiMenit: Number(formDurasiMenit()) || 90,
        nilaiMax: formNilaiMax().trim() ? Number(formNilaiMax()) : null,
        passingGrade: Number(formPassingGrade()) || 60,
        resultVisibility: formResultVisibility(),
        shuffleQuestions: formScheduleShuffleQuestions(),
        shuffleOptions: formScheduleShuffleOptions(),
        tokenRuang: formTokenRuang().trim() || undefined,
        kelasKuliahId: formKelasKuliahId() || undefined,
        proctorUserIds: formProctorUserIds().length > 0 ? formProctorUserIds() : undefined,
        proctorPasscode: formProctorPasscode().trim() || undefined,
        proctorSettings: {
          allowedBrowsers: formAllowedBrowsers(),
          blockMobile: formBlockMobile(),
          maxCheatViolations: Number(formMaxCheatViolations()),
          requireFullscreen: formRequireFullscreen(),
          disableRightClick: formDisableRightClick(),
          preventAppSwitch: formPreventAppSwitch(),
          preventScreenCapture: formPreventScreenCapture(),
          requireCamera: formRequireCamera(),
          forceLightMode: formForceLightMode(),
          isAssignmentMode: formModePelaksanaan() === 'PENUGASAN',
          deadlineOnly: formModePelaksanaan() === 'PENUGASAN',
          proctorPasscode: formProctorPasscode().trim() || undefined,
        },
      };

      let url = `${API_URL}/cbt/schedules`;
      let method = 'POST';

      const validPackages = formPackages().filter((pkg) => pkg.examId !== null);
      const duplicateExam = new Set<number>();
      const seenExam = new Set<number>();
      for (const pkg of validPackages) {
        if (seenExam.has(pkg.examId as number)) duplicateExam.add(pkg.examId as number);
        seenExam.add(pkg.examId as number);
      }

      const duplicateLabel = new Set<string>();
      const seenLabel = new Set<string>();
      for (const [index, pkg] of validPackages.entries()) {
        const label = (pkg.label.trim() || packageLabelForIndex(index)).toUpperCase();
        if (seenLabel.has(label)) duplicateLabel.add(label);
        seenLabel.add(label);
      }

      if (validPackages.length === 0) {
        cbtDialog.alert({
          title: 'Pilih Paket Soal',
          message: 'Pilih minimal satu paket soal sebelum menyimpan sesi.',
          variant: 'warning',
        });
        setIsSavingSchedule(false);
        return;
      }

      if (duplicateExam.size > 0) {
        cbtDialog.alert({
          title: 'Paket Soal Duplikat',
          message: 'Paket soal yang sama tidak boleh dipilih dua kali dalam satu sesi.',
          variant: 'warning',
        });
        setIsSavingSchedule(false);
        return;
      }

      if (duplicateLabel.size > 0) {
        cbtDialog.alert({
          title: 'Label Paket Duplikat',
          message: `Label paket ${Array.from(duplicateLabel)
            .map((label) => `"${label}"`)
            .join(', ')} dipakai lebih dari satu kali. Gunakan label yang berbeda untuk tiap paket.`,
          variant: 'warning',
        });
        setIsSavingSchedule(false);
        return;
      }

      payload.packages = validPackages.map((pkg, index) => ({
        examId: pkg.examId,
        label: pkg.label.trim() || packageLabelForIndex(index),
        durasiMenit: pkg.durasiMenit.trim() ? Number(pkg.durasiMenit) : null,
        passingGrade: pkg.passingGrade.trim() ? Number(pkg.passingGrade) : null,
      }));
      payload.examId = validPackages[0].examId;

      if (isEditingSchedule()) {
        url = `${API_URL}/cbt/schedules/${editingScheduleId()}`;
        method = 'PUT';
        payload.statusSesi = formStatusSesi();
      } else {
        payload.autoEnrollClass = formAutoEnrollClass();
      }

      const res = await fetch(url, {
        method,
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const json = (await res.json()) as {
        error?: string;
        message?: string;
        packages?: unknown[];
      };
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan sesi ujian.');

      const savedPackageCount = Array.isArray(json.packages) ? json.packages.length : null;
      const packagesMismatch = savedPackageCount !== null && savedPackageCount !== validPackages.length;

      cbtDialog.alert({
        title: packagesMismatch ? 'Paket Belum Tersimpan Lengkap' : 'Sesi Ujian Disimpan',
        message: packagesMismatch
          ? `Sesi tersimpan, tetapi hanya ${savedPackageCount} dari ${validPackages.length} paket soal yang tercatat. Buka kembali sesi ini dan periksa daftar paket sebelum ujian dimulai.`
          : json.message || 'Sesi ujian berhasil disimpan.',
        variant: packagesMismatch ? 'warning' : 'success',
      });
      setShowScheduleModal(false);
      refetchSchedules();
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Gagal Menyimpan Sesi',
        message: err instanceof Error ? err.message : 'Gagal menyimpan sesi ujian.',
        variant: 'danger',
      });
    } finally {
      setIsSavingSchedule(false);
    }
  };

  const handleDeleteSchedule = (scheduleId: number, namaSesi: string) => {
    cbtDialog.confirm({
      title: 'Hapus Sesi Ujian',
      message: `Apakah Anda yakin ingin menghapus sesi ujian "${namaSesi}" beserta seluruh data peserta terkait?`,
      submessage: 'Seluruh riwayat attempt dan data proctoring sesi ini akan dihapus secara permanen.',
      variant: 'danger',
      confirmText: 'Ya, Hapus Sesi',
      onConfirm: async () => {
        try {
          const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}`, {
            method: 'DELETE',
            credentials: 'include',
          });
          const json = await res.json();
          if (!res.ok) throw new Error(json.error || 'Gagal menghapus sesi ujian.');
          cbtDialog.alert({
            title: 'Sesi Ujian Dihapus',
            message: 'Sesi ujian berhasil dihapus.',
            variant: 'success',
          });
          refetchSchedules();
        } catch (err: unknown) {
          cbtDialog.alert({
            title: 'Gagal Menghapus Sesi',
            message: err instanceof Error ? err.message : 'Gagal menghapus sesi ujian.',
            variant: 'danger',
          });
        }
      },
    });
  };

  // Cepat Buka / Selesaikan Sesi Ujian Langsung dari Kartu
  const handleQuickToggleSessionStatus = (scheduleId: number, currentStatus: string, namaSesi: string) => {
    const newStatus = currentStatus === 'TERJADWAL' ? 'BERLANGSUNG' : 'SELESAI';
    const actionText =
      newStatus === 'BERLANGSUNG'
        ? 'Membuka Sesi Ujian (peserta dapat langsung login)'
        : 'Menyelesaikan / Menutup Sesi Ujian';

    cbtDialog.confirm({
      title: newStatus === 'BERLANGSUNG' ? 'Buka Sesi Ujian' : 'Selesaikan Sesi Ujian',
      message: `Konfirmasi: Apakah Anda yakin ingin ${actionText} untuk "${namaSesi}" sekarang?`,
      variant: newStatus === 'BERLANGSUNG' ? 'primary' : 'warning',
      confirmText: newStatus === 'BERLANGSUNG' ? 'Buka Sesi' : 'Selesaikan Sesi',
      onConfirm: async () => {
        try {
          const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}`, {
            method: 'PUT',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ statusSesi: newStatus }),
          });
          const json = await res.json();
          if (!res.ok) throw new Error(json.error || 'Gagal mengubah status sesi ujian.');
          cbtDialog.alert({
            title: 'Status Diperbarui',
            message: json.message || `Status sesi ujian berhasil diubah menjadi ${newStatus}!`,
            variant: 'success',
          });
          refetchSchedules();
        } catch (err: unknown) {
          cbtDialog.alert({
            title: 'Gagal Mengubah Status',
            message: err instanceof Error ? err.message : 'Gagal mengubah status sesi.',
            variant: 'danger',
          });
        }
      },
    });
  };

  // Reset Akses Peserta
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
      cbtDialog.alert({
        title: 'Data Belum Lengkap',
        message: 'Pilih jadwal sesi dan masukkan NIM / Nomor Peserta / Email.',
        variant: 'warning',
      });
      return;
    }

    setIsResetting(true);
    try {
      const res = await fetch(`${API_URL}/cbt/portal/session/reopen`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          scheduleId: sId,
          nomorPeserta: nomor,
          reason: resetReason().trim() || 'Reset sesi oleh Pengawas / Admin CBT',
        }),
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal me-reset sesi peserta.');
      cbtDialog.alert({
        title: 'Akses Peserta Dibuka',
        message: json.message || 'Akses ujian peserta berhasil dibuka kembali!',
        variant: 'success',
      });
      setShowResetModal(false);
      setResetNomorPeserta('');
      setResetReason('');
      refetchSchedules();
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Gagal Membuka Akses',
        message: err instanceof Error ? err.message : 'Gagal membuka akses ujian peserta.',
        variant: 'danger',
      });
    } finally {
      setIsResetting(false);
    }
  };

  // ==================== CRUD PAKET SOAL ====================
  const handleOpenCreateExamModal = () => {
    setIsEditingExam(false);
    setEditingExamId(null);
    setFormExamKode(`EXAM-${Date.now().toString().slice(-4)}`);
    setFormExamJudul('');
    setFormExamDeskripsi('');
    setFormExamKategori('UTS');
    setFormExamDurasi(90);
    setFormExamPassingGrade(60);
    setFormExamShuffleQuestions(true);
    setFormExamShuffleOptions(true);
    setShowExamModal(true);
  };

  const handleOpenEditExamModal = (exam: CbtExamItem) => {
    setIsEditingExam(true);
    setEditingExamId(exam.id);
    setFormExamKode(exam.kode || exam.kodeUjian || '');
    setFormExamJudul(exam.judul);
    setFormExamDeskripsi(exam.deskripsi || '');
    setFormExamKategori(exam.kategori || exam.contextType || 'UTS');
    setFormExamDurasi(exam.durasiMenit || 90);
    setFormExamPassingGrade(exam.passingGrade ?? 60);
    setFormExamShuffleQuestions(exam.shuffleQuestions ?? true);
    setFormExamShuffleOptions(exam.shuffleOptions ?? true);
    setShowExamModal(true);
  };

  const handleSaveExam = async (e: Event) => {
    e.preventDefault();
    if (!formExamJudul().trim()) {
      cbtDialog.alert({
        title: 'Judul Wajib Diisi',
        message: 'Judul paket soal wajib diisi.',
        variant: 'warning',
      });
      return;
    }

    setIsSavingExam(true);
    try {
      const payload: Record<string, unknown> = {
        kodeUjian: formExamKode().trim(),
        kode: formExamKode().trim(),
        judul: formExamJudul().trim(),
        deskripsi: formExamDeskripsi().trim() || undefined,
        kategori: formExamKategori().trim() || 'UTS',
        contextType: formExamKategori().trim() === 'PMB' ? 'PMB' : 'AKADEMIK',
        durasiMenit: Number(formExamDurasi()) || 90,
        passingGrade: Number(formExamPassingGrade()) || 60,
        shuffleQuestions: formExamShuffleQuestions(),
        shuffleOptions: formExamShuffleOptions(),
      };

      const url = isEditingExam() ? `${API_URL}/cbt/exams/${editingExamId()}` : `${API_URL}/cbt/exams`;
      const method = isEditingExam() ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan paket soal.');

      cbtDialog.alert({
        title: 'Paket Soal Disimpan',
        message: json.message || 'Paket soal berhasil disimpan.',
        variant: 'success',
      });
      setShowExamModal(false);
      refetchExams();
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Gagal Menyimpan Paket',
        message: err instanceof Error ? err.message : 'Gagal menyimpan paket soal.',
        variant: 'danger',
      });
    } finally {
      setIsSavingExam(false);
    }
  };

  const handleDeleteExam = (examId: number, judul: string) => {
    cbtDialog.confirm({
      title: 'Hapus Paket Soal',
      message: `Apakah Anda yakin ingin menghapus paket soal "${judul}"?`,
      submessage: 'Seluruh butir soal, wacana stimulus, dan topik di dalam paket ini akan ikut terhapus.',
      variant: 'danger',
      confirmText: 'Ya, Hapus Paket',
      onConfirm: async () => {
        try {
          const res = await fetch(`${API_URL}/cbt/exams/${examId}`, {
            method: 'DELETE',
            credentials: 'include',
          });
          const json = await res.json();
          if (!res.ok) throw new Error(json.error || 'Gagal menghapus paket soal.');
          cbtDialog.alert({
            title: 'Paket Soal Dihapus',
            message: 'Paket soal berhasil dihapus.',
            variant: 'success',
          });
          refetchExams();
        } catch (err: unknown) {
          cbtDialog.alert({
            title: 'Gagal Menghapus Paket',
            message: err instanceof Error ? err.message : 'Gagal menghapus paket soal.',
            variant: 'danger',
          });
        }
      },
    });
  };

  // ==================== KELOLA BUTIR SOAL ====================
  const fetchExamQuestions = async (examId: number) => {
    setLoadingQuestions(true);
    try {
      const res = await fetch(`${API_URL}/cbt/exams/${examId}/questions`, {
        credentials: 'include',
      });
      const json = await res.json();
      if (res.ok && json.data) {
        // Backend mengembalikan { exam, questions: [...] } atau array langsung
        const rawList = Array.isArray(json.data)
          ? json.data
          : Array.isArray(json.data.questions)
            ? json.data.questions
            : [];

        const normalized: CbtQuestionItem[] = rawList.map((q: SafeAny, idx: number) => {
          const opsiList = Array.isArray(q.opsi)
            ? q.opsi.map((op: SafeAny) => ({
                id: op.id,
                label: op.label || '',
                text: op.teksMarkdown || op.text || '',
                isCorrect: Boolean(op.isCorrect),
              }))
            : [];

          const correctLabels = Array.isArray(q.opsi)
            ? q.opsi
                .filter((o: SafeAny) => o.isCorrect)
                .map((o: SafeAny) => o.label)
                .filter(Boolean)
            : [];
          const kunci =
            q.kunciJawaban ||
            (correctLabels.length > 0 ? correctLabels.join(', ') : null) ||
            (Array.isArray(q.kunciIsianSingkat) ? q.kunciIsianSingkat.join(', ') : null);

          let tipe: 'PILIHAN_GANDA' | 'ESAI' | 'ISIAN_SINGKAT' = 'PILIHAN_GANDA';
          if (q.tipeSoal === 'ESSAY' || q.tipeSoal === 'ESAI') tipe = 'ESAI';
          else if (q.tipeSoal === 'SHORT_ANSWER' || q.tipeSoal === 'ISIAN_SINGKAT') tipe = 'ISIAN_SINGKAT';

          return {
            id: q.id,
            nomorUrut: q.urutan ?? idx + 1,
            tipeSoal: tipe,
            rawTipeSoal: q.tipeSoal,
            pertanyaan: q.pertanyaanMarkdown || q.pertanyaan || '',
            bobot: Number(q.bobot) || 1,
            kunciJawaban: kunci,
            opsi: opsiList,
            rubrikPenskoran: q.pedomanPenskoranMarkdown || q.rubrikPenskoran || null,
            topicId: q.topicId || null,
            topicNama: q.topicNama || null,
            passageId: q.passageId || null,
            passageJudul: q.passageJudul || null,
            passageKonten: q.passageKonten || null,
            scoringMode: q.scoringMode || 'NORMAL',
            shuffleOptionsOverride: q.shuffleOptionsOverride ?? null,
            orderPinned: Boolean(q.orderPinned),
          };
        });

        setExamQuestions(normalized);
      } else {
        setExamQuestions([]);
      }
    } catch {
      setExamQuestions([]);
    } finally {
      setLoadingQuestions(false);
    }
  };

  const fetchTopicsAndPassages = async (examId: number) => {
    try {
      const headers = {};
      const [tRes, pRes] = await Promise.all([
        fetch(`${API_URL}/cbt/exams/${examId}/topics`, { credentials: 'include', headers }),
        fetch(`${API_URL}/cbt/exams/${examId}/passages`, { credentials: 'include', headers }),
      ]);
      if (tRes.ok) {
        const tj = await tRes.json();
        setExamTopics(tj.data || []);
      }
      if (pRes.ok) {
        const pj = await pRes.json();
        setExamPassages(pj.data || []);
      }
    } catch {
      setExamTopics([]);
      setExamPassages([]);
    }
  };

  const fetchExamSections = async (examId: number) => {
    try {
      const res = await fetch(`${API_URL}/cbt/exams/${examId}/sections`, { credentials: 'include' });
      if (!res.ok) throw new Error('Gagal memuat kelompok soal');
      const json = await res.json();
      const data = json.data || {};
      setExamSections(Array.isArray(data.sections) ? data.sections : []);
      setExamSectionsEnabled(Boolean(data.enabled));
      setExamSectionsAllowNavigation(Boolean(data.allowNavigation));
    } catch {
      setExamSections([]);
      setExamSectionsEnabled(false);
      setExamSectionsAllowNavigation(false);
    }
  };

  const handleSaveExamSections = async () => {
    const exam = selectedExamForQuestions();
    if (!exam || isSavingExamSections()) return;
    setIsSavingExamSections(true);
    try {
      const res = await fetch(`${API_URL}/cbt/exams/${exam.id}/sections`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: examSectionsEnabled(),
          allowNavigation: examSectionsEnabled() && examSectionsAllowNavigation(),
          sections: examSections().map((section) => ({
            sectionKey: section.sectionKey,
            durasiMenit: section.durasiMenit,
            urutan: section.urutan,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan kelompok soal');
      const data = json.data || {};
      setExamSections(Array.isArray(data.sections) ? data.sections : []);
      setExamSectionsEnabled(Boolean(data.enabled));
      setExamSectionsAllowNavigation(Boolean(data.allowNavigation));
      cbtDialog.alert({
        title: 'Kelompok Soal Tersimpan',
        message: 'Pengaturan kelompok dan durasi berhasil disimpan.',
        variant: 'success',
      });
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Gagal Menyimpan Kelompok Soal',
        message: err instanceof Error ? err.message : 'Gagal menyimpan kelompok soal',
        variant: 'danger',
      });
    } finally {
      setIsSavingExamSections(false);
    }
  };

  const updateExamSectionDuration = (sectionKey: string, value: string) => {
    const digits = value.replace(/\D/g, '').slice(0, 3);
    const parsed = digits === '' ? null : Math.min(600, Math.max(0, Number(digits)));
    setExamSections((prev) =>
      prev.map((section) => (section.sectionKey === sectionKey ? { ...section, durasiMenit: parsed } : section)),
    );
  };

  const clearExamSectionDuration = (sectionKey: string) => {
    setExamSections((prev) =>
      prev.map((section) => (section.sectionKey === sectionKey ? { ...section, durasiMenit: null } : section)),
    );
  };

  const totalTimedSectionMinutes = () => examSections().reduce((sum, section) => sum + (section.durasiMenit || 0), 0);

  const isSectionTotalInvalid = () => {
    const examDuration = Number(selectedExamForQuestions()?.durasiMenit || 0);
    return examDuration > 0 && totalTimedSectionMinutes() > examDuration;
  };

  const moveExamSection = (sectionKey: string, direction: -1 | 1) => {
    setExamSections((prev) => {
      const index = prev.findIndex((section) => section.sectionKey === sectionKey);
      const targetIndex = index + direction;
      if (index < 0 || targetIndex < 0 || targetIndex >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[targetIndex]] = [next[targetIndex], next[index]];
      return next.map((section, idx) => ({ ...section, urutan: idx + 1 }));
    });
  };

  const handleOpenQuestionsModal = async (exam: CbtExamItem) => {
    setSelectedExamForQuestions(exam);
    setSelectedQuestionIdsForBulk([]);
    setShowQuestionToolsMenu(false);
    setShowQuestionsModal(true);
    await Promise.all([fetchExamQuestions(exam.id), fetchTopicsAndPassages(exam.id), fetchExamSections(exam.id)]);
  };

  const isCurrentQuestionShuffleable = () => {
    if (qTipe() !== 'PILIHAN_GANDA') return false;
    const current = (examQuestions() || []).find((item) => item.id === editingQuestionId());
    return isShuffleableRawQuestionType(current?.rawTipeSoal);
  };

  const hasShuffleableExamQuestions = () =>
    (examQuestions() || []).some((q) => q.tipeSoal === 'PILIHAN_GANDA' && isShuffleableRawQuestionType(q.rawTipeSoal));

  const handleOpenCreateQuestionModal = () => {
    setEditingQuestionId(null);
    setQTipe('PILIHAN_GANDA');
    setQPertanyaan('');
    setQBobot(1.0);
    setQKunci('A');
    setQRubrik('');
    setQScoringMode('NORMAL');
    setQShuffleOverride('INHERIT');
    setQOrderPinned(false);
    setQKunciIsianSingkat('');
    setQTopicId(null);
    setQPassageId(null);
    setQEditorTab('edit');
    setQRubrikEditorTab('edit');
    setIsAddingTopic(false);
    setNewTopicName('');
    setIsAddingPassage(false);
    setNewPassageJudul('');
    setNewPassageKonten('');
    setPassageEditorTab('write');
    setQOpsi([
      { label: 'A', text: '', showPreview: false },
      { label: 'B', text: '', showPreview: false },
      { label: 'C', text: '', showPreview: false },
      { label: 'D', text: '', showPreview: false },
      { label: 'E', text: '', showPreview: false },
    ]);
    setShowUpsertQuestionModal(true);
  };

  const handleOpenEditQuestionModal = (q: CbtQuestionItem) => {
    setEditingQuestionId(q.id);
    setQTipe(q.tipeSoal);
    setQPertanyaan(q.pertanyaan);
    setQBobot(q.bobot);
    setQKunci(q.kunciJawaban || 'A');
    setQRubrik(q.rubrikPenskoran || '');
    setQRubrikEditorTab('edit');
    setQScoringMode(q.scoringMode || 'NORMAL');
    setQShuffleOverride(
      q.shuffleOptionsOverride === true ? 'ON' : q.shuffleOptionsOverride === false ? 'OFF' : 'INHERIT',
    );
    setQOrderPinned(Boolean(q.orderPinned));

    let isianText = '';
    if (Array.isArray(q.kunciIsianSingkat)) {
      isianText = q.kunciIsianSingkat.join('\n');
    } else if (typeof q.kunciIsianSingkat === 'string') {
      isianText = q.kunciIsianSingkat;
    } else {
      isianText = q.kunciJawaban || '';
    }
    setQKunciIsianSingkat(isianText);

    setQTopicId(q.topicId ?? null);
    setQPassageId(q.passageId ?? null);
    setQEditorTab('edit');
    setIsAddingTopic(false);
    setNewTopicName('');
    setIsAddingPassage(false);
    setNewPassageJudul('');
    setNewPassageKonten('');
    setPassageEditorTab('write');

    const currentOps = q.opsi || [];
    if (currentOps.length > 0) {
      setQOpsi(
        currentOps.map((o, idx) => ({
          id: o.id,
          label: o.label || String.fromCharCode(65 + idx),
          text: o.text || '',
          showPreview: false,
        })),
      );
    } else {
      setQOpsi([
        { label: 'A', text: '', showPreview: false },
        { label: 'B', text: '', showPreview: false },
        { label: 'C', text: '', showPreview: false },
        { label: 'D', text: '', showPreview: false },
        { label: 'E', text: '', showPreview: false },
      ]);
    }
    setShowUpsertQuestionModal(true);
  };

  const handleAddOption = () => {
    if (qOpsi().length >= 10) return;
    const nextLabel = String.fromCharCode(65 + qOpsi().length);
    setQOpsi([...qOpsi(), { label: nextLabel, text: '', showPreview: false }]);
  };

  const handleRemoveOption = (targetIdx: number) => {
    if (qOpsi().length <= 2) return;
    const targetLabel = qOpsi()[targetIdx]?.label;
    const remaining = qOpsi().filter((_, idx) => idx !== targetIdx);
    const reindexed = remaining.map((op, idx) => ({
      ...op,
      label: String.fromCharCode(65 + idx),
    }));
    setQOpsi(reindexed);
    if (qKunci() === targetLabel || !reindexed.some((o) => o.label === qKunci())) {
      setQKunci(reindexed[0].label);
    }
  };

  const handleSetPresetOptions = (count: number) => {
    const newOpts: Array<{ label: string; text: string; showPreview?: boolean }> = [];
    for (let i = 0; i < count; i++) {
      const lbl = String.fromCharCode(65 + i);
      const existing = qOpsi().find((o) => o.label === lbl);
      newOpts.push({
        label: lbl,
        text: existing ? existing.text : '',
        showPreview: existing?.showPreview ?? false,
      });
    }
    setQOpsi(newOpts);
    if (!newOpts.some((o) => o.label === qKunci())) {
      setQKunci(newOpts[0].label);
    }
  };

  const handleUploadOptionImage = async (idx: number, file: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      cbtDialog.alert({
        title: 'Format Berkas Tidak Sesuai',
        message: 'Silakan pilih berkas gambar (PNG, JPG, JPEG, WEBP, GIF).',
        variant: 'warning',
      });
      return;
    }

    setIsUploadingOptionImage(idx);
    try {
      const examId = selectedExamForQuestions()?.id;
      if (!examId) throw new Error('Paket soal belum dipilih.');
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch(`${API_URL}/cbt/exams/${examId}/uploads`, {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal mengunggah gambar opsi.');

      const fileUrl = json.fileUrl;
      const current = qOpsi()[idx];
      if (!current) return;
      const currentText = current.text || '';
      const imgMd = `![Pilihan ${current.label}](${fileUrl})`;
      const updated = [...qOpsi()];
      updated[idx] = {
        ...current,
        text: currentText ? `${currentText.trim()}\n${imgMd}` : imgMd,
        showPreview: true,
      };
      setQOpsi(updated);
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Gagal Mengunggah Gambar',
        message: err instanceof Error ? err.message : 'Terjadi kesalahan saat mengunggah gambar.',
        variant: 'danger',
      });
    } finally {
      setIsUploadingOptionImage(null);
    }
  };

  const insertOptionFormatting = (idx: number, prefix: string, suffix = '', placeholder = '') => {
    const current = qOpsi()[idx];
    if (!current) return;
    const currentText = current.text || '';
    const addition = `${prefix}${placeholder}${suffix}`;
    const newText = currentText ? `${currentText} ${addition}` : addition;
    const updated = [...qOpsi()];
    updated[idx] = { ...current, text: newText };
    setQOpsi(updated);
  };

  let qTextareaRef: HTMLTextAreaElement | undefined;
  let qQuestionFileInputRef: HTMLInputElement | undefined;
  const [isUploadingQuestionImage, setIsUploadingQuestionImage] = createSignal(false);

  const handleUploadQuestionImage = async (file: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      cbtDialog.alert({
        title: 'Format Berkas Tidak Sesuai',
        message: 'Silakan pilih berkas gambar (PNG, JPG, JPEG, WEBP, GIF).',
        variant: 'warning',
      });
      return;
    }

    setIsUploadingQuestionImage(true);
    try {
      const examId = selectedExamForQuestions()?.id;
      if (!examId) throw new Error('Paket soal belum dipilih.');
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch(`${API_URL}/cbt/exams/${examId}/uploads`, {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal mengunggah gambar pertanyaan.');

      const fileUrl = json.fileUrl;
      insertFormatting(`\n![Gambar Soal](${fileUrl})\n`);
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Gagal Mengunggah Gambar',
        message: err instanceof Error ? err.message : 'Terjadi kesalahan saat mengunggah gambar.',
        variant: 'danger',
      });
    } finally {
      setIsUploadingQuestionImage(false);
    }
  };
  const insertFormatting = (prefix: string, suffix = '', placeholder = '') => {
    if (!qTextareaRef) {
      setQPertanyaan((prev) => `${prev}${prefix}${placeholder}${suffix}`);
      return;
    }
    const start = qTextareaRef.selectionStart;
    const end = qTextareaRef.selectionEnd;
    const text = qPertanyaan();
    const selectedText = text.substring(start, end) || placeholder;
    const replacement = `${prefix}${selectedText}${suffix}`;
    const newText = text.substring(0, start) + replacement + text.substring(end);
    setQPertanyaan(newText);
    setTimeout(() => {
      if (qTextareaRef) {
        qTextareaRef.focus();
        qTextareaRef.setSelectionRange(start + prefix.length, start + prefix.length + selectedText.length);
      }
    }, 10);
  };

  let qRubrikTextareaRef: HTMLTextAreaElement | undefined;
  const insertRubrikFormatting = (prefix: string, suffix = '', placeholder = '') => {
    if (!qRubrikTextareaRef) {
      setQRubrik((prev) => `${prev}${prefix}${placeholder}${suffix}`);
      return;
    }
    const start = qRubrikTextareaRef.selectionStart;
    const end = qRubrikTextareaRef.selectionEnd;
    const text = qRubrik();
    const selectedText = text.substring(start, end) || placeholder;
    const replacement = `${prefix}${selectedText}${suffix}`;
    const newText = text.substring(0, start) + replacement + text.substring(end);
    setQRubrik(newText);
    setTimeout(() => {
      if (qRubrikTextareaRef) {
        qRubrikTextareaRef.focus();
        qRubrikTextareaRef.setSelectionRange(start + prefix.length, start + prefix.length + selectedText.length);
      }
    }, 10);
  };

  const [passageEditorTab, setPassageEditorTab] = createSignal<'write' | 'split' | 'preview'>('write');
  let passageTextareaRef: HTMLTextAreaElement | undefined;
  const insertPassageFormatting = (prefix: string, suffix = '', placeholder = '') => {
    if (!passageTextareaRef) {
      setNewPassageKonten((prev) => `${prev}${prefix}${placeholder}${suffix}`);
      return;
    }
    const start = passageTextareaRef.selectionStart;
    const end = passageTextareaRef.selectionEnd;
    const text = newPassageKonten();
    const selectedText = text.substring(start, end) || placeholder;
    const replacement = `${prefix}${selectedText}${suffix}`;
    const newText = text.substring(0, start) + replacement + text.substring(end);
    setNewPassageKonten(newText);
    setTimeout(() => {
      if (passageTextareaRef) {
        passageTextareaRef.focus();
        passageTextareaRef.setSelectionRange(start + prefix.length, start + prefix.length + selectedText.length);
      }
    }, 10);
  };

  const handleCreateTopic = async () => {
    const exam = selectedExamForQuestions();
    const name = newTopicName().trim();
    if (!exam || !name) return;
    setIsSavingTopic(true);
    try {
      const res = await fetch(`${API_URL}/cbt/exams/${exam.id}/topics`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ namaTopik: name }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal membuat topik');
      setExamTopics((prev) => [...prev, json.data]);
      setQTopicId(json.data.id);
      setIsAddingTopic(false);
      setNewTopicName('');
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Gagal Membuat Topik',
        message: err instanceof Error ? err.message : 'Gagal membuat topik',
        variant: 'danger',
      });
    } finally {
      setIsSavingTopic(false);
    }
  };

  const handleSaveInlinePassage = async () => {
    const exam = selectedExamForQuestions();
    if (!exam) return;
    if (!newPassageJudul().trim() || !newPassageKonten().trim()) {
      cbtDialog.alert({
        title: 'Data Belum Lengkap',
        message: 'Judul dan isi wacana bacaan wajib diisi.',
        variant: 'warning',
      });
      return;
    }
    setIsSavingPassage(true);
    try {
      const res = await fetch(`${API_URL}/cbt/exams/${exam.id}/passages`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          judul: newPassageJudul().trim(),
          kontenMarkdown: newPassageKonten().trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal membuat wacana');
      setExamPassages((prev) => [json.data, ...prev]);
      setQPassageId(json.data.id);
      setIsAddingPassage(false);
      setNewPassageJudul('');
      setNewPassageKonten('');
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Gagal Membuat Wacana',
        message: err instanceof Error ? err.message : 'Gagal membuat wacana stimulus',
        variant: 'danger',
      });
    } finally {
      setIsSavingPassage(false);
    }
  };

  const handleSaveQuestion = async (e: Event) => {
    e.preventDefault();
    const exam = selectedExamForQuestions();
    if (!exam) return;

    if (!qPertanyaan().trim()) {
      cbtDialog.alert({
        title: 'Pertanyaan Wajib Diisi',
        message: 'Isi pertanyaan wajib diisi.',
        variant: 'warning',
      });
      return;
    }

    if (qTipe() === 'PILIHAN_GANDA') {
      const filledOptions = qOpsi().filter((o) => o.text.trim().length > 0);
      if (filledOptions.length < 2) {
        cbtDialog.alert({
          title: 'Pilihan Jawaban Kurang',
          message: 'Soal pilihan ganda wajib memiliki minimal 2 pilihan jawaban yang terisi.',
          variant: 'warning',
        });
        return;
      }

      const selectedKeyOpt = qOpsi().find((o) => o.label.toUpperCase() === qKunci().trim().toUpperCase());
      if (!selectedKeyOpt || !selectedKeyOpt.text.trim()) {
        cbtDialog.alert({
          title: 'Kunci Jawaban Belum Terisi',
          message: `Pilihan ${qKunci()} ditetapkan sebagai kunci jawaban, namun teks/gambar pilihan tersebut masih kosong.`,
          variant: 'warning',
        });
        return;
      }
    }

    setIsSavingQuestion(true);
    try {
      const shortAnswerKeys =
        qTipe() === 'ISIAN_SINGKAT'
          ? qKunciIsianSingkat()
              .split(/[\n,;]+/)
              .map((s) => s.trim())
              .filter(Boolean)
          : undefined;

      const payload: Record<string, unknown> = {
        tipeSoal: qTipe(),
        pertanyaan: qPertanyaan().trim(),
        pertanyaanMarkdown: qPertanyaan().trim(),
        bobot: Number(qBobot()) || 1,
        scoringMode: qScoringMode(),
        shuffleOptionsOverride:
          isCurrentQuestionShuffleable() && qShuffleOverride() !== 'INHERIT' ? qShuffleOverride() === 'ON' : null,
        orderPinned: qOrderPinned(),
        rubrikPenskoran: qRubrik().trim() || undefined,
        pedomanPenskoranMarkdown: qRubrik().trim() || undefined,
        topicId: qTopicId() || null,
        passageId: qPassageId() || null,
        kunciJawaban:
          qTipe() === 'ESAI' ? undefined : qTipe() === 'ISIAN_SINGKAT' ? shortAnswerKeys?.[0] || '' : qKunci().trim(),
        kunciIsianSingkat: shortAnswerKeys,
        opsi:
          qTipe() === 'PILIHAN_GANDA'
            ? qOpsi()
                .filter((o) => o.text.trim().length > 0)
                .map((o) => ({
                  id: o.id,
                  label: o.label.toUpperCase(),
                  teksMarkdown: o.text.trim(),
                  text: o.text.trim(),
                  isCorrect: qKunci().trim().toUpperCase() === o.label.toUpperCase(),
                }))
            : undefined,
      };

      const url = editingQuestionId()
        ? `${API_URL}/cbt/exams/${exam.id}/questions/${editingQuestionId()}`
        : `${API_URL}/cbt/exams/${exam.id}/questions`;
      const method = editingQuestionId() ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan butir soal.');

      cbtDialog.alert({
        title: 'Butir Soal Disimpan',
        message: 'Butir soal berhasil disimpan.',
        variant: 'success',
      });
      setShowUpsertQuestionModal(false);
      await fetchExamQuestions(exam.id);
      refetchExams();
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Gagal Menyimpan Soal',
        message: err instanceof Error ? err.message : 'Gagal menyimpan butir soal.',
        variant: 'danger',
      });
    } finally {
      setIsSavingQuestion(false);
    }
  };

  const handleDuplicateExam = (exam: CbtExamItem) => {
    cbtDialog.confirm({
      title: 'Duplikasi Paket Soal',
      message: `Duplikasi paket soal "${exam.judul}"?`,
      submessage: 'Paket baru akan dibuat berisi butir-butir soal yang sama dan belum terikat ke sesi ujian manapun.',
      variant: 'primary',
      confirmText: 'Duplikasi Paket',
      onConfirm: async () => {
        setIsDuplicatingExamId(exam.id);
        try {
          const res = await fetch(`${API_URL}/cbt/exams/${exam.id}/duplicate`, {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
            },
          });
          const json = await res.json();
          if (!res.ok) throw new Error(json.error || 'Gagal menduplikasi paket soal.');
          cbtDialog.alert({
            title: 'Paket Berhasil Diduplikasi',
            message: json.message || 'Paket soal berhasil diduplikasi.',
            variant: 'success',
          });
          refetchExams();
        } catch (err: unknown) {
          cbtDialog.alert({
            title: 'Gagal Menduplikasi',
            message: err instanceof Error ? err.message : 'Gagal menduplikasi paket soal.',
            variant: 'danger',
          });
        } finally {
          setIsDuplicatingExamId(null);
        }
      },
    });
  };

  const handleDeleteQuestion = (questionId: number) => {
    const exam = selectedExamForQuestions();
    if (!exam) return;

    cbtDialog.confirm({
      title: 'Hapus Butir Soal',
      message: 'Apakah Anda yakin ingin menghapus butir soal ini dari paket ujian?',
      variant: 'danger',
      confirmText: 'Ya, Hapus Soal',
      onConfirm: async () => {
        try {
          const res = await fetch(`${API_URL}/cbt/exams/${exam.id}/questions/${questionId}`, {
            method: 'DELETE',
            credentials: 'include',
          });
          const json = await res.json();
          if (!res.ok) throw new Error(json.error || 'Gagal menghapus butir soal.');
          setSelectedQuestionIdsForBulk((prev) => prev.filter((id) => id !== questionId));
          await fetchExamQuestions(exam.id);
          refetchExams();
        } catch (err: unknown) {
          cbtDialog.alert({
            title: 'Gagal Menghapus Soal',
            message: err instanceof Error ? err.message : 'Gagal menghapus butir soal.',
            variant: 'danger',
          });
        }
      },
    });
  };

  const handleBulkDeleteQuestions = () => {
    const exam = selectedExamForQuestions();
    const ids = selectedQuestionIdsForBulk();
    if (!exam || ids.length === 0 || exam.isUsed) return;

    const count = ids.length;
    const isAll = count === (examQuestions() || []).length;

    cbtDialog.confirm({
      title: isAll ? `Kosongkan Seluruh ${count} Butir Soal` : `Hapus ${count} Butir Soal Terpilih`,
      message: `Apakah Anda yakin ingin menghapus ${count} butir soal dari paket "${exam.judul}"?`,
      submessage:
        'Butir soal terpilih akan dihapus dari paket ini dan tidak dapat dibatalkan. Paket soal lain hasil duplikasi tidak akan terpengaruh.',
      variant: 'danger',
      confirmText: isAll ? 'Ya, Kosongkan Semua' : `Ya, Hapus ${count} Soal`,
      onConfirm: async () => {
        try {
          const res = await fetch(`${API_URL}/cbt/exams/${exam.id}/questions/bulk-delete`, {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ questionIds: ids }),
          });
          const json = await res.json();
          if (!res.ok) throw new Error(json.error || 'Gagal menghapus butir soal secara massal.');

          setSelectedQuestionIdsForBulk([]);
          await Promise.all([fetchExamQuestions(exam.id), refetchExams()]);

          cbtDialog.alert({
            title: 'Butir Soal Berhasil Dihapus',
            message: json.message || `${count} butir soal berhasil dihapus dari paket.`,
            variant: 'success',
          });
        } catch (err: unknown) {
          cbtDialog.alert({
            title: 'Gagal Menghapus Soal',
            message: err instanceof Error ? err.message : 'Gagal menghapus butir soal massal.',
            variant: 'danger',
          });
          refetchExams();
        }
      },
    });
  };

  const handleOpenImportModalForExam = (bankId?: number | null, tab: 'upload' | 'guide' = 'upload') => {
    setImportBankId(bankId || undefined);
    setImportModalInitialTab(tab);
    setShowImportModal(true);
  };

  const handleOpenBulkWeightModal = () => {
    const list = examQuestions() || [];
    if (list.length === 0) return;

    const map: Record<number, number> = {};
    for (const q of list) {
      map[q.id] = Number(q.bobot) || 1.0;
    }
    setCustomWeightsMap(map);

    if (selectedQuestionIdsForBulk().length > 0) {
      setBulkApplyScope('SELECTED');
    } else {
      setBulkApplyScope('ALL');
    }

    setBulkWeightMode('UNIFORM');
    setBulkUniformWeight(1.0);
    setBulkTargetTotal(100);
    setShowBulkWeightModal(true);
  };

  const handleSaveBulkWeights = async () => {
    const exam = selectedExamForQuestions();
    if (!exam) return;

    const targetIds =
      bulkApplyScope() === 'SELECTED' && selectedQuestionIdsForBulk().length > 0
        ? selectedQuestionIdsForBulk()
        : undefined;

    let payload: Record<string, unknown> = {};

    if (bulkWeightMode() === 'UNIFORM') {
      const w = Number(bulkUniformWeight());
      if (Number.isNaN(w) || w <= 0) {
        cbtDialog.alert({
          title: 'Bobot Tidak Valid',
          message: 'Nilai bobot seragam harus lebih besar dari 0.',
          variant: 'warning',
        });
        return;
      }
      payload = {
        mode: 'UNIFORM',
        bobot: w,
        questionIds: targetIds,
      };
    } else if (bulkWeightMode() === 'DISTRIBUTE_TOTAL') {
      const total = Number(bulkTargetTotal());
      if (Number.isNaN(total) || total <= 0) {
        cbtDialog.alert({
          title: 'Target Skor Tidak Valid',
          message: 'Target total skor harus lebih besar dari 0.',
          variant: 'warning',
        });
        return;
      }
      payload = {
        mode: 'DISTRIBUTE_TOTAL',
        totalTargetScore: total,
        questionIds: targetIds,
      };
    } else if (bulkWeightMode() === 'CUSTOM') {
      const items = Object.entries(customWeightsMap()).map(([qId, val]) => ({
        questionId: Number(qId),
        bobot: Number(val) || 1.0,
      }));
      payload = {
        mode: 'CUSTOM',
        items,
        questionIds: targetIds,
      };
    }

    const executeSave = async () => {
      setIsSavingBulkWeights(true);
      try {
        const res = await fetch(`${API_URL}/cbt/exams/${exam.id}/questions/bulk-weights`, {
          method: 'PUT',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        });

        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Gagal memperbarui bobot soal secara massal.');

        cbtDialog.alert({
          title: 'Bobot Diperbarui',
          message: json.message || 'Bobot butir soal berhasil diperbarui.',
          variant: 'success',
        });
        setShowBulkWeightModal(false);
        await Promise.all([fetchExamQuestions(exam.id), refetchExams()]);
      } catch (err: unknown) {
        cbtDialog.alert({
          title: 'Gagal Memperbarui Bobot',
          message: err instanceof Error ? err.message : 'Gagal memperbarui bobot soal.',
          variant: 'danger',
        });
      } finally {
        setIsSavingBulkWeights(false);
      }
    };

    if (exam.isUsed) {
      cbtDialog.confirm({
        title: 'Paket Sedang Digunakan',
        message:
          'Paket soal ini sedang/sudah digunakan pada sesi ujian. Pembaruan bobot akan menghitung ulang nilai peserta (re-grading) secara otomatis. Lanjutkan?',
        variant: 'warning',
        confirmText: 'Lanjutkan Pembaruan',
        onConfirm: executeSave,
      });
      return;
    }

    await executeSave();
  };

  const handleOpenBulkShuffleModal = () => {
    if ((examQuestions() || []).length === 0) return;
    setBulkShuffleScope(selectedQuestionIdsForBulk().length > 0 ? 'SELECTED' : 'ALL');
    setBulkShuffleMode('INHERIT');
    setShowBulkShuffleModal(true);
  };

  const handleSaveBulkShuffle = async () => {
    const exam = selectedExamForQuestions();
    if (!exam) return;

    const targetIds =
      bulkShuffleScope() === 'SELECTED' && selectedQuestionIdsForBulk().length > 0
        ? selectedQuestionIdsForBulk()
        : undefined;

    const executeSave = async () => {
      setIsSavingBulkShuffle(true);
      try {
        const res = await fetch(`${API_URL}/cbt/exams/${exam.id}/questions/bulk-shuffle-options`, {
          method: 'PUT',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ mode: bulkShuffleMode(), questionIds: targetIds }),
        });

        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Gagal memperbarui pengaturan acak opsi.');

        cbtDialog.alert({
          title: 'Pengaturan Acak Opsi Diperbarui',
          message: json.message || 'Pengaturan acak opsi berhasil diperbarui.',
          variant: 'success',
        });
        setShowBulkShuffleModal(false);
        await Promise.all([fetchExamQuestions(exam.id), refetchExams()]);
      } catch (err: unknown) {
        cbtDialog.alert({
          title: 'Gagal Memperbarui Acak Opsi',
          message: err instanceof Error ? err.message : 'Gagal memperbarui pengaturan acak opsi.',
          variant: 'danger',
        });
      } finally {
        setIsSavingBulkShuffle(false);
      }
    };

    if (exam.isUsed) {
      cbtDialog.confirm({
        title: 'Paket Sedang Digunakan',
        message:
          'Paket soal ini sedang/sudah digunakan pada sesi ujian. Perubahan acak opsi tidak mengubah nilai, tetapi urutan opsi pada attempt yang sedang berjalan dapat berubah saat peserta memuat ulang. Lanjutkan?',
        variant: 'warning',
        confirmText: 'Lanjutkan',
        onConfirm: executeSave,
      });
      return;
    }

    await executeSave();
  };

  const handleOpenBulkPinOrderModal = () => {
    if ((examQuestions() || []).length === 0) return;
    setBulkPinScope(selectedQuestionIdsForBulk().length > 0 ? 'SELECTED' : 'ALL');
    setBulkPinValue(true);
    setShowBulkPinOrderModal(true);
  };

  const handleSaveBulkPinOrder = async () => {
    const exam = selectedExamForQuestions();
    if (!exam) return;

    const targetIds =
      bulkPinScope() === 'SELECTED' && selectedQuestionIdsForBulk().length > 0
        ? selectedQuestionIdsForBulk()
        : undefined;

    setIsSavingBulkPin(true);
    try {
      const res = await fetch(`${API_URL}/cbt/exams/${exam.id}/questions/bulk-order-pinned`, {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ pinned: bulkPinValue(), questionIds: targetIds }),
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memperbarui kunci urutan soal.');

      cbtDialog.alert({
        title: 'Kunci Urutan Diperbarui',
        message: json.message || 'Kunci urutan soal berhasil diperbarui.',
        variant: 'success',
      });
      setShowBulkPinOrderModal(false);
      await Promise.all([fetchExamQuestions(exam.id), refetchExams()]);
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Gagal Memperbarui Kunci Urutan',
        message: err instanceof Error ? err.message : 'Gagal memperbarui kunci urutan soal.',
        variant: 'danger',
      });
    } finally {
      setIsSavingBulkPin(false);
    }
  };

  const selectedQuestionCount = () => selectedQuestionIdsForBulk().length;
  const reorderMaxStart = () => Math.max(1, (examQuestions() || []).length - selectedQuestionCount() + 1);
  const selectedQuestionPositions = () => {
    const set = new Set(selectedQuestionIdsForBulk());
    const positions: number[] = [];
    (examQuestions() || []).forEach((q, idx) => {
      if (set.has(q.id)) positions.push(idx + 1);
    });
    return positions;
  };

  const handleOpenBulkReorderModal = () => {
    const list = examQuestions() || [];
    const selected = selectedQuestionIdsForBulk();
    if (selected.length === 0) {
      cbtDialog.alert({
        title: 'Pilih Butir Soal',
        message: 'Centang minimal satu butir soal terlebih dahulu, lalu gunakan Geser Urutan.',
        variant: 'warning',
      });
      return;
    }
    if (selected.length >= list.length) {
      cbtDialog.alert({
        title: 'Semua Butir Terpilih',
        message: 'Semua butir soal terpilih sehingga urutan tidak akan berubah. Pilih sebagian butir saja.',
        variant: 'warning',
      });
      return;
    }
    const firstPosition = Math.min(...selectedQuestionPositions());
    setBulkReorderTarget(Number.isFinite(firstPosition) ? firstPosition : 1);
    setShowBulkReorderModal(true);
  };

  const handleSaveBulkReorder = async () => {
    const exam = selectedExamForQuestions();
    if (!exam) return;

    const target = Math.min(Math.max(Number(bulkReorderTarget()) || 1, 1), reorderMaxStart());
    setIsSavingBulkReorder(true);
    try {
      const res = await fetch(`${API_URL}/cbt/exams/${exam.id}/questions/bulk-reorder`, {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ questionIds: selectedQuestionIdsForBulk(), targetPosition: target }),
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menggeser urutan butir soal.');

      cbtDialog.alert({
        title: 'Urutan Diperbarui',
        message: json.message || 'Urutan butir soal berhasil diperbarui.',
        variant: 'success',
      });
      setShowBulkReorderModal(false);
      await Promise.all([fetchExamQuestions(exam.id), refetchExams()]);
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Gagal Menggeser Urutan',
        message: err instanceof Error ? err.message : 'Gagal menggeser urutan butir soal.',
        variant: 'danger',
      });
    } finally {
      setIsSavingBulkReorder(false);
    }
  };

  const handleOpenExamPreview = async (exam: CbtExamItem) => {
    setPreviewExam(exam);
    setPreviewActiveIndex(0);
    setPreviewAnswers({});
    setPreviewFlagged({});
    setPreviewShuffled(false);
    setShowPreviewPalette(true);
    setShowExamPreviewModal(true);

    if (selectedExamForQuestions()?.id === exam.id && (examQuestions() || []).length > 0) {
      const consolidated = consolidateItemsByGroup(examQuestions(), (q) => resolveQuestionGroupMeta(q).key);
      setPreviewBaseQuestions(consolidated);
      setPreviewQuestions(consolidated);
      return;
    }

    setLoadingPreviewQuestions(true);
    try {
      const res = await fetch(`${API_URL}/cbt/exams/${exam.id}/questions`, {
        credentials: 'include',
      });
      const json = await res.json();
      if (res.ok && json.data) {
        const rawList = Array.isArray(json.data)
          ? json.data
          : Array.isArray(json.data.questions)
            ? json.data.questions
            : [];
        const normalized: CbtQuestionItem[] = rawList.map((q: SafeAny, idx: number) => {
          const opsiList = Array.isArray(q.opsi)
            ? q.opsi.map((op: SafeAny) => ({
                id: op.id,
                label: op.label || '',
                text: op.teksMarkdown || op.text || '',
                isCorrect: Boolean(op.isCorrect),
              }))
            : [];
          const correctLabels = Array.isArray(q.opsi)
            ? q.opsi
                .filter((o: SafeAny) => o.isCorrect)
                .map((o: SafeAny) => o.label)
                .filter(Boolean)
            : [];
          const kunci =
            q.kunciJawaban ||
            (correctLabels.length > 0 ? correctLabels.join(', ') : null) ||
            (Array.isArray(q.kunciIsianSingkat) ? q.kunciIsianSingkat.join(', ') : null);

          let tipe: 'PILIHAN_GANDA' | 'ESAI' | 'ISIAN_SINGKAT' = 'PILIHAN_GANDA';
          if (q.tipeSoal === 'ESSAY' || q.tipeSoal === 'ESAI') tipe = 'ESAI';
          else if (q.tipeSoal === 'SHORT_ANSWER' || q.tipeSoal === 'ISIAN_SINGKAT') tipe = 'ISIAN_SINGKAT';

          return {
            id: q.id,
            nomorUrut: q.urutan ?? idx + 1,
            tipeSoal: tipe,
            rawTipeSoal: q.tipeSoal,
            pertanyaan: q.pertanyaanMarkdown || q.pertanyaan || '',
            bobot: Number(q.bobot) || 1,
            kunciJawaban: kunci,
            opsi: opsiList,
            rubrikPenskoran: q.pedomanPenskoranMarkdown || q.rubrikPenskoran || null,
            topicId: q.topicId || null,
            topicNama: q.topicNama || null,
            passageId: q.passageId || null,
            passageJudul: q.passageJudul || null,
            passageKonten: q.passageKonten || null,
            scoringMode: q.scoringMode || 'NORMAL',
            shuffleOptionsOverride: q.shuffleOptionsOverride ?? null,
            orderPinned: Boolean(q.orderPinned),
            kunciIsianSingkat: q.kunciIsianSingkat,
          };
        });
        const consolidated = consolidateItemsByGroup(normalized, (q) => resolveQuestionGroupMeta(q).key);
        setPreviewBaseQuestions(consolidated);
        setPreviewQuestions(consolidated);
      }
    } catch (err: unknown) {
      console.error('Error fetching questions for preview:', err);
    } finally {
      setLoadingPreviewQuestions(false);
    }
  };

  return (
    <MainLayout>
      <div class="space-y-6 pb-12">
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
              Kelola sesi ujian daring, buat paket soal, koreksi lembar esai, dan sinkronkan nilai ke kelas SIMAK.
            </p>
            <div class="flex items-center gap-2 mt-2">
              <Show
                when={isAdmin()}
                fallback={
                  <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    <span>👨‍🏫</span> Mode Dosen: Menampilkan paket soal & sesi ujian mandiri Anda
                  </span>
                }
              >
                <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                  <span>🛡️</span> Mode Administrator: Akses penuh seluruh paket soal & jadwal ujian dari seluruh pengampu
                </span>
              </Show>
            </div>
          </div>

          <div class="flex items-center gap-2.5 flex-wrap">
            <Button
              variant="secondary"
              class="rounded-full text-caption flex items-center gap-1.5 border-action/30 text-action hover:bg-action/5"
              onClick={() => handleOpenResetModal()}
            >
              🔓 Buka Akses Peserta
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

        {/* Tab Navigation: Sesi Ujian vs Paket Soal */}
        <div class="flex items-center gap-3 border-b border-secondary-200 dark:border-secondary-800">
          <button
            type="button"
            onClick={() => setActiveTab('schedules')}
            class={`pb-3 px-2 text-sm font-bold border-b-2 transition-all flex items-center gap-2 ${
              activeTab() === 'schedules'
                ? 'border-action text-action'
                : 'border-transparent text-secondary-500 hover:text-secondary-800 dark:hover:text-secondary-200'
            }`}
          >
            <span>📅 Jadwal & Sesi Ujian</span>
            <span class="px-2 py-0.5 rounded-full text-xs bg-action/10 text-action">{schedules()?.length || 0}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('exams')}
            class={`pb-3 px-2 text-sm font-bold border-b-2 transition-all flex items-center gap-2 ${
              activeTab() === 'exams'
                ? 'border-action text-action'
                : 'border-transparent text-secondary-500 hover:text-secondary-800 dark:hover:text-secondary-200'
            }`}
          >
            <span>📚 Paket & Bank Soal</span>
            <span class="px-2 py-0.5 rounded-full text-xs bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300">
              {exams()?.length || 0}
            </span>
          </button>
        </div>

        {/* ======================================================== */}
        {/* TAB 1: DAFTAR SESI UJIAN CBT                             */}
        {/* ======================================================== */}
        <Show when={activeTab() === 'schedules'}>
          <div class="bg-pearl dark:bg-secondary-900 rounded-3xl border border-secondary-200/80 dark:border-secondary-800 shadow-sm">
            <div class="p-5 border-b border-secondary-100 dark:border-secondary-800 flex items-center justify-between flex-wrap gap-3 rounded-t-3xl">
              <div>
                <h3 class="text-subheadline font-bold text-secondary-900 dark:text-secondary-100">
                  Daftar Sesi Ujian CBT
                </h3>
                <p class="text-xs text-secondary-500">Jadwal pelaksanaan ujian aktif dan riwayat sesi.</p>
              </div>
              <div class="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  class="rounded-full text-caption"
                  onClick={() => refetchSchedules()}
                >
                  🔄 Segarkan
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  class="rounded-full text-caption font-semibold bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200"
                  onClick={() => setShowPasscodeModal(true)}
                  title="Gunakan passcode untuk mengakses portal pengawas sesi ujian"
                >
                  <span>🔑</span>
                  <span>Akses Pengawas</span>
                </Button>
                <Button
                  onClick={handleOpenCreateScheduleModal}
                  class="rounded-full text-caption font-semibold bg-action text-white hover:bg-action-focus flex items-center gap-1.5 px-4 shadow-sm"
                >
                  <span>+</span>
                  <span>Buat Sesi Ujian Baru</span>
                </Button>
              </div>
            </div>

            <Show when={schedulesLoadError()}>
              <div class="mx-5 mt-4 p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200">
                <div class="flex items-start gap-3">
                  <span class="text-lg leading-none" aria-hidden="true">
                    ⚠️
                  </span>
                  <div class="flex-1 min-w-0">
                    <p class="text-sm font-bold">Daftar sesi CBT tidak dapat dimuat</p>
                    <p class="text-xs mt-1 break-words">{schedulesLoadError()}</p>
                    <p class="text-xs mt-1 text-rose-600 dark:text-rose-300">
                      Jika ini terjadi hanya di profil browser ini (bukan mode private), kemungkinan ada token sesi lama
                      yang membayangi login Anda.
                    </p>
                  </div>
                </div>
                <div class="flex flex-wrap items-center gap-2 mt-3 pl-8">
                  <Button
                    size="sm"
                    variant="secondary"
                    class="rounded-full text-caption"
                    onClick={() => refetchSchedules()}
                  >
                    Muat Ulang
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    class="rounded-full text-caption"
                    onClick={handleClearLegacyCbtSession}
                  >
                    Bersihkan Sesi Lama
                  </Button>
                </div>
              </div>
            </Show>

            {/* Filter & Search Bar Sesi */}
            <div class="px-5 py-3.5 border-b border-secondary-100 dark:border-secondary-800 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-secondary-50/50 dark:bg-secondary-800/20">
              {/* Search Box */}
              <div class="relative flex-1 min-w-[240px] max-w-lg">
                <span class="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-secondary-400 text-xs">
                  🔍
                </span>
                <input
                  type="text"
                  placeholder="Cari nama sesi, paket soal, ruangan, token, dosen/pengawas..."
                  value={scheduleSearch()}
                  onInput={(e) => {
                    setScheduleSearch(e.currentTarget.value);
                    setSchedulePage(1);
                  }}
                  class="w-full pl-8 pr-7 py-1.5 rounded-full text-xs bg-white dark:bg-secondary-800 border border-secondary-200 dark:border-secondary-700 text-secondary-900 dark:text-secondary-100 placeholder:text-secondary-400 focus:outline-none focus:ring-2 focus:ring-action"
                />
                <Show when={scheduleSearch()}>
                  <button
                    type="button"
                    onClick={() => {
                      setScheduleSearch('');
                      setSchedulePage(1);
                    }}
                    class="absolute inset-y-0 right-0 pr-2.5 flex items-center text-xs text-secondary-400 hover:text-secondary-600"
                    title="Hapus pencarian"
                  >
                    ✕
                  </button>
                </Show>
              </div>

              {/* Status & Role Filters */}
              <div class="flex items-center gap-2 flex-wrap text-xs">
                {/* Status Sesi Dropdown */}
                <select
                  value={scheduleStatusFilter()}
                  onChange={(e) => {
                    setScheduleStatusFilter(e.currentTarget.value as 'ALL' | 'BERLANGSUNG' | 'AKAN_DATANG' | 'SELESAI');
                    setSchedulePage(1);
                  }}
                  class="px-3 py-1 rounded-full text-xs font-medium border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-700 dark:text-secondary-300 focus:outline-none focus:ring-2 focus:ring-action"
                >
                  <option value="ALL">Semua Waktu / Status</option>
                  <option value="BERLANGSUNG">🟢 Sedang Berlangsung</option>
                  <option value="AKAN_DATANG">⏳ Akan Datang</option>
                  <option value="SELESAI">🏁 Telah Selesai</option>
                </select>

                {/* Filter Hari Ini */}
                <button
                  type="button"
                  onClick={() => {
                    setScheduleTodayOnly((prev) => !prev);
                    setSchedulePage(1);
                  }}
                  aria-pressed={scheduleTodayOnly()}
                  title="Tampilkan hanya sesi ujian yang dijadwalkan hari ini (WITA)"
                  class={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border transition active:scale-95 ${
                    scheduleTodayOnly()
                      ? 'bg-action text-white border-action shadow-xs'
                      : 'bg-white dark:bg-secondary-800 text-secondary-700 dark:text-secondary-300 border-secondary-200 dark:border-secondary-700 hover:bg-secondary-100 dark:hover:bg-secondary-700'
                  }`}
                >
                  <span aria-hidden="true">📆</span>
                  <span>Hari Ini</span>
                  <span
                    class={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      scheduleTodayOnly()
                        ? 'bg-white/20 text-white'
                        : 'bg-secondary-100 dark:bg-secondary-700 text-secondary-600 dark:text-secondary-300'
                    }`}
                  >
                    {todayScheduleCount()}
                  </span>
                </button>

                {/* Urutkan Sesi */}
                <select
                  value={scheduleSort()}
                  onChange={(e) => {
                    setScheduleSort(
                      e.currentTarget.value as
                        | 'date_desc_time_asc'
                        | 'date_desc_time_desc'
                        | 'date_asc_time_asc'
                        | 'date_asc_time_desc',
                    );
                    setSchedulePage(1);
                  }}
                  aria-label="Urutkan sesi ujian"
                  title="Urutkan sesi ujian berdasarkan tanggal dan waktu mulai"
                  class="px-3 py-1 rounded-full text-xs font-medium border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-700 dark:text-secondary-300 focus:outline-none focus:ring-2 focus:ring-action"
                >
                  <optgroup label="Tanggal terbaru dulu">
                    <option value="date_desc_time_asc">Jam terawal → terakhir (default)</option>
                    <option value="date_desc_time_desc">Jam terakhir → terawal</option>
                  </optgroup>
                  <optgroup label="Tanggal terlama dulu">
                    <option value="date_asc_time_asc">Jam terawal → terakhir</option>
                    <option value="date_asc_time_desc">Jam terakhir → terawal</option>
                  </optgroup>
                </select>

                {/* Role Filter Pills */}
                <div class="flex items-center gap-1 bg-white dark:bg-secondary-800 p-0.5 rounded-full border border-secondary-200 dark:border-secondary-700">
                  <button
                    type="button"
                    onClick={() => {
                      setScheduleFilter('ALL');
                      setSchedulePage(1);
                    }}
                    class={`px-2.5 py-1 rounded-full text-xs font-semibold transition ${
                      scheduleFilter() === 'ALL'
                        ? 'bg-action text-white shadow-xs'
                        : 'text-secondary-600 dark:text-secondary-400 hover:text-secondary-900'
                    }`}
                  >
                    Semua ({schedules()?.length || 0})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setScheduleFilter('MINE');
                      setSchedulePage(1);
                    }}
                    class={`px-2.5 py-1 rounded-full text-xs font-semibold transition ${
                      scheduleFilter() === 'MINE'
                        ? 'bg-action text-white shadow-xs'
                        : 'text-secondary-600 dark:text-secondary-400 hover:text-secondary-900'
                    }`}
                  >
                    Milik Saya ({schedules()?.filter((s) => s.accessRole === 'OWNER').length || 0})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setScheduleFilter('PROCTOR');
                      setSchedulePage(1);
                    }}
                    class={`px-2.5 py-1 rounded-full text-xs font-semibold transition ${
                      scheduleFilter() === 'PROCTOR'
                        ? 'bg-purple-600 text-white shadow-xs'
                        : 'text-secondary-600 dark:text-secondary-400 hover:text-secondary-900'
                    }`}
                  >
                    👮 Mengawas ({schedules()?.filter((s) => s.accessRole === 'PROCTOR').length || 0})
                  </button>
                </div>
              </div>
            </div>

            <Show
              when={!schedules.loading}
              fallback={
                <div class="p-12 text-center text-secondary-400 text-caption rounded-b-3xl">
                  Memuat jadwal sesi ujian CBT...
                </div>
              }
            >
              <Show
                when={(schedules() || []).length > 0}
                fallback={
                  <div class="p-12 text-center text-secondary-400 text-caption space-y-2 rounded-b-3xl">
                    <p>Belum ada sesi jadwal ujian CBT yang dibuat.</p>
                    <Button onClick={handleOpenCreateScheduleModal} class="rounded-full text-xs">
                      + Buat Sesi Pertama Sekarang
                    </Button>
                  </div>
                }
              >
                <Show
                  when={filteredSchedules().length > 0}
                  fallback={
                    <div class="p-12 text-center text-secondary-400 text-caption space-y-2 rounded-b-3xl">
                      <p>
                        <Show
                          when={scheduleTodayOnly()}
                          fallback="Tidak ada sesi ujian yang cocok dengan filter atau kata kunci pencarian."
                        >
                          Tidak ada sesi ujian yang dijadwalkan hari ini.
                        </Show>
                      </p>
                      <div class="flex items-center justify-center gap-2 flex-wrap">
                        <Show when={scheduleTodayOnly()}>
                          <button
                            type="button"
                            onClick={() => {
                              setScheduleTodayOnly(false);
                              setSchedulePage(1);
                            }}
                            class="px-3 py-1 rounded-full text-xs font-semibold bg-action text-white hover:bg-action-focus transition"
                          >
                            Tampilkan Semua Sesi
                          </button>
                        </Show>
                        <button
                          type="button"
                          onClick={() => {
                            setScheduleSearch('');
                            setScheduleFilter('ALL');
                            setScheduleStatusFilter('ALL');
                            setScheduleTodayOnly(false);
                            setScheduleSort('date_desc_time_asc');
                            setSchedulePage(1);
                          }}
                          class="px-3 py-1 rounded-full text-xs font-semibold text-action hover:underline"
                        >
                          Reset Filter & Pencarian
                        </button>
                      </div>
                    </div>
                  }
                >
                  <div class="divide-y divide-secondary-100 dark:divide-secondary-800">
                    <For each={groupedPaginatedSchedules()}>
                      {(group) => (
                        <section>
                          <h4 class="flex items-center justify-between gap-2 px-4 sm:px-5 pt-3.5 pb-1.5 text-[11px] font-bold uppercase tracking-wider text-secondary-500 dark:text-secondary-400 bg-secondary-50/70 dark:bg-secondary-800/30">
                            <span>{group.label}</span>
                            <span class="font-medium normal-case tracking-normal text-secondary-400">
                              {group.items.length} sesi
                            </span>
                          </h4>
                          <div class="divide-y divide-secondary-100 dark:divide-secondary-800">
                            <For each={group.items}>
                              {(item) => {
                                const schedInfo = formatScheduleDateTime(
                                  item.waktuMulai,
                                  item.waktuSelesai,
                                  item.statusSesi,
                                );
                                const clock = formatScheduleTime(item.waktuMulai, item.waktuSelesai);
                                return (
                                  <div class="px-4 sm:px-5 py-3 sm:py-3.5 hover:bg-secondary-50/60 dark:hover:bg-secondary-800/30 transition flex flex-col xl:flex-row xl:items-center gap-3 xl:gap-5 last:rounded-b-3xl">
                                    <A
                                      href={
                                        item.accessRole === 'GRADER'
                                          ? `/cbt/grading/${item.id}`
                                          : `/cbt/proctor/${item.id}`
                                      }
                                      class="flex items-start gap-3 flex-1 min-w-0 group cursor-pointer"
                                      title={
                                        item.accessRole === 'GRADER'
                                          ? 'Klik untuk membuka Rekapitulasi Nilai & Koreksi Esai'
                                          : 'Klik untuk membuka Ruang Pengawas Ujian CBT'
                                      }
                                    >
                                      <div class="w-[70px] shrink-0 pt-0.5">
                                        <div class="text-sm font-bold text-secondary-900 dark:text-secondary-100 tabular-nums leading-tight">
                                          {clock.start}
                                        </div>
                                        <div class="text-[10px] text-secondary-500 dark:text-secondary-400 tabular-nums leading-tight">
                                          {clock.end}
                                        </div>
                                      </div>
                                      <div class="min-w-0 flex-1 space-y-1">
                                        <div class="flex items-center gap-2 flex-wrap">
                                          <span
                                            class={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                              schedInfo.statusType === 'ongoing'
                                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                                                : schedInfo.statusType === 'finished'
                                                  ? 'bg-secondary-100 text-secondary-500 border-secondary-200 dark:bg-secondary-800 dark:text-secondary-400 dark:border-secondary-700'
                                                  : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                                            }`}
                                          >
                                            <Show when={schedInfo.statusType === 'ongoing'}>
                                              <span
                                                class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"
                                                aria-hidden="true"
                                              />
                                            </Show>
                                            {schedInfo.statusLabel}
                                          </span>
                                          <Show when={item.proctorSettings?.sessionType === 'REMEDIAL'}>
                                            <span class="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 text-[10px] font-bold border border-emerald-200">
                                              📈 Remedial
                                            </span>
                                          </Show>
                                          <Show when={item.proctorSettings?.sessionType === 'SUSULAN'}>
                                            <span class="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 text-[10px] font-bold border border-blue-200">
                                              🔄 Susulan
                                            </span>
                                          </Show>
                                          <Show when={item.proctorSettings?.isAssignmentMode}>
                                            <span class="px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 text-[10px] font-semibold border border-amber-200">
                                              📋 Penugasan
                                            </span>
                                          </Show>
                                          <Show when={item.accessRole === 'PROCTOR'}>
                                            <span class="px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300 text-[10px] font-bold border border-purple-200">
                                              👮 Mengawas
                                            </span>
                                          </Show>
                                          <Show when={item.accessRole === 'GRADER'}>
                                            <span class="px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 dark:bg-teal-950/40 dark:text-teal-300 text-[10px] font-bold border border-teal-200">
                                              📝 Pemeriksa Esai
                                            </span>
                                          </Show>
                                        </div>
                                        <h3 class="text-body font-semibold text-secondary-900 dark:text-secondary-100 group-hover:text-action dark:group-hover:text-action-light transition-colors truncate">
                                          {item.namaSesi}
                                        </h3>
                                        <p class="text-caption text-secondary-500 dark:text-secondary-400 truncate">
                                          <span class="font-mono text-[11px]">[{item.examKode}]</span>
                                          <span aria-hidden="true"> · </span>
                                          <span>{item.ruangan || 'Online / Lab CBT'}</span>
                                          <span aria-hidden="true"> · </span>
                                          <span>{item.totalPeserta} peserta</span>
                                        </p>
                                        <Show when={(item.packages || []).length > 0}>
                                          <div class="flex flex-wrap gap-1 pt-0.5">
                                            <For each={item.packages || []}>
                                              {(pkg) => (
                                                <span
                                                  class="inline-flex items-center gap-1 max-w-full px-2 py-0.5 rounded-full bg-action/10 text-action dark:bg-action/20 dark:text-action-light text-[10px] font-semibold border border-action/20"
                                                  title={`${pkg.examKode ? `[${pkg.examKode}] ` : ''}${pkg.examJudul || ''} · ${pkg.jumlahPeserta} peserta`}
                                                >
                                                  <span class="whitespace-nowrap">Paket {pkg.label}</span>
                                                  <span class="text-secondary-500 dark:text-secondary-400 font-normal">
                                                    · {pkg.jumlahPeserta}
                                                  </span>
                                                </span>
                                              )}
                                            </For>
                                          </div>
                                        </Show>
                                        <div class="flex flex-col gap-0.5 pt-0.5 text-[11px] text-secondary-500 dark:text-secondary-400">
                                          <span
                                            class="inline-flex items-center gap-1.5 min-w-0"
                                            title={`Pengawas: ${scheduleProctorLabel(item)}`}
                                          >
                                            <span aria-hidden="true">👮</span>
                                            <span class="font-semibold shrink-0">Pengawas:</span>
                                            <span
                                              class={`truncate ${
                                                (item.proctors || []).length === 0 ? 'italic opacity-70' : ''
                                              }`}
                                            >
                                              {scheduleProctorLabel(item)}
                                            </span>
                                          </span>
                                          <span
                                            class="inline-flex items-center gap-1.5 min-w-0"
                                            title={`Pemeriksa Esai: ${scheduleEssayGraderLabel(item)}`}
                                          >
                                            <span aria-hidden="true">📝</span>
                                            <span class="font-semibold shrink-0">Pemeriksa Esai:</span>
                                            <span
                                              class={`truncate ${
                                                (item.essayGraders || []).length === 0 ? 'italic opacity-70' : ''
                                              }`}
                                            >
                                              {scheduleEssayGraderLabel(item)}
                                            </span>
                                          </span>
                                        </div>
                                      </div>
                                    </A>
                                    {/* Token Ruang & Action Buttons */}
                                    <div class="flex items-center gap-2 flex-wrap xl:flex-nowrap shrink-0 pt-2 xl:pt-0 border-t border-secondary-100 dark:border-secondary-800/60 xl:border-t-0">
                                      <div class="flex items-center gap-2 bg-secondary-100 dark:bg-secondary-800 px-3 py-1.5 rounded-2xl border border-secondary-200 dark:border-secondary-700">
                                        <span class="hidden xl:inline text-[11px] font-medium text-secondary-500 uppercase tracking-wider">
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

                                      {/* Tombol Utama (Quick Action — icon-only below xl, full label on xl+) */}
                                      <A
                                        href={`/cbt/grading/${item.id}`}
                                        aria-label="Buka Rekapitulasi Nilai & KHS"
                                        class="inline-flex items-center justify-center gap-1.5 h-9 min-w-9 px-2.5 xl:px-3.5 rounded-full bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 text-caption font-semibold transition active:scale-95 shadow-2xs"
                                        title="Buka Rekapitulasi Nilai & Penilaian KHS"
                                      >
                                        <span aria-hidden="true">📝</span>
                                        <span class="hidden xl:inline">Nilai & KHS</span>
                                      </A>

                                      {/* Dropdown Menu Button: Opsi Sesi */}
                                      <Show when={item.accessRole !== 'PROCTOR' && item.accessRole !== 'GRADER'}>
                                        <div class="relative">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setOpenSessionDropdownId(
                                                openSessionDropdownId() === item.id ? null : item.id,
                                              )
                                            }
                                            aria-label="Opsi Pengelolaan Sesi Ujian"
                                            class={`inline-flex items-center justify-center gap-1.5 h-9 min-w-9 px-2.5 xl:px-3.5 rounded-full text-caption font-semibold transition active:scale-95 border ${
                                              openSessionDropdownId() === item.id
                                                ? 'bg-secondary-200 dark:bg-secondary-700 text-secondary-900 dark:text-white border-secondary-300 dark:border-secondary-600 shadow-sm'
                                                : 'bg-secondary-100 hover:bg-secondary-200 text-secondary-700 dark:bg-secondary-800 dark:hover:bg-secondary-700 dark:text-secondary-200 border-secondary-200/80 dark:border-secondary-700'
                                            }`}
                                            title="Opsi Pengelolaan Sesi Ujian"
                                          >
                                            <span aria-hidden="true">⚙️</span>
                                            <span class="hidden xl:inline">Opsi Sesi</span>
                                            <span class="hidden xl:inline text-[10px] opacity-70">▼</span>
                                          </button>

                                          <Show when={openSessionDropdownId() === item.id}>
                                            {/* Transparent Backdrop to close when clicking outside */}
                                            <div
                                              class="fixed inset-0 z-40"
                                              onClick={() => setOpenSessionDropdownId(null)}
                                            />
                                            <div
                                              class="absolute right-0 top-full mt-1.5 w-60 rounded-2xl bg-pearl dark:bg-secondary-900 border border-secondary-200 dark:border-secondary-700 shadow-2xl py-1.5 z-50 animate-fade-in text-caption divide-y divide-secondary-100 dark:divide-secondary-800"
                                              onClick={() => setOpenSessionDropdownId(null)}
                                            >
                                              {/* Quick Toggle Status Sesi di dalam Dropdown */}
                                              <div class="py-1">
                                                <Show when={item.statusSesi === 'TERJADWAL'}>
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      handleQuickToggleSessionStatus(
                                                        item.id,
                                                        item.statusSesi,
                                                        item.namaSesi,
                                                      )
                                                    }
                                                    class="w-full text-left px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 flex items-center gap-2 font-bold transition"
                                                    title="Buka akses ujian langsung untuk peserta sekarang juga"
                                                  >
                                                    <span>🚀</span>
                                                    <span>Buka Sesi Ujian</span>
                                                  </button>
                                                </Show>
                                                <Show when={item.statusSesi === 'BERLANGSUNG'}>
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      handleQuickToggleSessionStatus(
                                                        item.id,
                                                        item.statusSesi,
                                                        item.namaSesi,
                                                      )
                                                    }
                                                    class="w-full text-left px-3.5 py-2 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/40 text-rose-700 dark:text-rose-300 flex items-center gap-2 font-bold transition"
                                                    title="Selesaikan & tutup sesi ujian ini"
                                                  >
                                                    <span>🏁</span>
                                                    <span>Selesaikan Sesi</span>
                                                  </button>
                                                </Show>
                                              </div>

                                              <div class="py-1">
                                                <Show when={item.accessRole !== 'GRADER'}>
                                                  <A
                                                    href={`/cbt/proctor/${item.id}`}
                                                    class="w-full text-left px-3.5 py-2 hover:bg-blue-50 dark:hover:bg-blue-950/40 text-blue-700 dark:text-blue-300 flex items-center gap-2 font-medium"
                                                    title="Buka Ruang Pengawas & Pemantauan Real-time"
                                                  >
                                                    <span aria-hidden="true">📡</span>
                                                    <span>Buka Ruang Pengawas</span>
                                                  </A>
                                                </Show>
                                                <button
                                                  type="button"
                                                  onClick={() => handleOpenProctorModal(item)}
                                                  class="w-full text-left px-3.5 py-2 hover:bg-secondary-100 dark:hover:bg-secondary-800 text-secondary-800 dark:text-secondary-200 flex items-center justify-between font-medium"
                                                >
                                                  <span class="flex items-center gap-2">
                                                    <span>👮</span>
                                                    <span>Kelola Pengawas</span>
                                                  </span>
                                                  <span class="text-[11px] px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 font-bold">
                                                    {(item.proctors || []).length}
                                                  </span>
                                                </button>
                                                <Show when={isAdmin()}>
                                                  <button
                                                    type="button"
                                                    onClick={() => handleOpenEssayGradersModal(item)}
                                                    class="w-full text-left px-3.5 py-2 hover:bg-teal-50 dark:hover:bg-teal-950/40 text-teal-700 dark:text-teal-300 flex items-center gap-2 font-medium"
                                                    title="Tugaskan dosen lain untuk memeriksa jawaban esai sesi ini"
                                                  >
                                                    <span>📝</span>
                                                    <span>Pemeriksa Esai</span>
                                                  </button>
                                                </Show>
                                                <button
                                                  type="button"
                                                  onClick={() => handleOpenFollowUpModal(item, 'SUSULAN')}
                                                  class="w-full text-left px-3.5 py-2 hover:bg-secondary-100 dark:hover:bg-secondary-800 text-secondary-800 dark:text-secondary-200 flex items-center gap-2 font-medium"
                                                >
                                                  <span>🔄</span>
                                                  <span>Buat Sesi Susulan</span>
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => handleOpenFollowUpModal(item, 'REMEDIAL')}
                                                  class="w-full text-left px-3.5 py-2 hover:bg-secondary-100 dark:hover:bg-secondary-800 text-secondary-800 dark:text-secondary-200 flex items-center gap-2 font-medium"
                                                >
                                                  <span>📈</span>
                                                  <span>Buat Sesi Remedial</span>
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => handleOpenEditScheduleModal(item, 'general')}
                                                  class="w-full text-left px-3.5 py-2 hover:bg-secondary-100 dark:hover:bg-secondary-800 text-secondary-800 dark:text-secondary-200 flex items-center gap-2 font-medium"
                                                >
                                                  <span>✏️</span>
                                                  <span>Edit Pengaturan Sesi</span>
                                                </button>
                                              </div>

                                              <div class="py-1">
                                                <button
                                                  type="button"
                                                  onClick={() => handleGeneratePinsForSchedule(item.id, item.namaSesi)}
                                                  class="w-full text-left px-3.5 py-2 hover:bg-purple-50 dark:hover:bg-purple-950/40 text-purple-700 dark:text-purple-300 flex items-center gap-2 font-medium"
                                                  title="Generate PIN acak otomatis untuk peserta non-SIMAK yang belum punya PIN"
                                                >
                                                  <span>🔑</span>
                                                  <span>Generate PIN Non-SIMAK</span>
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => handleOpenCardsModal(item.id)}
                                                  class="w-full text-left px-3.5 py-2 hover:bg-secondary-100 dark:hover:bg-secondary-800 text-secondary-800 dark:text-secondary-200 flex items-center gap-2 font-medium"
                                                  title="Lihat & cetak kartu peserta ujian berisi nomor peserta, nama, dan PIN"
                                                >
                                                  <span>🖨️</span>
                                                  <span>Cetak Kartu Peserta</span>
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => handleOpenPrintModal(item.examId)}
                                                  class="w-full text-left px-3.5 py-2 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 flex items-center gap-2 font-medium"
                                                  title="Cetak naskah soal ujian kertas (PBT Fallback / Lembar Soal / Kunci)"
                                                >
                                                  <span>📄</span>
                                                  <span>Cetak Naskah Soal (PBT)</span>
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => handleDownloadPinsCsv(item.id)}
                                                  class="w-full text-left px-3.5 py-2 hover:bg-secondary-100 dark:hover:bg-secondary-800 text-secondary-800 dark:text-secondary-200 flex items-center gap-2 font-medium"
                                                  title="Unduh daftar nomor peserta, nama, dan PIN akses (CSV)"
                                                >
                                                  <span>📋</span>
                                                  <span>Unduh Daftar PIN (CSV)</span>
                                                </button>
                                              </div>

                                              <div class="py-1">
                                                <button
                                                  type="button"
                                                  onClick={() => handleDownloadScheduleCsv(item.id, 'summary')}
                                                  class="w-full text-left px-3.5 py-2 hover:bg-secondary-100 dark:hover:bg-secondary-800 text-secondary-800 dark:text-secondary-200 flex items-center gap-2 font-medium"
                                                >
                                                  <span>📥</span>
                                                  <span>Unduh Rekap Ringkas (CSV)</span>
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => handleDownloadScheduleCsv(item.id, 'detailed')}
                                                  class="w-full text-left px-3.5 py-2 hover:bg-secondary-100 dark:hover:bg-secondary-800 text-secondary-800 dark:text-secondary-200 flex items-center gap-2 font-medium"
                                                >
                                                  <span>📊</span>
                                                  <span>Unduh Matriks Soal (CSV)</span>
                                                </button>
                                              </div>

                                              <div class="py-1">
                                                <button
                                                  type="button"
                                                  onClick={() => handleDeleteSchedule(item.id, item.namaSesi)}
                                                  class="w-full text-left px-3.5 py-2 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center gap-2 font-semibold"
                                                >
                                                  <span>🗑️</span>
                                                  <span>Hapus Sesi Ujian</span>
                                                </button>
                                              </div>
                                            </div>
                                          </Show>
                                        </div>
                                      </Show>
                                    </div>
                                  </div>
                                );
                              }}
                            </For>
                          </div>
                        </section>
                      )}
                    </For>
                  </div>
                </Show>
              </Show>
            </Show>

            {/* Pagination Sesi Ujian */}
            <Show when={filteredSchedules().length > 0}>
              <div class="px-5 py-3 border-t border-secondary-100 dark:border-secondary-800">
                <Pagination
                  currentPage={schedulePage()}
                  totalPages={totalSchedulePages()}
                  total={filteredSchedules().length}
                  limit={schedulePerPage()}
                  pageOptions={[10, 25, 50]}
                  onPageChange={setSchedulePage}
                  onLimitChange={(limit) => {
                    setSchedulePerPage(limit);
                    setSchedulePage(1);
                  }}
                />
              </div>
            </Show>
          </div>
        </Show>

        {/* ======================================================== */}
        {/* TAB 2: DAFTAR PAKET & BANK SOAL                          */}
        {/* ======================================================== */}
        <Show when={activeTab() === 'exams'}>
          <div class="bg-pearl dark:bg-secondary-900 rounded-3xl border border-secondary-200/80 dark:border-secondary-800 shadow-sm">
            <div class="p-5 border-b border-secondary-100 dark:border-secondary-800 flex items-center justify-between flex-wrap gap-3 rounded-t-3xl">
              <div>
                <h3 class="text-subheadline font-bold text-secondary-900 dark:text-secondary-100">
                  Daftar Paket Soal CBT
                </h3>
                <p class="text-xs text-secondary-500">
                  Kelola naskah ujian, butir soal pilihan ganda, esai, dan bank soal terpusat.
                </p>
              </div>
              <div class="flex items-center gap-2">
                <Button variant="secondary" size="sm" class="rounded-full text-caption" onClick={() => refetchExams()}>
                  🔄 Segarkan
                </Button>
                <Button
                  onClick={handleOpenCreateExamModal}
                  class="rounded-full text-caption font-semibold bg-action text-white hover:bg-action-focus flex items-center gap-1.5 px-4 shadow-sm"
                >
                  <span>+</span>
                  <span>Buat Paket Soal Baru</span>
                </Button>
              </div>
            </div>

            {/* Filter & Search Bar Paket Soal */}
            <div class="px-5 py-3.5 border-b border-secondary-100 dark:border-secondary-800 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-secondary-50/50 dark:bg-secondary-800/20">
              {/* Search Box */}
              <div class="relative flex-1 min-w-[240px] max-w-lg">
                <span class="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-secondary-400 text-xs">
                  🔍
                </span>
                <input
                  type="text"
                  placeholder="Cari judul paket soal, kode, mata kuliah, dosen..."
                  value={examSearch()}
                  onInput={(e) => {
                    setExamSearch(e.currentTarget.value);
                    setExamPage(1);
                  }}
                  class="w-full pl-8 pr-7 py-1.5 rounded-full text-xs bg-white dark:bg-secondary-800 border border-secondary-200 dark:border-secondary-700 text-secondary-900 dark:text-secondary-100 placeholder:text-secondary-400 focus:outline-none focus:ring-2 focus:ring-action"
                />
                <Show when={examSearch()}>
                  <button
                    type="button"
                    onClick={() => {
                      setExamSearch('');
                      setExamPage(1);
                    }}
                    class="absolute inset-y-0 right-0 pr-2.5 flex items-center text-xs text-secondary-400 hover:text-secondary-600"
                    title="Hapus pencarian"
                  >
                    ✕
                  </button>
                </Show>
              </div>

              {/* Category & Usage Filters */}
              <div class="flex items-center gap-2 flex-wrap text-xs">
                {/* Kategori Dropdown */}
                <select
                  value={examCategoryFilter()}
                  onChange={(e) => {
                    setExamCategoryFilter(e.currentTarget.value as 'ALL' | 'AKADEMIK' | 'UMUM' | 'SELEKSI');
                    setExamPage(1);
                  }}
                  class="px-3 py-1 rounded-full text-xs font-medium border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-700 dark:text-secondary-300 focus:outline-none focus:ring-2 focus:ring-action"
                >
                  <option value="ALL">Semua Kategori</option>
                  <option value="AKADEMIK">📘 Akademik</option>
                  <option value="UMUM">🌐 Umum</option>
                  <option value="SELEKSI">🎓 Seleksi PMB</option>
                </select>

                {/* Status Pemakaian Dropdown */}
                <select
                  value={examUsageFilter()}
                  onChange={(e) => {
                    setExamUsageFilter(e.currentTarget.value as 'ALL' | 'USED' | 'UNUSED');
                    setExamPage(1);
                  }}
                  class="px-3 py-1 rounded-full text-xs font-medium border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-700 dark:text-secondary-300 focus:outline-none focus:ring-2 focus:ring-action"
                >
                  <option value="ALL">Semua Pemakaian</option>
                  <option value="USED">🔒 Terpakai di Sesi</option>
                  <option value="UNUSED">📝 Draft / Belum Terpakai</option>
                </select>
              </div>
            </div>

            <Show
              when={!exams.loading}
              fallback={
                <div class="p-12 text-center text-secondary-400 text-caption rounded-b-3xl">Memuat paket soal...</div>
              }
            >
              <Show
                when={(exams() || []).length > 0}
                fallback={
                  <div class="p-12 text-center text-secondary-400 text-caption space-y-2 rounded-b-3xl">
                    <p>Belum ada paket soal yang dibuat.</p>
                    <Button onClick={handleOpenCreateExamModal} class="rounded-full text-xs">
                      + Buat Paket Soal Pertama
                    </Button>
                  </div>
                }
              >
                <Show
                  when={filteredExams().length > 0}
                  fallback={
                    <div class="p-12 text-center text-secondary-400 text-caption space-y-2 rounded-b-3xl">
                      <p>Tidak ada paket soal yang cocok dengan filter atau kata kunci pencarian.</p>
                      <button
                        type="button"
                        onClick={() => {
                          setExamSearch('');
                          setExamCategoryFilter('ALL');
                          setExamUsageFilter('ALL');
                          setExamPage(1);
                        }}
                        class="px-3 py-1 rounded-full text-xs font-semibold text-action hover:underline"
                      >
                        Reset Filter & Pencarian
                      </button>
                    </div>
                  }
                >
                  <div class="divide-y divide-secondary-100 dark:divide-secondary-800">
                    <For each={paginatedExams()}>
                      {(exam) => (
                        <div class="p-4 sm:p-5 hover:bg-secondary-50/50 dark:hover:bg-secondary-800/30 transition flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3.5 xl:gap-5 last:rounded-b-3xl">
                          <div class="space-y-1.5 flex-1 min-w-0">
                            <div class="flex items-center gap-2 flex-wrap">
                              <span class="px-2 py-0.5 rounded-md font-mono text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                                {exam.kode || exam.kodeUjian}
                              </span>
                              <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-action/10 text-action">
                                {exam.kategori || exam.contextType || 'AKADEMIK'}
                              </span>
                              <Show when={exam.isUsed}>
                                <span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                                  🔒 Terpakai di Sesi
                                </span>
                              </Show>
                              <Show when={exam.ownerNamaSnapshot}>
                                <span class="px-2 py-0.5 rounded-full text-[11px] font-medium bg-secondary-100 dark:bg-secondary-800 text-secondary-700 dark:text-secondary-300">
                                  👤 {exam.ownerNamaSnapshot}
                                </span>
                              </Show>
                              <h4 class="text-body font-bold text-secondary-900 dark:text-secondary-100 truncate">
                                {exam.judul}
                              </h4>
                            </div>

                            {/* Deskripsi & Metadata Informatif Paket Soal */}
                            <div class="space-y-2 mt-1.5">
                              <Show when={exam.deskripsi}>
                                <p class="text-xs text-secondary-600 dark:text-secondary-400 italic line-clamp-2">
                                  {exam.deskripsi}
                                </p>
                              </Show>

                              <div class="flex items-center gap-1.5 flex-wrap text-caption">
                                <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-secondary-100/80 dark:bg-secondary-800/80 text-secondary-700 dark:text-secondary-300 font-medium">
                                  <span>⏱️</span>
                                  <span>{exam.durasiMenit} Menit</span>
                                </span>

                                <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200/60 dark:border-amber-900/40 font-semibold">
                                  <span>🎯</span>
                                  <span>Passing Grade: {exam.passingGrade ?? 60}</span>
                                </span>

                                <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200/60 dark:border-blue-900/40 font-semibold">
                                  <span>📝</span>
                                  <span>
                                    {exam.totalQuestions ?? exam.totalSoal ?? 0} Soal ({exam.totalBobot ?? 100} Poin)
                                  </span>
                                </span>

                                <div class="inline-flex items-center gap-1.5 text-xs text-secondary-600 dark:text-secondary-400 bg-secondary-50 dark:bg-secondary-800/50 px-2.5 py-1 rounded-xl border border-secondary-200/60 dark:border-secondary-700/60">
                                  <span>
                                    PG:{' '}
                                    <strong class="text-secondary-800 dark:text-secondary-200">
                                      {exam.totalPg ?? 0}
                                    </strong>
                                  </span>
                                  <span>•</span>
                                  <span>
                                    Esai:{' '}
                                    <strong class="text-secondary-800 dark:text-secondary-200">
                                      {exam.totalEssay ?? 0}
                                    </strong>
                                  </span>
                                  <span>•</span>
                                  <span>
                                    Isian:{' '}
                                    <strong class="text-secondary-800 dark:text-secondary-200">
                                      {exam.totalShortAnswer ?? 0}
                                    </strong>
                                  </span>
                                </div>

                                <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs bg-secondary-100/60 dark:bg-secondary-800/60 text-secondary-600 dark:text-secondary-400 font-medium">
                                  <span>{exam.shuffleQuestions ? '🔀 Soal Acak' : '⏹️ Soal Tetap'}</span>
                                  <span>•</span>
                                  <span>{exam.shuffleOptions ? '🔀 Opsi Acak' : '⏹️ Opsi Tetap'}</span>
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Action Buttons Paket Soal (Icon-only below xl, full pill labels on xl+) */}
                          <div class="flex items-center gap-2 flex-wrap xl:flex-nowrap shrink-0 pt-2 xl:pt-0 border-t border-secondary-100 dark:border-secondary-800/60 xl:border-t-0">
                            <button
                              type="button"
                              onClick={() => handleOpenQuestionsModal(exam)}
                              aria-label={`Kelola Butir Soal (${exam.totalQuestions ?? exam.totalSoal ?? 0})`}
                              class="inline-flex items-center justify-center gap-1.5 h-9 min-w-9 px-3 xl:px-3.5 rounded-full bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-950/40 dark:text-blue-300 text-caption font-semibold transition active:scale-95 shadow-2xs"
                              title={`Kelola butir soal, kunci jawaban, dan bobot (${exam.totalQuestions ?? exam.totalSoal ?? 0} Soal)`}
                            >
                              <span aria-hidden="true">📋</span>
                              <span class="hidden xl:inline">Kelola Butir Soal</span>
                              <span class="text-[11px] font-bold tabular-nums">
                                ({exam.totalQuestions ?? exam.totalSoal ?? 0})
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleOpenExamPreview(exam)}
                              aria-label="Pratinjau Paket Soal"
                              class="inline-flex items-center justify-center gap-1.5 h-9 min-w-9 px-2.5 xl:px-3 rounded-full bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800 text-caption font-semibold transition active:scale-95 shadow-2xs"
                              title="Pratinjau & simulasikan lembar pengerjaan soal ujian peserta"
                            >
                              <span aria-hidden="true">👁️</span>
                              <span class="hidden xl:inline">Pratinjau</span>
                            </button>

                            {/* Dropdown Menu Button: Opsi Paket */}
                            <div class="relative">
                              <button
                                type="button"
                                onClick={() => setOpenExamDropdownId(openExamDropdownId() === exam.id ? null : exam.id)}
                                aria-label="Opsi Pengelolaan Paket Soal"
                                class={`inline-flex items-center justify-center gap-1.5 h-9 min-w-9 px-2.5 xl:px-3 rounded-full text-caption font-semibold transition active:scale-95 border ${
                                  openExamDropdownId() === exam.id
                                    ? 'bg-secondary-200 dark:bg-secondary-700 text-secondary-900 dark:text-white border-secondary-300 dark:border-secondary-600 shadow-sm'
                                    : 'bg-secondary-100 hover:bg-secondary-200 text-secondary-700 dark:bg-secondary-800 dark:hover:bg-secondary-700 dark:text-secondary-200 border-secondary-200/80 dark:border-secondary-700'
                                }`}
                                title="Opsi Pengelolaan Paket Soal"
                              >
                                <span aria-hidden="true">⚙️</span>
                                <span class="hidden xl:inline">Opsi Paket</span>
                                <span class="hidden xl:inline text-[10px] opacity-70">▼</span>
                              </button>

                              <Show when={openExamDropdownId() === exam.id}>
                                <div class="fixed inset-0 z-40" onClick={() => setOpenExamDropdownId(null)} />
                                <div
                                  class="absolute right-0 top-full mt-1.5 w-60 rounded-2xl bg-pearl dark:bg-secondary-900 border border-secondary-200 dark:border-secondary-700 shadow-2xl py-1.5 z-50 animate-fade-in text-caption divide-y divide-secondary-100 dark:divide-secondary-800"
                                  onClick={() => setOpenExamDropdownId(null)}
                                >
                                  <div class="py-1">
                                    <button
                                      type="button"
                                      disabled={exam.isUsed}
                                      onClick={() => handleOpenImportModalForExam(exam.bankId)}
                                      class="w-full text-left px-3.5 py-2 hover:bg-secondary-100 dark:hover:bg-secondary-800 text-secondary-800 dark:text-secondary-200 flex items-center gap-2 font-medium disabled:opacity-40 disabled:cursor-not-allowed"
                                      title={
                                        exam.isUsed
                                          ? 'Paket soal sudah digunakan di sesi ujian, impor butir soal baru dikunci.'
                                          : 'Impor butir soal dari Word / Markdown ZIP / CSV'
                                      }
                                    >
                                      <span>📥</span>
                                      <span>Impor File Naskah (Word/MD/CSV)</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isDuplicatingExamId() === exam.id}
                                      onClick={() => handleDuplicateExam(exam)}
                                      class="w-full text-left px-3.5 py-2 hover:bg-secondary-100 dark:hover:bg-secondary-800 text-secondary-800 dark:text-secondary-200 flex items-center gap-2 font-medium disabled:opacity-50"
                                      title="Duplikasi paket soal & seluruh butir soalnya menjadi naskah baru"
                                    >
                                      <span>📋</span>
                                      <span>
                                        {isDuplicatingExamId() === exam.id ? 'Menduplikasi...' : 'Duplikasi Paket Soal'}
                                      </span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenEditExamModal(exam)}
                                      class="w-full text-left px-3.5 py-2 hover:bg-secondary-100 dark:hover:bg-secondary-800 text-secondary-800 dark:text-secondary-200 flex items-center gap-2 font-medium"
                                    >
                                      <span>✏️</span>
                                      <span>Edit Pengaturan Paket</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenPrintModal(exam.id)}
                                      class="w-full text-left px-3.5 py-2 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 flex items-center gap-2 font-medium"
                                      title="Cetak paket soal ke format kertas ujian (PBT Fallback / Lembar Soal / Kunci)"
                                    >
                                      <span>📄</span>
                                      <span>Cetak Naskah Soal (PBT)</span>
                                    </button>
                                  </div>

                                  <div class="py-1">
                                    <button
                                      type="button"
                                      disabled={exam.isUsed}
                                      onClick={() => handleDeleteExam(exam.id, exam.judul)}
                                      class="w-full text-left px-3.5 py-2 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center gap-2 font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
                                      title={
                                        exam.isUsed
                                          ? 'Paket soal terpakai di sesi tidak dapat dihapus'
                                          : 'Hapus Paket Soal'
                                      }
                                    >
                                      <span>🗑️</span>
                                      <span>Hapus Paket Soal</span>
                                    </button>
                                  </div>
                                </div>
                              </Show>
                            </div>
                          </div>
                        </div>
                      )}
                    </For>
                  </div>
                </Show>
              </Show>
            </Show>

            {/* Pagination Paket Soal */}
            <Show when={filteredExams().length > 0}>
              <div class="px-5 py-3 border-t border-secondary-100 dark:border-secondary-800">
                <Pagination
                  currentPage={examPage()}
                  totalPages={totalExamPages()}
                  total={filteredExams().length}
                  limit={examPerPage()}
                  pageOptions={[10, 25, 50]}
                  onPageChange={setExamPage}
                  onLimitChange={(limit) => {
                    setExamPerPage(limit);
                    setExamPage(1);
                  }}
                />
              </div>
            </Show>
          </div>
        </Show>

        {/* ======================================================== */}
        {/* MODAL: KELOLA BUTIR SOAL DALAM PAKET                     */}
        {/* ======================================================== */}
        <Show when={showQuestionsModal() && selectedExamForQuestions()}>
          <div class="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
            <div class="max-w-4xl w-full max-h-[94vh] sm:max-h-[90vh] bg-pearl dark:bg-secondary-900 rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 border border-secondary-200 dark:border-secondary-800 shadow-2xl flex flex-col overflow-hidden">
              <div class="flex items-center justify-between border-b border-secondary-100 dark:border-secondary-800 pb-3 shrink-0">
                <div>
                  <h3 class="text-subheadline font-bold text-secondary-900 dark:text-secondary-100 flex items-center gap-2">
                    <span>📋</span> Butir Soal: {selectedExamForQuestions()?.judul}
                  </h3>
                  <p class="text-xs text-secondary-500">
                    Kode: {selectedExamForQuestions()?.kode || selectedExamForQuestions()?.kodeUjian} • Total{' '}
                    {(examQuestions() || []).length} butir soal • Total Bobot:{' '}
                    <strong class="text-secondary-800 dark:text-secondary-200 font-bold">
                      {Array.isArray(examQuestions())
                        ? examQuestions()
                            .filter((q) => q.scoringMode !== 'VOID')
                            .reduce((sum, q) => sum + (Number(q.bobot) || 0), 0)
                            .toFixed(1)
                        : '0.0'}{' '}
                      Poin
                    </strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowQuestionsModal(false)}
                  class="text-secondary-400 hover:text-secondary-600 p-1 font-bold text-caption"
                >
                  ✕
                </button>
              </div>

              {/* Panel Kelompok Soal & Durasi */}
              <div class="mt-3 rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-secondary-50/70 dark:bg-secondary-800/40 overflow-hidden shrink-0">
                <button
                  type="button"
                  onClick={() => setShowExamSectionsPanel(!showExamSectionsPanel())}
                  class="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-secondary-100/60 dark:hover:bg-secondary-800/60 transition"
                >
                  <span class="flex items-center gap-2 text-xs font-bold text-secondary-800 dark:text-secondary-200">
                    <span>⏱️</span>
                    <span>Kelompok Soal & Durasi</span>
                    <span
                      class={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                        examSectionsEnabled()
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'bg-secondary-200 text-secondary-600 dark:bg-secondary-700 dark:text-secondary-300'
                      }`}
                    >
                      {examSectionsEnabled()
                        ? examSectionsAllowNavigation()
                          ? 'Aktif · Bebas pindah'
                          : 'Aktif'
                        : 'Nonaktif'}
                    </span>
                  </span>
                  <span class="text-xs text-secondary-500">{showExamSectionsPanel() ? '▲' : '▼'}</span>
                </button>

                <Show when={showExamSectionsPanel()}>
                  <div class="px-3.5 pb-3.5 space-y-3 border-t border-secondary-200/70 dark:border-secondary-700/70 pt-3">
                    <label class="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={examSectionsEnabled()}
                        onChange={(e) => {
                          const checked = e.currentTarget.checked;
                          setExamSectionsEnabled(checked);
                          if (!checked) setExamSectionsAllowNavigation(false);
                        }}
                        class="mt-0.5 w-4 h-4 accent-[#0066cc]"
                      />
                      <span class="text-[11px] text-secondary-600 dark:text-secondary-400 leading-relaxed">
                        <strong class="text-secondary-800 dark:text-secondary-200">
                          Aktifkan kelompok berurutan & timer
                        </strong>
                        <br />
                        Peserta harus menyelesaikan kelompok aktif sebelum pindah. Durasi kosong = tanpa batas kelompok.
                      </span>
                    </label>

                    <label
                      class={`flex items-start gap-2.5 cursor-pointer rounded-xl border px-2.5 py-2 transition ${
                        examSectionsEnabled()
                          ? 'border-action/30 bg-action/5'
                          : 'border-secondary-200 dark:border-secondary-700 opacity-60'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={examSectionsEnabled() && examSectionsAllowNavigation()}
                        disabled={!examSectionsEnabled()}
                        onChange={(e) => setExamSectionsAllowNavigation(e.currentTarget.checked)}
                        class="mt-0.5 w-4 h-4 accent-[#0066cc]"
                      />
                      <span class="text-[11px] text-secondary-600 dark:text-secondary-400 leading-relaxed">
                        <strong class="text-secondary-800 dark:text-secondary-200">
                          Izinkan peserta berpindah antar kelompok
                        </strong>
                        <br />
                        Peserta bebas membuka kelompok lain (maju/kembali). Timer kelompok tetap berjalan sejak kelompok
                        pertama dibuka dan tidak berhenti saat ditinggalkan. Kelompok yang waktunya habis tetap
                        terkunci.
                      </span>
                    </label>

                    <Show
                      when={examSections().length > 0}
                      fallback={
                        <p class="text-[11px] text-secondary-500 italic">
                          Belum ada kelompok terdeteksi. Tambahkan topik/wacana atau butir soal terlebih dahulu.
                        </p>
                      }
                    >
                      <div class="space-y-2">
                        <Index each={examSections()}>
                          {(section, index) => (
                            <div class="flex items-center gap-2 rounded-xl bg-white dark:bg-secondary-900 border border-secondary-200 dark:border-secondary-700 px-2.5 py-2">
                              <span class="text-sm shrink-0">
                                {section().groupType === 'PASSAGE'
                                  ? '📖'
                                  : section().groupType === 'TOPIC'
                                    ? '📂'
                                    : '📝'}
                              </span>
                              <div class="min-w-0 flex-1">
                                <div class="text-[11px] font-semibold text-secondary-800 dark:text-secondary-200 truncate">
                                  {section().nama}
                                </div>
                                <div class="text-[10px] text-secondary-500">
                                  {section().questionCount} soal • {section().sectionKey}
                                </div>
                              </div>
                              <div class="flex items-center gap-1 shrink-0">
                                <input
                                  type="text"
                                  inputmode="numeric"
                                  pattern="[0-9]*"
                                  maxlength={3}
                                  value={section().durasiMenit ?? ''}
                                  onFocus={(e) => e.currentTarget.select()}
                                  onInput={(e) =>
                                    updateExamSectionDuration(section().sectionKey, e.currentTarget.value)
                                  }
                                  placeholder="∞"
                                  aria-label={`Durasi ${section().nama} dalam menit`}
                                  class="w-20 px-2 py-1 rounded-lg border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-[12px] font-semibold text-center focus:ring-2 focus:ring-action"
                                  title="Ketik durasi kelompok dalam menit. Kosongkan untuk tanpa batas."
                                />
                                <span class="text-[10px] text-secondary-400">mnt</span>
                                <Show when={section().durasiMenit != null}>
                                  <button
                                    type="button"
                                    onClick={() => clearExamSectionDuration(section().sectionKey)}
                                    class="w-5 h-5 rounded-full text-secondary-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-[10px] font-bold transition"
                                    title="Hapus durasi (tanpa batas)"
                                  >
                                    ✕
                                  </button>
                                </Show>
                              </div>
                              <div class="flex flex-col gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={index === 0}
                                  onClick={() => moveExamSection(section().sectionKey, -1)}
                                  class="text-[10px] px-1 text-secondary-500 hover:text-action disabled:opacity-30"
                                  title="Naikkan urutan"
                                >
                                  ▲
                                </button>
                                <button
                                  type="button"
                                  disabled={index === examSections().length - 1}
                                  onClick={() => moveExamSection(section().sectionKey, 1)}
                                  class="text-[10px] px-1 text-secondary-500 hover:text-action disabled:opacity-30"
                                  title="Turunkan urutan"
                                >
                                  ▼
                                </button>
                              </div>
                            </div>
                          )}
                        </Index>
                      </div>

                      <div class="space-y-1.5">
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                          <p class="text-[10px] text-secondary-500">
                            Total timer:{' '}
                            <strong class="text-secondary-700 dark:text-secondary-300">
                              {totalTimedSectionMinutes()} menit
                            </strong>{' '}
                            dari durasi ujian {selectedExamForQuestions()?.durasiMenit ?? 0} menit
                          </p>
                          <button
                            type="button"
                            disabled={isSavingExamSections() || isSectionTotalInvalid()}
                            onClick={handleSaveExamSections}
                            class="px-3 py-1.5 rounded-full bg-action text-white text-[11px] font-semibold hover:bg-action-focus active:scale-95 transition disabled:opacity-50 disabled:cursor-not-allowed"
                            title={
                              isSectionTotalInvalid()
                                ? 'Total timer kelompok melebihi durasi ujian'
                                : 'Simpan kelompok dan durasi'
                            }
                          >
                            {isSavingExamSections() ? 'Menyimpan...' : 'Simpan Kelompok'}
                          </button>
                        </div>
                        <Show when={isSectionTotalInvalid()}>
                          <p class="text-[10px] font-semibold text-rose-600 dark:text-rose-400" role="alert">
                            Total timer {totalTimedSectionMinutes()} menit melebihi durasi ujian{' '}
                            {selectedExamForQuestions()?.durasiMenit ?? 0} menit. Kurangi durasi kelompok sebelum
                            menyimpan.
                          </p>
                        </Show>
                      </div>
                    </Show>
                  </div>
                </Show>
              </div>

              {/* Banner Peringatan Paket Terpakai */}
              <Show when={selectedExamForQuestions()?.isUsed}>
                <div class="mt-3 p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs flex items-center gap-2.5">
                  <span class="text-base">🔒</span>
                  <span>
                    <strong>Paket soal ini sedang/sudah digunakan pada sesi ujian.</strong> Penambahan atau penghapusan
                    butir soal dikunci demi integritas nilai peserta. Anda tetap dapat mengoreksi kunci jawaban atau
                    mengubah status penskoran/bonus via tombol ✏️ Edit.
                  </span>
                </div>
              </Show>

              {/* Bar Tombol Aksi Tambah Soal, Impor, & Alat CBT */}
              <div class="py-2.5 shrink-0 border-b border-secondary-100 dark:border-secondary-800">
                {/* Desktop Toolbar (md:flex) */}
                <div class="hidden md:flex items-center justify-between gap-2">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      disabled={selectedExamForQuestions()?.isUsed}
                      onClick={handleOpenCreateQuestionModal}
                      class="h-8 px-3 rounded-full text-xs font-semibold bg-action text-white hover:bg-action-focus transition active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1 shadow-2xs"
                      title={
                        selectedExamForQuestions()?.isUsed
                          ? 'Terkunci karena paket sudah digunakan di sesi ujian'
                          : 'Tambah butir soal manual'
                      }
                    >
                      <span>+</span>
                      <span>Tambah Soal</span>
                    </button>
                    <button
                      type="button"
                      disabled={selectedExamForQuestions()?.isUsed}
                      onClick={() => handleOpenImportModalForExam(selectedExamForQuestions()?.bankId)}
                      class="h-8 px-3 rounded-full text-xs font-semibold bg-white dark:bg-secondary-800 hover:bg-secondary-50 dark:hover:bg-secondary-700 text-secondary-700 dark:text-secondary-200 border border-secondary-200 dark:border-secondary-700 transition active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 shadow-2xs"
                      title={
                        selectedExamForQuestions()?.isUsed
                          ? 'Terkunci karena paket sudah digunakan di sesi ujian'
                          : 'Impor dari Word / ZIP / CSV'
                      }
                    >
                      <span>📥</span>
                      <span>Impor</span>
                    </button>

                    <span class="h-4 w-px bg-secondary-200 dark:bg-secondary-700 mx-1" />

                    <button
                      type="button"
                      onClick={handleOpenBulkWeightModal}
                      disabled={(examQuestions() || []).length === 0}
                      class="h-8 px-3 rounded-full text-xs font-semibold bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800 transition active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 shadow-2xs"
                      title="Kelola & atur bobot butir soal secara seragam atau massal"
                    >
                      <span>⚖️</span>
                      <span>Atur Bobot</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenBulkShuffleModal}
                      disabled={!hasShuffleableExamQuestions()}
                      class="h-8 px-3 rounded-full text-xs font-semibold bg-violet-50 hover:bg-violet-100 text-violet-900 border border-violet-300 dark:bg-violet-950/40 dark:text-violet-200 dark:border-violet-800 transition active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 shadow-2xs"
                      title="Atur acak opsi jawaban per butir soal secara massal (override pengaturan paket)"
                    >
                      <span>🔀</span>
                      <span>Acak Opsi</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenBulkPinOrderModal}
                      disabled={(examQuestions() || []).length === 0}
                      class="h-8 px-3 rounded-full text-xs font-semibold bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800 transition active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 shadow-2xs"
                      title="Kunci posisi urutan butir soal agar tidak ikut diacak saat paket mengacak urutan"
                    >
                      <span>🔒</span>
                      <span>Kunci Urutan</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenBulkReorderModal}
                      disabled={
                        selectedQuestionCount() === 0 || selectedQuestionCount() >= (examQuestions() || []).length
                      }
                      class="h-8 px-3 rounded-full text-xs font-semibold bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-300 dark:bg-sky-950/40 dark:text-sky-200 dark:border-sky-800 transition active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 shadow-2xs"
                      title="Geser urutan blok butir soal terpilih (centang soal terlebih dahulu)"
                    >
                      <span>↕️</span>
                      <span>Geser Urutan</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowBulkKeyModal(true)}
                      disabled={(examQuestions() || []).length === 0 || selectedExamForQuestions()?.isUsed}
                      class="h-8 px-3 rounded-full text-xs font-semibold bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 dark:bg-sky-950/40 dark:text-sky-200 dark:border-sky-800 transition active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 shadow-2xs"
                      title={
                        selectedExamForQuestions()?.isUsed
                          ? 'Terkunci karena paket sudah digunakan di sesi ujian'
                          : 'Impor atau perbarui kunci jawaban secara massal dari teks atau berkas'
                      }
                    >
                      <span>🔑</span>
                      <span>Impor Kunci</span>
                    </button>

                    <span class="h-4 w-px bg-secondary-200 dark:bg-secondary-700 mx-1" />

                    <button
                      type="button"
                      onClick={() => {
                        if (selectedExamForQuestions()) {
                          handleOpenExamPreview(selectedExamForQuestions()!);
                        }
                      }}
                      disabled={(examQuestions() || []).length === 0}
                      class="h-8 px-3 rounded-full text-xs font-semibold bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-200 dark:border-indigo-800 transition active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 shadow-2xs"
                      title="Pratinjau & simulasikan lembar pengerjaan soal ujian peserta"
                    >
                      <span>👁️</span>
                      <span>Simulasi</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedExamForQuestions()) {
                          handleOpenPrintModal(selectedExamForQuestions()!.id);
                        }
                      }}
                      disabled={(examQuestions() || []).length === 0}
                      class="h-8 px-3 rounded-full text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-800 transition active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 shadow-2xs"
                      title="Cetak naskah soal ujian kertas (PBT Fallback / Lembar Soal / Kunci)"
                    >
                      <span>📄</span>
                      <span>Cetak (PBT)</span>
                    </button>
                  </div>
                </div>

                {/* Mobile Toolbar (< md:flex) */}
                <div class="flex md:hidden items-center justify-between gap-1.5 w-full">
                  <div class="flex items-center gap-1.5 flex-1 min-w-0">
                    <button
                      type="button"
                      disabled={selectedExamForQuestions()?.isUsed}
                      onClick={handleOpenCreateQuestionModal}
                      class="h-8 px-2.5 rounded-full text-xs font-semibold bg-action text-white hover:bg-action-focus transition active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed shrink-0 flex items-center gap-1 shadow-2xs"
                      title={selectedExamForQuestions()?.isUsed ? 'Terkunci' : 'Tambah Soal'}
                    >
                      <span>+</span>
                      <span>Soal</span>
                    </button>
                    <button
                      type="button"
                      disabled={selectedExamForQuestions()?.isUsed}
                      onClick={() => handleOpenImportModalForExam(selectedExamForQuestions()?.bankId)}
                      class="h-8 px-2.5 rounded-full text-xs font-semibold bg-white dark:bg-secondary-800 hover:bg-secondary-50 text-secondary-700 dark:text-secondary-200 border border-secondary-200 dark:border-secondary-700 transition active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed shrink-0 flex items-center gap-1 shadow-2xs"
                      title="Impor Soal"
                    >
                      <span>📥</span>
                      <span>Impor</span>
                    </button>
                  </div>

                  {/* Mobile Popover Menu Button */}
                  <div class="relative shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowQuestionToolsMenu(!showQuestionToolsMenu())}
                      class="h-8 px-2.5 rounded-full text-xs font-semibold bg-secondary-100 hover:bg-secondary-200 dark:bg-secondary-800 dark:hover:bg-secondary-700 text-secondary-800 dark:text-secondary-100 border border-secondary-200 dark:border-secondary-700 flex items-center gap-1 transition active:scale-95 shadow-2xs"
                    >
                      <span>⚙️ Alat</span>
                      <span class="text-[10px] leading-none">▾</span>
                    </button>

                    <Show when={showQuestionToolsMenu()}>
                      <div class="fixed inset-0 z-40" onClick={() => setShowQuestionToolsMenu(false)} />
                      <div class="absolute right-0 top-full mt-1.5 w-56 rounded-2xl bg-pearl dark:bg-secondary-900 border border-secondary-200 dark:border-secondary-700 shadow-2xl py-1.5 z-50 animate-fade-in text-caption divide-y divide-secondary-100 dark:divide-secondary-800">
                        <div class="py-1">
                          <button
                            type="button"
                            onClick={() => {
                              setShowQuestionToolsMenu(false);
                              handleOpenBulkWeightModal();
                            }}
                            disabled={(examQuestions() || []).length === 0}
                            class="w-full text-left px-3.5 py-2 text-xs flex items-center gap-2 hover:bg-amber-50 dark:hover:bg-amber-950/40 text-amber-900 dark:text-amber-200 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <span>⚖️</span>
                            <span>Atur Bobot Massal</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowQuestionToolsMenu(false);
                              setShowBulkKeyModal(true);
                            }}
                            disabled={(examQuestions() || []).length === 0 || selectedExamForQuestions()?.isUsed}
                            class="w-full text-left px-3.5 py-2 text-xs flex items-center gap-2 hover:bg-sky-50 dark:hover:bg-sky-950/40 text-sky-900 dark:text-sky-200 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <span>🔑</span>
                            <span>Impor Kunci Jawaban</span>
                          </button>
                        </div>
                        <div class="py-1">
                          <button
                            type="button"
                            onClick={() => {
                              setShowQuestionToolsMenu(false);
                              if (selectedExamForQuestions()) {
                                handleOpenExamPreview(selectedExamForQuestions()!);
                              }
                            }}
                            disabled={(examQuestions() || []).length === 0}
                            class="w-full text-left px-3.5 py-2 text-xs flex items-center gap-2 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-indigo-900 dark:text-indigo-200 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <span>👁️</span>
                            <span>Pratinjau / Simulasi Ujian</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowQuestionToolsMenu(false);
                              if (selectedExamForQuestions()) {
                                handleOpenPrintModal(selectedExamForQuestions()!.id);
                              }
                            }}
                            disabled={(examQuestions() || []).length === 0}
                            class="w-full text-left px-3.5 py-2 text-xs flex items-center gap-2 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <span>📄</span>
                            <span>Cetak Naskah (PBT)</span>
                          </button>
                        </div>
                      </div>
                    </Show>
                  </div>
                </div>
              </div>

              {/* Sub-bar Pilihan Seleksi Soal & Hapus Massal */}
              <Show when={(examQuestions() || []).length > 0}>
                <div class="flex items-center justify-between text-xs py-2 px-1 text-secondary-500 border-b border-secondary-100 dark:border-secondary-800/60">
                  <div class="flex items-center gap-2 min-w-0">
                    <label class="flex items-center gap-2 cursor-pointer select-none hover:text-secondary-700">
                      <input
                        type="checkbox"
                        checked={
                          (examQuestions() || []).length > 0 &&
                          selectedQuestionIdsForBulk().length === (examQuestions() || []).length
                        }
                        onChange={(e) => {
                          if (e.currentTarget.checked) {
                            setSelectedQuestionIdsForBulk((examQuestions() || []).map((q) => q.id));
                          } else {
                            setSelectedQuestionIdsForBulk([]);
                          }
                        }}
                        class="w-3.5 h-3.5 text-action rounded border-secondary-300 focus:ring-action cursor-pointer"
                      />
                      <span class="truncate">
                        {selectedQuestionIdsForBulk().length === (examQuestions() || []).length
                          ? 'Batal'
                          : 'Pilih Semua'}
                      </span>
                    </label>
                    <Show when={selectedQuestionIdsForBulk().length > 0}>
                      <span class="text-[11px] bg-action/10 text-action dark:text-action-light px-2 py-0.5 rounded-full font-bold whitespace-nowrap">
                        {selectedQuestionIdsForBulk().length} dipilih
                      </span>
                    </Show>
                  </div>

                  <div class="flex items-center gap-2 shrink-0">
                    <Show when={selectedQuestionIdsForBulk().length > 0}>
                      <button
                        type="button"
                        disabled={selectedExamForQuestions()?.isUsed}
                        onClick={handleBulkDeleteQuestions}
                        class="h-7 px-2.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-300 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800 transition active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 shadow-2xs"
                        title={
                          selectedExamForQuestions()?.isUsed
                            ? 'Terkunci karena paket sudah digunakan di sesi ujian'
                            : 'Hapus butir soal terpilih secara massal dari paket ujian'
                        }
                      >
                        <span>🗑️</span>
                        <span>Hapus ({selectedQuestionIdsForBulk().length})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedQuestionIdsForBulk([])}
                        class="text-xs text-secondary-400 hover:text-secondary-600 underline cursor-pointer"
                      >
                        Reset
                      </button>
                    </Show>
                  </div>
                </div>
              </Show>

              {/* Daftar Butir Soal */}
              <div class="flex-1 overflow-y-auto space-y-3 py-3 pr-1">
                <Show
                  when={!loadingQuestions()}
                  fallback={<div class="p-8 text-center text-secondary-400 text-xs">Memuat butir soal...</div>}
                >
                  <Show
                    when={(examQuestions() || []).length > 0}
                    fallback={
                      <div class="p-8 text-center text-secondary-400 text-xs space-y-2">
                        <p>Belum ada butir soal dalam paket ini.</p>
                        <p class="text-[11px]">
                          Silakan tambah butir soal secara manual atau gunakan fitur impor berkas.
                        </p>
                      </div>
                    }
                  >
                    <For each={examQuestions()}>
                      {(q, idx) => (
                        <div class="p-4 rounded-2xl bg-white dark:bg-secondary-800/60 border border-secondary-200 dark:border-secondary-700/80 space-y-2 shadow-sm">
                          <div class="flex items-center justify-between">
                            <div class="flex items-center gap-2 flex-wrap">
                              <input
                                type="checkbox"
                                checked={selectedQuestionIdsForBulk().includes(q.id)}
                                onChange={(e) => {
                                  const checked = e.currentTarget.checked;
                                  if (checked) {
                                    setSelectedQuestionIdsForBulk([...selectedQuestionIdsForBulk(), q.id]);
                                  } else {
                                    setSelectedQuestionIdsForBulk(
                                      selectedQuestionIdsForBulk().filter((id) => id !== q.id),
                                    );
                                  }
                                }}
                                class="w-4 h-4 text-action rounded border-secondary-300 focus:ring-action cursor-pointer"
                                title="Pilih butir soal ini untuk penghapusan, pengaturan bobot, atau acak opsi massal"
                              />
                              <span class="w-6 h-6 rounded-full bg-secondary-100 dark:bg-secondary-700 text-secondary-800 dark:text-secondary-200 flex items-center justify-center font-bold text-xs shrink-0">
                                {idx() + 1}
                              </span>
                              <span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                                {q.tipeSoal}
                              </span>
                              <span class="text-xs text-secondary-500 font-semibold">Bobot: {q.bobot} Poin</span>

                              {/* Status Scoring Mode Badge */}
                              <Show when={q.scoringMode === 'ALL_CORRECT'}>
                                <span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                                  🎁 Semua Benar
                                </span>
                              </Show>
                              <Show when={q.scoringMode === 'VOID'}>
                                <span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border border-rose-300 dark:border-rose-800">
                                  🚫 Diabaikan (Max=0)
                                </span>
                              </Show>

                              <Show
                                when={q.tipeSoal === 'PILIHAN_GANDA' && isShuffleableRawQuestionType(q.rawTipeSoal)}
                              >
                                <span
                                  class={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                    q.shuffleOptionsOverride === true
                                      ? 'bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300 border-violet-200 dark:border-violet-800'
                                      : q.shuffleOptionsOverride === false
                                        ? 'bg-secondary-100 text-secondary-700 dark:bg-secondary-800 dark:text-secondary-300 border-secondary-200 dark:border-secondary-700'
                                        : 'bg-white text-secondary-500 dark:bg-secondary-900 dark:text-secondary-400 border-secondary-200 dark:border-secondary-700'
                                  }`}
                                  title={
                                    q.shuffleOptionsOverride === true
                                      ? 'Opsi soal ini selalu diacak (override paket)'
                                      : q.shuffleOptionsOverride === false
                                        ? 'Opsi soal ini tidak diacak (override paket)'
                                        : 'Opsi mengikuti pengaturan paket soal'
                                  }
                                >
                                  {q.shuffleOptionsOverride === true
                                    ? '🔀 Opsi Acak'
                                    : q.shuffleOptionsOverride === false
                                      ? '⏹️ Opsi Tetap'
                                      : 'Opsi: Ikut Paket'}
                                </span>
                              </Show>

                              <Show when={q.orderPinned}>
                                <span
                                  class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300 dark:border-amber-800"
                                  title="Posisi urutan soal ini dikunci; tidak ikut diacak saat paket mengacak urutan"
                                >
                                  🔒 Urutan Terkunci
                                </span>
                              </Show>

                              <Show when={q.topicNama}>
                                <span class="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300">
                                  📂 {q.topicNama}
                                </span>
                              </Show>
                              <Show when={q.passageJudul}>
                                <span
                                  class="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 truncate max-w-[200px]"
                                  title={q.passageJudul || ''}
                                >
                                  📖 {q.passageJudul}
                                </span>
                              </Show>
                            </div>
                            <div class="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenEditQuestionModal(q)}
                                class="p-1 text-secondary-500 hover:text-action text-xs"
                                title="Edit & Koreksi Kunci/Bonus Soal"
                              >
                                ✏️
                              </button>
                              <button
                                type="button"
                                disabled={selectedExamForQuestions()?.isUsed}
                                onClick={() => handleDeleteQuestion(q.id)}
                                class="p-1 text-red-500 hover:text-red-700 text-xs disabled:opacity-30 disabled:cursor-not-allowed"
                                title={
                                  selectedExamForQuestions()?.isUsed
                                    ? 'Tidak dapat menghapus soal karena paket sudah terpakai di sesi ujian'
                                    : 'Hapus Soal'
                                }
                              >
                                🗑️
                              </button>
                            </div>
                          </div>

                          <div class="text-xs text-secondary-900 dark:text-secondary-100 font-medium">
                            <MarkdownViewer content={q.pertanyaan} imagePreset="question" />
                          </div>

                          {/* Pilihan Ganda Options */}
                          <Show when={q.tipeSoal === 'PILIHAN_GANDA' && q.opsi && q.opsi.length > 0}>
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                              <For each={q.opsi}>
                                {(op) => {
                                  const isOptionKey =
                                    op.isCorrect !== undefined
                                      ? Boolean(op.isCorrect)
                                      : (q.kunciJawaban || '')
                                          .split(',')
                                          .map((s) => s.trim().toUpperCase())
                                          .includes(op.label.toUpperCase());

                                  return (
                                    <div
                                      class={`p-2 rounded-xl text-xs flex items-start gap-2 ${
                                        isOptionKey
                                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 font-semibold'
                                          : 'bg-secondary-50 dark:bg-secondary-800 text-secondary-700 dark:text-secondary-300'
                                      }`}
                                    >
                                      <span class="font-bold shrink-0">{op.label}.</span>
                                      <div class="flex-1 min-w-0 break-words">
                                        <Show
                                          when={
                                            op.text.includes('![') || op.text.includes('$') || op.text.includes('**')
                                          }
                                          fallback={<span class="truncate block">{op.text}</span>}
                                        >
                                          <MarkdownViewer content={op.text} class="text-xs" imagePreset="option" />
                                        </Show>
                                      </div>
                                      <Show when={isOptionKey}>
                                        <span class="ml-auto text-[10px] text-emerald-600 dark:text-emerald-400 font-bold shrink-0">
                                          ✓ KUNCI
                                        </span>
                                      </Show>
                                    </div>
                                  );
                                }}
                              </For>
                            </div>
                          </Show>

                          {/* Rubrik Penskoran Esai */}
                          <Show when={q.tipeSoal === 'ESAI' && q.rubrikPenskoran}>
                            <div class="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/20 text-amber-800 dark:text-amber-300 text-[11px] border border-amber-200 dark:border-amber-900/50 space-y-1">
                              <span class="font-bold">Pedoman Penskoran:</span>
                              <div class="prose prose-xs dark:prose-invert max-w-none text-amber-900 dark:text-amber-200 leading-relaxed">
                                <MarkdownViewer content={q.rubrikPenskoran!} imagePreset="question" />
                              </div>
                            </div>
                          </Show>
                        </div>
                      )}
                    </For>
                  </Show>
                </Show>
              </div>

              <div class="flex justify-end pt-3 border-t border-secondary-100 dark:border-secondary-800 shrink-0">
                <Button variant="secondary" onClick={() => setShowQuestionsModal(false)} class="rounded-full text-xs">
                  Selesai
                </Button>
              </div>
            </div>
          </div>
        </Show>

        {/* ======================================================== */}
        {/* MODAL: ATUR BOBOT BUTIR SOAL SECARA MASSAL               */}
        {/* ======================================================== */}
        <Show when={showBulkWeightModal() && selectedExamForQuestions()}>
          <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
            <div class="max-w-2xl w-full max-h-[90vh] bg-pearl dark:bg-secondary-900 rounded-3xl p-6 border border-secondary-200 dark:border-secondary-800 shadow-2xl flex flex-col overflow-hidden">
              <div class="flex items-center justify-between border-b border-secondary-100 dark:border-secondary-800 pb-3 shrink-0">
                <div>
                  <h3 class="text-subheadline font-bold text-secondary-900 dark:text-secondary-100 flex items-center gap-2">
                    <span>⚖️</span> Atur Bobot Soal Massal
                  </h3>
                  <p class="text-xs text-secondary-500">
                    Paket: {selectedExamForQuestions()?.judul} • Total {(examQuestions() || []).length} butir terdaftar
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowBulkWeightModal(false)}
                  class="text-secondary-400 hover:text-secondary-600 p-1 font-bold text-caption"
                >
                  ✕
                </button>
              </div>

              <div class="flex-1 overflow-y-auto space-y-4 py-4 pr-1 text-xs">
                {/* 1. Pemilihan Cakupan Target Butir Soal */}
                <div class="p-3 rounded-2xl bg-secondary-50 dark:bg-secondary-800/40 border border-secondary-200 dark:border-secondary-700/80 space-y-2">
                  <div class="font-bold text-secondary-800 dark:text-secondary-200">Terapkan Pengaturan Bobot Ke:</div>
                  <div class="flex items-center gap-4">
                    <label class="flex items-center gap-2 cursor-pointer font-medium">
                      <input
                        type="radio"
                        name="bulk_scope"
                        checked={bulkApplyScope() === 'ALL'}
                        onChange={() => setBulkApplyScope('ALL')}
                        class="text-action focus:ring-action"
                      />
                      <span>Semua Butir Soal ({(examQuestions() || []).length} butir)</span>
                    </label>
                    <label
                      class={`flex items-center gap-2 cursor-pointer font-medium ${selectedQuestionIdsForBulk().length === 0 ? 'opacity-40 cursor-not-allowed' : ''}`}
                    >
                      <input
                        type="radio"
                        name="bulk_scope"
                        disabled={selectedQuestionIdsForBulk().length === 0}
                        checked={bulkApplyScope() === 'SELECTED'}
                        onChange={() => setBulkApplyScope('SELECTED')}
                        class="text-action focus:ring-action"
                      />
                      <span>Hanya Butir Terpilih ({selectedQuestionIdsForBulk().length} butir)</span>
                    </label>
                  </div>
                </div>

                {/* 2. Pilihan Strategi / Mode */}
                <div class="space-y-1.5">
                  <label class="font-bold text-secondary-800 dark:text-secondary-200">
                    Pilih Metode Pengaturan Bobot:
                  </label>
                  <div class="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setBulkWeightMode('UNIFORM')}
                      class={`p-2.5 rounded-2xl border text-center font-bold transition flex flex-col items-center gap-1 ${
                        bulkWeightMode() === 'UNIFORM'
                          ? 'border-action bg-action/5 text-action dark:text-action-light dark:bg-action/10'
                          : 'border-secondary-200 dark:border-secondary-700 text-secondary-600 hover:bg-secondary-50'
                      }`}
                    >
                      <span class="text-sm">📏</span>
                      <span>Bobot Seragam</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setBulkWeightMode('DISTRIBUTE_TOTAL')}
                      class={`p-2.5 rounded-2xl border text-center font-bold transition flex flex-col items-center gap-1 ${
                        bulkWeightMode() === 'DISTRIBUTE_TOTAL'
                          ? 'border-action bg-action/5 text-action dark:text-action-light dark:bg-action/10'
                          : 'border-secondary-200 dark:border-secondary-700 text-secondary-600 hover:bg-secondary-50'
                      }`}
                    >
                      <span class="text-sm">🎯</span>
                      <span>Bagi Rata Target Total</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setBulkWeightMode('CUSTOM')}
                      class={`p-2.5 rounded-2xl border text-center font-bold transition flex flex-col items-center gap-1 ${
                        bulkWeightMode() === 'CUSTOM'
                          ? 'border-action bg-action/5 text-action dark:text-action-light dark:bg-action/10'
                          : 'border-secondary-200 dark:border-secondary-700 text-secondary-600 hover:bg-secondary-50'
                      }`}
                    >
                      <span class="text-sm">📝</span>
                      <span>Tabel Edit Cepat</span>
                    </button>
                  </div>
                </div>

                {/* 3. Form Input Sesuai Mode */}
                {/* MODE 1: UNIFORM */}
                <Show when={bulkWeightMode() === 'UNIFORM'}>
                  <div class="p-4 rounded-2xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800/50 space-y-3">
                    <div>
                      <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                        Nilai Bobot per Butir Soal (Poin):
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        max="1000"
                        value={bulkUniformWeight()}
                        onInput={(e) => setBulkUniformWeight(Number(e.currentTarget.value) || 1)}
                        class="w-full px-3.5 py-2 rounded-xl border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 font-bold text-sm focus:ring-2 focus:ring-action"
                      />
                    </div>

                    {/* Preset Chips */}
                    <div class="flex items-center gap-2 flex-wrap">
                      <span class="text-[11px] text-secondary-400 font-semibold">Preset Cepat:</span>
                      {[1.0, 2.0, 2.5, 4.0, 5.0, 10.0].map((val) => (
                        <button
                          type="button"
                          onClick={() => setBulkUniformWeight(val)}
                          class={`px-2.5 py-0.5 rounded-full text-xs font-semibold border transition ${
                            bulkUniformWeight() === val
                              ? 'bg-action text-white border-action'
                              : 'bg-secondary-50 dark:bg-secondary-700 text-secondary-700 dark:text-secondary-200 border-secondary-200 hover:bg-secondary-100'
                          }`}
                        >
                          {val} Poin
                        </button>
                      ))}
                    </div>

                    {/* Ringkasan Simulasi */}
                    <div class="p-3 rounded-xl bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-blue-900 dark:text-blue-200 text-xs">
                      📊 <strong>Simulasi Hasil:</strong>{' '}
                      {bulkApplyScope() === 'ALL'
                        ? (examQuestions() || []).length
                        : selectedQuestionIdsForBulk().length}{' '}
                      butir soal × {bulkUniformWeight()} poin ={' '}
                      <strong>
                        {(
                          (bulkApplyScope() === 'ALL'
                            ? (examQuestions() || []).length
                            : selectedQuestionIdsForBulk().length) * bulkUniformWeight()
                        ).toFixed(1)}{' '}
                        Poin Total
                      </strong>
                    </div>
                  </div>
                </Show>

                {/* MODE 2: DISTRIBUTE TOTAL */}
                <Show when={bulkWeightMode() === 'DISTRIBUTE_TOTAL'}>
                  <div class="p-4 rounded-2xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800/50 space-y-3">
                    <div>
                      <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                        Target Total Skor Paket Ujian (Poin):
                      </label>
                      <input
                        type="number"
                        step="1"
                        min="1"
                        max="10000"
                        value={bulkTargetTotal()}
                        onInput={(e) => setBulkTargetTotal(Number(e.currentTarget.value) || 100)}
                        class="w-full px-3.5 py-2 rounded-xl border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 font-bold text-sm focus:ring-2 focus:ring-action"
                      />
                    </div>

                    {/* Preset Chips */}
                    <div class="flex items-center gap-2 flex-wrap">
                      <span class="text-[11px] text-secondary-400 font-semibold">Preset Cepat:</span>
                      {[10, 50, 100, 200, 500].map((val) => (
                        <button
                          type="button"
                          onClick={() => setBulkTargetTotal(val)}
                          class={`px-2.5 py-0.5 rounded-full text-xs font-semibold border transition ${
                            bulkTargetTotal() === val
                              ? 'bg-action text-white border-action'
                              : 'bg-secondary-50 dark:bg-secondary-700 text-secondary-700 dark:text-secondary-200 border-secondary-200 hover:bg-secondary-100'
                          }`}
                        >
                          {val} Poin
                        </button>
                      ))}
                    </div>

                    {/* Ringkasan Simulasi */}
                    <div class="p-3 rounded-xl bg-purple-50/80 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-900 text-purple-900 dark:text-purple-200 text-xs">
                      🎯 <strong>Simulasi Pembagian Rata:</strong> Target {bulkTargetTotal()} poin ÷{' '}
                      {bulkApplyScope() === 'ALL'
                        ? (examQuestions() || []).length
                        : selectedQuestionIdsForBulk().length}{' '}
                      butir ={' '}
                      <strong>
                        {(
                          bulkTargetTotal() /
                          Math.max(
                            1,
                            bulkApplyScope() === 'ALL'
                              ? (examQuestions() || []).length
                              : selectedQuestionIdsForBulk().length,
                          )
                        ).toFixed(2)}{' '}
                        Poin per butir soal
                      </strong>
                    </div>
                  </div>
                </Show>

                {/* MODE 3: CUSTOM TABLE */}
                <Show when={bulkWeightMode() === 'CUSTOM'}>
                  <div class="border border-secondary-200 dark:border-secondary-700 rounded-2xl overflow-hidden bg-white dark:bg-secondary-800/40">
                    <div class="max-h-60 overflow-y-auto">
                      <table class="w-full text-left text-xs">
                        <thead class="bg-secondary-50 dark:bg-secondary-800 text-secondary-600 dark:text-secondary-400 sticky top-0 border-b border-secondary-200 dark:border-secondary-700">
                          <tr>
                            <th class="py-2 px-3 w-12 text-center">#</th>
                            <th class="py-2 px-3">Cuplikan Pertanyaan</th>
                            <th class="py-2 px-3 w-28">Tipe Soal</th>
                            <th class="py-2 px-3 w-28 text-right">Bobot (Poin)</th>
                          </tr>
                        </thead>
                        <tbody class="divide-y divide-secondary-100 dark:divide-secondary-800">
                          <For
                            each={
                              bulkApplyScope() === 'ALL'
                                ? examQuestions() || []
                                : (examQuestions() || []).filter((q) => selectedQuestionIdsForBulk().includes(q.id))
                            }
                          >
                            {(q, idx) => (
                              <tr class="hover:bg-secondary-50/50 dark:hover:bg-secondary-800/20">
                                <td class="py-2 px-3 text-center font-bold text-secondary-500">{idx() + 1}</td>
                                <td class="py-2 px-3 text-secondary-900 dark:text-secondary-100 font-medium truncate max-w-[200px]">
                                  {q.pertanyaan || '-'}
                                </td>
                                <td class="py-2 px-3 text-secondary-500 text-[11px]">{q.tipeSoal}</td>
                                <td class="py-2 px-3 text-right">
                                  <input
                                    type="number"
                                    step="0.1"
                                    min="0.1"
                                    max="1000"
                                    value={customWeightsMap()[q.id] ?? Number(q.bobot) ?? 1.0}
                                    onInput={(e) => {
                                      const val = Number(e.currentTarget.value) || 0;
                                      setCustomWeightsMap({
                                        ...customWeightsMap(),
                                        [q.id]: val,
                                      });
                                    }}
                                    class="w-20 px-2 py-1 rounded-lg border border-secondary-300 dark:border-secondary-600 bg-white dark:bg-secondary-700 text-right font-bold text-secondary-900 dark:text-secondary-100 focus:ring-1 focus:ring-action"
                                  />
                                </td>
                              </tr>
                            )}
                          </For>
                        </tbody>
                      </table>
                    </div>
                  </div>
                </Show>

                {/* Banner Peringatan Auto Re-grading jika paket sudah terpakai di sesi */}
                <Show when={selectedExamForQuestions()?.isUsed}>
                  <div class="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs flex items-center gap-2.5">
                    <span class="text-base">ℹ️</span>
                    <span>
                      <strong>Pemberitahuan Re-Grading Otomatis:</strong> Paket ini sedang/sudah digunakan pada sesi
                      ujian. Pembaruan bobot akan secara otomatis menghitung ulang nilai peserta (re-grading) agar
                      akumulasi nilai sesuai dengan bobot baru.
                    </span>
                  </div>
                </Show>
              </div>

              {/* Footer Tombol Aksi */}
              <div class="flex items-center justify-end gap-2.5 pt-3 border-t border-secondary-100 dark:border-secondary-800 shrink-0">
                <Button
                  variant="secondary"
                  disabled={isSavingBulkWeights()}
                  onClick={() => setShowBulkWeightModal(false)}
                  class="rounded-full text-xs"
                >
                  Batal
                </Button>
                <Button
                  onClick={handleSaveBulkWeights}
                  disabled={isSavingBulkWeights()}
                  class="rounded-full text-xs font-semibold bg-action text-white hover:bg-action-focus px-4 flex items-center gap-1.5"
                >
                  <Show when={isSavingBulkWeights()} fallback={<span>Terapkan Bobot Baru</span>}>
                    <span>Menyimpan & Menghitung Ulang...</span>
                  </Show>
                </Button>
              </div>
            </div>
          </div>
        </Show>

        {/* ======================================================== */}
        {/* MODAL: ATUR ACAK OPSI BUTIR SOAL SECARA MASSAL           */}
        {/* ======================================================== */}
        <Show when={showBulkShuffleModal() && selectedExamForQuestions()}>
          <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
            <div class="max-w-xl w-full max-h-[90vh] bg-pearl dark:bg-secondary-900 rounded-3xl p-6 border border-secondary-200 dark:border-secondary-800 shadow-2xl flex flex-col overflow-hidden">
              <div class="flex items-center justify-between border-b border-secondary-100 dark:border-secondary-800 pb-3 shrink-0">
                <div>
                  <h3 class="text-subheadline font-bold text-secondary-900 dark:text-secondary-100 flex items-center gap-2">
                    <span>🔀</span> Atur Acak Opsi Massal
                  </h3>
                  <p class="text-xs text-secondary-500">
                    Paket: {selectedExamForQuestions()?.judul} • Opsi paket saat ini:{' '}
                    <strong>{selectedExamForQuestions()?.shuffleOptions !== false ? 'Acak' : 'Tetap'}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowBulkShuffleModal(false)}
                  class="text-secondary-400 hover:text-secondary-600 p-1 font-bold text-caption"
                >
                  ✕
                </button>
              </div>

              <div class="flex-1 overflow-y-auto space-y-4 py-4 pr-1 text-xs">
                <div class="p-3 rounded-2xl bg-secondary-50 dark:bg-secondary-800/40 border border-secondary-200 dark:border-secondary-700/80 space-y-2">
                  <div class="font-bold text-secondary-800 dark:text-secondary-200">Terapkan Pengaturan Ke:</div>
                  <div class="flex flex-col sm:flex-row sm:items-center gap-3">
                    <label class="flex items-center gap-2 cursor-pointer font-medium">
                      <input
                        type="radio"
                        name="bulk_shuffle_scope"
                        checked={bulkShuffleScope() === 'ALL'}
                        onChange={() => setBulkShuffleScope('ALL')}
                        class="text-action focus:ring-action"
                      />
                      <span>
                        Semua Butir PG (
                        {
                          (examQuestions() || []).filter(
                            (q) => q.tipeSoal === 'PILIHAN_GANDA' && isShuffleableRawQuestionType(q.rawTipeSoal),
                          ).length
                        }{' '}
                        butir)
                      </span>
                    </label>
                    <label
                      class={`flex items-center gap-2 cursor-pointer font-medium ${selectedQuestionIdsForBulk().length === 0 ? 'opacity-40 cursor-not-allowed' : ''}`}
                    >
                      <input
                        type="radio"
                        name="bulk_shuffle_scope"
                        disabled={selectedQuestionIdsForBulk().length === 0}
                        checked={bulkShuffleScope() === 'SELECTED'}
                        onChange={() => setBulkShuffleScope('SELECTED')}
                        class="text-action focus:ring-action"
                      />
                      <span>Hanya Butir Terpilih ({selectedQuestionIdsForBulk().length} butir)</span>
                    </label>
                  </div>
                </div>

                <div class="space-y-2">
                  <label class="font-bold text-secondary-800 dark:text-secondary-200">Pilih Mode Acak Opsi:</label>
                  <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setBulkShuffleMode('INHERIT')}
                      class={`p-3 rounded-2xl border text-center font-bold transition flex flex-col items-center gap-1 ${
                        bulkShuffleMode() === 'INHERIT'
                          ? 'border-action bg-action/5 text-action dark:text-action-light dark:bg-action/10'
                          : 'border-secondary-200 dark:border-secondary-700 text-secondary-600 hover:bg-secondary-50 dark:hover:bg-secondary-800'
                      }`}
                    >
                      <span class="text-base">↩️</span>
                      <span>Ikuti Paket</span>
                      <span class="text-[10px] font-normal text-secondary-500">Default, tanpa override</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setBulkShuffleMode('SHUFFLE')}
                      class={`p-3 rounded-2xl border text-center font-bold transition flex flex-col items-center gap-1 ${
                        bulkShuffleMode() === 'SHUFFLE'
                          ? 'border-violet-500 bg-violet-50 text-violet-700 dark:bg-violet-950/30 dark:text-violet-300'
                          : 'border-secondary-200 dark:border-secondary-700 text-secondary-600 hover:bg-secondary-50 dark:hover:bg-secondary-800'
                      }`}
                    >
                      <span class="text-base">🔀</span>
                      <span>Selalu Acak</span>
                      <span class="text-[10px] font-normal text-secondary-500">Override paket</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setBulkShuffleMode('FIXED')}
                      class={`p-3 rounded-2xl border text-center font-bold transition flex flex-col items-center gap-1 ${
                        bulkShuffleMode() === 'FIXED'
                          ? 'border-secondary-500 bg-secondary-100 text-secondary-800 dark:bg-secondary-800 dark:text-secondary-200'
                          : 'border-secondary-200 dark:border-secondary-700 text-secondary-600 hover:bg-secondary-50 dark:hover:bg-secondary-800'
                      }`}
                    >
                      <span class="text-base">⏹️</span>
                      <span>Tidak Diacak</span>
                      <span class="text-[10px] font-normal text-secondary-500">Urutan tetap</span>
                    </button>
                  </div>
                  <p class="text-[11px] text-secondary-500">
                    Hanya berlaku untuk soal pilihan ganda. Soal Benar/Salah, esai, dan isian singkat tidak terpengaruh.
                    Soal terpilih yang bukan pilihan ganda akan dilewati.
                  </p>
                </div>

                <Show when={selectedExamForQuestions()?.isUsed}>
                  <div class="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2.5">
                    <span class="text-base">ℹ️</span>
                    <span>
                      Paket ini sudah digunakan pada sesi ujian. Perubahan tidak mengubah nilai, tetapi urutan opsi pada
                      attempt yang sedang berjalan dapat berubah saat peserta memuat ulang.
                    </span>
                  </div>
                </Show>
              </div>

              <div class="flex items-center justify-end gap-2.5 pt-3 border-t border-secondary-100 dark:border-secondary-800 shrink-0">
                <Button
                  variant="secondary"
                  disabled={isSavingBulkShuffle()}
                  onClick={() => setShowBulkShuffleModal(false)}
                  class="rounded-full text-xs"
                >
                  Batal
                </Button>
                <Button
                  onClick={handleSaveBulkShuffle}
                  disabled={isSavingBulkShuffle()}
                  class="rounded-full text-xs font-semibold bg-action text-white hover:bg-action-focus px-4 flex items-center gap-1.5"
                >
                  <Show when={isSavingBulkShuffle()} fallback={<span>Terapkan Pengaturan</span>}>
                    <span>Menyimpan...</span>
                  </Show>
                </Button>
              </div>
            </div>
          </div>
        </Show>

        {/* ======================================================== */}
        {/* MODAL: KUNCI URUTAN BUTIR SOAL SECARA MASSAL             */}
        {/* ======================================================== */}
        <Show when={showBulkPinOrderModal() && selectedExamForQuestions()}>
          <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
            <div class="max-w-xl w-full max-h-[90vh] bg-pearl dark:bg-secondary-900 rounded-3xl p-6 border border-secondary-200 dark:border-secondary-800 shadow-2xl flex flex-col overflow-hidden">
              <div class="flex items-center justify-between border-b border-secondary-100 dark:border-secondary-800 pb-3 shrink-0">
                <div>
                  <h3 class="text-subheadline font-bold text-secondary-900 dark:text-secondary-100 flex items-center gap-2">
                    <span>🔒</span> Kunci Urutan Soal Massal
                  </h3>
                  <p class="text-xs text-secondary-500">
                    Paket: {selectedExamForQuestions()?.judul} • Acak urutan paket:{' '}
                    <strong>{selectedExamForQuestions()?.shuffleQuestions !== false ? 'Aktif' : 'Nonaktif'}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowBulkPinOrderModal(false)}
                  class="text-secondary-400 hover:text-secondary-600 p-1 font-bold text-caption"
                >
                  ✕
                </button>
              </div>

              <div class="flex-1 overflow-y-auto space-y-4 py-4 pr-1 text-xs">
                <div class="p-3 rounded-2xl bg-secondary-50 dark:bg-secondary-800/40 border border-secondary-200 dark:border-secondary-700/80 space-y-2">
                  <div class="font-bold text-secondary-800 dark:text-secondary-200">Terapkan Pengaturan Ke:</div>
                  <div class="flex flex-col sm:flex-row sm:items-center gap-3">
                    <label class="flex items-center gap-2 cursor-pointer font-medium">
                      <input
                        type="radio"
                        name="bulk_pin_scope"
                        checked={bulkPinScope() === 'ALL'}
                        onChange={() => setBulkPinScope('ALL')}
                        class="text-action focus:ring-action"
                      />
                      <span>Semua Butir Soal ({(examQuestions() || []).length} butir)</span>
                    </label>
                    <label
                      class={`flex items-center gap-2 cursor-pointer font-medium ${selectedQuestionIdsForBulk().length === 0 ? 'opacity-40 cursor-not-allowed' : ''}`}
                    >
                      <input
                        type="radio"
                        name="bulk_pin_scope"
                        disabled={selectedQuestionIdsForBulk().length === 0}
                        checked={bulkPinScope() === 'SELECTED'}
                        onChange={() => setBulkPinScope('SELECTED')}
                        class="text-action focus:ring-action"
                      />
                      <span>Hanya Butir Terpilih ({selectedQuestionIdsForBulk().length} butir)</span>
                    </label>
                  </div>
                </div>

                <div class="space-y-2">
                  <label class="font-bold text-secondary-800 dark:text-secondary-200">Pilih Mode Urutan:</label>
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setBulkPinValue(true)}
                      class={`p-3 rounded-2xl border text-center font-bold transition flex flex-col items-center gap-1 ${
                        bulkPinValue()
                          ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/30 dark:text-amber-300'
                          : 'border-secondary-200 dark:border-secondary-700 text-secondary-600 hover:bg-secondary-50 dark:hover:bg-secondary-800'
                      }`}
                    >
                      <span class="text-base">🔒</span>
                      <span>Kunci Posisi</span>
                      <span class="text-[10px] font-normal text-secondary-500">
                        Tetap di posisi asli, tidak ikut diacak
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setBulkPinValue(false)}
                      class={`p-3 rounded-2xl border text-center font-bold transition flex flex-col items-center gap-1 ${
                        !bulkPinValue()
                          ? 'border-action bg-action/5 text-action dark:text-action-light dark:bg-action/10'
                          : 'border-secondary-200 dark:border-secondary-700 text-secondary-600 hover:bg-secondary-50 dark:hover:bg-secondary-800'
                      }`}
                    >
                      <span class="text-base">↩️</span>
                      <span>Ikuti Paket</span>
                      <span class="text-[10px] font-normal text-secondary-500">Lepas kunci, ikut acak paket</span>
                    </button>
                  </div>
                  <p class="text-[11px] text-secondary-500">
                    Soal yang dikunci mempertahankan posisinya pada urutan asli. Soal yang saling berkaitan sebaiknya
                    juga dikelompokkan lewat Topik/Wacana agar selalu berdampingan.
                  </p>
                </div>

                <Show when={selectedExamForQuestions()?.shuffleQuestions === false}>
                  <div class="p-3 rounded-2xl bg-sky-50 dark:bg-sky-950/40 border border-sky-300 dark:border-sky-800 text-sky-900 dark:text-sky-200 text-xs flex items-start gap-2.5">
                    <span class="text-base">ℹ️</span>
                    <span>
                      Paket ini tidak mengacak urutan soal. Pengaturan kunci tetap disimpan dan akan berlaku jika acak
                      urutan paket diaktifkan.
                    </span>
                  </div>
                </Show>

                <Show when={selectedExamForQuestions()?.isUsed}>
                  <div class="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2.5">
                    <span class="text-base">ℹ️</span>
                    <span>
                      Perubahan kunci urutan berlaku untuk attempt baru. Attempt yang sedang berjalan tetap memakai
                      urutan yang sudah tersimpan.
                    </span>
                  </div>
                </Show>
              </div>

              <div class="flex items-center justify-end gap-2.5 pt-3 border-t border-secondary-100 dark:border-secondary-800 shrink-0">
                <Button
                  variant="secondary"
                  disabled={isSavingBulkPin()}
                  onClick={() => setShowBulkPinOrderModal(false)}
                  class="rounded-full text-xs"
                >
                  Batal
                </Button>
                <Button
                  onClick={handleSaveBulkPinOrder}
                  disabled={isSavingBulkPin()}
                  class="rounded-full text-xs font-semibold bg-action text-white hover:bg-action-focus px-4 flex items-center gap-1.5"
                >
                  <Show when={isSavingBulkPin()} fallback={<span>Terapkan Pengaturan</span>}>
                    <span>Menyimpan...</span>
                  </Show>
                </Button>
              </div>
            </div>
          </div>
        </Show>

        {/* ======================================================== */}
        {/* MODAL: GESER URUTAN BUTIR SOAL SECARA MASSAL             */}
        {/* ======================================================== */}
        <Show when={showBulkReorderModal() && selectedExamForQuestions()}>
          <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
            <div class="max-w-lg w-full max-h-[90vh] bg-pearl dark:bg-secondary-900 rounded-3xl p-6 border border-secondary-200 dark:border-secondary-800 shadow-2xl flex flex-col overflow-hidden">
              <div class="flex items-center justify-between border-b border-secondary-100 dark:border-secondary-800 pb-3 shrink-0">
                <div>
                  <h3 class="text-subheadline font-bold text-secondary-900 dark:text-secondary-100 flex items-center gap-2">
                    <span>↕️</span> Geser Urutan Soal
                  </h3>
                  <p class="text-xs text-secondary-500">
                    {selectedQuestionCount()} butir terpilih akan dipindahkan sebagai satu blok; urutan relatif di
                    antara soal terpilih dipertahankan.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowBulkReorderModal(false)}
                  class="text-secondary-400 hover:text-secondary-600 p-1 font-bold text-caption"
                >
                  ✕
                </button>
              </div>

              <div class="flex-1 overflow-y-auto space-y-4 py-4 pr-1 text-xs">
                <div class="p-3 rounded-2xl bg-secondary-50 dark:bg-secondary-800/40 border border-secondary-200 dark:border-secondary-700/80">
                  <div class="font-semibold text-secondary-700 dark:text-secondary-300">
                    Posisi saat ini: <span class="font-mono">{selectedQuestionPositions().join(', ')}</span>
                  </div>
                  <div class="text-[11px] text-secondary-500 mt-0.5">
                    Total {(examQuestions() || []).length} butir. Posisi target yang tersedia 1–
                    {reorderMaxStart()}.
                  </div>
                </div>

                <div class="space-y-2">
                  <label class="font-bold text-secondary-800 dark:text-secondary-200">Pindahkan blok ke posisi:</label>
                  <div class="flex items-center gap-2 flex-wrap">
                    <input
                      type="number"
                      min="1"
                      max={reorderMaxStart()}
                      value={bulkReorderTarget()}
                      onInput={(e) => setBulkReorderTarget(Number(e.currentTarget.value) || 1)}
                      class="w-24 px-3 py-2 text-center font-bold text-sm rounded-xl border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-white focus:ring-2 focus:ring-action focus:border-action"
                    />
                    <button
                      type="button"
                      onClick={() => setBulkReorderTarget(1)}
                      class="px-3 py-1.5 rounded-full text-xs font-semibold border border-secondary-200 dark:border-secondary-700 hover:bg-secondary-100 dark:hover:bg-secondary-800 transition"
                    >
                      ⤒ Paling Atas
                    </button>
                    <button
                      type="button"
                      onClick={() => setBulkReorderTarget(reorderMaxStart())}
                      class="px-3 py-1.5 rounded-full text-xs font-semibold border border-secondary-200 dark:border-secondary-700 hover:bg-secondary-100 dark:hover:bg-secondary-800 transition"
                    >
                      ⤓ Paling Bawah
                    </button>
                  </div>
                  <p class="text-[11px] text-secondary-500">
                    Blok akan menempati posisi{' '}
                    <strong class="font-mono">
                      {Math.min(Math.max(Number(bulkReorderTarget()) || 1, 1), reorderMaxStart())}–
                      {Math.min(Math.max(Number(bulkReorderTarget()) || 1, 1), reorderMaxStart()) +
                        selectedQuestionCount() -
                        1}
                    </strong>
                    .
                  </p>
                  <p class="text-[10px] text-secondary-400">
                    Jika butir tergabung dalam Topik/Wacana, urutan di portal mengikuti posisi grup (lihat Simulasi).
                  </p>
                </div>

                <Show when={selectedExamForQuestions()?.isUsed}>
                  <div class="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2.5">
                    <span class="text-base">ℹ️</span>
                    <span>
                      Perubahan urutan berlaku untuk attempt baru. Attempt yang sedang berjalan tetap memakai urutan
                      yang sudah tersimpan.
                    </span>
                  </div>
                </Show>
              </div>

              <div class="flex items-center justify-end gap-2.5 pt-3 border-t border-secondary-100 dark:border-secondary-800 shrink-0">
                <Button
                  variant="secondary"
                  disabled={isSavingBulkReorder()}
                  onClick={() => setShowBulkReorderModal(false)}
                  class="rounded-full text-xs"
                >
                  Batal
                </Button>
                <Button
                  onClick={handleSaveBulkReorder}
                  disabled={isSavingBulkReorder()}
                  class="rounded-full text-xs font-semibold bg-action text-white hover:bg-action-focus px-4 flex items-center gap-1.5"
                >
                  <Show when={isSavingBulkReorder()} fallback={<span>Pindahkan</span>}>
                    <span>Menyimpan...</span>
                  </Show>
                </Button>
              </div>
            </div>
          </div>
        </Show>

        {/* ======================================================== */}
        {/* MODAL: SIMULASI / PRATINJAU PAKET SOAL                   */}
        {/* ======================================================== */}
        <Show when={showExamPreviewModal() && previewExam()}>
          {(() => {
            const currentQ = () => previewQuestions()[previewActiveIndex()];
            const totalQ = () => previewQuestions().length;
            const answeredCount = () =>
              Object.keys(previewAnswers()).filter((k) => (previewAnswers()[Number(k)] || '').trim().length > 0).length;
            const flaggedCount = () => Object.values(previewFlagged()).filter(Boolean).length;

            return (
              <div class="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/75 backdrop-blur-md animate-fade-in">
                <div class="max-w-6xl w-full h-[94vh] bg-pearl dark:bg-secondary-900 rounded-3xl border border-secondary-200 dark:border-secondary-800 shadow-2xl flex flex-col overflow-hidden">
                  {/* Top Bar Header Simulasi */}
                  <div class="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-secondary-200 dark:border-secondary-800 bg-white/80 dark:bg-secondary-850/80 backdrop-blur shrink-0">
                    <div class="flex items-center gap-3 min-w-0">
                      <span class="w-8 h-8 rounded-full bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 flex items-center justify-center font-bold text-sm shrink-0">
                        🎮
                      </span>
                      <div class="min-w-0">
                        <div class="flex items-center gap-2 flex-wrap">
                          <h3 class="text-sm font-bold text-secondary-900 dark:text-secondary-100 truncate">
                            Simulasi Ujian: {previewExam()?.judul}
                          </h3>
                          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 shrink-0">
                            Mode Pratinjau
                          </span>
                        </div>
                        <p class="text-[11px] text-secondary-500 flex items-center gap-2 flex-wrap mt-0.5">
                          <span>Kode: {previewExam()?.kode || previewExam()?.kodeUjian}</span>
                          <span>•</span>
                          <span>⏳ Durasi: {previewExam()?.durasiMenit || 60}m</span>
                          <span>•</span>
                          <span>🎯 Passing Grade: {previewExam()?.passingGrade || 65}</span>
                          <span>•</span>
                          <span>📝 {totalQ()} Butir Soal</span>
                        </p>
                      </div>
                    </div>

                    {/* Toolbar Kontrol: Zoom KaTeX, Acak dlm Grup, Toggle Kunci, Toggle Navigasi, Close */}
                    <div class="flex items-center gap-2 flex-wrap">
                      {/* Kontrol Skala Rumus Matematika */}
                      <div class="flex items-center gap-0.5 bg-secondary-100 dark:bg-secondary-800 p-0.5 rounded-xl border border-secondary-200 dark:border-secondary-700">
                        <button
                          type="button"
                          onClick={() => setMathScale(mathScale() - 0.15)}
                          class="w-6 h-6 rounded-lg flex items-center justify-center text-xs font-bold text-secondary-600 dark:text-secondary-300 hover:bg-white dark:hover:bg-secondary-700 active:scale-95 transition"
                          title="Perkecil Rumus (A-)"
                        >
                          A-
                        </button>
                        <button
                          type="button"
                          onClick={cycleMathScale}
                          class="px-1.5 h-6 rounded-lg flex items-center justify-center text-[10px] font-mono font-bold text-secondary-700 dark:text-secondary-200 hover:bg-white dark:hover:bg-secondary-700 transition"
                          title="Siklus Ukuran Rumus"
                        >
                          {Math.round(mathScale() * 100)}%
                        </button>
                        <button
                          type="button"
                          onClick={() => setMathScale(mathScale() + 0.15)}
                          class="w-6 h-6 rounded-lg flex items-center justify-center text-xs font-bold text-secondary-600 dark:text-secondary-300 hover:bg-white dark:hover:bg-secondary-700 active:scale-95 transition"
                          title="Perbesar Rumus (A+)"
                        >
                          A+
                        </button>
                      </div>

                      <Show when={totalQ() > 1}>
                        <button
                          type="button"
                          onClick={togglePreviewGroupShuffle}
                          class={`px-3 py-1.5 rounded-full text-xs font-semibold border transition active:scale-95 flex items-center gap-1.5 ${
                            previewShuffled()
                              ? 'bg-indigo-50 text-indigo-800 border-indigo-300 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800'
                              : 'bg-secondary-100 text-secondary-700 border-secondary-200 dark:bg-secondary-800 dark:text-secondary-300 dark:border-secondary-700'
                          }`}
                          title="Simulasikan pengacakan soal hanya di dalam masing-masing grup wacana"
                        >
                          <span>{previewShuffled() ? '↺ Urutan Asli' : '🔀 Simulasi Acak Grup'}</span>
                        </button>
                      </Show>

                      {/* Toggle Mode Peserta vs Mode Pengampu (Kunci & Rubrik) */}
                      <button
                        type="button"
                        onClick={() => setPreviewShowTeacherKey(!previewShowTeacherKey())}
                        class={`px-3 py-1.5 rounded-full text-xs font-semibold border transition active:scale-95 flex items-center gap-1.5 ${
                          previewShowTeacherKey()
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                            : 'bg-secondary-100 text-secondary-700 border-secondary-200 dark:bg-secondary-800 dark:text-secondary-300 dark:border-secondary-700'
                        }`}
                        title="Tampilkan atau sembunyikan kunci jawaban & rubrik penilaian dosen"
                      >
                        <span>{previewShowTeacherKey() ? '👁️‍🗨️ Kunci & Rubrik: AKTIF' : '🙈 Mode Ujian Siswa'}</span>
                      </button>

                      {/* Toggle Palet Navigasi Soal agar tidak menutupi lembar soal */}
                      <button
                        type="button"
                        onClick={() => setShowPreviewPalette(!showPreviewPalette())}
                        aria-expanded={showPreviewPalette()}
                        class={`px-3 py-1.5 rounded-full text-xs font-semibold border transition active:scale-95 flex items-center gap-1.5 ${
                          showPreviewPalette()
                            ? 'bg-action/10 text-action border-action/30 dark:text-action-ondark'
                            : 'bg-secondary-100 text-secondary-700 border-secondary-200 dark:bg-secondary-800 dark:text-secondary-300 dark:border-secondary-700'
                        }`}
                        title="Tampilkan atau sembunyikan panel navigasi nomor soal"
                      >
                        <span>🧭 {showPreviewPalette() ? 'Sembunyikan Navigasi' : 'Navigasi Soal'}</span>
                      </button>

                      {/* Tombol Tutup */}
                      <button
                        type="button"
                        onClick={() => setShowExamPreviewModal(false)}
                        class="px-3 py-1.5 rounded-full bg-secondary-100 hover:bg-secondary-200 dark:bg-secondary-800 dark:hover:bg-secondary-700 text-secondary-700 dark:text-secondary-200 text-xs font-semibold transition active:scale-95"
                      >
                        ✕ Keluar
                      </button>
                    </div>
                  </div>

                  {/* Main Container: Split 2 Kolom */}
                  <Show
                    when={!loadingPreviewQuestions()}
                    fallback={
                      <div class="flex-1 flex items-center justify-center text-secondary-400 text-xs">
                        Memuat naskah soal simulasi...
                      </div>
                    }
                  >
                    <Show
                      when={totalQ() > 0}
                      fallback={
                        <div class="flex-1 flex flex-col items-center justify-center p-8 text-center text-secondary-400 space-y-2">
                          <span class="text-3xl">📭</span>
                          <p class="font-bold text-sm text-secondary-700 dark:text-secondary-300">
                            Paket soal ini masih kosong.
                          </p>
                          <p class="text-xs">
                            Silakan tambahkan butir soal secara manual atau impor dari dokumen terlebih dahulu.
                          </p>
                        </div>
                      }
                    >
                      <div class="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
                        {/* Kolom Kiri: Lembar Pengerjaan Soal Aktif + Footer Navigasi Sticky */}
                        <div class="flex-1 min-h-0 min-w-0 flex flex-col lg:border-r border-secondary-200 dark:border-secondary-800">
                          <div class="flex-1 min-h-0 overflow-y-auto overflow-x-auto p-4 sm:p-6 space-y-4">
                            {/* Header Butir Soal */}
                            <div class="flex items-center justify-between pb-3 border-b border-secondary-100 dark:border-secondary-800">
                              <div class="flex items-center gap-2 flex-wrap">
                                <span class="px-3 py-1 rounded-full bg-secondary-900 text-white dark:bg-secondary-100 dark:text-secondary-900 font-bold text-xs">
                                  Soal No. {previewActiveIndex() + 1}
                                </span>
                                <span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                                  {currentQ()?.tipeSoal}
                                </span>
                                <span class="text-xs text-secondary-500 font-semibold">
                                  Bobot: {currentQ()?.bobot} Poin
                                </span>

                                <Show when={currentQ()?.scoringMode === 'ALL_CORRECT'}>
                                  <span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                                    🎁 Semua Benar
                                  </span>
                                </Show>
                                <Show when={currentQ()?.scoringMode === 'VOID'}>
                                  <span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                                    🚫 Diabaikan (Max=0)
                                  </span>
                                </Show>
                                <Show when={currentQ()?.topicNama}>
                                  <span class="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300">
                                    📂 {currentQ()?.topicNama}
                                  </span>
                                </Show>
                              </div>

                              <button
                                type="button"
                                onClick={() => {
                                  const id = currentQ()?.id;
                                  if (id) {
                                    setPreviewFlagged({
                                      ...previewFlagged(),
                                      [id]: !previewFlagged()[id],
                                    });
                                  }
                                }}
                                class={`px-3 py-1 rounded-full text-xs font-semibold border transition active:scale-95 flex items-center gap-1.5 ${
                                  currentQ() && previewFlagged()[currentQ()!.id]
                                    ? 'bg-amber-100 text-amber-900 border-amber-400 dark:bg-amber-950/60 dark:text-amber-200'
                                    : 'bg-secondary-50 text-secondary-600 border-secondary-200 dark:bg-secondary-800 dark:text-secondary-400'
                                }`}
                              >
                                <span>
                                  {currentQ() && previewFlagged()[currentQ()!.id] ? '🚩 Ragu-ragu' : '🏳️ Tandai Ragu'}
                                </span>
                              </button>
                            </div>

                            {/* Wacana Stimulus (Jika ada) */}
                            <Show when={currentQ()?.passageJudul}>
                              <div class="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 space-y-2">
                                <div class="flex items-center gap-2 text-amber-900 dark:text-amber-200 font-bold text-xs">
                                  <span>📖</span>
                                  <span>Wacana Stimulus: {currentQ()?.passageJudul}</span>
                                </div>
                                <div class="text-xs text-secondary-800 dark:text-secondary-200 leading-relaxed bg-white/70 dark:bg-secondary-900/70 p-3 rounded-xl border border-amber-100 dark:border-amber-950">
                                  <MarkdownViewer content={currentQ()?.passageKonten || ''} imagePreset="question" />
                                </div>
                              </div>
                            </Show>

                            {/* Teks Pertanyaan Soal */}
                            <div class="p-4 rounded-2xl bg-white dark:bg-secondary-800/60 border border-secondary-200 dark:border-secondary-700/80 shadow-sm text-xs sm:text-sm text-secondary-900 dark:text-secondary-100 leading-relaxed space-y-2">
                              <div class="font-semibold text-secondary-400 uppercase text-[10px] tracking-wider">
                                Isi Pertanyaan:
                              </div>
                              <MarkdownViewer content={currentQ()?.pertanyaan || ''} imagePreset="question" />
                            </div>

                            {/* Lembar Jawaban Interaktif */}
                            {/* PILIHAN GANDA */}
                            <Show when={currentQ()?.tipeSoal === 'PILIHAN_GANDA'}>
                              <div class="space-y-2 pt-2">
                                <div class="font-semibold text-secondary-700 dark:text-secondary-300 text-xs">
                                  Pilihan Jawaban Peserta:
                                </div>
                                <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                  <For each={currentQ()?.opsi || []}>
                                    {(op, idx) => {
                                      const displayLetter = () => String.fromCharCode(65 + idx());
                                      const optionAnswerValue = () => (op.id ? String(op.id) : op.label);
                                      const isSelected = () =>
                                        previewAnswers()[currentQ()!.id] === optionAnswerValue() ||
                                        previewAnswers()[currentQ()!.id] === op.label;
                                      const isKey = () => {
                                        if (!previewShowTeacherKey()) return false;
                                        if (op.isCorrect !== undefined) return Boolean(op.isCorrect);
                                        const keys = (currentQ()?.kunciJawaban || '')
                                          .split(',')
                                          .map((s) => s.trim().toUpperCase())
                                          .filter(Boolean);
                                        return keys.includes(op.label.toUpperCase());
                                      };

                                      return (
                                        <div
                                          onClick={() => {
                                            setPreviewAnswers({
                                              ...previewAnswers(),
                                              [currentQ()!.id]: optionAnswerValue(),
                                            });
                                          }}
                                          class={`p-3.5 rounded-2xl border-2 transition cursor-pointer flex items-start gap-3 ${
                                            isKey()
                                              ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/40'
                                              : isSelected()
                                                ? 'border-action bg-action/5 dark:bg-action/10 shadow-sm'
                                                : 'border-secondary-200 dark:border-secondary-700/80 bg-white dark:bg-secondary-800/40 hover:bg-secondary-50'
                                          }`}
                                        >
                                          <div
                                            class={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs shrink-0 transition mt-0.5 ${
                                              isKey()
                                                ? 'bg-emerald-600 text-white'
                                                : isSelected()
                                                  ? 'bg-action text-white'
                                                  : 'bg-secondary-100 dark:bg-secondary-700 text-secondary-700 dark:text-secondary-300'
                                            }`}
                                          >
                                            {displayLetter()}
                                          </div>
                                          <div class="flex-1 min-w-0 text-xs text-secondary-900 dark:text-secondary-100">
                                            <MarkdownViewer content={op.text} imagePreset="option" />
                                          </div>
                                          <Show when={isKey()}>
                                            <span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200 shrink-0 self-start mt-1">
                                              ✓ Kunci Jawaban
                                            </span>
                                          </Show>
                                        </div>
                                      );
                                    }}
                                  </For>
                                </div>
                              </div>
                            </Show>

                            {/* ISIAN SINGKAT */}
                            <Show when={currentQ()?.tipeSoal === 'ISIAN_SINGKAT'}>
                              <div class="space-y-3 pt-2">
                                <div class="font-semibold text-secondary-700 dark:text-secondary-300 text-xs">
                                  Lembar Jawaban Isian Singkat:
                                </div>
                                <input
                                  type="text"
                                  placeholder="Ketik simulasi jawaban isian singkat di sini..."
                                  value={previewAnswers()[currentQ()!.id] || ''}
                                  onInput={(e) => {
                                    setPreviewAnswers({
                                      ...previewAnswers(),
                                      [currentQ()!.id]: e.currentTarget.value,
                                    });
                                  }}
                                  class="w-full px-4 py-2.5 rounded-xl border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs font-medium focus:ring-2 focus:ring-action"
                                />

                                {/* Box Kunci Jawaban & Validasi untuk Dosen */}
                                <Show when={previewShowTeacherKey()}>
                                  <div class="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs space-y-1">
                                    <div class="font-bold flex items-center gap-1">
                                      <span>🔑</span> Kunci Jawaban Resmi:
                                    </div>
                                    <div class="font-mono font-bold bg-white/80 dark:bg-emerald-900/40 p-2 rounded-lg border border-emerald-300 dark:border-emerald-700">
                                      {currentQ()?.kunciJawaban || 'Belum ada alternatif kunci yang dimasukkan.'}
                                    </div>
                                    <p class="text-[11px] text-emerald-700 dark:text-emerald-300">
                                      Koreksi otomatis mengabaikan huruf kapital dan spasi (*Levenshtein distance
                                      similarity*).
                                    </p>
                                  </div>
                                </Show>
                              </div>
                            </Show>

                            {/* ESAI */}
                            <Show when={currentQ()?.tipeSoal === 'ESAI'}>
                              <div class="space-y-3 pt-2">
                                <div class="font-semibold text-secondary-700 dark:text-secondary-300 text-xs">
                                  Lembar Jawaban Uraian / Esai Peserta:
                                </div>
                                <textarea
                                  rows={4}
                                  placeholder="Tuliskan lembar jawaban esai di sini..."
                                  spellcheck={false}
                                  autocorrect="off"
                                  autocapitalize="off"
                                  autocomplete="off"
                                  value={previewAnswers()[currentQ()!.id] || ''}
                                  onInput={(e) => {
                                    setPreviewAnswers({
                                      ...previewAnswers(),
                                      [currentQ()!.id]: e.currentTarget.value,
                                    });
                                  }}
                                  class="w-full px-4 py-3 rounded-xl border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs font-normal focus:ring-2 focus:ring-action leading-relaxed"
                                />

                                {/* Box Rubrik Pedoman Penskoran untuk Dosen */}
                                <Show when={previewShowTeacherKey()}>
                                  <div class="p-3.5 rounded-xl bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800 text-purple-900 dark:text-purple-200 text-xs space-y-2">
                                    <div class="font-bold flex items-center gap-1.5">
                                      <span>📑</span> Pedoman & Rubrik Penskoran Esai:
                                    </div>
                                    <Show
                                      when={currentQ()?.rubrikPenskoran}
                                      fallback={
                                        <div class="italic text-secondary-400">
                                          Belum ada rubrik pedoman penskoran yang disusun.
                                        </div>
                                      }
                                    >
                                      <div class="bg-white/80 dark:bg-secondary-900/60 p-3 rounded-xl border border-purple-200 dark:border-purple-800 leading-relaxed text-secondary-800 dark:text-secondary-200">
                                        <MarkdownViewer
                                          content={currentQ()?.rubrikPenskoran || ''}
                                          imagePreset="question"
                                        />
                                      </div>
                                    </Show>
                                  </div>
                                </Show>
                              </div>
                            </Show>
                          </div>

                          {/* Navigasi Bawah: Terpisah dari area scroll soal agar tidak tertutup atau mendorong soal */}
                          <div class="shrink-0 flex items-center justify-between gap-2 px-4 sm:px-6 py-3 border-t border-secondary-200 dark:border-secondary-800 bg-white/85 dark:bg-secondary-900/95 backdrop-blur">
                            <button
                              type="button"
                              disabled={previewActiveIndex() === 0}
                              onClick={() => setPreviewActiveIndex(previewActiveIndex() - 1)}
                              class="px-4 py-2 rounded-full border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 hover:bg-secondary-50 text-secondary-700 dark:text-secondary-300 text-xs font-semibold disabled:opacity-30 disabled:cursor-not-allowed transition active:scale-95 flex items-center gap-1.5"
                            >
                              <span>◀</span>
                              <span>Soal Sebelumnya</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setShowPreviewPalette(!showPreviewPalette())}
                              aria-expanded={showPreviewPalette()}
                              class={`px-3 py-1.5 rounded-full text-xs font-semibold border transition active:scale-95 flex items-center gap-1.5 ${
                                showPreviewPalette()
                                  ? 'bg-action/10 text-action border-action/30 dark:text-action-ondark'
                                  : 'bg-secondary-100 text-secondary-700 border-secondary-200 dark:bg-secondary-800 dark:text-secondary-300 dark:border-secondary-700'
                              }`}
                              title="Tampilkan atau sembunyikan panel navigasi nomor soal"
                            >
                              <span>🧭</span>
                              <span>
                                {previewActiveIndex() + 1} / {totalQ()}
                              </span>
                            </button>

                            <button
                              type="button"
                              disabled={previewActiveIndex() === totalQ() - 1}
                              onClick={() => setPreviewActiveIndex(previewActiveIndex() + 1)}
                              class="px-4 py-2 rounded-full bg-action hover:bg-action-focus text-white text-xs font-semibold disabled:opacity-30 disabled:cursor-not-allowed transition active:scale-95 flex items-center gap-1.5"
                            >
                              <span>Soal Selanjutnya</span>
                              <span>▶</span>
                            </button>
                          </div>
                        </div>

                        {/* Kolom Kanan / Panel Navigasi: Dapat disembunyikan dan dibatasi tinggi pada layar kecil */}
                        <Show when={showPreviewPalette()}>
                          <div class="w-full lg:w-72 xl:w-80 shrink-0 max-h-[34vh] lg:max-h-none min-h-0 border-t lg:border-t-0 border-secondary-200 dark:border-secondary-800 bg-secondary-50/90 dark:bg-secondary-850/80 p-4 sm:p-5 flex flex-col justify-between overflow-y-auto space-y-4">
                            <div class="space-y-4">
                              <div class="flex items-center justify-between gap-2 border-b border-secondary-200 dark:border-secondary-700/80 pb-2.5">
                                <span class="font-bold text-secondary-800 dark:text-secondary-200 text-xs flex items-center gap-1.5">
                                  <span>🧭</span> Palet Navigasi Soal
                                </span>
                                <div class="flex items-center gap-2 shrink-0">
                                  <span class="text-[11px] text-secondary-400 font-semibold font-mono">
                                    {totalQ()} Soal
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setShowPreviewPalette(false)}
                                    class="px-2 py-0.5 rounded-full text-[11px] font-semibold text-secondary-500 hover:text-secondary-800 dark:hover:text-secondary-200 bg-white hover:bg-secondary-100 dark:bg-secondary-800 dark:hover:bg-secondary-700 border border-secondary-200 dark:border-secondary-700 transition active:scale-95"
                                    title="Sembunyikan panel navigasi soal"
                                  >
                                    ✕ Tutup
                                  </button>
                                </div>
                              </div>

                              {/* Grid Nomor Soal (Tersegmentasi per Kelompok/Topik & Wacana bila ada) */}
                              {(() => {
                                const renderPreviewNavBtn = (qItem: CbtQuestionItem, qIdx: number) => {
                                  const isActive = () => previewActiveIndex() === qIdx;
                                  const isAnswered = () => (previewAnswers()[qItem.id] || '').trim().length > 0;
                                  const isFlagged = () => previewFlagged()[qItem.id];
                                  const groupLabel = qItem.topicNama || qItem.passageJudul || qItem.tipeSoal;

                                  return (
                                    <button
                                      type="button"
                                      onClick={() => setPreviewActiveIndex(qIdx)}
                                      class={`h-9 rounded-xl font-bold text-xs flex items-center justify-center transition active:scale-95 relative ${
                                        isActive()
                                          ? 'bg-action text-white ring-2 ring-action ring-offset-2 dark:ring-offset-secondary-900 shadow-md'
                                          : isFlagged()
                                            ? 'bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950/60 dark:text-amber-200'
                                            : isAnswered()
                                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-200'
                                              : 'bg-white dark:bg-secondary-800 border border-secondary-200 dark:border-secondary-700 text-secondary-700 dark:text-secondary-300 hover:bg-secondary-100'
                                      }`}
                                      title={`Soal No. ${qIdx + 1} (${groupLabel}, ${qItem.bobot} Poin)`}
                                    >
                                      <span>{qIdx + 1}</span>
                                      <Show when={isFlagged()}>
                                        <span class="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-amber-500" />
                                      </Show>
                                    </button>
                                  );
                                };

                                const grouped = () =>
                                  groupQuestionsForPalette(previewQuestions(), (q) => resolveQuestionGroupMeta(q));

                                return (
                                  <Show
                                    when={grouped().hasPassageGroups}
                                    fallback={
                                      <div class="grid grid-cols-5 gap-2">
                                        <For each={previewQuestions()}>
                                          {(qItem, qIdx) => renderPreviewNavBtn(qItem, qIdx())}
                                        </For>
                                      </div>
                                    }
                                  >
                                    <div class="space-y-2.5">
                                      <For each={grouped().groups}>
                                        {(group) => {
                                          const isActiveGroup = () =>
                                            group.items.some((entry) => entry.globalIndex === previewActiveIndex());
                                          const answeredInGroup = () =>
                                            group.items.filter(
                                              (entry) => (previewAnswers()[entry.item.id] || '').trim().length > 0,
                                            ).length;
                                          const rangeLabel = group.isContiguous
                                            ? group.startNumber === group.endNumber
                                              ? `No. ${group.startNumber}`
                                              : `No. ${group.startNumber}–${group.endNumber}`
                                            : `${group.items.length} Soal`;
                                          const groupIcon =
                                            group.groupType === 'passage'
                                              ? '📖'
                                              : group.groupType === 'topic'
                                                ? '📂'
                                                : '📝';

                                          return (
                                            <div
                                              class={`rounded-2xl p-2 border transition ${
                                                group.groupType === 'passage'
                                                  ? isActiveGroup()
                                                    ? 'bg-amber-50 dark:bg-amber-950/35 border-amber-400 dark:border-amber-700 shadow-xs'
                                                    : 'bg-amber-50/60 dark:bg-amber-950/20 border-amber-200/80 dark:border-amber-900/50'
                                                  : group.groupType === 'topic'
                                                    ? isActiveGroup()
                                                      ? 'bg-indigo-50 dark:bg-indigo-950/35 border-indigo-400 dark:border-indigo-700 shadow-xs'
                                                      : 'bg-indigo-50/50 dark:bg-indigo-950/15 border-indigo-200/80 dark:border-indigo-900/40'
                                                    : isActiveGroup()
                                                      ? 'bg-white dark:bg-secondary-800 border-action/50 shadow-xs'
                                                      : 'bg-white/70 dark:bg-secondary-800/40 border-secondary-200/80 dark:border-secondary-700/70'
                                              }`}
                                            >
                                              <div class="flex items-center justify-between gap-2 mb-1.5 px-0.5">
                                                <span
                                                  class={`text-[10px] font-bold uppercase tracking-wide truncate ${
                                                    group.groupType === 'passage'
                                                      ? 'text-amber-900 dark:text-amber-300'
                                                      : group.groupType === 'topic'
                                                        ? 'text-indigo-900 dark:text-indigo-300'
                                                        : 'text-secondary-500 dark:text-secondary-400'
                                                  }`}
                                                  title={group.title}
                                                >
                                                  {groupIcon} {group.title}
                                                </span>
                                                <span class="text-[10px] font-mono text-secondary-500 dark:text-secondary-400 shrink-0">
                                                  {answeredInGroup()}/{group.items.length} • {rangeLabel}
                                                </span>
                                              </div>
                                              <div class="grid grid-cols-5 gap-1.5">
                                                <For each={group.items}>
                                                  {(entry) => renderPreviewNavBtn(entry.item, entry.globalIndex)}
                                                </For>
                                              </div>
                                            </div>
                                          );
                                        }}
                                      </For>
                                    </div>
                                  </Show>
                                );
                              })()}

                              {/* Keterangan Warna Status */}
                              <div class="p-3 rounded-2xl bg-white dark:bg-secondary-800/80 border border-secondary-200 dark:border-secondary-700/80 text-[11px] space-y-1.5">
                                <div class="font-bold text-secondary-700 dark:text-secondary-300 text-xs mb-1">
                                  Status Lembar Jawaban:
                                </div>
                                <div class="flex items-center gap-2">
                                  <span class="w-3 h-3 rounded-md bg-emerald-500 shrink-0" />
                                  <span class="text-secondary-600 dark:text-secondary-300">
                                    Sudah Dijawab: <strong>{answeredCount()}</strong>
                                  </span>
                                </div>
                                <div class="flex items-center gap-2">
                                  <span class="w-3 h-3 rounded-md bg-amber-400 shrink-0" />
                                  <span class="text-secondary-600 dark:text-secondary-300">
                                    Ragu-ragu: <strong>{flaggedCount()}</strong>
                                  </span>
                                </div>
                                <div class="flex items-center gap-2">
                                  <span class="w-3 h-3 rounded-md bg-secondary-200 dark:bg-secondary-700 shrink-0" />
                                  <span class="text-secondary-600 dark:text-secondary-300">
                                    Belum Dijawab: <strong>{Math.max(0, totalQ() - answeredCount())}</strong>
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Tombol Aksi Bawah Sidebar */}
                            <div class="pt-3 border-t border-secondary-200 dark:border-secondary-700/80 space-y-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setPreviewAnswers({});
                                  setPreviewFlagged({});
                                }}
                                class="w-full py-2 rounded-xl text-xs font-semibold text-secondary-500 hover:text-secondary-700 dark:hover:text-secondary-300 border border-secondary-200 dark:border-secondary-700 hover:bg-white dark:hover:bg-secondary-800 transition active:scale-95"
                              >
                                ↺ Reset Jawaban Simulasi
                              </button>
                            </div>
                          </div>
                        </Show>
                      </div>
                    </Show>
                  </Show>
                </div>
              </div>
            );
          })()}
        </Show>

        {/* ======================================================== */}
        {/* MODAL: TAMBAH / EDIT BUTIR SOAL                          */}
        {/* ======================================================== */}
        <Show when={showUpsertQuestionModal()}>
          <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
            <div class="max-w-3xl w-full max-h-[92vh] bg-pearl dark:bg-secondary-900 rounded-3xl p-6 border border-secondary-200 dark:border-secondary-800 shadow-2xl flex flex-col overflow-hidden">
              <div class="flex items-center justify-between border-b border-secondary-100 dark:border-secondary-800 pb-3 shrink-0">
                <div>
                  <h3 class="text-subheadline font-bold text-secondary-900 dark:text-secondary-100 flex items-center gap-2">
                    <span>✏️</span> {editingQuestionId() ? 'Edit Butir Soal' : 'Tambah Butir Soal Baru'}
                  </h3>
                  <p class="text-[11px] text-secondary-500">
                    Paket: {selectedExamForQuestions()?.judul} (
                    {selectedExamForQuestions()?.kode || selectedExamForQuestions()?.kodeUjian})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowUpsertQuestionModal(false)}
                  class="text-secondary-400 hover:text-secondary-600 p-1 font-bold text-caption"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSaveQuestion} class="flex-1 overflow-y-auto space-y-4 py-3 pr-1 text-caption">
                {/* 1. Baris Tipe, Bobot, dan Topik Soal */}
                <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                      Tipe Butir Soal:
                    </label>
                    <select
                      value={qTipe()}
                      onChange={(e) => setQTipe(e.currentTarget.value as 'PILIHAN_GANDA' | 'ESAI' | 'ISIAN_SINGKAT')}
                      class="w-full px-3 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs font-semibold focus:ring-2 focus:ring-action"
                    >
                      <option value="PILIHAN_GANDA">Pilihan Ganda (PG)</option>
                      <option value="ESAI">Esai (Uraian)</option>
                      <option value="ISIAN_SINGKAT">Isian Singkat</option>
                    </select>
                  </div>

                  <div>
                    <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                      Bobot Poin:
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      value={qBobot()}
                      onInput={(e) => setQBobot(Number(e.currentTarget.value) || 1)}
                      class="w-full px-3 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs font-semibold focus:ring-2 focus:ring-action"
                      required
                    />
                  </div>

                  <div>
                    <div class="flex items-center justify-between mb-1">
                      <label class="font-semibold text-secondary-700 dark:text-secondary-300">Topik / Kelompok:</label>
                      <Show when={!isAddingTopic()}>
                        <button
                          type="button"
                          onClick={() => setIsAddingTopic(true)}
                          class="text-[11px] text-action font-semibold hover:underline"
                        >
                          + Topik Baru
                        </button>
                      </Show>
                    </div>

                    <Show
                      when={isAddingTopic()}
                      fallback={
                        <select
                          value={qTopicId() ?? ''}
                          onChange={(e) => setQTopicId(e.currentTarget.value ? Number(e.currentTarget.value) : null)}
                          class="w-full px-3 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs focus:ring-2 focus:ring-action"
                        >
                          <option value="">-- Tanpa Topik (Umum) --</option>
                          <For each={examTopics()}>{(top) => <option value={top.id}>{top.namaTopik}</option>}</For>
                        </select>
                      }
                    >
                      <div class="flex items-center gap-1.5">
                        <input
                          type="text"
                          placeholder="Nama topik..."
                          value={newTopicName()}
                          onInput={(e) => setNewTopicName(e.currentTarget.value)}
                          class="flex-1 px-2.5 py-1.5 rounded-xl border border-secondary-300 text-xs"
                        />
                        <button
                          type="button"
                          disabled={isSavingTopic() || !newTopicName().trim()}
                          onClick={handleCreateTopic}
                          class="px-2.5 py-1.5 rounded-xl bg-action text-white text-xs font-semibold hover:bg-action-focus disabled:opacity-50"
                        >
                          {isSavingTopic() ? '...' : 'Simpan'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsAddingTopic(false);
                            setNewTopicName('');
                          }}
                          class="px-2 py-1.5 rounded-xl bg-secondary-100 text-secondary-600 text-xs hover:bg-secondary-200"
                        >
                          ✕
                        </button>
                      </div>
                    </Show>
                  </div>
                </div>

                {/* 2. Teks Bacaan (Wacana Stimulus Bersama) */}
                <div class="p-3.5 rounded-2xl bg-secondary-50/70 dark:bg-secondary-800/40 border border-secondary-200 dark:border-secondary-700/60 space-y-2.5">
                  <div class="flex items-center justify-between">
                    <label class="font-semibold text-secondary-800 dark:text-secondary-200 text-xs flex items-center gap-1.5">
                      <span>📖</span> Tautkan Wacana Stimulus (Teks Bacaan Bersama):
                    </label>
                    <button
                      type="button"
                      onClick={() => setIsAddingPassage(!isAddingPassage())}
                      class={`text-[11px] px-3 py-1 rounded-full font-semibold transition flex items-center gap-1 shadow-xs ${
                        isAddingPassage()
                          ? 'bg-secondary-200 text-secondary-700 hover:bg-secondary-300 dark:bg-secondary-700 dark:text-secondary-200'
                          : 'bg-action text-white hover:bg-action-focus'
                      }`}
                    >
                      <span>{isAddingPassage() ? '✕' : '+'}</span>
                      <span>{isAddingPassage() ? 'Batal Wacana' : 'Buat Wacana Baru'}</span>
                    </button>
                  </div>

                  {/* Dropdown Pemilihan Wacana (disembunyikan saat sedang menulis wacana baru) */}
                  <Show when={!isAddingPassage()}>
                    <select
                      value={qPassageId() ?? ''}
                      onChange={(e) => setQPassageId(e.currentTarget.value ? Number(e.currentTarget.value) : null)}
                      class="w-full px-3 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs focus:ring-2 focus:ring-action"
                    >
                      <option value="">-- Tanpa Wacana (Soal Mandiri / Berdiri Sendiri) --</option>
                      <For each={examPassages()}>{(pas) => <option value={pas.id}>{pas.judul}</option>}</For>
                    </select>
                  </Show>

                  {/* FORM INLINE MEKAR (IN-SITU COLLAPSIBLE CARD - BEBAS MODAL STACKING) */}
                  <Show when={isAddingPassage()}>
                    <div class="bg-white dark:bg-secondary-800/95 p-4 rounded-2xl border border-blue-300 dark:border-blue-700/70 shadow-sm space-y-3 animate-fade-in">
                      <div class="flex items-center justify-between border-b border-blue-100 dark:border-blue-900/50 pb-2">
                        <span class="font-bold text-blue-900 dark:text-blue-300 text-xs flex items-center gap-1.5">
                          <span>📝</span> Tulis Wacana Stimulus Baru (In-Situ)
                        </span>
                        <span class="text-[10px] px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-semibold">
                          Otomatis Tertaut
                        </span>
                      </div>

                      <div>
                        <label class="block font-semibold text-secondary-700 dark:text-secondary-300 text-[11px] mb-1">
                          Judul Wacana / Stimulus: *
                        </label>
                        <input
                          type="text"
                          placeholder="Contoh: Studi Kasus Efisiensi Motor Bakar 4 Langkah"
                          value={newPassageJudul()}
                          onInput={(e) => setNewPassageJudul(e.currentTarget.value)}
                          class="w-full px-3 py-1.5 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 text-secondary-900 dark:text-secondary-100 text-xs focus:ring-2 focus:ring-action"
                        />
                      </div>

                      <div class="space-y-2">
                        <div class="flex items-center justify-between flex-wrap gap-2 pt-1">
                          <label class="block font-semibold text-secondary-700 dark:text-secondary-300 text-[11px]">
                            Isi Teks Wacana (Markdown / Tabel / Formula): *
                          </label>

                          {/* Mode Switcher Wacana */}
                          <div class="inline-flex rounded-lg border border-secondary-200 dark:border-secondary-700 p-0.5 bg-secondary-100 dark:bg-secondary-800 text-[11px]">
                            <button
                              type="button"
                              onClick={() => setPassageEditorTab('write')}
                              class={`px-2.5 py-0.5 rounded-md font-semibold transition ${
                                passageEditorTab() === 'write'
                                  ? 'bg-white dark:bg-secondary-700 text-action shadow-xs'
                                  : 'text-secondary-600 dark:text-secondary-400 hover:text-secondary-900'
                              }`}
                            >
                              Tulis
                            </button>
                            <button
                              type="button"
                              onClick={() => setPassageEditorTab('split')}
                              class={`px-2.5 py-0.5 rounded-md font-semibold transition ${
                                passageEditorTab() === 'split'
                                  ? 'bg-white dark:bg-secondary-700 text-action shadow-xs'
                                  : 'text-secondary-600 dark:text-secondary-400 hover:text-secondary-900'
                              }`}
                            >
                              Berdampingan
                            </button>
                            <button
                              type="button"
                              onClick={() => setPassageEditorTab('preview')}
                              class={`px-2.5 py-0.5 rounded-md font-semibold transition ${
                                passageEditorTab() === 'preview'
                                  ? 'bg-white dark:bg-secondary-700 text-action shadow-xs'
                                  : 'text-secondary-600 dark:text-secondary-400 hover:text-secondary-900'
                              }`}
                            >
                              Pratinjau
                            </button>
                          </div>
                        </div>

                        {/* Toolbar Format Wacana */}
                        <Show when={passageEditorTab() !== 'preview'}>
                          <div class="flex items-center gap-1 p-1.5 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-secondary-50 dark:bg-secondary-800/60 flex-wrap text-xs">
                            <button
                              type="button"
                              onClick={() => insertPassageFormatting('**', '**', 'teks tebal')}
                              class="px-2 py-0.5 rounded-md hover:bg-secondary-200 dark:hover:bg-secondary-700 font-bold"
                              title="Tebal (Bold)"
                            >
                              B
                            </button>
                            <button
                              type="button"
                              onClick={() => insertPassageFormatting('*', '*', 'teks miring')}
                              class="px-2 py-0.5 rounded-md hover:bg-secondary-200 dark:hover:bg-secondary-700 italic font-serif"
                              title="Miring (Italic)"
                            >
                              I
                            </button>
                            <button
                              type="button"
                              onClick={() => insertPassageFormatting('### ', '\n', 'Subjudul')}
                              class="px-2 py-0.5 rounded-md hover:bg-secondary-200 dark:hover:bg-secondary-700 font-bold text-[11px]"
                              title="Heading 3"
                            >
                              H3
                            </button>
                            <span class="w-px h-4 bg-secondary-300 dark:bg-secondary-600 mx-1" />
                            <button
                              type="button"
                              onClick={() => insertPassageFormatting('- ', '\n', 'Butir stimulus')}
                              class="px-2 py-0.5 rounded-md hover:bg-secondary-200 dark:hover:bg-secondary-700"
                              title="Daftar Poin"
                            >
                              ≡
                            </button>
                            <button
                              type="button"
                              onClick={() => insertPassageFormatting('1. ', '\n', 'Langkah')}
                              class="px-2 py-0.5 rounded-md hover:bg-secondary-200 dark:hover:bg-secondary-700"
                              title="Daftar Nomor"
                            >
                              1.
                            </button>
                            <button
                              type="button"
                              onClick={() => insertPassageFormatting('> ', '\n', 'Kutipan referensi/studi kasus')}
                              class="px-2 py-0.5 rounded-md hover:bg-secondary-200 dark:hover:bg-secondary-700 italic"
                              title="Kutipan"
                            >
                              “
                            </button>
                            <span class="w-px h-4 bg-secondary-300 dark:bg-secondary-600 mx-1" />
                            <button
                              type="button"
                              onClick={() =>
                                insertPassageFormatting(
                                  '\n| Parameter | Nilai Uji | Satuan |\n|---|---|---|\n| Tekanan (P) | 12.5 | bar |\n',
                                )
                              }
                              class="px-2 py-0.5 rounded-md hover:bg-secondary-200 dark:hover:bg-secondary-700 text-[11px]"
                              title="Sisipkan Tabel"
                            >
                              ▦ Tabel
                            </button>
                            <button
                              type="button"
                              onClick={() => insertPassageFormatting('$', '$', 'P = \\rho \\cdot g \\cdot Q \\cdot H')}
                              class="px-2 py-0.5 rounded-md hover:bg-secondary-200 dark:hover:bg-secondary-700 font-mono text-[11px] text-action font-bold"
                              title="Rumus Matematika KaTeX ($...$)"
                            >
                              fx Rumus
                            </button>
                            <button
                              type="button"
                              onClick={() => insertPassageFormatting('`', '`', 'kode')}
                              class="px-2 py-0.5 rounded-md hover:bg-secondary-200 dark:hover:bg-secondary-700 font-mono text-[11px]"
                              title="Kode / Variabel"
                            >
                              &lt;/&gt;
                            </button>
                          </div>
                        </Show>

                        {/* Panel Tulis & Pratinjau */}
                        <div
                          class={`grid gap-2 ${passageEditorTab() === 'split' ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}
                        >
                          <Show when={passageEditorTab() !== 'preview'}>
                            <textarea
                              ref={passageTextareaRef}
                              rows={passageEditorTab() === 'split' ? 6 : 5}
                              placeholder="Tuliskan narasi, artikel, data tabel, atau studi kasus teknis stimulus di sini..."
                              spellcheck={false}
                              autocorrect="off"
                              autocapitalize="off"
                              autocomplete="off"
                              value={newPassageKonten()}
                              onInput={(e) => setNewPassageKonten(e.currentTarget.value)}
                              class="w-full px-3 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 text-secondary-900 dark:text-secondary-100 text-xs focus:ring-2 focus:ring-action font-mono"
                            />
                          </Show>

                          <Show when={passageEditorTab() !== 'write'}>
                            <div class="p-3 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-secondary-50/50 dark:bg-secondary-900/50 max-h-[220px] overflow-y-auto">
                              <span class="text-[10px] font-bold text-secondary-400 uppercase tracking-wider block mb-1">
                                Pratinjau Tampilan Peserta:
                              </span>
                              <div class="prose dark:prose-invert max-w-none text-xs">
                                <MarkdownViewer content={newPassageKonten()} imagePreset="question" />
                              </div>
                            </div>
                          </Show>
                        </div>

                        <div class="flex items-center justify-between text-[11px] text-secondary-400 px-1">
                          <span>
                            Karakter: {newPassageKonten().length} • Kata:{' '}
                            {newPassageKonten().trim() ? newPassageKonten().trim().split(/\s+/).length : 0}
                          </span>
                          <span class="text-action font-semibold text-[10px]">GFM Markdown & Rumus KaTeX Aktif</span>
                        </div>
                      </div>

                      <div class="flex items-center justify-end gap-2 pt-2 border-t border-secondary-100 dark:border-secondary-800">
                        <Button
                          type="button"
                          variant="secondary"
                          class="rounded-full text-xs"
                          onClick={() => {
                            setIsAddingPassage(false);
                            setNewPassageJudul('');
                            setNewPassageKonten('');
                          }}
                        >
                          Batal
                        </Button>
                        <Button
                          type="button"
                          variant="primary"
                          disabled={isSavingPassage() || !newPassageJudul().trim() || !newPassageKonten().trim()}
                          onClick={handleSaveInlinePassage}
                          class="rounded-full text-xs font-semibold shadow-xs"
                        >
                          {isSavingPassage() ? 'Menyimpan...' : 'Simpan & Tautkan Wacana'}
                        </Button>
                      </div>
                    </div>
                  </Show>

                  {/* Pratinjau Wacana Terpilih */}
                  <Show when={qPassageId()}>
                    {(() => {
                      const selectedPas = () => examPassages().find((p) => p.id === qPassageId());
                      return (
                        <div class="p-3 rounded-xl bg-white dark:bg-secondary-800 border border-indigo-200 dark:border-indigo-900/60 text-xs space-y-1">
                          <div class="flex items-center justify-between">
                            <span class="font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1">
                              <span>📄</span> {selectedPas()?.judul}
                            </span>
                            <button
                              type="button"
                              onClick={() => setQPassageId(null)}
                              class="text-[11px] text-rose-500 hover:underline font-semibold"
                            >
                              Lepas Wacana
                            </button>
                          </div>
                          <p class="text-[11px] text-secondary-600 dark:text-secondary-400 line-clamp-2 italic">
                            {selectedPas()?.kontenMarkdown}
                          </p>
                        </div>
                      );
                    })()}
                  </Show>
                </div>

                {/* 3. Editor Pertanyaan Rich-Text Markdown */}
                <div class="space-y-2">
                  <div class="flex items-center justify-between flex-wrap gap-2">
                    <label class="font-semibold text-secondary-700 dark:text-secondary-300 text-xs">
                      Isi Pertanyaan Soal (Markdown / Formula / Gambar):
                    </label>

                    {/* Mode Tampilan Switcher */}
                    <div class="inline-flex rounded-lg border border-secondary-200 dark:border-secondary-700 p-0.5 bg-secondary-100 dark:bg-secondary-800 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setQEditorTab('edit')}
                        class={`px-2.5 py-1 rounded-md font-semibold transition ${
                          qEditorTab() === 'edit'
                            ? 'bg-white dark:bg-secondary-700 text-action shadow-xs'
                            : 'text-secondary-600 dark:text-secondary-400 hover:text-secondary-900'
                        }`}
                      >
                        Tulis
                      </button>
                      <button
                        type="button"
                        onClick={() => setQEditorTab('split')}
                        class={`px-2.5 py-1 rounded-md font-semibold transition ${
                          qEditorTab() === 'split'
                            ? 'bg-white dark:bg-secondary-700 text-action shadow-xs'
                            : 'text-secondary-600 dark:text-secondary-400 hover:text-secondary-900'
                        }`}
                      >
                        Berdampingan
                      </button>
                      <button
                        type="button"
                        onClick={() => setQEditorTab('preview')}
                        class={`px-2.5 py-1 rounded-md font-semibold transition ${
                          qEditorTab() === 'preview'
                            ? 'bg-white dark:bg-secondary-700 text-action shadow-xs'
                            : 'text-secondary-600 dark:text-secondary-400 hover:text-secondary-900'
                        }`}
                      >
                        Pratinjau
                      </button>
                    </div>
                  </div>

                  {/* Toolbar Markdown Formatting */}
                  <Show when={qEditorTab() !== 'preview'}>
                    <div class="flex items-center gap-1 p-1.5 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-secondary-50 dark:bg-secondary-800/60 flex-wrap text-xs">
                      <button
                        type="button"
                        onClick={() => insertFormatting('**', '**', 'teks tebal')}
                        class="px-2 py-1 rounded-md hover:bg-secondary-200 dark:hover:bg-secondary-700 font-bold"
                        title="Tebal (Bold)"
                      >
                        B
                      </button>
                      <button
                        type="button"
                        onClick={() => insertFormatting('*', '*', 'teks miring')}
                        class="px-2 py-1 rounded-md hover:bg-secondary-200 dark:hover:bg-secondary-700 italic font-serif"
                        title="Miring (Italic)"
                      >
                        I
                      </button>
                      <button
                        type="button"
                        onClick={() => insertFormatting('### ', '\n', 'Subjudul')}
                        class="px-2 py-1 rounded-md hover:bg-secondary-200 dark:hover:bg-secondary-700 font-bold text-[11px]"
                        title="Heading 3"
                      >
                        H3
                      </button>
                      <span class="w-px h-4 bg-secondary-300 dark:bg-secondary-600 mx-1" />
                      <button
                        type="button"
                        onClick={() => insertFormatting('`', '`', 'kode')}
                        class="px-2 py-1 rounded-md hover:bg-secondary-200 dark:hover:bg-secondary-700 font-mono text-[11px]"
                        title="Kode Inline"
                      >
                        &lt;/&gt;
                      </button>
                      <button
                        type="button"
                        onClick={() => insertFormatting('$', '$', 'f(x) = \\frac{a}{b}')}
                        class="px-2 py-1 rounded-md hover:bg-secondary-200 dark:hover:bg-secondary-700 font-mono text-[11px] text-action font-bold"
                        title="Rumus Matematika KaTeX ($...$)"
                      >
                        fx
                      </button>
                      <button
                        type="button"
                        onClick={() => insertFormatting('- ', '\n', 'Butir poin')}
                        class="px-2 py-1 rounded-md hover:bg-secondary-200 dark:hover:bg-secondary-700"
                        title="Daftar Poin"
                      >
                        ≡
                      </button>
                      <button
                        type="button"
                        onClick={() => insertFormatting('\n| Kolom 1 | Kolom 2 |\n|---|---|\n| Data A | Data B |\n')}
                        class="px-2 py-1 rounded-md hover:bg-secondary-200 dark:hover:bg-secondary-700"
                        title="Sisipkan Tabel"
                      >
                        ▦
                      </button>
                      <input
                        ref={qQuestionFileInputRef}
                        type="file"
                        accept="image/*"
                        class="hidden"
                        onChange={(e) => {
                          const file = e.currentTarget.files?.[0];
                          if (file) handleUploadQuestionImage(file);
                          e.currentTarget.value = '';
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => qQuestionFileInputRef?.click()}
                        disabled={isUploadingQuestionImage()}
                        class="px-2 py-1 rounded-md hover:bg-secondary-200 dark:hover:bg-secondary-700 text-xs font-semibold flex items-center gap-1"
                        title="Unggah / Sisipkan Gambar Soal"
                      >
                        <Show when={isUploadingQuestionImage()} fallback={<span>🖼️</span>}>
                          <span class="animate-spin text-xs">⏳</span>
                        </Show>
                      </button>
                    </div>
                  </Show>

                  {/* Panel Editor Textarea / Split / Preview */}
                  <div class={`grid gap-3 ${qEditorTab() === 'split' ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
                    <Show when={qEditorTab() !== 'preview'}>
                      <textarea
                        ref={qTextareaRef}
                        rows={qEditorTab() === 'split' ? 6 : 5}
                        value={qPertanyaan()}
                        onInput={(e) => setQPertanyaan(e.currentTarget.value)}
                        spellcheck={false}
                        autocorrect="off"
                        autocapitalize="off"
                        autocomplete="off"
                        placeholder="Tuliskan butir soal di sini menggunakan format teks bebas, Markdown, atau rumus KaTeX ($...$)..."
                        class="w-full px-3.5 py-2.5 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs focus:ring-2 focus:ring-action font-mono leading-relaxed"
                        required
                      />
                    </Show>

                    <Show when={qEditorTab() !== 'edit'}>
                      <div class="p-3.5 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800/80 overflow-y-auto max-h-56 min-h-[140px]">
                        <div class="flex items-center justify-between mb-1.5 border-b border-secondary-100 dark:border-secondary-700/60 pb-1">
                          <span class="text-[10px] font-bold text-secondary-400 uppercase tracking-wider">
                            Pratinjau Rendisi Layar Peserta:
                          </span>
                          <div class="flex items-center gap-1 bg-secondary-100 dark:bg-secondary-700 px-2 py-0.5 rounded-full text-[10px]">
                            <span class="font-bold text-action font-mono">∑</span>
                            <button
                              type="button"
                              onClick={() => setMathScale(Math.max(0.9, Math.round((mathScale() - 0.25) * 100) / 100))}
                              class="w-4 h-4 rounded-full flex items-center justify-center font-bold hover:bg-white dark:hover:bg-secondary-600 transition"
                              title="Perkecil Notasi Rumus (-25%)"
                            >
                              -
                            </button>
                            <button
                              type="button"
                              onClick={cycleMathScale}
                              class="font-mono font-semibold text-secondary-700 dark:text-secondary-200 hover:underline cursor-pointer"
                              title="Klik untuk siklus ukuran rumus"
                            >
                              {Math.round(mathScale() * 100)}%
                            </button>
                            <button
                              type="button"
                              onClick={() => setMathScale(Math.min(2.0, Math.round((mathScale() + 0.25) * 100) / 100))}
                              class="w-4 h-4 rounded-full flex items-center justify-center font-bold hover:bg-white dark:hover:bg-secondary-600 transition"
                              title="Perbesar Notasi Rumus (+25%)"
                            >
                              +
                            </button>
                          </div>
                        </div>
                        <Show
                          when={qPertanyaan().trim()}
                          fallback={<p class="text-xs text-secondary-400 italic">Belum ada isi pertanyaan...</p>}
                        >
                          <MarkdownViewer content={qPertanyaan()} imagePreset="question" />
                        </Show>
                      </div>
                    </Show>
                  </div>
                </div>

                {/* Bagian Pilihan Ganda Dinamis & Rich Markdown/Image */}
                <Show when={qTipe() === 'PILIHAN_GANDA'}>
                  <div class="space-y-3 pt-3 border-t border-secondary-100 dark:border-secondary-800">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <div class="flex items-center gap-2">
                        <label class="font-bold text-secondary-800 dark:text-secondary-200 text-xs">
                          Pilihan Jawaban:
                        </label>
                        <span class="px-2 py-0.5 rounded-full bg-secondary-100 dark:bg-secondary-800 text-secondary-600 dark:text-secondary-400 font-semibold text-[11px]">
                          {qOpsi().length} Opsi
                        </span>
                      </div>

                      <div class="flex items-center gap-2">
                        {/* Preset Pilihan Cepat */}
                        <div class="hidden sm:flex items-center gap-1 bg-secondary-100/70 dark:bg-secondary-800/60 p-0.5 rounded-lg text-[11px]">
                          <button
                            type="button"
                            onClick={() => handleSetPresetOptions(2)}
                            class={`px-2 py-0.5 rounded-md font-semibold transition ${
                              qOpsi().length === 2
                                ? 'bg-white dark:bg-secondary-700 text-action shadow-xs'
                                : 'text-secondary-600 dark:text-secondary-400 hover:text-secondary-900'
                            }`}
                            title="Preset Benar/Salah (2 Opsi: A-B)"
                          >
                            Benar/Salah (2)
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSetPresetOptions(4)}
                            class={`px-2 py-0.5 rounded-md font-semibold transition ${
                              qOpsi().length === 4
                                ? 'bg-white dark:bg-secondary-700 text-action shadow-xs'
                                : 'text-secondary-600 dark:text-secondary-400 hover:text-secondary-900'
                            }`}
                            title="Preset 4 Opsi (A-D)"
                          >
                            A-D (4)
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSetPresetOptions(5)}
                            class={`px-2 py-0.5 rounded-md font-semibold transition ${
                              qOpsi().length === 5
                                ? 'bg-white dark:bg-secondary-700 text-action shadow-xs'
                                : 'text-secondary-600 dark:text-secondary-400 hover:text-secondary-900'
                            }`}
                            title="Preset 5 Opsi (A-E)"
                          >
                            A-E (5)
                          </button>
                        </div>

                        {/* Kunci Jawaban Selector */}
                        <div class="flex items-center gap-1.5 text-xs bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-xl border border-emerald-200 dark:border-emerald-800">
                          <span class="text-emerald-800 dark:text-emerald-300 font-semibold">Kunci:</span>
                          <select
                            value={qKunci()}
                            onChange={(e) => setQKunci(e.currentTarget.value)}
                            class="bg-transparent text-emerald-900 dark:text-emerald-200 font-bold focus:outline-none cursor-pointer"
                          >
                            <For each={qOpsi()}>
                              {(op) => (
                                <option
                                  value={op.label}
                                  class="bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100"
                                >
                                  Pilihan {op.label}
                                </option>
                              )}
                            </For>
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* Daftar Opsi Jawaban */}
                    <div class="space-y-2.5">
                      <Index each={qOpsi()}>
                        {(op, idx) => {
                          const isKunci = () => qKunci() === op().label;
                          let fileInputRef: HTMLInputElement | undefined;

                          return (
                            <div
                              class={`p-2.5 rounded-2xl border transition-all ${
                                isKunci()
                                  ? 'border-emerald-300 dark:border-emerald-700/80 bg-emerald-50/20 dark:bg-emerald-950/20 ring-2 ring-emerald-500/10'
                                  : 'border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800/80 hover:border-secondary-300 dark:hover:border-secondary-600'
                              }`}
                            >
                              {/* Header Opsi: Huruf, Status Kunci & Toolbar */}
                              <div class="flex items-center justify-between gap-2 mb-1.5">
                                <div class="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setQKunci(op().label)}
                                    class={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-xs shrink-0 transition ${
                                      isKunci()
                                        ? 'bg-emerald-600 text-white shadow-xs ring-2 ring-emerald-400'
                                        : 'bg-secondary-200 dark:bg-secondary-700 text-secondary-700 dark:text-secondary-300 hover:bg-secondary-300'
                                    }`}
                                    title={`Jadikan Pilihan ${op().label} sebagai kunci jawaban`}
                                  >
                                    {op().label}
                                  </button>
                                  <span
                                    class={`text-xs font-semibold cursor-pointer ${
                                      isKunci()
                                        ? 'text-emerald-700 dark:text-emerald-400'
                                        : 'text-secondary-700 dark:text-secondary-300'
                                    }`}
                                    onClick={() => setQKunci(op().label)}
                                  >
                                    Pilihan {op().label}
                                    {isKunci() && ' (Kunci Jawaban)'}
                                  </span>
                                </div>

                                {/* Mini Formatting Toolbar per Opsi */}
                                <div class="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => insertOptionFormatting(idx, '**', '**', 'teks')}
                                    class="px-1.5 py-0.5 rounded text-[11px] font-bold text-secondary-600 dark:text-secondary-400 hover:bg-secondary-100 dark:hover:bg-secondary-700"
                                    title="Tebal (**teks**)"
                                  >
                                    B
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => insertOptionFormatting(idx, '*', '*', 'teks')}
                                    class="px-1.5 py-0.5 rounded text-[11px] italic font-serif text-secondary-600 dark:text-secondary-400 hover:bg-secondary-100 dark:hover:bg-secondary-700"
                                    title="Miring (*teks*)"
                                  >
                                    I
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => insertOptionFormatting(idx, '$', '$', 'x^2')}
                                    class="px-1.5 py-0.5 rounded text-[11px] font-mono font-bold text-action hover:bg-action/10"
                                    title="Rumus KaTeX ($...$)"
                                  >
                                    fx
                                  </button>

                                  {/* Tombol Unggah Gambar */}
                                  <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept="image/*"
                                    class="hidden"
                                    onChange={(e) => {
                                      const file = e.currentTarget.files?.[0];
                                      if (file) handleUploadOptionImage(idx, file);
                                      e.currentTarget.value = '';
                                    }}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => fileInputRef?.click()}
                                    disabled={isUploadingOptionImage() === idx}
                                    class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-secondary-100 dark:bg-secondary-700/80 hover:bg-secondary-200 dark:hover:bg-secondary-600 text-secondary-700 dark:text-secondary-300 transition"
                                    title="Unggah Gambar untuk Pilihan ini"
                                  >
                                    <Show when={isUploadingOptionImage() === idx} fallback={<span>🖼️ Gambar</span>}>
                                      <span class="animate-spin text-xs">⏳</span> Mengunggah...
                                    </Show>
                                  </button>

                                  {/* Toggle Pratinjau Opsi */}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const updated = [...qOpsi()];
                                      updated[idx] = { ...op(), showPreview: !op().showPreview };
                                      setQOpsi(updated);
                                    }}
                                    class={`px-1.5 py-0.5 rounded text-[11px] transition ${
                                      op().showPreview
                                        ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 font-bold'
                                        : 'text-secondary-500 hover:bg-secondary-100 dark:hover:bg-secondary-700'
                                    }`}
                                    title="Toggle Pratinjau Teks/Gambar"
                                  >
                                    👁️
                                  </button>

                                  {/* Tombol Hapus Opsi */}
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveOption(idx)}
                                    disabled={qOpsi().length <= 2}
                                    class={`px-1.5 py-0.5 rounded text-[11px] transition ${
                                      qOpsi().length <= 2
                                        ? 'text-secondary-300 dark:text-secondary-600 cursor-not-allowed opacity-40'
                                        : 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                                    }`}
                                    title={qOpsi().length <= 2 ? 'Minimal 2 opsi pilihan jawaban' : 'Hapus opsi ini'}
                                  >
                                    🗑️
                                  </button>
                                </div>
                              </div>

                              {/* Input Textarea Opsi */}
                              <textarea
                                rows={op().text.includes('\n') || op().text.includes('![') ? 3 : 2}
                                placeholder={`Teks pilihan ${op().label} (bisa format markdown, rumus $...$, atau gambar)...`}
                                spellcheck={false}
                                autocorrect="off"
                                autocapitalize="off"
                                autocomplete="off"
                                value={op().text}
                                onInput={(e) => {
                                  const val = e.currentTarget.value;
                                  const updated = [...qOpsi()];
                                  updated[idx] = { ...op(), text: val };
                                  setQOpsi(updated);
                                }}
                                class="w-full px-3 py-1.5 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs focus:ring-2 focus:ring-action transition font-sans leading-relaxed"
                              />

                              {/* Pratinjau Opsi Otomatis jika showPreview aktif atau teks mengandung gambar/rumus */}
                              <Show when={op().showPreview || op().text.includes('![') || op().text.includes('$')}>
                                <div class="mt-2 p-2 rounded-xl bg-secondary-50 dark:bg-secondary-900/60 border border-secondary-200/80 dark:border-secondary-700/60 text-xs">
                                  <div class="text-[10px] font-bold text-secondary-400 uppercase tracking-wider mb-1">
                                    Pratinjau Tampilan Siswa ({op().label}):
                                  </div>
                                  <MarkdownViewer
                                    content={op().text || `*Pilihan ${op().label} masih kosong*`}
                                    imagePreset="option"
                                  />
                                </div>
                              </Show>
                            </div>
                          );
                        }}
                      </Index>
                    </div>

                    {/* Tombol Tambah Pilihan Jawaban */}
                    <div class="flex items-center justify-between pt-1">
                      <button
                        type="button"
                        onClick={handleAddOption}
                        disabled={qOpsi().length >= 10}
                        class={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold transition active:scale-95 ${
                          qOpsi().length >= 10
                            ? 'bg-secondary-100 text-secondary-400 cursor-not-allowed'
                            : 'border border-dashed border-action/60 bg-action/5 hover:bg-action/10 text-action'
                        }`}
                      >
                        <span>➕</span> Tambah Pilihan Jawaban ({String.fromCharCode(65 + qOpsi().length)})
                      </button>
                      <span class="text-[11px] text-secondary-400">Mendukung 2 s/d 10 pilihan jawaban</span>
                    </div>
                  </div>
                </Show>

                {/* Status Penskoran & Jawaban Bonus */}
                <div class="p-3.5 rounded-2xl bg-secondary-50/70 dark:bg-secondary-800/40 border border-secondary-200 dark:border-secondary-700/60 space-y-2">
                  <label class="block font-semibold text-secondary-800 dark:text-secondary-200 text-xs">
                    Mekanisme Penskoran & Jawaban Bonus:
                  </label>
                  <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <label
                      class={`p-2.5 rounded-xl border cursor-pointer transition flex items-start gap-2 ${
                        qScoringMode() === 'NORMAL'
                          ? 'bg-white dark:bg-secondary-800 border-blue-500 ring-2 ring-blue-500/20 shadow-xs'
                          : 'bg-white/60 dark:bg-secondary-900/40 border-secondary-200 dark:border-secondary-700'
                      }`}
                    >
                      <input
                        type="radio"
                        name="scoringMode"
                        value="NORMAL"
                        checked={qScoringMode() === 'NORMAL'}
                        onChange={() => setQScoringMode('NORMAL')}
                        class="mt-0.5 text-action focus:ring-action"
                      />
                      <div>
                        <div class="text-xs font-bold text-secondary-900 dark:text-secondary-100">🟢 Normal</div>
                        <div class="text-[10px] text-secondary-500">Penilaian standar berdasarkan kunci.</div>
                      </div>
                    </label>

                    <label
                      class={`p-2.5 rounded-xl border cursor-pointer transition flex items-start gap-2 ${
                        qScoringMode() === 'ALL_CORRECT'
                          ? 'bg-white dark:bg-secondary-800 border-emerald-500 ring-2 ring-emerald-500/20 shadow-xs'
                          : 'bg-white/60 dark:bg-secondary-900/40 border-secondary-200 dark:border-secondary-700'
                      }`}
                    >
                      <input
                        type="radio"
                        name="scoringMode"
                        value="ALL_CORRECT"
                        checked={qScoringMode() === 'ALL_CORRECT'}
                        onChange={() => setQScoringMode('ALL_CORRECT')}
                        class="mt-0.5 text-emerald-600 focus:ring-emerald-500"
                      />
                      <div>
                        <div class="text-xs font-bold text-emerald-700 dark:text-emerald-400">🎁 Semua Benar</div>
                        <div class="text-[10px] text-secondary-500">Bonus poin penuh untuk seluruh peserta.</div>
                      </div>
                    </label>

                    <label
                      class={`p-2.5 rounded-xl border cursor-pointer transition flex items-start gap-2 ${
                        qScoringMode() === 'VOID'
                          ? 'bg-white dark:bg-secondary-800 border-rose-500 ring-2 ring-rose-500/20 shadow-xs'
                          : 'bg-white/60 dark:bg-secondary-900/40 border-secondary-200 dark:border-secondary-700'
                      }`}
                    >
                      <input
                        type="radio"
                        name="scoringMode"
                        value="VOID"
                        checked={qScoringMode() === 'VOID'}
                        onChange={() => setQScoringMode('VOID')}
                        class="mt-0.5 text-rose-600 focus:ring-rose-500"
                      />
                      <div>
                        <div class="text-xs font-bold text-rose-700 dark:text-rose-400">🚫 Diabaikan (Max=0)</div>
                        <div class="text-[10px] text-secondary-500">Dibatalkan & bobot dikeluarkan dari max skor.</div>
                      </div>
                    </label>
                  </div>
                </div>

                {/* Override Acak Opsi Jawaban (khusus pilihan ganda) */}
                <Show when={isCurrentQuestionShuffleable()}>
                  <div class="p-3.5 rounded-2xl bg-secondary-50/70 dark:bg-secondary-800/40 border border-secondary-200 dark:border-secondary-700/60 space-y-2">
                    <label class="block font-semibold text-secondary-800 dark:text-secondary-200 text-xs">
                      Acak Urutan Opsi Jawaban untuk Soal Ini:
                    </label>
                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <label
                        class={`p-2.5 rounded-xl border cursor-pointer transition flex items-start gap-2 ${
                          qShuffleOverride() === 'INHERIT'
                            ? 'bg-white dark:bg-secondary-800 border-action ring-2 ring-action/20 shadow-xs'
                            : 'bg-white/60 dark:bg-secondary-900/40 border-secondary-200 dark:border-secondary-700'
                        }`}
                      >
                        <input
                          type="radio"
                          name="shuffleOptionsOverride"
                          value="INHERIT"
                          checked={qShuffleOverride() === 'INHERIT'}
                          onChange={() => setQShuffleOverride('INHERIT')}
                          class="mt-0.5 text-action focus:ring-action"
                        />
                        <div>
                          <div class="text-xs font-bold text-secondary-900 dark:text-secondary-100">Ikuti Paket</div>
                          <div class="text-[10px] text-secondary-500">Mengikuti pengaturan paket soal.</div>
                        </div>
                      </label>

                      <label
                        class={`p-2.5 rounded-xl border cursor-pointer transition flex items-start gap-2 ${
                          qShuffleOverride() === 'ON'
                            ? 'bg-white dark:bg-secondary-800 border-emerald-500 ring-2 ring-emerald-500/20 shadow-xs'
                            : 'bg-white/60 dark:bg-secondary-900/40 border-secondary-200 dark:border-secondary-700'
                        }`}
                      >
                        <input
                          type="radio"
                          name="shuffleOptionsOverride"
                          value="ON"
                          checked={qShuffleOverride() === 'ON'}
                          onChange={() => setQShuffleOverride('ON')}
                          class="mt-0.5 text-emerald-600 focus:ring-emerald-500"
                        />
                        <div>
                          <div class="text-xs font-bold text-emerald-700 dark:text-emerald-400">Selalu Acak</div>
                          <div class="text-[10px] text-secondary-500">Opsi diacak meskipun paket tidak acak.</div>
                        </div>
                      </label>

                      <label
                        class={`p-2.5 rounded-xl border cursor-pointer transition flex items-start gap-2 ${
                          qShuffleOverride() === 'OFF'
                            ? 'bg-white dark:bg-secondary-800 border-secondary-500 ring-2 ring-secondary-500/20 shadow-xs'
                            : 'bg-white/60 dark:bg-secondary-900/40 border-secondary-200 dark:border-secondary-700'
                        }`}
                      >
                        <input
                          type="radio"
                          name="shuffleOptionsOverride"
                          value="OFF"
                          checked={qShuffleOverride() === 'OFF'}
                          onChange={() => setQShuffleOverride('OFF')}
                          class="mt-0.5 text-secondary-600 focus:ring-secondary-500"
                        />
                        <div>
                          <div class="text-xs font-bold text-secondary-700 dark:text-secondary-300">Tidak Diacak</div>
                          <div class="text-[10px] text-secondary-500">Urutan opsi tetap meskipun paket acak.</div>
                        </div>
                      </label>
                    </div>
                    <p class="text-[10px] text-secondary-500">
                      Hanya berlaku untuk soal pilihan ganda. Soal Benar/Salah, esai, dan isian singkat tidak
                      terpengaruh.
                    </p>
                  </div>
                </Show>

                {/* Kunci Posisi Urutan Soal */}
                <div class="p-3.5 rounded-2xl bg-secondary-50/70 dark:bg-secondary-800/40 border border-secondary-200 dark:border-secondary-700/60">
                  <label class="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={qOrderPinned()}
                      onChange={(e) => setQOrderPinned(e.currentTarget.checked)}
                      class="mt-0.5 rounded text-amber-600 focus:ring-amber-500"
                    />
                    <div>
                      <div class="text-xs font-bold text-secondary-900 dark:text-secondary-100">
                        🔒 Kunci Posisi Urutan Soal
                      </div>
                      <div class="text-[10px] text-secondary-500">
                        Soal ini tetap pada posisi aslinya saat paket mengacak urutan soal. Berguna untuk beberapa soal
                        yang saling berkaitan agar tidak terpisah.
                      </div>
                    </div>
                  </label>
                </div>

                {/* Bagian Esai */}
                <Show when={qTipe() === 'ESAI'}>
                  <div class="space-y-2 pt-2 border-t border-secondary-100 dark:border-secondary-800">
                    <div class="flex items-center justify-between">
                      <label class="block font-semibold text-secondary-700 dark:text-secondary-300 text-xs">
                        Rubrik / Pedoman Penskoran Esai:
                      </label>
                      {/* Tab Tulis / Berdampingan / Pratinjau */}
                      <div class="flex items-center gap-1 bg-secondary-100 dark:bg-secondary-800 p-0.5 rounded-lg text-xs">
                        <button
                          type="button"
                          onClick={() => setQRubrikEditorTab('edit')}
                          class={`px-2 py-0.5 rounded-md font-medium transition-colors ${
                            qRubrikEditorTab() === 'edit'
                              ? 'bg-white dark:bg-secondary-700 text-action shadow-xs'
                              : 'text-secondary-600 dark:text-secondary-400 hover:text-secondary-900'
                          }`}
                        >
                          Tulis
                        </button>
                        <button
                          type="button"
                          onClick={() => setQRubrikEditorTab('split')}
                          class={`px-2 py-0.5 rounded-md font-medium transition-colors ${
                            qRubrikEditorTab() === 'split'
                              ? 'bg-white dark:bg-secondary-700 text-action shadow-xs'
                              : 'text-secondary-600 dark:text-secondary-400 hover:text-secondary-900'
                          }`}
                        >
                          Berdampingan
                        </button>
                        <button
                          type="button"
                          onClick={() => setQRubrikEditorTab('preview')}
                          class={`px-2 py-0.5 rounded-md font-medium transition-colors ${
                            qRubrikEditorTab() === 'preview'
                              ? 'bg-white dark:bg-secondary-700 text-action shadow-xs'
                              : 'text-secondary-600 dark:text-secondary-400 hover:text-secondary-900'
                          }`}
                        >
                          Pratinjau
                        </button>
                      </div>
                    </div>

                    {/* Toolbar Markdown Formatting Rubrik */}
                    <Show when={qRubrikEditorTab() !== 'preview'}>
                      <div class="flex items-center gap-1 p-1.5 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-secondary-50 dark:bg-secondary-800/60 flex-wrap text-xs">
                        <button
                          type="button"
                          onClick={() => insertRubrikFormatting('**', '**', 'kriteria tebal')}
                          class="px-2 py-1 rounded-md hover:bg-secondary-200 dark:hover:bg-secondary-700 font-bold"
                          title="Tebal (Bold)"
                        >
                          B
                        </button>
                        <button
                          type="button"
                          onClick={() => insertRubrikFormatting('*', '*', 'kriteria miring')}
                          class="px-2 py-1 rounded-md hover:bg-secondary-200 dark:hover:bg-secondary-700 italic font-serif"
                          title="Miring (Italic)"
                        >
                          I
                        </button>
                        <button
                          type="button"
                          onClick={() => insertRubrikFormatting('### ', '\n', 'Kriteria Penilaian')}
                          class="px-2 py-1 rounded-md hover:bg-secondary-200 dark:hover:bg-secondary-700 font-bold text-[11px]"
                          title="Heading 3"
                        >
                          H3
                        </button>
                        <span class="w-px h-4 bg-secondary-300 dark:bg-secondary-600 mx-1" />
                        <button
                          type="button"
                          onClick={() => insertRubrikFormatting('`', '`', 'kata-kunci')}
                          class="px-2 py-1 rounded-md hover:bg-secondary-200 dark:hover:bg-secondary-700 font-mono text-[11px]"
                          title="Kode Inline"
                        >
                          &lt;/&gt;
                        </button>
                        <button
                          type="button"
                          onClick={() => insertRubrikFormatting('$', '$', 'x = \\frac{-b \\pm \\sqrt{D}}{2a}')}
                          class="px-2 py-1 rounded-md hover:bg-secondary-200 dark:hover:bg-secondary-700 font-mono text-[11px] text-action font-bold"
                          title="Rumus KaTeX ($...$)"
                        >
                          fx
                        </button>
                        <button
                          type="button"
                          onClick={() => insertRubrikFormatting('- ', '\n', 'Poin 1: kriteria lengkap')}
                          class="px-2 py-1 rounded-md hover:bg-secondary-200 dark:hover:bg-secondary-700"
                          title="Daftar Poin"
                        >
                          ≡
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            insertRubrikFormatting(
                              '\n| Kriteria | Skor | Keterangan |\n|---|:---:|---|\n| Sangat Lengkap | 2.5 | Menyebutkan seluruh rumus dan penurunan |\n| Cukup | 1.5 | Rumus benar tanpa penurunan |\n| Kurang | 0.5 | Hanya asumsi awal |\n',
                            )
                          }
                          class="px-2 py-1 rounded-md hover:bg-secondary-200 dark:hover:bg-secondary-700 flex items-center gap-1"
                          title="Sisipkan Tabel Rubrik"
                        >
                          <span>▦</span>
                          <span class="text-[10px] font-medium hidden sm:inline">Tabel Rubrik</span>
                        </button>
                      </div>
                    </Show>

                    {/* Panel Editor Textarea / Split / Preview */}
                    <div
                      class={`grid gap-3 ${qRubrikEditorTab() === 'split' ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}
                    >
                      <Show when={qRubrikEditorTab() !== 'preview'}>
                        <textarea
                          ref={qRubrikTextareaRef}
                          rows={qRubrikEditorTab() === 'split' ? 6 : 4}
                          value={qRubrik()}
                          onInput={(e) => setQRubrik(e.currentTarget.value)}
                          spellcheck={false}
                          autocorrect="off"
                          autocapitalize="off"
                          autocomplete="off"
                          placeholder="Tuliskan kata kunci, formula KaTeX, tabel rubrik, atau kriteria penskoran esai..."
                          class="w-full px-3 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs focus:ring-2 focus:ring-action font-mono leading-relaxed"
                        />
                      </Show>

                      <Show when={qRubrikEditorTab() !== 'edit'}>
                        <div
                          class={`p-3 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-secondary-50/70 dark:bg-secondary-800/40 overflow-y-auto ${
                            qRubrikEditorTab() === 'split' ? 'max-h-48' : 'min-h-[100px] max-h-60'
                          }`}
                        >
                          <div class="text-[10px] uppercase tracking-wider font-bold text-secondary-400 mb-1.5 flex items-center justify-between">
                            <span>Pratinjau Format Pedoman & Rubrik:</span>
                            <span class="text-[9px] text-action lowercase font-mono">markdown + katex</span>
                          </div>
                          <Show
                            when={qRubrik().trim().length > 0}
                            fallback={
                              <div class="text-xs text-secondary-400 italic">
                                Belum ada pedoman penskoran yang ditulis.
                              </div>
                            }
                          >
                            <div class="text-xs text-secondary-800 dark:text-secondary-200 prose prose-xs dark:prose-invert max-w-none">
                              <MarkdownViewer content={qRubrik()} imagePreset="question" />
                            </div>
                          </Show>
                        </div>
                      </Show>
                    </div>
                  </div>
                </Show>

                {/* Bagian Isian Singkat */}
                <Show when={qTipe() === 'ISIAN_SINGKAT'}>
                  <div class="space-y-2 pt-1 border-t border-secondary-100 dark:border-secondary-800">
                    <div class="flex items-center justify-between">
                      <label class="block font-semibold text-secondary-700 dark:text-secondary-300 text-xs">
                        Alternatif Kunci Jawaban Singkat (Abaikan spasi & case-insensitive):
                      </label>
                      <span class="text-[10px] text-secondary-400">Pisahkan dengan koma atau baris baru</span>
                    </div>
                    <textarea
                      rows={3}
                      value={qKunciIsianSingkat()}
                      onInput={(e) => setQKunciIsianSingkat(e.currentTarget.value)}
                      spellcheck={false}
                      autocorrect="off"
                      autocapitalize="off"
                      autocomplete="off"
                      placeholder="Contoh:&#10;100&#10;seratus&#10;100 persen"
                      class="w-full px-3 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs focus:ring-2 focus:ring-action font-mono"
                      required
                    />
                    <div class="p-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-900/50 text-[11px] text-blue-800 dark:text-blue-300 space-y-1">
                      <p>
                        💡 <strong>Skoring Otomatis Kemiripan Teks:</strong> Jawaban mahasiswa akan dinilai otomatis
                        berdasarkan persentase kemiripan kata terhadap alternatif kunci di atas dengan mengabaikan
                        seluruh spasi dan perbedaan huruf kapital/kecil.
                      </p>
                      <p class="text-blue-600 dark:text-blue-400">
                        Dosen/Korektor tetap dapat meninjau dan merevisi skor secara manual pada panel Koreksi Manual.
                      </p>
                    </div>
                  </div>
                </Show>

                <div class="flex items-center justify-end gap-2.5 pt-3 border-t border-secondary-100 dark:border-secondary-800 shrink-0">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setShowUpsertQuestionModal(false)}
                    disabled={isSavingQuestion()}
                    class="rounded-full text-xs"
                  >
                    Batal
                  </Button>
                  <Button
                    type="submit"
                    disabled={isSavingQuestion()}
                    class="rounded-full text-xs font-semibold bg-action text-white hover:bg-action-focus"
                  >
                    {isSavingQuestion() ? 'Menyimpan...' : 'Simpan Butir Soal'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        </Show>

        {/* ======================================================== */}
        {/* MODAL: BUAT / EDIT SESI UJIAN                            */}
        {/* ======================================================== */}
        <Show when={showScheduleModal()}>
          <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
            <div class="max-w-xl w-full max-h-[90vh] bg-pearl dark:bg-secondary-900 rounded-3xl p-6 border border-secondary-200 dark:border-secondary-800 shadow-2xl flex flex-col overflow-hidden">
              <div class="flex items-center justify-between border-b border-secondary-100 dark:border-secondary-800 pb-3 shrink-0">
                <h3 class="text-subheadline font-bold text-secondary-900 dark:text-secondary-100 flex items-center gap-2">
                  <span>📅</span> {isEditingSchedule() ? 'Edit Sesi Ujian' : 'Buat Sesi Ujian Baru'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowScheduleModal(false)}
                  class="text-secondary-400 hover:text-secondary-600 p-1 font-bold text-caption"
                >
                  ✕
                </button>
              </div>

              {/* Tabs Switcher: Informasi Sesi vs Opsi Penilaian */}
              <div class="flex items-center gap-1.5 p-1 bg-secondary-100 dark:bg-secondary-800 rounded-2xl shrink-0 my-3">
                <button
                  type="button"
                  onClick={() => setScheduleModalTab('general')}
                  class={`flex-1 py-2 px-3 rounded-xl text-caption font-semibold transition-all ${
                    scheduleModalTab() === 'general'
                      ? 'bg-white dark:bg-secondary-900 text-secondary-900 dark:text-white shadow-sm'
                      : 'text-secondary-500 hover:text-secondary-800 dark:hover:text-secondary-200'
                  }`}
                >
                  ℹ️ Informasi & Jadwal Sesi
                </button>
                <button
                  type="button"
                  onClick={() => setScheduleModalTab('scoring')}
                  class={`flex-1 py-2 px-3 rounded-xl text-caption font-semibold transition-all ${
                    scheduleModalTab() === 'scoring'
                      ? 'bg-white dark:bg-secondary-900 text-secondary-900 dark:text-white shadow-sm'
                      : 'text-secondary-500 hover:text-secondary-800 dark:hover:text-secondary-200'
                  }`}
                >
                  ⚙️ Opsi Penilaian & Keamanan Proctor
                </button>
              </div>

              <form
                onSubmit={handleSaveSchedule}
                class="flex-1 overflow-y-auto space-y-3.5 py-1 pr-1 pb-24 text-caption"
              >
                {/* TAB 1: INFORMASI & JADWAL SESI */}
                <Show when={scheduleModalTab() === 'general'}>
                  {/* Banner BAP jika dibuka dari halaman BAP */}
                  <Show when={bapContextInfo()}>
                    <div class="p-3 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs text-blue-900 dark:text-blue-200 flex items-center justify-between gap-2">
                      <div class="flex items-center gap-2">
                        <span class="text-base">📋</span>
                        <span>
                          Terhubung dari BAP: <strong>Pertemuan {bapContextInfo()?.pertemuanKe}</strong> (
                          {bapContextInfo()?.materi})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setBapContextInfo(null)}
                        class="text-blue-600 dark:text-blue-400 font-bold hover:underline"
                      >
                        ✕
                      </button>
                    </div>
                  </Show>

                  {/* 1. Paket Soal Sesi (multi-paket) */}
                  <div class="space-y-2">
                    <div class="flex items-center justify-between gap-2">
                      <label class="block font-semibold text-secondary-700 dark:text-secondary-300">
                        Paket Soal Sesi <span class="font-normal text-secondary-500">(boleh lebih dari satu)</span>
                      </label>
                      <button
                        type="button"
                        onClick={addFormPackage}
                        class="px-2.5 py-1 rounded-full bg-action/10 text-action text-[11px] font-semibold hover:bg-action/20 active:scale-95 transition"
                      >
                        + Tambah Paket
                      </button>
                    </div>

                    <For each={formPackages()}>
                      {(pkg, index) => (
                        <div class="p-2.5 rounded-2xl border border-secondary-200 dark:border-secondary-700 bg-secondary-50/50 dark:bg-secondary-800/30 space-y-2">
                          <div class="flex items-start gap-2">
                            <input
                              type="text"
                              value={pkg.label}
                              onInput={(e) => updateFormPackage(index(), { label: e.currentTarget.value })}
                              placeholder="Label"
                              title="Label paket yang tampil di Live Proctor dan portal peserta (mis. A, B, Kelompok 1)"
                              class="w-20 shrink-0 px-2 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs font-semibold text-center"
                            />
                            <div class="flex-1 min-w-0">
                              <SearchableSelect
                                label=""
                                options={(exams() || []).map((ex) => ({
                                  value: ex.id,
                                  label: `[${ex.kode || ex.kodeUjian || 'EXAM'}] ${ex.judul}${
                                    isAdmin() && ex.ownerNamaSnapshot ? ` (Oleh: ${ex.ownerNamaSnapshot})` : ''
                                  } (${ex.totalQuestions ?? ex.totalSoal ?? 0} Soal • ${ex.durasiMenit}m)`,
                                }))}
                                value={pkg.examId ?? ''}
                                onChange={(val) => {
                                  const nextId = val ? Number(val) : null;
                                  updateFormPackage(index(), { examId: nextId });
                                  if (index() === 0 && nextId) {
                                    syncScheduleFormFromExam(nextId);
                                  }
                                }}
                                placeholder="Cari kode atau judul paket soal..."
                              />
                            </div>
                            <Show when={formPackages().length > 1}>
                              <button
                                type="button"
                                onClick={() => removeFormPackage(index())}
                                title="Hapus paket ini dari sesi"
                                class="w-8 h-8 shrink-0 rounded-full text-secondary-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 transition"
                              >
                                ✕
                              </button>
                            </Show>
                          </div>
                          <div class="grid grid-cols-2 gap-2">
                            <input
                              type="number"
                              min="1"
                              value={pkg.durasiMenit}
                              onInput={(e) => updateFormPackage(index(), { durasiMenit: e.currentTarget.value })}
                              placeholder="Durasi (ikut paket)"
                              class="px-2.5 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-[11px]"
                            />
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="0.01"
                              value={pkg.passingGrade}
                              onInput={(e) => updateFormPackage(index(), { passingGrade: e.currentTarget.value })}
                              placeholder="Passing grade (ikut paket)"
                              class="px-2.5 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-[11px]"
                            />
                          </div>
                        </div>
                      )}
                    </For>

                    <p class="text-[11px] text-secondary-500">
                      Peserta dipetakan ke paketnya masing-masing di halaman <strong>Live Proctor</strong>. Paket yang
                      sudah dipakai peserta tidak dapat dihapus dari sesi.
                    </p>
                  </div>

                  <div>
                    <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                      Nama Sesi Ujian:
                    </label>
                    <input
                      type="text"
                      value={formNamaSesi()}
                      onInput={(e) => setFormNamaSesi(e.currentTarget.value)}
                      placeholder="Contoh: UTS Semester Gasal Kelas 1A"
                      class="w-full px-3.5 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs focus:ring-2 focus:ring-action"
                      required
                    />
                  </div>

                  {/* 2. Pilihan Mode Pelaksanaan: SERENTAK vs MANDIRI */}
                  <div class="p-3 rounded-2xl border border-secondary-200 dark:border-secondary-700 bg-secondary-50/50 dark:bg-secondary-800/30 space-y-2">
                    <label class="block font-semibold text-secondary-800 dark:text-secondary-200 text-xs">
                      Mode Pelaksanaan Ujian:
                    </label>
                    <div class="grid grid-cols-2 gap-2">
                      <label
                        class={`flex flex-col p-2.5 rounded-xl border-2 cursor-pointer transition ${
                          formModePelaksanaan() === 'SERENTAK'
                            ? 'border-action bg-action/5 dark:bg-action/10'
                            : 'border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800'
                        }`}
                      >
                        <div class="flex items-center gap-2">
                          <input
                            type="radio"
                            name="modePelaksanaan"
                            checked={formModePelaksanaan() === 'SERENTAK'}
                            onChange={() => setFormModePelaksanaan('SERENTAK')}
                            class="text-action"
                          />
                          <span class="font-bold text-xs text-secondary-900 dark:text-secondary-100">Serentak</span>
                        </div>
                        <span class="text-[11px] text-secondary-500 mt-1 pl-5">
                          Pengawasan langsung. Waktu selesai opsional.
                        </span>
                      </label>

                      <label
                        class={`flex flex-col p-2.5 rounded-xl border-2 cursor-pointer transition ${
                          formModePelaksanaan() === 'MANDIRI'
                            ? 'border-action bg-action/5 dark:bg-action/10'
                            : 'border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800'
                        }`}
                      >
                        <div class="flex items-center gap-2">
                          <input
                            type="radio"
                            name="modePelaksanaan"
                            checked={formModePelaksanaan() === 'MANDIRI'}
                            onChange={() => setFormModePelaksanaan('MANDIRI')}
                            class="text-action"
                          />
                          <span class="font-bold text-xs text-secondary-900 dark:text-secondary-100">
                            Mandiri (Fleksibel)
                          </span>
                        </div>
                        <span class="text-[11px] text-secondary-500 mt-1 pl-5">
                          Bebas dikerjakan dalam rentang jendela waktu. Waktu selesai wajib.
                        </span>
                      </label>
                    </div>
                  </div>

                  <div class="grid grid-cols-2 gap-3">
                    <div>
                      <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                        Ruangan:
                      </label>
                      <input
                        type="text"
                        value={formRuangan()}
                        onInput={(e) => setFormRuangan(e.currentTarget.value)}
                        placeholder="Online / Lab Komputer"
                        class="w-full px-3.5 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs focus:ring-2 focus:ring-action"
                      />
                    </div>

                    <div>
                      <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                        Durasi Pengerjaan (Menit):
                      </label>
                      <input
                        type="number"
                        min="5"
                        value={formDurasiMenit()}
                        onInput={(e) => setFormDurasiMenit(Number(e.currentTarget.value) || 90)}
                        class="w-full px-3.5 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs focus:ring-2 focus:ring-action font-semibold"
                        required
                      />
                    </div>
                  </div>

                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                        Waktu Mulai: <span class="text-red-500">*</span>
                      </label>
                      <input
                        type="datetime-local"
                        value={formWaktuMulai()}
                        onInput={(e) => setFormWaktuMulai(e.currentTarget.value)}
                        class="w-full px-3 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs focus:ring-2 focus:ring-action"
                        required
                      />
                    </div>

                    <div>
                      <div class="flex items-center justify-between mb-1 gap-2">
                        <label class="block font-semibold text-secondary-700 dark:text-secondary-300 text-xs">
                          Waktu Selesai:
                        </label>
                        <div class="flex items-center gap-1.5">
                          <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40">
                            Opsional
                          </span>
                          <Show when={formWaktuSelesai()}>
                            <button
                              type="button"
                              onClick={() => setFormWaktuSelesai('')}
                              class="text-[10px] font-semibold text-secondary-500 hover:text-rose-600 transition"
                              title="Hapus batas waktu sesi"
                            >
                              Hapus
                            </button>
                          </Show>
                        </div>
                      </div>
                      <input
                        type="datetime-local"
                        value={formWaktuSelesai()}
                        onInput={(e) => setFormWaktuSelesai(e.currentTarget.value)}
                        aria-describedby="schedule-end-hint"
                        class="w-full px-3 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs focus:ring-2 focus:ring-action"
                      />
                      <span id="schedule-end-hint" class="text-[11px] text-secondary-400 mt-0.5 block">
                        {formWaktuSelesai()
                          ? 'Sesi berhenti menerima peserta baru setelah waktu ini. Peserta tetap dibatasi durasi pengerjaan.'
                          : 'Tanpa batas waktu sesi. Peserta tetap dibatasi durasi pengerjaan; sesi berakhir saat pengawas menutup.'}
                      </span>
                      <Show
                        when={
                          formWaktuSelesai() &&
                          formWaktuMulai() &&
                          new Date(formWaktuSelesai()) <= new Date(formWaktuMulai())
                        }
                      >
                        <p class="text-[11px] font-semibold text-rose-600 dark:text-rose-400 mt-1" role="alert">
                          Waktu selesai harus setelah waktu mulai.
                        </p>
                      </Show>
                    </div>
                  </div>

                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                        Token Masuk Ujian:
                      </label>
                      <input
                        type="text"
                        value={formTokenRuang()}
                        onInput={(e) => setFormTokenRuang(e.currentTarget.value.toUpperCase())}
                        placeholder="Otomatis (6 Karakter)"
                        class="w-full px-3.5 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs font-mono font-bold tracking-wider focus:ring-2 focus:ring-action uppercase"
                      />
                    </div>

                    <div>
                      <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                        Passing Grade (Ambang Batas):
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        value={formPassingGrade()}
                        onInput={(e) => setFormPassingGrade(Number(e.currentTarget.value) || 60)}
                        class="w-full px-3.5 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs font-semibold focus:ring-2 focus:ring-action"
                      />
                    </div>

                    <div>
                      <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                        Nilai Maksimal Sesi (nilai_max):
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="100"
                        step="0.5"
                        value={formNilaiMax()}
                        onInput={(e) => setFormNilaiMax(e.currentTarget.value)}
                        disabled={isEditingSchedule()}
                        placeholder="100 (default)"
                        class="w-full px-3.5 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs font-semibold focus:ring-2 focus:ring-action disabled:bg-secondary-50 disabled:text-secondary-400 dark:disabled:bg-secondary-800/50"
                      />
                      <span class="text-[11px] text-secondary-400 mt-0.5 block">
                        {isEditingSchedule()
                          ? 'Nilai maksimal diatur di halaman penilaian sesi.'
                          : 'Nilai CBT = nilai_max × skor / skor_max. Kosongkan untuk 100.'}
                      </span>
                      <Show when={isEditingSchedule() && editingScheduleId()}>
                        <a
                          href={`/cbt/grading/${editingScheduleId()}`}
                          class="text-[11px] font-semibold text-action hover:underline"
                        >
                          Atur di halaman penilaian →
                        </a>
                      </Show>
                    </div>
                  </div>

                  {/* 3. Searchable Textbox: Tautan Kelas Kuliah */}
                  <div>
                    <SearchableSelect
                      label={`Tautkan ke Kelas Perkuliahan (SIMAK${academicTargets()?.[0]?.tahunAjaran ? ` - Periode ${academicTargets()?.[0]?.tahunAjaran}` : ''})`}
                      options={[
                        { value: '', label: '-- Tanpa Kelas Khusus / Ujian Terbuka --' },
                        ...(academicTargets() || []).map((target) => ({
                          value: target.id ?? target.kelasId ?? '',
                          label: formatAcademicTargetLabel(target),
                        })),
                      ]}
                      value={formKelasKuliahId() ?? ''}
                      onChange={(val) => setFormKelasKuliahId(val ? Number(val) : null)}
                      placeholder="Cari kelas mata kuliah periode aktif..."
                    />
                    <Show when={(academicTargets()?.length ?? 0) > 0}>
                      <p class="text-[11px] text-secondary-500 dark:text-secondary-400 mt-1">
                        Menampilkan kelas perkuliahan pada semester aktif (
                        {academicTargets()?.[0]?.tahunAjaran || 'Aktif'}
                        ). Mahasiswa terdaftar pada KRS kelas ini dapat di-enroll otomatis.
                      </p>
                    </Show>
                  </div>

                  <Show when={!isEditingSchedule() && formKelasKuliahId()}>
                    <label class="flex items-center gap-2 p-3 rounded-2xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-xs text-blue-900 dark:text-blue-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formAutoEnrollClass()}
                        onChange={(e) => setFormAutoEnrollClass(e.currentTarget.checked)}
                        class="rounded text-action"
                      />
                      <span>
                        Daftarkan otomatis seluruh mahasiswa di kelas ini (via KRS Aktif) ke peserta ujian sesi ini.
                      </span>
                    </label>
                  </Show>

                  <Show when={isEditingSchedule()}>
                    <div>
                      <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                        Status Sesi Ujian:
                      </label>
                      <select
                        value={formStatusSesi()}
                        onChange={(e) =>
                          setFormStatusSesi(
                            e.currentTarget.value as 'TERJADWAL' | 'BERLANGSUNG' | 'SELESAI' | 'DITUTUP',
                          )
                        }
                        class="w-full px-3.5 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs focus:ring-2 focus:ring-action"
                      >
                        <option value="TERJADWAL">TERJADWAL</option>
                        <option value="BERLANGSUNG">BERLANGSUNG</option>
                        <option value="SELESAI">SELESAI</option>
                        <option value="DITUTUP">DITUTUP</option>
                      </select>
                    </div>
                  </Show>
                </Show>

                {/* TAB 2: OPSI PENILAIAN & HASIL (HANYA DISPLAY NILAI & PASSING GRADE) */}
                <Show when={scheduleModalTab() === 'scoring'}>
                  <div class="space-y-4">
                    {/* Tampilan Nilai ke Peserta */}
                    <div>
                      <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1.5">
                        Tampilan Nilai ke Peserta:
                      </label>
                      <div class="space-y-2">
                        <label
                          class={`flex items-start gap-3 p-3 rounded-2xl border cursor-pointer transition ${
                            formResultVisibility() === 'IMMEDIATE'
                              ? 'border-action bg-action/5 dark:bg-action/10'
                              : 'border-secondary-200 dark:border-secondary-700 hover:bg-secondary-50/50 dark:hover:bg-secondary-800/30'
                          }`}
                        >
                          <input
                            type="radio"
                            name="formResultVisibility"
                            value="IMMEDIATE"
                            checked={formResultVisibility() === 'IMMEDIATE'}
                            onChange={() => setFormResultVisibility('IMMEDIATE')}
                            class="mt-1 text-action"
                          />
                          <div>
                            <span class="font-bold text-secondary-900 dark:text-secondary-100 block">
                              Langsung Ditampilkan
                            </span>
                            <span class="text-[11px] text-secondary-500 block">
                              Peserta dapat melihat perolehan skor objektif sementara & status ambang batas begitu ujian
                              diserahkan.
                            </span>
                          </div>
                        </label>

                        <label
                          class={`flex items-start gap-3 p-3 rounded-2xl border cursor-pointer transition ${
                            formResultVisibility() === 'AFTER_SESSION_END'
                              ? 'border-action bg-action/5 dark:bg-action/10'
                              : 'border-secondary-200 dark:border-secondary-700 hover:bg-secondary-50/50 dark:hover:bg-secondary-800/30'
                          }`}
                        >
                          <input
                            type="radio"
                            name="formResultVisibility"
                            value="AFTER_SESSION_END"
                            checked={formResultVisibility() === 'AFTER_SESSION_END'}
                            onChange={() => setFormResultVisibility('AFTER_SESSION_END')}
                            class="mt-1 text-action"
                          />
                          <div>
                            <span class="font-bold text-secondary-900 dark:text-secondary-100 block">
                              Setelah Sesi Berakhir
                            </span>
                            <span class="text-[11px] text-secondary-500 block">
                              Nilai baru dapat dilihat peserta setelah waktu sesi ujian selesai secara menyeluruh.
                            </span>
                          </div>
                        </label>

                        <label
                          class={`flex items-start gap-3 p-3 rounded-2xl border cursor-pointer transition ${
                            formResultVisibility() === 'HIDDEN'
                              ? 'border-action bg-action/5 dark:bg-action/10'
                              : 'border-secondary-200 dark:border-secondary-700 hover:bg-secondary-50/50 dark:hover:bg-secondary-800/30'
                          }`}
                        >
                          <input
                            type="radio"
                            name="formResultVisibility"
                            value="HIDDEN"
                            checked={formResultVisibility() === 'HIDDEN'}
                            onChange={() => setFormResultVisibility('HIDDEN')}
                            class="mt-1 text-action"
                          />
                          <div>
                            <span class="font-bold text-secondary-900 dark:text-secondary-100 block">
                              Disembunyikan (Rahasia)
                            </span>
                            <span class="text-[11px] text-secondary-500 block">
                              Nilai tidak diperlihatkan ke peserta. Hasil resmi diumumkan tersendiri oleh Dosen/Panitia
                              Ujian.
                            </span>
                          </div>
                        </label>
                      </div>
                    </div>

                    {/* Passing Grade */}
                    <div class="p-3.5 rounded-2xl border border-secondary-200 dark:border-secondary-700 bg-secondary-50/50 dark:bg-secondary-800/30 space-y-2">
                      <label class="block font-semibold text-secondary-700 dark:text-secondary-300">
                        Nilai Ambang Batas Kelulusan (Passing Grade):
                      </label>
                      <div class="flex items-center gap-3">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          value={formPassingGrade()}
                          onInput={(e) => setFormPassingGrade(Number(e.currentTarget.value) || 0)}
                          class="w-32 px-3.5 py-2.5 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 focus:ring-2 focus:ring-action font-bold text-base"
                          required
                        />
                        <span class="text-caption text-secondary-500 font-semibold">Poin (Skala 0 - 100)</span>
                      </div>
                      <span class="text-[11px] text-secondary-500 block">
                        Peserta dengan skor akhir di bawah nilai ini akan berstatus "BELUM MEMENUHI AMBANG BATAS".
                      </span>
                    </div>

                    {/* Nilai Maksimal Sesi */}
                    <div class="p-3.5 rounded-2xl border border-secondary-200 dark:border-secondary-700 bg-secondary-50/50 dark:bg-secondary-800/30 space-y-2">
                      <label class="block font-semibold text-secondary-700 dark:text-secondary-300">
                        Nilai Maksimal Sesi (nilai_max):
                      </label>
                      <div class="flex items-center gap-3">
                        <input
                          type="number"
                          min="1"
                          max="100"
                          step="0.5"
                          value={formNilaiMax()}
                          onInput={(e) => setFormNilaiMax(e.currentTarget.value)}
                          disabled={isEditingSchedule()}
                          placeholder="100"
                          class="w-32 px-3.5 py-2.5 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 focus:ring-2 focus:ring-action font-bold text-base disabled:bg-secondary-50 disabled:text-secondary-400 dark:disabled:bg-secondary-800/50"
                        />
                        <span class="text-caption text-secondary-500 font-semibold">Kosong = 100</span>
                      </div>
                      <span class="text-[11px] text-secondary-500 block">
                        {isEditingSchedule()
                          ? 'Nilai maksimal dan status rilis nilai diatur dari halaman penilaian sesi.'
                          : 'Nilai akhir sesi dihitung sebagai nilai_max × skor / skor_max. Berguna untuk sesi remedial agar plafon nilai dapat dibatasi (mis. 70).'}
                      </span>
                      <Show when={isEditingSchedule() && editingScheduleId()}>
                        <a
                          href={`/cbt/grading/${editingScheduleId()}`}
                          class="text-[11px] font-semibold text-action hover:underline"
                        >
                          Atur di halaman penilaian →
                        </a>
                      </Show>
                      <Show when={Number(formNilaiMax()) > 0 && formPassingGrade() > Number(formNilaiMax())}>
                        <p class="text-[11px] font-semibold text-amber-700 dark:text-amber-300" role="alert">
                          ⚠️ Passing grade ({formPassingGrade()}) lebih tinggi dari nilai maksimal sesi ({formNilaiMax()}
                          ), sehingga tidak ada peserta yang dapat lulus. Turunkan passing grade atau naikkan nilai
                          maksimal.
                        </p>
                      </Show>
                    </div>

                    {/* Pengaturan Pengacakan (Shuffling) Sesi */}
                    <div class="p-3.5 rounded-2xl bg-secondary-50 dark:bg-secondary-800/50 border border-secondary-200 dark:border-secondary-700/60 space-y-2">
                      <span class="text-[10px] font-bold text-secondary-500 uppercase tracking-wider block">
                        Pengacakan Soal & Pilihan Jawaban Sesi
                      </span>
                      <label class="flex items-center gap-2.5 cursor-pointer text-xs text-secondary-800 dark:text-secondary-200 font-medium select-none">
                        <input
                          type="checkbox"
                          checked={formScheduleShuffleQuestions()}
                          onChange={(e) => setFormScheduleShuffleQuestions(e.currentTarget.checked)}
                          class="rounded text-action focus:ring-action"
                        />
                        <span>🔀 Acak Urutan Butir Soal untuk Tiap Peserta</span>
                      </label>
                      <label class="flex items-center gap-2.5 cursor-pointer text-xs text-secondary-800 dark:text-secondary-200 font-medium select-none">
                        <input
                          type="checkbox"
                          checked={formScheduleShuffleOptions()}
                          onChange={(e) => setFormScheduleShuffleOptions(e.currentTarget.checked)}
                          class="rounded text-action focus:ring-action"
                        />
                        <span>
                          🔀 Acak Urutan Opsi Pilihan (A-E) untuk Tiap Butir PG (Tahan "Semua Benar" di Bawah)
                        </span>
                      </label>
                    </div>

                    {/* Catatan Profesional Koreksi Esai */}
                    <div class="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                      <div class="font-bold text-amber-900 dark:text-amber-200 mb-1 flex items-center gap-1.5">
                        <span>ℹ️</span> Catatan Profesional Koreksi Esai:
                      </div>
                      Sistem SIMAK secara otomatis mencantumkan pernyataan resmi pada layar peserta bahwa nilai yang
                      ditampilkan bersifat sementara, khususnya bila naskah ujian memuat butir soal esai yang masih
                      membutuhkan penilaian manual oleh pengampu.
                    </div>

                    <hr class="border-secondary-200 dark:border-secondary-700/80 my-2" />

                    {/* ======================================================== */}
                    {/* BAGIAN KEAMANAN PROCTOR & PERIZINAN BROWSER             */}
                    {/* ======================================================== */}
                    <div class="space-y-4">
                      {/* Sub-header */}
                      <div class="flex items-center justify-between flex-wrap gap-2">
                        <div>
                          <div class="font-bold text-secondary-900 dark:text-secondary-100 flex items-center gap-2">
                            <span>🛡️</span> Batasan Pengawas & Keamanan Proctor
                          </div>
                          <p class="text-[11px] text-secondary-500">
                            Konfigurasi browser yang diperkenankan dan kebijakan pengamanan anti-kecurangan ruang ujian.
                          </p>
                        </div>
                        {/* Quick Presets */}
                        <div class="flex items-center gap-1.5 text-xs">
                          <button
                            type="button"
                            onClick={() => handleSetFormBrowserPreset('all')}
                            class="px-2.5 py-1 rounded-full bg-secondary-100 dark:bg-secondary-800 text-secondary-600 dark:text-secondary-300 hover:bg-secondary-200 text-[11px]"
                          >
                            Semua
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSetFormBrowserPreset('standard')}
                            class="px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 font-semibold text-[11px]"
                          >
                            Standar Desktop
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSetFormBrowserPreset('seb_only')}
                            class="px-2.5 py-1 rounded-full bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300 font-semibold text-[11px]"
                          >
                            Hanya SEB
                          </button>
                        </div>
                      </div>

                      {/* Jenis Browser yang Diperkenankan */}
                      <div class="space-y-2">
                        <label class="block font-semibold text-secondary-700 dark:text-secondary-300 text-xs">
                          Jenis Browser yang Diperkenankan:
                        </label>
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {/* Chrome */}
                          <label class="flex items-center justify-between p-2.5 rounded-2xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 hover:bg-secondary-50/50 cursor-pointer transition">
                            <div class="flex items-center gap-2">
                              <span>🟡</span>
                              <div>
                                <div class="font-semibold text-secondary-900 dark:text-secondary-100 text-xs">
                                  Google Chrome
                                </div>
                                <div class="text-[10px] text-secondary-400">Desktop v90+</div>
                              </div>
                            </div>
                            <input
                              type="checkbox"
                              checked={formAllowedBrowsers().includes('CHROME')}
                              onChange={() => handleToggleFormBrowser('CHROME')}
                              class="w-4 h-4 rounded text-action"
                            />
                          </label>

                          {/* Edge */}
                          <label class="flex items-center justify-between p-2.5 rounded-2xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 hover:bg-secondary-50/50 cursor-pointer transition">
                            <div class="flex items-center gap-2">
                              <span>🔵</span>
                              <div>
                                <div class="font-semibold text-secondary-900 dark:text-secondary-100 text-xs">
                                  Microsoft Edge
                                </div>
                                <div class="text-[10px] text-secondary-400">Chromium v90+</div>
                              </div>
                            </div>
                            <input
                              type="checkbox"
                              checked={formAllowedBrowsers().includes('EDGE')}
                              onChange={() => handleToggleFormBrowser('EDGE')}
                              class="w-4 h-4 rounded text-action"
                            />
                          </label>

                          {/* Firefox */}
                          <label class="flex items-center justify-between p-2.5 rounded-2xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 hover:bg-secondary-50/50 cursor-pointer transition">
                            <div class="flex items-center gap-2">
                              <span>🦊</span>
                              <div>
                                <div class="font-semibold text-secondary-900 dark:text-secondary-100 text-xs">
                                  Mozilla Firefox
                                </div>
                                <div class="text-[10px] text-secondary-400">Quantum v90+</div>
                              </div>
                            </div>
                            <input
                              type="checkbox"
                              checked={formAllowedBrowsers().includes('FIREFOX')}
                              onChange={() => handleToggleFormBrowser('FIREFOX')}
                              class="w-4 h-4 rounded text-action"
                            />
                          </label>

                          {/* Safari */}
                          <label class="flex items-center justify-between p-2.5 rounded-2xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 hover:bg-secondary-50/50 cursor-pointer transition">
                            <div class="flex items-center gap-2">
                              <span>🧭</span>
                              <div>
                                <div class="font-semibold text-secondary-900 dark:text-secondary-100 text-xs">
                                  Apple Safari
                                </div>
                                <div class="text-[10px] text-secondary-400">macOS Safari 14+</div>
                              </div>
                            </div>
                            <input
                              type="checkbox"
                              checked={formAllowedBrowsers().includes('SAFARI')}
                              onChange={() => handleToggleFormBrowser('SAFARI')}
                              class="w-4 h-4 rounded text-action"
                            />
                          </label>

                          {/* SEB */}
                          <label class="col-span-1 sm:col-span-2 flex items-center justify-between p-2.5 rounded-2xl border border-purple-200 dark:border-purple-800 bg-purple-50/40 dark:bg-purple-950/20 cursor-pointer transition">
                            <div class="flex items-center gap-2">
                              <span>🔒</span>
                              <div>
                                <div class="font-semibold text-purple-900 dark:text-purple-200 text-xs flex items-center gap-1.5">
                                  <span>Safe Exam Browser (SEB)</span>
                                  <span class="px-1.5 py-0.5 rounded-full text-[9px] bg-purple-200 text-purple-800 font-bold">
                                    Kiosk Mode
                                  </span>
                                </div>
                                <div class="text-[10px] text-purple-700/80 dark:text-purple-300/70">
                                  Wajib menggunakan aplikasi SEB resmi terinstal pada laptop peserta.
                                </div>
                              </div>
                            </div>
                            <input
                              type="checkbox"
                              checked={formAllowedBrowsers().includes('SEB')}
                              onChange={() => handleToggleFormBrowser('SEB')}
                              class="w-4 h-4 rounded text-purple-600"
                            />
                          </label>
                        </div>

                        {/* Blokir Mobile */}
                        <label class="flex items-center gap-2.5 p-2.5 rounded-2xl bg-secondary-50 dark:bg-secondary-800/40 border border-secondary-200 dark:border-secondary-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={formBlockMobile()}
                            onChange={(e) => setFormBlockMobile(e.currentTarget.checked)}
                            class="w-4 h-4 rounded text-action"
                          />
                          <div class="text-xs">
                            <span class="font-semibold text-secondary-900 dark:text-secondary-100">
                              Tolak Perangkat Seluler (Smartphone / Tablet)
                            </span>
                            <p class="text-secondary-500 text-[10px]">
                              Peserta hanya diizinkan mengakses dari PC / Laptop dengan keyboard fisik.
                            </p>
                            <Show when={formBlockMobile()}>
                              <p class="text-amber-600 dark:text-amber-400 text-[10px] flex items-start gap-1 mt-0.5">
                                <span aria-hidden="true">⚠️</span>
                                <span>
                                  Opsi ini juga menolak iPhone/iPad. Biarkan mati bila peserta boleh memakai ponsel —
                                  layar penuh tidak tersedia di iPhone (gunakan Guided Access).
                                </span>
                              </p>
                            </Show>
                          </div>
                        </label>
                      </div>

                      {/* Batasan Pelanggaran & Toleransi */}
                      <div class="p-3.5 rounded-2xl bg-secondary-50 dark:bg-secondary-800/40 border border-secondary-200 dark:border-secondary-700 space-y-2">
                        <div class="flex items-center justify-between">
                          <span class="text-xs font-semibold text-secondary-700 dark:text-secondary-300">
                            Batas Maksimum Pelanggaran (Alt-Tab / Blur):
                          </span>
                          <span class="font-mono text-xs font-bold text-action bg-action/10 px-2 py-0.5 rounded-lg border border-action/20">
                            {formMaxCheatViolations() === 0
                              ? '0x (Tanpa Toleransi / Langsung Kunci)'
                              : `${formMaxCheatViolations()} Kali`}
                          </span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="10"
                          step="1"
                          value={formMaxCheatViolations()}
                          onInput={(e) => setFormMaxCheatViolations(Number(e.currentTarget.value))}
                          class="w-full h-2 bg-secondary-200 dark:bg-secondary-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
                        />
                        <div class="flex justify-between text-[10px] text-secondary-400 font-medium">
                          <span>0 (Langsung Kunci)</span>
                          <span>3x</span>
                          <span>5x (Rekomendasi)</span>
                          <span>10x (Fleksibel)</span>
                        </div>
                      </div>

                      {/* Checkbox Pengamanan Aktif */}
                      <div class="space-y-2">
                        <label class="block font-semibold text-secondary-700 dark:text-secondary-300 text-xs">
                          Fitur Keamanan & Pengawasan Aktif:
                        </label>

                        {/* Fullscreen */}
                        <label class="flex items-start justify-between p-2.5 rounded-2xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 hover:bg-secondary-50/50 cursor-pointer transition">
                          <div class="space-y-0.5 pr-3">
                            <div class="font-semibold text-secondary-900 dark:text-secondary-100 text-xs flex items-center gap-1.5">
                              <span>🖥️</span> Wajibkan Mode Layar Penuh (Fullscreen Lock)
                            </div>
                            <p class="text-[10px] text-secondary-500">
                              Ujian wajib dibuka dalam mode fullscreen. Menekan Escape dihitung sebagai pelanggaran.
                            </p>
                          </div>
                          <input
                            type="checkbox"
                            checked={formRequireFullscreen()}
                            onChange={(e) => setFormRequireFullscreen(e.currentTarget.checked)}
                            class="w-4 h-4 rounded text-action mt-0.5"
                          />
                        </label>

                        {/* Disable Right Click */}
                        <label class="flex items-start justify-between p-2.5 rounded-2xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 hover:bg-secondary-50/50 cursor-pointer transition">
                          <div class="space-y-0.5 pr-3">
                            <div class="font-semibold text-secondary-900 dark:text-secondary-100 text-xs flex items-center gap-1.5">
                              <span>🚫</span> Blokir Klik Kanan, Salin Teks, & Inspect Element
                            </div>
                            <p class="text-[10px] text-secondary-500">
                              Mencegah klik kanan, pintasan copy/paste (Ctrl+C), dan tombol DevTools (F12,
                              Ctrl+Shift+I).
                            </p>
                          </div>
                          <input
                            type="checkbox"
                            checked={formDisableRightClick()}
                            onChange={(e) => setFormDisableRightClick(e.currentTarget.checked)}
                            class="w-4 h-4 rounded text-action mt-0.5"
                          />
                        </label>

                        {/* Prevent App Switch */}
                        <label class="flex items-start justify-between p-2.5 rounded-2xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 hover:bg-secondary-50/50 cursor-pointer transition">
                          <div class="space-y-0.5 pr-3">
                            <div class="font-semibold text-secondary-900 dark:text-secondary-100 text-xs flex items-center gap-1.5">
                              <span>🪟</span> Cegah Berbagi Layar & Pindah Aplikasi (Blur Detection)
                            </div>
                            <p class="text-[10px] text-secondary-500">
                              Mendeteksi saat jendela browser kehilangan fokus ke software lain atau screen-sharing.
                            </p>
                          </div>
                          <input
                            type="checkbox"
                            checked={formPreventAppSwitch()}
                            onChange={(e) => setFormPreventAppSwitch(e.currentTarget.checked)}
                            class="w-4 h-4 rounded text-action mt-0.5"
                          />
                        </label>

                        {/* Prevent Screen Capture */}
                        <label class="flex items-start justify-between p-2.5 rounded-2xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 hover:bg-secondary-50/50 cursor-pointer transition">
                          <div class="space-y-0.5 pr-3">
                            <div class="font-semibold text-secondary-900 dark:text-secondary-100 text-xs flex items-center gap-1.5">
                              <span>📸</span> Cegah Tangkapan & Rekam Layar (Capture Prevention)
                            </div>
                            <p class="text-[10px] text-secondary-500">
                              Mendeteksi tombol PrintScreen / Win+Shift+S dan otomatis mengosongkan papan klip.
                            </p>
                          </div>
                          <input
                            type="checkbox"
                            checked={formPreventScreenCapture()}
                            onChange={(e) => setFormPreventScreenCapture(e.currentTarget.checked)}
                            class="w-4 h-4 rounded text-action mt-0.5"
                          />
                        </label>

                        {/* Camera Monitoring */}
                        <label class="flex items-start justify-between p-2.5 rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50/30 dark:bg-amber-950/20 hover:bg-amber-50/50 cursor-pointer transition">
                          <div class="space-y-0.5 pr-3">
                            <div class="font-semibold text-amber-900 dark:text-amber-200 text-xs flex items-center gap-1.5">
                              <span>📷</span> Aktifkan Pengawasan Kamera (Webcam Monitoring)
                            </div>
                            <p class="text-[10px] text-amber-700/80 dark:text-amber-300/70">
                              Wajibkan akses kamera depan saat masuk ujian untuk memverifikasi identitas peserta secara
                              visual.
                            </p>
                          </div>
                          <input
                            type="checkbox"
                            checked={formRequireCamera()}
                            onChange={(e) => setFormRequireCamera(e.currentTarget.checked)}
                            class="w-4 h-4 rounded text-amber-600 mt-0.5"
                          />
                        </label>

                        {/* Wajib Mode Terang */}
                        <label class="flex items-start justify-between p-2.5 rounded-2xl border border-secondary-200 dark:border-secondary-800 hover:bg-secondary-50 dark:hover:bg-secondary-800/40 cursor-pointer transition">
                          <div class="space-y-0.5 pr-3">
                            <div class="font-semibold text-secondary-900 dark:text-secondary-100 text-xs flex items-center gap-1.5">
                              <span aria-hidden="true">☀️</span> Wajibkan Mode Terang (Light Mode)
                            </div>
                            <p class="text-[10px] text-secondary-500 dark:text-secondary-400">
                              Peserta tidak dapat memakai mode gelap selama ujian. Preferensi tema pribadi peserta tidak
                              diubah permanen.
                            </p>
                          </div>
                          <input
                            type="checkbox"
                            checked={formForceLightMode()}
                            onChange={(e) => setFormForceLightMode(e.currentTarget.checked)}
                            class="w-4 h-4 rounded text-amber-600 mt-0.5"
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                </Show>

                <div class="flex items-center justify-end gap-2.5 pt-3 border-t border-secondary-100 dark:border-secondary-800 shrink-0">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setShowScheduleModal(false)}
                    disabled={isSavingSchedule()}
                    class="rounded-full text-xs"
                  >
                    Batal
                  </Button>
                  <Button
                    type="submit"
                    disabled={isSavingSchedule()}
                    class="rounded-full text-xs font-semibold bg-action text-white hover:bg-action-focus"
                  >
                    {isSavingSchedule() ? 'Menyimpan...' : 'Simpan Sesi Ujian'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        </Show>

        {/* ======================================================== */}
        {/* MODAL: BUAT / EDIT PAKET SOAL                            */}
        {/* ======================================================== */}
        <Show when={showExamModal()}>
          <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
            <div class="max-w-md w-full bg-pearl dark:bg-secondary-900 rounded-3xl p-6 border border-secondary-200 dark:border-secondary-800 shadow-2xl flex flex-col overflow-hidden">
              <div class="flex items-center justify-between border-b border-secondary-100 dark:border-secondary-800 pb-3 shrink-0">
                <h3 class="text-subheadline font-bold text-secondary-900 dark:text-secondary-100 flex items-center gap-2">
                  <span>📚</span> {isEditingExam() ? 'Edit Paket Soal' : 'Buat Paket Soal Baru'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowExamModal(false)}
                  class="text-secondary-400 hover:text-secondary-600 p-1 font-bold text-caption"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSaveExam} class="space-y-3.5 py-3 text-caption">
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                      Kode Paket:
                    </label>
                    <input
                      type="text"
                      value={formExamKode()}
                      onInput={(e) => setFormExamKode(e.currentTarget.value.toUpperCase())}
                      placeholder="Contoh: UTS-ELK-01"
                      class="w-full px-3 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs font-mono font-bold uppercase focus:ring-2 focus:ring-action"
                      required
                    />
                  </div>

                  <div>
                    <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">Kategori:</label>
                    <select
                      value={formExamKategori()}
                      onChange={(e) => setFormExamKategori(e.currentTarget.value)}
                      class="w-full px-3 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs focus:ring-2 focus:ring-action"
                    >
                      <option value="UTS">UTS</option>
                      <option value="UAS">UAS</option>
                      <option value="KUIS">Kuis</option>
                      <option value="TUGAS">Tugas Mandiri</option>
                      <option value="PMB">Ujian PMB</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                    Judul Naskah Soal:
                  </label>
                  <input
                    type="text"
                    value={formExamJudul()}
                    onInput={(e) => setFormExamJudul(e.currentTarget.value)}
                    placeholder="Contoh: Ujian Tengah Semester Pemrograman Web"
                    class="w-full px-3.5 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs focus:ring-2 focus:ring-action"
                    required
                  />
                </div>

                <div>
                  <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                    Deskripsi / Petunjuk Pengerjaan:
                  </label>
                  <textarea
                    rows={3}
                    value={formExamDeskripsi()}
                    onInput={(e) => setFormExamDeskripsi(e.currentTarget.value)}
                    spellcheck={false}
                    autocorrect="off"
                    autocapitalize="off"
                    autocomplete="off"
                    placeholder="Petunjuk pengerjaan soal bagi peserta..."
                    class="w-full px-3.5 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs focus:ring-2 focus:ring-action"
                  />
                </div>

                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                      Durasi Bawaan (Menit):
                    </label>
                    <input
                      type="number"
                      min="5"
                      value={formExamDurasi()}
                      onInput={(e) => setFormExamDurasi(Number(e.currentTarget.value) || 90)}
                      class="w-full px-3 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs focus:ring-2 focus:ring-action"
                    />
                  </div>

                  <div>
                    <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                      Passing Grade:
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={formExamPassingGrade()}
                      onInput={(e) => setFormExamPassingGrade(Number(e.currentTarget.value) || 60)}
                      class="w-full px-3 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs focus:ring-2 focus:ring-action"
                    />
                  </div>
                </div>

                {/* Pengaturan Pengacakan (Shuffling) */}
                <div class="p-3.5 rounded-2xl bg-secondary-50 dark:bg-secondary-800/50 border border-secondary-200 dark:border-secondary-700/60 space-y-2">
                  <span class="text-[10px] font-bold text-secondary-500 uppercase tracking-wider block">
                    Pengacakan Soal & Pilihan Jawaban
                  </span>
                  <label class="flex items-center gap-2.5 cursor-pointer text-xs text-secondary-800 dark:text-secondary-200 font-medium select-none">
                    <input
                      type="checkbox"
                      checked={formExamShuffleQuestions()}
                      onChange={(e) => setFormExamShuffleQuestions(e.currentTarget.checked)}
                      class="rounded text-action focus:ring-action"
                    />
                    <span>🔀 Acak Urutan Butir Soal untuk Tiap Peserta</span>
                  </label>
                  <p class="text-[10px] text-secondary-500 ml-6 -mt-1">
                    Beberapa soal dapat dikunci posisinya melalui tombol <strong>Kunci Urutan</strong> di daftar butir
                    soal.
                  </p>
                  <label class="flex items-center gap-2.5 cursor-pointer text-xs text-secondary-800 dark:text-secondary-200 font-medium select-none">
                    <input
                      type="checkbox"
                      checked={formExamShuffleOptions()}
                      onChange={(e) => setFormExamShuffleOptions(e.currentTarget.checked)}
                      class="rounded text-action focus:ring-action"
                    />
                    <span>🔀 Acak Urutan Opsi Pilihan (A-E) untuk Tiap Butir PG</span>
                  </label>
                  <p class="text-[10px] text-secondary-500 mt-1 ml-6">
                    Dapat dioverride per butir soal melalui tombol <strong>Acak Opsi</strong> di daftar butir soal.
                  </p>
                </div>

                <div class="flex items-center justify-end gap-2.5 pt-3 border-t border-secondary-100 dark:border-secondary-800 shrink-0">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setShowExamModal(false)}
                    disabled={isSavingExam()}
                    class="rounded-full text-xs"
                  >
                    Batal
                  </Button>
                  <Button
                    type="submit"
                    disabled={isSavingExam()}
                    class="rounded-full text-xs font-semibold bg-action text-white hover:bg-action-focus"
                  >
                    {isSavingExam() ? 'Menyimpan...' : 'Simpan Paket Soal'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        </Show>

        {/* Modal Impor Soal Massal */}
        <Show when={showImportModal()}>
          <CbtImportModal
            bankId={importBankId()}
            initialTab={importModalInitialTab()}
            onSuccess={() => {
              setShowImportModal(false);
              refetchExams();
              if (selectedExamForQuestions()) {
                fetchExamQuestions(selectedExamForQuestions()!.id);
              }
            }}
            onClose={() => setShowImportModal(false)}
          />
        </Show>

        {/* Modal Impor Kunci Jawaban Massal (Pasca-Simpan) */}
        <Show when={showBulkKeyModal() && selectedExamForQuestions()}>
          {(exam) => (
            <CbtBulkKeyImportModal
              show={showBulkKeyModal()}
              examId={exam().id}
              examTitle={exam().judul}
              questions={(examQuestions() || []).map((q, idx) => ({
                id: q.id,
                nomorUrut: q.nomorUrut ?? idx + 1,
                tipeSoal: q.tipeSoal,
                rawTipeSoal: q.rawTipeSoal,
                pertanyaan: q.pertanyaan,
                kunciJawaban: q.kunciJawaban,
                opsi: q.opsi,
              }))}
              onClose={() => setShowBulkKeyModal(false)}
              onSuccess={() => {
                setShowBulkKeyModal(false);
                fetchExamQuestions(exam().id);
              }}
            />
          )}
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

        {/* Modal Akses Darurat Pengawas via Passcode */}
        <Modal
          show={showPasscodeModal()}
          onClose={() => setShowPasscodeModal(false)}
          title="🔑 Akses Darurat Pengawas Ruang CBT"
        >
          <form onSubmit={handleJoinByPasscode} class="space-y-4">
            <p class="text-caption text-secondary-600 dark:text-secondary-300">
              Gunakan fitur ini jika Anda ditugaskan mengawas secara mendadak atau menggantikan pengawas lain. Masukkan
              kode passcode yang diberikan oleh pembuat sesi ujian.
            </p>
            <div>
              <label class="block text-caption font-semibold mb-1">Passcode Akses Pengawas:</label>
              <input
                type="text"
                value={passcodeJoinInput()}
                onInput={(e) => setPasscodeJoinInput(e.currentTarget.value.toUpperCase())}
                placeholder="Contoh: A9B2C1"
                maxLength={10}
                class="w-full px-4 py-2.5 rounded-xl border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 font-mono font-bold uppercase text-body focus:ring-2 focus:ring-purple-500/20"
                required
              />
            </div>
            <div class="flex justify-end gap-2 pt-2 border-t border-secondary-100 dark:border-secondary-800">
              <Button
                type="button"
                variant="secondary"
                class="rounded-full text-caption"
                onClick={() => setShowPasscodeModal(false)}
              >
                Batal
              </Button>
              <Button
                type="submit"
                variant="primary"
                class="rounded-full text-caption bg-purple-600 hover:bg-purple-700 text-white font-bold"
                disabled={isJoiningPasscode()}
              >
                {isJoiningPasscode() ? 'Memvalidasi...' : 'Masuk ke Ruangan Pengawas'}
              </Button>
            </div>
          </form>
        </Modal>

        {/* Modal Kelola Pengawas Ruang & Passcode */}
        {/* Modal Kelola Dosen Pemeriksa Esai */}
        <Modal
          show={Boolean(essayGraderSchedule())}
          onClose={() => setEssayGraderSchedule(null)}
          title="📝 Kelola Pemeriksa Esai CBT"
        >
          <div class="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
            <div class="p-3.5 bg-teal-50 dark:bg-teal-950/30 rounded-2xl border border-teal-200 dark:border-teal-900 text-caption text-teal-900 dark:text-teal-200 space-y-1">
              <p class="font-bold">Sesi: {essayGraderSchedule()?.namaSesi}</p>
              <p class="text-xs">
                Dosen yang ditugaskan hanya dapat melihat rekap, review jawaban, dan memberi skor esai. Tidak dapat
                mengubah sesi, mengawasi ruang, atau menyinkronkan nilai.
              </p>
            </div>

            <input
              type="text"
              value={essayGraderSearch()}
              onInput={(e) => setEssayGraderSearch(e.currentTarget.value)}
              placeholder="Cari nama atau email dosen..."
              class="w-full px-3.5 py-2 rounded-xl border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-caption"
            />

            <div class="space-y-1.5 max-h-72 overflow-y-auto pr-1">
              <For each={filteredEssayGraderCandidates()}>
                {(candidate) => {
                  const checked = () => selectedEssayGraderIds().includes(candidate.userId);
                  return (
                    <label class="flex items-center gap-2.5 px-3 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 hover:bg-secondary-50 dark:hover:bg-secondary-700/40 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked()}
                        onChange={(e) => {
                          setSelectedEssayGraderIds((prev) =>
                            e.currentTarget.checked
                              ? [...new Set([...prev, candidate.userId])]
                              : prev.filter((id) => id !== candidate.userId),
                          );
                        }}
                        class="w-4 h-4 accent-[#0066cc]"
                      />
                      <span class="min-w-0">
                        <span class="block text-caption font-semibold text-secondary-800 dark:text-secondary-200 truncate">
                          {candidate.nama}
                        </span>
                        <span class="block text-[11px] text-secondary-500 truncate">{candidate.email || '-'}</span>
                      </span>
                    </label>
                  );
                }}
              </For>
              <Show when={filteredEssayGraderCandidates().length === 0}>
                <p class="text-caption text-secondary-500 italic text-center py-4">Tidak ada dosen aktif yang cocok.</p>
              </Show>
            </div>

            <div class="flex items-center justify-between gap-2 pt-2 border-t border-secondary-100 dark:border-secondary-800">
              <span class="text-[11px] text-secondary-500">{selectedEssayGraderIds().length} dosen dipilih</span>
              <div class="flex gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  class="rounded-full text-caption"
                  onClick={() => setEssayGraderSchedule(null)}
                >
                  Batal
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  class="rounded-full text-caption"
                  disabled={isSavingEssayGraders()}
                  onClick={handleSaveEssayGraders}
                >
                  {isSavingEssayGraders() ? 'Menyimpan...' : 'Simpan Pemeriksa'}
                </Button>
              </div>
            </div>
          </div>
        </Modal>

        {/* Modal Kelola Pengawas Ruang */}
        <Modal
          show={Boolean(proctorModalSchedule())}
          onClose={() => setProctorModalSchedule(null)}
          title="👮 Kelola Pengawas Ruang CBT"
        >
          <div class="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
            <div class="p-3.5 bg-blue-50 dark:bg-blue-950/30 rounded-2xl border border-blue-200 dark:border-blue-900 text-caption text-blue-900 dark:text-blue-200 space-y-1">
              <p class="font-bold">Sesi: {proctorModalSchedule()?.namaSesi}</p>
              <p class="text-xs">
                Dosen/Admin/PLP yang ditugaskan akan dapat memantau ruang ujian, melihat kamera mahasiswa, dan membuka
                kunci peserta.
              </p>
            </div>

            <div>
              <label class="block text-caption font-semibold mb-1">Passcode Darurat Pengawas:</label>
              <div class="flex items-center gap-2">
                <input
                  type="text"
                  value={proctorPasscodeValue()}
                  onInput={(e) => setProctorPasscodeValue(e.currentTarget.value.toUpperCase())}
                  placeholder="Passcode 6 Karakter (Opsional)"
                  maxLength={10}
                  class="flex-1 px-3.5 py-2 rounded-xl border border-secondary-300 dark:border-secondary-700 font-mono font-bold uppercase text-caption bg-white dark:bg-secondary-800"
                />
                <button
                  type="button"
                  onClick={() => setProctorPasscodeValue(Math.random().toString(36).substring(2, 8).toUpperCase())}
                  class="px-3 py-2 rounded-xl bg-secondary-100 hover:bg-secondary-200 text-xs font-semibold"
                >
                  Acak
                </button>
              </div>
              <span class="text-[11px] text-secondary-500 mt-1 block">
                Bagikan passcode ini kepada dosen/pengawas pengganti jika terjadi pergantian mendadak.
              </span>
            </div>

            {/* Pengawas Terpilih (Chips) */}
            <div class="space-y-1.5">
              <div class="flex items-center justify-between text-caption">
                <label class="font-semibold">Pengawas Terpilih ({selectedProctorList().length}):</label>
                <Show when={selectedProctorList().length > 0}>
                  <button
                    type="button"
                    onClick={() => setSelectedProctorUserIds([])}
                    class="text-[11px] font-medium text-rose-600 hover:underline"
                  >
                    Kosongkan Pilihan
                  </button>
                </Show>
              </div>
              <Show
                when={selectedProctorList().length > 0}
                fallback={
                  <p class="text-[11px] text-secondary-500 italic px-1">
                    Belum ada pengawas dipilih. Cari dan centang pengawas di bawah ini.
                  </p>
                }
              >
                <div class="flex flex-wrap gap-1.5 p-2 rounded-2xl bg-secondary-50 dark:bg-secondary-800/40 border border-secondary-200 dark:border-secondary-700 max-h-24 overflow-y-auto">
                  <For each={selectedProctorList()}>
                    {(sel) => (
                      <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0066cc] text-white text-[11px] font-semibold shadow-xs">
                        <span>{sel.label}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedProctorUserIds(selectedProctorUserIds().filter((id) => id !== sel.id))
                          }
                          class="w-4 h-4 rounded-full hover:bg-white/20 flex items-center justify-center leading-none transition active:scale-95"
                          title={`Hapus ${sel.label}`}
                        >
                          ×
                        </button>
                      </span>
                    )}
                  </For>
                </div>
              </Show>
            </div>

            {/* Pencarian & Filter Role Pengawas */}
            <div class="space-y-2">
              <label class="block text-caption font-semibold">Cari &amp; Pilih Dosen / Pengawas:</label>
              <div class="relative">
                <input
                  type="text"
                  value={proctorSearchQuery()}
                  onInput={(e) => setProctorSearchQuery(e.currentTarget.value)}
                  placeholder="Cari nama dosen, email, atau role pengawas..."
                  class="w-full pl-3.5 pr-9 py-2 rounded-full border border-[#e0e0e0] dark:border-secondary-700 text-caption bg-white dark:bg-secondary-800 focus:outline-none focus:ring-2 focus:ring-[#0071e3]"
                />
                <Show when={proctorSearchQuery().length > 0}>
                  <button
                    type="button"
                    onClick={() => setProctorSearchQuery('')}
                    class="absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-secondary-200 dark:bg-secondary-700 text-secondary-700 dark:text-secondary-200 text-xs flex items-center justify-center hover:bg-secondary-300"
                    title="Hapus kata kunci"
                  >
                    ×
                  </button>
                </Show>
              </div>

              <div class="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setProctorRoleFilter('ALL')}
                  class={`px-3 py-1 rounded-full text-[11px] font-semibold transition active:scale-95 ${
                    proctorRoleFilter() === 'ALL'
                      ? 'bg-[#0066cc] text-white'
                      : 'bg-secondary-100 dark:bg-secondary-800 text-secondary-700 dark:text-secondary-300 hover:bg-secondary-200'
                  }`}
                >
                  Semua
                </button>
                <button
                  type="button"
                  onClick={() => setProctorRoleFilter('DOSEN')}
                  class={`px-3 py-1 rounded-full text-[11px] font-semibold transition active:scale-95 ${
                    proctorRoleFilter() === 'DOSEN'
                      ? 'bg-[#0066cc] text-white'
                      : 'bg-secondary-100 dark:bg-secondary-800 text-secondary-700 dark:text-secondary-300 hover:bg-secondary-200'
                  }`}
                >
                  Dosen
                </button>
                <button
                  type="button"
                  onClick={() => setProctorRoleFilter('PLP')}
                  class={`px-3 py-1 rounded-full text-[11px] font-semibold transition active:scale-95 ${
                    proctorRoleFilter() === 'PLP'
                      ? 'bg-[#0066cc] text-white'
                      : 'bg-secondary-100 dark:bg-secondary-800 text-secondary-700 dark:text-secondary-300 hover:bg-secondary-200'
                  }`}
                >
                  PLP / Instruktur
                </button>
                <button
                  type="button"
                  onClick={() => setProctorRoleFilter('ADMIN')}
                  class={`px-3 py-1 rounded-full text-[11px] font-semibold transition active:scale-95 ${
                    proctorRoleFilter() === 'ADMIN'
                      ? 'bg-[#0066cc] text-white'
                      : 'bg-secondary-100 dark:bg-secondary-800 text-secondary-700 dark:text-secondary-300 hover:bg-secondary-200'
                  }`}
                >
                  Admin / Prodi
                </button>
              </div>

              <div class="space-y-1.5 max-h-56 overflow-y-auto border border-[#e0e0e0] dark:border-secondary-700 rounded-2xl p-2 bg-secondary-50/50 dark:bg-secondary-800/30">
                <Show
                  when={filteredProctorCandidates().length > 0}
                  fallback={
                    <div class="p-4 text-center text-caption text-secondary-500">
                      Tidak ditemukan pengawas yang cocok dengan pencarian "{proctorSearchQuery()}".
                    </div>
                  }
                >
                  <For each={filteredProctorCandidates()}>
                    {(cand) => {
                      const isSelected = () => selectedProctorUserIds().includes(cand.id);
                      const displayName = () => cand.nama || cand.namaLengkap || cand.email || `User #${cand.id}`;
                      const rolesList = () => normalizeCandidateRoles(cand);
                      const toggle = () => {
                        if (isSelected()) {
                          setSelectedProctorUserIds(selectedProctorUserIds().filter((id) => id !== cand.id));
                        } else {
                          setSelectedProctorUserIds([...selectedProctorUserIds(), cand.id]);
                        }
                      };
                      return (
                        <div
                          onClick={toggle}
                          class={`p-2.5 rounded-xl border flex items-center justify-between gap-2 cursor-pointer transition ${
                            isSelected()
                              ? 'bg-blue-50/80 dark:bg-blue-950/40 border-[#0066cc]/50 text-secondary-900 dark:text-secondary-100'
                              : 'bg-white dark:bg-secondary-800 border-[#e0e0e0] dark:border-secondary-700 hover:bg-secondary-100/70'
                          }`}
                        >
                          <div class="min-w-0 flex-1 space-y-0.5">
                            <div class="flex items-center gap-1.5 flex-wrap">
                              <p class="font-bold text-caption text-secondary-900 dark:text-secondary-100 truncate">
                                {displayName()}
                              </p>
                              <For each={rolesList()}>
                                {(roleName) => (
                                  <span class="px-1.5 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-secondary-100 dark:bg-secondary-700 text-secondary-700 dark:text-secondary-200">
                                    {roleName}
                                  </span>
                                )}
                              </For>
                            </div>
                            <Show when={cand.email}>
                              <p class="text-[11px] text-secondary-500 truncate">{cand.email}</p>
                            </Show>
                          </div>
                          <input
                            type="checkbox"
                            checked={isSelected()}
                            class="rounded text-[#0066cc] pointer-events-none shrink-0"
                          />
                        </div>
                      );
                    }}
                  </For>
                </Show>
              </div>
              <p class="text-[11px] text-secondary-500 text-right">
                Menampilkan {filteredProctorCandidates().length} dari {proctorCandidates().length} kandidat pengawas
              </p>
            </div>

            <div class="flex justify-end gap-2 pt-3 border-t border-secondary-100 dark:border-secondary-800">
              <Button
                type="button"
                variant="secondary"
                class="rounded-full text-caption"
                onClick={() => setProctorModalSchedule(null)}
              >
                Batal
              </Button>
              <Button
                type="button"
                variant="primary"
                class="rounded-full text-caption bg-purple-600 hover:bg-purple-700 text-white font-bold"
                disabled={isSavingProctors()}
                onClick={handleSaveProctors}
              >
                {isSavingProctors() ? 'Menyimpan...' : 'Simpan Penugasan Pengawas'}
              </Button>
            </div>
          </div>
        </Modal>

        {/* Modal Buat Sesi Remedial / Susulan */}
        <Modal
          show={Boolean(followUpSchedule())}
          onClose={() => setFollowUpSchedule(null)}
          title={followUpSessionType() === 'REMEDIAL' ? '📈 Buat Sesi Remedial CBT' : '🔄 Buat Sesi Susulan CBT'}
        >
          <form onSubmit={handleCreateFollowUp} class="space-y-4">
            {/* Segmented Control: Pilihan Jenis Sesi */}
            <div class="flex items-center p-1 rounded-2xl bg-secondary-100 dark:bg-secondary-800 border border-secondary-200 dark:border-secondary-700">
              <button
                type="button"
                onClick={() => {
                  setFollowUpSessionType('REMEDIAL');
                  if (followUpSchedule()) {
                    setFollowUpNamaSesi(`${followUpSchedule()!.namaSesi} (Remedial)`);
                  }
                  setFollowUpTargetFilter('FAILED_ONLY');
                }}
                class={`flex-1 py-1.5 rounded-xl text-caption font-bold transition flex items-center justify-center gap-1.5 ${
                  followUpSessionType() === 'REMEDIAL'
                    ? 'bg-white dark:bg-secondary-900 text-emerald-600 dark:text-emerald-400 shadow-sm'
                    : 'text-secondary-600 dark:text-secondary-400 hover:text-secondary-900'
                }`}
              >
                <span>📈</span>
                <span>Sesi Remedial</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setFollowUpSessionType('SUSULAN');
                  if (followUpSchedule()) {
                    setFollowUpNamaSesi(`${followUpSchedule()!.namaSesi} (Susulan)`);
                  }
                  setFollowUpTargetFilter('UNATTEMPTED_ONLY');
                }}
                class={`flex-1 py-1.5 rounded-xl text-caption font-bold transition flex items-center justify-center gap-1.5 ${
                  followUpSessionType() === 'SUSULAN'
                    ? 'bg-white dark:bg-secondary-900 text-blue-600 dark:text-blue-400 shadow-sm'
                    : 'text-secondary-600 dark:text-secondary-400 hover:text-secondary-900'
                }`}
              >
                <span>🔄</span>
                <span>Sesi Susulan</span>
              </button>
            </div>

            <div class="p-3.5 bg-amber-50 dark:bg-amber-950/30 rounded-2xl border border-amber-200 dark:border-amber-900 text-caption text-amber-900 dark:text-amber-200 space-y-1">
              <p class="font-bold">Sesi Induk: {followUpSchedule()?.namaSesi}</p>
              <p class="text-xs">
                {followUpSessionType() === 'REMEDIAL'
                  ? 'Sesi remedial akan membandingkan nilai baru peserta dengan nilai sesi induk untuk melihat tren peningkatan atau penurunan nilai.'
                  : 'Sesi susulan disiapkan untuk peserta yang belum mengerjakan atau berhalangan hadir pada sesi awal.'}
              </p>
            </div>

            <div>
              <label class="block text-caption font-semibold mb-1">
                {followUpSessionType() === 'REMEDIAL' ? 'Nama Sesi Remedial:' : 'Nama Sesi Susulan:'}
              </label>
              <input
                type="text"
                value={followUpNamaSesi()}
                onInput={(e) => setFollowUpNamaSesi(e.currentTarget.value)}
                class="w-full px-3.5 py-2 text-caption rounded-xl border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800"
                required
              />
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-caption font-semibold mb-1">Waktu Mulai:</label>
                <input
                  type="datetime-local"
                  value={followUpWaktuMulai()}
                  onInput={(e) => setFollowUpWaktuMulai(e.currentTarget.value)}
                  class="w-full px-3.5 py-2 text-caption rounded-xl border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800"
                  required
                />
              </div>
              <div>
                <label class="block text-caption font-semibold mb-1">Waktu Selesai (Batas Akhir):</label>
                <input
                  type="datetime-local"
                  value={followUpWaktuSelesai()}
                  onInput={(e) => setFollowUpWaktuSelesai(e.currentTarget.value)}
                  class="w-full px-3.5 py-2 text-caption rounded-xl border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800"
                />
              </div>
            </div>

            <div class="space-y-2">
              <div class="flex items-center justify-between gap-2">
                <label class="block text-caption font-semibold">Paket Soal untuk Sesi Ini:</label>
                <button
                  type="button"
                  onClick={() => {
                    const parent = followUpSchedule();
                    if (!parent) return;
                    setFollowUpPackageExamIds(
                      parent.packages && parent.packages.length > 0
                        ? parent.packages.map((pkg) => pkg.examId)
                        : [parent.examId],
                    );
                  }}
                  class="text-[11px] font-semibold text-action hover:underline"
                >
                  Pakai Paket Sesi Induk
                </button>
              </div>
              <div class="flex flex-col sm:flex-row sm:items-center gap-2">
                <div class="relative flex-1">
                  <input
                    type="text"
                    value={followUpPackageSearch()}
                    onInput={(e) => setFollowUpPackageSearch(e.currentTarget.value)}
                    placeholder="Cari kode atau judul paket soal..."
                    class="w-full pl-8 pr-3 py-1.5 text-[11px] rounded-full border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-800 dark:text-secondary-100 focus:outline-none focus:ring-2 focus:ring-action/30"
                  />
                  <span class="absolute left-2.5 top-1.5 text-secondary-400 text-[11px]">🔍</span>
                </div>
                <div class="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleSelectAllVisibleFollowUpPackages}
                    disabled={followUpAvailableExams().length === 0}
                    class="px-2.5 py-1.5 rounded-full border border-secondary-200 dark:border-secondary-700 text-[11px] font-semibold text-secondary-700 dark:text-secondary-200 hover:bg-secondary-50 dark:hover:bg-secondary-800 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {allVisibleFollowUpPackagesSelected() ? 'Batal Pilih Semua' : 'Pilih Semua'}
                  </button>
                  <span class="text-[11px] font-semibold text-secondary-500">
                    {followUpPackageExamIds().length} dipilih
                  </span>
                </div>
              </div>
              <div class="max-h-52 overflow-y-auto rounded-xl border border-secondary-200 dark:border-secondary-700 p-2 space-y-1.5">
                <Show
                  when={followUpAvailableExams().length > 0}
                  fallback={
                    <p class="p-3 text-center text-[11px] text-secondary-500">
                      Tidak ada paket soal yang cocok dengan pencarian.
                    </p>
                  }
                >
                  <For each={followUpAvailableExams()}>
                    {(exam) => (
                      <label class="flex items-start gap-2.5 p-2 rounded-lg hover:bg-secondary-50 dark:hover:bg-secondary-800/60 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={followUpPackageExamIds().includes(exam.id)}
                          onChange={(e) => toggleFollowUpPackage(exam.id, e.currentTarget.checked)}
                          class="mt-0.5 rounded text-action focus:ring-action"
                        />
                        <span class="text-[11px] leading-snug">
                          <span class="font-semibold text-secondary-800 dark:text-secondary-100">
                            [{exam.kodeUjian || exam.kode || `#${exam.id}`}] {exam.judul}
                          </span>
                          <Show when={followUpSchedule()?.packages?.some((pkg) => pkg.examId === exam.id)}>
                            <span class="ml-1 px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[9px] font-bold">
                              Paket induk
                            </span>
                          </Show>
                        </span>
                      </label>
                    )}
                  </For>
                </Show>
              </div>
              <p class="text-[11px] text-secondary-500 dark:text-secondary-400">
                Bawaan mengikuti paket sesi induk. Pilih paket lain untuk mengganti; minimal satu paket wajib dipilih.
              </p>
            </div>

            <div>
              <label class="block text-caption font-semibold mb-2">Pilih Kriteria Peserta:</label>
              <div class="space-y-2">
                <label class="flex items-start gap-2.5 p-3 rounded-xl border border-secondary-200 dark:border-secondary-700 hover:bg-secondary-50 cursor-pointer">
                  <input
                    type="radio"
                    name="targetFilter"
                    checked={followUpTargetFilter() === 'FAILED_ONLY'}
                    onChange={() => setFollowUpTargetFilter('FAILED_ONLY')}
                    class="mt-0.5 text-action"
                  />
                  <div>
                    <span class="text-caption font-bold block">
                      Nilai Belum Lulus (Di Bawah Passing Grade &lt; {followUpSchedule()?.passingGrade ?? 60})
                    </span>
                    <span class="text-[11px] text-secondary-500">
                      Hanya peserta yang sudah mengumpulkan namun nilainya belum mencapai passing grade.
                    </span>
                  </div>
                </label>
                <label class="flex items-start gap-2.5 p-3 rounded-xl border border-secondary-200 dark:border-secondary-700 hover:bg-secondary-50 cursor-pointer">
                  <input
                    type="radio"
                    name="targetFilter"
                    checked={followUpTargetFilter() === 'ALL_PARTICIPANTS'}
                    onChange={() => setFollowUpTargetFilter('ALL_PARTICIPANTS')}
                    class="mt-0.5 text-action"
                  />
                  <div>
                    <span class="text-caption font-bold block">Seluruh Peserta Sesi Induk</span>
                    <span class="text-[11px] text-secondary-500">
                      Salin seluruh peserta sesi induk ke dalam sesi ini.
                    </span>
                  </div>
                </label>
                <label class="flex items-start gap-2.5 p-3 rounded-xl border border-secondary-200 dark:border-secondary-700 hover:bg-secondary-50 cursor-pointer">
                  <input
                    type="radio"
                    name="targetFilter"
                    checked={followUpTargetFilter() === 'UNATTEMPTED_ONLY'}
                    onChange={() => setFollowUpTargetFilter('UNATTEMPTED_ONLY')}
                    class="mt-0.5 text-action"
                  />
                  <div>
                    <span class="text-caption font-bold block">Belum Mengerjakan (Absen / Terlewat)</span>
                    <span class="text-[11px] text-secondary-500">
                      Hanya peserta yang belum pernah memulai ujian sama sekali pada sesi induk.
                    </span>
                  </div>
                </label>
              </div>
            </div>

            <div class="flex justify-end gap-2 pt-3 border-t border-secondary-100 dark:border-secondary-800">
              <Button
                type="button"
                variant="secondary"
                class="rounded-full text-caption"
                onClick={() => setFollowUpSchedule(null)}
              >
                Batal
              </Button>
              <Button
                type="submit"
                variant="primary"
                class={`rounded-full text-caption text-white font-bold ${
                  followUpSessionType() === 'REMEDIAL'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}
                disabled={isCreatingFollowUp()}
              >
                {isCreatingFollowUp()
                  ? 'Memproses...'
                  : followUpSessionType() === 'REMEDIAL'
                    ? 'Buat Sesi Remedial'
                    : 'Buat Sesi Susulan'}
              </Button>
            </div>
          </form>
        </Modal>

        {/* ==================== MODAL CETAK NASKAH SOAL (PBT FALLBACK) ==================== */}
        <Modal
          isOpen={showPrintModal()}
          onClose={() => setShowPrintModal(false)}
          title="🖨️ Cetak Naskah Soal Ujian (PBT Fallback)"
          maxWidth="2xl"
        >
          <div class="space-y-4 py-2 text-caption">
            <Show when={isLoadingPrintData()}>
              <div class="text-center py-8 text-secondary-500">
                <div class="inline-block animate-spin rounded-full h-8 w-8 border-4 border-secondary-300 border-t-action mb-2" />
                <p>Memuat naskah soal dan komponen ujian...</p>
              </div>
            </Show>

            <Show when={!isLoadingPrintData() && printExamData()}>
              {(() => {
                const exam = printExamData()?.exam;
                const questions = printExamData()?.questions || [];
                return (
                  <div class="space-y-4">
                    {/* Ringkasan Naskah */}
                    <div class="p-4 rounded-2xl bg-secondary-50 dark:bg-secondary-800/60 border border-secondary-200 dark:border-secondary-700 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div class="text-xs font-mono font-bold text-action dark:text-action-light">
                          {exam?.kodeUjian}
                        </div>
                        <h4 class="text-body font-bold text-secondary-900 dark:text-white">{exam?.judul}</h4>
                        <div class="text-[11px] text-secondary-500 mt-0.5">
                          {exam?.mataKuliahNama || 'Mata Kuliah Umum'} • Dosen: {exam?.ownerNamaSnapshot || '-'}
                        </div>
                      </div>
                      <div class="flex items-center gap-3 text-right">
                        <div class="bg-white dark:bg-secondary-900 px-3 py-1.5 rounded-xl border border-secondary-200 dark:border-secondary-700 text-xs">
                          <div class="text-[10px] text-secondary-400 font-semibold uppercase">Total Soal</div>
                          <div class="font-bold text-secondary-900 dark:text-white">{questions.length} Butir</div>
                        </div>
                        <div class="bg-white dark:bg-secondary-900 px-3 py-1.5 rounded-xl border border-secondary-200 dark:border-secondary-700 text-xs">
                          <div class="text-[10px] text-secondary-400 font-semibold uppercase">Total Bobot</div>
                          <div class="font-bold text-secondary-900 dark:text-white">{exam?.totalPoints} Poin</div>
                        </div>
                        <div class="bg-white dark:bg-secondary-900 px-3 py-1.5 rounded-xl border border-secondary-200 dark:border-secondary-700 text-xs">
                          <div class="text-[10px] text-secondary-400 font-semibold uppercase">Durasi</div>
                          <div class="font-bold text-secondary-900 dark:text-white">{exam?.durasiMenit} Menit</div>
                        </div>
                      </div>
                    </div>

                    {/* Pilihan Format Cetak */}
                    <div>
                      <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1.5">
                        Pilih Format Cetak:
                      </label>
                      <div class="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                        <label
                          class={`p-3 rounded-2xl border cursor-pointer transition flex flex-col justify-between ${
                            printMode() === 'QUESTIONS_ONLY'
                              ? 'border-action bg-action/5 dark:bg-action/10 text-secondary-900 dark:text-white shadow-sm'
                              : 'border-secondary-200 dark:border-secondary-700 hover:bg-secondary-50 dark:hover:bg-secondary-800'
                          }`}
                        >
                          <div class="flex items-center justify-between mb-1">
                            <span class="font-bold text-xs flex items-center gap-1.5">
                              <span>📄</span> Naskah Soal Saja
                            </span>
                            <input
                              type="radio"
                              name="printMode"
                              checked={printMode() === 'QUESTIONS_ONLY'}
                              onChange={() => setPrintMode('QUESTIONS_ONLY')}
                              class="text-action"
                            />
                          </div>
                          <p class="text-[11px] text-secondary-500">Lembar soal siap dibagikan ke mahasiswa.</p>
                        </label>

                        <label
                          class={`p-3 rounded-2xl border cursor-pointer transition flex flex-col justify-between ${
                            printMode() === 'QUESTIONS_WITH_LJK'
                              ? 'border-action bg-action/5 dark:bg-action/10 text-secondary-900 dark:text-white shadow-sm'
                              : 'border-secondary-200 dark:border-secondary-700 hover:bg-secondary-50 dark:hover:bg-secondary-800'
                          }`}
                        >
                          <div class="flex items-center justify-between mb-1">
                            <span class="font-bold text-xs flex items-center gap-1.5">
                              <span>📝</span> Soal + Formulir LJK
                            </span>
                            <input
                              type="radio"
                              name="printMode"
                              checked={printMode() === 'QUESTIONS_WITH_LJK'}
                              onChange={() => setPrintMode('QUESTIONS_WITH_LJK')}
                              class="text-action"
                            />
                          </div>
                          <p class="text-[11px] text-secondary-500">
                            Termasuk lembar jawab komputer (LJK bubble) terpisah.
                          </p>
                        </label>

                        <label
                          class={`p-3 rounded-2xl border cursor-pointer transition flex flex-col justify-between ${
                            printMode() === 'QUESTIONS_WITH_KEYS'
                              ? 'border-action bg-action/5 dark:bg-action/10 text-secondary-900 dark:text-white shadow-sm'
                              : 'border-secondary-200 dark:border-secondary-700 hover:bg-secondary-50 dark:hover:bg-secondary-800'
                          }`}
                        >
                          <div class="flex items-center justify-between mb-1">
                            <span class="font-bold text-xs flex items-center gap-1.5">
                              <span>🔑</span> Soal + Kunci & Rubrik
                            </span>
                            <input
                              type="radio"
                              name="printMode"
                              checked={printMode() === 'QUESTIONS_WITH_KEYS'}
                              onChange={() => setPrintMode('QUESTIONS_WITH_KEYS')}
                              class="text-action"
                            />
                          </div>
                          <p class="text-[11px] text-secondary-500">
                            Lengkap kunci jawaban & rubrik esai (Arsip Dosen).
                          </p>
                        </label>
                      </div>
                    </div>

                    {/* Pengaturan Ekstra */}
                    <div class="p-3.5 rounded-2xl border border-secondary-200 dark:border-secondary-700 space-y-2.5">
                      <div class="font-semibold text-secondary-700 dark:text-secondary-300 text-xs">
                        Pengaturan Tampilan Cetak:
                      </div>
                      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <label class="flex items-center gap-2 cursor-pointer text-xs">
                          <input
                            type="checkbox"
                            checked={printIncludeStudentBox()}
                            onChange={(e) => setPrintIncludeStudentBox(e.currentTarget.checked)}
                            class="rounded text-action"
                          />
                          <span>Kotak Identitas Mahasiswa</span>
                        </label>

                        <label class="flex items-center gap-2 cursor-pointer text-xs">
                          <input
                            type="checkbox"
                            checked={printIncludePoints()}
                            onChange={(e) => setPrintIncludePoints(e.currentTarget.checked)}
                            class="rounded text-action"
                          />
                          <span>Tampilkan Bobot Poin Soal</span>
                        </label>

                        <div class="flex items-center gap-2 text-xs">
                          <span class="text-secondary-500">Ukuran Teks:</span>
                          <select
                            value={printFontSize()}
                            onChange={(e) => setPrintFontSize(e.currentTarget.value as 'sm' | 'md' | 'lg')}
                            class="px-2 py-1 rounded-lg border border-secondary-200 dark:border-secondary-700 text-xs bg-white dark:bg-secondary-800"
                          >
                            <option value="sm">Kecil (Hemat Kertas)</option>
                            <option value="md">Standar (13.5px)</option>
                            <option value="lg">Besar (Nyaman Baca)</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* Modal Footer */}
                    <div class="flex justify-end gap-2 pt-3 border-t border-secondary-100 dark:border-secondary-800">
                      <Button
                        type="button"
                        variant="secondary"
                        class="rounded-full text-caption"
                        onClick={() => setShowPrintModal(false)}
                      >
                        Tutup
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        class="rounded-full text-caption text-white font-bold bg-emerald-600 hover:bg-emerald-700 flex items-center gap-1.5"
                        onClick={handleExecutePrintExam}
                      >
                        <span>🖨️</span> Buka Lembar Cetak (PDF / Print)
                      </Button>
                    </div>
                  </div>
                );
              })()}
            </Show>
          </div>
        </Modal>

        {/* Modal Dialog In-App */}
        <CbtDialogModal dialog={cbtDialog.dialog()} onClose={cbtDialog.close} />
      </div>
    </MainLayout>
  );
}
