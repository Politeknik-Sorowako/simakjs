import { createResource, createSignal, For, Show } from 'solid-js';
import { MainLayout } from '../components/MainLayout';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Tabs } from '../components/ui/Tabs';
import { useToast } from '../contexts/ToastContext';
import {
  type JenisTransaksi,
  type JenisTransaksiKelompok,
  type JenisTransaksiRefType,
  jenisTransaksiController,
  type PaymentKategori,
  type RekeningPembayaran as RekeningItem,
  rekeningController,
  type StatementImportSummary,
  statementImportController,
} from '../controllers/paymentMasterController';

type TabKey = 'rekening' | 'jenis' | 'mutasi';

const KATEGORI_LABEL: Record<PaymentKategori, string> = {
  ukt: 'UKT',
  pmb_pendaftaran: 'PMB Pendaftaran',
  pmb_daftar_ulang: 'PMB Daftar Ulang',
};

const REF_TYPE_LABEL: Record<JenisTransaksiRefType, string> = {
  tagihan: 'Tagihan',
  application: 'Application',
  mahasiswa: 'Mahasiswa',
  none: 'Tanpa Referensi',
};

const KELOMPOK_LABEL: Record<JenisTransaksiKelompok, string> = {
  ukt: 'UKT',
  pmb: 'PMB',
  lainnya: 'Lainnya',
};

const CLASSIFICATION_VARIANT: Record<
  StatementImportSummary['results'][number]['classification'],
  'success' | 'warning' | 'danger' | 'default'
> = {
  matched: 'success',
  unmatched: 'warning',
  mismatch: 'danger',
  error: 'danger',
};

export default function RekeningPembayaranPage() {
  const toast = useToast();
  const [tab, setTab] = createSignal<TabKey>('rekening');

  // ─── Rekening ────────────────────────────────────────────────────────────
  const [rekeningRes, { refetch: refetchRekening }] = createResource(() => rekeningController.getAll());
  const rekenings = () => rekeningRes()?.data ?? [];

  const [showRekeningForm, setShowRekeningForm] = createSignal(false);
  const [editingRekening, setEditingRekening] = createSignal<RekeningItem | null>(null);
  const [formKategori, setFormKategori] = createSignal<PaymentKategori>('ukt');
  const [formNama, setFormNama] = createSignal('');
  const [formNomor, setFormNomor] = createSignal('');
  const [formBank, setFormBank] = createSignal('');
  const [formMerchantId, setFormMerchantId] = createSignal('');
  const [formVaPrefix, setFormVaPrefix] = createSignal('');
  const [formAktif, setFormAktif] = createSignal(true);
  const [savingRekening, setSavingRekening] = createSignal(false);

  const openCreateRekening = () => {
    setEditingRekening(null);
    setFormKategori('ukt');
    setFormNama('');
    setFormNomor('');
    setFormBank('');
    setFormMerchantId('');
    setFormVaPrefix('');
    setFormAktif(true);
    setShowRekeningForm(true);
  };

  const openEditRekening = (item: RekeningItem) => {
    setEditingRekening(item);
    setFormKategori(item.kategori);
    setFormNama(item.namaRekening);
    setFormNomor(item.nomorRekening);
    setFormBank(item.bank);
    setFormMerchantId(item.merchantId ?? '');
    setFormVaPrefix(item.vaPrefix ?? '');
    setFormAktif(item.isActive);
    setShowRekeningForm(true);
  };

  const submitRekening = async (e: Event) => {
    e.preventDefault();
    setSavingRekening(true);
    try {
      const payload = {
        kategori: formKategori(),
        namaRekening: formNama().trim(),
        nomorRekening: formNomor().trim(),
        bank: formBank().trim(),
        merchantId: formMerchantId().trim() || null,
        vaPrefix: formVaPrefix().trim() || null,
        isActive: formAktif(),
      };
      if (editingRekening()) {
        await rekeningController.update(editingRekening()!.id, payload);
        toast.showToast('Rekening pembayaran berhasil diperbarui', 'success');
      } else {
        await rekeningController.create(payload);
        toast.showToast('Rekening pembayaran berhasil ditambahkan', 'success');
      }
      setShowRekeningForm(false);
      await refetchRekening();
    } catch (err: unknown) {
      toast.showToast(err instanceof Error ? err.message : 'Gagal menyimpan rekening pembayaran', 'error');
    } finally {
      setSavingRekening(false);
    }
  };

  const toggleRekening = async (item: RekeningItem) => {
    try {
      await rekeningController.update(item.id, { isActive: !item.isActive });
      toast.showToast(item.isActive ? 'Rekening dinonaktifkan' : 'Rekening diaktifkan', 'success');
      await refetchRekening();
    } catch (err: unknown) {
      toast.showToast(err instanceof Error ? err.message : 'Gagal mengubah status rekening', 'error');
    }
  };

  const hapusRekening = async (item: RekeningItem) => {
    if (!confirm(`Hapus rekening ${KATEGORI_LABEL[item.kategori]} — ${item.namaRekening}?`)) return;
    try {
      await rekeningController.delete(item.id);
      toast.showToast('Rekening pembayaran dihapus', 'success');
      await refetchRekening();
    } catch (err: unknown) {
      toast.showToast(err instanceof Error ? err.message : 'Gagal menghapus rekening', 'error');
    }
  };

  // ─── Jenis Transaksi ────────────────────────────────────────────────────
  const [jenisRes, { refetch: refetchJenis }] = createResource(() => jenisTransaksiController.getAll());
  const jenisList = () => jenisRes()?.data ?? [];

  const [showJenisForm, setShowJenisForm] = createSignal(false);
  const [editingJenis, setEditingJenis] = createSignal<JenisTransaksi | null>(null);
  const [formKode, setFormKode] = createSignal('');
  const [formJenisNama, setFormJenisNama] = createSignal('');
  const [formRefType, setFormRefType] = createSignal<JenisTransaksiRefType>('none');
  const [formKelompok, setFormKelompok] = createSignal<JenisTransaksiKelompok>('lainnya');
  const [formJenisAktif, setFormJenisAktif] = createSignal(true);
  const [savingJenis, setSavingJenis] = createSignal(false);

  const openCreateJenis = () => {
    setEditingJenis(null);
    setFormKode('');
    setFormJenisNama('');
    setFormRefType('none');
    setFormKelompok('lainnya');
    setFormJenisAktif(true);
    setShowJenisForm(true);
  };

  const openEditJenis = (item: JenisTransaksi) => {
    setEditingJenis(item);
    setFormKode(item.kode);
    setFormJenisNama(item.nama);
    setFormRefType(item.refType);
    setFormKelompok(item.kelompok);
    setFormJenisAktif(item.isActive);
    setShowJenisForm(true);
  };

  const submitJenis = async (e: Event) => {
    e.preventDefault();
    setSavingJenis(true);
    try {
      if (editingJenis()) {
        await jenisTransaksiController.update(editingJenis()!.id, {
          ...(editingJenis()!.isSystem ? {} : { kode: formKode().trim().toLowerCase() }),
          nama: formJenisNama().trim(),
          refType: formRefType(),
          kelompok: formKelompok(),
          isActive: formJenisAktif(),
        });
        toast.showToast('Jenis transaksi berhasil diperbarui', 'success');
      } else {
        await jenisTransaksiController.create({
          kode: formKode().trim().toLowerCase(),
          nama: formJenisNama().trim(),
          refType: formRefType(),
          kelompok: formKelompok(),
          isActive: formJenisAktif(),
        });
        toast.showToast('Jenis transaksi berhasil ditambahkan', 'success');
      }
      setShowJenisForm(false);
      await refetchJenis();
    } catch (err: unknown) {
      toast.showToast(err instanceof Error ? err.message : 'Gagal menyimpan jenis transaksi', 'error');
    } finally {
      setSavingJenis(false);
    }
  };

  const toggleJenis = async (item: JenisTransaksi) => {
    try {
      await jenisTransaksiController.update(item.id, { isActive: !item.isActive });
      toast.showToast(item.isActive ? 'Jenis transaksi dinonaktifkan' : 'Jenis transaksi diaktifkan', 'success');
      await refetchJenis();
    } catch (err: unknown) {
      toast.showToast(err instanceof Error ? err.message : 'Gagal mengubah status jenis transaksi', 'error');
    }
  };

  const hapusJenis = async (item: JenisTransaksi) => {
    if (!confirm(`Hapus jenis transaksi ${item.nama} (${item.kode})?`)) return;
    try {
      await jenisTransaksiController.delete(item.id);
      toast.showToast('Jenis transaksi dihapus', 'success');
      await refetchJenis();
    } catch (err: unknown) {
      toast.showToast(err instanceof Error ? err.message : 'Gagal menghapus jenis transaksi', 'error');
    }
  };

  // ─── Impor Mutasi ───────────────────────────────────────────────────────
  const [selectedRekeningId, setSelectedRekeningId] = createSignal('');
  const [csvContent, setCsvContent] = createSignal('');
  const [csvFileName, setCsvFileName] = createSignal('');
  const [importing, setImporting] = createSignal(false);
  const [progress, setProgress] = createSignal(0);
  const [importSummary, setImportSummary] = createSignal<StatementImportSummary | null>(null);
  const [historyRes, { refetch: refetchHistory }] = createResource(() => statementImportController.getHistory());
  const history = () => historyRes()?.data ?? [];

  const handleFileChange = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setCsvFileName(file.name);
      setCsvContent(text);
      setProgress(0);
    } catch (err: unknown) {
      toast.showToast(err instanceof Error ? err.message : 'Gagal membaca berkas CSV', 'error');
      setCsvFileName('');
      setCsvContent('');
    }
  };

  const submitImport = async (e: Event) => {
    e.preventDefault();
    if (!selectedRekeningId()) {
      toast.showToast('Pilih rekening tujuan terlebih dahulu', 'info');
      return;
    }
    if (!csvContent().trim()) {
      toast.showToast('Pilih atau tempel file CSV mutasi terlebih dahulu', 'info');
      return;
    }
    setImporting(true);
    setProgress(20);
    setImportSummary(null);
    try {
      setProgress(45);
      const res = await statementImportController.import({
        rekeningId: Number(selectedRekeningId()),
        fileName: csvFileName() || undefined,
        content: csvContent(),
      });
      setProgress(100);
      setImportSummary(res.data);
      toast.showToast(`Impor selesai: ${res.data.matched} cocok, ${res.data.unmatched} belum cocok`, 'success');
      await refetchHistory();
    } catch (err: unknown) {
      setProgress(0);
      toast.showToast(err instanceof Error ? err.message : 'Gagal mengimpor mutasi', 'error');
    } finally {
      setImporting(false);
    }
  };

  const TABS: { key: TabKey; label: string }[] = [
    { key: 'rekening', label: 'Rekening UKT & PMB' },
    { key: 'jenis', label: 'Jenis Transaksi' },
    { key: 'mutasi', label: 'Impor Mutasi' },
  ];

  return (
    <MainLayout>
      <div class="mx-auto max-w-6xl">
        <div class="mb-6">
          <h1 class="font-heading text-display font-semibold tracking-tight text-ink dark:text-white">
            Rekening & Pembayaran
          </h1>
          <p class="mt-1 max-w-2xl text-caption text-secondary-500 dark:text-secondary-400">
            Atur rekening tujuan UKT dan PMB, kategori transaksi dinamis, serta impor mutasi bank CSV untuk
            rekonsiliasi.
          </p>
        </div>

        <div class="mb-6">
          <Tabs active={tab()} onChange={(key) => setTab(key as TabKey)} tabs={TABS} size="lg" />
        </div>

        <Show when={tab() === 'rekening'}>
          <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p class="text-caption text-secondary-500 dark:text-secondary-400">
              Satu rekening per kategori. Nominal pembayaran masuk akan diarahkan ke rekening kategori terkait.
            </p>
            <Button onClick={openCreateRekening}>Tambah Rekening</Button>
          </div>

          <Show
            when={rekenings().length > 0}
            fallback={
              <Card padding="lg" class="text-center">
                <p class="text-body text-secondary-600 dark:text-secondary-300">Belum ada rekening pembayaran.</p>
                <p class="mt-1 text-caption text-secondary-400">
                  Tambahkan rekening UKT dan PMB agar transaksi tercatat ke rekening yang tepat.
                </p>
              </Card>
            }
          >
            <div class="grid gap-4 md:grid-cols-2">
              <For each={rekenings()}>
                {(item) => (
                  <Card padding="lg" class="flex flex-col gap-4">
                    <div class="flex items-start justify-between gap-3">
                      <div class="min-w-0">
                        <div class="flex flex-wrap items-center gap-2">
                          <Badge variant="accent">{KATEGORI_LABEL[item.kategori]}</Badge>
                          <Badge variant={item.isActive ? 'success' : 'warning'}>
                            {item.isActive ? 'Aktif' : 'Nonaktif'}
                          </Badge>
                          <Show when={item.provider}>
                            <Badge variant="default">{item.provider}</Badge>
                          </Show>
                        </div>
                        <h2 class="mt-2 truncate font-heading text-section font-semibold text-ink dark:text-white">
                          {item.namaRekening}
                        </h2>
                        <p class="mt-1 text-body text-secondary-600 dark:text-secondary-300">
                          {item.bank} · <span class="font-mono">{item.nomorRekening}</span>
                        </p>
                      </div>
                    </div>

                    <div class="grid grid-cols-2 gap-3 border-t border-hairline pt-4 text-caption dark:border-secondary-800">
                      <div>
                        <p class="text-secondary-400">Merchant ID</p>
                        <p class="mt-0.5 font-mono text-secondary-700 dark:text-secondary-200">
                          {item.merchantId || '—'}
                        </p>
                      </div>
                      <div>
                        <p class="text-secondary-400">VA Prefix</p>
                        <p class="mt-0.5 font-mono text-secondary-700 dark:text-secondary-200">
                          {item.vaPrefix || '—'}
                        </p>
                      </div>
                    </div>

                    <div class="flex flex-wrap items-center gap-2 border-t border-hairline pt-4 dark:border-secondary-800">
                      <Button size="sm" variant="secondary" onClick={() => openEditRekening(item)}>
                        Edit
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => toggleRekening(item)}>
                        {item.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => hapusRekening(item)}>
                        Hapus
                      </Button>
                    </div>
                  </Card>
                )}
              </For>
            </div>
          </Show>
        </Show>

        <Show when={tab() === 'jenis'}>
          <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p class="text-caption text-secondary-500 dark:text-secondary-400">
              Master kategori transaksi (dinamis). Jenis bawaan sistem tidak dapat dihapus, tetapi dapat dinonaktifkan.
            </p>
            <Button onClick={openCreateJenis}>Tambah Jenis Transaksi</Button>
          </div>

          <Card padding="none" class="overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left text-caption">
                <thead class="border-b border-hairline bg-pearl text-secondary-500 dark:border-secondary-800 dark:bg-secondary-900/40">
                  <tr>
                    <th class="px-5 py-3 font-semibold">Kode</th>
                    <th class="px-5 py-3 font-semibold">Nama</th>
                    <th class="px-5 py-3 font-semibold">Kelompok</th>
                    <th class="px-5 py-3 font-semibold">Referensi</th>
                    <th class="px-5 py-3 font-semibold">Status</th>
                    <th class="px-5 py-3 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  <For each={jenisList()}>
                    {(item) => (
                      <tr class="border-b border-hairline last:border-0 dark:border-secondary-800">
                        <td class="px-5 py-3.5 font-mono text-secondary-700 dark:text-secondary-200">
                          <span class="inline-flex items-center gap-2">
                            {item.kode}
                            <Show when={item.isSystem}>
                              <Badge variant="info" size="sm">
                                Sistem
                              </Badge>
                            </Show>
                          </span>
                        </td>
                        <td class="px-5 py-3.5 font-semibold text-ink dark:text-white">{item.nama}</td>
                        <td class="px-5 py-3.5">{KELOMPOK_LABEL[item.kelompok] ?? item.kelompok}</td>
                        <td class="px-5 py-3.5">{REF_TYPE_LABEL[item.refType] ?? item.refType}</td>
                        <td class="px-5 py-3.5">
                          <Badge variant={item.isActive ? 'success' : 'warning'}>
                            {item.isActive ? 'Aktif' : 'Nonaktif'}
                          </Badge>
                        </td>
                        <td class="px-5 py-3.5">
                          <div class="flex justify-end gap-2">
                            <Button size="sm" variant="secondary" onClick={() => openEditJenis(item)}>
                              Edit
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => toggleJenis(item)}>
                              {item.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                            </Button>
                            <Show when={!item.isSystem}>
                              <Button size="sm" variant="danger" onClick={() => hapusJenis(item)}>
                                Hapus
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
          </Card>
        </Show>

        <Show when={tab() === 'mutasi'}>
          <div class="grid gap-6 lg:grid-cols-3">
            <div class="lg:col-span-2">
              <Card padding="lg">
                <h2 class="font-heading text-section font-semibold text-ink dark:text-white">Unggah Mutasi CSV</h2>
                <p class="mt-1 text-caption text-secondary-500 dark:text-secondary-400">
                  Format kolom: <span class="font-mono">tanggal, va_number, nominal, status</span> (opsional{' '}
                  <span class="font-mono">direction, berita</span>). Newline di dalam tanda kutip didukung.
                </p>

                <form onSubmit={submitImport} class="mt-5 space-y-4">
                  <div class="flex flex-col gap-1.5">
                    <label
                      for="mutasi-rekening"
                      class="text-caption font-semibold uppercase tracking-wider text-secondary-600 dark:text-secondary-400"
                    >
                      Rekening Tujuan
                    </label>
                    <select
                      id="mutasi-rekening"
                      value={selectedRekeningId()}
                      onChange={(e) => setSelectedRekeningId(e.currentTarget.value)}
                      class="w-full rounded-xl border border-secondary-200 bg-white px-4 py-2.5 text-table text-secondary-800 dark:border-secondary-700 dark:bg-secondary-900 dark:text-secondary-100"
                    >
                      <option value="">— Pilih rekening —</option>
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
                      for="mutasi-file"
                      class="text-caption font-semibold uppercase tracking-wider text-secondary-600 dark:text-secondary-400"
                    >
                      Berkas CSV
                    </label>
                    <input
                      id="mutasi-file"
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
                      for="mutasi-paste"
                      class="text-caption font-semibold uppercase tracking-wider text-secondary-600 dark:text-secondary-400"
                    >
                      atau Tempel Isi CSV
                    </label>
                    <textarea
                      id="mutasi-paste"
                      rows={6}
                      value={csvContent()}
                      onInput={(e) => {
                        setCsvContent(e.currentTarget.value);
                        setCsvFileName('tempel.csv');
                        setProgress(0);
                      }}
                      placeholder="tanggal,va_number,nominal,status&#10;2026-01-15,8910123456,1500000,berhasil"
                      class="w-full rounded-xl border border-secondary-200 bg-white px-4 py-3 font-mono text-caption text-secondary-800 outline-none transition focus:border-action focus:ring-2 focus:ring-action-focus/20 dark:border-secondary-700 dark:bg-secondary-900 dark:text-secondary-100"
                    />
                  </div>

                  <Show when={importing() || progress() > 0}>
                    <div class="space-y-1.5">
                      <div class="flex items-center justify-between text-fine text-secondary-500 dark:text-secondary-400">
                        <span>{importing() ? 'Memproses mutasi…' : 'Selesai diproses'}</span>
                        <span>{progress()}%</span>
                      </div>
                      <div class="h-2 overflow-hidden rounded-full bg-secondary-100 dark:bg-secondary-800">
                        <div
                          class="h-full rounded-full bg-action transition-all duration-300"
                          style={{ width: `${progress()}%` }}
                        />
                      </div>
                    </div>
                  </Show>

                  <div class="flex justify-end pt-1">
                    <Button type="submit" loading={importing()}>
                      Impor Mutasi
                    </Button>
                  </div>
                </form>
              </Card>

              <Show when={importSummary()}>
                {(summary) => (
                  <Card padding="lg" class="mt-6">
                    <div class="flex flex-wrap items-center justify-between gap-3">
                      <h2 class="font-heading text-section font-semibold text-ink dark:text-white">
                        Hasil Klasifikasi
                      </h2>
                      <span class="text-caption text-secondary-500 dark:text-secondary-400">
                        {summary().totalRows} baris diproses
                      </span>
                    </div>
                    <div class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div class="rounded-xl border border-hairline p-3 dark:border-secondary-800">
                        <p class="text-fine text-secondary-400">Cocok</p>
                        <p class="mt-1 text-title font-semibold text-success-700">{summary().matched}</p>
                      </div>
                      <div class="rounded-xl border border-hairline p-3 dark:border-secondary-800">
                        <p class="text-fine text-secondary-400">Belum Cocok</p>
                        <p class="mt-1 text-title font-semibold text-warning-700">{summary().unmatched}</p>
                      </div>
                      <div class="rounded-xl border border-hairline p-3 dark:border-secondary-800">
                        <p class="text-fine text-secondary-400">Selisih Nominal</p>
                        <p class="mt-1 text-title font-semibold text-danger-700">{summary().mismatch}</p>
                      </div>
                      <div class="rounded-xl border border-hairline p-3 dark:border-secondary-800">
                        <p class="text-fine text-secondary-400">Error</p>
                        <p class="mt-1 text-title font-semibold text-danger-700">{summary().error}</p>
                      </div>
                    </div>

                    <div class="mt-5 overflow-x-auto rounded-xl border border-hairline dark:border-secondary-800">
                      <table class="w-full text-left text-caption">
                        <thead class="border-b border-hairline bg-pearl text-secondary-500 dark:border-secondary-800 dark:bg-secondary-900/40">
                          <tr>
                            <th class="px-3 py-2.5 font-semibold">Baris</th>
                            <th class="px-3 py-2.5 font-semibold">Tanggal</th>
                            <th class="px-3 py-2.5 font-semibold">VA/Nomor</th>
                            <th class="px-3 py-2.5 text-right font-semibold">Nominal</th>
                            <th class="px-3 py-2.5 font-semibold">Status</th>
                            <th class="px-3 py-2.5 font-semibold">Keterangan</th>
                          </tr>
                        </thead>
                        <tbody>
                          <For each={summary().results}>
                            {(row) => (
                              <tr class="border-b border-hairline last:border-0 dark:border-secondary-800">
                                <td class="px-3 py-2.5 text-secondary-500">{row.row}</td>
                                <td class="px-3 py-2.5">{row.tanggal || '—'}</td>
                                <td class="px-3 py-2.5 font-mono">{row.vaNumber || '—'}</td>
                                <td class="px-3 py-2.5 text-right font-mono">
                                  {row.nominal !== null ? `Rp ${row.nominal.toLocaleString('id-ID')}` : '—'}
                                </td>
                                <td class="px-3 py-2.5">
                                  <Badge variant={CLASSIFICATION_VARIANT[row.classification]}>
                                    {row.classification}
                                  </Badge>
                                </td>
                                <td class="px-3 py-2.5 text-secondary-600 dark:text-secondary-300">{row.message}</td>
                              </tr>
                            )}
                          </For>
                        </tbody>
                      </table>
                    </div>
                  </Card>
                )}
              </Show>
            </div>

            <div>
              <Card padding="lg">
                <h2 class="font-heading text-section font-semibold text-ink dark:text-white">Riwayat Impor</h2>
                <p class="mt-1 text-caption text-secondary-500 dark:text-secondary-400">
                  Disimpan untuk rekonsiliasi harian per rekening.
                </p>
                <Show
                  when={history().length > 0}
                  fallback={<p class="mt-4 text-caption text-secondary-400">Belum ada riwayat impor.</p>}
                >
                  <div class="mt-4 space-y-3">
                    <For each={history()}>
                      {(item) => (
                        <div class="border-b border-hairline pb-3 last:border-0 last:pb-0 dark:border-secondary-800">
                          <div class="flex items-center justify-between gap-2">
                            <p class="truncate text-caption font-semibold text-ink dark:text-white">
                              {item.fileName || 'mutasi.csv'}
                            </p>
                            <span class="shrink-0 text-fine text-secondary-400">
                              {new Date(item.createdAt).toLocaleDateString('id-ID')}
                            </span>
                          </div>
                          <p class="mt-1 text-fine text-secondary-500 dark:text-secondary-400">
                            {item.totalRows} baris · {item.matchedCount} cocok · {item.unmatchedCount} belum cocok ·{' '}
                            {item.mismatchCount} selisih · {item.errorCount} error
                          </p>
                        </div>
                      )}
                    </For>
                  </div>
                </Show>
              </Card>
            </div>
          </div>
        </Show>
      </div>

      {/* Modal Rekening */}
      <Modal
        show={showRekeningForm()}
        onClose={() => setShowRekeningForm(false)}
        title={editingRekening() ? 'Edit Rekening Pembayaran' : 'Tambah Rekening Pembayaran'}
      >
        <form onSubmit={submitRekening} class="space-y-4">
          <div class="flex flex-col gap-1.5">
            <label
              for="rekening-kategori"
              class="text-caption font-semibold uppercase tracking-wider text-secondary-600 dark:text-secondary-400"
            >
              Kategori
            </label>
            <select
              id="rekening-kategori"
              value={formKategori()}
              onChange={(e) => setFormKategori(e.currentTarget.value as PaymentKategori)}
              class="w-full rounded-xl border border-secondary-200 bg-white px-4 py-2.5 text-table text-secondary-800 dark:border-secondary-700 dark:bg-secondary-900 dark:text-secondary-100"
            >
              <option value="ukt">UKT</option>
              <option value="pmb_pendaftaran">PMB Pendaftaran</option>
              <option value="pmb_daftar_ulang">PMB Daftar Ulang</option>
            </select>
          </div>
          <Input
            label="Nama Rekening"
            value={formNama()}
            onInput={(e) => setFormNama(e.currentTarget.value)}
            placeholder="mis. Rekening UKT Politeknik Sorowako"
            required
          />
          <Input
            label="Nomor Rekening"
            value={formNomor()}
            onInput={(e) => setFormNomor(e.currentTarget.value)}
            placeholder="1234567890"
            required
          />
          <Input
            label="Bank"
            value={formBank()}
            onInput={(e) => setFormBank(e.currentTarget.value)}
            placeholder="Bank Mandiri"
            required
          />
          <div class="grid gap-4 sm:grid-cols-2">
            <Input
              label="Merchant ID (opsional)"
              value={formMerchantId()}
              onInput={(e) => setFormMerchantId(e.currentTarget.value)}
              placeholder="Merchant / biller ID"
            />
            <Input
              label="VA Prefix (opsional)"
              value={formVaPrefix()}
              onInput={(e) => setFormVaPrefix(e.currentTarget.value)}
              placeholder="8910"
            />
          </div>
          <label class="flex items-center gap-2 text-caption text-secondary-600 dark:text-secondary-300">
            <input
              type="checkbox"
              checked={formAktif()}
              onChange={(e) => setFormAktif(e.currentTarget.checked)}
              class="h-4 w-4 rounded border-secondary-300 text-action focus:ring-action"
            />
            Rekening aktif
          </label>
          <div class="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setShowRekeningForm(false)}>
              Batal
            </Button>
            <Button type="submit" loading={savingRekening()}>
              Simpan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Jenis Transaksi */}
      <Modal
        show={showJenisForm()}
        onClose={() => setShowJenisForm(false)}
        title={editingJenis() ? 'Edit Jenis Transaksi' : 'Tambah Jenis Transaksi'}
      >
        <form onSubmit={submitJenis} class="space-y-4">
          <Input
            label="Kode"
            value={formKode()}
            onInput={(e) => setFormKode(e.currentTarget.value)}
            placeholder="mis. denda_skpi"
            disabled={Boolean(editingJenis()?.isSystem)}
            required
          />
          <Input
            label="Nama"
            value={formJenisNama()}
            onInput={(e) => setFormJenisNama(e.currentTarget.value)}
            placeholder="mis. Denda SKPI"
            required
          />
          <div class="grid gap-4 sm:grid-cols-2">
            <div class="flex flex-col gap-1.5">
              <label
                for="jenis-ref-type"
                class="text-caption font-semibold uppercase tracking-wider text-secondary-600 dark:text-secondary-400"
              >
                Tipe Referensi
              </label>
              <select
                id="jenis-ref-type"
                value={formRefType()}
                onChange={(e) => setFormRefType(e.currentTarget.value as JenisTransaksiRefType)}
                class="w-full rounded-xl border border-secondary-200 bg-white px-4 py-2.5 text-table text-secondary-800 dark:border-secondary-700 dark:bg-secondary-900 dark:text-secondary-100"
              >
                <option value="tagihan">Tagihan</option>
                <option value="application">Application</option>
                <option value="mahasiswa">Mahasiswa</option>
                <option value="none">Tanpa Referensi</option>
              </select>
            </div>
            <div class="flex flex-col gap-1.5">
              <label
                for="jenis-kelompok"
                class="text-caption font-semibold uppercase tracking-wider text-secondary-600 dark:text-secondary-400"
              >
                Kelompok
              </label>
              <select
                id="jenis-kelompok"
                value={formKelompok()}
                onChange={(e) => setFormKelompok(e.currentTarget.value as JenisTransaksiKelompok)}
                class="w-full rounded-xl border border-secondary-200 bg-white px-4 py-2.5 text-table text-secondary-800 dark:border-secondary-700 dark:bg-secondary-900 dark:text-secondary-100"
              >
                <option value="ukt">UKT</option>
                <option value="pmb">PMB</option>
                <option value="lainnya">Lainnya</option>
              </select>
            </div>
          </div>
          <label class="flex items-center gap-2 text-caption text-secondary-600 dark:text-secondary-300">
            <input
              type="checkbox"
              checked={formJenisAktif()}
              onChange={(e) => setFormJenisAktif(e.currentTarget.checked)}
              class="h-4 w-4 rounded border-secondary-300 text-action focus:ring-action"
            />
            Jenis transaksi aktif
          </label>
          <div class="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setShowJenisForm(false)}>
              Batal
            </Button>
            <Button type="submit" loading={savingJenis()}>
              Simpan
            </Button>
          </div>
        </form>
      </Modal>
    </MainLayout>
  );
}
