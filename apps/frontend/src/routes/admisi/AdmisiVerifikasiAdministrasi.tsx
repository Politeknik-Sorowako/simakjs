import { useNavigate } from '@solidjs/router';
import { createResource, createSignal, For, Show } from 'solid-js';
import { MainLayout } from '../../components/MainLayout';
import { Button } from '../../components/ui/Button';
import { useToast } from '../../contexts/ToastContext';
import { type AdmisiVerifikasiItem, admisiAdminController } from '../../controllers/admisiAdminController';

export default function AdmisiVerifikasiAdministrasi() {
  const navigate = useNavigate();
  const toast = useToast();

  const [search, setSearch] = createSignal('');
  const [statusFilter, setStatusFilter] = createSignal('');
  const [selectedApp, setSelectedApp] = createSignal<AdmisiVerifikasiItem | null>(null);

  // Form State for Selected App
  const [newStatus, setNewStatus] = createSignal<'TERVERIFIKASI' | 'DITOLAK' | 'MENUNGGU_VERIFIKASI'>('TERVERIFIKASI');
  const [uktKategori, setUktKategori] = createSignal('');
  const [uktNominal, setUktNominal] = createSignal('');
  const [catatanUkt, setCatatanUkt] = createSignal('');
  const [catatanAdmin, setCatatanAdmin] = createSignal('');
  const [isBiayaLunas, setIsBiayaLunas] = createSignal(false);
  const [saving, setSaving] = createSignal(false);

  // Nilai Rapor State for Selected App
  const [reportGrades, setReportGrades] = createSignal<Array<{ namaMapel: string; nilai: string; catatan: string }>>([
    { namaMapel: 'Matematika', nilai: '', catatan: '' },
    { namaMapel: 'Bahasa Inggris', nilai: '', catatan: '' },
    { namaMapel: 'Bahasa Indonesia', nilai: '', catatan: '' },
  ]);
  const [loadingGrades, setLoadingGrades] = createSignal(false);

  const [list, { refetch }] = createResource(
    () => ({ search: search(), status: statusFilter() }),
    (params) =>
      admisiAdminController
        .getVerifikasiList({
          search: params.search || undefined,
          status: params.status || undefined,
        })
        .then((r) => r.data),
  );

  const openVerificationModal = (app: AdmisiVerifikasiItem) => {
    setSelectedApp(app);
    setNewStatus(
      app.status === 'documents_verified'
        ? 'TERVERIFIKASI'
        : app.status === 'documents_rejected'
          ? 'DITOLAK'
          : 'TERVERIFIKASI',
    );
    setUktKategori(app.uktKategori || '');
    setUktNominal(app.uktNominal ? String(app.uktNominal) : '');
    setCatatanUkt(app.catatanUkt || '');
    setCatatanAdmin(app.catatanAdmin || '');
    setIsBiayaLunas(Boolean(app.isBiayaPendaftaranLunas));

    // Fetch existing report grades
    setLoadingGrades(true);
    admisiAdminController
      .getApplicationReportGrades(app.id)
      .then((res) => {
        if (res.data && res.data.length > 0) {
          setReportGrades(
            res.data.map((g) => ({
              namaMapel: g.namaMapel,
              nilai: String(g.nilai),
              catatan: g.catatan || '',
            })),
          );
        } else {
          setReportGrades([
            { namaMapel: 'Matematika', nilai: '', catatan: '' },
            { namaMapel: 'Bahasa Inggris', nilai: '', catatan: '' },
            { namaMapel: 'Bahasa Indonesia', nilai: '', catatan: '' },
          ]);
        }
      })
      .catch(() => {})
      .finally(() => setLoadingGrades(false));
  };

  const handleSaveVerification = async (e: Event) => {
    e.preventDefault();
    const app = selectedApp();
    if (!app) return;

    setSaving(true);
    try {
      await admisiAdminController.verifyAdministrasiDanUkt(app.id, {
        status: newStatus(),
        uktKategori: uktKategori() || undefined,
        uktNominal: uktNominal() ? Number(uktNominal()) : undefined,
        catatanUkt: catatanUkt() || undefined,
        catatanAdmin: catatanAdmin() || undefined,
        isBiayaPendaftaranLunas: isBiayaLunas(),
      });

      // Save report grades if any grade is filled
      const validGrades = reportGrades()
        .filter((g) => g.namaMapel.trim() && g.nilai !== '' && !Number.isNaN(Number(g.nilai)))
        .map((g) => ({
          namaMapel: g.namaMapel.trim(),
          nilai: Number(g.nilai),
          catatan: g.catatan || undefined,
        }));

      if (validGrades.length > 0) {
        await admisiAdminController.saveApplicationReportGrades(app.id, validGrades);
      }

      toast.showToast('Verifikasi administrasi, UKT, dan nilai rapor berhasil disimpan', 'success');
      setSelectedApp(null);
      refetch();
    } catch (err: unknown) {
      toast.showToast((err as Error).message || 'Gagal menyimpan verifikasi', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <MainLayout>
      <div class="p-4 md:p-6 max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 class="text-2xl font-bold tracking-tight text-ink dark:text-white">
              Verifikasi Persyaratan Administrasi & UKT
            </h1>
            <p class="text-sm text-secondary-500 mt-1">
              Verifikasi berkas persyaratan jalur pendaftaran, status pembayaran registrasi, dan penetapan kategori UKT
            </p>
          </div>
          <div class="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate('/admisi/manajemen/tahapan')}
              class="rounded-full"
            >
              ⚙️ Kelola Tahapan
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

        {/* Filter bar */}
        <div class="bg-white dark:bg-secondary-800/40 border border-secondary-200/80 dark:border-secondary-700/80 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
          <div class="flex flex-wrap items-center gap-3 flex-1 min-w-[280px]">
            <input
              type="text"
              placeholder="Cari no pendaftar, nama, atau asal sekolah..."
              value={search()}
              onInput={(e) => setSearch(e.currentTarget.value)}
              class="flex-1 min-w-[200px] text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-surface-subtle/50 dark:bg-secondary-900 px-3.5 py-2"
            />
            <select
              value={statusFilter()}
              onChange={(e) => setStatusFilter(e.currentTarget.value)}
              class="text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-surface-subtle/50 dark:bg-secondary-900 px-3.5 py-2"
            >
              <option value="">Semua Status</option>
              <option value="submitted">Menunggu Verifikasi (Submitted)</option>
              <option value="documents_verified">Dokumen Terverifikasi</option>
              <option value="documents_rejected">Dokumen Ditolak</option>
            </select>
          </div>
          <span class="text-xs text-secondary-500">
            Total Pendaftar: <strong>{list()?.length || 0}</strong>
          </span>
        </div>

        {/* Table List */}
        <div class="bg-white dark:bg-secondary-800/40 border border-secondary-200/80 dark:border-secondary-700/80 rounded-2xl overflow-hidden shadow-sm">
          <Show when={list.loading}>
            <div class="p-12 text-center text-sm text-secondary-400">Memuat daftar verifikasi administrasi...</div>
          </Show>

          <Show when={!list.loading && list()?.length === 0}>
            <div class="p-12 text-center text-sm text-secondary-400">
              Tidak ada data pendaftar yang cocok dengan filter.
            </div>
          </Show>

          <Show when={!list.loading && (list()?.length ?? 0) > 0}>
            <div class="overflow-x-auto">
              <table class="w-full text-left text-sm">
                <thead class="bg-surface-subtle/70 dark:bg-secondary-800 border-b border-secondary-200 dark:border-secondary-700 text-xs uppercase tracking-wider text-secondary-500">
                  <tr>
                    <th class="py-3 px-4">Pendaftar</th>
                    <th class="py-3 px-4">Jalur / Sesi</th>
                    <th class="py-3 px-4">Pilihan Prodi</th>
                    <th class="py-3 px-4">Biaya Registrasi</th>
                    <th class="py-3 px-4">Kategori UKT</th>
                    <th class="py-3 px-4">Dokumen</th>
                    <th class="py-3 px-4">Status</th>
                    <th class="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-secondary-100 dark:divide-secondary-800">
                  <For each={list()}>
                    {(item) => (
                      <tr class="hover:bg-surface-subtle/40 dark:hover:bg-secondary-800/50 transition-colors">
                        <td class="py-3.5 px-4">
                          <div class="font-bold text-ink dark:text-white">{item.namaLengkap || 'Tanpa Nama'}</div>
                          <div class="text-xs font-mono text-secondary-400">{item.noPendaftar}</div>
                          <div class="text-[11px] text-secondary-500 truncate max-w-[200px]">
                            {item.asalSekolah || '-'}
                          </div>
                        </td>
                        <td class="py-3.5 px-4 font-medium text-xs text-secondary-700 dark:text-secondary-300">
                          {item.sessionNama}
                        </td>
                        <td class="py-3.5 px-4">
                          <div class="space-y-1 text-xs">
                            <For each={item.prodiChoices || []}>
                              {(p) => (
                                <div class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-secondary-100 dark:bg-secondary-800 text-secondary-700 dark:text-secondary-300 mr-1">
                                  <span class="font-mono text-[10px] text-secondary-400">#{p.urutanPilihan}</span>
                                  <span>{p.namaProdi}</span>
                                </div>
                              )}
                            </For>
                            <Show when={!item.prodiChoices || item.prodiChoices.length === 0}>
                              <span class="text-xs text-secondary-400">
                                1. {item.prodiPilihan1Nama || '-'}
                                {item.prodiPilihan2Nama ? ` | 2. ${item.prodiPilihan2Nama}` : ''}
                              </span>
                            </Show>
                          </div>
                        </td>
                        <td class="py-3.5 px-4">
                          <Show when={item.isBiayaPendaftaranLunas}>
                            <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                              ✓ Lunas
                            </span>
                          </Show>
                          <Show when={!item.isBiayaPendaftaranLunas}>
                            <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                              Belum Lunas
                            </span>
                          </Show>
                        </td>
                        <td class="py-3.5 px-4">
                          <Show when={item.uktKategori}>
                            <div class="font-bold text-xs text-blue-700 dark:text-blue-400 uppercase">
                              {item.uktKategori}
                            </div>
                            <div class="text-[11px] text-secondary-500">
                              Rp {Number(item.uktNominal || 0).toLocaleString('id-ID')}
                            </div>
                          </Show>
                          <Show when={!item.uktKategori}>
                            <span class="text-xs text-secondary-400 italic">Belum ditetapkan</span>
                          </Show>
                        </td>
                        <td class="py-3.5 px-4">
                          <span class="text-xs text-secondary-600 dark:text-secondary-400 font-medium">
                            {item.documents.filter((d) => d.isVerified).length} / {item.documents.length} Terverifikasi
                          </span>
                        </td>
                        <td class="py-3.5 px-4">
                          <span
                            class={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                              item.status === 'documents_verified'
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                                : item.status === 'documents_rejected'
                                  ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                                  : 'bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                            }`}
                          >
                            {item.status === 'documents_verified'
                              ? 'Terverifikasi'
                              : item.status === 'documents_rejected'
                                ? 'Ditolak'
                                : 'Submitted'}
                          </span>
                        </td>
                        <td class="py-3.5 px-4 text-right">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => openVerificationModal(item)}
                            class="rounded-full text-xs"
                          >
                            Verifikasi & UKT ➔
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

        {/* Modal Verifikasi & Penetapan UKT */}
        <Show when={selectedApp()}>
          <div class="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
            <div class="bg-white dark:bg-secondary-800 border border-secondary-200 dark:border-secondary-700 rounded-2xl max-w-2xl w-full p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
              <div class="flex items-center justify-between pb-3 border-b border-secondary-100 dark:border-secondary-700">
                <div>
                  <h3 class="text-lg font-bold text-ink dark:text-white">Verifikasi Administrasi & UKT</h3>
                  <p class="text-xs text-secondary-400 font-mono mt-0.5">
                    {selectedApp()?.noPendaftar} — {selectedApp()?.namaLengkap}
                  </p>
                </div>
                <button
                  onClick={() => setSelectedApp(null)}
                  class="text-secondary-400 hover:text-secondary-600 text-xl font-bold"
                >
                  ✕
                </button>
              </div>

              {/* Berkas / Dokumen Peserta */}
              <div class="mt-4 space-y-3">
                <h4 class="text-xs font-bold uppercase tracking-wider text-secondary-500">Berkas Terunggah</h4>
                <div class="space-y-2 max-h-40 overflow-y-auto pr-2">
                  <For each={selectedApp()?.documents || []}>
                    {(doc) => (
                      <div class="flex items-center justify-between p-2.5 rounded-xl border border-secondary-200/60 dark:border-secondary-700/60 bg-surface-subtle/50 text-xs">
                        <div class="flex items-center gap-2 truncate">
                          <span>📄</span>
                          <span class="font-medium text-ink dark:text-white truncate">
                            {doc.namaDokumen || doc.originalName || 'Dokumen Persyaratan'}
                          </span>
                        </div>
                        <div class="flex items-center gap-2">
                          <Show when={doc.fileLink}>
                            <a
                              href={doc.fileLink}
                              target="_blank"
                              rel="noreferrer"
                              class="text-action hover:underline font-medium"
                            >
                              Buka Link ↗
                            </a>
                          </Show>
                          <Show when={doc.filePath}>
                            <a
                              href={`${import.meta.env.VITE_API_URL || 'http://localhost:3000'}/admisi/documents/${doc.id}/file`}
                              target="_blank"
                              rel="noreferrer"
                              class="text-action hover:underline font-medium"
                            >
                              Unduh File ↗
                            </a>
                          </Show>
                          <span
                            class={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              doc.isVerified ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                            }`}
                          >
                            {doc.isVerified ? 'Valid' : 'Pending'}
                          </span>
                        </div>
                      </div>
                    )}
                  </For>
                </div>
              </div>

              <form onSubmit={handleSaveVerification} class="mt-6 space-y-4">
                {/* Keputusan Berkas Administrasi */}
                <div class="grid grid-cols-2 gap-4">
                  <div>
                    <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                      Status Kelayakan Berkas
                    </label>
                    <select
                      value={newStatus()}
                      onChange={(e) =>
                        setNewStatus(e.currentTarget.value as 'TERVERIFIKASI' | 'DITOLAK' | 'MENUNGGU_VERIFIKASI')
                      }
                      class="w-full text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2.5"
                    >
                      <option value="TERVERIFIKASI">Terverifikasi (Lolos Administrasi)</option>
                      <option value="DITOLAK">Ditolak / Berkas Tidak Memenuhi Syarat</option>
                      <option value="MENUNGGU_VERIFIKASI">Menunggu Perbaikan Berkas</option>
                    </select>
                  </div>

                  <div>
                    <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                      Status Biaya Pendaftaran
                    </label>
                    <label class="flex items-center gap-2 mt-2 text-sm text-ink dark:text-white">
                      <input
                        type="checkbox"
                        checked={isBiayaLunas()}
                        onChange={(e) => setIsBiayaLunas(e.currentTarget.checked)}
                        class="w-4 h-4 rounded text-action"
                      />
                      <span>Tandai Biaya Pendaftaran Lunas</span>
                    </label>
                  </div>
                </div>

                {/* Input & Verifikasi Nilai Rapor oleh Admin */}
                <div class="border-t border-secondary-100 dark:border-secondary-700 pt-4">
                  <div class="flex items-center justify-between mb-3">
                    <div>
                      <h4 class="text-xs font-bold uppercase tracking-wider text-secondary-500">
                        Penilaian & Verifikasi Nilai Rapor (Admin)
                      </h4>
                      <p class="text-[11px] text-secondary-400">
                        Input mata pelajaran dan nilai (0-100) sesuai berkas scan rapor yang dilampirkan pendaftar
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReportGrades((prev) => [...prev, { namaMapel: '', nilai: '', catatan: '' }])}
                      class="text-xs text-primary font-semibold hover:underline cursor-pointer"
                    >
                      + Tambah Mapel
                    </button>
                  </div>

                  <Show when={loadingGrades()}>
                    <div class="text-xs text-secondary-400 py-2">Memuat data nilai rapor...</div>
                  </Show>

                  <Show when={!loadingGrades()}>
                    <div class="space-y-2">
                      <For each={reportGrades()}>
                        {(g, idx) => (
                          <div class="flex items-center gap-2">
                            <input
                              type="text"
                              placeholder="Nama Mapel (misal: Matematika)"
                              value={g.namaMapel}
                              onInput={(e) => {
                                const val = e.currentTarget.value;
                                setReportGrades((prev) =>
                                  prev.map((item, i) => (i === idx() ? { ...item, namaMapel: val } : item)),
                                );
                              }}
                              class="flex-1 text-xs rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2"
                            />
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              max="100"
                              placeholder="Nilai (0-100)"
                              value={g.nilai}
                              onInput={(e) => {
                                const val = e.currentTarget.value;
                                setReportGrades((prev) =>
                                  prev.map((item, i) => (i === idx() ? { ...item, nilai: val } : item)),
                                );
                              }}
                              class="w-28 text-xs font-semibold rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2 text-right"
                            />
                            <button
                              type="button"
                              onClick={() => setReportGrades((prev) => prev.filter((_, i) => i !== idx()))}
                              class="text-xs text-rose-500 hover:text-rose-700 px-1 py-1 rounded"
                              title="Hapus baris mapel"
                            >
                              ✕
                            </button>
                          </div>
                        )}
                      </For>

                      {(() => {
                        const filled = reportGrades().filter((g) => g.nilai !== '' && !Number.isNaN(Number(g.nilai)));
                        if (filled.length === 0) return null;
                        const avg = filled.reduce((acc, curr) => acc + Number(curr.nilai), 0) / filled.length;
                        return (
                          <div class="flex items-center justify-between text-xs font-semibold px-2 py-1.5 bg-secondary-50 dark:bg-secondary-800/60 rounded-lg text-secondary-700 dark:text-secondary-300">
                            <span>Rata-rata Nilai Rapor ({filled.length} Mapel)</span>
                            <span class="text-primary font-mono text-sm">{avg.toFixed(2)}</span>
                          </div>
                        );
                      })()}
                    </div>
                  </Show>
                </div>

                {/* Input & Verifikasi Nilai Rapor oleh Admin */}
                <div class="border-t border-secondary-100 dark:border-secondary-700 pt-4">
                  <div class="flex items-center justify-between mb-3">
                    <div>
                      <h4 class="text-xs font-bold uppercase tracking-wider text-secondary-500">
                        Penilaian & Verifikasi Nilai Rapor (Admin)
                      </h4>
                      <p class="text-[11px] text-secondary-400">
                        Input mata pelajaran dan nilai (0-100) sesuai berkas scan rapor yang dilampirkan pendaftar
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setReportGrades((prev) => [...prev, { namaMapel: '', nilai: '', catatan: '' }])
                      }
                      class="text-xs text-primary font-semibold hover:underline cursor-pointer"
                    >
                      + Tambah Mapel
                    </button>
                  </div>

                  <Show when={loadingGrades()}>
                    <div class="text-xs text-secondary-400 py-2">Memuat data nilai rapor...</div>
                  </Show>

                  <Show when={!loadingGrades()}>
                    <div class="space-y-2">
                      <For each={reportGrades()}>
                        {(g, idx) => (
                          <div class="flex items-center gap-2">
                            <input
                              type="text"
                              placeholder="Nama Mapel (misal: Matematika)"
                              value={g.namaMapel}
                              onInput={(e) => {
                                const val = e.currentTarget.value;
                                setReportGrades((prev) =>
                                  prev.map((item, i) => (i === idx() ? { ...item, namaMapel: val } : item)),
                                );
                              }}
                              class="flex-1 text-xs rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2"
                            />
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              max="100"
                              placeholder="Nilai (0-100)"
                              value={g.nilai}
                              onInput={(e) => {
                                const val = e.currentTarget.value;
                                setReportGrades((prev) =>
                                  prev.map((item, i) => (i === idx() ? { ...item, nilai: val } : item)),
                                );
                              }}
                              class="w-28 text-xs font-semibold rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2 text-right"
                            />
                            <button
                              type="button"
                              onClick={() => setReportGrades((prev) => prev.filter((_, i) => i !== idx()))}
                              class="text-xs text-rose-500 hover:text-rose-700 px-1 py-1 rounded"
                              title="Hapus baris mapel"
                            >
                              ✕
                            </button>
                          </div>
                        )}
                      </For>

                      {(() => {
                        const filled = reportGrades().filter(
                          (g) => g.nilai !== '' && !Number.isNaN(Number(g.nilai)),
                        );
                        if (filled.length === 0) return null;
                        const avg =
                          filled.reduce((acc, curr) => acc + Number(curr.nilai), 0) / filled.length;
                        return (
                          <div class="flex items-center justify-between text-xs font-semibold px-2 py-1.5 bg-secondary-50 dark:bg-secondary-800/60 rounded-lg text-secondary-700 dark:text-secondary-300">
                            <span>Rata-rata Nilai Rapor ({filled.length} Mapel)</span>
                            <span class="text-primary font-mono text-sm">{avg.toFixed(2)}</span>
                          </div>
                        );
                      })()}
                    </div>
                  </Show>
                </div>

                {/* Penetapan Kategori & Besaran UKT */}
                <div class="border-t border-secondary-100 dark:border-secondary-700 pt-4">
                  <h4 class="text-xs font-bold uppercase tracking-wider text-secondary-500 mb-3">
                    Penetapan Uang Kuliah Tunggal (UKT)
                  </h4>
                  <div class="grid grid-cols-2 gap-4">
                    <div>
                      <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                        Kategori UKT
                      </label>
                      <input
                        type="text"
                        placeholder="Contoh: UKT 1, UKT 2, BPP Penuh, Beasiswa PT Vale"
                        value={uktKategori()}
                        onInput={(e) => setUktKategori(e.currentTarget.value)}
                        class="w-full text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2.5"
                      />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                        Nominal UKT (Rp)
                      </label>
                      <input
                        type="number"
                        placeholder="0"
                        value={uktNominal()}
                        onInput={(e) => setUktNominal(e.currentTarget.value)}
                        class="w-full text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2.5"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                    Catatan Penetapan UKT
                  </label>
                  <input
                    type="text"
                    placeholder="Berdasarkan verifikasi slip penghasilan orang tua dan rekening listrik..."
                    value={catatanUkt()}
                    onInput={(e) => setCatatanUkt(e.currentTarget.value)}
                    class="w-full text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2.5"
                  />
                </div>

                <div>
                  <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1">
                    Catatan Verifikator untuk Peserta
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Catatan ini akan ditampilkan secara transparan di dashboard calon mahasiswa..."
                    value={catatanAdmin()}
                    onInput={(e) => setCatatanAdmin(e.currentTarget.value)}
                    class="w-full text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2.5"
                  />
                </div>

                <div class="flex justify-end gap-2 pt-3 border-t border-secondary-100 dark:border-secondary-700">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setSelectedApp(null)}
                    disabled={saving()}
                  >
                    Batal
                  </Button>
                  <Button type="submit" size="sm" disabled={saving()}>
                    {saving() ? 'Menyimpan...' : 'Simpan Verifikasi & UKT'}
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
