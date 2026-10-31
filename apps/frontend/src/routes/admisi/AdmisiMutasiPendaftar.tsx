import { useNavigate } from '@solidjs/router';
import { createResource, createSignal, For, Show } from 'solid-js';
import { MainLayout } from '../../components/MainLayout';
import { Button } from '../../components/ui/Button';
import { useToast } from '../../contexts/ToastContext';
import { type AdmisiTransferRequestItem, admisiAdminController } from '../../controllers/admisiAdminController';

export default function AdmisiMutasiPendaftar() {
  const navigate = useNavigate();
  const toast = useToast();

  const [statusFilter, setStatusFilter] = createSignal('');
  const [selectedReq, setSelectedReq] = createSignal<AdmisiTransferRequestItem | null>(null);
  const [decision, setDecision] = createSignal<'APPROVED' | 'REJECTED'>('APPROVED');
  const [adminNotes, setAdminNotes] = createSignal('');
  const [processing, setProcessing] = createSignal(false);

  // Direct Mutasi State (Admin override)
  const [showDirectModal, setShowDirectModal] = createSignal(false);
  const [directAppId, setDirectAppId] = createSignal('');
  const [directSessionId, setDirectSessionId] = createSignal<number | undefined>(undefined);
  const [directProdiIds, setDirectProdiIds] = createSignal<number[]>([]);
  const [directNotes, setDirectNotes] = createSignal('');
  const [submittingDirect, setSubmittingDirect] = createSignal(false);

  const [sessions] = createResource(() => admisiAdminController.getSessions().then((r) => r.data));
  const [allProdis] = createResource(() => admisiAdminController.getAllProdi().then((r) => r.data));

  const [requests, { refetch }] = createResource(
    () => ({ status: statusFilter() }),
    (params) => admisiAdminController.getTransferRequests({ status: params.status || undefined }).then((r) => r.data),
  );

  const handleProcessRequest = async (e: Event) => {
    e.preventDefault();
    const req = selectedReq();
    if (!req) return;

    setProcessing(true);
    try {
      await admisiAdminController.processTransferRequest(req.id, {
        decision: decision(),
        adminNotes: adminNotes() || undefined,
      });

      toast.showToast(`Permohonan mutasi berhasil di-${decision() === 'APPROVED' ? 'setujui' : 'tolak'}`, 'success');
      setSelectedReq(null);
      setAdminNotes('');
      refetch();
    } catch (err: unknown) {
      toast.showToast((err as Error).message || 'Gagal memproses mutasi', 'error');
    } finally {
      setProcessing(false);
    }
  };

  const handleDirectTransfer = async (e: Event) => {
    e.preventDefault();
    if (!directAppId()) {
      toast.showToast('ID pendaftaran harus diisi', 'error');
      return;
    }

    setSubmittingDirect(true);
    try {
      await admisiAdminController.directTransfer({
        applicationId: Number(directAppId()),
        targetSessionId: directSessionId(),
        targetProdiIds: directProdiIds().length > 0 ? directProdiIds() : undefined,
        catatan: directNotes() || undefined,
      });

      toast.showToast('Mutasi langsung pendaftar berhasil diproses', 'success');
      setShowDirectModal(false);
      setDirectAppId('');
      setDirectProdiIds([]);
      setDirectNotes('');
      refetch();
    } catch (err: unknown) {
      toast.showToast((err as Error).message || 'Gagal mutasi langsung', 'error');
    } finally {
      setSubmittingDirect(false);
    }
  };

  return (
    <MainLayout>
      <div class="p-4 md:p-6 max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 class="text-2xl font-bold tracking-tight text-ink dark:text-white">
              Manajemen Mutasi Pendaftar (Pindah Prodi & Jalur)
            </h1>
            <p class="text-sm text-secondary-500 mt-1">
              Persetujuan permohonan mandiri peserta serta intervensi mutasi langsung oleh Administrator PMB
            </p>
          </div>
          <div class="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowDirectModal(true)}
              class="rounded-full bg-blue-50 dark:bg-blue-950/40 text-blue-700 border-blue-200"
            >
              ⚡ Mutasi Langsung (Admin Override)
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate('/admisi/manajemen/verifikasi')}
              class="rounded-full"
            >
              📄 Verifikasi Berkas
            </Button>
          </div>
        </div>

        {/* Filter bar */}
        <div class="bg-white dark:bg-secondary-800/40 border border-secondary-200/80 dark:border-secondary-700/80 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
          <div class="flex items-center gap-3">
            <label class="text-xs font-semibold text-secondary-500 uppercase tracking-wider">Status Permohonan:</label>
            <select
              value={statusFilter()}
              onChange={(e) => setStatusFilter(e.currentTarget.value)}
              class="text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-surface-subtle/50 dark:bg-secondary-900 px-3.5 py-2"
            >
              <option value="">Semua Status</option>
              <option value="PENDING">Menunggu Persetujuan (Pending)</option>
              <option value="APPROVED">Disetujui (Approved)</option>
              <option value="REJECTED">Ditolak (Rejected)</option>
            </select>
          </div>
          <span class="text-xs text-secondary-500">
            Total Permohonan: <strong>{requests()?.length || 0}</strong>
          </span>
        </div>

        {/* Requests Table */}
        <div class="bg-white dark:bg-secondary-800/40 border border-secondary-200/80 dark:border-secondary-700/80 rounded-2xl overflow-hidden shadow-sm">
          <Show when={requests.loading}>
            <div class="p-12 text-center text-sm text-secondary-400">Memuat permohonan mutasi...</div>
          </Show>

          <Show when={!requests.loading && requests()?.length === 0}>
            <div class="p-12 text-center text-sm text-secondary-400">
              Tidak ada permohonan mutasi dengan filter saat ini.
            </div>
          </Show>

          <Show when={!requests.loading && (requests()?.length ?? 0) > 0}>
            <div class="overflow-x-auto">
              <table class="w-full text-left text-sm">
                <thead class="bg-surface-subtle/70 dark:bg-secondary-800 border-b border-secondary-200 dark:border-secondary-700 text-xs uppercase tracking-wider text-secondary-500">
                  <tr>
                    <th class="py-3 px-4">Pendaftar</th>
                    <th class="py-3 px-4">Tipe Mutasi</th>
                    <th class="py-3 px-4">Jalur / Sesi Asal ➔ Tujuan</th>
                    <th class="py-3 px-4">Prodi Pilihan Tujuan</th>
                    <th class="py-3 px-4">Alasan Peserta</th>
                    <th class="py-3 px-4">Status</th>
                    <th class="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-secondary-100 dark:divide-secondary-800">
                  <For each={requests()}>
                    {(req) => (
                      <tr class="hover:bg-surface-subtle/40 dark:hover:bg-secondary-800/50">
                        <td class="py-3.5 px-4">
                          <div class="font-bold text-ink dark:text-white">{req.namaLengkap}</div>
                          <div class="text-xs font-mono text-secondary-400">{req.noPendaftar}</div>
                        </td>
                        <td class="py-3.5 px-4">
                          <span
                            class={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                              req.tipe === 'PINDAH_PRODI'
                                ? 'bg-blue-100 text-blue-700'
                                : req.tipe === 'PINDAH_JALUR'
                                  ? 'bg-purple-100 text-purple-700'
                                  : 'bg-indigo-100 text-indigo-700'
                            }`}
                          >
                            {req.tipe}
                          </span>
                        </td>
                        <td class="py-3.5 px-4 text-xs">
                          <div>{req.sourceSessionNama}</div>
                          <Show when={req.targetSessionNama}>
                            <div class="text-action font-semibold mt-0.5">➔ {req.targetSessionNama}</div>
                          </Show>
                        </td>
                        <td class="py-3.5 px-4">
                          <div class="space-y-1 text-xs">
                            <For each={req.targetProdiChoices || []}>
                              {(p) => (
                                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-secondary-100 dark:bg-secondary-800 mr-1">
                                  #{p.urutanPilihan} {p.namaProdi}
                                </span>
                              )}
                            </For>
                            <Show when={!req.targetProdiChoices || req.targetProdiChoices.length === 0}>
                              <span class="text-secondary-400 italic">Tetap / Belum dispesifikasikan</span>
                            </Show>
                          </div>
                        </td>
                        <td class="py-3.5 px-4 text-xs text-secondary-600 dark:text-secondary-400 max-w-[200px] truncate">
                          &ldquo;{req.alasan}&rdquo;
                        </td>
                        <td class="py-3.5 px-4">
                          <span
                            class={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                              req.status === 'APPROVED'
                                ? 'bg-emerald-100 text-emerald-700'
                                : req.status === 'REJECTED'
                                  ? 'bg-rose-100 text-rose-700'
                                  : 'bg-amber-100 text-amber-700'
                            }`}
                          >
                            {req.status}
                          </span>
                        </td>
                        <td class="py-3.5 px-4 text-right">
                          <Show when={req.status === 'PENDING'}>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                setSelectedReq(req);
                                setDecision('APPROVED');
                                setAdminNotes('');
                              }}
                              class="rounded-full text-xs"
                            >
                              Proses ➔
                            </Button>
                          </Show>
                          <Show when={req.status !== 'PENDING'}>
                            <span class="text-xs text-secondary-400">Oleh {req.processedByName || 'Admin'}</span>
                          </Show>
                        </td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </div>
          </Show>
        </div>

        {/* Modal Proses Permohonan */}
        <Show when={selectedReq()}>
          <div class="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
            <div class="bg-white dark:bg-secondary-800 border border-secondary-200 dark:border-secondary-700 rounded-2xl max-w-md w-full p-6 shadow-2xl">
              <div class="flex items-center justify-between pb-3 border-b border-secondary-100 dark:border-secondary-700">
                <h3 class="font-bold text-base text-ink dark:text-white">Keputusan Permohonan Mutasi</h3>
                <button
                  onClick={() => setSelectedReq(null)}
                  class="text-secondary-400 hover:text-secondary-600 font-bold"
                >
                  ✕
                </button>
              </div>

              <div class="my-3 p-3 bg-surface-subtle/60 rounded-xl text-xs space-y-1">
                <div>
                  <strong>Peserta:</strong> {selectedReq()?.namaLengkap} ({selectedReq()?.noPendaftar})
                </div>
                <div>
                  <strong>Tipe:</strong> {selectedReq()?.tipe}
                </div>
                <div>
                  <strong>Alasan:</strong> &ldquo;{selectedReq()?.alasan}&rdquo;
                </div>
              </div>

              <form onSubmit={handleProcessRequest} class="space-y-4">
                <div>
                  <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                    Keputusan
                  </label>
                  <select
                    value={decision()}
                    onChange={(e) => setDecision(e.currentTarget.value as 'APPROVED' | 'REJECTED')}
                    class="w-full text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2.5"
                  >
                    <option value="APPROVED">Setujui Permohonan (Mutasikan Segera)</option>
                    <option value="REJECTED">Tolak Permohonan</option>
                  </select>
                </div>

                <div>
                  <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                    Catatan Administrator
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Alasan persetujuan atau penolakan..."
                    value={adminNotes()}
                    onInput={(e) => setAdminNotes(e.currentTarget.value)}
                    class="w-full text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2.5"
                  />
                </div>

                <div class="flex justify-end gap-2 pt-3 border-t border-secondary-100 dark:border-secondary-700">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setSelectedReq(null)}
                    disabled={processing()}
                  >
                    Batal
                  </Button>
                  <Button type="submit" size="sm" disabled={processing()}>
                    {processing() ? 'Memproses...' : 'Simpan Keputusan'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        </Show>

        {/* Modal Mutasi Langsung (Admin Direct) */}
        <Show when={showDirectModal()}>
          <div class="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
            <div class="bg-white dark:bg-secondary-800 border border-secondary-200 dark:border-secondary-700 rounded-2xl max-w-md w-full p-6 shadow-2xl">
              <div class="flex items-center justify-between pb-3 border-b border-secondary-100 dark:border-secondary-700">
                <h3 class="font-bold text-base text-ink dark:text-white">⚡ Mutasi Langsung Peserta (Admin)</h3>
                <button
                  onClick={() => setShowDirectModal(false)}
                  class="text-secondary-400 hover:text-secondary-600 font-bold"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleDirectTransfer} class="mt-4 space-y-4">
                <div>
                  <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                    ID Pendaftaran (Application ID)
                  </label>
                  <input
                    type="number"
                    placeholder="Contoh: 12"
                    value={directAppId()}
                    onInput={(e) => setDirectAppId(e.currentTarget.value)}
                    class="w-full text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2.5"
                    required
                  />
                </div>

                <div>
                  <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                    Sesi / Jalur Baru (Opsional jika hanya pindah prodi)
                  </label>
                  <select
                    value={directSessionId() || ''}
                    onChange={(e) => setDirectSessionId(Number(e.currentTarget.value) || undefined)}
                    class="w-full text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2.5"
                  >
                    <option value="">-- Tetap di Jalur Saat Ini --</option>
                    <For each={sessions() || []}>
                      {(s) => (
                        <option value={s.id}>
                          {s.nama} ({s.tahun})
                        </option>
                      )}
                    </For>
                  </select>
                </div>

                <div>
                  <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                    Pilihan Prodi Baru
                  </label>
                  <select
                    onChange={(e) => {
                      const val = Number(e.currentTarget.value);
                      if (val && !directProdiIds().includes(val)) {
                        setDirectProdiIds([...directProdiIds(), val]);
                      }
                    }}
                    class="w-full text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2.5"
                  >
                    <option value="">+ Tambah Urutan Prodi Pilihan</option>
                    <For each={allProdis() || []}>
                      {(p) => (
                        <option value={p.id}>
                          {p.nama} ({p.jenjang || '-'})
                        </option>
                      )}
                    </For>
                  </select>

                  <div class="flex flex-wrap gap-1.5 mt-2">
                    <For each={directProdiIds()}>
                      {(pid, idx) => {
                        const pData = allProdis()?.find((p) => p.id === pid);
                        return (
                          <span class="inline-flex items-center gap-1 text-xs bg-action/10 text-action px-2.5 py-1 rounded-full font-medium">
                            #{idx() + 1} {pData?.nama || `Prodi #${pid}`}
                            <button
                              type="button"
                              onClick={() => setDirectProdiIds(directProdiIds().filter((x) => x !== pid))}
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
                    Catatan Kebijakan Mutasi
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Instruksi direktur / rapat pleno panitia..."
                    value={directNotes()}
                    onInput={(e) => setDirectNotes(e.currentTarget.value)}
                    class="w-full text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2.5"
                  />
                </div>

                <div class="flex justify-end gap-2 pt-3 border-t border-secondary-100 dark:border-secondary-700">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setShowDirectModal(false)}
                    disabled={submittingDirect()}
                  >
                    Batal
                  </Button>
                  <Button type="submit" size="sm" disabled={submittingDirect()}>
                    {submittingDirect() ? 'Memproses...' : 'Eksekusi Mutasi'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        </Show>
      </div>
    </MainLayout>
  );
}
