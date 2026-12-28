import { createEffect, createResource, createSignal, For, onCleanup, Show, Suspense } from 'solid-js';
import { LampiranManager, PendingLampiranFiles } from '../components/lampiran/LampiranManager';
import { MainLayout } from '../components/MainLayout';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Pagination } from '../components/ui/Pagination';
import { SearchableSelect } from '../components/ui/SearchableSelect';
import { SortableHeader } from '../components/ui/SortableHeader';
import { Table } from '../components/ui/Table';
import { TableLoadingFallback } from '../components/ui/TableLoadingFallback';
import { Tabs } from '../components/ui/Tabs';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import {
  buildSemesterOptions,
  CutiRequest,
  cutiController,
  formatSemesterLabel,
  hitungDurasiSemester,
  LampiranStatus,
  MahasiswaCuti,
  nextSemesterCode,
} from '../controllers/cutiController';
import { Mahasiswa, mahasiswaController } from '../controllers/mahasiswaController';
import { periodeAkademikController } from '../controllers/periodeAkademikController';
import { usePagination } from '../hooks/usePagination';
import { getTodayString } from '../utils/format';

type Tab = 'input' | 'approval' | 'aktif';

export default function ManajemenCuti() {
  const toast = useToast();
  const auth = useAuth();

  const isAdminOrProdi = () => auth.hasRole(['super_admin', 'admin', 'prodi', 'kaprodi']);
  const canManageActivation = () => auth.hasRole(['super_admin', 'admin', 'prodi', 'kaprodi', 'dosen']);

  const visibleTabs = () => {
    const list: { key: Tab; label: string; visible: boolean }[] = [
      { key: 'input', label: 'Input Cuti', visible: isAdminOrProdi() },
      { key: 'approval', label: 'Persetujuan Cuti', visible: !auth.hasRole(['mahasiswa', 'guest']) },
      {
        key: 'aktif',
        label: 'Aktifkan Kembali',
        visible: canManageActivation(),
      },
    ];
    return list.filter((t) => t.visible);
  };
  const [activeTab, setActiveTab] = createSignal<Tab>(visibleTabs()[0]?.key || 'approval');
  let initialTabSynced = false;
  createEffect(() => {
    if (!auth.user()) return;
    const tabs = visibleTabs();
    if (tabs.length === 0) return;
    if (!initialTabSynced || !tabs.some((t) => t.key === activeTab())) {
      initialTabSynced = true;
      setActiveTab(tabs[0].key);
    }
  });

  const [periodes] = createResource(() => periodeAkademikController.getAll(undefined, 1, 100));

  const getStatusBadge = (status: string) => {
    const map: Record<string, { bg: string; text: string; label: string }> = {
      pending: { bg: 'bg-yellow-100', text: 'text-yellow-800', label: 'Menunggu PA' },
      disetujui_pa: { bg: 'bg-action-100', text: 'text-action', label: 'Disetujui PA' },
      disetujui_keuangan: { bg: 'bg-purple-100', text: 'text-purple-800', label: 'Disetujui Keuangan' },
      disetujui_prodi: { bg: 'bg-green-100', text: 'text-green-800', label: 'Disetujui (Cuti)' },
      ditolak: { bg: 'bg-red-100', text: 'text-red-800', label: 'Ditolak' },
      kembali_aktif: { bg: 'bg-teal-100', text: 'text-teal-800', label: 'Kembali Aktif' },
    };
    const s = map[status] || { bg: 'bg-secondary-100', text: 'text-secondary-800', label: status };
    return <span class={`px-2.5 py-1 text-xs font-semibold rounded-full ${s.bg} ${s.text}`}>{s.label}</span>;
  };

  // =========================== TAB 1: INPUT CUTI ===========================
  const pendingPagination = usePagination();
  const [debouncedPendingSearch, setDebouncedPendingSearch] = createSignal('');
  let pendingSearchDebounceTimer: ReturnType<typeof setTimeout> | undefined;
  let rejectedSearchDebounceTimer: ReturnType<typeof setTimeout> | undefined;

  onCleanup(() => {
    clearTimeout(pendingSearchDebounceTimer);
    clearTimeout(rejectedSearchDebounceTimer);
  });
  const [inputPeriode, setInputPeriode] = createSignal('');
  const [pendingSortBy, setPendingSortBy] = createSignal('nim');
  const [pendingSortOrder, setPendingSortOrder] = createSignal<'asc' | 'desc'>('asc');

  const [inputRecords, { refetch: refetchInput }] = createResource(
    () => ({
      page: pendingPagination.page(),
      limit: pendingPagination.limit(),
      search: debouncedPendingSearch(),
      periodeId: inputPeriode(),
    }),
    ({ page, limit, search, periodeId }) =>
      cutiController.getMahasiswaCuti(page, limit, search || undefined, periodeId || undefined),
  );

  const pendingSortedData = () => {
    const data = inputRecords()?.data || [];
    const field = pendingSortBy();
    const order = pendingSortOrder();
    return [...data].sort((a, b) => {
      let va = '';
      let vb = '';
      if (field === 'nim') {
        va = a.nim || '';
        vb = b.nim || '';
      } else if (field === 'nama') {
        va = a.nama || '';
        vb = b.nama || '';
      } else if (field === 'status') {
        va = a.pengajuanCuti?.[0]?.status || '';
        vb = b.pengajuanCuti?.[0]?.status || '';
      } else if (field === 'periode') {
        va = a.pengajuanCuti?.[0]?.periodeAkademik?.nama || '';
        vb = b.pengajuanCuti?.[0]?.periodeAkademik?.nama || '';
      }
      return order === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
    });
  };

  const handlePendingSort = (field: string) => {
    if (pendingSortBy() === field) {
      setPendingSortOrder(pendingSortOrder() === 'asc' ? 'desc' : 'asc');
    } else {
      setPendingSortBy(field);
      setPendingSortOrder('asc');
    }
  };

  const [mhsList, setMhsList] = createSignal<Mahasiswa[]>([]);

  const [showInputModal, setShowInputModal] = createSignal(false);
  const [editingCutiId, setEditingCutiId] = createSignal<number | null>(null);
  const [selectedMhs, setSelectedMhs] = createSignal<Mahasiswa | null>(null);
  const [inputPeriodeId, setInputPeriodeId] = createSignal('');
  const [alasan, setAlasan] = createSignal('');
  const [semesterMulaiCuti, setSemesterMulaiCuti] = createSignal('');
  const [semesterBerakhirCuti, setSemesterBerakhirCuti] = createSignal('');
  const [autoBerakhir, setAutoBerakhir] = createSignal(true);
  const [noSuratIzin, setNoSuratIzin] = createSignal('');
  const [tanggalSuratIzin, setTanggalSuratIzin] = createSignal('');
  const [catatan, setCatatan] = createSignal('');
  const [modalLampiran, setModalLampiran] = createSignal<LampiranStatus[]>([]);
  const [pendingFiles, setPendingFiles] = createSignal<PendingLampiranFiles>({ sk: null, pendukung: [] });
  const [inputError, setInputError] = createSignal('');
  const [inputSubmitting, setInputSubmitting] = createSignal(false);

  // Modal khusus view lampiran (untuk tab approval atau quick preview)
  const [showViewLampiranModal, setShowViewLampiranModal] = createSignal(false);
  const [viewLampiranTitle, setViewLampiranTitle] = createSignal('');
  const [viewLampiranCutiId, setViewLampiranCutiId] = createSignal<number | null>(null);
  const [viewLampiranItems, setViewLampiranItems] = createSignal<LampiranStatus[]>([]);

  const openViewLampiranModal = async (cutiId: number, title: string) => {
    setViewLampiranCutiId(cutiId);
    setViewLampiranTitle(title);
    setShowViewLampiranModal(true);
    try {
      const items = await cutiController.listLampiran(cutiId);
      setViewLampiranItems(items);
    } catch {
      setViewLampiranItems([]);
    }
  };

  const hitungSemesterBerakhir = (mulai: string) => nextSemesterCode(mulai);

  const semesterOptions = () =>
    buildSemesterOptions(periodes()?.data, [
      inputPeriodeId(),
      semesterMulaiCuti(),
      semesterBerakhirCuti(),
      apprSemesterMulai(),
      apprSemesterBerakhir(),
      extendCurrentEnd(),
      extendNewEnd(),
    ]);

  const berakhirSemesterOptions = (mulai: string) => {
    const all = semesterOptions();
    if (!mulai) return all;
    return all.filter((opt) => opt.id >= mulai).sort((a, b) => a.id.localeCompare(b.id));
  };

  const getPeriodeName = (kode?: string | null) => {
    if (!kode) return '-';
    const found = periodes()?.data?.find((p) => p.id === kode);
    return found ? `${found.nama} (${found.id})` : formatSemesterLabel(kode);
  };

  const getSemesterMasukKembali = (cuti?: CutiRequest | null) => {
    if (!cuti) return '';
    const end = cuti.semesterBerakhirCuti || cuti.semesterMulaiCuti || cuti.periodeId;
    return nextSemesterCode(end);
  };

  const isJatuhTempoMasukKembali = (cuti?: CutiRequest | null, selectedPeriode?: string) => {
    if (!cuti || cuti.status !== 'disetujui_prodi') return false;
    const end = cuti.semesterBerakhirCuti || cuti.semesterMulaiCuti || cuti.periodeId;
    const compareTarget = selectedPeriode || periodes()?.data?.find((p) => p.aktif)?.id || '';
    return !!compareTarget && !!end && compareTarget > end;
  };

  const openFormModal = async () => {
    setEditingCutiId(null);
    setSelectedMhs(null);
    const active = periodes()?.data?.find((p) => p.aktif);
    const activeId = active?.id || periodes()?.data?.[0]?.id || '';
    setInputPeriodeId(activeId);
    setSemesterMulaiCuti(activeId);
    setSemesterBerakhirCuti(hitungSemesterBerakhir(activeId));
    setAutoBerakhir(true);
    setAlasan('');
    setNoSuratIzin('');
    setTanggalSuratIzin(getTodayString());
    setCatatan('');
    setModalLampiran([]);
    setPendingFiles({ sk: null, pendukung: [] });
    setInputError('');
    setShowInputModal(true);
    try {
      const result = await mahasiswaController.getAll('', 1, 500);
      setMhsList(result.data || []);
    } catch {
      setMhsList([]);
    }
  };

  const openEditModal = async (mhs: Mahasiswa, cutiRecord: CutiRequest) => {
    setEditingCutiId(cutiRecord.id);
    setSelectedMhs(mhs);
    const mulai = cutiRecord.semesterMulaiCuti || cutiRecord.periodeId;
    const berakhir = cutiRecord.semesterBerakhirCuti || hitungSemesterBerakhir(mulai);
    setInputPeriodeId(cutiRecord.periodeId);
    setSemesterMulaiCuti(mulai);
    setSemesterBerakhirCuti(berakhir);
    setAutoBerakhir(false);
    setAlasan(cutiRecord.alasan);
    setNoSuratIzin(cutiRecord.noSuratIzin || '');
    setTanggalSuratIzin(cutiRecord.tanggalSuratIzin || '');
    setCatatan(cutiRecord.catatan || '');
    setPendingFiles({ sk: null, pendukung: [] });
    setInputError('');
    setShowInputModal(true);
    try {
      const items = await cutiController.listLampiran(cutiRecord.id);
      setModalLampiran(items);
    } catch {
      setModalLampiran([]);
    }
  };

  const handleSaveInput = async (e: Event) => {
    e.preventDefault();
    const mhs = selectedMhs();
    if (!mhs) {
      setInputError('Pilih mahasiswa terlebih dahulu.');
      return;
    }
    if (!inputPeriodeId()) {
      setInputError('Pilih periode akademik.');
      return;
    }
    if (!alasan()) {
      setInputError('Isi alasan cuti.');
      return;
    }

    setInputSubmitting(true);
    setInputError('');
    try {
      const editId = editingCutiId();
      if (editId) {
        await cutiController.update(editId, {
          periodeId: inputPeriodeId(),
          alasan: alasan(),
          semesterMulaiCuti: semesterMulaiCuti() || null,
          semesterBerakhirCuti: semesterBerakhirCuti() || null,
          noSuratIzin: noSuratIzin() || null,
          tanggalSuratIzin: tanggalSuratIzin() || null,
          catatan: catatan() || null,
        });
        toast.showToast(`Data cuti mahasiswa"${mhs.nama}" berhasil diperbarui.`, 'success');
      } else {
        const created = await cutiController.inputByAdmin({
          mahasiswaId: mhs.id,
          periodeId: inputPeriodeId(),
          alasan: alasan(),
          semesterMulaiCuti: semesterMulaiCuti() || undefined,
          semesterBerakhirCuti: semesterBerakhirCuti() || undefined,
          noSuratIzin: noSuratIzin() || undefined,
          tanggalSuratIzin: tanggalSuratIzin() || undefined,
        });

        // Upload any pending files that were selected during create
        const pending = pendingFiles();
        if (pending.sk) {
          try {
            await cutiController.uploadLampiran(created.id, pending.sk, 'sk');
          } catch {
            toast.showToast('Gagal mengunggah surat SK, Anda dapat mengunggahnya via tombol Edit.', 'error');
          }
        }
        for (const file of pending.pendukung) {
          try {
            await cutiController.uploadLampiran(created.id, file, 'pendukung');
          } catch {
            toast.showToast(`Gagal mengunggah berkas ${file.name}.`, 'error');
          }
        }

        toast.showToast(`Mahasiswa"${mhs.nama}" berhasil dicatat cuti.`, 'success');
      }

      setShowInputModal(false);
      refetchInput();
      refetchAktif();
      refetchApprovals();
    } catch (e: unknown) {
      setInputError((e as Error).message || 'Gagal menyimpan data cuti.');
    } finally {
      setInputSubmitting(false);
    }
  };

  const handleDeleteCuti = async (id: number, nama: string) => {
    if (!confirm(`Batalkan cuti mahasiswa "${nama}"? Data cuti akan dihapus dan status kembali aktif.`)) return;
    try {
      await cutiController.delete(id);
      toast.showToast(`Cuti "${nama}" berhasil dibatalkan.`, 'success');
      refetchInput();
      refetchAktif();
      refetchApprovals();
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal membatalkan cuti.', 'error');
    }
  };

  const handleAktifKembaliFromInput = async (id: number, nama: string) => {
    if (!confirm(`Proses mahasiswa "${nama}" untuk aktif kuliah kembali?`)) return;
    setProcessing(id);
    try {
      await cutiController.aktifKembali(id);
      toast.showToast(`Mahasiswa "${nama}" berhasil diproses aktif kembali.`, 'success');
      refetchInput();
      refetchAktif();
      refetchApprovals();
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal mengaktifkan kembali.', 'error');
    } finally {
      setProcessing(null);
    }
  };

  // =========================== TAB 2: APPROVAL ===========================
  const approvedPagination = usePagination();
  const [apprStatus, setApprStatus] = createSignal('');
  const [apprPeriode, setApprPeriode] = createSignal('');
  const [approvedSortBy, setApprovedSortBy] = createSignal('nim');
  const [approvedSortOrder, setApprovedSortOrder] = createSignal<'asc' | 'desc'>('asc');

  const [approvals, { refetch: refetchApprovals }] = createResource(
    () => ({
      page: approvedPagination.page(),
      limit: approvedPagination.limit(),
      periodeId: apprPeriode(),
      status: apprStatus(),
    }),
    ({ page, limit, periodeId, status }) =>
      cutiController.getAll(page, limit, periodeId || undefined, status || undefined),
  );

  const approvedSortedData = () => {
    const data = approvals()?.data || [];
    const field = approvedSortBy();
    const order = approvedSortOrder();
    return [...data].sort((a, b) => {
      let va = '';
      let vb = '';
      if (field === 'nim') {
        va = a.mahasiswa?.nim || '';
        vb = b.mahasiswa?.nim || '';
      } else if (field === 'nama') {
        va = a.mahasiswa?.nama || '';
        vb = b.mahasiswa?.nama || '';
      } else if (field === 'prodi') {
        va = a.mahasiswa?.programStudi?.nama || '';
        vb = b.mahasiswa?.programStudi?.nama || '';
      } else if (field === 'periode') {
        va = a.periodeAkademik?.nama || '';
        vb = b.periodeAkademik?.nama || '';
      } else if (field === 'alasan') {
        va = a.alasan || '';
        vb = b.alasan || '';
      } else if (field === 'status') {
        va = a.status || '';
        vb = b.status || '';
      }
      return order === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
    });
  };

  const handleApprovedSort = (field: string) => {
    if (approvedSortBy() === field) {
      setApprovedSortOrder(approvedSortOrder() === 'asc' ? 'desc' : 'asc');
    } else {
      setApprovedSortBy(field);
      setApprovedSortOrder('asc');
    }
  };

  const [showApprModal, setShowApprModal] = createSignal(false);
  const [selectedRequest, setSelectedRequest] = createSignal<CutiRequest | null>(null);
  const [actionType, setActionType] = createSignal<'approve' | 'reject'>('approve');
  const [apprCatatan, setApprCatatan] = createSignal('');
  const [apprNoSurat, setApprNoSurat] = createSignal('');
  const [apprTglSurat, setApprTglSurat] = createSignal('');
  const [apprSemesterMulai, setApprSemesterMulai] = createSignal('');
  const [apprSemesterBerakhir, setApprSemesterBerakhir] = createSignal('');
  const [apprError, setApprError] = createSignal('');
  const [apprSubmitting, setApprSubmitting] = createSignal(false);

  const openActionModal = (req: CutiRequest, type: 'approve' | 'reject') => {
    setSelectedRequest(req);
    setActionType(type);
    setApprCatatan('');
    setApprNoSurat(req.noSuratIzin || '');
    setApprTglSurat(req.tanggalSuratIzin || getTodayString());
    const mulai = req.semesterMulaiCuti || req.periodeId;
    setApprSemesterMulai(mulai);
    setApprSemesterBerakhir(req.semesterBerakhirCuti || hitungSemesterBerakhir(mulai));
    setApprError('');
    setShowApprModal(true);
  };

  const handleApprovalAction = async (e: Event) => {
    e.preventDefault();
    const req = selectedRequest();
    if (!req) return;

    const isFinalStep = req.status === 'disetujui_keuangan' && isAdminOrProdi();
    if (actionType() === 'approve' && isFinalStep) {
      if (!apprNoSurat().trim() || !apprTglSurat()) {
        setApprError('Nomor dan tanggal surat izin cuti wajib diisi.');
        return;
      }
      if (apprSemesterMulai() && apprSemesterBerakhir() && apprSemesterBerakhir() < apprSemesterMulai()) {
        setApprError('Semester berakhir cuti tidak boleh sebelum semester mulai.');
        return;
      }
    }

    setApprSubmitting(true);
    setApprError('');
    try {
      await cutiController.approve(req.id, {
        action: actionType(),
        catatan: apprCatatan(),
        noSuratIzin: apprNoSurat() || undefined,
        tanggalSuratIzin: apprTglSurat() || undefined,
        semesterMulaiCuti: isFinalStep ? apprSemesterMulai() || undefined : undefined,
        semesterBerakhirCuti: isFinalStep ? apprSemesterBerakhir() || undefined : undefined,
      });
      toast.showToast(
        actionType() === 'approve' ? 'Pengajuan cuti berhasil disetujui.' : 'Pengajuan cuti ditolak.',
        actionType() === 'approve' ? 'success' : 'info',
      );
      setShowApprModal(false);
      refetchApprovals();
      refetchInput();
      refetchAktif();
    } catch (e: unknown) {
      setApprError((e as Error).message || 'Gagal memproses persetujuan.');
    } finally {
      setApprSubmitting(false);
    }
  };

  const canApprove = (req: CutiRequest) => {
    if (auth.hasRole(['dosen']) && req.status === 'pending') return true;
    if (auth.hasRole(['keuangan']) && req.status === 'disetujui_pa') return true;
    if (isAdminOrProdi() && req.status === 'disetujui_keuangan') return true;
    return false;
  };

  // =========================== TAB 3: AKTIFKAN KEMBALI ===========================
  const rejectedPagination = usePagination();
  const [debouncedRejectedSearch, setDebouncedRejectedSearch] = createSignal('');
  const [aktifPeriode, setAktifPeriode] = createSignal('');
  const [rejectedSortBy, setRejectedSortBy] = createSignal('nim');
  const [rejectedSortOrder, setRejectedSortOrder] = createSignal<'asc' | 'desc'>('asc');

  const [aktifList, { refetch: refetchAktif }] = createResource(
    () => ({
      page: rejectedPagination.page(),
      limit: rejectedPagination.limit(),
      search: debouncedRejectedSearch(),
      periodeId: aktifPeriode(),
    }),
    ({ page, limit, search, periodeId }) =>
      cutiController.getMahasiswaCuti(page, limit, search || undefined, periodeId || undefined),
  );

  const rejectedSortedData = () => {
    const data = aktifList()?.data || [];
    const field = rejectedSortBy();
    const order = rejectedSortOrder();
    return [...data].sort((a, b) => {
      let va = '';
      let vb = '';
      if (field === 'nim') {
        va = a.nim || '';
        vb = b.nim || '';
      } else if (field === 'nama') {
        va = a.nama || '';
        vb = b.nama || '';
      } else if (field === 'prodi') {
        va = a.programStudi?.nama || '';
        vb = b.programStudi?.nama || '';
      } else if (field === 'periode') {
        va = getPeriodeCuti(a);
        vb = getPeriodeCuti(b);
      }
      return order === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
    });
  };

  const handleRejectedSort = (field: string) => {
    if (rejectedSortBy() === field) {
      setRejectedSortOrder(rejectedSortOrder() === 'asc' ? 'desc' : 'asc');
    } else {
      setRejectedSortBy(field);
      setRejectedSortOrder('asc');
    }
  };

  const [processing, setProcessing] = createSignal<number | null>(null);

  // Modal Perpanjang Cuti
  const [showExtendModal, setShowExtendModal] = createSignal(false);
  const [extendTargetMhs, setExtendTargetMhs] = createSignal<Mahasiswa | null>(null);
  const [extendTargetCuti, setExtendTargetCuti] = createSignal<CutiRequest | null>(null);
  const [extendNewEnd, setExtendNewEnd] = createSignal('');
  const [extendNoSurat, setExtendNoSurat] = createSignal('');
  const [extendTglSurat, setExtendTglSurat] = createSignal('');
  const [extendCatatan, setExtendCatatan] = createSignal('');
  const [extendSkFile, setExtendSkFile] = createSignal<File | null>(null);
  const [extendError, setExtendError] = createSignal('');
  const [extendSubmitting, setExtendSubmitting] = createSignal(false);

  const extendCurrentStart = () => {
    const cuti = extendTargetCuti();
    return cuti?.semesterMulaiCuti || cuti?.periodeId || '';
  };

  const extendCurrentEnd = () => {
    const cuti = extendTargetCuti();
    return cuti?.semesterBerakhirCuti || cuti?.semesterMulaiCuti || cuti?.periodeId || '';
  };

  const extendSemesterOptions = () => {
    const currEnd = extendCurrentEnd();
    if (!currEnd) return [];
    return semesterOptions()
      .filter((opt) => opt.id > currEnd)
      .sort((a, b) => a.id.localeCompare(b.id));
  };

  const openExtendModal = (mhs: Mahasiswa, cutiRecord: CutiRequest) => {
    const currEnd = cutiRecord.semesterBerakhirCuti || cutiRecord.semesterMulaiCuti || cutiRecord.periodeId;
    setExtendTargetMhs(mhs);
    setExtendTargetCuti(cutiRecord);
    setExtendNewEnd(nextSemesterCode(currEnd));
    setExtendNoSurat(cutiRecord.noSuratIzin || '');
    setExtendTglSurat(cutiRecord.tanggalSuratIzin || getTodayString());
    setExtendCatatan('');
    setExtendSkFile(null);
    setExtendError('');
    setShowExtendModal(true);
  };

  const handleSaveExtend = async (e: Event) => {
    e.preventDefault();
    const cuti = extendTargetCuti();
    const mhs = extendTargetMhs();
    if (!cuti || !mhs) return;
    if (!extendNewEnd()) {
      setExtendError('Pilih semester berakhir cuti yang baru.');
      return;
    }

    setExtendSubmitting(true);
    setExtendError('');
    try {
      await cutiController.perpanjang(cuti.id, {
        semesterBerakhirBaru: extendNewEnd(),
        noSuratIzin: extendNoSurat().trim() || undefined,
        tanggalSuratIzin: extendTglSurat() || undefined,
        catatan: extendCatatan().trim() || undefined,
      });

      const skFile = extendSkFile();
      if (skFile) {
        try {
          await cutiController.uploadLampiran(cuti.id, skFile, 'sk', 'SK Perpanjangan Cuti');
        } catch {
          toast.showToast('Masa cuti diperpanjang, namun gagal mengunggah berkas SK baru.', 'error');
        }
      }

      toast.showToast(
        `Masa cuti "${mhs.nama}" berhasil diperpanjang sampai ${getPeriodeName(extendNewEnd())}.`,
        'success',
      );
      setShowExtendModal(false);
      refetchInput();
      refetchAktif();
      refetchApprovals();
    } catch (e: unknown) {
      setExtendError((e as Error).message || 'Gagal memperpanjang masa cuti.');
    } finally {
      setExtendSubmitting(false);
    }
  };

  const getStatusCuti = (item: MahasiswaCuti) => item.pengajuanCuti?.[0]?.status || '-';
  const getPeriodeCuti = (item: MahasiswaCuti) =>
    item.pengajuanCuti?.[0]?.periodeAkademik?.nama || item.pengajuanCuti?.[0]?.periodeId || '-';
  const getRentangCuti = (item: MahasiswaCuti) => {
    const cuti = item.pengajuanCuti?.[0];
    if (cuti?.semesterMulaiCuti && cuti?.semesterBerakhirCuti)
      return `${cuti.semesterMulaiCuti} - ${cuti.semesterBerakhirCuti}`;
    return cuti?.semesterMulaiCuti || '-';
  };

  const handleAktifKembali = async (id: number, nama: string) => {
    if (!confirm(`Proses mahasiswa "${nama}" untuk aktif kuliah kembali dari status cuti?`)) return;
    setProcessing(id);
    try {
      await cutiController.aktifKembali(id);
      toast.showToast(`Mahasiswa "${nama}" berhasil diaktifkan kembali.`, 'success');
      refetchAktif();
      refetchInput();
      refetchApprovals();
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal mengaktifkan kembali.', 'error');
    } finally {
      setProcessing(null);
    }
  };

  // =========================== RENDER ===========================
  return (
    <MainLayout>
      <div class="flex flex-col gap-6">
        <div>
          <h1 class="text-2xl font-extrabold text-secondary-800 dark:text-white">Manajemen Cuti Mahasiswa</h1>
          <p class="text-sm text-secondary-500">
            Input cuti, persetujuan, dan aktivasi kembali mahasiswa secara terpadu.
          </p>
        </div>

        <div class="mb-4">
          <Tabs
            size="lg"
            active={activeTab()}
            onChange={setActiveTab}
            tabs={visibleTabs().map((t) => ({ key: t.key, label: t.label }))}
          />
        </div>

        {/* ===================== TAB: INPUT CUTI ===================== */}
        <Show when={activeTab() === 'input'}>
          <div class="flex justify-between items-center">
            <div class="flex gap-4 items-center">
              <div class="max-w-xs flex-1">
                <Input
                  placeholder="Cari NIM atau nama..."
                  value={pendingPagination.search()}
                  onInput={(e) => {
                    const value = e.currentTarget.value;
                    pendingPagination.setSearch(value);
                    clearTimeout(pendingSearchDebounceTimer);
                    pendingSearchDebounceTimer = setTimeout(() => {
                      setDebouncedPendingSearch(value);
                      pendingPagination.resetPage();
                    }, 400);
                  }}
                />
              </div>
              <div class="w-48">
                <select
                  class="w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-secondary-800 outline-none focus:border-action focus:ring-1 focus:ring-action-focus dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
                  value={inputPeriode()}
                  onChange={(e) => {
                    setInputPeriode(e.currentTarget.value);
                    pendingPagination.resetPage();
                  }}
                >
                  <option value="">Semua Periode</option>
                  <For each={periodes()?.data}>{(p) => <option value={p.id}>{p.nama}</option>}</For>
                </select>
              </div>
            </div>
            <Button onClick={openFormModal}>+ Catat Cuti</Button>
          </div>

          <Suspense fallback={<TableLoadingFallback />}>
            <Table headers={['NIM', 'Nama Mahasiswa', 'Status', 'Periode Cuti', 'Rentang Cuti', 'No SK', 'Aksi']}>
              <For
                each={pendingSortedData()}
                fallback={
                  <tr>
                    <td colspan="7" class="text-center py-10 text-secondary-400">
                      Tidak ada data mahasiswa cuti.
                    </td>
                  </tr>
                }
              >
                {(item) => {
                  const cutiRecord = item.pengajuanCuti?.[0];
                  const semMasuk = () => getSemesterMasukKembali(cutiRecord);
                  const jatuhTempo = () => isJatuhTempoMasukKembali(cutiRecord, inputPeriode());
                  return (
                    <tr class="hover:bg-secondary-50/50 transition-colors dark:hover:bg-secondary-800/50">
                      <td class="px-6 py-4 font-mono text-sm font-semibold text-secondary-600">{item.nim}</td>
                      <td class="px-6 py-4 font-medium text-secondary-800 dark:text-white">{item.nama}</td>
                      <td class="px-6 py-4">
                        <div class="flex flex-col items-start gap-1">
                          {cutiRecord ? (
                            getStatusBadge(cutiRecord.status)
                          ) : (
                            <span class="text-xs text-secondary-400">Tidak ada record</span>
                          )}
                          <Show when={jatuhTempo()}>
                            <span class="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
                              Jatuh Tempo Masuk ({semMasuk()})
                            </span>
                          </Show>
                        </div>
                      </td>
                      <td class="px-6 py-4 text-secondary-700 dark:text-secondary-200">
                        {cutiRecord?.periodeAkademik?.nama || cutiRecord?.periodeId || '-'}
                      </td>
                      <td class="px-6 py-4 text-sm text-secondary-600 dark:text-secondary-300">
                        <div>
                          {cutiRecord?.semesterMulaiCuti && cutiRecord?.semesterBerakhirCuti
                            ? `${cutiRecord.semesterMulaiCuti} - ${cutiRecord.semesterBerakhirCuti}`
                            : cutiRecord?.semesterMulaiCuti || cutiRecord?.periodeId || '-'}
                        </div>
                        <Show when={semMasuk()}>
                          <div class="text-xs text-secondary-400 mt-0.5">
                            Masuk kembali: {getPeriodeName(semMasuk())}
                          </div>
                        </Show>
                      </td>
                      <td class="px-6 py-4 text-sm text-secondary-500">
                        <Show when={cutiRecord?.noSuratIzin} fallback={<span class="text-secondary-300">-</span>}>
                          <div>{cutiRecord?.noSuratIzin}</div>
                        </Show>
                        <Show when={cutiRecord?.lampiran && cutiRecord.lampiran.length > 0}>
                          <button
                            type="button"
                            onClick={() => openViewLampiranModal(cutiRecord!.id, `Lampiran - ${item.nama}`)}
                            class="inline-flex items-center gap-1 mt-1 text-xs text-action hover:text-action hover:underline"
                          >
                            <span>📎 {cutiRecord!.lampiran!.length} Berkas</span>
                          </button>
                        </Show>
                      </td>
                      <td class="px-6 py-4">
                        <div class="flex flex-wrap items-center gap-2">
                          <Show when={cutiRecord && isAdminOrProdi()}>
                            <Button variant="secondary" size="sm" onClick={() => openEditModal(item, cutiRecord!)}>
                              Edit
                            </Button>
                          </Show>
                          <Show when={cutiRecord?.status === 'disetujui_prodi' && isAdminOrProdi()}>
                            <Button variant="secondary" size="sm" onClick={() => openExtendModal(item, cutiRecord!)}>
                              Perpanjang Cuti
                            </Button>
                          </Show>
                          <Show
                            when={
                              cutiRecord && (cutiRecord.status === 'disetujui_prodi' || cutiRecord.status === 'pending')
                            }
                          >
                            <Button
                              variant="danger"
                              size="sm"
                              onClick={() => handleDeleteCuti(cutiRecord!.id, item.nama)}
                            >
                              Batalkan
                            </Button>
                          </Show>
                          <Show when={cutiRecord?.status === 'disetujui_prodi'}>
                            <Button
                              variant="primary"
                              size="sm"
                              disabled={processing() === cutiRecord!.id}
                              onClick={() => handleAktifKembaliFromInput(cutiRecord!.id, item.nama)}
                            >
                              {processing() === cutiRecord!.id
                                ? 'Memproses...'
                                : jatuhTempo()
                                  ? 'Proses Masuk Kembali'
                                  : 'Aktifkan Kembali'}
                            </Button>
                          </Show>
                        </div>
                      </td>
                    </tr>
                  );
                }}
              </For>
            </Table>
            <Pagination
              currentPage={pendingPagination.page()}
              totalPages={Math.ceil((inputRecords()?.meta?.total || 0) / pendingPagination.limit())}
              total={inputRecords()?.meta?.total || 0}
              limit={pendingPagination.limit()}
              onPageChange={pendingPagination.setPage}
              onLimitChange={pendingPagination.setLimit}
            />
          </Suspense>
        </Show>
        {/* ===================== TAB: PERSETUJUAN CUTI ===================== */}
        <Show when={activeTab() === 'approval'}>
          <div class="flex gap-4 items-center">
            <div class="w-48">
              <select
                class="w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-secondary-800 outline-none focus:border-action focus:ring-1 focus:ring-action-focus dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
                value={apprPeriode()}
                onChange={(e) => {
                  setApprPeriode(e.currentTarget.value);
                  approvedPagination.resetPage();
                }}
              >
                <option value="">Semua Periode</option>
                <For each={periodes()?.data}>{(p) => <option value={p.id}>{p.nama}</option>}</For>
              </select>
            </div>
            <div class="w-48">
              <select
                class="w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-secondary-800 outline-none focus:border-action focus:ring-1 focus:ring-action-focus dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
                value={apprStatus()}
                onChange={(e) => {
                  setApprStatus(e.currentTarget.value);
                  approvedPagination.resetPage();
                }}
              >
                <option value="">Semua Status</option>
                <option value="pending">Menunggu PA</option>
                <option value="disetujui_pa">Disetujui PA</option>
                <option value="disetujui_keuangan">Disetujui Keuangan</option>
                <option value="disetujui_prodi">Disetujui Final</option>
                <option value="ditolak">Ditolak</option>
              </select>
            </div>
          </div>

          <Suspense fallback={<TableLoadingFallback />}>
            <Table headers={['NIM', 'Nama Mahasiswa', 'Prodi', 'Periode', 'Alasan Cuti', 'Status', 'SK Cuti', 'Aksi']}>
              <For
                each={approvedSortedData()}
                fallback={
                  <tr>
                    <td colspan="8" class="text-center py-10 text-secondary-400">
                      Tidak ada pengajuan cuti yang ditemukan.
                    </td>
                  </tr>
                }
              >
                {(item) => (
                  <tr class="hover:bg-secondary-50/50 transition-colors dark:hover:bg-secondary-800/50">
                    <td class="px-6 py-4 font-mono text-sm font-semibold text-secondary-600">{item.mahasiswa?.nim}</td>
                    <td class="px-6 py-4 font-medium text-secondary-800 dark:text-white">{item.mahasiswa?.nama}</td>
                    <td class="px-6 py-4 text-secondary-500">{item.mahasiswa?.programStudi?.nama || '-'}</td>
                    <td class="px-6 py-4 text-secondary-700">{item.periodeAkademik?.nama || item.periodeId}</td>
                    <td class="px-6 py-4 text-secondary-600 max-w-xs truncate" title={item.alasan}>
                      {item.alasan}
                    </td>
                    <td class="px-6 py-4">{getStatusBadge(item.status)}</td>
                    <td class="px-6 py-4 text-sm text-secondary-500">
                      <Show when={item.noSuratIzin} fallback={<span class="text-secondary-300">-</span>}>
                        <div>No: {item.noSuratIzin}</div>
                        <div class="text-xs text-secondary-400">Tgl: {item.tanggalSuratIzin}</div>
                      </Show>
                      <Show when={(item.lampiran?.length ?? 0) > 0}>
                        <button
                          type="button"
                          onClick={() => openViewLampiranModal(item.id, `Lampiran - ${item.mahasiswa?.nama}`)}
                          class="inline-flex items-center gap-1 mt-1 text-xs text-action hover:text-action hover:underline"
                        >
                          <span>📎 {item.lampiran?.length} Berkas</span>
                        </button>
                      </Show>
                    </td>
                    <td class="px-6 py-4">
                      <Show
                        when={canApprove(item)}
                        fallback={<span class="text-xs text-secondary-400 italic">No action needed</span>}
                      >
                        <div class="flex gap-2">
                          <Button variant="success" size="sm" onClick={() => openActionModal(item, 'approve')}>
                            Setujui
                          </Button>
                          <Button variant="danger" size="sm" onClick={() => openActionModal(item, 'reject')}>
                            Tolak
                          </Button>
                        </div>
                      </Show>
                    </td>
                  </tr>
                )}
              </For>
            </Table>
            <Pagination
              currentPage={approvedPagination.page()}
              totalPages={Math.ceil((approvals()?.meta?.total || 0) / approvedPagination.limit())}
              total={approvals()?.meta?.total || 0}
              limit={approvedPagination.limit()}
              onPageChange={approvedPagination.setPage}
              onLimitChange={approvedPagination.setLimit}
            />
          </Suspense>
        </Show>

        {/* ===================== TAB: AKTIFKAN KEMBALI ===================== */}
        <Show when={activeTab() === 'aktif'}>
          <div class="flex gap-4 items-center">
            <div class="w-64">
              <input
                type="text"
                placeholder="Cari NIM atau Nama..."
                value={rejectedPagination.search()}
                onInput={(e) => {
                  const value = e.currentTarget.value;
                  rejectedPagination.setSearch(value);
                  clearTimeout(rejectedSearchDebounceTimer);
                  rejectedSearchDebounceTimer = setTimeout(() => {
                    setDebouncedRejectedSearch(value);
                    rejectedPagination.resetPage();
                  }, 400);
                }}
                class="w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-secondary-800 outline-none focus:border-action focus:ring-1 focus:ring-action-focus dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
              />
            </div>
            <div class="w-48">
              <select
                class="w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-secondary-800 outline-none focus:border-action focus:ring-1 focus:ring-action-focus dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
                value={aktifPeriode()}
                onChange={(e) => {
                  setAktifPeriode(e.currentTarget.value);
                  rejectedPagination.resetPage();
                }}
              >
                <option value="">Semua Periode</option>
                <For each={periodes()?.data}>{(p) => <option value={p.id}>{p.nama}</option>}</For>
              </select>
            </div>
          </div>

          <Suspense fallback={<TableLoadingFallback />}>
            <Table headers={['NIM', 'Nama Mahasiswa', 'Prodi', 'Periode Cuti', 'Rentang Cuti', 'Aksi']}>
              <For
                each={rejectedSortedData()}
                fallback={
                  <tr>
                    <td colspan="6" class="text-center py-10 text-secondary-400">
                      Tidak ada mahasiswa yang sedang cuti.
                    </td>
                  </tr>
                }
              >
                {(item) => {
                  const cuti = item.pengajuanCuti?.[0];
                  const semMasuk = () => getSemesterMasukKembali(cuti);
                  const jatuhTempo = () => isJatuhTempoMasukKembali(cuti, aktifPeriode());
                  return (
                    <tr class="hover:bg-secondary-50/50 transition-colors dark:hover:bg-secondary-800/50">
                      <td class="px-6 py-4 font-mono text-sm font-semibold text-secondary-600">{item.nim}</td>
                      <td class="px-6 py-4 font-medium text-secondary-800 dark:text-white">{item.nama}</td>
                      <td class="px-6 py-4 text-secondary-500">{item.programStudi?.nama || '-'}</td>
                      <td class="px-6 py-4 text-secondary-700 dark:text-secondary-200">{getPeriodeCuti(item)}</td>
                      <td class="px-6 py-4 text-secondary-700 dark:text-secondary-200">
                        <div>{getRentangCuti(item)}</div>
                        <Show when={semMasuk()}>
                          <div class="text-xs text-secondary-400 mt-0.5">
                            Masuk kembali: {getPeriodeName(semMasuk())}
                          </div>
                        </Show>
                        <Show when={jatuhTempo()}>
                          <span class="inline-block mt-1 px-2.5 py-0.5 text-xs font-semibold rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
                            Jatuh Tempo Masuk ({semMasuk()})
                          </span>
                        </Show>
                      </td>
                      <td class="px-6 py-4">
                        <Show
                          when={getStatusCuti(item) === 'disetujui_prodi'}
                          fallback={
                            <span class="text-xs text-secondary-400 italic">
                              {getStatusCuti(item) === 'kembali_aktif' ? 'Sudah aktif' : 'Belum disetujui final'}
                            </span>
                          }
                        >
                          <div class="flex flex-wrap items-center gap-2">
                            <Show when={cuti && isAdminOrProdi()}>
                              <Button variant="secondary" size="sm" onClick={() => openExtendModal(item, cuti!)}>
                                Perpanjang Cuti
                              </Button>
                            </Show>
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() => {
                                if (cuti) handleAktifKembali(cuti.id, item.nama);
                              }}
                              disabled={processing() === cuti?.id}
                            >
                              {processing() === cuti?.id
                                ? 'Memproses...'
                                : jatuhTempo()
                                  ? 'Proses Masuk Kembali'
                                  : 'Aktifkan Kembali'}
                            </Button>
                          </div>
                        </Show>
                      </td>
                    </tr>
                  );
                }}
              </For>
            </Table>
            <Pagination
              currentPage={rejectedPagination.page()}
              totalPages={Math.ceil((aktifList()?.meta?.total || 0) / rejectedPagination.limit())}
              total={aktifList()?.meta?.total || 0}
              limit={rejectedPagination.limit()}
              onPageChange={rejectedPagination.setPage}
              onLimitChange={rejectedPagination.setLimit}
            />
          </Suspense>
        </Show>
      </div>

      {/* ===================== MODAL INPUT/EDIT CUTI ===================== */}
      <Modal
        show={showInputModal()}
        onClose={() => setShowInputModal(false)}
        title={editingCutiId() ? 'Edit Data Cuti Mahasiswa' : 'Catat Cuti Mahasiswa'}
      >
        <form onSubmit={handleSaveInput} class="flex flex-col gap-4">
          <Show when={inputError()}>
            <div class="bg-red-50 text-red-600 p-3 rounded-lg text-sm font-medium border border-red-100 dark:bg-red-900/30 dark:text-red-400">
              {inputError()}
            </div>
          </Show>

          <div class="flex flex-col gap-1.5">
            <label class="text-sm font-semibold text-secondary-700">Mahasiswa</label>
            <Show
              when={!selectedMhs()}
              fallback={
                <div class="flex justify-between items-center p-3 bg-action-50 border border-brand-200 rounded-lg">
                  <div>
                    <div class="font-semibold text-action">{selectedMhs()?.nama}</div>
                    <div class="text-xs text-action">
                      NIM: {selectedMhs()?.nim} | Status: {selectedMhs()?.status}
                    </div>
                  </div>
                  <Show when={!editingCutiId()}>
                    <Button variant="secondary" size="sm" onClick={() => setSelectedMhs(null)} type="button">
                      Ganti
                    </Button>
                  </Show>
                </div>
              }
            >
              <SearchableSelect
                placeholder="Ketik NIM atau nama mahasiswa..."
                options={mhsList().map((m) => ({ label: `${m.nama} (${m.nim})`, value: m.id }))}
                value={null}
                onChange={(val) => {
                  const mhs = mhsList().find((m) => m.id === val);
                  if (mhs) setSelectedMhs(mhs);
                }}
              />
            </Show>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div class="flex flex-col gap-1.5">
              <label class="text-sm font-semibold text-secondary-700 dark:text-secondary-200">Periode Cuti</label>
              <select
                class="w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-secondary-800 outline-none focus:border-action focus:ring-1 focus:ring-action-focus dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
                value={inputPeriodeId()}
                onChange={(e) => {
                  const val = e.currentTarget.value;
                  setInputPeriodeId(val);
                  if (!editingCutiId() && val) {
                    setSemesterMulaiCuti(val);
                    if (autoBerakhir() || (semesterBerakhirCuti() && semesterBerakhirCuti() < val)) {
                      setSemesterBerakhirCuti(hitungSemesterBerakhir(val));
                    }
                  }
                }}
              >
                <option value="">-- Pilih Periode --</option>
                <For each={periodes()?.data}>
                  {(p) => (
                    <option value={p.id}>
                      {p.nama} ({p.id}){p.aktif ? ' — Aktif' : ''}
                    </option>
                  )}
                </For>
              </select>
            </div>
            <div class="flex flex-col gap-1.5">
              <label class="text-sm font-semibold text-secondary-700 dark:text-secondary-200">
                Semester Mulai Cuti
              </label>
              <select
                class="w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-secondary-800 outline-none focus:border-action focus:ring-1 focus:ring-action-focus dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
                value={semesterMulaiCuti()}
                onChange={(e) => {
                  const val = e.currentTarget.value;
                  setSemesterMulaiCuti(val);
                  if (!val) return;
                  if (autoBerakhir() || !semesterBerakhirCuti() || semesterBerakhirCuti() < val) {
                    setSemesterBerakhirCuti(hitungSemesterBerakhir(val));
                  }
                }}
              >
                <option value="">-- Pilih Semester Mulai --</option>
                <For each={semesterOptions()}>{(opt) => <option value={opt.id}>{opt.label}</option>}</For>
              </select>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div class="flex flex-col gap-1.5">
              <label class="text-sm font-semibold text-secondary-700 dark:text-secondary-200">
                Semester Berakhir Cuti
              </label>
              <select
                class="w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-secondary-800 outline-none focus:border-action focus:ring-1 focus:ring-action-focus dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
                value={semesterBerakhirCuti()}
                onChange={(e) => {
                  setSemesterBerakhirCuti(e.currentTarget.value);
                  setAutoBerakhir(false);
                }}
              >
                <option value="">-- Otomatis 2 Semester --</option>
                <For each={berakhirSemesterOptions(semesterMulaiCuti())}>
                  {(opt) => <option value={opt.id}>{opt.label}</option>}
                </For>
              </select>
              <Show
                when={semesterMulaiCuti()}
                fallback={<span class="text-xs text-secondary-400">Default 2 semester (otomatis).</span>}
              >
                <span class="text-xs text-secondary-500 dark:text-secondary-300">
                  Durasi:{' '}
                  <strong>
                    {hitungDurasiSemester(
                      semesterMulaiCuti(),
                      semesterBerakhirCuti() || hitungSemesterBerakhir(semesterMulaiCuti()),
                    )}{' '}
                    semester
                  </strong>{' '}
                  · Masuk kembali:{' '}
                  <strong>
                    {getPeriodeName(
                      nextSemesterCode(semesterBerakhirCuti() || hitungSemesterBerakhir(semesterMulaiCuti())),
                    )}
                  </strong>
                </span>
              </Show>
            </div>
            <div class="flex flex-col gap-1.5">
              <label class="text-sm font-semibold text-secondary-700 dark:text-secondary-200">Tanggal Surat Izin</label>
              <Input
                type="date"
                value={tanggalSuratIzin()}
                onInput={(e) => setTanggalSuratIzin(e.currentTarget.value)}
              />
            </div>
          </div>

          <div class="flex flex-col gap-1.5">
            <label class="text-sm font-semibold text-secondary-700">Nomor Surat Izin Cuti</label>
            <Input
              placeholder="Contoh: SK/CUTI/2024/001"
              value={noSuratIzin()}
              onInput={(e) => setNoSuratIzin(e.currentTarget.value)}
            />
          </div>

          <div class="flex flex-col gap-1.5">
            <label class="text-sm font-semibold text-secondary-700">Alasan Cuti</label>
            <textarea
              rows={2}
              class="w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-secondary-800 outline-none focus:border-action focus:ring-1 focus:ring-action-focus dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
              placeholder="Alasan cuti mahasiswa..."
              value={alasan()}
              onInput={(e) => setAlasan(e.currentTarget.value)}
            />
          </div>

          <Show when={editingCutiId()}>
            <div class="flex flex-col gap-1.5">
              <label class="text-sm font-semibold text-secondary-700">Catatan / Catatan Persetujuan</label>
              <Input
                placeholder="Catatan tambahan (opsional)..."
                value={catatan()}
                onInput={(e) => setCatatan(e.currentTarget.value)}
              />
            </div>
          </Show>

          {/* Lampiran Manager */}
          <div class="border-t border-secondary-200/80 dark:border-secondary-800 pt-3">
            <div class="text-xs font-semibold uppercase tracking-wider text-secondary-400 mb-2">Berkas Lampiran</div>
            <LampiranManager
              items={modalLampiran()}
              pendingFiles={pendingFiles()}
              onPendingChange={setPendingFiles}
              onUpload={
                editingCutiId()
                  ? async (file, jenis) => {
                      const uploaded = await cutiController.uploadLampiran(editingCutiId()!, file, jenis);
                      if (jenis === 'sk') {
                        setModalLampiran((prev) => [uploaded, ...prev.filter((item) => item.jenis !== 'sk')]);
                      } else {
                        setModalLampiran((prev) => [uploaded, ...prev]);
                      }
                      refetchInput();
                    }
                  : undefined
              }
              onDelete={
                editingCutiId()
                  ? async (lampiranId) => {
                      await cutiController.deleteLampiran(editingCutiId()!, lampiranId);
                      setModalLampiran((prev) => prev.filter((item) => item.id !== lampiranId));
                      refetchInput();
                    }
                  : undefined
              }
              onOpen={(lampiranId) => {
                if (editingCutiId()) {
                  cutiController.openLampiran(editingCutiId()!, lampiranId).catch(() => {
                    toast.showToast('Gagal membuka lampiran.', 'error');
                  });
                }
              }}
            />
          </div>

          <div class="flex justify-end gap-2 mt-4">
            <Button variant="secondary" onClick={() => setShowInputModal(false)} type="button">
              Batal
            </Button>
            <Button type="submit" disabled={inputSubmitting()}>
              {inputSubmitting() ? 'Menyimpan...' : 'Simpan Data'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ===================== MODAL PREVIEW/VIEW LAMPIRAN ===================== */}
      <Modal show={showViewLampiranModal()} onClose={() => setShowViewLampiranModal(false)} title={viewLampiranTitle()}>
        <div class="flex flex-col gap-4">
          <LampiranManager
            items={viewLampiranItems()}
            readonly={!isAdminOrProdi()}
            onDelete={
              isAdminOrProdi()
                ? async (lampiranId) => {
                    if (viewLampiranCutiId()) {
                      await cutiController.deleteLampiran(viewLampiranCutiId()!, lampiranId);
                      setViewLampiranItems((prev) => prev.filter((i) => i.id !== lampiranId));
                      refetchInput();
                    }
                  }
                : undefined
            }
            onOpen={(lampiranId) => {
              if (viewLampiranCutiId()) {
                cutiController.openLampiran(viewLampiranCutiId()!, lampiranId).catch(() => {
                  toast.showToast('Gagal membuka lampiran.', 'error');
                });
              }
            }}
          />
          <div class="flex justify-end mt-2">
            <Button variant="secondary" onClick={() => setShowViewLampiranModal(false)} type="button">
              Tutup
            </Button>
          </div>
        </div>
      </Modal>

      {/* ===================== MODAL PERPANJANG CUTI ===================== */}
      <Modal show={showExtendModal()} onClose={() => setShowExtendModal(false)} title="Perpanjang Masa Cuti Mahasiswa">
        <form onSubmit={handleSaveExtend} class="flex flex-col gap-4">
          <Show when={extendError()}>
            <div class="bg-red-50 text-red-600 p-3 rounded-lg text-sm font-medium border border-red-100 dark:bg-red-900/30 dark:text-red-400">
              {extendError()}
            </div>
          </Show>

          <div class="p-3 bg-action-50 dark:bg-secondary-800/70 border border-brand-200 dark:border-secondary-700 rounded-lg text-sm">
            <div class="font-semibold text-action">{extendTargetMhs()?.nama}</div>
            <div class="text-xs text-secondary-600 dark:text-secondary-300 mt-0.5">
              NIM: {extendTargetMhs()?.nim} · Rentang Cuti Saat Ini:{' '}
              <strong>
                {extendCurrentStart()} – {extendCurrentEnd()}
              </strong>{' '}
              ({hitungDurasiSemester(extendCurrentStart(), extendCurrentEnd())} semester)
            </div>
          </div>

          <div class="flex flex-col gap-1.5">
            <label class="text-sm font-semibold text-secondary-700 dark:text-secondary-200">
              Perpanjang Sampai Semester Berakhir Baru
            </label>
            <select
              class="w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-secondary-800 outline-none focus:border-action focus:ring-1 focus:ring-action-focus dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
              value={extendNewEnd()}
              onChange={(e) => setExtendNewEnd(e.currentTarget.value)}
            >
              <For each={extendSemesterOptions()}>
                {(opt) => (
                  <option value={opt.id}>
                    {opt.label} (+{hitungDurasiSemester(nextSemesterCode(extendCurrentEnd()), opt.id)} semester)
                  </option>
                )}
              </For>
            </select>
            <Show when={extendNewEnd()}>
              <div class="rounded-lg bg-secondary-50 dark:bg-secondary-800/60 border border-secondary-200 dark:border-secondary-700 px-3 py-2 text-xs text-secondary-600 dark:text-secondary-300 mt-1">
                Total masa cuti baru:{' '}
                <strong>
                  {hitungDurasiSemester(extendCurrentStart(), extendNewEnd())} semester ({extendCurrentStart()} –{' '}
                  {extendNewEnd()})
                </strong>{' '}
                · Jadwal masuk kuliah kembali: <strong>{getPeriodeName(nextSemesterCode(extendNewEnd()))}</strong>
              </div>
            </Show>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div class="flex flex-col gap-1.5">
              <label class="text-sm font-semibold text-secondary-700 dark:text-secondary-200">
                Nomor SK Perpanjangan Cuti
              </label>
              <Input
                placeholder="Nomor SK baru (opsional)..."
                value={extendNoSurat()}
                onInput={(e) => setExtendNoSurat(e.currentTarget.value)}
              />
            </div>
            <div class="flex flex-col gap-1.5">
              <label class="text-sm font-semibold text-secondary-700 dark:text-secondary-200">Tanggal SK</label>
              <Input type="date" value={extendTglSurat()} onInput={(e) => setExtendTglSurat(e.currentTarget.value)} />
            </div>
          </div>

          <div class="flex flex-col gap-1.5">
            <label class="text-sm font-semibold text-secondary-700 dark:text-secondary-200">
              Unggah Surat SK Perpanjangan (Opsional)
            </label>
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png"
              onChange={(e) => setExtendSkFile(e.currentTarget.files?.[0] || null)}
              class="w-full text-xs text-secondary-600 dark:text-secondary-300 file:mr-3 file:rounded-full file:border-0 file:bg-action file:px-3.5 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:opacity-90"
            />
          </div>

          <div class="flex flex-col gap-1.5">
            <label class="text-sm font-semibold text-secondary-700 dark:text-secondary-200">
              Alasan / Catatan Perpanjangan
            </label>
            <textarea
              rows={2}
              class="w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-secondary-800 outline-none focus:border-action focus:ring-1 focus:ring-action-focus dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
              placeholder="Misal: Perpanjangan cuti 1 semester karena masa pemulihan kesehatan..."
              value={extendCatatan()}
              onInput={(e) => setExtendCatatan(e.currentTarget.value)}
            />
          </div>

          <div class="flex justify-end gap-2 mt-2">
            <Button variant="secondary" onClick={() => setShowExtendModal(false)} type="button">
              Batal
            </Button>
            <Button type="submit" disabled={extendSubmitting()}>
              {extendSubmitting() ? 'Menyimpan...' : 'Simpan Perpanjangan'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ===================== MODAL PERSETUJUAN ===================== */}
      <Modal
        show={showApprModal()}
        onClose={() => setShowApprModal(false)}
        title={actionType() === 'approve' ? 'Setujui Pengajuan Cuti' : 'Tolak Pengajuan Cuti'}
      >
        <form onSubmit={handleApprovalAction} class="flex flex-col gap-4">
          <Show when={apprError()}>
            <div class="bg-red-50 text-red-600 p-3 rounded-lg text-sm font-medium border border-red-100 dark:bg-red-900/30 dark:text-red-400">
              {apprError()}
            </div>
          </Show>

          <div class="text-sm text-secondary-600">
            <div>
              <strong>Mahasiswa:</strong> {selectedRequest()?.mahasiswa?.nama} ({selectedRequest()?.mahasiswa?.nim})
            </div>
            <div>
              <strong>Periode Cuti:</strong> {selectedRequest()?.periodeAkademik?.nama || selectedRequest()?.periodeId}
            </div>
          </div>

          <Show
            when={actionType() === 'approve' && selectedRequest()?.status === 'disetujui_keuangan' && isAdminOrProdi()}
          >
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div class="flex flex-col gap-1.5">
                <label class="text-sm font-semibold text-secondary-700 dark:text-secondary-200">
                  Semester Mulai Cuti
                </label>
                <select
                  class="w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-secondary-800 outline-none focus:border-action focus:ring-1 focus:ring-action-focus dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
                  value={apprSemesterMulai()}
                  onChange={(e) => {
                    const val = e.currentTarget.value;
                    setApprSemesterMulai(val);
                    if (val && (!apprSemesterBerakhir() || apprSemesterBerakhir() < val)) {
                      setApprSemesterBerakhir(hitungSemesterBerakhir(val));
                    }
                  }}
                >
                  <For each={semesterOptions()}>{(opt) => <option value={opt.id}>{opt.label}</option>}</For>
                </select>
              </div>
              <div class="flex flex-col gap-1.5">
                <label class="text-sm font-semibold text-secondary-700 dark:text-secondary-200">
                  Semester Berakhir Cuti
                </label>
                <select
                  class="w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-secondary-800 outline-none focus:border-action focus:ring-1 focus:ring-action-focus dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
                  value={apprSemesterBerakhir()}
                  onChange={(e) => setApprSemesterBerakhir(e.currentTarget.value)}
                >
                  <For each={berakhirSemesterOptions(apprSemesterMulai())}>
                    {(opt) => <option value={opt.id}>{opt.label}</option>}
                  </For>
                </select>
              </div>
            </div>
            <div class="flex flex-col gap-1.5">
              <label class="text-sm font-semibold text-secondary-700 dark:text-secondary-200">
                Nomor Surat Izin Cuti
              </label>
              <Input
                placeholder="misal: 123/DIR/CUTI/2024"
                value={apprNoSurat()}
                onInput={(e) => setApprNoSurat(e.currentTarget.value)}
              />
            </div>
            <div class="flex flex-col gap-1.5">
              <label class="text-sm font-semibold text-secondary-700 dark:text-secondary-200">
                Tanggal Surat Izin Cuti
              </label>
              <Input type="date" value={apprTglSurat()} onInput={(e) => setApprTglSurat(e.currentTarget.value)} />
            </div>
          </Show>

          <div class="flex flex-col gap-1.5">
            <label class="text-sm font-semibold text-secondary-700">Catatan/Keterangan</label>
            <textarea
              rows={3}
              class="w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-secondary-800 outline-none focus:border-action focus:ring-1 focus:ring-action-focus dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
              placeholder="Tambahkan catatan jika diperlukan..."
              value={apprCatatan()}
              onInput={(e) => setApprCatatan(e.currentTarget.value)}
            />
          </div>

          <div class="flex justify-end gap-2 mt-4">
            <Button variant="secondary" onClick={() => setShowApprModal(false)} type="button">
              Batal
            </Button>
            <Button
              type="submit"
              variant={actionType() === 'approve' ? 'primary' : 'danger'}
              disabled={apprSubmitting()}
            >
              {apprSubmitting() ? 'Memproses...' : actionType() === 'approve' ? 'Setujui' : 'Tolak'}
            </Button>
          </div>
        </form>
      </Modal>
    </MainLayout>
  );
}
