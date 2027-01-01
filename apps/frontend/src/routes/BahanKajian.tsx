import { createResource, createSignal, For, Show } from 'solid-js';
import { MainLayout } from '../components/MainLayout';
import { ProdiPeriodeFilter } from '../components/obe/ProdiPeriodeFilter';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Pagination } from '../components/ui/Pagination';
import { SortableHeader } from '../components/ui/SortableHeader';
import { Table } from '../components/ui/Table';
import { useWorkspace } from '../contexts/WorkspaceContext';
import {
  BahanKajianCplMapping,
  bahanKajianController,
  BahanKajian as IBahanKajian,
  ImportResult,
} from '../controllers/bahanKajianController';
import { cplController } from '../controllers/cplController';
import { prodiController } from '../controllers/prodiController';
import { usePagination } from '../hooks/usePagination';
import { isHeaderRow, parseCsv } from '../utils/csv';

export default function BahanKajian() {
  const { page, limit, setPage, setLimit, resetPage } = usePagination();
  const workspace = useWorkspace();
  const prodiFilter = () => workspace.activeProdiId() ?? undefined;

  const [refreshVersion, setRefreshVersion] = createSignal(0);
  const invalidate = () => setRefreshVersion((v) => v + 1);

  const [bkList] = createResource(
    () => ({
      prodiId: prodiFilter(),
      v: refreshVersion(),
    }),
    ({ prodiId }) => bahanKajianController.getAll(prodiId),
  );

  const [sortBy, setSortBy] = createSignal('kode');
  const [sortOrder, setSortOrder] = createSignal<'asc' | 'desc'>('asc');
  const toggleSort = (field: string) => {
    if (sortBy() === field) setSortOrder(sortOrder() === 'asc' ? 'desc' : 'asc');
    else {
      setSortBy(field);
      setSortOrder('asc');
    }
  };
  const sortedData = () => {
    const data = bkList() ?? [];
    return [...data].sort((a, b) => {
      const aVal = (a as unknown as Record<string, unknown>)[sortBy()] ?? '';
      const bVal = (b as unknown as Record<string, unknown>)[sortBy()] ?? '';
      const cmp = String(aVal).localeCompare(String(bVal), 'id');
      return sortOrder() === 'asc' ? cmp : -cmp;
    });
  };

  const pagedData = () => {
    const sorted = sortedData();
    const start = (page() - 1) * limit();
    return sorted.slice(start, start + limit());
  };

  const [prodis] = createResource(() => prodiController.getAll(undefined, 1, 100));

  const [showModal, setShowModal] = createSignal(false);
  const [editId, setEditId] = createSignal<number | null>(null);
  const [kode, setKode] = createSignal('');
  const [nama, setNama] = createSignal('');
  const [deskripsi, setDeskripsi] = createSignal('');
  const [urutan, setUrutan] = createSignal(0);
  const [prodiId, setProdiId] = createSignal<number>(workspace.activeProdiId() || 0);
  const [errorMsg, setErrorMsg] = createSignal('');

  const [showMappingModal, setShowMappingModal] = createSignal(false);
  const [mappingBkId, setMappingBkId] = createSignal<number | null>(null);
  const [mappingProdiId, setMappingProdiId] = createSignal<number>(0);
  const [mappingItems, setMappingItems] = createSignal<{ cplId: number; checked: boolean; bobot: string }[]>([]);
  const [mappingSaving, setMappingSaving] = createSignal(false);

  const [showImportModal, setShowImportModal] = createSignal(false);
  const [importItems, setImportItems] = createSignal<
    { kodeProdi: string; kode: string; nama: string; deskripsi?: string }[]
  >([]);
  const [importResult, setImportResult] = createSignal<ImportResult | null>(null);
  const [importLoading, setImportLoading] = createSignal(false);

  function openAddModal() {
    setEditId(null);
    setKode('');
    setNama('');
    setDeskripsi('');
    setUrutan(0);
    setProdiId(prodiFilter() || 0);
    setErrorMsg('');
    setShowModal(true);
  }

  function openEditModal(item: {
    id: number;
    kode: string;
    nama: string;
    deskripsi?: string | null;
    urutan: number;
    programStudiId: number;
  }) {
    setEditId(item.id);
    setKode(item.kode);
    setNama(item.nama);
    setDeskripsi(item.deskripsi || '');
    setUrutan(item.urutan);
    setProdiId(item.programStudiId);
    setErrorMsg('');
    setShowModal(true);
  }

  async function handleSave() {
    setErrorMsg('');
    if (!kode() || !nama() || !prodiId()) {
      setErrorMsg('Kode, nama, dan program studi harus diisi');
      return;
    }
    try {
      if (editId() !== null) {
        await bahanKajianController.update(editId()!, {
          kode: kode(),
          nama: nama(),
          deskripsi: deskripsi() || undefined,
          urutan: urutan(),
        });
      } else {
        await bahanKajianController.create({
          programStudiId: prodiId(),
          kode: kode(),
          nama: nama(),
          deskripsi: deskripsi() || undefined,
          urutan: urutan(),
        });
      }
      invalidate();
      setShowModal(false);
    } catch (err: unknown) {
      setErrorMsg((err as Error).message || 'Gagal menyimpan data');
    }
  }

  async function handleDelete(id: number) {
    if (!confirm('Hapus Bahan Kajian ini?')) return;
    try {
      await bahanKajianController.delete(id);
      invalidate();
    } catch (err: unknown) {
      alert((err as Error).message || 'Gagal menghapus');
    }
  }

  async function openMappingModal(item: { id: number; programStudiId: number }) {
    setMappingBkId(item.id);
    setMappingProdiId(item.programStudiId);
    setErrorMsg('');
    const [cpls, existing] = await Promise.all([
      cplController.getAll(item.programStudiId),
      bahanKajianController.getMappings(item.id),
    ]);
    const existingByCpl = new Map(existing.map((m) => [m.cplId, m.bobot ?? '']));
    setMappingItems(
      cpls.map((c) => ({
        cplId: c.id,
        checked: existingByCpl.has(c.id),
        bobot: existingByCpl.get(c.id) ?? '',
      })),
    );
    setShowMappingModal(true);
  }

  function toggleMappingCpl(cplId: number) {
    setMappingItems(mappingItems().map((it) => (it.cplId === cplId ? { ...it, checked: !it.checked } : it)));
  }

  function setMappingCplBobot(cplId: number, bobot: string) {
    setMappingItems(mappingItems().map((it) => (it.cplId === cplId ? { ...it, bobot } : it)));
  }

  async function handleSaveMapping() {
    if (!mappingBkId()) return;
    setErrorMsg('');
    setMappingSaving(true);
    try {
      const items = mappingItems()
        .filter((it) => it.checked)
        .map((it) => ({
          cplId: it.cplId,
          bobot: it.bobot.trim() === '' ? null : Number(it.bobot),
        }));
      await bahanKajianController.setForBahanKajian(mappingBkId()!, items);
      setShowMappingModal(false);
      invalidate();
    } catch (err: unknown) {
      setErrorMsg((err as Error).message || 'Gagal menyimpan mapping');
    } finally {
      setMappingSaving(false);
    }
  }

  function openImportModal() {
    setImportItems([]);
    setImportResult(null);
    setErrorMsg('');
    setShowImportModal(true);
  }

  function parseBkCsv(text: string): { kodeProdi: string; kode: string; nama: string; deskripsi?: string }[] {
    const rows = parseCsv(text);
    const items: { kodeProdi: string; kode: string; nama: string; deskripsi?: string }[] = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!row || row.length < 3) continue;

      if (i === 0 && isHeaderRow(row[0], ['kode_prodi', 'kodeprodi'])) {
        continue;
      }

      const kodeProdi = row[0] || '';
      const kode = row[1] || '';
      const nama = row[2] || '';
      const deskripsi = row.slice(3).join(',') || undefined;

      if (kode && nama) {
        items.push({ kodeProdi, kode, nama, deskripsi: deskripsi || undefined });
      }
    }

    return items;
  }

  function handleFileUpload(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      const items = parseBkCsv(text);
      setImportItems(items);
      if (items.length === 0) {
        setErrorMsg('File CSV tidak valid. Format: kode_prodi,kode,nama,deskripsi');
      } else {
        setErrorMsg('');
      }
    };
    reader.readAsText(file);
    input.value = '';
  }

  async function handleImport() {
    if (importItems().length === 0) {
      setErrorMsg('Upload file CSV terlebih dahulu');
      return;
    }

    setImportLoading(true);
    setErrorMsg('');
    try {
      const result = await bahanKajianController.import(importItems());
      setImportResult(result);
      if (result.success > 0) {
        invalidate();
      }
    } catch (err: unknown) {
      setErrorMsg((err as Error).message || 'Gagal mengimpor data');
    } finally {
      setImportLoading(false);
    }
  }

  async function handleDownloadTemplate() {
    const csv = await bahanKajianController.downloadTemplate();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'template-bahan-kajian.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  const [cplOptions] = createResource(
    () => mappingProdiId(),
    async (prodiId) => {
      if (!prodiId) return [];
      return cplController.getAll(prodiId);
    },
  );

  return (
    <MainLayout>
      <div class="space-y-6">
        <div class="flex justify-between items-center">
          <h1 class="text-2xl font-bold text-ink dark:text-white">Bahan Kajian</h1>
          <div class="flex gap-2">
            <Button variant="secondary" onClick={openImportModal}>
              Impor CSV
            </Button>
            <Button variant="primary" onClick={openAddModal}>
              Tambah Bahan Kajian
            </Button>
          </div>
        </div>

        <div class="flex gap-4 items-center flex-wrap justify-between">
          <ProdiPeriodeFilter />
          <Button variant="secondary" onClick={() => invalidate()}>
            Refresh
          </Button>
        </div>

        <div class="bg-white dark:bg-secondary-900 border border-secondary-100 dark:border-secondary-800 rounded-card overflow-hidden">
          <Table
            headers={[
              <SortableHeader field="kode" sortBy={sortBy()} sortOrder={sortOrder()} onSort={toggleSort}>
                Kode
              </SortableHeader>,
              <SortableHeader field="nama" sortBy={sortBy()} sortOrder={sortOrder()} onSort={toggleSort}>
                Nama
              </SortableHeader>,
              <SortableHeader field="deskripsi" sortBy={sortBy()} sortOrder={sortOrder()} onSort={toggleSort}>
                Deskripsi
              </SortableHeader>,
              <SortableHeader field="programStudi" sortBy={sortBy()} sortOrder={sortOrder()} onSort={toggleSort}>
                Program Studi
              </SortableHeader>,
              'Mapping CPL',
              <SortableHeader field="urutan" sortBy={sortBy()} sortOrder={sortOrder()} onSort={toggleSort}>
                Urutan
              </SortableHeader>,
              'Aksi',
            ]}
          >
            <Show
              when={!bkList.loading}
              fallback={
                <tr>
                  <td colspan={7} class="text-center py-8 text-secondary-600 dark:text-secondary-300">
                    Memuat...
                  </td>
                </tr>
              }
            >
              <For
                each={pagedData()}
                fallback={
                  <tr>
                    <td colspan={7} class="text-center py-8 text-secondary-600 dark:text-secondary-300">
                      Belum ada data
                    </td>
                  </tr>
                }
              >
                {(item) => (
                  <tr class="border-t border-secondary-100 dark:border-slate-700/50 hover:bg-secondary-50 dark:hover:bg-slate-700/30">
                    <td class="px-4 py-3 font-medium text-ink dark:text-white">{item.kode}</td>
                    <td class="px-4 py-3 text-ink dark:text-white">{item.nama}</td>
                    <td class="px-4 py-3 text-ink dark:text-white max-w-md truncate">{item.deskripsi || '-'}</td>
                    <td class="px-4 py-3 text-ink dark:text-white">{item.programStudi?.nama || '-'}</td>
                    <td class="px-4 py-3">
                      <div class="flex flex-wrap gap-1">
                        <Button variant="ghost" size="sm" onClick={() => openMappingModal(item)}>
                          Atur Mapping
                        </Button>
                        <Show when={item.cplMappings && item.cplMappings.length > 0}>
                          <Badge variant="info">{item.cplMappings?.length} CPL</Badge>
                        </Show>
                      </div>
                    </td>
                    <td class="px-4 py-3 text-ink dark:text-white">{item.urutan}</td>
                    <td class="px-4 py-3">
                      <div class="flex gap-2">
                        <Button variant="ghost" size="sm" onClick={() => openEditModal(item)}>
                          Edit
                        </Button>
                        <Button variant="danger" size="sm" onClick={() => handleDelete(item.id)}>
                          Hapus
                        </Button>
                      </div>
                    </td>
                  </tr>
                )}
              </For>
            </Show>
          </Table>
        </div>

        <Show when={bkList()}>
          <Pagination
            currentPage={page()}
            totalPages={Math.ceil((bkList()?.length ?? 0) / limit()) || 1}
            total={bkList()?.length ?? 0}
            limit={limit()}
            onPageChange={setPage}
            onLimitChange={setLimit}
          />
        </Show>
      </div>

      <Modal
        show={showModal()}
        onClose={() => setShowModal(false)}
        title={editId() !== null ? 'Edit Bahan Kajian' : 'Tambah Bahan Kajian'}
      >
        <form
          class="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            handleSave();
          }}
        >
          <Show when={errorMsg()}>
            <div class="text-red-400 text-sm bg-red-400/10 p-3 rounded-lg">{errorMsg()}</div>
          </Show>
          <Show when={editId() === null}>
            <Input
              type="select"
              label="Program Studi"
              value={prodiId()}
              onInput={(e) => setProdiId(Number(e.currentTarget.value))}
              isSelect
              selectOptions={[
                { value: '0', label: 'Pilih Program Studi' },
                ...(prodis()?.data?.map((p) => ({ value: String(p.id), label: `${p.kode} - ${p.nama}` })) || []),
              ]}
            />
          </Show>
          <Input label="Kode" placeholder="BK-1" value={kode()} onInput={(e) => setKode(e.currentTarget.value)} />
          <Input
            label="Nama"
            placeholder="Nama Bahan Kajian"
            value={nama()}
            onInput={(e) => setNama(e.currentTarget.value)}
          />
          <div>
            <label class="block text-sm font-medium text-secondary-700 dark:text-secondary-200 mb-1">
              Deskripsi (Opsional)
            </label>
            <textarea
              class="w-full px-4 py-2.5 bg-white dark:bg-slate-800 border border-secondary-200 dark:border-slate-600 rounded-xl text-ink dark:text-white placeholder:text-secondary-500 dark:text-secondary-400 focus:outline-none focus:ring-2 focus:ring-accent-500/50"
              rows={3}
              placeholder="Deskripsi Bahan Kajian"
              value={deskripsi()}
              onInput={(e) => setDeskripsi(e.currentTarget.value)}
            />
          </div>
          <Input
            label="Urutan"
            type="number"
            value={urutan()}
            onInput={(e) => setUrutan(Number(e.currentTarget.value))}
          />
          <div class="flex justify-end gap-3 pt-2">
            <Button variant="secondary" onClick={() => setShowModal(false)}>
              Batal
            </Button>
            <Button variant="primary" type="submit">
              Simpan
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        show={showMappingModal()}
        onClose={() => setShowMappingModal(false)}
        title="Mapping Bahan Kajian ke CPL"
        maxWidth="lg"
      >
        <div class="space-y-4">
          <Show when={errorMsg()}>
            <div class="text-danger-600 dark:text-danger-400 text-sm bg-danger-50 dark:bg-danger-500/10 p-3 rounded-lg">
              {errorMsg()}
            </div>
          </Show>
          <p class="text-sm text-secondary-600 dark:text-secondary-300">
            Centang CPL yang menjadi kontribusi Bahan Kajian ini. Isi bobot (0–100) bila perlu; kosongkan agar bobot
            dihitung <span class="font-semibold">merata</span> otomatis.
          </p>
          <div class="max-h-72 overflow-y-auto rounded-xl border border-secondary-200 dark:border-secondary-700 p-2 space-y-1.5">
            <Show
              when={mappingItems().length > 0}
              fallback={
                <p class="text-sm text-secondary-500 dark:text-secondary-400">Belum ada CPL pada program studi ini.</p>
              }
            >
              <For each={mappingItems()}>
                {(it) => {
                  const cpl = () => cplOptions()?.find((c: { id: number }) => c.id === it.cplId);
                  return (
                    <div class="flex items-center gap-2 text-sm px-2 py-1.5 rounded-lg hover:bg-secondary-50 dark:hover:bg-secondary-800/60">
                      <input type="checkbox" checked={it.checked} onChange={() => toggleMappingCpl(it.cplId)} />
                      <span class="font-semibold text-ink dark:text-white w-24 shrink-0">{cpl()?.kode}</span>
                      <span class="text-secondary-700 dark:text-secondary-300 truncate flex-1">{cpl()?.deskripsi}</span>
                      <Show when={it.checked}>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          placeholder="merata"
                          class="w-24 px-2 py-1 rounded-lg border border-secondary-200 bg-white text-ink dark:border-secondary-600 dark:bg-secondary-800 dark:text-white text-xs"
                          value={it.bobot}
                          onInput={(e) => setMappingCplBobot(it.cplId, e.currentTarget.value)}
                        />
                      </Show>
                    </div>
                  );
                }}
              </For>
            </Show>
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setShowMappingModal(false)}>
              Batal
            </Button>
            <Button variant="primary" disabled={mappingSaving()} onClick={handleSaveMapping}>
              {mappingSaving() ? 'Menyimpan...' : 'Simpan Perubahan'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        show={showImportModal()}
        onClose={() => setShowImportModal(false)}
        title="Impor Bahan Kajian dari CSV"
        maxWidth="lg"
      >
        <div class="space-y-4">
          <Show when={errorMsg()}>
            <div class="text-red-400 text-sm bg-red-400/10 p-3 rounded-lg">{errorMsg()}</div>
          </Show>

          <Show when={!importResult()}>
            <div class="space-y-4">
              <div class="bg-blue-500/10 border border-blue-500/30 rounded-lg p-4">
                <h4 class="text-blue-300 font-medium mb-2">Format CSV:</h4>
                <p class="text-slate-300 text-sm mb-2">
                  Baris pertama (header) akan dilewati jika mengandung kata"kode_prodi"
                </p>
                <code class="block bg-secondary-50 dark:bg-slate-900 border border-secondary-200 dark:border-slate-700 p-3 rounded text-sm text-green-700 dark:text-green-400">
                  kode_prodi,kode,nama,deskripsi
                  <br />
                  TI,BK-01,Pemrograman Dasar,Konsep dasar pemrograman dan algoritma
                  <br />
                  TI,BK-02,Basis Data,Perancangan dan implementasi basis data
                  <br />
                  TK,BK-03,Jaringan Komputer,Fundamental jaringan dan protokol komunikasi
                </code>
              </div>

              <Button variant="secondary" onClick={handleDownloadTemplate} class="w-full">
                Download Template CSV
              </Button>

              <div>
                <label class="block text-sm font-medium text-secondary-700 dark:text-secondary-200 mb-2">
                  Upload File CSV
                </label>
                <input
                  type="file"
                  accept=".csv,.txt"
                  onChange={handleFileUpload}
                  class="w-full px-4 py-2.5 bg-white dark:bg-slate-800 border border-secondary-200 dark:border-slate-600 rounded-xl text-ink dark:text-white file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-action file:text-white hover:file:bg-action-dark"
                />
              </div>

              <Show when={importItems().length > 0}>
                <div class="border-t border-secondary-200 dark:border-slate-700 pt-4">
                  <h4 class="text-sm font-medium text-secondary-700 dark:text-secondary-200 mb-2">
                    Preview ({importItems().length} data)
                  </h4>
                  <div class="max-h-64 overflow-y-auto border border-secondary-200 dark:border-slate-700 rounded-lg">
                    <table class="w-full text-sm">
                      <thead class="bg-secondary-50 dark:bg-slate-800 sticky top-0">
                        <tr class="text-secondary-500 dark:text-secondary-400 border-b border-secondary-200 dark:border-slate-700">
                          <th class="text-left py-2 px-3 w-12">#</th>
                          <th class="text-left py-2 px-3 w-16">Prodi</th>
                          <th class="text-left py-2 px-3 w-24">Kode</th>
                          <th class="text-left py-2 px-3 w-40">Nama</th>
                          <th class="text-left py-2 px-3">Deskripsi</th>
                        </tr>
                      </thead>
                      <tbody>
                        <For each={importItems()}>
                          {(item, index) => (
                            <tr class="border-b border-secondary-100 dark:border-slate-700/50 hover:bg-secondary-50 dark:hover:bg-slate-700/30">
                              <td class="py-2 px-3 text-secondary-500 dark:text-secondary-400">{index() + 1}</td>
                              <td class="py-2 px-3 text-action dark:text-action-ondark font-medium">
                                {item.kodeProdi}
                              </td>
                              <td class="py-2 px-3 text-ink dark:text-white font-medium">{item.kode}</td>
                              <td class="py-2 px-3 text-ink dark:text-white">{item.nama}</td>
                              <td class="py-2 px-3 text-ink dark:text-white">{item.deskripsi || '-'}</td>
                            </tr>
                          )}
                        </For>
                      </tbody>
                    </table>
                  </div>
                </div>
              </Show>

              <div class="flex justify-end gap-3 pt-2">
                <Button variant="secondary" onClick={() => setShowImportModal(false)}>
                  Batal
                </Button>
                <Button
                  variant="primary"
                  onClick={handleImport}
                  disabled={importLoading() || importItems().length === 0}
                >
                  {importLoading() ? 'Mengimpor...' : 'Impor'}
                </Button>
              </div>
            </div>
          </Show>

          <Show when={importResult()}>
            <div class="space-y-4">
              <div class="bg-green-500/10 border border-green-500/30 rounded-lg p-4">
                <h4 class="text-green-300 font-medium mb-2">Hasil Impor</h4>
                <div class="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <span class="text-secondary-500 dark:text-secondary-400">Berhasil:</span>
                    <span class="text-green-400 font-medium ml-2">{importResult()!.success}</span>
                  </div>
                  <div>
                    <span class="text-secondary-500 dark:text-secondary-400">Gagal:</span>
                    <span class="text-red-400 font-medium ml-2">{importResult()!.failed}</span>
                  </div>
                </div>
              </div>

              <Show when={importResult()!.errors.length > 0}>
                <div class="border-t border-secondary-200 dark:border-slate-700 pt-4">
                  <h4 class="text-sm font-medium text-red-400 mb-2">Detail Error</h4>
                  <div class="max-h-48 overflow-y-auto border border-secondary-200 dark:border-slate-700 rounded-lg">
                    <table class="w-full text-sm">
                      <thead class="bg-secondary-50 dark:bg-slate-800 sticky top-0">
                        <tr class="text-secondary-500 dark:text-secondary-400 border-b border-secondary-200 dark:border-slate-700">
                          <th class="text-left py-2 px-3 w-16">Baris</th>
                          <th class="text-left py-2 px-3 w-24">Kode</th>
                          <th class="text-left py-2 px-3">Error</th>
                        </tr>
                      </thead>
                      <tbody>
                        <For each={importResult()!.errors}>
                          {(err) => (
                            <tr class="border-b border-secondary-100 dark:border-slate-700/50">
                              <td class="py-2 px-3 text-secondary-500 dark:text-secondary-400">{err.row}</td>
                              <td class="py-2 px-3 text-ink dark:text-white">{err.kode}</td>
                              <td class="py-2 px-3 text-red-400">{err.error}</td>
                            </tr>
                          )}
                        </For>
                      </tbody>
                    </table>
                  </div>
                </div>
              </Show>

              <div class="flex justify-end gap-3 pt-2">
                <Button variant="primary" onClick={() => setShowImportModal(false)}>
                  Selesai
                </Button>
              </div>
            </div>
          </Show>
        </div>
      </Modal>
    </MainLayout>
  );
}
