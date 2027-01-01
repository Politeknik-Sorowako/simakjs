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
import { CPL_ASPEK_OPTIONS, CplBaku, cplController, Cpl as ICpl, ImportCplResult } from '../controllers/cplController';
import { prodiController } from '../controllers/prodiController';
import { profilLulusanController } from '../controllers/profilLulusanController';
import { usePagination } from '../hooks/usePagination';
import { isHeaderRow, parseCsv } from '../utils/csv';

export default function Cpl() {
  const workspace = useWorkspace();
  const prodiFilter = () => workspace.activeProdiId() ?? undefined;

  const [refreshVersion, setRefreshVersion] = createSignal(0);
  const invalidate = () => setRefreshVersion((v) => v + 1);

  const [cplList] = createResource(
    () => ({
      prodiId: prodiFilter(),
      v: refreshVersion(),
    }),
    ({ prodiId }) => cplController.getAll(prodiId),
  );

  const [prodis] = createResource(() => prodiController.getAll(undefined, 1, 100));

  const [showModal, setShowModal] = createSignal(false);
  const [editId, setEditId] = createSignal<number | null>(null);
  const [kode, setKode] = createSignal('');
  const [deskripsi, setDeskripsi] = createSignal('');
  const [urutan, setUrutan] = createSignal(0);
  const [aspek, setAspek] = createSignal<string>('pengetahuan');
  const [cplBakuId, setCplBakuId] = createSignal<number | null>(null);
  const [prodiId, setProdiId] = createSignal<number>(workspace.activeProdiId() || 0);
  const [errorMsg, setErrorMsg] = createSignal('');

  const needBaku = () => aspek() === 'sikap' || aspek() === 'keterampilan_umum';
  const [bakuList] = createResource(
    () => (needBaku() ? aspek() : null),
    async (a) => (a ? cplController.getBakuList(a) : []),
  );

  function applySelectedBaku(id: number | null) {
    setCplBakuId(id);
    if (id) {
      const b = bakuList()?.find((x: CplBaku) => x.id === id);
      if (b) {
        setKode(b.kode);
        setDeskripsi(b.deskripsi);
      }
    }
  }

  const [showMappingModal, setShowMappingModal] = createSignal(false);
  const [mappingCplId, setMappingCplId] = createSignal<number | null>(null);
  const [mappingProdiId, setMappingProdiId] = createSignal<number>(0);
  const [mappingItems, setMappingItems] = createSignal<{ plId: number; checked: boolean; bobot: string }[]>([]);
  const [mappingSaving, setMappingSaving] = createSignal(false);

  const [showImportModal, setShowImportModal] = createSignal(false);
  const [importItems, setImportItems] = createSignal<{ kodeProdi: string; kode: string; deskripsi: string }[]>([]);
  const [importResult, setImportResult] = createSignal<ImportCplResult | null>(null);
  const [importLoading, setImportLoading] = createSignal(false);

  const { page, limit, setPage, setLimit, resetPage } = usePagination();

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
    const data = cplList() || [];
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

  function openAddModal() {
    setEditId(null);
    setKode('');
    setDeskripsi('');
    setUrutan(0);
    setAspek('pengetahuan');
    setCplBakuId(null);
    setProdiId(prodiFilter() || 0);
    setErrorMsg('');
    setShowModal(true);
  }

  function openEditModal(item: {
    id: number;
    kode: string;
    deskripsi: string;
    urutan: number;
    programStudiId: number;
    aspek?: string;
    cplBakuId?: number | null;
  }) {
    setEditId(item.id);
    setKode(item.kode);
    setDeskripsi(item.deskripsi);
    setUrutan(item.urutan);
    setAspek(item.aspek || 'pengetahuan');
    setCplBakuId(item.cplBakuId ?? null);
    setProdiId(item.programStudiId);
    setErrorMsg('');
    setShowModal(true);
  }

  async function handleSave() {
    setErrorMsg('');
    if (!deskripsi()) {
      setErrorMsg(
        needBaku() && !cplBakuId() ? 'Pilih butir baku atau isi deskripsi kekhasan prodi' : 'Deskripsi harus diisi',
      );
      return;
    }
    if (!prodiId()) {
      setErrorMsg('Program studi harus dipilih');
      return;
    }
    try {
      if (editId() !== null) {
        await cplController.update(editId()!, {
          kode: kode(),
          deskripsi: deskripsi(),
          urutan: urutan(),
          aspek: aspek(),
          cplBakuId: cplBakuId(),
        });
      } else {
        await cplController.create({
          programStudiId: prodiId(),
          kode: kode(),
          deskripsi: deskripsi(),
          urutan: urutan(),
          aspek: aspek(),
          cplBakuId: cplBakuId(),
        });
      }
      invalidate();
      setShowModal(false);
    } catch (err: unknown) {
      setErrorMsg((err as Error).message || 'Gagal menyimpan data');
    }
  }

  async function handleDelete(id: number) {
    if (!confirm('Hapus CPL ini?')) return;
    try {
      await cplController.delete(id);
      invalidate();
    } catch (err: unknown) {
      alert((err as Error).message || 'Gagal menghapus');
    }
  }

  async function openMappingModal(item: { id: number; programStudiId: number }) {
    setMappingCplId(item.id);
    setMappingProdiId(item.programStudiId);
    setErrorMsg('');
    const [pls, existing] = await Promise.all([
      profilLulusanController.getAll(item.programStudiId),
      cplController.getMappings(undefined, item.id),
    ]);
    const existingByPl = new Map(existing.map((m) => [m.profilLulusanId, m.bobot ?? '']));
    setMappingItems(
      pls.map((pl) => ({
        plId: pl.id,
        checked: existingByPl.has(pl.id),
        bobot: existingByPl.get(pl.id) ?? '',
      })),
    );
    setShowMappingModal(true);
  }

  function toggleMappingPl(plId: number) {
    setMappingItems(mappingItems().map((it) => (it.plId === plId ? { ...it, checked: !it.checked } : it)));
  }

  function setMappingPlBobot(plId: number, bobot: string) {
    setMappingItems(mappingItems().map((it) => (it.plId === plId ? { ...it, bobot } : it)));
  }

  async function handleSaveMapping() {
    if (!mappingCplId()) return;
    setErrorMsg('');
    setMappingSaving(true);
    try {
      const items = mappingItems()
        .filter((it) => it.checked)
        .map((it) => ({
          profilLulusanId: it.plId,
          bobot: it.bobot.trim() === '' ? null : Number(it.bobot),
        }));
      await cplController.setForCpl(mappingCplId()!, items);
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

  function parseCplCsv(text: string): { kodeProdi: string; kode: string; deskripsi: string }[] {
    const rows = parseCsv(text);
    const items: { kodeProdi: string; kode: string; deskripsi: string }[] = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!row || row.length < 3) continue;

      if (i === 0 && isHeaderRow(row[0], ['kode_prodi', 'kodeprodi'])) {
        continue;
      }

      const kodeProdi = row[0] || '';
      const kode = row[1] || '';
      const deskripsi = row.slice(2).join(',') || '';

      if (kode && deskripsi) {
        items.push({ kodeProdi, kode, deskripsi });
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
      const items = parseCplCsv(text);
      setImportItems(items);
      if (items.length === 0) {
        setErrorMsg('File CSV tidak valid. Format: kode_prodi,kode,deskripsi');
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
      const result = await cplController.import(importItems());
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
    const csv = await cplController.downloadTemplate();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'template-cpl.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  const [plOptions] = createResource(
    () => mappingProdiId(),
    async (prodiId) => {
      if (!prodiId) return [];
      return profilLulusanController.getAll(prodiId);
    },
  );

  const headers = [
    <SortableHeader field="kode" sortBy={sortBy()} sortOrder={sortOrder()} onSort={toggleSort}>
      Kode
    </SortableHeader>,
    'Aspek',
    <SortableHeader field="deskripsi" sortBy={sortBy()} sortOrder={sortOrder()} onSort={toggleSort}>
      Deskripsi
    </SortableHeader>,
    'Program Studi',
    'Mapping Profil Lulusan',
    <SortableHeader field="urutan" sortBy={sortBy()} sortOrder={sortOrder()} onSort={toggleSort}>
      Urutan
    </SortableHeader>,
    'Aksi',
  ];

  return (
    <MainLayout>
      <div class="space-y-6">
        <div class="flex justify-between items-center">
          <h1 class="text-2xl font-bold text-ink dark:text-white">Capaian Pembelajaran Lulusan (CPL)</h1>
          <div class="flex gap-2">
            <Button variant="secondary" onClick={openImportModal}>
              Impor CSV
            </Button>
            <Button variant="primary" onClick={openAddModal}>
              Tambah CPL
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
          <Table headers={headers}>
            <Show
              when={!cplList.loading}
              fallback={
                <tr>
                  <td colspan={headers.length} class="text-center py-8 text-secondary-600 dark:text-secondary-300">
                    Memuat...
                  </td>
                </tr>
              }
            >
              <For
                each={pagedData()}
                fallback={
                  <tr>
                    <td colspan={headers.length} class="text-center py-8 text-secondary-600 dark:text-secondary-300">
                      Belum ada data
                    </td>
                  </tr>
                }
              >
                {(item) => (
                  <tr class="border-t border-secondary-100 dark:border-slate-700/50 hover:bg-secondary-50 dark:hover:bg-slate-700/30">
                    <td class="px-4 py-3 font-medium text-ink dark:text-white">
                      <Show when={item.isSynced}>
                        <span title="Disinkronkan Feeder">🔒 </span>
                      </Show>
                      {item.kode}
                    </td>
                    <td class="px-4 py-3">
                      <Badge variant="info">
                        {CPL_ASPEK_OPTIONS.find((o) => o.value === item.aspek)?.label ?? item.aspek ?? '-'}
                      </Badge>
                      <Show when={item.sumber === 'sn_dikti'}>
                        <span class="ml-1 text-[10px] text-secondary-500 dark:text-secondary-400">SN-DIKTI</span>
                      </Show>
                    </td>
                    <td class="px-4 py-3 text-ink dark:text-white max-w-md truncate">{item.deskripsi}</td>
                    <td class="px-4 py-3 text-ink dark:text-white">{item.programStudi?.nama || '-'}</td>
                    <td class="px-4 py-3">
                      <div class="flex flex-wrap gap-1">
                        <Button variant="ghost" size="sm" onClick={() => openMappingModal(item)}>
                          Atur Mapping
                        </Button>
                        <Show when={item.profilLulusanMappings && item.profilLulusanMappings.length > 0}>
                          <Badge variant="info">{item.profilLulusanMappings?.length} PL</Badge>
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

        <Pagination
          currentPage={page()}
          totalPages={Math.ceil((cplList()?.length || 0) / limit())}
          total={cplList()?.length || 0}
          limit={limit()}
          onPageChange={setPage}
          onLimitChange={setLimit}
        />
      </div>

      <Modal
        show={showModal()}
        onClose={() => setShowModal(false)}
        title={editId() !== null ? 'Edit CPL' : 'Tambah CPL'}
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
          <Input
            type="select"
            label="Aspek CPL (SN-DIKTI)"
            value={aspek()}
            onInput={(e) => {
              const val = e.currentTarget.value;
              setAspek(val);
              setCplBakuId(null);
            }}
            isSelect
            selectOptions={CPL_ASPEK_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          />
          <Show when={needBaku()}>
            <Input
              type="select"
              label="Butir Baku Nasional"
              value={cplBakuId() ?? 0}
              onInput={(e) => {
                const val = Number(e.currentTarget.value);
                applySelectedBaku(val || null);
              }}
              isSelect
              selectOptions={[
                { value: '0', label: 'Kekhasan Prodi (tulis manual)' },
                ...((bakuList() ?? []) as CplBaku[]).map((b) => ({
                  value: String(b.id),
                  label: `${b.kode} — ${b.deskripsi}`,
                })),
              ]}
            />
            <p class="text-xs text-secondary-500 dark:text-secondary-400">
              Butir baku mengikuti SN-DIKTI. Pilih "Kekhasan Prodi" bila ingin merumuskan sendiri.
            </p>
          </Show>
          <Input
            label="Kode"
            placeholder="Otomatis (CPL-001)"
            value={kode()}
            disabled={!!cplBakuId()}
            onInput={(e) => setKode(e.currentTarget.value)}
          />
          <div>
            <label class="block text-sm font-medium text-secondary-700 dark:text-secondary-200 mb-1">Deskripsi</label>
            <textarea
              class="w-full px-4 py-2.5 bg-white dark:bg-slate-800 border border-secondary-200 dark:border-slate-600 rounded-xl text-ink dark:text-white placeholder:text-secondary-500 dark:text-secondary-400 focus:outline-none focus:ring-2 focus:ring-accent-500/50"
              rows={3}
              placeholder="Deskripsi CPL"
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
        title="Mapping CPL ke Profil Lulusan"
        maxWidth="lg"
      >
        <div class="space-y-4">
          <Show when={errorMsg()}>
            <div class="text-danger-600 dark:text-danger-400 text-sm bg-danger-50 dark:bg-danger-500/10 p-3 rounded-lg">
              {errorMsg()}
            </div>
          </Show>
          <p class="text-sm text-secondary-600 dark:text-secondary-300">
            Centang Profil Lulusan yang menjadi kontribusi CPL ini. Isi bobot (0–100) bila perlu; kosongkan agar bobot
            dihitung <span class="font-semibold">merata</span> otomatis.
          </p>
          <div class="max-h-72 overflow-y-auto rounded-xl border border-secondary-200 dark:border-secondary-700 p-2 space-y-1.5">
            <Show
              when={mappingItems().length > 0}
              fallback={
                <p class="text-sm text-secondary-500 dark:text-secondary-400">
                  Belum ada Profil Lulusan pada program studi ini.
                </p>
              }
            >
              <For each={mappingItems()}>
                {(it) => {
                  const pl = () => plOptions()?.find((p: { id: number }) => p.id === it.plId);
                  return (
                    <div class="flex items-center gap-2 text-sm px-2 py-1.5 rounded-lg hover:bg-secondary-50 dark:hover:bg-secondary-800/60">
                      <input type="checkbox" checked={it.checked} onChange={() => toggleMappingPl(it.plId)} />
                      <span class="font-semibold text-ink dark:text-white w-24 shrink-0">{pl()?.kode}</span>
                      <span class="text-secondary-700 dark:text-secondary-300 truncate flex-1">{pl()?.deskripsi}</span>
                      <Show when={it.checked}>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          placeholder="merata"
                          class="w-24 px-2 py-1 rounded-lg border border-secondary-200 bg-white text-ink dark:border-secondary-600 dark:bg-secondary-800 dark:text-white text-xs"
                          value={it.bobot}
                          onInput={(e) => setMappingPlBobot(it.plId, e.currentTarget.value)}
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
        title="Impor CPL dari CSV"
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
                  kode_prodi,kode,deskripsi
                  <br />
                  TI,CPL-01,Mampu menerapkan konsep dasar pemrograman
                  <br />
                  TI,CPL-02,Mampu menganalisis kebutuhan sistem
                  <br />
                  TK,CPL-03,Mampu merancang solusi teknologi informasi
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
                          <th class="text-left py-2 px-3 w-32">Kode</th>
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
                              <td class="py-2 px-3 text-slate-200">{item.deskripsi}</td>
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
