import { useNavigate, useParams } from '@solidjs/router';
import { createResource, createSignal, For, Show } from 'solid-js';
import AdmisiStageTimeline from '../components/admisi/AdmisiStageTimeline';
import TimelineStatus from '../components/admisi/TimelineStatus';
import { MainLayout } from '../components/MainLayout';
import { Button } from '../components/ui/Button';
import { useToast } from '../contexts/ToastContext';
import { admisiController } from '../controllers/admisiController';

const statusColors: Record<string, string> = {
  draft: 'bg-gray-100 text-gray-700',
  awaiting_payment: 'bg-yellow-100 text-yellow-700',
  submitted: 'bg-blue-100 text-blue-700',
  documents_verified: 'bg-teal-100 text-teal-700',
  documents_rejected: 'bg-red-100 text-red-700',
  returned: 'bg-amber-100 text-amber-700',
  exam_scheduled: 'bg-purple-100 text-purple-700',
  exam_completed: 'bg-indigo-100 text-indigo-700',
  passed: 'bg-green-100 text-green-700',
  failed: 'bg-red-100 text-red-700',
  re_registration: 'bg-yellow-100 text-yellow-700',
  nim_issued: 'bg-green-100 text-green-700',
};

const statusLabels: Record<string, string> = {
  draft: 'Draft',
  awaiting_payment: 'Menunggu Pembayaran',
  submitted: 'Terkirim',
  documents_verified: 'Dokumen Terverifikasi',
  documents_rejected: 'Dokumen Ditolak',
  returned: 'Dikembalikan',
  exam_scheduled: 'Jadwal Ujian',
  exam_completed: 'Ujian Selesai',
  passed: 'Lulus',
  failed: 'Tidak Lulus',
  re_registration: 'Daftar Ulang',
  nim_issued: 'NIM Diterbitkan',
};

export default function AdmisiDetail() {
  const params = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [submitting, setSubmitting] = createSignal(false);
  const [showTransferModal, setShowTransferModal] = createSignal(false);
  const [transferType, setTransferType] = createSignal<'PINDAH_PRODI' | 'PINDAH_JALUR' | 'PINDAH_KEDUANYA'>(
    'PINDAH_PRODI',
  );
  const [transferReason, setTransferReason] = createSignal('');
  const [transferProdiPilihan, setTransferProdiPilihan] = createSignal<number[]>([]);
  const [submittingTransfer, setSubmittingTransfer] = createSignal(false);

  const [app] = createResource(
    () => Number(params.id),
    (id) => admisiController.getApplicationDetail(id).then((r) => r.data),
  );

  const [timeline, { refetch: refetchTimeline }] = createResource(
    () => Number(params.id),
    (id) =>
      admisiController
        .getTimeline(id)
        .then((r) => r.data)
        .catch(() => []),
  );

  const [sessions] = createResource(() =>
    admisiController
      .getActiveSessions()
      .then((r) => r.data)
      .catch(() => []),
  );
  const [targetSessionId, setTargetSessionId] = createSignal<number | undefined>(undefined);
  const [sessionProdis] = createResource(
    () => targetSessionId() || app()?.sessionId,
    (sid) =>
      sid
        ? admisiController
            .getSessionProdis(sid)
            .then((r) => r.data)
            .catch(() => [])
        : [],
  );

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      await admisiController.submitApplication(Number(params.id));
      toast.showToast('Pendaftaran berhasil dikirim!', 'success');
      window.location.reload();
    } catch (err: unknown) {
      toast.showToast((err as Error).message || 'Gagal mengirim', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransferSubmit = async (e: Event) => {
    e.preventDefault();
    if (!transferReason()) {
      toast.showToast('Alasan permohonan harus diisi', 'error');
      return;
    }
    setSubmittingTransfer(true);
    try {
      await admisiController.submitTransferRequest(Number(params.id), {
        tipe: transferType(),
        targetSessionId: transferType() !== 'PINDAH_PRODI' ? targetSessionId() : undefined,
        targetProdiIds: transferProdiPilihan().length > 0 ? transferProdiPilihan() : undefined,
        alasan: transferReason(),
      });
      toast.showToast('Permohonan pindah berhasil diajukan ke admin', 'success');
      setShowTransferModal(false);
      setTransferReason('');
      setTransferProdiPilihan([]);
    } catch (err: unknown) {
      toast.showToast((err as Error).message || 'Gagal mengajukan permohonan pindah', 'error');
    } finally {
      setSubmittingTransfer(false);
    }
  };

  return (
    <MainLayout>
      <div class="p-4 md:p-6 max-w-4xl mx-auto">
        <button onClick={() => navigate('/admisi/dashboard')} class="text-sm text-action hover:text-action mb-4">
          ← Kembali ke Dashboard
        </button>

        <Show when={app.loading}>
          <div class="text-center py-8 text-secondary-400">Memuat data...</div>
        </Show>

        <Show when={app()}>
          <div class="flex items-center justify-between mb-4">
            <div>
              <div class="flex items-center gap-2 flex-wrap">
                <h1 class="text-2xl font-bold">Detail Pendaftaran</h1>
                <Show when={app()?.session?.periodeNama || app()?.session?.periodeId}>
                  <span class="text-xs px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 font-medium">
                    🎓 {app()?.session?.periodeNama || app()?.session?.periodeId}
                  </span>
                </Show>
              </div>
              <p class="text-sm text-secondary-500 font-mono">{app()?.noPendaftar}</p>
            </div>
            <span class={`px-3 py-1 rounded-full text-xs font-semibold ${statusColors[app()?.status ?? ''] || ''}`}>
              {statusLabels[app()?.status ?? ''] || app()?.status}
            </span>
          </div>

          {/* Info Section */}
          <div class="grid md:grid-cols-2 gap-4 mb-6">
            <div class="bg-white dark:bg-secondary-800/40 border border-secondary-200 dark:border-secondary-700 rounded-xl p-5">
              <h2 class="font-semibold mb-3">Informasi Pribadi</h2>
              <Show when={app()?.namaLengkap}>
                <div class="text-sm mb-1">
                  <span class="text-secondary-400">Nama:</span> {app()?.namaLengkap}
                </div>
              </Show>
              <Show when={app()?.nik}>
                <div class="text-sm mb-1">
                  <span class="text-secondary-400">NIK:</span> {app()?.nik}
                </div>
              </Show>
              <Show when={app()?.tanggalLahir}>
                <div class="text-sm mb-1">
                  <span class="text-secondary-400">Tgl Lahir:</span>{' '}
                  {new Date(app()?.tanggalLahir!).toLocaleDateString('id-ID')}
                </div>
              </Show>
              <Show when={app()?.jenisKelamin}>
                <div class="text-sm mb-1">
                  <span class="text-secondary-400">JK:</span> {app()?.jenisKelamin === 'L' ? 'Laki-laki' : 'Perempuan'}
                </div>
              </Show>
              <Show when={app()?.asalSekolah}>
                <div class="text-sm mb-1">
                  <span class="text-secondary-400">Asal Sekolah:</span> {app()?.asalSekolah}
                </div>
              </Show>
            </div>

            <div class="bg-white dark:bg-secondary-800/40 border border-secondary-200 dark:border-secondary-700 rounded-xl p-5">
              <h2 class="font-semibold mb-3">Pilihan Prodi</h2>
              <div class="text-sm mb-1">
                <span class="text-secondary-400">Pilihan 1:</span>
                {app()?.prodiPilihan1Data?.nama
                  ? `${app()!.prodiPilihan1Data!.nama} (${app()!.prodiPilihan1Data!.jenjang || '-'})`
                  : `Prodi #${app()?.prodiPilihan1}`}
              </div>
              <Show when={app()?.prodiPilihan2}>
                <div class="text-sm mb-1">
                  <span class="text-secondary-400">Pilihan 2:</span>
                  {app()?.prodiPilihan2Data?.nama
                    ? `${app()!.prodiPilihan2Data!.nama} (${app()!.prodiPilihan2Data!.jenjang || '-'})`
                    : `Prodi #${app()?.prodiPilihan2}`}
                </div>
              </Show>
              <Show when={app()?.finalScore}>
                <div class="text-sm mt-2">
                  <span class="text-secondary-400">Nilai Akhir:</span> {app()?.finalScore}
                </div>
              </Show>
            </div>
          </div>

          {/* Dokumen Section */}
          <div class="bg-white dark:bg-secondary-800/40 border border-secondary-200 dark:border-secondary-700 rounded-xl p-5 mb-6">
            <div class="flex items-center justify-between mb-3">
              <h2 class="font-semibold">Dokumen</h2>
              <Show
                when={
                  app()?.status === 'draft' || app()?.status === 'documents_rejected' || app()?.status === 'returned'
                }
              >
                <Button onClick={() => navigate(`/admisi/pendaftaran/${params.id}/dokumen`)} size="sm">
                  Kelola Dokumen
                </Button>
              </Show>
            </div>
            <Show when={app()?.documents?.length === 0}>
              <p class="text-sm text-secondary-400">Belum ada dokumen diupload.</p>
            </Show>
            <For each={app()?.documents || []}>
              {(doc: {
                id: number;
                fileLink?: string;
                filePath?: string;
                originalName?: string;
                isVerified: boolean;
                rejectionNote?: string;
              }) => (
                <div class="flex items-center justify-between py-2 border-b border-secondary-100 dark:border-secondary-700 last:border-0">
                  <div class="flex items-center gap-3 min-w-0">
                    {doc.fileLink ? (
                      <a
                        href={doc.fileLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        class="text-sm text-action hover:underline truncate"
                      >
                        🔗 {doc.originalName || 'Link Google Drive'}
                      </a>
                    ) : doc.filePath ? (
                      <a
                        href={`${import.meta.env.VITE_API_URL || 'http://localhost:3000'}/admisi/documents/${doc.id}/file`}
                        target="_blank"
                        rel="noopener noreferrer"
                        class="text-sm text-action hover:underline truncate"
                      >
                        📄 {doc.originalName || 'Lihat File'}
                      </a>
                    ) : (
                      <span class="text-sm">{doc.originalName || 'Dokumen'}</span>
                    )}
                    <span
                      class={`text-xs px-2 py-0.5 rounded-full ${doc.isVerified ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}`}
                    >
                      {doc.isVerified ? 'Terverifikasi' : 'Menunggu'}
                    </span>
                  </div>
                  <Show when={doc.rejectionNote}>
                    <span class="text-xs text-red-500 ml-2">{doc.rejectionNote}</span>
                  </Show>
                </div>
              )}
            </For>
          </div>

          {/* Info UKT & Catatan Admin */}
          <Show when={app()?.uktKategori || app()?.catatanAdmin || app()?.catatanUkt}>
            <div class="bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/50 rounded-xl p-5 mb-6">
              <h2 class="font-semibold text-blue-900 dark:text-blue-300 mb-2 flex items-center gap-2">
                <span>📋</span> Penetapan UKT & Catatan Verifikator
              </h2>
              <div class="grid md:grid-cols-2 gap-4 text-sm mt-3">
                <Show when={app()?.uktKategori}>
                  <div>
                    <span class="text-secondary-500">Kategori UKT:</span>
                    <span class="ml-2 font-bold text-blue-700 dark:text-blue-400 uppercase">{app()?.uktKategori}</span>
                  </div>
                </Show>
                <Show when={app()?.uktNominal}>
                  <div>
                    <span class="text-secondary-500">Nominal UKT:</span>
                    <span class="ml-2 font-bold text-ink dark:text-white">
                      Rp {Number(app()?.uktNominal).toLocaleString('id-ID')}
                    </span>
                  </div>
                </Show>
              </div>
              <Show when={app()?.catatanUkt}>
                <p class="text-xs text-secondary-600 dark:text-secondary-400 mt-2">
                  <strong>Catatan UKT:</strong> {app()?.catatanUkt}
                </p>
              </Show>
              <Show when={app()?.catatanAdmin}>
                <p class="text-xs text-amber-700 dark:text-amber-400 mt-2 bg-amber-50 dark:bg-amber-950/40 p-2.5 rounded-lg border border-amber-200 dark:border-amber-800">
                  <strong>Catatan Verifikator Administrasi:</strong> {app()?.catatanAdmin}
                </p>
              </Show>
            </div>
          </Show>

          {/* Dynamic Selection Stages Timeline */}
          <div class="mb-6">
            <AdmisiStageTimeline timeline={timeline() || []} loading={timeline.loading} />
          </div>

          {/* Timeline Visual (Legacy Status Stepper) */}
          <TimelineStatus
            status={app()?.status || 'draft'}
            session={{
              tanggalMulai: app()?.session?.tanggalMulai,
              tanggalTutup: app()?.session?.tanggalTutup,
              tanggalVerif: app()?.session?.tanggalVerif,
              tanggalUjian: app()?.session?.tanggalUjian,
              tanggalPengumuman: app()?.session?.tanggalPengumuman,
            }}
          />

          {/* Actions */}
          <Show when={app()?.status === 'draft'}>
            <div class="flex gap-3">
              <Button onClick={() => navigate(`/admisi/pendaftaran/${params.id}/edit`)} variant="secondary">
                Edit Biodata
              </Button>
              <Show when={app()?.isFree}>
                <Button onClick={() => navigate(`/admisi/pendaftaran/${params.id}/dokumen`)} variant="secondary">
                  Kelola Dokumen
                </Button>
                <Button onClick={handleSubmit} disabled={submitting()}>
                  {submitting() ? 'Mengirim...' : 'Submit Pendaftaran'}
                </Button>
              </Show>
              <Show when={!app()?.isFree}>
                <Button onClick={() => navigate(`/admisi/pembayaran/${params.id}`)}>Bayar Sekarang →</Button>
              </Show>
            </div>
          </Show>

          <Show when={app()?.status === 'awaiting_payment'}>
            <div class="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl p-4">
              <p class="text-sm font-semibold text-amber-700 dark:text-amber-400">⏳ Menunggu Pembayaran</p>
              <p class="text-xs text-amber-600 dark:text-amber-300 mt-1">
                Lakukan pembayaran melalui VA yang telah digenerate.
              </p>
              <Button onClick={() => navigate(`/admisi/pembayaran/${params.id}`)} variant="secondary" class="mt-2">
                Cek Status Pembayaran
              </Button>
            </div>
          </Show>

          <Show
            when={
              app()?.status === 'submitted' || app()?.status === 'documents_rejected' || app()?.status === 'returned'
            }
          >
            <div class="flex gap-3">
              <Button onClick={() => navigate(`/admisi/pendaftaran/${params.id}/edit`)} variant="secondary">
                Edit Biodata
              </Button>
              <Button onClick={() => navigate(`/admisi/pendaftaran/${params.id}/dokumen`)} variant="secondary">
                Kelola Dokumen
              </Button>
              <Show when={app()?.status === 'submitted' || app()?.status === 'returned'}>
                <Button onClick={handleSubmit} disabled={submitting()}>
                  {submitting() ? 'Mengirim...' : 'Submit Pendaftaran'}
                </Button>
              </Show>
            </div>
          </Show>

          <Show when={app()?.status === 'passed'}>
            <div class="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-xl p-5">
              <h2 class="font-semibold text-green-700 dark:text-green-400 mb-2">Selamat! Anda Lulus</h2>
              <p class="text-sm mb-3">Silakan lanjutkan ke tahap daftar ulang.</p>
              <Button onClick={() => navigate(`/admisi/pendaftaran/${params.id}/daftar-ulang`)}>
                Lanjut Daftar Ulang
              </Button>
            </div>
          </Show>

          <Show when={app()?.status === 'nim_issued' && app()?.nimDiterbitkan}>
            <div class="bg-action-50 dark:bg-action/20 border border-brand-200 dark:border-brand-800 rounded-xl p-5 text-center">
              <div class="text-3xl mb-2">🎉</div>
              <h2 class="font-semibold text-brand-700 dark:text-brand-400 mb-1">NIM Telah Diterbitkan</h2>
              <p class="text-lg font-bold font-mono">{app()?.nimDiterbitkan}</p>
              <p class="text-xs text-secondary-400 mt-1">Anda resmi menjadi mahasiswa Politeknik Sorowako</p>
            </div>
          </Show>
          {/* Tombol Ajukan Pindah Prodi / Pindah Jalur */}
          <div class="mt-6 pt-4 border-t border-secondary-200/60 dark:border-secondary-700/60 flex items-center justify-between">
            <div>
              <p class="text-xs text-secondary-500">
                Memerlukan penyesuaian program studi pilihan atau perubahan jalur pendaftaran?
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setShowTransferModal(true)} class="rounded-full">
              🔄 Permohonan Pindah Prodi / Jalur
            </Button>
          </div>

          {/* Modal Permohonan Pindah */}
          <Show when={showTransferModal()}>
            <div class="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
              <div class="bg-white dark:bg-secondary-800 border border-secondary-200 dark:border-secondary-700 rounded-2xl max-w-md w-full p-6 shadow-xl">
                <div class="flex items-center justify-between mb-4">
                  <h3 class="text-base font-bold text-ink dark:text-white">Permohonan Mutasi / Pindah</h3>
                  <button
                    onClick={() => setShowTransferModal(false)}
                    class="text-secondary-400 hover:text-secondary-600 text-lg leading-none"
                  >
                    ✕
                  </button>
                </div>

                <form onSubmit={handleTransferSubmit} class="space-y-4">
                  <div>
                    <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                      Jenis Permohonan
                    </label>
                    <select
                      value={transferType()}
                      onChange={(e) =>
                        setTransferType(e.currentTarget.value as 'PINDAH_PRODI' | 'PINDAH_JALUR' | 'PINDAH_KEDUANYA')
                      }
                      class="w-full text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2.5"
                    >
                      <option value="PINDAH_PRODI">Pindah Pilihan Program Studi</option>
                      <option value="PINDAH_JALUR">Pindah Jalur Pendaftaran (Sesi Admisi)</option>
                      <option value="PINDAH_KEDUANYA">Pindah Jalur & Pilihan Program Studi</option>
                    </select>
                  </div>

                  <Show when={transferType() !== 'PINDAH_PRODI'}>
                    <div>
                      <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                        Pilih Sesi / Jalur Tujuan
                      </label>
                      <select
                        value={targetSessionId() || ''}
                        onChange={(e) => setTargetSessionId(Number(e.currentTarget.value) || undefined)}
                        class="w-full text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2.5"
                        required
                      >
                        <option value="">-- Pilih Sesi Admisi Baru --</option>
                        <For each={sessions() || []}>
                          {(s) => (
                            <option value={s.id} disabled={s.id === app()?.sessionId}>
                              {s.nama} ({s.tahun}) {s.id === app()?.sessionId ? '- (Sesi Saat Ini)' : ''}
                            </option>
                          )}
                        </For>
                      </select>
                    </div>
                  </Show>

                  <div>
                    <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                      Pilihan Program Studi Baru
                    </label>
                    <select
                      onChange={(e) => {
                        const val = Number(e.currentTarget.value);
                        if (val && !transferProdiPilihan().includes(val)) {
                          setTransferProdiPilihan([...transferProdiPilihan(), val]);
                        }
                      }}
                      class="w-full text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2.5"
                    >
                      <option value="">+ Tambah Pilihan Prodi</option>
                      <For each={sessionProdis() || []}>
                        {(p) => (
                          <option value={p.prodiId}>
                            {p.namaProdi} ({p.jenjang || '-'})
                          </option>
                        )}
                      </For>
                    </select>
                    <div class="flex flex-wrap gap-1.5 mt-2">
                      <For each={transferProdiPilihan()}>
                        {(pid, idx) => {
                          const pData = sessionProdis()?.find((p) => p.prodiId === pid);
                          return (
                            <span class="inline-flex items-center gap-1 text-xs bg-action/10 text-action px-2.5 py-1 rounded-full font-medium">
                              #{idx() + 1} {pData?.namaProdi || `Prodi #${pid}`}
                              <button
                                type="button"
                                onClick={() => setTransferProdiPilihan(transferProdiPilihan().filter((x) => x !== pid))}
                                class="hover:text-red-500 font-bold ml-1"
                              >
                                ✕
                              </button>
                            </span>
                          );
                        }}
                      </For>
                    </div>
                  </div>

                  <div>
                    <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                      Alasan Permohonan
                    </label>
                    <textarea
                      rows={3}
                      value={transferReason()}
                      onInput={(e) => setTransferReason(e.currentTarget.value)}
                      placeholder="Jelaskan alasan pengajuan perubahan prodi / jalur seleksi..."
                      class="w-full text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2.5"
                      required
                    />
                  </div>

                  <div class="flex justify-end gap-2 pt-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setShowTransferModal(false)}
                      disabled={submittingTransfer()}
                    >
                      Batal
                    </Button>
                    <Button type="submit" size="sm" disabled={submittingTransfer()}>
                      {submittingTransfer() ? 'Mengajukan...' : 'Kirim Permohonan'}
                    </Button>
                  </div>
                </form>
              </div>
            </div>
          </Show>
        </Show>
      </div>
    </MainLayout>
  );
}
