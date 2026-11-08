import { useNavigate } from '@solidjs/router';
import { createResource, createSignal, For, Show } from 'solid-js';
import { MainLayout } from '../../components/MainLayout';
import { Button } from '../../components/ui/Button';
import { useToast } from '../../contexts/ToastContext';
import {
  type AdmisiAdminStage,
  type AdmisiStageParticipant,
  admisiAdminController,
} from '../../controllers/admisiAdminController';

export default function AdmisiTahapanKelola() {
  const navigate = useNavigate();
  const toast = useToast();

  const [sessions] = createResource(() => admisiAdminController.getSessions().then((r) => r.data));
  const [selectedSessionId, setSelectedSessionId] = createSignal<number | null>(null);

  // Stages for selected session
  const [stages, { refetch: refetchStages }] = createResource(
    () => selectedSessionId(),
    (sid) => (sid ? admisiAdminController.getStages(sid).then((r) => r.data) : []),
  );

  // Active Stage Evaluation Modal / Drawer
  const [activeStage, setActiveStage] = createSignal<AdmisiAdminStage | null>(null);
  const [participants, { refetch: refetchParticipants }] = createResource(
    () => activeStage()?.id,
    (stageId) => (stageId ? admisiAdminController.getStageParticipants(stageId).then((r) => r.data) : []),
  );

  // Stage Edit State
  const [editingStage, setEditingStage] = createSignal<AdmisiAdminStage | null>(null);
  const [editNama, setEditNama] = createSignal('');
  const [editIsBypass, setEditIsBypass] = createSignal(false);
  const [editIsScorePublished, setEditIsScorePublished] = createSignal(true);
  const [editTglMulai, setEditTglMulai] = createSignal('');
  const [editTglSelesai, setEditTglSelesai] = createSignal('');
  const [editTglPengumuman, setEditTglPengumuman] = createSignal('');
  const [savingStage, setSavingStage] = createSignal(false);

  // Pleno Approval State
  const [showApprovalModal, setShowApprovalModal] = createSignal(false);
  const [approvalRole, setApprovalRole] = createSignal<'KOMITE' | 'WADIR1' | 'DIREKTUR'>('KOMITE');
  const [approvalDecision, setApprovalDecision] = createSignal<'APPROVED' | 'REJECTED'>('APPROVED');
  const [approvalNotes, setApprovalNotes] = createSignal('');
  const [submittingApproval, setSubmittingApproval] = createSignal(false);

  // Individual Participant Evaluation State
  const [evaluatingParticipant, setEvaluatingParticipant] = createSignal<AdmisiStageParticipant | null>(null);
  const [evalStatus, setEvalStatus] = createSignal<'LULUS' | 'TIDAK_LULUS' | 'BYPASS' | 'MENUNGGU'>('LULUS');
  const [evalScore, setEvalScore] = createSignal('');
  const [evalNotes, setEvalNotes] = createSignal('');
  const [savingEval, setSavingEval] = createSignal(false);

  const openEditStageModal = (stg: AdmisiAdminStage) => {
    setEditingStage(stg);
    setEditNama(stg.namaTahap);
    setEditIsBypass(stg.isBypass);
    setEditIsScorePublished(stg.isScorePublished);
    setEditTglMulai(stg.tanggalMulai ? stg.tanggalMulai.split('T')[0] : '');
    setEditTglSelesai(stg.tanggalSelesai ? stg.tanggalSelesai.split('T')[0] : '');
    setEditTglPengumuman(stg.tanggalPengumuman ? stg.tanggalPengumuman.split('T')[0] : '');
  };

  const handleSaveStage = async (e: Event) => {
    e.preventDefault();
    const stg = editingStage();
    if (!stg) return;

    setSavingStage(true);
    try {
      await admisiAdminController.updateStage(stg.id, {
        namaTahap: editNama(),
        isBypass: editIsBypass(),
        isScorePublished: editIsScorePublished(),
        tanggalMulai: editTglMulai() || undefined,
        tanggalSelesai: editTglSelesai() || undefined,
        tanggalPengumuman: editTglPengumuman() || undefined,
      });

      toast.showToast('Tahapan seleksi berhasil diperbarui', 'success');
      setEditingStage(null);
      refetchStages();
    } catch (err: unknown) {
      toast.showToast((err as Error).message || 'Gagal update tahap', 'error');
    } finally {
      setSavingStage(false);
    }
  };

  const handleSaveEvaluation = async (e: Event) => {
    e.preventDefault();
    const p = evaluatingParticipant();
    const stg = activeStage();
    if (!p || !stg) return;

    setSavingEval(true);
    try {
      await admisiAdminController.evaluateStageParticipant(stg.id, {
        applicationId: p.applicationId,
        status: evalStatus(),
        score: evalScore() ? Number(evalScore()) : undefined,
        catatan: evalNotes() || undefined,
      });

      toast.showToast('Nilai & status kelulusan peserta berhasil disimpan', 'success');
      setEvaluatingParticipant(null);
      refetchParticipants();
    } catch (err: unknown) {
      toast.showToast((err as Error).message || 'Gagal menyimpan evaluasi', 'error');
    } finally {
      setSavingEval(false);
    }
  };

  const handleSubmitApproval = async (e: Event) => {
    e.preventDefault();
    const stg = activeStage();
    if (!stg) return;

    setSubmittingApproval(true);
    try {
      await admisiAdminController.approveStagePleno(stg.id, {
        stageRole: approvalRole(),
        decision: approvalDecision(),
        catatan: approvalNotes() || undefined,
      });

      toast.showToast(`Persetujuan Pleno ${approvalRole()} berhasil dicatat`, 'success');
      setShowApprovalModal(false);
      refetchStages();
      // refresh active stage info
      if (selectedSessionId()) {
        const fresh = await admisiAdminController.getStages(selectedSessionId()!);
        const current = fresh.data.find((s) => s.id === stg.id);
        if (current) setActiveStage(current);
      }
    } catch (err: unknown) {
      toast.showToast((err as Error).message || 'Gagal persetujuan pleno', 'error');
    } finally {
      setSubmittingApproval(false);
    }
  };

  return (
    <MainLayout>
      <div class="p-4 md:p-6 max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 class="text-2xl font-bold tracking-tight text-ink dark:text-white">
              Kelola Tahapan Seleksi & Pengesahan Pleno
            </h1>
            <p class="text-sm text-secondary-500 mt-1">
              Konfigurasi urutan dan tanggal pengumuman, bypass jalur, serta persetujuan berjenjang Komite → Wadir 1 →
              Direktur
            </p>
          </div>
          <div class="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate('/admisi/manajemen/verifikasi')}
              class="rounded-full"
            >
              📄 Verifikasi Berkas & UKT
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate('/admisi/manajemen/mutasi')}
              class="rounded-full"
            >
              🔄 Mutasi Pendaftar
            </Button>
          </div>
        </div>

        {/* Sesi Selector */}
        <div class="bg-white dark:bg-secondary-800/40 border border-secondary-200/80 dark:border-secondary-700/80 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
          <div class="flex items-center gap-3">
            <label class="text-xs font-semibold text-secondary-500 uppercase tracking-wider">Pilih Sesi / Jalur:</label>
            <select
              value={selectedSessionId() || ''}
              onChange={(e) => {
                const val = Number(e.currentTarget.value);
                setSelectedSessionId(val || null);
                setActiveStage(null);
              }}
              class="text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-surface-subtle/50 dark:bg-secondary-900 px-3.5 py-2 font-medium"
            >
              <option value="">-- Pilih Sesi Admisi --</option>
              <For each={sessions() || []}>
                {(s) => (
                  <option value={s.id}>
                    {s.nama} ({s.tahun}) - {s.kode}
                  </option>
                )}
              </For>
            </select>
          </div>
          <Show when={selectedSessionId()}>
            <span class="text-xs text-secondary-500">
              Total Tahapan: <strong>{stages()?.length || 0}</strong>
            </span>
          </Show>
        </div>

        {/* Tahapan Cards */}
        <Show when={selectedSessionId() && !stages.loading}>
          <div class="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            <For each={stages() || []}>
              {(stage) => (
                <div class="bg-white dark:bg-secondary-800/40 border border-secondary-200/80 dark:border-secondary-700/80 rounded-2xl p-5 shadow-sm hover:border-secondary-300 transition-all flex flex-col justify-between">
                  <div>
                    <div class="flex items-center justify-between gap-2 mb-2">
                      <span class="text-xs font-mono font-bold text-secondary-400">#{stage.urutan}</span>
                      <span
                        class={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          stage.isBypass
                            ? 'bg-purple-100 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300'
                            : stage.statusApproval === 'APPROVED_DIREKTUR'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : 'bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                        }`}
                      >
                        {stage.isBypass ? 'Bypass' : stage.statusApproval}
                      </span>
                    </div>

                    <h3 class="font-bold text-base text-ink dark:text-white mb-1">{stage.namaTahap}</h3>
                    <p class="text-xs text-secondary-500 font-mono mb-3">{stage.kode}</p>

                    <div class="space-y-1.5 text-xs text-secondary-600 dark:text-secondary-400 border-t border-secondary-100 dark:border-secondary-700/60 pt-3">
                      <div class="flex justify-between">
                        <span>Skor Dipublikasikan:</span>
                        <strong class={stage.isScorePublished ? 'text-emerald-600' : 'text-secondary-400'}>
                          {stage.isScorePublished ? 'Ya' : 'Tidak (Disembunyikan)'}
                        </strong>
                      </div>
                      <div class="flex justify-between">
                        <span>Pengumuman:</span>
                        <strong>
                          {stage.tanggalPengumuman
                            ? new Date(stage.tanggalPengumuman).toLocaleDateString('id-ID')
                            : 'Belum diatur'}
                        </strong>
                      </div>
                    </div>

                    {/* Progress Approval Berjenjang */}
                    <div class="mt-4 pt-3 border-t border-secondary-100 dark:border-secondary-700/60">
                      <div class="text-[11px] font-semibold text-secondary-500 uppercase tracking-wider mb-2">
                        Persetujuan Berjenjang:
                      </div>
                      <div class="flex items-center gap-1.5 text-xs">
                        <span
                          class={`px-2 py-0.5 rounded-md ${
                            stage.komiteApprovedAt ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'
                          }`}
                        >
                          {stage.komiteApprovedAt ? '✓ Komite' : '○ Komite'}
                        </span>
                        <span>➔</span>
                        <span
                          class={`px-2 py-0.5 rounded-md ${
                            stage.wadir1ApprovedAt ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'
                          }`}
                        >
                          {stage.wadir1ApprovedAt ? '✓ Wadir 1' : '○ Wadir 1'}
                        </span>
                        <span>➔</span>
                        <span
                          class={`px-2 py-0.5 rounded-md ${
                            stage.direkturApprovedAt ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'
                          }`}
                        >
                          {stage.direkturApprovedAt ? '✓ Direktur' : '○ Direktur'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div class="flex items-center justify-between gap-2 pt-4 mt-4 border-t border-secondary-100 dark:border-secondary-700/60">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => openEditStageModal(stage)}
                      class="rounded-full text-xs"
                    >
                      ✏️ Edit
                    </Button>
                    <Button size="sm" onClick={() => setActiveStage(stage)} class="rounded-full text-xs">
                      👥 Peserta & Approval ➔
                    </Button>
                  </div>
                </div>
              )}
            </For>
          </div>
        </Show>

        {/* Drawer / Table Peserta Tahapan */}
        <Show when={activeStage()}>
          <div class="bg-white dark:bg-secondary-800/40 border border-secondary-200/80 dark:border-secondary-700/80 rounded-2xl p-6 shadow-sm space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-secondary-100 dark:border-secondary-700">
              <div>
                <span class="text-xs font-mono font-bold text-action">Tahap #{activeStage()?.urutan}</span>
                <h2 class="text-xl font-bold text-ink dark:text-white">
                  Daftar Peserta Tahap: {activeStage()?.namaTahap}
                </h2>
                <p class="text-xs text-secondary-500 mt-0.5">
                  Input skor/kelulusan peserta dan lakukan pengesahan pleno sebelum pengumuman dipublikasikan
                </p>
              </div>
              <div class="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowApprovalModal(true)}
                  class="rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 border-emerald-200"
                >
                  ✍️ Pengesahan Pleno (SK)
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setActiveStage(null)} class="rounded-full">
                  ✕ Tutup
                </Button>
              </div>
            </div>

            <Show when={participants.loading}>
              <div class="p-8 text-center text-sm text-secondary-400">Memuat peserta...</div>
            </Show>

            <Show when={!participants.loading && participants()?.length === 0}>
              <div class="p-8 text-center text-sm text-secondary-400">Belum ada peserta yang masuk di tahap ini.</div>
            </Show>

            <Show when={!participants.loading && (participants()?.length ?? 0) > 0}>
              <div class="overflow-x-auto">
                <table class="w-full text-left text-sm">
                  <thead class="bg-surface-subtle/70 dark:bg-secondary-800 border-b border-secondary-200 dark:border-secondary-700 text-xs uppercase tracking-wider text-secondary-500">
                    <tr>
                      <th class="py-3 px-4">No Pendaftar</th>
                      <th class="py-3 px-4">Nama Lengkap</th>
                      <th class="py-3 px-4">Pilihan Prodi</th>
                      <th class="py-3 px-4">Nilai / Skor</th>
                      <th class="py-3 px-4">Status Tahap</th>
                      <th class="py-3 px-4">Catatan</th>
                      <th class="py-3 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-secondary-100 dark:divide-secondary-800">
                    <For each={participants()}>
                      {(p) => (
                        <tr class="hover:bg-surface-subtle/40 dark:hover:bg-secondary-800/50">
                          <td class="py-3 px-4 font-mono text-xs">{p.noPendaftar}</td>
                          <td class="py-3 px-4 font-bold">{p.namaLengkap}</td>
                          <td class="py-3 px-4 text-xs">
                            {p.prodiPilihan1Nama || '-'}
                            {p.prodiPilihan2Nama ? ` / ${p.prodiPilihan2Nama}` : ''}
                          </td>
                          <td class="py-3 px-4">
                            <span class="font-bold text-sm text-action">{p.score ?? '-'}</span>
                          </td>
                          <td class="py-3 px-4">
                            <span
                              class={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                                p.status === 'LULUS'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : p.status === 'TIDAK_LULUS'
                                    ? 'bg-rose-100 text-rose-700'
                                    : p.status === 'BYPASS'
                                      ? 'bg-purple-100 text-purple-700'
                                      : 'bg-amber-100 text-amber-700'
                              }`}
                            >
                              {p.status}
                            </span>
                          </td>
                          <td class="py-3 px-4 text-xs text-secondary-500 truncate max-w-[200px]">
                            {p.catatan || '-'}
                          </td>
                          <td class="py-3 px-4 text-right">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                setEvaluatingParticipant(p);
                                setEvalStatus((p.status as 'LULUS' | 'TIDAK_LULUS' | 'BYPASS' | 'MENUNGGU') || 'LULUS');
                                setEvalScore(p.score !== null ? String(p.score) : '');
                                setEvalNotes(p.catatan || '');
                              }}
                              class="rounded-full text-xs"
                            >
                              Nilai ➔
                            </Button>
                          </td>
                        </tr>
                      )}
                    </For>
                  </tbody>
                </table>
              </div>
            </Show>
          </div>
        </Show>

        {/* Modal Evaluasi Peserta */}
        <Show when={evaluatingParticipant()}>
          <div class="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
            <div class="bg-white dark:bg-secondary-800 border border-secondary-200 dark:border-secondary-700 rounded-2xl max-w-md w-full p-6 shadow-2xl">
              <div class="flex items-center justify-between pb-3 border-b border-secondary-100 dark:border-secondary-700">
                <h3 class="font-bold text-base text-ink dark:text-white">
                  Evaluasi: {evaluatingParticipant()?.namaLengkap}
                </h3>
                <button
                  onClick={() => setEvaluatingParticipant(null)}
                  class="text-secondary-400 hover:text-secondary-600 font-bold"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSaveEvaluation} class="mt-4 space-y-4">
                <div>
                  <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                    Keputusan Kelulusan Tahap
                  </label>
                  <select
                    value={evalStatus()}
                    onChange={(e) =>
                      setEvalStatus(e.currentTarget.value as 'LULUS' | 'TIDAK_LULUS' | 'BYPASS' | 'MENUNGGU')
                    }
                    class="w-full text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2.5"
                  >
                    <option value="LULUS">LULUS</option>
                    <option value="TIDAK_LULUS">TIDAK LULUS</option>
                    <option value="BYPASS">BYPASS (Dilewati)</option>
                    <option value="MENUNGGU">MENUNGGU (Pending Evaluasi)</option>
                  </select>
                </div>

                <div>
                  <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                    Skor / Nilai (Opsional)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="0 - 100"
                    value={evalScore()}
                    onInput={(e) => setEvalScore(e.currentTarget.value)}
                    class="w-full text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2.5"
                  />
                </div>

                <div>
                  <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                    Catatan Evaluator
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Catatan penguji / tim seleksi..."
                    value={evalNotes()}
                    onInput={(e) => setEvalNotes(e.currentTarget.value)}
                    class="w-full text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2.5"
                  />
                </div>

                <div class="flex justify-end gap-2 pt-3 border-t border-secondary-100 dark:border-secondary-700">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setEvaluatingParticipant(null)}
                    disabled={savingEval()}
                  >
                    Batal
                  </Button>
                  <Button type="submit" size="sm" disabled={savingEval()}>
                    {savingEval() ? 'Menyimpan...' : 'Simpan Evaluasi'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        </Show>

        {/* Modal Pleno Approval */}
        <Show when={showApprovalModal() && activeStage()}>
          <div class="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
            <div class="bg-white dark:bg-secondary-800 border border-secondary-200 dark:border-secondary-700 rounded-2xl max-w-md w-full p-6 shadow-2xl">
              <div class="flex items-center justify-between pb-3 border-b border-secondary-100 dark:border-secondary-700">
                <h3 class="font-bold text-base text-ink dark:text-white">
                  Pengesahan Pleno Tahap: {activeStage()?.namaTahap}
                </h3>
                <button
                  onClick={() => setShowApprovalModal(false)}
                  class="text-secondary-400 hover:text-secondary-600 font-bold"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSubmitApproval} class="mt-4 space-y-4">
                <div>
                  <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                    Tingkat Pengesahan (Level Role)
                  </label>
                  <select
                    value={approvalRole()}
                    onChange={(e) => setApprovalRole(e.currentTarget.value as 'KOMITE' | 'WADIR1' | 'DIREKTUR')}
                    class="w-full text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2.5"
                  >
                    <option value="KOMITE">Tim Komite PMB</option>
                    <option value="WADIR1">Wakil Direktur 1 (Bidang Akademik)</option>
                    <option value="DIREKTUR">Direktur Politeknik Sorowako (SK Final)</option>
                  </select>
                </div>

                <div>
                  <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                    Keputusan Pleno
                  </label>
                  <select
                    value={approvalDecision()}
                    onChange={(e) => setApprovalDecision(e.currentTarget.value as 'APPROVED' | 'REJECTED')}
                    class="w-full text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2.5"
                  >
                    <option value="APPROVED">Setujui (Approve & Teruskan / Sahkan SK)</option>
                    <option value="REJECTED">Tolak / Kembalikan ke Tim Komite</option>
                  </select>
                </div>

                <div>
                  <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                    Nomor Berita Acara / Catatan SK
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Contoh: Berita Acara Rapat Pleno Seleksi No. 042/BA-PMB/2026 tanggal..."
                    value={approvalNotes()}
                    onInput={(e) => setApprovalNotes(e.currentTarget.value)}
                    class="w-full text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2.5"
                  />
                </div>

                <div class="flex justify-end gap-2 pt-3 border-t border-secondary-100 dark:border-secondary-700">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setShowApprovalModal(false)}
                    disabled={submittingApproval()}
                  >
                    Batal
                  </Button>
                  <Button type="submit" size="sm" disabled={submittingApproval()}>
                    {submittingApproval() ? 'Menandatangani...' : 'Sahkan Pleno'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        </Show>

        {/* Modal Edit Tahap */}
        <Show when={editingStage()}>
          <div class="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
            <div class="bg-white dark:bg-secondary-800 border border-secondary-200 dark:border-secondary-700 rounded-2xl max-w-md w-full p-6 shadow-2xl">
              <div class="flex items-center justify-between pb-3 border-b border-secondary-100 dark:border-secondary-700">
                <h3 class="font-bold text-base text-ink dark:text-white">Edit Konfigurasi Tahap Seleksi</h3>
                <button
                  onClick={() => setEditingStage(null)}
                  class="text-secondary-400 hover:text-secondary-600 font-bold"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSaveStage} class="mt-4 space-y-4">
                <div>
                  <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                    Nama Tahap Seleksi
                  </label>
                  <input
                    type="text"
                    value={editNama()}
                    onInput={(e) => setEditNama(e.currentTarget.value)}
                    class="w-full text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2.5"
                    required
                  />
                </div>

                <div class="space-y-2">
                  <label class="flex items-center gap-2 text-sm text-ink dark:text-white">
                    <input
                      type="checkbox"
                      checked={editIsBypass()}
                      onChange={(e) => setEditIsBypass(e.currentTarget.checked)}
                      class="w-4 h-4 rounded text-action"
                    />
                    <span>Bypass tahap ini pada sesi / jalur ini</span>
                  </label>

                  <label class="flex items-center gap-2 text-sm text-ink dark:text-white">
                    <input
                      type="checkbox"
                      checked={editIsScorePublished()}
                      onChange={(e) => setEditIsScorePublished(e.currentTarget.checked)}
                      class="w-4 h-4 rounded text-action"
                    />
                    <span>Publikasikan nilai/skor kepada peserta</span>
                  </label>
                </div>

                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                      Tanggal Mulai
                    </label>
                    <input
                      type="date"
                      value={editTglMulai()}
                      onInput={(e) => setEditTglMulai(e.currentTarget.value)}
                      class="w-full text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2"
                    />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                      Tanggal Selesai
                    </label>
                    <input
                      type="date"
                      value={editTglSelesai()}
                      onInput={(e) => setEditTglSelesai(e.currentTarget.value)}
                      class="w-full text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2"
                    />
                  </div>
                </div>

                <div>
                  <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                    Tanggal Pengumuman Kelulusan
                  </label>
                  <input
                    type="date"
                    value={editTglPengumuman()}
                    onInput={(e) => setEditTglPengumuman(e.currentTarget.value)}
                    class="w-full text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2"
                  />
                  <p class="text-[11px] text-secondary-400 mt-1">
                    Peserta hanya dapat melihat status Lulus/Tidak setelah tanggal ini tercapai dan disahkan Direktur.
                  </p>
                </div>

                <div class="flex justify-end gap-2 pt-3 border-t border-secondary-100 dark:border-secondary-700">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setEditingStage(null)}
                    disabled={savingStage()}
                  >
                    Batal
                  </Button>
                  <Button type="submit" size="sm" disabled={savingStage()}>
                    {savingStage() ? 'Menyimpan...' : 'Simpan Perubahan'}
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
