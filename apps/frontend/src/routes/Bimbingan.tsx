import { useSearchParams } from '@solidjs/router';
import { createEffect, createResource, createSignal, For, Show } from 'solid-js';
import { MainLayout } from '../components/MainLayout';
import { MarkdownViewer, stripMarkdown } from '../components/ui/MarkdownViewer';
import { Modal } from '../components/ui/Modal';
import { RichMarkdownEditor } from '../components/ui/RichMarkdownEditor';
import { StudentAvatar } from '../components/ui/StudentAvatar';
import { useAuth } from '../contexts/AuthContext';
import {
  BimbinganAttachment,
  bimbinganController,
  PelanggaranRekap,
  SesiBimbingan,
  StatusPelanggaranAkumulatif,
  StatusPelanggaranSemester,
} from '../controllers/bimbinganController';
import { dosenController } from '../controllers/dosenController';
import { kategoriBimbinganController } from '../controllers/kategoriBimbinganController';
import { mahasiswaController } from '../controllers/mahasiswaController';
import { KompensasiDetailResponse, presensiController } from '../controllers/presensiController';
import { prodiController } from '../controllers/prodiController';
import { settingsController } from '../controllers/settingsController';
import { API_URL, fetchApi } from '../utils/api';
import { fmtTanggal, fmtWaktu, getTodayString } from '../utils/format';
import { formatNamaGelar } from '../utils/nama-gelar';

interface SesiDetailModalProps {
  open: boolean;
  sesi: SesiBimbingan | null;
  dosenPaNama?: string | null;
  viewer: 'mahasiswa' | 'staff';
  draft: string;
  sending: boolean;
  marking: boolean;
  attachments: BimbinganAttachment[];
  uploadingAttachment: boolean;
  maxAttachmentMb: number;
  onDraft: (value: string) => void;
  onSend: () => void;
  onMarkRead: () => void;
  onUploadAttachment: (file: File) => Promise<{ fileName: string; fileUrl: string } | null>;
  onClose: () => void;
}

function SesiDetailModal(props: SesiDetailModalProps) {
  const unread = (sesi: SesiBimbingan) =>
    props.viewer === 'mahasiswa' ? sesi.isReadByMahasiswa === false : sesi.isReadByDosen === false;
  const isOwn = (senderRole: string) =>
    props.viewer === 'mahasiswa' ? senderRole === 'mahasiswa' : senderRole !== 'mahasiswa';

  let threadRef: HTMLDivElement | undefined;

  // Auto-scroll ke pesan terbaru saat modal dibuka atau balasan bertambah.
  createEffect(() => {
    const el = threadRef;
    const balasan = props.sesi?.balasan;
    const isOpen = props.open;
    if (!el || !isOpen || !balasan || balasan.length === 0) return;
    queueMicrotask(() => {
      if (threadRef) threadRef.scrollTop = threadRef.scrollHeight;
    });
  });

  return (
    <Modal
      isOpen={props.open}
      onClose={props.onClose}
      maxWidth="lg"
      title={props.sesi ? `Detail Sesi Pertemuan Ke-${props.sesi.pertemuanKe}` : 'Detail Sesi Bimbingan'}
    >
      <Show when={props.sesi}>
        {(sesi) => (
          <div class="flex flex-col gap-4">
            {/* Metadata */}
            <div class="flex flex-wrap items-center justify-between gap-2 text-fine text-secondary-500 dark:text-secondary-300">
              <div class="flex flex-wrap items-center gap-3">
                <span>📅 {fmtTanggal(sesi().tanggalBimbingan)}</span>
                <Show when={props.dosenPaNama || sesi().dosenNama || sesi().dosenPaNama}>
                  {(nama) => (
                    <span class="inline-flex items-center gap-1 font-medium">
                      <span>• 👨‍🏫 Dosen PA:</span>
                      <strong class="text-secondary-800 dark:text-white font-semibold">{nama()}</strong>
                    </span>
                  )}
                </Show>
              </div>
              <span
                class={`font-bold px-2 py-0.5 rounded text-fine ${
                  sesi().statusBkd
                    ? 'bg-action-100 text-action dark:bg-accent-900/40 dark:text-action-200 dark:text-action-ondark'
                    : 'bg-secondary-100 text-secondary-500'
                }`}
              >
                BKD: {sesi().statusBkd ? 'YA' : 'TIDAK'}
              </span>
            </div>

            {/* Permasalahan / Topik */}
            <div class="p-3 bg-rose-50/50 border border-rose-100/60 rounded-xl dark:bg-rose-950/20 dark:border-rose-900/40">
              <span class="text-fine font-bold text-rose-600 uppercase tracking-wider block mb-0.5">
                Permasalahan / Topik
              </span>
              <MarkdownViewer content={sesi().permasalahan || '-'} />
            </div>

            {/* Solusi & Masukan Dosen PA */}
            <div class="p-3 bg-action-50/50 border border-action-100/60 rounded-xl dark:bg-accent-950/20 dark:border-accent-900/40">
              <span class="text-fine font-bold text-action uppercase tracking-wider block mb-0.5">
                Solusi & Masukan Dosen PA
                <Show when={props.dosenPaNama || sesi().dosenNama || sesi().dosenPaNama}>
                  {(nama) => ` (${nama()})`}
                </Show>
              </span>
              <MarkdownViewer content={sesi().solusi} />
            </div>

            {/* Respons Awal Mahasiswa */}
            <Show when={sesi().responsMahasiswa}>
              <div class="p-3 bg-action-50/50 border border-brand-100/60 rounded-xl dark:bg-brand-950/20 dark:border-brand-900/40">
                <span class="text-fine font-bold text-action uppercase tracking-wider block mb-0.5">
                  Respons Awal Mahasiswa
                </span>
                <MarkdownViewer content={sesi().responsMahasiswa} />
              </div>
            </Show>

            {/* Thread Percakapan */}
            <div class="border-t border-secondary-100 pt-3 flex flex-col gap-2 dark:border-secondary-700">
              <div class="flex items-center justify-between">
                <span class="text-fine font-bold text-secondary-400 dark:text-secondary-300 uppercase tracking-wider">
                  Percakapan
                </span>
                <Show when={unread(sesi())}>
                  <div class="flex items-center gap-2">
                    <span class="text-fine font-semibold text-amber-600 dark:text-amber-400">• Belum dibaca</span>
                    <button
                      type="button"
                      disabled={props.marking}
                      onClick={props.onMarkRead}
                      class="px-2 py-0.5 border border-secondary-200 rounded-lg text-fine font-bold text-secondary-600 hover:bg-secondary-50 disabled:opacity-50 dark:border-secondary-700 dark:text-secondary-300 dark:hover:bg-secondary-700"
                    >
                      Tandai dibaca
                    </button>
                  </div>
                </Show>
                <Show when={!unread(sesi()) && (sesi().balasan?.length ?? 0) > 0}>
                  <span class="text-fine font-semibold text-emerald-600 dark:text-emerald-400">✓ Dibaca</span>
                </Show>
              </div>

              <Show
                when={(sesi().balasan?.length ?? 0) > 0}
                fallback={
                  <p class="text-fine text-secondary-400 dark:text-secondary-300 italic">
                    Belum ada balasan pada sesi ini.
                  </p>
                }
              >
                <div ref={threadRef} class="flex flex-col gap-2 max-h-72 overflow-y-auto pr-1">
                  <For each={sesi().balasan ?? []}>
                    {(b) => (
                      <div
                        class={`flex flex-col max-w-[85%] ${isOwn(b.senderRole) ? 'self-end items-end' : 'self-start items-start'}`}
                      >
                        <div
                          class={`px-3 py-2 rounded-2xl text-caption ${
                            isOwn(b.senderRole)
                              ? 'bg-action text-white rounded-tr-none'
                              : 'bg-secondary-50 text-secondary-800 border border-secondary-100 rounded-tl-none dark:bg-secondary-800 dark:text-secondary-100 dark:border-secondary-700'
                          }`}
                        >
                          <MarkdownViewer content={b.pesan} />
                        </div>
                        <span class="text-fine text-secondary-400 dark:text-secondary-300 mt-0.5 uppercase tracking-wider">
                          {b.senderRole} • {fmtWaktu(b.createdAt)}
                        </span>
                      </div>
                    )}
                  </For>
                </div>
              </Show>

              <RichMarkdownEditor
                value={props.draft}
                onInput={props.onDraft}
                rows={3}
                placeholder="Tulis balasan... Mendukung **bold**, *italic*, - list, dan [tautan](https://...)."
                onUploadAttachment={props.onUploadAttachment}
                uploadingAttachment={props.uploadingAttachment}
                maxAttachmentMb={props.maxAttachmentMb}
              />

              <div class="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={props.sending || props.draft.trim().length === 0}
                  onClick={props.onSend}
                  class="px-3 py-2 bg-action text-white font-bold rounded-xl text-caption hover:bg-action-dark active:scale-95 transition-all disabled:opacity-50 dark:bg-action-dark dark:hover:bg-action"
                >
                  {props.sending ? 'Mengirim...' : 'Kirim'}
                </button>
              </div>

              <Show when={props.attachments.length > 0}>
                <div class="flex flex-col gap-1.5 border-t border-secondary-100 pt-2 dark:border-secondary-700">
                  <span class="text-fine font-bold text-secondary-400 dark:text-secondary-300 uppercase tracking-wider">
                    Lampiran Bimbingan
                  </span>
                  <For each={props.attachments}>
                    {(att) => (
                      <div class="flex items-center justify-between gap-2 text-caption">
                        <div class="flex items-center gap-2 min-w-0">
                          <Show when={att.fileType?.startsWith('image/')}>
                            <img
                              src={`${API_URL}${att.fileUrl}`}
                              alt={att.fileName}
                              class="w-8 h-8 rounded-md object-cover border border-secondary-200 dark:border-secondary-700"
                              loading="lazy"
                            />
                          </Show>
                          <span class="truncate text-secondary-700 dark:text-secondary-200">{att.fileName}</span>
                        </div>
                        <a
                          href={`${API_URL}${att.fileUrl}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          class="shrink-0 text-action hover:underline dark:text-brand-400 font-semibold"
                        >
                          Unduh
                        </a>
                      </div>
                    )}
                  </For>
                </div>
              </Show>
            </div>
          </div>
        )}
      </Show>
    </Modal>
  );
}

export default function Bimbingan() {
  const auth = useAuth();
  const user = () => auth.user();
  const [searchParams] = useSearchParams();

  // Selected student for Dosen/Admin view
  const [selectedMhsId, setSelectedMhsId] = createSignal<number | null>(null);
  const [selectedMhsNama, setSelectedMhsNama] = createSignal<string>('');

  // Handle URL searchParams deep-link (?mhsId=... or ?id=...)
  createEffect(async () => {
    if (!auth.hasRole(['dosen', 'admin', 'prodi', 'super_admin'])) return;

    if (searchParams.mhsId) {
      const parsed = parseInt(searchParams.mhsId);
      if (!isNaN(parsed) && selectedMhsId() !== parsed) {
        setSelectedMhsId(parsed);
      }
    } else if (searchParams.id) {
      const parsedId = parseInt(searchParams.id);
      if (!isNaN(parsedId)) {
        try {
          const lookup = await fetchApi<{ id: number; mahasiswaId: number; periodeId: string }>(
            `/bimbingan/lookup/${parsedId}`,
          );
          if (lookup?.mahasiswaId && selectedMhsId() !== lookup.mahasiswaId) {
            setSelectedMhsId(lookup.mahasiswaId);
          }
        } catch {
          // ignore lookup error
        }
      }
    }
  });

  // Search & Filter for Dosen/Admin monitoring list
  const [searchFilter, setSearchFilter] = createSignal('');
  const [angkatanFilter, setAngkatanFilter] = createSignal('');
  const [prodiFilter, setProdiFilter] = createSignal<number | null>(null);

  // Selected Academic Period (for History)
  const [selectedPeriode, setSelectedPeriode] = createSignal<string>('');

  // Global bimbingan read state
  const [markingRead, setMarkingRead] = createSignal(false);

  // Thread balasan per sesi bimbingan
  const [balasanDrafts, setBalasanDrafts] = createSignal<Record<number, string>>({});
  const [sendingBalasanId, setSendingBalasanId] = createSignal<number | null>(null);
  const [markingSesiId, setMarkingSesiId] = createSignal<number | null>(null);
  const [activeSesiId, setActiveSesiId] = createSignal<number | null>(null);
  const [uploadingAttachment, setUploadingAttachment] = createSignal(false);

  const [publicSettings] = createResource(() => settingsController.getPublicSettings());
  const maxAttachmentMb = () => publicSettings()?.maxBimbinganAttachmentMb ?? 2;

  // Dosen inputs for ringkasan and approval
  const [ringkasanText, setRingkasanText] = createSignal('');
  const [isApprovedStatus, setIsApprovedStatus] = createSignal(false);

  // BKD Sesi Modal Inputs
  const [showSesiModal, setShowSesiModal] = createSignal(false);
  const [editingSesiId, setEditingSesiId] = createSignal<number | null>(null);
  const [pertemuanKeInput, setPertemuanKeInput] = createSignal(1);
  const [tanggalInput, setTanggalInput] = createSignal(getTodayString());
  const [permasalahanInput, setPermasalahanInput] = createSignal('');
  const [solusiInput, setSolusiInput] = createSignal('');
  const [statusBkdInput, setStatusBkdInput] = createSignal(true);
  const [kategoriInput, setKategoriInput] = createSignal<number | null>(null);

  // Kategori Management Signals
  const [showKategoriModal, setShowKategoriModal] = createSignal(false);
  const [newKatNama, setNewKatNama] = createSignal('');
  const [newKatDeskripsi, setNewKatDeskripsi] = createSignal('');

  // Detail Pelanggaran & Kompensasi Modal Signals
  const [showPelanggaranDetail, setShowPelanggaranDetail] = createSignal(false);
  const [showKompensasiDetail, setShowKompensasiDetail] = createSignal(false);

  // Right panel toggle state (persisted to localStorage)
  const [isRightPanelOpen, setIsRightPanelOpen] = createSignal<boolean>(
    typeof window !== 'undefined' ? localStorage.getItem('simak_bimbingan_right_panel') !== 'false' : true,
  );

  const toggleRightPanel = () => {
    const next = !isRightPanelOpen();
    setIsRightPanelOpen(next);
    if (typeof window !== 'undefined') {
      localStorage.setItem('simak_bimbingan_right_panel', String(next));
    }
  };

  // Helper formatting predikat & rincian sanksi pelanggaran (menghilangkan nilai T/L yang bernilai 0)
  const formatRincianSanksi = (poin?: number, predikatInput?: string) => {
    const p = Math.max(0, poin || 0);
    let t = Math.floor(p / 4);
    let l = p % 4;

    if (predikatInput) {
      const matchTL = predikatInput.match(/^T(\d+)L(\d+)$/);
      const matchT = predikatInput.match(/^T(\d+)$/);
      const matchL = predikatInput.match(/^L(\d+)$/);
      if (matchTL) {
        t = parseInt(matchTL[1], 10);
        l = parseInt(matchTL[2], 10);
      } else if (matchT) {
        t = parseInt(matchT[1], 10);
        l = 0;
      } else if (matchL) {
        t = 0;
        l = parseInt(matchL[1], 10);
      }
    }

    const parts: string[] = [];
    if (t > 0) parts.push(`Tertulis: ${t}`);
    if (l > 0) parts.push(`Lisan: ${l}`);

    let predikat = '-';
    if (t > 0 && l > 0) {
      predikat = `T${t}L${l}`;
    } else if (t > 0) {
      predikat = `T${t}`;
    } else if (l > 0) {
      predikat = `L${l}`;
    }

    return {
      t,
      l,
      poin: p,
      predikat,
      label: parts.length > 0 ? `(${parts.join(', ')})` : '',
    };
  };

  const getStatusPelanggaranSemester = (poin: number): StatusPelanggaranSemester => {
    if (poin >= 16) return 'Skorsing';
    if (poin >= 8) return 'Coaching';
    if (poin >= 4) return 'Awas';
    if (poin >= 1) return 'Waspada';
    return '-';
  };

  const getStatusPelanggaranAkumulatif = (totalPoin: number): StatusPelanggaranAkumulatif => {
    if (totalPoin >= 28) return 'Darurat';
    if (totalPoin >= 24) return 'Gawat';
    if (totalPoin >= 16) return 'Awas';
    if (totalPoin >= 8) return 'Waspada';
    return 'Siaga';
  };

  const renderBadgeStatusSemester = (status?: StatusPelanggaranSemester) => {
    if (status === 'Skorsing') {
      return (
        <span
          class="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200 text-fine font-bold dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800"
          title="Poin semester ≥ 16"
        >
          🔴 Skorsing
        </span>
      );
    }
    if (status === 'Coaching') {
      return (
        <span
          class="px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 border border-purple-200 text-fine font-semibold dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800"
          title="Poin semester ≥ 8"
        >
          🟣 Coaching
        </span>
      );
    }
    if (status === 'Awas') {
      return (
        <span
          class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 text-fine font-semibold dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800"
          title="Poin semester ≥ 4"
        >
          🟠 Awas
        </span>
      );
    }
    if (status === 'Waspada') {
      return (
        <span
          class="px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-800 border border-yellow-200 text-fine font-semibold dark:bg-yellow-950/40 dark:text-yellow-300 dark:border-yellow-800"
          title="Poin semester ≥ 1"
        >
          🟡 Waspada
        </span>
      );
    }
    return <span class="text-secondary-400 font-mono text-fine">-</span>;
  };

  const renderBadgeStatusAkumulatif = (status?: StatusPelanggaranAkumulatif) => {
    if (status === 'Darurat') {
      return (
        <span
          class="px-2.5 py-0.5 rounded-full bg-rose-600 text-white border border-rose-700 text-fine font-bold inline-flex items-center gap-1 justify-center shadow-sm"
          title="Total Poin ≥ 28"
        >
          <span>🚨</span> Darurat
        </span>
      );
    }
    if (status === 'Gawat') {
      return (
        <span
          class="px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200 text-fine font-bold inline-flex items-center gap-1 justify-center dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800"
          title="Total Poin ≥ 24"
        >
          <span>🔴</span> Gawat
        </span>
      );
    }
    if (status === 'Awas') {
      return (
        <span
          class="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 text-fine font-bold inline-flex items-center gap-1 justify-center dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800"
          title="Total Poin ≥ 16"
        >
          <span>🟠</span> Awas
        </span>
      );
    }
    if (status === 'Waspada') {
      return (
        <span
          class="px-2.5 py-0.5 rounded-full bg-yellow-100 text-yellow-800 border border-yellow-200 text-fine font-bold inline-flex items-center gap-1 justify-center dark:bg-yellow-950/60 dark:text-yellow-300 dark:border-yellow-800"
          title="Total Poin ≥ 8"
        >
          <span>🟡</span> Waspada
        </span>
      );
    }
    return (
      <span
        class="px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200 text-fine font-semibold inline-flex items-center gap-1 justify-center dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800"
        title="Total Poin < 8"
      >
        <span>🔵</span> Siaga
      </span>
    );
  };

  // Fetch Program Studi & Kategori List
  const [prodisList] = createResource(() => prodiController.getAll(undefined, 1, 100));
  const [kategoriList, { refetch: refetchKategori }] = createResource(() => kategoriBimbinganController.getAll());

  // Load profiles (must be declared before akademikSummary which eagerly reads mhsProfile)
  const [mhsProfile] = createResource(
    () => {
      if (auth.hasRole(['mahasiswa'])) return user()?.email;
      return null;
    },
    async (email) => {
      if (!email) return null;
      const res = await mahasiswaController.getAll(email, 1, 1);
      return res.data[0] || null;
    },
  );

  const [dosenProfile] = createResource(
    () => {
      if (auth.hasRole(['dosen'])) return user()?.email;
      return null;
    },
    async (email) => {
      if (!email) return null;
      const res = await dosenController.getAll(email, 1, 1);
      return res.data[0] || null;
    },
  );

  // Load Akademik Summary Resource
  const [akademikSummary, { refetch: refetchAkademik }] = createResource(
    () => (auth.hasRole(['mahasiswa']) ? mhsProfile()?.id : selectedMhsId()),
    async (id) => {
      if (!id) return null;
      return await bimbinganController.getAkademikSummary(id);
    },
  );

  const sisaKompensasiMhs = () => {
    const raw = akademikSummary()?.sisaKompensasi || 0;
    return auth.hasRole(['mahasiswa']) ? Math.max(0, raw) : raw;
  };

  // Lazy-fetch detail pelanggaran & kompensasi hanya saat modal dibuka.
  const detailTargetMhsId = () => {
    if (auth.hasRole(['mahasiswa'])) return mhsProfile()?.id ?? null;
    return selectedMhsId();
  };

  const [pelanggaranDetail] = createResource(
    () => (showPelanggaranDetail() ? detailTargetMhsId() : null),
    async (id) => {
      if (!id) return null;
      return await bimbinganController.getPelanggaranByMhsId(id);
    },
  );

  const [kompensasiDetail] = createResource(
    () => (showKompensasiDetail() ? detailTargetMhsId() : null),
    async (id) => {
      if (!id) return null;
      return await presensiController.getKompensasiDetail(id);
    },
  );

  // Kategori Filter Signal (PA, TUGAS_AKHIR, MAGANG)
  const [kategoriFilter, setKategoriFilter] = createSignal<string>('ALL');

  // Load student's own bimbingan (active or selected period)
  const [studentBimbingan, { refetch: refetchStudentBimb }] = createResource(
    () => ({ id: mhsProfile()?.id, period: selectedPeriode(), kat: kategoriFilter() }),
    async ({ id, period, kat }) => {
      if (!id) return null;
      return await bimbinganController.getByMhsId(id, period || undefined, kat !== 'ALL' ? kat : undefined);
    },
  );

  // Load Dosen/Admin monitoring data
  const [monitoringList, { refetch: refetchMonitoring }] = createResource(
    () => ({ role: auth.hasRole(['admin', 'dosen']), kat: kategoriFilter() }),
    async ({ role, kat }) => {
      if (!role) return null;
      return await bimbinganController.getMonitoring(kat !== 'ALL' ? kat : undefined);
    },
  );

  // Filtered monitoring list for Dosen/Admin with search, angkatan, and prodi filter
  const filteredMonitoring = () => {
    let list = monitoringList() || [];
    if (auth.hasRole(['dosen'])) {
      const dId = dosenProfile()?.id;
      if (!dId) return [];
      list = list.filter((item) => item.dosenPaId === dId);
    }
    if (searchFilter().trim()) {
      const q = searchFilter().toLowerCase();
      list = list.filter((item) => item.nama.toLowerCase().includes(q) || item.nim.toLowerCase().includes(q));
    }
    if (angkatanFilter()) {
      list = list.filter((item) => item.angkatan === angkatanFilter());
    }
    if (prodiFilter()) {
      list = list.filter((item) => item.prodiId === prodiFilter());
    }
    return list;
  };

  // Selected student bimbingan details
  const [selectedBimbingan, { refetch: refetchSelectedBimb }] = createResource(
    () => ({ id: selectedMhsId(), period: selectedPeriode(), kat: kategoriFilter() }),
    async ({ id, period, kat }) => {
      if (!id) return null;
      const bimb = await bimbinganController.getByMhsId(id, period || undefined, kat !== 'ALL' ? kat : undefined);
      setRingkasanText(bimb.ringkasan || '');
      setIsApprovedStatus(bimb.isApproved);
      return bimb;
    },
  );

  // Sync ringkasan/approval from active resource, and seed respons drafts.
  createEffect(() => {
    const activeBimb = auth.hasRole(['mahasiswa']) ? studentBimbingan() : selectedBimbingan();
    if (activeBimb) {
      setRingkasanText(activeBimb.ringkasan || '');
      setIsApprovedStatus(activeBimb.isApproved);
    } else {
      setRingkasanText('');
      setIsApprovedStatus(false);
    }
  });

  // Sync selectedMhsNama when selectedMhsId changes via URL or monitoringList
  createEffect(() => {
    const id = selectedMhsId();
    if (id && !selectedMhsNama()) {
      const found = monitoringList()?.find((item) => item.id === id);
      if (found) {
        setSelectedMhsNama(found.nama);
      }
    }
  });

  // Active session for the detail modal (derived by ID so it stays fresh after refetch).
  const activeSesi = () => {
    const id = activeSesiId();
    if (!id) return null;
    const list = auth.hasRole(['mahasiswa']) ? studentBimbingan()?.sesi : selectedBimbingan()?.sesi;
    return list?.find((s) => s.id === id) ?? null;
  };

  const activeSesiDraft = () => {
    const id = activeSesiId();
    return id !== null ? (balasanDrafts()[id] ?? '') : '';
  };
  const activeSesiSending = () => activeSesiId() !== null && sendingBalasanId() === activeSesiId();
  const activeSesiMarking = () => activeSesiId() !== null && markingSesiId() === activeSesiId();

  // Auto tandai dibaca untuk viewer saat modal detail sesi dibuka.
  createEffect(() => {
    const sesi = activeSesi();
    if (!sesi) return;
    const isUnread = auth.hasRole(['mahasiswa']) ? sesi.isReadByMahasiswa === false : sesi.isReadByDosen === false;
    if (!isUnread) return;
    bimbinganController
      .markSesiRead(sesi.id)
      .then(() => {
        if (auth.hasRole(['mahasiswa'])) refetchStudentBimb();
        else refetchSelectedBimb();
      })
      .catch(() => {});
  });

  const handleMarkAsRead = async () => {
    const targetId = mhsProfile()?.id;
    if (!targetId) return;
    setMarkingRead(true);
    try {
      await bimbinganController.markAsRead(targetId);
      await refetchStudentBimb();
    } catch (err: unknown) {
      alert((err as Error).message || 'Gagal menandai bimbingan sebagai dibaca.');
    } finally {
      setMarkingRead(false);
    }
  };

  const handleSendBalasan = async (sesiId: number, refetch: () => void) => {
    const pesan = (balasanDrafts()[sesiId] ?? '').trim();
    if (!pesan) return;
    setSendingBalasanId(sesiId);
    try {
      await bimbinganController.sendSesiBalasan(sesiId, pesan);
      setBalasanDrafts((prev) => ({ ...prev, [sesiId]: '' }));
      refetch();
    } catch (err: unknown) {
      alert((err as Error).message || 'Gagal mengirim balasan sesi bimbingan.');
    } finally {
      setSendingBalasanId(null);
    }
  };

  const handleMarkSesiRead = async (sesiId: number, refetch: () => void) => {
    setMarkingSesiId(sesiId);
    try {
      await bimbinganController.markSesiRead(sesiId);
      refetch();
    } catch (err: unknown) {
      alert((err as Error).message || 'Gagal menandai sesi sebagai dibaca.');
    } finally {
      setMarkingSesiId(null);
    }
  };

  const activeBimbinganAttachments = (): BimbinganAttachment[] => {
    const bimb = auth.hasRole(['mahasiswa']) ? studentBimbingan() : selectedBimbingan();
    return bimb?.attachments ?? [];
  };

  const handleUploadAttachment = async (file: File): Promise<{ fileName: string; fileUrl: string } | null> => {
    const mhsId = auth.hasRole(['mahasiswa']) ? mhsProfile()?.id : selectedMhsId();
    if (!mhsId) return null;
    if (file.size > maxAttachmentMb() * 1024 * 1024) {
      alert(`Ukuran lampiran maksimal ${maxAttachmentMb()} MB.`);
      return null;
    }
    setUploadingAttachment(true);
    try {
      const res = await bimbinganController.uploadAttachment(mhsId, file);
      if (auth.hasRole(['mahasiswa'])) await refetchStudentBimb();
      else await refetchSelectedBimb();
      return { fileName: res.fileName, fileUrl: res.fileUrl };
    } catch (err: unknown) {
      alert((err as Error).message || 'Gagal mengunggah lampiran.');
      return null;
    } finally {
      setUploadingAttachment(false);
    }
  };

  const currentBimbinganData = () => {
    return auth.hasRole(['mahasiswa']) ? studentBimbingan() : selectedBimbingan();
  };

  const activeDosenPaNama = () => {
    const bimb = currentBimbinganData();
    if (bimb?.dosenNama) return bimb.dosenNama;
    if (bimb?.dosenPaNama) return bimb.dosenPaNama;
    if (bimb?.dosen?.nama) {
      return formatNamaGelar(bimb.dosen.nama, bimb.dosen.gelarDepan, bimb.dosen.gelarBelakang);
    }
    if (auth.hasRole(['mahasiswa'])) {
      const pa = mhsProfile()?.dosenPa;
      if (pa) {
        const paRec = pa as Record<string, unknown>;
        return formatNamaGelar(
          pa.nama,
          typeof paRec.gelarDepan === 'string' ? paRec.gelarDepan : null,
          typeof paRec.gelarBelakang === 'string' ? paRec.gelarBelakang : null,
        );
      }
    }
    const mhsId = selectedMhsId();
    if (mhsId) {
      const found = monitoringList()?.find((item) => item.id === mhsId);
      if (found?.dosenPaNama) return found.dosenPaNama;
    }
    return null;
  };

  const handleUpdateBimbingan = async (e: Event) => {
    e.preventDefault();
    const targetId = selectedMhsId();
    if (!targetId) return;

    try {
      await bimbinganController.updateBimbingan(targetId, {
        ringkasan: ringkasanText(),
        isApproved: isApprovedStatus(),
      });
      alert('Kelayakan ujian & ringkasan bimbingan berhasil diperbarui.');
      refetchSelectedBimb();
      refetchMonitoring();
    } catch (err: unknown) {
      alert((err as Error).message || 'Gagal memperbarui bimbingan.');
    }
  };

  const handleOpenAddSesi = () => {
    setEditingSesiId(null);
    const activeBimb = selectedBimbingan();
    const currentCount = activeBimb?.sesi?.length || 0;
    setPertemuanKeInput(currentCount + 1);
    setTanggalInput(getTodayString());
    setPermasalahanInput('');
    setSolusiInput('');
    setStatusBkdInput(true);
    setKategoriInput(null);
    setShowSesiModal(true);
  };

  const handleOpenEditSesi = (sesi: SesiBimbingan) => {
    setEditingSesiId(sesi.id);
    setPertemuanKeInput(sesi.pertemuanKe);
    setTanggalInput(sesi.tanggalBimbingan);
    setPermasalahanInput(sesi.permasalahan ?? '');
    setSolusiInput(sesi.solusi);
    setStatusBkdInput(sesi.statusBkd);
    setKategoriInput(sesi.kategoriId || null);
    setShowSesiModal(true);
  };

  const handleSaveSesi = async (e: Event) => {
    e.preventDefault();
    const targetMhsId = selectedMhsId();
    if (!targetMhsId) return;

    try {
      const payload = {
        pertemuanKe: pertemuanKeInput(),
        tanggalBimbingan: tanggalInput(),
        permasalahan: permasalahanInput(),
        solusi: solusiInput(),
        statusBkd: statusBkdInput(),
        kategoriId: kategoriInput() || null,
      };

      if (editingSesiId()) {
        await bimbinganController.updateSesi(editingSesiId()!, payload);
      } else {
        await bimbinganController.addSesi(targetMhsId, payload);
      }

      setShowSesiModal(false);
      refetchSelectedBimb();
      refetchMonitoring();
      refetchAkademik();
      alert('Sesi bimbingan berhasil disimpan.');
    } catch (err: unknown) {
      alert((err as Error).message || 'Gagal menyimpan sesi bimbingan.');
    }
  };

  const handleDeleteSesi = async (sesiId: number) => {
    if (!confirm('Apakah Anda yakin ingin menghapus sesi bimbingan ini?')) return;
    try {
      await bimbinganController.deleteSesi(sesiId);
      refetchSelectedBimb();
      refetchMonitoring();
      refetchAkademik();
      alert('Sesi bimbingan berhasil dihapus.');
    } catch (err: unknown) {
      alert((err as Error).message || 'Gagal menghapus sesi bimbingan.');
    }
  };

  const handleAddKategori = async (e: Event) => {
    e.preventDefault();
    if (!newKatNama().trim()) return;
    try {
      await kategoriBimbinganController.create({
        nama: newKatNama().trim(),
        deskripsi: newKatDeskripsi().trim(),
      });
      setNewKatNama('');
      setNewKatDeskripsi('');
      refetchKategori();
      alert('Kategori bimbingan baru berhasil ditambahkan!');
    } catch (err: unknown) {
      alert((err as Error).message || 'Gagal menambahkan kategori bimbingan.');
    }
  };

  const handleDeleteKategori = async (katId: number) => {
    if (!confirm('Apakah Anda yakin ingin menonaktifkan kategori bimbingan ini?')) return;
    try {
      await kategoriBimbinganController.delete(katId);
      refetchKategori();
      alert('Kategori bimbingan berhasil dinonaktifkan.');
    } catch (err: unknown) {
      alert((err as Error).message || 'Gagal menghapus kategori bimbingan.');
    }
  };

  return (
    <MainLayout>
      <div class="flex flex-col gap-6">
        {/* Header */}
        <div class="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-secondary-100 print:hidden dark:bg-secondary-900 dark:border-secondary-800">
          <div>
            <h1 class="page-title">Bimbingan Akademik</h1>
            <p class="text-base text-secondary-500 dark:text-secondary-300">
              Modul bimbingan wali & persetujuan prasyarat UTS/UAS
            </p>
          </div>

          {/* Status Kelayakan (Mahasiswa) & Dropdown Periode */}
          <div class="flex flex-col sm:flex-row items-start sm:items-center gap-3">
            <Show when={auth.hasRole(['admin', 'super_admin', 'prodi', 'dosen'])}>
              <button
                onClick={() => setShowKategoriModal(true)}
                class="px-3 py-1.5 border border-secondary-200 text-secondary-700 font-bold rounded-lg text-caption hover:bg-secondary-50 transition-colors flex items-center gap-1.5 dark:border-secondary-700 dark:text-white dark:hover:bg-secondary-800"
              >
                ⚙️ Kelola Kategori
              </button>
              <button
                onClick={() => window.open('/laporan/bkd', '_blank')}
                class="px-3 py-1.5 bg-action text-white font-bold rounded-lg text-caption hover:bg-action-dark transition-colors flex items-center gap-1.5 dark:bg-action-dark dark:hover:bg-action"
              >
                🖨️ Cetak Laporan BKD
              </button>
            </Show>

            <Show when={currentBimbinganData()?.availablePeriodes}>
              <div class="flex items-center gap-2">
                <span class="text-caption text-secondary-400 dark:text-secondary-300 font-semibold uppercase">
                  Periode:
                </span>
                <select
                  class="border border-secondary-200 rounded-lg px-2.5 py-1 text-caption bg-white focus:outline-none text-secondary-900 dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
                  value={selectedPeriode() || currentBimbinganData()?.periodeId}
                  onChange={(e) => setSelectedPeriode(e.currentTarget.value)}
                >
                  <For each={currentBimbinganData()?.availablePeriodes}>{(p) => <option value={p}>{p}</option>}</For>
                </select>
              </div>
            </Show>

            <Show when={auth.hasRole(['mahasiswa']) && studentBimbingan()}>
              <div class="flex items-center gap-3">
                <span class="text-base text-secondary-400 dark:text-secondary-300 font-medium">Ujian:</span>
                <Show
                  when={studentBimbingan()?.isApproved}
                  fallback={
                    <span class="px-3 py-1.5 bg-rose-50 text-rose-600 rounded-full text-caption font-bold border border-rose-100 dark:bg-rose-900/30 dark:text-rose-400 dark:border-rose-800">
                      Bimbingan Kurang
                    </span>
                  }
                >
                  <span class="px-3 py-1.5 bg-action-50 text-action rounded-full text-caption font-bold border border-action-100 dark:bg-action-ondark/30 dark:text-accent-400 dark:border-accent-800">
                    Layak Ujian
                  </span>
                </Show>
              </div>
            </Show>
          </div>
        </div>

        {/* --- MAHASISWA VIEW --- */}
        <Show when={auth.hasRole(['mahasiswa'])}>
          <Show when={mhsProfile.loading || studentBimbingan.loading}>
            <div class="flex items-center justify-center py-8 text-secondary-400 dark:text-secondary-300">
              <div class="w-5 h-5 border-2 border-action border-t-transparent rounded-full animate-spin mr-2" />
              <span class="text-sm">Memuat data bimbingan...</span>
            </div>
          </Show>

          <Show when={!mhsProfile.loading && !mhsProfile()}>
            <div class="mb-4 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300">
              <span class="text-base">⚠️</span>
              <p class="text-sm font-medium">
                Profil mahasiswa tidak ditemukan. Pastikan akun Anda tertaut dengan data mahasiswa, atau hubungi Admin
                Prodi.
              </p>
            </div>
          </Show>

          <Show when={!!mhsProfile() && (!!mhsProfile.error || !!studentBimbingan.error)}>
            <div class="mb-4 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300">
              <span class="text-base">⚠️</span>
              <p class="text-sm font-medium">
                Gagal memuat data bimbingan. Silakan muat ulang halaman atau hubungi Admin Prodi.
              </p>
            </div>
          </Show>

          <Show
            when={
              !mhsProfile.loading &&
              !studentBimbingan.loading &&
              !!mhsProfile() &&
              !!studentBimbingan() &&
              !studentBimbingan()?.dosenId &&
              !mhsProfile()?.dosenPaId
            }
          >
            <div class="mb-4 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
              <svg class="w-5 h-5 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                />
              </svg>
              <p class="text-sm font-medium">
                Dosen Pembimbing Akademik belum diplot oleh Program Studi. Silakan hubungi Admin Prodi.
              </p>
            </div>
          </Show>

          <div class="grid grid-cols-1 gap-6 print:hidden">
            {/* Catatan Dosen PA & Riwayat Sesi (chat dihilangkan sementara) */}
            <div class="bg-white p-6 rounded-2xl border border-secondary-100 flex flex-col gap-4 dark:bg-secondary-900 dark:border-secondary-800">
              <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b pb-2">
                <div class="flex flex-col">
                  <h3 class="font-bold text-secondary-800 dark:text-white">Catatan Dosen PA</h3>
                  <Show when={activeDosenPaNama()}>
                    {(paNama) => (
                      <p class="text-caption text-secondary-500 dark:text-secondary-400">
                        Dosen Pembimbing Akademik:{' '}
                        <span class="font-semibold text-secondary-700 dark:text-secondary-200">{paNama()}</span>
                      </p>
                    )}
                  </Show>
                </div>
                <Show when={studentBimbingan()?.isReadByMahasiswa === false}>
                  <div class="flex items-center gap-2">
                    <span class="text-fine font-semibold text-amber-600 dark:text-amber-400">• Belum Dibaca</span>
                    <button
                      type="button"
                      onClick={handleMarkAsRead}
                      disabled={markingRead()}
                      class="px-3 py-1.5 bg-action text-white font-bold rounded-lg text-caption hover:bg-action-dark active:scale-95 transition-all disabled:opacity-50 dark:bg-action-dark dark:hover:bg-action"
                    >
                      Tandai Sudah Dibaca
                    </button>
                  </div>
                </Show>
                <Show when={studentBimbingan()?.isReadByMahasiswa === true}>
                  <span class="text-fine font-semibold text-emerald-600 dark:text-emerald-400">✓ Sudah Dibaca</span>
                </Show>
              </div>

              <Show when={studentBimbingan()?.ringkasan}>
                <div class="flex flex-col gap-1">
                  <span class="text-fine font-bold text-secondary-400 dark:text-secondary-300 uppercase tracking-wider">
                    Catatan Kelayakan / Ringkasan
                  </span>
                  <div class="p-3 bg-action-50/50 border border-brand-100/50 rounded-xl text-caption text-action leading-relaxed">
                    {studentBimbingan()?.ringkasan}
                  </div>
                </div>
              </Show>

              <div class="flex flex-col gap-3">
                <span class="text-fine font-bold text-secondary-400 dark:text-secondary-300 uppercase tracking-wider block">
                  Riwayat Sesi Pertemuan
                </span>
                <Show
                  when={studentBimbingan()?.sesi && studentBimbingan()!.sesi.length > 0}
                  fallback={
                    <p class="text-caption text-secondary-400 dark:text-secondary-300 italic">
                      Belum ada sesi bimbingan yang tercatat.
                    </p>
                  }
                >
                  <For each={studentBimbingan()?.sesi}>
                    {(sesi) => {
                      const unreadSesi = () => sesi.isReadByMahasiswa === false;
                      const replyCount = () => sesi.balasan?.length ?? 0;
                      return (
                        <div class="p-4 bg-secondary-50 border border-secondary-100 rounded-xl flex flex-col gap-2 dark:bg-secondary-800 dark:border-secondary-700">
                          <div class="flex flex-col sm:flex-row sm:items-center justify-between border-b pb-1 gap-1">
                            <div class="flex flex-wrap items-center gap-2">
                              <span class="font-bold text-caption text-secondary-700 dark:text-white">
                                Pertemuan Ke-{sesi.pertemuanKe}
                              </span>
                              <Show when={activeDosenPaNama() || sesi.dosenNama || sesi.dosenPaNama}>
                                {(paNama) => (
                                  <span class="text-fine text-secondary-500 dark:text-secondary-400">
                                    • Dosen PA:{' '}
                                    <strong class="text-secondary-700 dark:text-secondary-200 font-semibold">
                                      {paNama()}
                                    </strong>
                                  </span>
                                )}
                              </Show>
                            </div>
                            <span class="text-fine text-secondary-400 dark:text-secondary-300 font-mono">
                              {fmtTanggal(sesi.tanggalBimbingan)}
                            </span>
                          </div>
                          <p class="text-caption text-secondary-600 line-clamp-1 dark:text-secondary-300">
                            {sesi.permasalahan || 'Tanpa topik'}
                          </p>
                          <p class="text-caption text-secondary-500 line-clamp-1 dark:text-secondary-400">
                            {sesi.solusi}
                          </p>
                          <div class="flex items-center justify-between mt-1">
                            <div class="flex items-center gap-2">
                              <Show
                                when={unreadSesi()}
                                fallback={
                                  <span class="text-fine font-semibold text-emerald-600 dark:text-emerald-400">
                                    ✓ Dibaca
                                  </span>
                                }
                              >
                                <span class="text-fine font-semibold text-amber-600 dark:text-amber-400">
                                  • Belum dibaca
                                </span>
                              </Show>
                              <span class="text-fine text-secondary-400 dark:text-secondary-300">
                                💬 {replyCount()} balasan
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setActiveSesiId(sesi.id)}
                              class="px-3 py-1.5 bg-action text-white font-bold rounded-lg text-caption hover:bg-action-dark active:scale-95 transition-all dark:bg-action-dark dark:hover:bg-action"
                            >
                              💬 Detail Sesi &amp; Percakapan
                            </button>
                          </div>
                        </div>
                      );
                    }}
                  </For>
                </Show>
              </div>
            </div>
          </div>
        </Show>

        {/* --- DOSEN & ADMIN VIEW --- */}
        <Show when={auth.hasRole(['dosen', 'admin'])}>
          <div class="grid grid-cols-1 lg:grid-cols-3 gap-6 print:hidden">
            {/* List Mahasiswa */}
            <div class="bg-white rounded-2xl border border-secondary-100 overflow-hidden h-[600px] flex flex-col dark:bg-secondary-900 dark:border-secondary-800">
              <div class="p-3 border-b border-secondary-50 bg-secondary-50/50 flex flex-col gap-2 dark:bg-secondary-800 dark:border-secondary-700">
                <div class="flex items-center justify-between">
                  <h3 class="font-bold text-secondary-800 text-base dark:text-white">
                    {auth.hasRole(['dosen']) ? 'Mahasiswa Bimbingan' : 'Seluruh Bimbingan'}
                  </h3>
                  <span class="text-fine font-bold text-secondary-400 dark:text-secondary-300">
                    {filteredMonitoring().length} Mahasiswa
                  </span>
                </div>
                {/* Search & Filters */}
                <input
                  type="text"
                  placeholder="Cari Nama / NIM..."
                  value={searchFilter()}
                  onInput={(e) => setSearchFilter(e.currentTarget.value)}
                  class="border border-secondary-200 rounded-lg px-2.5 py-1.5 text-caption focus:outline-none focus:border-action text-secondary-900 dark:bg-secondary-800 dark:border-secondary-700 dark:text-white"
                />
                <div class="grid grid-cols-3 gap-1.5">
                  <select
                    value={kategoriFilter()}
                    onChange={(e) => setKategoriFilter(e.currentTarget.value)}
                    class="border border-secondary-200 rounded-lg px-2 py-1 text-fine focus:outline-none focus:border-action text-secondary-800 dark:bg-secondary-800 dark:border-secondary-700 dark:text-white"
                  >
                    <option value="ALL">Semua Kategori</option>
                    <option value="PA">Akademik (PA)</option>
                    <option value="TUGAS_AKHIR">Tugas Akhir</option>
                    <option value="MAGANG">Magang</option>
                  </select>
                  <select
                    value={angkatanFilter()}
                    onChange={(e) => setAngkatanFilter(e.currentTarget.value)}
                    class="border border-secondary-200 rounded-lg px-2 py-1 text-fine focus:outline-none focus:border-action text-secondary-800 dark:bg-secondary-800 dark:border-secondary-700 dark:text-white"
                  >
                    <option value="">Semua Angkatan</option>
                    <option value="2026">2026</option>
                    <option value="2025">2025</option>
                    <option value="2024">2024</option>
                    <option value="2023">2023</option>
                    <option value="2022">2022</option>
                    <option value="2021">2021</option>
                    <option value="2020">2020</option>
                  </select>
                  <select
                    value={prodiFilter() || ''}
                    onChange={(e) => setProdiFilter(e.currentTarget.value ? Number(e.currentTarget.value) : null)}
                    class="border border-secondary-200 rounded-lg px-2 py-1 text-fine focus:outline-none focus:border-action text-secondary-800 dark:bg-secondary-800 dark:border-secondary-700 dark:text-white"
                  >
                    <option value="">Semua Prodi</option>
                    <For each={prodisList()?.data || []}>{(p) => <option value={p.id}>{p.nama}</option>}</For>
                  </select>
                </div>
              </div>
              <div class="flex-1 overflow-y-auto">
                <Show
                  when={filteredMonitoring().length > 0}
                  fallback={
                    <div class="p-8 text-center text-secondary-400 dark:text-secondary-300 text-base">
                      Tidak ada mahasiswa terdaftar.
                    </div>
                  }
                >
                  <div class="divide-y divide-secondary-50">
                    <For each={filteredMonitoring()}>
                      {(item) => (
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => {
                            setSelectedMhsId(item.id);
                            setSelectedMhsNama(item.nama);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedMhsId(item.id);
                              setSelectedMhsNama(item.nama);
                            }
                          }}
                          class={`w-full p-4 text-left flex flex-col gap-2 cursor-pointer transition-all hover:bg-action-50/30 focus:outline-none focus:ring-2 focus:ring-action-focus/30 ${selectedMhsId() === item.id ? 'bg-action-50/60 border-l-4 border-action' : ''}`}
                        >
                          <div class="flex items-center justify-between gap-2">
                            <div class="flex items-center gap-2 min-w-0">
                              <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                                <StudentAvatar foto={item.foto} nama={item.nama} nim={item.nim} size="sm" />
                              </span>
                              <div class="flex flex-col min-w-0">
                                <span class="font-bold text-secondary-800 text-base dark:text-white truncate">
                                  {item.nama}
                                </span>
                                <span class="text-fine text-secondary-400 dark:text-secondary-300 font-mono truncate">
                                  NIM: {item.nim}
                                </span>
                              </div>
                            </div>
                            <span class="shrink-0 px-2 py-0.5 bg-blue-50 text-blue-700 border border-blue-100 rounded text-fine font-bold dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-800">
                              {item.totalSesi || 0}x Bimbingan (Semester Ini)
                            </span>
                          </div>
                          <span class="text-fine text-secondary-400 dark:text-secondary-300 italic">
                            PA: {item.dosenPaNama || 'Belum diplot'}
                          </span>
                        </div>
                      )}
                    </For>
                  </div>
                </Show>
              </div>
            </div>

            {/* Chat & Approval Panel */}
            <div class="lg:col-span-2 flex flex-col gap-6">
              <Show
                when={selectedMhsId()}
                fallback={
                  <div class="bg-white rounded-2xl border border-secondary-100 flex flex-col items-center justify-center text-center p-12 h-[600px] dark:bg-secondary-900 dark:border-secondary-800">
                    <span class="text-5xl mb-4">👈</span>
                    <h3 class="font-bold text-secondary-800 text-lg dark:text-white">Pilih Mahasiswa</h3>
                    <p class="text-secondary-400 dark:text-secondary-300 text-base max-w-xs mt-1">
                      Pilih salah satu mahasiswa dari daftar di sebelah kiri untuk melihat percakapan bimbingan &
                      memberikan kelayakan ujian.
                    </p>
                  </div>
                }
              >
                <div
                  class={`grid gap-6 h-auto lg:h-[600px] transition-all duration-300 ${
                    isRightPanelOpen() ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'
                  }`}
                >
                  {/* Panel Riwayat & Pengelolaan Sesi Bimbingan */}
                  <div class="bg-white rounded-2xl border border-secondary-100 flex flex-col h-[70vh] lg:h-full overflow-hidden dark:bg-secondary-900 dark:border-secondary-800">
                    <div class="p-4 border-b border-secondary-50 bg-secondary-50/50 flex items-center justify-between dark:bg-secondary-800 dark:border-secondary-700">
                      <div class="flex flex-col">
                        <h3 class="font-bold text-secondary-800 text-base dark:text-white">
                          📋 Sesi Bimbingan: {selectedMhsNama()}
                        </h3>
                        <div class="flex flex-wrap items-center gap-2 text-fine text-secondary-400 dark:text-secondary-300">
                          <span>Riwayat asistensi, tugas akhir, skripsi &amp; konsultasi akademik</span>
                          <Show when={activeDosenPaNama()}>
                            {(paNama) => (
                              <span>
                                • Dosen PA:{' '}
                                <strong class="text-secondary-700 dark:text-secondary-200 font-semibold">
                                  {paNama()}
                                </strong>
                              </span>
                            )}
                          </Show>
                        </div>
                      </div>
                      <div class="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleOpenAddSesi}
                          class="px-3 py-1.5 bg-action text-white font-bold rounded-xl text-caption hover:bg-action-dark active:scale-95 transition-all dark:bg-action-dark dark:hover:bg-action"
                        >
                          + Tambah Sesi
                        </button>
                        <button
                          type="button"
                          onClick={toggleRightPanel}
                          class={`px-2.5 py-1.5 border rounded-xl text-caption transition-all flex items-center gap-1.5 font-bold active:scale-95 ${
                            isRightPanelOpen()
                              ? 'bg-white border-secondary-200 text-secondary-700 hover:bg-secondary-50 dark:bg-secondary-900 dark:border-secondary-700 dark:text-secondary-200 dark:hover:bg-secondary-800'
                              : 'bg-action-50 border-brand-200 text-action hover:bg-action-100 dark:bg-brand-900/40 dark:border-brand-800 dark:text-brand-300'
                          }`}
                          title={isRightPanelOpen() ? 'Sembunyikan Panel Resume' : 'Tampilkan Panel Resume'}
                        >
                          <svg
                            class={`w-3.5 h-3.5 transition-transform duration-200 ${isRightPanelOpen() ? '' : 'rotate-180'}`}
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                          >
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
                          </svg>
                          <span class="text-fine">{isRightPanelOpen() ? 'Tutup Resume' : 'Buka Resume'}</span>
                        </button>
                      </div>
                    </div>

                    <div class="flex-1 p-4 overflow-y-auto flex flex-col gap-3 bg-secondary-50/30 dark:bg-secondary-800/50">
                      <Show
                        when={selectedBimbingan()?.sesi && selectedBimbingan()!.sesi.length > 0}
                        fallback={
                          <div class="flex-1 flex flex-col items-center justify-center text-center p-6">
                            <span class="text-4xl mb-2">📝</span>
                            <h4 class="font-bold text-secondary-700 text-base dark:text-white">
                              Belum Ada Sesi Bimbingan
                            </h4>
                            <p class="text-secondary-400 dark:text-secondary-300 text-caption mt-1 max-w-xs">
                              Klik tombol"+ Tambah Sesi" di atas untuk mencatat sesi asistensi/bimbingan mahasiswa.
                            </p>
                          </div>
                        }
                      >
                        <For each={selectedBimbingan()?.sesi}>
                          {(sesi: SesiBimbingan) => {
                            const katObj = (kategoriList()?.data || []).find((k) => k.id === sesi.kategoriId);
                            return (
                              <div class="p-4 bg-white border border-secondary-100 rounded-2xl flex flex-col gap-2 relative dark:bg-secondary-900 dark:border-secondary-800">
                                <div class="flex items-center justify-between border-b border-secondary-100 pb-2 dark:border-secondary-800">
                                  <div class="flex flex-wrap items-center gap-2">
                                    <span class="font-bold text-caption text-action bg-action-50 px-2 py-0.5 rounded-lg dark:bg-brand-900/30 dark:text-brand-300">
                                      Pertemuan Ke-{sesi.pertemuanKe}
                                    </span>
                                    <Show when={katObj}>
                                      {(kat) => (
                                        <span class="px-2 py-0.5 bg-action-50 text-action border border-action-100 rounded-lg text-fine font-bold dark:bg-action-ondark/30 dark:text-action-200 dark:text-action-ondark dark:border-accent-800">
                                          {kat().nama}
                                        </span>
                                      )}
                                    </Show>
                                    <Show when={activeDosenPaNama() || sesi.dosenNama || sesi.dosenPaNama}>
                                      {(paNama) => (
                                        <span class="text-fine text-secondary-500 dark:text-secondary-400">
                                          • Dosen PA:{' '}
                                          <strong class="text-secondary-700 dark:text-secondary-200 font-semibold">
                                            {paNama()}
                                          </strong>
                                        </span>
                                      )}
                                    </Show>
                                  </div>
                                  <div class="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => handleOpenEditSesi(sesi)}
                                      class="text-caption text-action hover:text-action font-bold dark:text-brand-400"
                                    >
                                      ✏️ Edit
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteSesi(sesi.id)}
                                      class="text-caption text-rose-500 hover:text-rose-700 font-bold"
                                    >
                                      🗑️ Hapus
                                    </button>
                                  </div>
                                </div>

                                <div class="flex items-center justify-between text-fine text-secondary-400 dark:text-secondary-300">
                                  <span>📅 {fmtTanggal(sesi.tanggalBimbingan)}</span>
                                  <span
                                    class={`font-bold px-2 py-0.5 rounded text-fine ${sesi.statusBkd ? 'bg-action-100 text-action dark:bg-accent-900/40 dark:text-action-200 dark:text-action-ondark' : 'bg-secondary-100 text-secondary-500'}`}
                                  >
                                    BKD: {sesi.statusBkd ? 'YA' : 'TIDAK'}
                                  </span>
                                </div>

                                <p class="text-caption text-secondary-600 line-clamp-1 dark:text-secondary-300">
                                  {sesi.permasalahan || 'Tanpa topik'}
                                </p>
                                <p class="text-caption text-secondary-500 line-clamp-1 dark:text-secondary-400">
                                  {sesi.solusi}
                                </p>

                                <div class="flex items-center justify-between mt-1">
                                  <div class="flex items-center gap-2">
                                    <Show
                                      when={sesi.isReadByDosen === false}
                                      fallback={
                                        <span class="text-fine font-semibold text-emerald-600 dark:text-emerald-400">
                                          ✓ Dibaca
                                        </span>
                                      }
                                    >
                                      <span class="text-fine font-semibold text-amber-600 dark:text-amber-400">
                                        • Belum dibaca
                                      </span>
                                    </Show>
                                    <span class="text-fine text-secondary-400 dark:text-secondary-300">
                                      💬 {sesi.balasan?.length ?? 0} balasan
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setActiveSesiId(sesi.id)}
                                    class="px-3 py-1.5 bg-action text-white font-bold rounded-lg text-caption hover:bg-action-dark active:scale-95 transition-all dark:bg-action-dark dark:hover:bg-action"
                                  >
                                    💬 Detail Sesi &amp; Percakapan
                                  </button>
                                </div>
                              </div>
                            );
                          }}
                        </For>
                      </Show>
                    </div>
                  </div>

                  {/* Form Approval, Resume Akademik, & Timeline Sesi */}
                  <Show when={isRightPanelOpen()}>
                    <div class="bg-white rounded-2xl border border-secondary-100 p-6 flex flex-col gap-6 h-[70vh] lg:h-full overflow-y-auto dark:bg-secondary-900 dark:border-secondary-800 animate-fadeIn">
                      {/* Resume Akademik */}
                      <div class="flex flex-col gap-3">
                        <div class="flex items-center justify-between border-b pb-2">
                          <h3 class="font-bold text-secondary-800 text-base dark:text-white">📊 Resume Akademik</h3>
                          <button
                            type="button"
                            onClick={toggleRightPanel}
                            class="text-secondary-400 hover:text-secondary-600 dark:hover:text-secondary-200 text-caption px-2 py-0.5 rounded-lg hover:bg-secondary-100 dark:hover:bg-secondary-800 transition-all font-semibold"
                            title="Sembunyikan Panel"
                          >
                            Tutup ✕
                          </button>
                        </div>
                        <div class="grid grid-cols-2 gap-3 text-caption">
                          {/* Card Pelanggaran: Semester Saat Ini & Total Akumulasi (Tiering Badge) */}
                          <div class="col-span-2 p-3.5 bg-rose-50/90 border border-rose-100 rounded-xl flex flex-col gap-2.5 dark:bg-rose-950/20 dark:border-rose-900/40">
                            {/* Header Card */}
                            <div class="flex items-center justify-between border-b border-rose-100/70 pb-2 dark:border-rose-900/40">
                              <span class="text-fine text-rose-700 dark:text-rose-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
                                <span>⚖️</span> Pelanggaran Mahasiswa
                              </span>
                              {(() => {
                                const totalP = akademikSummary()?.poinPelanggaran || 0;
                                const stAkum =
                                  akademikSummary()?.statusAkumulatif || getStatusPelanggaranAkumulatif(totalP);
                                return renderBadgeStatusAkumulatif(stAkum);
                              })()}
                            </div>

                            {/* Dua Dimensi: Semester Saat Ini & Total Akumulasi */}
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-caption">
                              {/* Dimensi 1: Semester Saat Ini */}
                              <div class="p-2.5 bg-white/70 rounded-lg border border-rose-100/60 flex flex-col gap-1 dark:bg-secondary-900/60 dark:border-rose-900/30">
                                <div class="flex items-center justify-between">
                                  <span class="text-fine text-secondary-500 font-semibold dark:text-secondary-400">
                                    Semester Saat Ini
                                  </span>
                                  {(() => {
                                    const pSem = akademikSummary()?.poinSemesterBerjalan || 0;
                                    const stSem =
                                      akademikSummary()?.statusSemesterBerjalan || getStatusPelanggaranSemester(pSem);
                                    return renderBadgeStatusSemester(stSem);
                                  })()}
                                </div>
                                <div class="flex items-baseline gap-1.5">
                                  <span class="text-base font-bold text-rose-700 dark:text-rose-400">
                                    {akademikSummary()?.poinSemesterBerjalan || 0} Poin
                                  </span>
                                  <Show
                                    when={
                                      formatRincianSanksi(
                                        akademikSummary()?.poinSemesterBerjalan,
                                        akademikSummary()?.predikatSemesterBerjalan,
                                      ).predikat !== '-'
                                    }
                                  >
                                    <span class="text-fine font-bold px-1.5 py-0.2 bg-rose-100 text-rose-700 rounded border border-rose-200 dark:bg-rose-900/50 dark:text-rose-300 dark:border-rose-800">
                                      {
                                        formatRincianSanksi(
                                          akademikSummary()?.poinSemesterBerjalan,
                                          akademikSummary()?.predikatSemesterBerjalan,
                                        ).predikat
                                      }
                                    </span>
                                  </Show>
                                </div>
                                <Show
                                  when={
                                    formatRincianSanksi(
                                      akademikSummary()?.poinSemesterBerjalan,
                                      akademikSummary()?.predikatSemesterBerjalan,
                                    ).label
                                  }
                                >
                                  <span class="text-fine text-rose-600 font-medium dark:text-rose-400">
                                    {
                                      formatRincianSanksi(
                                        akademikSummary()?.poinSemesterBerjalan,
                                        akademikSummary()?.predikatSemesterBerjalan,
                                      ).label
                                    }
                                  </span>
                                </Show>
                              </div>

                              {/* Dimensi 2: Total Akumulasi */}
                              <div class="p-2.5 bg-white/70 rounded-lg border border-rose-100/60 flex flex-col gap-1 dark:bg-secondary-900/60 dark:border-rose-900/30">
                                <div class="flex items-center justify-between">
                                  <span class="text-fine text-secondary-500 font-semibold dark:text-secondary-400">
                                    Total Akumulasi
                                  </span>
                                  <Show
                                    when={
                                      formatRincianSanksi(
                                        akademikSummary()?.poinPelanggaran,
                                        akademikSummary()?.pelanggaranPredikat,
                                      ).predikat !== '-'
                                    }
                                  >
                                    <span class="text-fine font-bold px-1.5 py-0.2 bg-rose-100 text-rose-700 rounded border border-rose-200 dark:bg-rose-900/50 dark:text-rose-300 dark:border-rose-800">
                                      {
                                        formatRincianSanksi(
                                          akademikSummary()?.poinPelanggaran,
                                          akademikSummary()?.pelanggaranPredikat,
                                        ).predikat
                                      }
                                    </span>
                                  </Show>
                                </div>
                                <div class="flex items-baseline gap-1.5 flex-wrap">
                                  <span class="text-base font-bold text-rose-700 dark:text-rose-400">
                                    {akademikSummary()?.poinPelanggaran || 0} Poin
                                  </span>
                                  <Show
                                    when={
                                      formatRincianSanksi(
                                        akademikSummary()?.poinPelanggaran,
                                        akademikSummary()?.pelanggaranPredikat,
                                      ).label
                                    }
                                  >
                                    <span class="text-fine font-bold text-rose-600 dark:text-rose-400">
                                      {
                                        formatRincianSanksi(
                                          akademikSummary()?.poinPelanggaran,
                                          akademikSummary()?.pelanggaranPredikat,
                                        ).label
                                      }
                                    </span>
                                  </Show>
                                </div>
                                <span class="text-fine text-rose-500 font-medium dark:text-rose-400/80">
                                  Degradasi Mutu: -
                                  {(
                                    akademikSummary()?.degradasiNilaiSikap ??
                                    formatRincianSanksi(akademikSummary()?.poinPelanggaran).t * 1.0 +
                                      formatRincianSanksi(akademikSummary()?.poinPelanggaran).l * 0.25
                                  ).toFixed(2)}
                                </span>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => setShowPelanggaranDetail(true)}
                              class="self-start px-2.5 py-1 rounded-lg text-fine font-bold text-rose-600 bg-rose-100 hover:bg-rose-200 active:scale-95 transition-all dark:text-rose-300 dark:bg-rose-900/50 dark:hover:bg-rose-900"
                            >
                              Lihat Detail →
                            </button>
                          </div>
                          <div class="p-3 bg-orange-50 border border-orange-100 rounded-xl flex flex-col gap-0.5 dark:border-orange-800">
                            <span class="text-fine text-orange-600 font-bold uppercase">Jam Kompensasi</span>
                            <span class="text-base font-bold text-orange-700">{sisaKompensasiMhs()} Menit</span>
                            <button
                              type="button"
                              onClick={() => setShowKompensasiDetail(true)}
                              class="mt-1 self-start px-2 py-1 rounded-lg text-fine font-bold text-orange-600 bg-orange-100 hover:bg-orange-200 active:scale-95 transition-all dark:text-orange-300 dark:bg-orange-800/60 dark:hover:bg-orange-800"
                            >
                              Lihat Detail →
                            </button>
                          </div>
                          <div class="p-3 bg-action-50 border border-action-100 rounded-xl flex flex-col gap-0.5 dark:border-accent-800">
                            <span class="text-fine text-action font-bold uppercase">IPK Kumulatif</span>
                            <span class="text-base font-bold text-action">
                              {akademikSummary()?.ipk != null ? Number(akademikSummary()?.ipk).toFixed(2) : '0.00'}
                            </span>
                          </div>
                          <div class="p-3 bg-action-50 border border-brand-100 rounded-xl flex flex-col gap-0.5 dark:border-brand-800">
                            <span class="text-fine text-action font-bold uppercase">IPS Sem. Lalu</span>
                            <span class="text-base font-bold text-action">
                              {akademikSummary()?.ipsSemesterLalu != null
                                ? Number(akademikSummary()?.ipsSemesterLalu).toFixed(2)
                                : '0.00'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Ringkasan & Approval */}
                      <form
                        onSubmit={handleUpdateBimbingan}
                        class="flex flex-col gap-4 border-t pt-4 dark:border-secondary-800"
                      >
                        <h3 class="font-bold text-secondary-800 text-base dark:text-white">
                          🔑 Status Kelayakan & Ringkasan
                        </h3>

                        <div class="flex items-center justify-between p-3 bg-secondary-50 rounded-xl border border-secondary-100 dark:bg-secondary-800 dark:border-secondary-800">
                          <div class="flex flex-col">
                            <span class="text-caption font-bold text-secondary-700 dark:text-secondary-300">
                              Setujui Kelayakan Ujian
                            </span>
                            <span class="text-fine text-secondary-400 dark:text-secondary-300">
                              Persetujuan kelayakan UTS & UAS
                            </span>
                          </div>
                          <input
                            type="checkbox"
                            checked={isApprovedStatus()}
                            onChange={(e) => setIsApprovedStatus(e.currentTarget.checked)}
                            class="w-4 h-4 text-action border-secondary-300 rounded focus:ring-action-focus dark:border-secondary-700"
                          />
                        </div>

                        <div class="flex flex-col gap-1.5">
                          <label class="text-caption font-bold text-secondary-700 dark:text-secondary-300">
                            Ringkasan Bimbingan / Masukan Global
                          </label>
                          <textarea
                            rows="2"
                            placeholder="Ringkasan bimbingan untuk satu semester..."
                            value={ringkasanText()}
                            onInput={(e) => setRingkasanText(e.currentTarget.value)}
                            class="border border-secondary-200 rounded-xl p-3 text-caption focus:outline-none focus:border-action text-secondary-950 resize-y min-h-[72px] max-h-[320px] dark:border-secondary-700 dark:bg-secondary-800 dark:text-white"
                          />
                        </div>

                        <button
                          type="submit"
                          class="w-full py-2.5 bg-action text-white font-bold rounded-xl text-caption hover:bg-action-dark transition-all dark:bg-action-dark dark:hover:bg-action"
                        >
                          Update Kelayakan & Ringkasan
                        </button>
                      </form>
                    </div>
                  </Show>
                </div>

                {/* --- MODAL TAMBAH / EDIT SESI BIMBINGAN --- */}
                <Show when={showSesiModal()}>
                  <div class="fixed inset-0 bg-secondary-900/60 backdrop-blur-sm z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto overscroll-contain">
                    <div class="bg-white rounded-2xl w-full max-w-md flex flex-col my-auto max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100vh-2rem)] overflow-hidden dark:bg-secondary-900">
                      <div class="shrink-0 px-6 pt-5 pb-3 border-b border-secondary-100 dark:border-secondary-800">
                        <h3 class="font-bold text-secondary-800 text-base dark:text-white">
                          {editingSesiId() ? 'Edit Sesi Bimbingan' : 'Tambah Sesi Bimbingan'} {selectedMhsNama()}
                        </h3>
                      </div>

                      <form onSubmit={handleSaveSesi} class="flex flex-col min-h-0 flex-1">
                        <div class="flex-1 min-h-0 overflow-y-auto px-6 py-4 flex flex-col gap-4">
                          <div class="flex flex-col gap-1">
                            <label class="text-caption font-bold text-secondary-600">Pertemuan Ke</label>
                            <input
                              type="number"
                              min="1"
                              value={pertemuanKeInput()}
                              onInput={(e) => setPertemuanKeInput(parseInt(e.currentTarget.value) || 1)}
                              class="border border-secondary-200 rounded-xl px-3 py-2 text-caption focus:outline-none focus:border-action text-secondary-950 dark:border-secondary-700"
                              required
                            />
                          </div>

                          <div class="flex flex-col gap-1">
                            <label class="text-caption font-bold text-secondary-600">Tanggal Pertemuan</label>
                            <input
                              type="date"
                              value={tanggalInput()}
                              onChange={(e) => setTanggalInput(e.currentTarget.value)}
                              class="border border-secondary-200 rounded-xl px-3 py-2 text-caption focus:outline-none focus:border-action text-secondary-950 dark:border-secondary-700"
                              required
                            />
                          </div>

                          <div class="flex flex-col gap-1">
                            <div class="flex items-center justify-between">
                              <label class="text-caption font-bold text-secondary-600 dark:text-secondary-300">
                                Jenis / Kategori Bimbingan
                              </label>
                              <Show when={auth.hasRole(['admin', 'super_admin', 'prodi', 'dosen'])}>
                                <button
                                  type="button"
                                  onClick={() => setShowKategoriModal(true)}
                                  class="text-fine font-bold text-action hover:underline dark:text-brand-400"
                                >
                                  + Kelola Kategori
                                </button>
                              </Show>
                            </div>
                            <select
                              value={kategoriInput() || ''}
                              onChange={(e) =>
                                setKategoriInput(e.currentTarget.value ? Number(e.currentTarget.value) : null)
                              }
                              class="border border-secondary-200 rounded-xl px-3 py-2 text-caption focus:outline-none focus:border-action text-secondary-950 dark:bg-secondary-800 dark:border-secondary-700 dark:text-white"
                            >
                              <option value="">-- Pilih Jenis Bimbingan (Opsional) --</option>
                              <For each={kategoriList()?.data || []}>
                                {(kat) => <option value={kat.id}>{kat.nama}</option>}
                              </For>
                            </select>
                          </div>
                          <RichMarkdownEditor
                            label="Topik Bimbingan"
                            rows={2}
                            placeholder="Tulis topik bimbingan akademis/non-akademis..."
                            value={permasalahanInput()}
                            onInput={setPermasalahanInput}
                            onUploadAttachment={handleUploadAttachment}
                            uploadingAttachment={uploadingAttachment()}
                            maxAttachmentMb={maxAttachmentMb()}
                          />

                          <RichMarkdownEditor
                            label="Solusi / Rekomendasi"
                            rows={2}
                            placeholder="Tulis solusi atau tindakan yang direkomendasikan..."
                            value={solusiInput()}
                            onInput={setSolusiInput}
                            onUploadAttachment={handleUploadAttachment}
                            uploadingAttachment={uploadingAttachment()}
                            maxAttachmentMb={maxAttachmentMb()}
                          />

                          <div class="flex items-center justify-between p-3 bg-action-50/50 rounded-xl border border-brand-100/50">
                            <div class="flex flex-col">
                              <span class="text-caption font-bold text-action">Lapor Beban Kerja Dosen (BKD)</span>
                              <span class="text-fine text-action">Sertakan sesi ini ke laporan BKD resmi</span>
                            </div>
                            <input
                              type="checkbox"
                              checked={statusBkdInput()}
                              onChange={(e) => setStatusBkdInput(e.currentTarget.checked)}
                              class="w-4 h-4 text-action border-brand-300 rounded focus:ring-action-focus"
                            />
                          </div>
                        </div>

                        <div class="shrink-0 border-t border-secondary-100 bg-white px-6 py-3 flex justify-end gap-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] dark:border-secondary-800 dark:bg-secondary-900">
                          <button
                            type="button"
                            onClick={() => setShowSesiModal(false)}
                            class="px-4 py-2 border border-secondary-200 text-secondary-600 font-bold rounded-xl text-caption dark:border-secondary-700"
                          >
                            Batal
                          </button>
                          <button
                            type="submit"
                            class="px-4 py-2 min-h-[44px] bg-action text-white font-bold rounded-xl text-caption hover:bg-action-dark active:scale-95 transition-all dark:bg-action-dark dark:hover:bg-action"
                          >
                            Simpan Sesi
                          </button>
                        </div>
                      </form>
                    </div>
                  </div>
                </Show>
              </Show>
            </div>
          </div>
        </Show>
        {/* --- MODAL KELOLA KATEGORI BIMBINGAN --- */}
        <Show when={showKategoriModal()}>
          <div class="fixed inset-0 bg-secondary-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div class="bg-white rounded-2xl w-full max-w-lg p-6 flex flex-col gap-5 dark:bg-secondary-900">
              <div class="flex items-center justify-between border-b pb-3 dark:border-secondary-800">
                <h3 class="font-bold text-secondary-800 text-base dark:text-white">⚙️ Kelola Kategori Bimbingan</h3>
                <button
                  type="button"
                  onClick={() => setShowKategoriModal(false)}
                  class="text-secondary-400 dark:text-secondary-300 hover:text-secondary-600 font-bold text-lg"
                >
                  ✕
                </button>
              </div>

              {/* Form Tambah Kategori Baru */}
              <form
                onSubmit={handleAddKategori}
                class="p-4 bg-secondary-50 border border-secondary-100 rounded-xl flex flex-col gap-3 dark:bg-secondary-800 dark:border-secondary-700"
              >
                <h4 class="font-bold text-caption text-secondary-800 dark:text-white">+ Tambah Kategori Baru</h4>
                <div class="flex flex-col gap-1">
                  <label class="text-fine font-semibold text-secondary-600 dark:text-secondary-300">
                    Nama Kategori
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: Skripsi, Tugas Akhir, PKL..."
                    value={newKatNama()}
                    onInput={(e) => setNewKatNama(e.currentTarget.value)}
                    class="border border-secondary-200 rounded-lg px-3 py-1.5 text-caption focus:outline-none focus:border-action text-secondary-950 dark:bg-secondary-900 dark:border-secondary-700 dark:text-white"
                    required
                  />
                </div>
                <div class="flex flex-col gap-1">
                  <label class="text-fine font-semibold text-secondary-600 dark:text-secondary-300">
                    Deskripsi (Opsional)
                  </label>
                  <input
                    type="text"
                    placeholder="Penjelasan singkat kategori..."
                    value={newKatDeskripsi()}
                    onInput={(e) => setNewKatDeskripsi(e.currentTarget.value)}
                    class="border border-secondary-200 rounded-lg px-3 py-1.5 text-caption focus:outline-none focus:border-action text-secondary-950 dark:bg-secondary-900 dark:border-secondary-700 dark:text-white"
                  />
                </div>
                <button
                  type="submit"
                  class="self-end px-3.5 py-1.5 bg-action text-white font-bold rounded-lg text-caption hover:bg-action-dark dark:bg-action-dark dark:hover:bg-action"
                >
                  Simpan Kategori
                </button>
              </form>

              {/* Daftar Kategori Saat Ini */}
              <div class="flex flex-col gap-2">
                <h4 class="font-bold text-caption text-secondary-700 dark:text-white">Daftar Kategori Aktif</h4>
                <div class="max-h-48 overflow-y-auto divide-y divide-secondary-100 border rounded-xl dark:border-secondary-800 dark:divide-secondary-800">
                  <For each={kategoriList()?.data || []}>
                    {(kat) => (
                      <div class="p-3 flex items-center justify-between bg-white dark:bg-secondary-900">
                        <div class="flex flex-col">
                          <span class="font-bold text-caption text-secondary-800 dark:text-white">{kat.nama}</span>
                          <Show when={kat.deskripsi}>
                            <span class="text-fine text-secondary-400 dark:text-secondary-300">{kat.deskripsi}</span>
                          </Show>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteKategori(kat.id)}
                          class="text-rose-500 hover:text-rose-700 text-caption font-bold px-2 py-1 rounded hover:bg-rose-50 dark:hover:bg-rose-950/30"
                        >
                          Nonaktifkan
                        </button>
                      </div>
                    )}
                  </For>
                </div>
              </div>
            </div>
          </div>
        </Show>

        {/* --- MODAL DETAIL PELANGGARAN --- */}
        <Show when={showPelanggaranDetail()}>
          <div class="fixed inset-0 bg-secondary-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div class="bg-white rounded-2xl w-full max-w-3xl p-6 flex flex-col gap-5 dark:bg-secondary-900">
              <div class="flex items-center justify-between border-b pb-3 dark:border-secondary-800">
                <h3 class="font-bold text-secondary-800 text-base dark:text-white">🔴 Detail Pelanggaran</h3>
                <button
                  type="button"
                  onClick={() => setShowPelanggaranDetail(false)}
                  class="text-secondary-400 hover:text-secondary-600 font-bold text-lg dark:text-secondary-200"
                >
                  ✕
                </button>
              </div>

              <Show
                when={pelanggaranDetail()}
                fallback={
                  <div class="text-center text-secondary-400 dark:text-secondary-300 text-base py-10">
                    {pelanggaranDetail.loading ? 'Memuat data pelanggaran...' : 'Tidak ada data pelanggaran.'}
                  </div>
                }
              >
                {(detail: () => PelanggaranRekap) => (
                  <div class="flex flex-col gap-4">
                    <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 text-caption">
                      <div class="p-3 bg-rose-50 border border-rose-100 rounded-xl flex flex-col gap-0.5 dark:bg-rose-950/20 dark:border-rose-900/40">
                        <span class="text-fine text-rose-600 font-bold uppercase">Total Poin</span>
                        <span class="text-base font-bold text-rose-700 dark:text-rose-400">{detail().totalPoin}</span>
                      </div>
                      <div class="p-3 bg-rose-50 border border-rose-100 rounded-xl flex flex-col gap-0.5 dark:bg-rose-950/20 dark:border-rose-900/40">
                        <span class="text-fine text-rose-600 font-bold uppercase">Predikat</span>
                        <span class="text-base font-bold text-rose-700 dark:text-rose-400">
                          {formatRincianSanksi(detail().totalPoin, detail().predikat).predikat}
                        </span>
                        <Show when={formatRincianSanksi(detail().totalPoin, detail().predikat).label}>
                          <span class="text-fine text-rose-500 font-medium dark:text-rose-400/80">
                            {formatRincianSanksi(detail().totalPoin, detail().predikat).label}
                          </span>
                        </Show>
                      </div>
                      <div class="p-3 bg-rose-50 border border-rose-100 rounded-xl flex flex-col gap-0.5 dark:bg-rose-950/20 dark:border-rose-900/40">
                        <span class="text-fine text-rose-600 font-bold uppercase">Jumlah</span>
                        <span class="text-base font-bold text-rose-700 dark:text-rose-400">
                          {detail().pelanggaranList.length} Pelanggaran
                        </span>
                      </div>
                      <div class="p-3 bg-rose-50 border border-rose-100 rounded-xl flex flex-col gap-1 justify-center items-start dark:bg-rose-950/20 dark:border-rose-900/40">
                        <span class="text-fine text-rose-600 font-bold uppercase">Status Akumulatif</span>
                        {(() => {
                          const st = detail().statusAkumulatif || getStatusPelanggaranAkumulatif(detail().totalPoin);
                          return renderBadgeStatusAkumulatif(st);
                        })()}
                      </div>
                    </div>

                    <div class="max-h-80 overflow-y-auto rounded-xl border border-secondary-100 dark:border-secondary-800">
                      <table class="w-full text-left text-caption">
                        <thead>
                          <tr class="border-b border-secondary-100 bg-secondary-50/60 text-secondary-500 dark:border-secondary-800 dark:bg-secondary-800 uppercase text-fine font-bold">
                            <th class="py-2.5 px-3">Tanggal</th>
                            <th class="py-2.5 px-3">Jenis / Pasal</th>
                            <th class="py-2.5 px-3">Poin</th>
                            <th class="py-2.5 px-3">Pelapor</th>
                            <th class="py-2.5 px-3">Keterangan</th>
                          </tr>
                        </thead>
                        <tbody class="divide-y divide-secondary-50 dark:divide-secondary-800">
                          <For each={detail().pelanggaranList}>
                            {(item) => (
                              <tr class="hover:bg-secondary-50/50 dark:hover:bg-secondary-800/40">
                                <td class="py-2.5 px-3 whitespace-nowrap">{fmtTanggal(item.tanggal)}</td>
                                <td class="py-2.5 px-3 text-secondary-700 dark:text-secondary-200">
                                  {item.jenisPelanggaran || item.nomorPasal || '-'}
                                </td>
                                <td class="py-2.5 px-3 font-bold text-rose-600 dark:text-rose-400">
                                  {item.bobotPoin ?? '-'}
                                </td>
                                <td class="py-2.5 px-3">{item.pelapor || '-'}</td>
                                <td class="py-2.5 px-3 max-w-[220px]" title={stripMarkdown(item.keterangan)}>
                                  <MarkdownViewer content={item.keterangan || '-'} class="text-caption line-clamp-3" />
                                </td>
                              </tr>
                            )}
                          </For>
                          <Show when={detail().pelanggaranList.length === 0}>
                            <tr>
                              <td colspan="5" class="py-8 text-center text-secondary-400 dark:text-secondary-300">
                                Tidak ada riwayat pelanggaran.
                              </td>
                            </tr>
                          </Show>
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </Show>

              <div class="flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowPelanggaranDetail(false)}
                  class="px-4 py-2 border border-secondary-200 text-secondary-600 font-bold rounded-xl text-caption active:scale-95 transition-all dark:border-secondary-700"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </Show>

        {/* --- MODAL DETAIL KOMPENSASI --- */}
        <Show when={showKompensasiDetail()}>
          <div class="fixed inset-0 bg-secondary-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div class="bg-white rounded-2xl w-full max-w-3xl p-6 flex flex-col gap-5 dark:bg-secondary-900">
              <div class="flex items-center justify-between border-b pb-3 dark:border-secondary-800">
                <h3 class="font-bold text-secondary-800 text-base dark:text-white">🟠 Detail Kompensasi</h3>
                <button
                  type="button"
                  onClick={() => setShowKompensasiDetail(false)}
                  class="text-secondary-400 hover:text-secondary-600 font-bold text-lg dark:text-secondary-200"
                >
                  ✕
                </button>
              </div>

              <Show
                when={kompensasiDetail()}
                fallback={
                  <div class="text-center text-secondary-400 dark:text-secondary-300 text-base py-10">
                    {kompensasiDetail.loading ? 'Memuat data kompensasi...' : 'Tidak ada data kompensasi.'}
                  </div>
                }
              >
                {(detail: () => KompensasiDetailResponse) => (
                  <div class="flex flex-col gap-4">
                    <div class="grid grid-cols-3 gap-3 text-caption">
                      <div class="p-3 bg-orange-50 border border-orange-100 rounded-xl flex flex-col gap-0.5 dark:border-orange-800">
                        <span class="text-fine text-orange-600 font-bold uppercase">Total Kompensasi</span>
                        <span class="text-base font-bold text-orange-700">
                          {detail().summary.totalKompensasi} Menit
                        </span>
                      </div>
                      <div class="p-3 bg-orange-50 border border-orange-100 rounded-xl flex flex-col gap-0.5 dark:border-orange-800">
                        <span class="text-fine text-orange-600 font-bold uppercase">Sudah Dibayar</span>
                        <span class="text-base font-bold text-orange-700">{detail().summary.totalDibayar} Menit</span>
                      </div>
                      <div class="p-3 bg-orange-50 border border-orange-100 rounded-xl flex flex-col gap-0.5 dark:border-orange-800">
                        <span class="text-fine text-orange-600 font-bold uppercase">Sisa</span>
                        <span class="text-base font-bold text-orange-700">{detail().summary.sisaKompensasi} Menit</span>
                      </div>
                    </div>

                    <div>
                      <h4 class="font-bold text-caption text-secondary-700 mb-2 dark:text-white">Riwayat Kompensasi</h4>
                      <div class="max-h-56 overflow-y-auto rounded-xl border border-secondary-100 dark:border-secondary-800">
                        <table class="w-full text-left text-caption">
                          <thead>
                            <tr class="border-b border-secondary-100 bg-secondary-50/60 text-secondary-500 dark:border-secondary-800 dark:bg-secondary-800 uppercase text-fine font-bold">
                              <th class="py-2.5 px-3">Tanggal</th>
                              <th class="py-2.5 px-3">Sumber</th>
                              <th class="py-2.5 px-3">Status</th>
                              <th class="py-2.5 px-3">Durasi</th>
                              <th class="py-2.5 px-3">Poin</th>
                            </tr>
                          </thead>
                          <tbody class="divide-y divide-secondary-50 dark:divide-secondary-800">
                            <For each={detail().historyKompensasi}>
                              {(item) => (
                                <tr class="hover:bg-secondary-50/50 dark:hover:bg-secondary-800/40">
                                  <td class="py-2.5 px-3 whitespace-nowrap">{fmtTanggal(item.bapTanggal)}</td>
                                  <td class="py-2.5 px-3 capitalize">{item.sumber}</td>
                                  <td class="py-2.5 px-3 capitalize">{item.verifiedStatus || item.status}</td>
                                  <td class="py-2.5 px-3">{item.durasiMangkir} mnt</td>
                                  <td class="py-2.5 px-3 font-bold text-orange-600 dark:text-orange-400">
                                    {item.poinKompensasi}
                                  </td>
                                </tr>
                              )}
                            </For>
                            <Show when={detail().historyKompensasi.length === 0}>
                              <tr>
                                <td colspan="5" class="py-8 text-center text-secondary-400 dark:text-secondary-300">
                                  Tidak ada riwayat kompensasi.
                                </td>
                              </tr>
                            </Show>
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div>
                      <h4 class="font-bold text-caption text-secondary-700 mb-2 dark:text-white">Riwayat Pembayaran</h4>
                      <div class="max-h-40 overflow-y-auto rounded-xl border border-secondary-100 dark:border-secondary-800">
                        <table class="w-full text-left text-caption">
                          <thead>
                            <tr class="border-b border-secondary-100 bg-secondary-50/60 text-secondary-500 dark:border-secondary-800 dark:bg-secondary-800 uppercase text-fine font-bold">
                              <th class="py-2.5 px-3">Tanggal</th>
                              <th class="py-2.5 px-3">Menit</th>
                              <th class="py-2.5 px-3">Keterangan</th>
                            </tr>
                          </thead>
                          <tbody class="divide-y divide-secondary-50 dark:divide-secondary-800">
                            <For each={detail().payments}>
                              {(item) => (
                                <tr class="hover:bg-secondary-50/50 dark:hover:bg-secondary-800/40">
                                  <td class="py-2.5 px-3 whitespace-nowrap">{fmtTanggal(item.tanggal)}</td>
                                  <td class="py-2.5 px-3 font-bold text-emerald-600 dark:text-emerald-400">
                                    {item.jumlahMenit} mnt
                                  </td>
                                  <td class="py-2.5 px-3">{item.keterangan || '-'}</td>
                                </tr>
                              )}
                            </For>
                            <Show when={detail().payments.length === 0}>
                              <tr>
                                <td colspan="3" class="py-6 text-center text-secondary-400 dark:text-secondary-300">
                                  Belum ada pembayaran kompensasi.
                                </td>
                              </tr>
                            </Show>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}
              </Show>

              <div class="flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowKompensasiDetail(false)}
                  class="px-4 py-2 border border-secondary-200 text-secondary-600 font-bold rounded-xl text-caption active:scale-95 transition-all dark:border-secondary-700"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </Show>
      </div>

      <SesiDetailModal
        open={activeSesiId() !== null}
        sesi={activeSesi()}
        dosenPaNama={activeDosenPaNama()}
        viewer={auth.hasRole(['mahasiswa']) ? 'mahasiswa' : 'staff'}
        draft={activeSesiDraft()}
        sending={activeSesiSending()}
        marking={activeSesiMarking()}
        attachments={activeBimbinganAttachments()}
        uploadingAttachment={uploadingAttachment()}
        maxAttachmentMb={maxAttachmentMb()}
        onUploadAttachment={handleUploadAttachment}
        onDraft={(v) => {
          const id = activeSesiId();
          if (id !== null) setBalasanDrafts((prev) => ({ ...prev, [id]: v }));
        }}
        onSend={() => {
          const id = activeSesiId();
          if (id === null) return;
          handleSendBalasan(id, auth.hasRole(['mahasiswa']) ? refetchStudentBimb : refetchSelectedBimb);
        }}
        onMarkRead={() => {
          const id = activeSesiId();
          if (id === null) return;
          handleMarkSesiRead(id, auth.hasRole(['mahasiswa']) ? refetchStudentBimb : refetchSelectedBimb);
        }}
        onClose={() => setActiveSesiId(null)}
      />
    </MainLayout>
  );
}
