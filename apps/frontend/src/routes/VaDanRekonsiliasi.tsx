import { createResource, createSignal, For, Show } from 'solid-js';
import { MainLayout } from '../components/MainLayout';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Tabs } from '../components/ui/Tabs';
import { useToast } from '../contexts/ToastContext';
import { rekeningController } from '../controllers/paymentMasterController';
import {
  type PaymentKategori,
  type ReconciliationItem,
  reconciliationController,
  type UnmatchedQueueItem,
  type VaAllocationImportSummary,
  type VaAllocationItem,
  vaAllocationController,
} from '../controllers/vaReconciliationController';

type TabKey = 'va' | 'reconciliation';

const KATEGORI_LABEL: Record<PaymentKategori, string> = {
  ukt: 'UKT',
  pmb_pendaftaran: 'PMB Pendaftaran',
  pmb_daftar_ulang: 'PMB Daftar Ulang',
};

const RECON_STATUS_VARIANT: Record<ReconciliationItem['status'], 'success' | 'warning' | 'danger'> = {
  matched: 'success',
  unmatched: 'warning',
  mismatch: 'danger',
};

const IMPORT_STATUS_VARIANT: Record<
  VaAllocationImportSummary['results'][number]['status'],
  'success' | 'info' | 'danger'
> = {
  created: 'success',
  reactivated: 'info',
  error: 'danger',
};

function todayLocalDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function VaDanRekonsiliasiPage() {
  const toast = useToast();
  const [tab, setTab] = createSignal<TabKey>('va');

  const [rekeningRes] = createResource(() => rekeningController.getAll());
  const rekenings = () => rekeningRes()?.data ?? [];

  // ─── Alokasi VA ─────────────────────────────────────────────────────────
  const [vaSearch, setVaSearch] = createSignal('');
  const [vaStatus, setVaStatus] = createSignal('all');
  const [vaKategori, setVaKategori] = createSignal('all');

  const [allocRes, { refetch: refetchAlloc }] = createResource(
    () => ({ search: vaSearch(), status: vaStatus(), kategori: vaKategori() }),
    (filter) => vaAllocationController.getAll(filter).then((r) => r.data),
  );
  const allocations = () => allocRes() ?? [];

  const [importRekeningId, setImportRekeningId] = createSignal('');
  const [importKategori, setImportKategori] = createSignal<PaymentKategori | ''>('');
  const [csvContent, setCsvContent] = createSignal('');
  const [csvFileName, setCsvFileName] = createSignal('');
  const [importing, setImporting] = createSignal(false);
  const [importSummary, setImportSummary] = createSignal<VaAllocationImportSummary | null>(null);

  const handleFileChange = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setCsvFileName(file.name);
      setCsvContent(text);
    } catch (err: unknown) {
      toast.showToast(err instanceof Error ? err.message : 'Gagal membaca berkas CSV', 'error');
      setCsvFileName('');
      setCsvContent('');
    }
  };

  const submitImport = async (e: Event) => {
    e.preventDefault();
    if (!csvContent().trim()) {
      toast.showToast('Pilih atau tempel file CSV mapping VA terlebih dahulu', 'info');
      return;
    }
    setImporting(true);
    setImportSummary(null);
    try {
      const res = await vaAllocationController.importCsv({
        content: csvContent(),
        fileName: csvFileName() || undefined,
        rekeningId: importRekeningId() ? Number(importRekeningId()) : null,
        kategori: importKategori() ? (importKategori() as PaymentKategori) : null,
      });
      setImportSummary(res.data);
      toast.showToast(
        `Impor alokasi selesai: ${res.data.created} baru, ${res.data.reactivated} reaktivasi, ${res.data.failed} gagal`,
        res.data.failed > 0 ? 'info' : 'success',
      );
      await refetchAlloc();
    } catch (err: unknown) {
      toast.showToast(err instanceof Error ? err.message : 'Gagal mengimpor alokasi VA', 'error');
    } finally {
      setImporting(false);
    }
  };

  const releaseAllocation = async (item: VaAllocationItem) => {
    if (!confirm(`Rilis alokasi VA ${item.vaNumber}? VA tidak dapat dipakai untuk settle sampai diaktifkan kembali.`)) {
      return;
    }
    try {
      await vaAllocationController.release(item.id);
      toast.showToast(`Alokasi VA ${item.vaNumber} dirilis`, 'success');
      await refetchAlloc();
    } catch (err: unknown) {
      toast.showToast(err instanceof Error ? err.message : 'Gagal merilis alokasi VA', 'error');
    }
  };

  // ─── Rekonsiliasi ───────────────────────────────────────────────────────
  const [runTanggal, setRunTanggal] = createSignal(todayLocalDate());
  const [runRekeningId, setRunRekeningId] = createSignal('');
  const [running, setRunning] = createSignal(false);
  const [reconStatusFilter, setReconStatusFilter] = createSignal('all');

  const [reconRes, { refetch: refetchRecon }] = createResource(
    () => reconStatusFilter(),
    (status) => reconciliationController.getAll({ status }).then((r) => r.data),
  );
  const reconciliations = () => reconRes() ?? [];

  const [queueRes, { refetch: refetchQueue }] = createResource(() =>
    reconciliationController.getUnmatchedQueue().then((r) => r.data),
  );
  const queue = () => queueRes() ?? [];

  const runReconciliation = async (e: Event) => {
    e.preventDefault();
    setRunning(true);
    try {
      const res = await reconciliationController.run({
        tanggal: runTanggal(),
        rekeningId: runRekeningId() ? Number(runRekeningId()) : null,
      });
      toast.showToast(
        `Rekonsiliasi selesai untuk ${res.data.length} rekening`,
        res.data.some((row) => row.status !== 'matched') ? 'info' : 'success',
      );
      await Promise.all([refetchRecon(), refetchQueue()]);
    } catch (err: unknown) {
      toast.showToast(err instanceof Error ? err.message : 'Gagal menjalankan rekonsiliasi', 'error');
    } finally {
      setRunning(false);
    }
  };

  const matchQueueItem = async (item: UnmatchedQueueItem) => {
    if (item.source !== 'statement') return;
    try {
      await reconciliationController.matchRow(item.id);
      toast.showToast(`Baris mutasi VA ${item.vaNumber ?? '-'} dicocokkan`, 'success');
      await Promise.all([refetchQueue(), refetchRecon()]);
    } catch (err: unknown) {
      toast.showToast(err instanceof Error ? err.message : 'Gagal mencocokkan baris mutasi', 'error');
    }
  };

  const unmatchQueueItem = async (item: UnmatchedQueueItem) => {
    if (item.source !== 'statement') return;
    try {
      await reconciliationController.unmatchRow(item.id);
      toast.showToast(`Kecocokan baris mutasi VA ${item.vaNumber ?? '-'} dicabut`, 'success');
      await Promise.all([refetchQueue(), refetchRecon()]);
    } catch (err: unknown) {
      toast.showToast(err instanceof Error ? err.message : 'Gagal mencabut kecocokan baris mutasi', 'error');
    }
  };

  const TABS: { key: TabKey; label: string }[] = [
    { key: 'va', label: 'Alokasi Virtual Account' },
    { key: 'reconciliation', label: 'Rekonsiliasi Harian' },
  ];

  return (
    <MainLayout>
      <div class="mx-auto max-w-6xl">
        <div class="mb-6">
          <h1 class="font-heading text-display font-semibold tracking-tight text-ink dark:text-white">
            VA Statis & Rekonsiliasi
          </h1>
          <p class="mt-1 max-w-2xl text-caption text-secondary-500 dark:text-secondary-400">
            Kaitkan nomor Virtual Account statis ke NIM atau No Pendaftar, lalu jalankan rekonsiliasi harian per
            rekening untuk memastikan tidak ada pembayaran yang terlewat.
          </p>
        </div>

        <div class="mb-6">
          <Tabs active={tab()} onChange={(key) => setTab(key as TabKey)} tabs={TABS} size="lg" />
        </div>

        <Show when={tab() === 'va'}>
          <div class="space-y-6">
            <Card padding="lg">
              <h2 class="font-heading text-section font-semibold text-ink dark:text-white">Impor Mapping VA</h2>
              <p class="mt-1 text-caption text-secondary-500 dark:text-secondary-400">
                Format CSV: <span class="font-mono">va_number,nim</span> untuk UKT atau{' '}
                <span class="font-mono">va_number,no_pendaftar</span> untuk PMB. Kolom{' '}
                <span class="font-mono">kategori</span> opsional. Diproses per 50 baris dengan laporan error per baris.
              </p>

              <form onSubmit={submitImport} class="mt-5 space-y-4">
                <div class="grid gap-4 sm:grid-cols-2">
                  <div class="flex flex-col gap-1.5">
                    <label
                      for="va-import-rekening"
                      class="text-caption font-semibold uppercase tracking-wider text-secondary-600 dark:text-secondary-400"
                    >
                      Rekening Tujuan (opsional)
                    </label>
                    <select
                      id="va-import-rekening"
                      value={importRekeningId()}
                      onChange={(e) => setImportRekeningId(e.currentTarget.value)}
                      class="w-full rounded-xl border border-secondary-200 bg-white px-4 py-2.5 text-table text-secondary-800 dark:border-secondary-700 dark:bg-secondary-900 dark:text-secondary-100"
                    >
                      <option value="">— Otomatis per kategori —</option>
                      <For each={rekenings()}>
                        {(item) => (
                          <option value={item.id}>
                            {KATEGORI_LABEL[item.kategori]} · {item.namaRekening} ({item.bank})
                          </option>
                        )}
                      </For>
                    </select>
                  </div>
                  <div class="flex flex-col gap-1.5">
                    <label
                      for="va-import-kategori"
                      class="text-caption font-semibold uppercase tracking-wider text-secondary-600 dark:text-secondary-400"
                    >
                      Kategori Default (opsional)
                    </label>
                    <select
                      id="va-import-kategori"
                      value={importKategori()}
                      onChange={(e) => setImportKategori(e.currentTarget.value as PaymentKategori | '')}
                      class="w-full rounded-xl border border-secondary-200 bg-white px-4 py-2.5 text-table text-secondary-800 dark:border-secondary-700 dark:bg-secondary-900 dark:text-secondary-100"
                    >
                      <option value="">— Otomatis (NIM→UKT, No Pendaftar→PMB) —</option>
                      <option value="ukt">UKT</option>
                      <option value="pmb_pendaftaran">PMB Pendaftaran</option>
                      <option value="pmb_daftar_ulang">PMB Daftar Ulang</option>
                    </select>
                  </div>
                </div>

                <div class="flex flex-col gap-1.5">
                  <label
                    for="va-import-file"
                    class="text-caption font-semibold uppercase tracking-wider text-secondary-600 dark:text-secondary-400"
                  >
                    Berkas CSV
                  </label>
                  <input
                    id="va-import-file"
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleFileChange}
                    class="w-full cursor-pointer rounded-xl border border-hairline bg-white px-4 py-2.5 text-caption text-secondary-700 file:mr-3 file:rounded-full file:border-0 file:bg-action file:px-3.5 file:py-1.5 file:text-caption file:font-semibold file:text-white dark:border-secondary-700 dark:bg-secondary-900 dark:text-secondary-200"
                  />
                  <Show when={csvFileName()}>
                    <p class="text-fine text-secondary-400">Berkas terpilih: {csvFileName()}</p>
                  </Show>
                </div>

                <div class="flex flex-col gap-1.5">
                  <label
                    for="va-import-paste"
                    class="text-caption font-semibold uppercase tracking-wider text-secondary-600 dark:text-secondary-400"
                  >
                    atau Tempel Isi CSV
                  </label>
                  <textarea
                    id="va-import-paste"
                    rows={5}
                    value={csvContent()}
                    onInput={(e) => {
                      setCsvContent(e.currentTarget.value);
                      setCsvFileName('tempel.csv');
                    }}
                    placeholder="va_number,nim&#10;8910123456789012,T210001"
                    class="w-full rounded-xl border border-secondary-200 bg-white px-4 py-3 font-mono text-caption text-secondary-800 outline-none transition focus:border-action focus:ring-2 focus:ring-action-focus/20 dark:border-secondary-700 dark:bg-secondary-900 dark:text-secondary-100"
                  />
                </div>

                <div class="flex justify-end">
                  <Button type="submit" loading={importing()}>
                    Impor Mapping VA
                  </Button>
                </div>
              </form>

              <Show when={importSummary()}>
                {(summary) => (
                  <div class="mt-6 space-y-4 border-t border-hairline pt-5 dark:border-secondary-800">
                    <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div class="rounded-xl border border-hairline p-3 dark:border-secondary-800">
                        <p class="text-fine text-secondary-400">Total Baris</p>
                        <p class="mt-1 text-title font-semibold text-ink dark:text-white">{summary().totalRows}</p>
                      </div>
                      <div class="rounded-xl border border-hairline p-3 dark:border-secondary-800">
                        <p class="text-fine text-secondary-400">Baru</p>
                        <p class="mt-1 text-title font-semibold text-success-700">{summary().created}</p>
                      </div>
                      <div class="rounded-xl border border-hairline p-3 dark:border-secondary-800">
                        <p class="text-fine text-secondary-400">Reaktivasi</p>
                        <p class="mt-1 text-title font-semibold text-action">{summary().reactivated}</p>
                      </div>
                      <div class="rounded-xl border border-hairline p-3 dark:border-secondary-800">
                        <p class="text-fine text-secondary-400">Gagal</p>
                        <p class="mt-1 text-title font-semibold text-danger-700">{summary().failed}</p>
                      </div>
                    </div>

                    <div class="max-h-72 overflow-auto rounded-xl border border-hairline dark:border-secondary-800">
                      <table class="w-full text-left text-caption">
                        <thead class="sticky top-0 border-b border-hairline bg-pearl text-secondary-500 dark:border-secondary-800 dark:bg-secondary-900/60">
                          <tr>
                            <th class="px-3 py-2.5 font-semibold">Baris</th>
                            <th class="px-3 py-2.5 font-semibold">VA</th>
                            <th class="px-3 py-2.5 font-semibold">Identitas</th>
                            <th class="px-3 py-2.5 font-semibold">Status</th>
                            <th class="px-3 py-2.5 font-semibold">Keterangan</th>
                          </tr>
                        </thead>
                        <tbody>
                          <For each={summary().results}>
                            {(row) => (
                              <tr class="border-b border-hairline last:border-0 dark:border-secondary-800">
                                <td class="px-3 py-2.5 text-secondary-500">{row.row}</td>
                                <td class="px-3 py-2.5 font-mono">{row.vaNumber || '—'}</td>
                                <td class="px-3 py-2.5">
                                  {row.nim ? `NIM ${row.nim}` : row.noPendaftar ? `No. ${row.noPendaftar}` : '—'}
                                </td>
                                <td class="px-3 py-2.5">
                                  <Badge variant={IMPORT_STATUS_VARIANT[row.status]}>{row.status}</Badge>
                                </td>
                                <td class="px-3 py-2.5 text-secondary-600 dark:text-secondary-300">{row.message}</td>
                              </tr>
                            )}
                          </For>
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </Show>
            </Card>

            <Card padding="none" class="overflow-hidden">
              <div class="flex flex-wrap items-center justify-between gap-3 border-b border-hairline p-5 dark:border-secondary-800">
                <div>
                  <h2 class="font-heading text-section font-semibold text-ink dark:text-white">Tabel Alokasi VA</h2>
                  <p class="mt-0.5 text-caption text-secondary-500 dark:text-secondary-400">
                    {allocations().length} alokasi ditampilkan
                  </p>
                </div>
                <div class="flex flex-wrap items-center gap-2">
                  <input
                    type="search"
                    value={vaSearch()}
                    onInput={(e) => setVaSearch(e.currentTarget.value)}
                    placeholder="Cari VA, NIM, nama…"
                    class="w-48 rounded-full border border-secondary-200 bg-white px-4 py-2 text-caption text-secondary-800 outline-none focus:border-action focus:ring-2 focus:ring-action-focus/20 dark:border-secondary-700 dark:bg-secondary-900 dark:text-secondary-100"
                  />
                  <select
                    value={vaStatus()}
                    onChange={(e) => setVaStatus(e.currentTarget.value)}
                    class="rounded-full border border-secondary-200 bg-white px-3 py-2 text-caption text-secondary-700 dark:border-secondary-700 dark:bg-secondary-900 dark:text-secondary-200"
                  >
                    <option value="all">Semua status</option>
                    <option value="active">Aktif</option>
                    <option value="released">Dirilis</option>
                  </select>
                  <select
                    value={vaKategori()}
                    onChange={(e) => setVaKategori(e.currentTarget.value)}
                    class="rounded-full border border-secondary-200 bg-white px-3 py-2 text-caption text-secondary-700 dark:border-secondary-700 dark:bg-secondary-900 dark:text-secondary-200"
                  >
                    <option value="all">Semua kategori</option>
                    <option value="ukt">UKT</option>
                    <option value="pmb_pendaftaran">PMB Pendaftaran</option>
                    <option value="pmb_daftar_ulang">PMB Daftar Ulang</option>
                  </select>
                </div>
              </div>

              <Show
                when={allocations().length > 0}
                fallback={
                  <p class="p-8 text-center text-caption text-secondary-400">
                    Belum ada alokasi VA yang sesuai filter.
                  </p>
                }
              >
                <div class="overflow-x-auto">
                  <table class="w-full text-left text-caption">
                    <thead class="border-b border-hairline bg-pearl text-secondary-500 dark:border-secondary-800 dark:bg-secondary-900/40">
                      <tr>
                        <th class="px-5 py-3 font-semibold">Nomor VA</th>
                        <th class="px-5 py-3 font-semibold">Identitas</th>
                        <th class="px-5 py-3 font-semibold">Kategori</th>
                        <th class="px-5 py-3 font-semibold">Rekening</th>
                        <th class="px-5 py-3 font-semibold">Status</th>
                        <th class="px-5 py-3 text-right font-semibold">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      <For each={allocations()}>
                        {(item) => (
                          <tr class="border-b border-hairline last:border-0 dark:border-secondary-800">
                            <td class="px-5 py-3.5 font-mono text-secondary-800 dark:text-secondary-100">
                              {item.vaNumber}
                            </td>
                            <td class="px-5 py-3.5">
                              <Show
                                when={item.nim || item.noPendaftar}
                                fallback={<span class="text-secondary-400">—</span>}
                              >
                                <p class="font-semibold text-ink dark:text-white">
                                  {item.nim ? item.namaMahasiswa : item.namaPendaftar || '—'}
                                </p>
                                <p class="mt-0.5 font-mono text-fine text-secondary-500">
                                  {item.nim ? `NIM ${item.nim}` : `No. ${item.noPendaftar}`}
                                </p>
                              </Show>
                            </td>
                            <td class="px-5 py-3.5">
                              <Badge variant="accent">{KATEGORI_LABEL[item.kategori]}</Badge>
                            </td>
                            <td class="px-5 py-3.5 text-secondary-600 dark:text-secondary-300">
                              {item.namaRekening || '—'}
                            </td>
                            <td class="px-5 py-3.5">
                              <Badge variant={item.status === 'active' ? 'success' : 'warning'}>
                                {item.status === 'active' ? 'Aktif' : 'Dirilis'}
                              </Badge>
                            </td>
                            <td class="px-5 py-3.5">
                              <div class="flex justify-end gap-2">
                                <Show when={item.status === 'active'}>
                                  <Button size="sm" variant="ghost" onClick={() => releaseAllocation(item)}>
                                    Rilis
                                  </Button>
                                </Show>
                              </div>
                            </td>
                          </tr>
                        )}
                      </For>
                    </tbody>
                  </table>
                </div>
              </Show>
            </Card>
          </div>
        </Show>

        <Show when={tab() === 'reconciliation'}>
          <div class="space-y-6">
            <Card padding="lg">
              <h2 class="font-heading text-section font-semibold text-ink dark:text-white">
                Jalankan Rekonsiliasi Harian
              </h2>
              <p class="mt-1 text-caption text-secondary-500 dark:text-secondary-400">
                Bandingkan mutasi masuk yang diimpor dengan order pembayaran lunas per rekening pada tanggal terpilih.
              </p>
              <form onSubmit={runReconciliation} class="mt-5 flex flex-wrap items-end gap-3">
                <div class="flex flex-col gap-1.5">
                  <label
                    for="recon-tanggal"
                    class="text-caption font-semibold uppercase tracking-wider text-secondary-600 dark:text-secondary-400"
                  >
                    Tanggal
                  </label>
                  <input
                    id="recon-tanggal"
                    type="date"
                    value={runTanggal()}
                    onChange={(e) => setRunTanggal(e.currentTarget.value)}
                    class="rounded-xl border border-secondary-200 bg-white px-4 py-2.5 text-table text-secondary-800 dark:border-secondary-700 dark:bg-secondary-900 dark:text-secondary-100"
                    required
                  />
                </div>
                <div class="flex min-w-56 flex-1 flex-col gap-1.5">
                  <label
                    for="recon-rekening"
                    class="text-caption font-semibold uppercase tracking-wider text-secondary-600 dark:text-secondary-400"
                  >
                    Rekening
                  </label>
                  <select
                    id="recon-rekening"
                    value={runRekeningId()}
                    onChange={(e) => setRunRekeningId(e.currentTarget.value)}
                    class="w-full rounded-xl border border-secondary-200 bg-white px-4 py-2.5 text-table text-secondary-800 dark:border-secondary-700 dark:bg-secondary-900 dark:text-secondary-100"
                  >
                    <option value="">Semua rekening</option>
                    <For each={rekenings()}>
                      {(item) => (
                        <option value={item.id}>
                          {KATEGORI_LABEL[item.kategori]} · {item.namaRekening}
                        </option>
                      )}
                    </For>
                  </select>
                </div>
                <Button type="submit" loading={running()}>
                  Jalankan Rekonsiliasi
                </Button>
              </form>
            </Card>

            <Card padding="none" class="overflow-hidden">
              <div class="flex flex-wrap items-center justify-between gap-3 border-b border-hairline p-5 dark:border-secondary-800">
                <div>
                  <h2 class="font-heading text-section font-semibold text-ink dark:text-white">Rekap Harian</h2>
                  <p class="mt-0.5 text-caption text-secondary-500 dark:text-secondary-400">
                    Status matched, unmatched, atau mismatch per rekening per tanggal.
                  </p>
                </div>
                <select
                  value={reconStatusFilter()}
                  onChange={(e) => setReconStatusFilter(e.currentTarget.value)}
                  class="rounded-full border border-secondary-200 bg-white px-3 py-2 text-caption text-secondary-700 dark:border-secondary-700 dark:bg-secondary-900 dark:text-secondary-200"
                >
                  <option value="all">Semua status</option>
                  <option value="matched">Matched</option>
                  <option value="unmatched">Unmatched</option>
                  <option value="mismatch">Mismatch</option>
                </select>
              </div>

              <Show
                when={reconciliations().length > 0}
                fallback={
                  <p class="p-8 text-center text-caption text-secondary-400">
                    Belum ada hasil rekonsiliasi. Jalankan rekonsiliasi untuk tanggal tertentu.
                  </p>
                }
              >
                <div class="overflow-x-auto">
                  <table class="w-full text-left text-caption">
                    <thead class="border-b border-hairline bg-pearl text-secondary-500 dark:border-secondary-800 dark:bg-secondary-900/40">
                      <tr>
                        <th class="px-5 py-3 font-semibold">Tanggal</th>
                        <th class="px-5 py-3 font-semibold">Rekening</th>
                        <th class="px-5 py-3 text-right font-semibold">Saldo Awal</th>
                        <th class="px-5 py-3 text-right font-semibold">Masuk</th>
                        <th class="px-5 py-3 text-right font-semibold">Keluar</th>
                        <th class="px-5 py-3 text-right font-semibold">Selisih</th>
                        <th class="px-5 py-3 font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      <For each={reconciliations()}>
                        {(item) => (
                          <tr class="border-b border-hairline last:border-0 dark:border-secondary-800">
                            <td class="px-5 py-3.5 font-mono text-secondary-700 dark:text-secondary-200">
                              {item.tanggal}
                            </td>
                            <td class="px-5 py-3.5">
                              <p class="font-semibold text-ink dark:text-white">{item.namaRekening || '—'}</p>
                              <p class="mt-0.5 text-fine text-secondary-500">
                                {item.bankRekening || ''}
                                {item.catatan ? ` · ${item.catatan}` : ''}
                              </p>
                            </td>
                            <td class="px-5 py-3.5 text-right font-mono">
                              Rp {item.saldoAwal.toLocaleString('id-ID')}
                            </td>
                            <td class="px-5 py-3.5 text-right font-mono text-success-700">
                              Rp {item.totalMasuk.toLocaleString('id-ID')}
                            </td>
                            <td class="px-5 py-3.5 text-right font-mono text-secondary-600 dark:text-secondary-300">
                              Rp {item.totalKeluar.toLocaleString('id-ID')}
                            </td>
                            <td
                              class={`px-5 py-3.5 text-right font-mono ${
                                item.selisih === 0 ? 'text-secondary-600 dark:text-secondary-300' : 'text-danger-700'
                              }`}
                            >
                              Rp {item.selisih.toLocaleString('id-ID')}
                            </td>
                            <td class="px-5 py-3.5">
                              <Badge variant={RECON_STATUS_VARIANT[item.status]}>{item.status}</Badge>
                              <p class="mt-1 text-fine text-secondary-400">
                                {item.matchedCount} cocok · {item.unmatchedCount} belum · {item.mismatchCount} selisih
                              </p>
                            </td>
                          </tr>
                        )}
                      </For>
                    </tbody>
                  </table>
                </div>
              </Show>
            </Card>

            <Card padding="none" class="overflow-hidden">
              <div class="border-b border-hairline p-5 dark:border-secondary-800">
                <h2 class="font-heading text-section font-semibold text-ink dark:text-white">Antrean Belum Cocok</h2>
                <p class="mt-0.5 text-caption text-secondary-500 dark:text-secondary-400">
                  Mutasi unmatched/mismatch dan callback VA tak dikenal yang perlu ditindaklanjuti.
                </p>
              </div>
              <Show
                when={queue().length > 0}
                fallback={
                  <p class="p-8 text-center text-caption text-secondary-400">
                    Tidak ada transaksi di antrean rekonsiliasi.
                  </p>
                }
              >
                <div class="overflow-x-auto">
                  <table class="w-full text-left text-caption">
                    <thead class="border-b border-hairline bg-pearl text-secondary-500 dark:border-secondary-800 dark:bg-secondary-900/40">
                      <tr>
                        <th class="px-5 py-3 font-semibold">Sumber</th>
                        <th class="px-5 py-3 font-semibold">Tanggal</th>
                        <th class="px-5 py-3 font-semibold">VA / Nomor</th>
                        <th class="px-5 py-3 text-right font-semibold">Nominal</th>
                        <th class="px-5 py-3 font-semibold">Status</th>
                        <th class="px-5 py-3 font-semibold">Keterangan</th>
                        <th class="px-5 py-3 text-right font-semibold">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      <For each={queue()}>
                        {(item) => (
                          <tr class="border-b border-hairline last:border-0 dark:border-secondary-800">
                            <td class="px-5 py-3.5">
                              <Badge variant={item.source === 'statement' ? 'default' : 'warning'}>
                                {item.source === 'statement' ? 'Mutasi' : 'Callback VA'}
                              </Badge>
                            </td>
                            <td class="px-5 py-3.5 font-mono text-secondary-600 dark:text-secondary-300">
                              {item.tanggal || '—'}
                            </td>
                            <td class="px-5 py-3.5 font-mono">{item.vaNumber || '—'}</td>
                            <td class="px-5 py-3.5 text-right font-mono">
                              {item.nominal !== null ? `Rp ${item.nominal.toLocaleString('id-ID')}` : '—'}
                            </td>
                            <td class="px-5 py-3.5">
                              <Badge
                                variant={
                                  item.status === 'mismatch' || item.status === 'failed'
                                    ? 'danger'
                                    : item.status === 'unmatched'
                                      ? 'warning'
                                      : 'success'
                                }
                              >
                                {item.status}
                              </Badge>
                            </td>
                            <td class="max-w-xs px-5 py-3.5 text-secondary-600 dark:text-secondary-300">
                              {item.message || '—'}
                            </td>
                            <td class="px-5 py-3.5">
                              <div class="flex justify-end gap-2">
                                <Show when={item.source === 'statement'}>
                                  <Button size="sm" variant="secondary" onClick={() => matchQueueItem(item)}>
                                    Cocokkan
                                  </Button>
                                  <Show when={item.matchedOrderId !== null}>
                                    <Button size="sm" variant="ghost" onClick={() => unmatchQueueItem(item)}>
                                      Unmatch
                                    </Button>
                                  </Show>
                                </Show>
                              </div>
                            </td>
                          </tr>
                        )}
                      </For>
                    </tbody>
                  </table>
                </div>
              </Show>
            </Card>
          </div>
        </Show>
      </div>
    </MainLayout>
  );
}
