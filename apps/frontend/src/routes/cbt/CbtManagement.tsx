import { A, useSearchParams } from '@solidjs/router';
import { createResource, createSignal, For, onMount, Show } from 'solid-js';
import { CbtImportModal } from '../../components/cbt/CbtImportModal';
import { MainLayout } from '../../components/MainLayout';
import { Button } from '../../components/ui/Button';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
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
  totalQuestions?: number;
  totalSoal?: number;
  totalBobot?: number;
}

interface CbtQuestionItem {
  id: number;
  tipeSoal: 'PILIHAN_GANDA' | 'ESAI' | 'ISIAN_SINGKAT';
  pertanyaan: string;
  bobot: number;
  kunciJawaban: string | null;
  opsi: Array<{ label: string; text: string }>;
  rubrikPenskoran: string | null;
  nomorUrut?: number;
}

interface AcademicTargetItem {
  id?: number;
  kelasId?: number;
  nama?: string;
  namaKelas?: string;
  kodeMk: string;
  namaMk: string;
  semester?: string;
  tahunAjaran?: string;
  prodiNama: string;
}

export default function CbtManagement() {
  const [activeTab, setActiveTab] = createSignal<'schedules' | 'exams'>('schedules');
  const [copiedToken, setCopiedToken] = createSignal<string | null>(null);
  const [showGuideModal, setShowGuideModal] = createSignal(false);

  // ==================== STATE SESI UJIAN ====================
  const [showResetModal, setShowResetModal] = createSignal(false);
  const [resetScheduleId, setResetScheduleId] = createSignal<number | null>(null);
  const [resetNomorPeserta, setResetNomorPeserta] = createSignal('');
  const [resetReason, setResetReason] = createSignal('');
  const [isResetting, setIsResetting] = createSignal(false);

  // Settings Modal (Opsi Nilai, Batas Gabung, Durasi)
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

  // Create / Edit Schedule Modal
  const [searchParams] = useSearchParams();
  const [bapContextInfo, setBapContextInfo] = createSignal<{
    kelasKuliahId: number;
    materi: string;
    pertemuanKe: string;
  } | null>(null);
  const [formModePelaksanaan, setFormModePelaksanaan] = createSignal<'SERENTAK' | 'MANDIRI'>('SERENTAK');
  const [showScheduleModal, setShowScheduleModal] = createSignal(false);
  const [isEditingSchedule, setIsEditingSchedule] = createSignal(false);
  const [editingScheduleId, setEditingScheduleId] = createSignal<number | null>(null);
  const [formExamId, setFormExamId] = createSignal<number | null>(null);
  const [formNamaSesi, setFormNamaSesi] = createSignal('');
  const [formRuangan, setFormRuangan] = createSignal('Online / Lab CBT');
  const [formWaktuMulai, setFormWaktuMulai] = createSignal('');
  const [formWaktuSelesai, setFormWaktuSelesai] = createSignal('');
  const [formDurasiMenit, setFormDurasiMenit] = createSignal(90);
  const [formPassingGrade, setFormPassingGrade] = createSignal(60);
  const [formTokenRuang, setFormTokenRuang] = createSignal('');
  const [formKelasKuliahId, setFormKelasKuliahId] = createSignal<number | null>(null);
  const [formAutoEnrollClass, setFormAutoEnrollClass] = createSignal(true);
  const [formStatusSesi, setFormStatusSesi] = createSignal<'TERJADWAL' | 'BERLANGSUNG' | 'SELESAI' | 'DITUTUP'>(
    'TERJADWAL',
  );
  const [isSavingSchedule, setIsSavingSchedule] = createSignal(false);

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
  const [isSavingExam, setIsSavingExam] = createSignal(false);

  // ==================== STATE BUTIR SOAL ====================
  const [selectedExamForQuestions, setSelectedExamForQuestions] = createSignal<CbtExamItem | null>(null);
  const [showQuestionsModal, setShowQuestionsModal] = createSignal(false);
  const [examQuestions, setExamQuestions] = createSignal<CbtQuestionItem[]>([]);
  const [loadingQuestions, setLoadingQuestions] = createSignal(false);

  const [showUpsertQuestionModal, setShowUpsertQuestionModal] = createSignal(false);
  const [editingQuestionId, setEditingQuestionId] = createSignal<number | null>(null);
  const [qTipe, setQTipe] = createSignal<'PILIHAN_GANDA' | 'ESAI' | 'ISIAN_SINGKAT'>('PILIHAN_GANDA');
  const [qPertanyaan, setQPertanyaan] = createSignal('');
  const [qBobot, setQBobot] = createSignal<number>(2.5);
  const [qKunci, setQKunci] = createSignal('A');
  const [qRubrik, setQRubrik] = createSignal('');
  const [qOpsi, setQOpsi] = createSignal([
    { label: 'A', text: '' },
    { label: 'B', text: '' },
    { label: 'C', text: '' },
    { label: 'D', text: '' },
    { label: 'E', text: '' },
  ]);
  const [isSavingQuestion, setIsSavingQuestion] = createSignal(false);

  // State Import Modal
  const [showImportModal, setShowImportModal] = createSignal(false);
  const [importBankId, setImportBankId] = createSignal<number | undefined>(undefined);

  const toLocalDatetime = (dateStr?: string) => {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  // Resources
  const [schedules, { refetch: refetchSchedules }] = createResource(async (): Promise<CbtScheduleItem[]> => {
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

  const [exams, { refetch: refetchExams }] = createResource(async (): Promise<CbtExamItem[]> => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/exams`, {
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      if (!res.ok) throw new Error('Gagal memuat paket soal CBT');
      const json = await res.json();
      return json.data || [];
    } catch {
      return [];
    }
  });

  const [academicTargets] = createResource(async (): Promise<AcademicTargetItem[]> => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/academic-targets`, {
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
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

  // Unduh CSV Skor Sesi
  const handleDownloadScheduleCsv = async (scheduleId: number) => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}/export-scores`, {
        credentials: 'include',
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      if (!res.ok) throw new Error('Gagal mengunduh CSV.');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rekap-nilai-cbt-sesi-${scheduleId}.csv`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal mengunduh CSV.');
    }
  };

  // Tangkap query param dari halaman BAP Perkuliahan
  onMount(() => {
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
  const handleOpenCreateScheduleModal = () => {
    setIsEditingSchedule(false);
    setEditingScheduleId(null);
    setFormModePelaksanaan('SERENTAK');
    setFormExamId(exams() && exams()!.length > 0 ? exams()![0].id : null);
    setFormNamaSesi('Sesi Ujian Semester');
    setFormRuangan('Lab Komputer / Online');

    const now = new Date();
    setFormWaktuMulai(toLocalDatetime(now.toISOString()));
    setFormWaktuSelesai(''); // Opsional pada mode Serentak
    setFormDurasiMenit(90);
    setFormPassingGrade(60);
    setFormTokenRuang('');
    setFormKelasKuliahId(null);
    setFormAutoEnrollClass(true);
    setFormStatusSesi('TERJADWAL');
    setShowScheduleModal(true);
  };

  const handleOpenEditScheduleModal = (item: CbtScheduleItem) => {
    setIsEditingSchedule(true);
    setEditingScheduleId(item.id);
    setFormExamId(item.examId);
    setFormNamaSesi(item.namaSesi);
    setFormRuangan(item.ruangan || 'Online / Lab CBT');
    setFormWaktuMulai(toLocalDatetime(item.waktuMulai));
    setFormWaktuSelesai(item.waktuSelesai ? toLocalDatetime(item.waktuSelesai) : '');
    setFormModePelaksanaan('SERENTAK');
    setFormDurasiMenit(item.durasiMenit || 90);
    setFormPassingGrade(item.passingGrade ?? 60);
    setFormTokenRuang(item.tokenRuang);
    setFormKelasKuliahId(item.kelasKuliahId);
    setFormAutoEnrollClass(false);
    setFormStatusSesi(item.statusSesi);
    setShowScheduleModal(true);
  };

  const handleSaveSchedule = async (e: Event) => {
    e.preventDefault();
    if (!formNamaSesi().trim()) {
      alert('Nama sesi ujian wajib diisi.');
      return;
    }

    if (formModePelaksanaan() === 'MANDIRI' && !formWaktuSelesai()) {
      alert('Waktu selesai wajib diisi untuk mode pengerjaan mandiri sebagai batas akhir pengumpulan.');
      return;
    }

    setIsSavingSchedule(true);
    try {
      const token = localStorage.getItem('token');
      const payload: Record<string, unknown> = {
        namaSesi: formNamaSesi().trim(),
        ruangan: formRuangan().trim() || null,
        waktuMulai: formWaktuMulai() ? new Date(formWaktuMulai()).toISOString() : undefined,
        waktuSelesai: formWaktuSelesai() ? new Date(formWaktuSelesai()).toISOString() : undefined,
        modePelaksanaan: formModePelaksanaan(),
        durasiMenit: Number(formDurasiMenit()) || 90,
        passingGrade: Number(formPassingGrade()) || 60,
        tokenRuang: formTokenRuang().trim() || undefined,
        kelasKuliahId: formKelasKuliahId() || undefined,
      };

      let url = `${API_URL}/cbt/schedules`;
      let method = 'POST';

      if (isEditingSchedule()) {
        url = `${API_URL}/cbt/schedules/${editingScheduleId()}`;
        method = 'PUT';
        payload.statusSesi = formStatusSesi();
      } else {
        if (!formExamId()) {
          alert('Pilih paket soal terlebih dahulu.');
          setIsSavingSchedule(false);
          return;
        }
        payload.examId = formExamId();
        payload.autoEnrollClass = formAutoEnrollClass();
      }

      const res = await fetch(url, {
        method,
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan sesi ujian.');

      alert(json.message || 'Sesi ujian berhasil disimpan.');
      setShowScheduleModal(false);
      refetchSchedules();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal menyimpan sesi ujian.');
    } finally {
      setIsSavingSchedule(false);
    }
  };

  const handleDeleteSchedule = async (scheduleId: number, namaSesi: string) => {
    if (!confirm(`Apakah Anda yakin ingin menghapus sesi ujian "${namaSesi}" beserta seluruh data peserta terkait?`)) {
      return;
    }

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/schedules/${scheduleId}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menghapus sesi ujian.');
      alert('Sesi ujian berhasil dihapus.');
      refetchSchedules();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal menghapus sesi ujian.');
    }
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
      refetchSchedules();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal membuka akses ujian peserta.');
    } finally {
      setIsResetting(false);
    }
  };

  // Pengaturan Nilai & Passing Grade Sesi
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
      alert(json.message || 'Pengaturan jadwal sesi berhasil diperbarui!');
      setShowSettingsModal(false);
      refetchSchedules();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan sesi.');
    } finally {
      setIsSavingSettings(false);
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
    setShowExamModal(true);
  };

  const handleSaveExam = async (e: Event) => {
    e.preventDefault();
    if (!formExamJudul().trim()) {
      alert('Judul paket soal wajib diisi.');
      return;
    }

    setIsSavingExam(true);
    try {
      const token = localStorage.getItem('token');
      const payload: Record<string, unknown> = {
        kode: formExamKode().trim(),
        judul: formExamJudul().trim(),
        deskripsi: formExamDeskripsi().trim() || null,
        kategori: formExamKategori().trim() || 'UTS',
        durasiMenit: Number(formExamDurasi()) || 90,
        passingGrade: Number(formExamPassingGrade()) || 60,
      };

      const url = isEditingExam() ? `${API_URL}/cbt/exams/${editingExamId()}` : `${API_URL}/cbt/exams`;
      const method = isEditingExam() ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan paket soal.');

      alert(json.message || 'Paket soal berhasil disimpan.');
      setShowExamModal(false);
      refetchExams();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal menyimpan paket soal.');
    } finally {
      setIsSavingExam(false);
    }
  };

  const handleDeleteExam = async (examId: number, judul: string) => {
    if (!confirm(`Apakah Anda yakin ingin menghapus paket soal "${judul}"?`)) {
      return;
    }

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/exams/${examId}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menghapus paket soal.');
      alert('Paket soal berhasil dihapus.');
      refetchExams();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal menghapus paket soal.');
    }
  };

  // ==================== KELOLA BUTIR SOAL ====================
  const fetchExamQuestions = async (examId: number) => {
    setLoadingQuestions(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/exams/${examId}/questions`, {
        credentials: 'include',
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      const json = await res.json();
      if (res.ok && json.data) {
        setExamQuestions(json.data as CbtQuestionItem[]);
      }
    } catch {
      setExamQuestions([]);
    } finally {
      setLoadingQuestions(false);
    }
  };

  const handleOpenQuestionsModal = async (exam: CbtExamItem) => {
    setSelectedExamForQuestions(exam);
    setShowQuestionsModal(true);
    await fetchExamQuestions(exam.id);
  };

  const handleOpenCreateQuestionModal = () => {
    setEditingQuestionId(null);
    setQTipe('PILIHAN_GANDA');
    setQPertanyaan('');
    setQBobot(2.5);
    setQKunci('A');
    setQRubrik('');
    setQOpsi([
      { label: 'A', text: '' },
      { label: 'B', text: '' },
      { label: 'C', text: '' },
      { label: 'D', text: '' },
      { label: 'E', text: '' },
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

    const baseLabels = ['A', 'B', 'C', 'D', 'E'];
    const currentOps = q.opsi || [];
    const populated = baseLabels.map((lbl) => {
      const found = currentOps.find((o) => o.label === lbl);
      return { label: lbl, text: found ? found.text : '' };
    });
    setQOpsi(populated);
    setShowUpsertQuestionModal(true);
  };

  const handleSaveQuestion = async (e: Event) => {
    e.preventDefault();
    const exam = selectedExamForQuestions();
    if (!exam) return;

    if (!qPertanyaan().trim()) {
      alert('Isi pertanyaan wajib diisi.');
      return;
    }

    setIsSavingQuestion(true);
    try {
      const token = localStorage.getItem('token');
      const payload: Record<string, unknown> = {
        tipeSoal: qTipe(),
        pertanyaan: qPertanyaan().trim(),
        bobot: Number(qBobot()) || 1,
        rubrikPenskoran: qRubrik().trim() || null,
        kunciJawaban: qTipe() === 'ESAI' ? null : qKunci().trim(),
        opsi: qTipe() === 'PILIHAN_GANDA' ? qOpsi().filter((o) => o.text.trim().length > 0) : undefined,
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
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan butir soal.');

      alert('Butir soal berhasil disimpan.');
      setShowUpsertQuestionModal(false);
      await fetchExamQuestions(exam.id);
      refetchExams();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal menyimpan butir soal.');
    } finally {
      setIsSavingQuestion(false);
    }
  };

  const handleDeleteQuestion = async (questionId: number) => {
    const exam = selectedExamForQuestions();
    if (!exam) return;

    if (!confirm('Apakah Anda yakin ingin menghapus butir soal ini dari paket ujian?')) {
      return;
    }

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/exams/${exam.id}/questions/${questionId}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menghapus butir soal.');
      await fetchExamQuestions(exam.id);
      refetchExams();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal menghapus butir soal.');
    }
  };

  const handleOpenImportModalForExam = (bankId?: number | null) => {
    setImportBankId(bankId || undefined);
    setShowImportModal(true);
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
            <span class="text-caption text-secondary-500 font-medium">Total Paket Soal</span>
            <div class="text-title-2 font-bold text-blue-600 dark:text-blue-400 mt-1">{exams()?.length || 0}</div>
            <span class="text-caption text-secondary-400 text-[11px] mt-0.5 block">Naskah & Bank Soal</span>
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
          <div class="bg-pearl dark:bg-secondary-900 rounded-3xl border border-secondary-200/80 dark:border-secondary-800 shadow-sm overflow-hidden">
            <div class="p-5 border-b border-secondary-100 dark:border-secondary-800 flex items-center justify-between flex-wrap gap-3">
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
                  onClick={handleOpenCreateScheduleModal}
                  class="rounded-full text-caption font-semibold bg-action text-white hover:bg-action-focus flex items-center gap-1.5 px-4 shadow-sm"
                >
                  <span>+</span>
                  <span>Buat Sesi Ujian Baru</span>
                </Button>
              </div>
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
                  <div class="p-12 text-center text-secondary-400 text-caption space-y-2">
                    <p>Belum ada sesi jadwal ujian CBT yang dibuat.</p>
                    <Button onClick={handleOpenCreateScheduleModal} class="rounded-full text-xs">
                      + Buat Sesi Pertama Sekarang
                    </Button>
                  </div>
                }
              >
                <div class="divide-y divide-secondary-100 dark:divide-secondary-800">
                  <For each={schedules()}>
                    {(item) => (
                      <div class="p-5 hover:bg-secondary-50/50 dark:hover:bg-secondary-800/30 transition flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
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
                            <span class="font-semibold text-secondary-800 dark:text-secondary-200">
                              {item.namaSesi}
                            </span>{' '}
                            • Ruangan: {item.ruangan || 'Online / Lab CBT'} • Durasi: {item.durasiMenit} Menit •
                            Terdaftar:{' '}
                            <span class="font-bold text-secondary-800 dark:text-secondary-200">
                              {item.totalPeserta}
                            </span>{' '}
                            peserta • Passing Grade:{' '}
                            <span class="font-bold text-action">{item.passingGrade ?? 60}</span> • Nilai:{' '}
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
                        <div class="flex items-center gap-2 flex-wrap xl:flex-nowrap">
                          <div class="flex items-center gap-2 bg-secondary-100 dark:bg-secondary-800 px-3 py-1.5 rounded-2xl border border-secondary-200 dark:border-secondary-700">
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
                            class="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-secondary-100 hover:bg-secondary-200 text-secondary-700 dark:bg-secondary-800 dark:hover:bg-secondary-700 dark:text-secondary-200 text-caption font-semibold transition active:scale-95"
                            title="Atur Opsi Tampilan Nilai dan Ambang Batas Kelulusan"
                          >
                            ⚙️ Opsi Nilai
                          </button>

                          <button
                            type="button"
                            onClick={() => handleOpenEditScheduleModal(item)}
                            class="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-secondary-100 hover:bg-secondary-200 text-secondary-700 dark:bg-secondary-800 dark:hover:bg-secondary-700 dark:text-secondary-200 text-caption font-semibold transition active:scale-95"
                            title="Edit Data Sesi Ujian"
                          >
                            ✏️ Edit
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDownloadScheduleCsv(item.id)}
                            class="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 text-caption font-semibold transition active:scale-95"
                            title="Unduh Rekap Nilai Peserta (CSV)"
                          >
                            📥 CSV
                          </button>

                          <A
                            href={`/cbt/proctor/${item.id}`}
                            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-950/40 dark:text-blue-300 text-caption font-semibold transition active:scale-95"
                          >
                            📡 Pengawas
                          </A>

                          <A
                            href={`/cbt/grading/${item.id}`}
                            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 text-caption font-semibold transition active:scale-95"
                          >
                            📝 KHS
                          </A>

                          <button
                            type="button"
                            onClick={() => handleDeleteSchedule(item.id, item.namaSesi)}
                            class="inline-flex items-center justify-center p-2 rounded-full text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition active:scale-95"
                            title="Hapus Sesi Ujian"
                          >
                            🗑️
                          </button>
                        </div>
                      </div>
                    )}
                  </For>
                </div>
              </Show>
            </Show>
          </div>
        </Show>

        {/* ======================================================== */}
        {/* TAB 2: DAFTAR PAKET & BANK SOAL                          */}
        {/* ======================================================== */}
        <Show when={activeTab() === 'exams'}>
          <div class="bg-pearl dark:bg-secondary-900 rounded-3xl border border-secondary-200/80 dark:border-secondary-800 shadow-sm overflow-hidden">
            <div class="p-5 border-b border-secondary-100 dark:border-secondary-800 flex items-center justify-between flex-wrap gap-3">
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

            <Show
              when={!exams.loading}
              fallback={<div class="p-12 text-center text-secondary-400 text-caption">Memuat paket soal...</div>}
            >
              <Show
                when={(exams() || []).length > 0}
                fallback={
                  <div class="p-12 text-center text-secondary-400 text-caption space-y-2">
                    <p>Belum ada paket soal yang dibuat.</p>
                    <Button onClick={handleOpenCreateExamModal} class="rounded-full text-xs">
                      + Buat Paket Soal Pertama
                    </Button>
                  </div>
                }
              >
                <div class="divide-y divide-secondary-100 dark:divide-secondary-800">
                  <For each={exams()}>
                    {(exam) => (
                      <div class="p-5 hover:bg-secondary-50/50 dark:hover:bg-secondary-800/30 transition flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                        <div class="space-y-1.5 flex-1 min-w-0">
                          <div class="flex items-center gap-2 flex-wrap">
                            <span class="px-2 py-0.5 rounded-md font-mono text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                              {exam.kode || exam.kodeUjian}
                            </span>
                            <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-action/10 text-action">
                              {exam.kategori || exam.contextType || 'AKADEMIK'}
                            </span>
                            <h4 class="text-body font-bold text-secondary-900 dark:text-secondary-100 truncate">
                              {exam.judul}
                            </h4>
                          </div>

                          <p class="text-caption text-secondary-600 dark:text-secondary-400">
                            {exam.deskripsi || 'Tidak ada deskripsi'} • Durasi: {exam.durasiMenit} Menit • Passing
                            Grade: {exam.passingGrade} • Total:{' '}
                            <span class="font-bold text-secondary-900 dark:text-secondary-100">
                              {exam.totalQuestions ?? exam.totalSoal ?? 0} Soal
                            </span>{' '}
                            (Bobot: {exam.totalBobot ?? 100} Poin)
                          </p>
                        </div>

                        {/* Action Buttons Paket Soal */}
                        <div class="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => handleOpenQuestionsModal(exam)}
                            class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-950/40 dark:text-blue-300 text-caption font-semibold transition active:scale-95"
                          >
                            <span>📋</span> Kelola Butir Soal ({exam.totalQuestions ?? exam.totalSoal ?? 0})
                          </button>

                          <button
                            type="button"
                            onClick={() => handleOpenImportModalForExam(exam.bankId)}
                            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 text-caption font-semibold transition active:scale-95"
                            title="Impor butir soal dari Word / Markdown ZIP / CSV"
                          >
                            <span>📥</span> Impor File
                          </button>

                          <button
                            type="button"
                            onClick={() => handleOpenEditExamModal(exam)}
                            class="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-secondary-100 hover:bg-secondary-200 text-secondary-700 dark:bg-secondary-800 dark:hover:bg-secondary-700 dark:text-secondary-200 text-caption font-semibold transition active:scale-95"
                          >
                            ✏️ Edit
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteExam(exam.id, exam.judul)}
                            class="inline-flex items-center justify-center p-2 rounded-full text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition active:scale-95"
                            title="Hapus Paket Soal"
                          >
                            🗑️
                          </button>
                        </div>
                      </div>
                    )}
                  </For>
                </div>
              </Show>
            </Show>
          </div>
        </Show>

        {/* ======================================================== */}
        {/* MODAL: KELOLA BUTIR SOAL DALAM PAKET                     */}
        {/* ======================================================== */}
        <Show when={showQuestionsModal() && selectedExamForQuestions()}>
          <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
            <div class="max-w-4xl w-full max-h-[90vh] bg-pearl dark:bg-secondary-900 rounded-3xl p-6 border border-secondary-200 dark:border-secondary-800 shadow-2xl flex flex-col overflow-hidden">
              <div class="flex items-center justify-between border-b border-secondary-100 dark:border-secondary-800 pb-3 shrink-0">
                <div>
                  <h3 class="text-subheadline font-bold text-secondary-900 dark:text-secondary-100 flex items-center gap-2">
                    <span>📋</span> Butir Soal: {selectedExamForQuestions()?.judul}
                  </h3>
                  <p class="text-xs text-secondary-500">
                    Kode: {selectedExamForQuestions()?.kode} • Total {examQuestions().length} butir soal terdaftar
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

              {/* Bar Tombol Aksi Tambah Soal & Impor */}
              <div class="flex items-center justify-between gap-2 py-3 shrink-0 border-b border-secondary-100 dark:border-secondary-800">
                <div class="flex items-center gap-2">
                  <Button
                    onClick={handleOpenCreateQuestionModal}
                    class="rounded-full text-xs font-semibold bg-action text-white hover:bg-action-focus px-3.5"
                  >
                    + Tambah Soal Manual
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => handleOpenImportModalForExam(selectedExamForQuestions()?.bankId)}
                    class="rounded-full text-xs font-semibold flex items-center gap-1.5"
                  >
                    <span>📥</span> Impor dari Word / ZIP / CSV
                  </Button>
                </div>
                <span class="text-xs text-secondary-400">
                  Total Bobot: {examQuestions().reduce((sum, q) => sum + (q.bobot || 0), 0)} Poin
                </span>
              </div>

              {/* Daftar Butir Soal */}
              <div class="flex-1 overflow-y-auto space-y-3 py-3 pr-1">
                <Show
                  when={!loadingQuestions()}
                  fallback={<div class="p-8 text-center text-secondary-400 text-xs">Memuat butir soal...</div>}
                >
                  <Show
                    when={examQuestions().length > 0}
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
                            <div class="flex items-center gap-2">
                              <span class="w-6 h-6 rounded-full bg-secondary-100 dark:bg-secondary-700 text-secondary-800 dark:text-secondary-200 flex items-center justify-center font-bold text-xs">
                                {idx() + 1}
                              </span>
                              <span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                                {q.tipeSoal}
                              </span>
                              <span class="text-xs text-secondary-500 font-semibold">Bobot: {q.bobot} Poin</span>
                            </div>
                            <div class="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenEditQuestionModal(q)}
                                class="p-1 text-secondary-500 hover:text-action text-xs"
                                title="Edit Soal"
                              >
                                ✏️
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteQuestion(q.id)}
                                class="p-1 text-red-500 hover:text-red-700 text-xs"
                                title="Hapus Soal"
                              >
                                🗑️
                              </button>
                            </div>
                          </div>

                          <div class="text-xs text-secondary-900 dark:text-secondary-100 whitespace-pre-line font-medium">
                            {q.pertanyaan}
                          </div>

                          {/* Pilihan Ganda Options */}
                          <Show when={q.tipeSoal === 'PILIHAN_GANDA' && q.opsi && q.opsi.length > 0}>
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                              <For each={q.opsi}>
                                {(op) => (
                                  <div
                                    class={`p-2 rounded-xl text-xs flex items-center gap-2 ${
                                      q.kunciJawaban === op.label
                                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-300 font-semibold'
                                        : 'bg-secondary-50 dark:bg-secondary-800 text-secondary-700 dark:text-secondary-300'
                                    }`}
                                  >
                                    <span class="font-bold">{op.label}.</span>
                                    <span class="truncate">{op.text}</span>
                                    <Show when={q.kunciJawaban === op.label}>
                                      <span class="ml-auto text-[10px] text-emerald-600 font-bold">✓ KUNCI</span>
                                    </Show>
                                  </div>
                                )}
                              </For>
                            </div>
                          </Show>

                          {/* Rubrik Penskoran Esai */}
                          <Show when={q.tipeSoal === 'ESAI' && q.rubrikPenskoran}>
                            <div class="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/20 text-amber-800 dark:text-amber-300 text-[11px] border border-amber-200 dark:border-amber-900/50">
                              <span class="font-bold">Pedoman Penskoran:</span> {q.rubrikPenskoran}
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
        {/* MODAL: TAMBAH / EDIT BUTIR SOAL                          */}
        {/* ======================================================== */}
        <Show when={showUpsertQuestionModal()}>
          <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
            <div class="max-w-2xl w-full max-h-[90vh] bg-pearl dark:bg-secondary-900 rounded-3xl p-6 border border-secondary-200 dark:border-secondary-800 shadow-2xl flex flex-col overflow-hidden">
              <div class="flex items-center justify-between border-b border-secondary-100 dark:border-secondary-800 pb-3 shrink-0">
                <h3 class="text-subheadline font-bold text-secondary-900 dark:text-secondary-100 flex items-center gap-2">
                  <span>✏️</span> {editingQuestionId() ? 'Edit Butir Soal' : 'Tambah Butir Soal Baru'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowUpsertQuestionModal(false)}
                  class="text-secondary-400 hover:text-secondary-600 p-1 font-bold text-caption"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSaveQuestion} class="flex-1 overflow-y-auto space-y-4 py-3 pr-1 text-caption">
                <div class="grid grid-cols-2 gap-3">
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
                </div>

                <div>
                  <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                    Isi Pertanyaan Soal (Markdown / Formula):
                  </label>
                  <textarea
                    rows={4}
                    value={qPertanyaan()}
                    onInput={(e) => setQPertanyaan(e.currentTarget.value)}
                    placeholder="Tuliskan butir soal di sini..."
                    class="w-full px-3.5 py-2.5 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs focus:ring-2 focus:ring-action font-sans"
                    required
                  />
                </div>

                {/* Bagian Pilihan Ganda */}
                <Show when={qTipe() === 'PILIHAN_GANDA'}>
                  <div class="space-y-2 pt-1 border-t border-secondary-100 dark:border-secondary-800">
                    <div class="flex items-center justify-between">
                      <label class="font-semibold text-secondary-700 dark:text-secondary-300 text-xs">
                        Pilihan Jawaban (A-E):
                      </label>
                      <div class="flex items-center gap-1.5 text-xs">
                        <span class="text-secondary-500 font-medium">Kunci Jawaban:</span>
                        <select
                          value={qKunci()}
                          onChange={(e) => setQKunci(e.currentTarget.value)}
                          class="px-2 py-0.5 rounded-lg border border-secondary-300 bg-emerald-50 text-emerald-800 font-bold"
                        >
                          <option value="A">A</option>
                          <option value="B">B</option>
                          <option value="C">C</option>
                          <option value="D">D</option>
                          <option value="E">E</option>
                        </select>
                      </div>
                    </div>

                    <For each={qOpsi()}>
                      {(op, idx) => (
                        <div class="flex items-center gap-2">
                          <span
                            class={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
                              qKunci() === op.label
                                ? 'bg-emerald-600 text-white'
                                : 'bg-secondary-200 text-secondary-700'
                            }`}
                          >
                            {op.label}
                          </span>
                          <input
                            type="text"
                            placeholder={`Pilihan ${op.label}...`}
                            value={op.text}
                            onInput={(e) => {
                              const updated = [...qOpsi()];
                              updated[idx()] = { label: op.label, text: e.currentTarget.value };
                              setQOpsi(updated);
                            }}
                            class="flex-1 px-3 py-1.5 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs focus:ring-2 focus:ring-action"
                          />
                        </div>
                      )}
                    </For>
                  </div>
                </Show>

                {/* Bagian Esai */}
                <Show when={qTipe() === 'ESAI'}>
                  <div class="space-y-1.5 pt-1 border-t border-secondary-100 dark:border-secondary-800">
                    <label class="block font-semibold text-secondary-700 dark:text-secondary-300 text-xs">
                      Rubrik / Pedoman Penskoran Esai:
                    </label>
                    <textarea
                      rows={3}
                      value={qRubrik()}
                      onInput={(e) => setQRubrik(e.currentTarget.value)}
                      placeholder="Tuliskan kata kunci atau kriteria jawaban benar untuk panduan dosen penilai..."
                      class="w-full px-3 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs focus:ring-2 focus:ring-action"
                    />
                  </div>
                </Show>

                {/* Bagian Isian Singkat */}
                <Show when={qTipe() === 'ISIAN_SINGKAT'}>
                  <div class="space-y-1.5 pt-1 border-t border-secondary-100 dark:border-secondary-800">
                    <label class="block font-semibold text-secondary-700 dark:text-secondary-300 text-xs">
                      Kunci Jawaban Singkat (Case-Insensitive):
                    </label>
                    <input
                      type="text"
                      value={qKunci()}
                      onInput={(e) => setQKunci(e.currentTarget.value)}
                      placeholder="Contoh: 100 atau Jakarta"
                      class="w-full px-3 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs focus:ring-2 focus:ring-action font-mono"
                      required
                    />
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
            <div class="max-w-lg w-full max-h-[90vh] bg-pearl dark:bg-secondary-900 rounded-3xl p-6 border border-secondary-200 dark:border-secondary-800 shadow-2xl flex flex-col overflow-hidden">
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

              <form
                onSubmit={handleSaveSchedule}
                class="flex-1 overflow-y-auto space-y-3.5 py-3 pr-1 pb-24 text-caption"
              >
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

                {/* 1. Searchable Textbox: Paket Soal */}
                <Show when={!isEditingSchedule()}>
                  <div>
                    <SearchableSelect
                      label="Pilih Paket Soal Ujian (Ketik Kode atau Judul)"
                      options={(exams() || []).map((ex) => ({
                        value: ex.id,
                        label: `[${ex.kode || ex.kodeUjian || 'EXAM'}] ${ex.judul} (${ex.totalQuestions ?? ex.totalSoal ?? 0} Soal • ${ex.durasiMenit}m)`,
                      }))}
                      value={formExamId() ?? ''}
                      onChange={(val) => setFormExamId(val ? Number(val) : null)}
                      placeholder="Cari kode atau judul paket soal..."
                      required
                    />
                  </div>
                </Show>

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
                    <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">Ruangan:</label>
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
                    <div class="flex items-center justify-between mb-1">
                      <label class="block font-semibold text-secondary-700 dark:text-secondary-300 text-xs">
                        Waktu Selesai:
                      </label>
                      <span
                        class={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                          formModePelaksanaan() === 'SERENTAK'
                            ? 'text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40'
                            : 'text-rose-700 bg-rose-50 dark:bg-rose-950/40'
                        }`}
                      >
                        {formModePelaksanaan() === 'SERENTAK' ? 'Opsional' : 'Wajib Diisi'}
                      </span>
                    </div>
                    <input
                      type="datetime-local"
                      value={formWaktuSelesai()}
                      onInput={(e) => setFormWaktuSelesai(e.currentTarget.value)}
                      class="w-full px-3 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs focus:ring-2 focus:ring-action"
                      required={formModePelaksanaan() === 'MANDIRI'}
                    />
                    <span class="text-[11px] text-secondary-400 mt-0.5 block">
                      {formModePelaksanaan() === 'SERENTAK'
                        ? 'Dapat dikosongkan. Sesi serentak diakhiri langsung oleh Pengawas.'
                        : 'Batas akhir waktu pengerjaan mandiri.'}
                    </span>
                  </div>
                </div>

                <div class="grid grid-cols-2 gap-3">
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
                      Passing Grade:
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={formPassingGrade()}
                      onInput={(e) => setFormPassingGrade(Number(e.currentTarget.value) || 60)}
                      class="w-full px-3.5 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs font-semibold focus:ring-2 focus:ring-action"
                    />
                  </div>
                </div>

                {/* 3. Searchable Textbox: Tautan Kelas Kuliah */}
                <div>
                  <SearchableSelect
                    label="Tautkan ke Kelas Perkuliahan (SIMAK)"
                    options={[
                      { value: '', label: '-- Tanpa Kelas Khusus / Ujian Terbuka --' },
                      ...(academicTargets() || []).map((target) => ({
                        value: target.id ?? target.kelasId ?? '',
                        label: `[${target.kodeMk}] ${target.namaMk} - ${target.nama || target.namaKelas || ''} (${target.prodiNama})`,
                      })),
                    ]}
                    value={formKelasKuliahId() ?? ''}
                    onChange={(val) => setFormKelasKuliahId(val ? Number(val) : null)}
                    placeholder="Ketik kode MK, nama mata kuliah, atau kelas..."
                  />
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
                        setFormStatusSesi(e.currentTarget.value as 'TERJADWAL' | 'BERLANGSUNG' | 'SELESAI' | 'DITUTUP')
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
                <span class="text-[11px] text-secondary-500 block">
                  Sesi: {selectedSchedule()?.namaSesi} • Token: {selectedSchedule()?.tokenRuang}
                </span>
              </div>

              <form
                id="cbt-session-settings-form"
                onSubmit={handleSaveSettings}
                class="flex-1 overflow-y-auto space-y-4 pr-1 text-caption"
              >
                {/* Waktu Mulai & Waktu Selesai */}
                <div class="p-3 rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-secondary-50/50 dark:bg-secondary-800/30 space-y-3">
                  <span class="block font-bold text-secondary-800 dark:text-secondary-200 text-xs">
                    Jadwal & Waktu Akses Sesi Ujian:
                  </span>
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label class="block text-[11px] font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                        Waktu Mulai Sesi:
                      </label>
                      <input
                        type="datetime-local"
                        value={settingsWaktuMulai()}
                        onInput={(e) => setSettingsWaktuMulai(e.currentTarget.value)}
                        class="w-full px-3 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs focus:ring-2 focus:ring-action"
                      />
                    </div>
                    <div>
                      <label class="block text-[11px] font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                        Waktu Selesai Sesi:
                      </label>
                      <input
                        type="datetime-local"
                        value={settingsWaktuSelesai()}
                        onInput={(e) => setSettingsWaktuSelesai(e.currentTarget.value)}
                        class="w-full px-3 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs focus:ring-2 focus:ring-action"
                      />
                    </div>
                  </div>

                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label class="block text-[11px] font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                        Durasi Ujian:
                      </label>
                      <div class="flex items-center gap-2">
                        <input
                          type="number"
                          min="5"
                          max="480"
                          value={settingsDurasiMenit()}
                          onInput={(e) => setSettingsDurasiMenit(Number(e.currentTarget.value) || 90)}
                          class="w-full px-3 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs font-semibold focus:ring-2 focus:ring-action"
                        />
                        <span class="text-caption text-secondary-500">Menit</span>
                      </div>
                    </div>
                    <div>
                      <label class="block text-[11px] font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                        Toleransi Gabung:
                      </label>
                      <div class="flex items-center gap-2">
                        <input
                          type="number"
                          min="0"
                          max="120"
                          value={settingsBatasGabungMenit()}
                          onInput={(e) => setSettingsBatasGabungMenit(Number(e.currentTarget.value) || 0)}
                          class="w-full px-3 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 text-xs font-semibold focus:ring-2 focus:ring-action"
                        />
                        <span class="text-caption text-secondary-500">Menit</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 1. Visibilitas Nilai */}
                <div>
                  <label class="block font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                    Tampilan Nilai ke Peserta:
                  </label>
                  <div class="space-y-2">
                    <label class="flex items-start gap-3 p-3 rounded-2xl border border-secondary-200 dark:border-secondary-700 hover:bg-secondary-50/50 dark:hover:bg-secondary-800/30 cursor-pointer transition">
                      <input
                        type="radio"
                        name="visibility"
                        value="IMMEDIATE"
                        checked={settingsVisibility() === 'IMMEDIATE'}
                        onChange={() => setSettingsVisibility('IMMEDIATE')}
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

                    <label class="flex items-start gap-3 p-3 rounded-2xl border border-secondary-200 dark:border-secondary-700 hover:bg-secondary-50/50 dark:hover:bg-secondary-800/30 cursor-pointer transition">
                      <input
                        type="radio"
                        name="visibility"
                        value="AFTER_SESSION_END"
                        checked={settingsVisibility() === 'AFTER_SESSION_END'}
                        onChange={() => setSettingsVisibility('AFTER_SESSION_END')}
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

                    <label class="flex items-start gap-3 p-3 rounded-2xl border border-secondary-200 dark:border-secondary-700 hover:bg-secondary-50/50 dark:hover:bg-secondary-800/30 cursor-pointer transition">
                      <input
                        type="radio"
                        name="visibility"
                        value="HIDDEN"
                        checked={settingsVisibility() === 'HIDDEN'}
                        onChange={() => setSettingsVisibility('HIDDEN')}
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

                <div class="p-3.5 rounded-2xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-blue-900 dark:text-blue-200 text-[11px] space-y-1">
                  <p class="font-bold">Keunggulan Format Bebas:</p>
                  <p>• Dosen dapat menuliskan soal langsung di Microsoft Word atau Markdown biasa.</p>
                  <p>• Mendukung gambar tersemat (inline embedded image di Word dan ZIP).</p>
                  <p>• Kunci jawaban otomatis dideteksi dari tag #Kunci: atau teks berhuruf tebal (bold).</p>
                </div>
              </div>

              <div class="flex justify-end pt-2 border-t border-secondary-100 dark:border-secondary-800">
                <Button variant="secondary" class="rounded-full text-caption" onClick={() => setShowGuideModal(false)}>
                  Tutup Panduan
                </Button>
              </div>
            </div>
          </div>
        </Show>
      </div>
    </MainLayout>
  );
}
