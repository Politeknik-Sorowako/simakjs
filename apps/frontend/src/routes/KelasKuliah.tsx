import { useNavigate } from '@solidjs/router';
import { createEffect, createResource, createSignal, For, onCleanup, Show, Suspense } from 'solid-js';
import { MainLayout } from '../components/MainLayout';
import { ExportButtonGroup } from '../components/reports/ExportButton';
import { Button } from '../components/ui/Button';
import { ImportCsvModal } from '../components/ui/ImportCsvModal';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Pagination } from '../components/ui/Pagination';
import { SearchableSelect } from '../components/ui/SearchableSelect';
import { SortableHeader } from '../components/ui/SortableHeader';
import { Table } from '../components/ui/Table';
import { TableLoadingFallback } from '../components/ui/TableLoadingFallback';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { dosenController } from '../controllers/dosenController';
import { dosenPengajarController } from '../controllers/dosenPengajarController';
import { KelasKuliah as IKelas, kelasKuliahController } from '../controllers/kelasKuliahController';
import { mataKuliahController } from '../controllers/mataKuliahController';
import { periodeAkademikController } from '../controllers/periodeAkademikController';
import { usePagination } from '../hooks/usePagination';
import { isHeaderRow, parseCsv } from '../utils/csv';
import { ExportColumn } from '../utils/export';
import { getTodayString } from '../utils/format';

export default function KelasKuliah() {
  const navigate = useNavigate();
  const toast = useToast();
  const auth = useAuth();

  const exportColumns: ExportColumn[] = [
    { header: 'Kode MK', accessor: 'mataKuliah.kode' },
    { header: 'Nama Mata Kuliah', accessor: 'mataKuliah.nama' },
    { header: 'Periode', accessor: 'periodeId' },
    { header: 'Kelas', accessor: 'namaKelas' },
    {
      header: 'Dosen Pengajar',
      accessor: (row: Record<string, unknown>) => {
        const dosenList = row.dosenPengajarKelas as { dosen?: { nama?: string } }[] | undefined;
        return (
          dosenList
            ?.map((d) => d.dosen?.nama)
            .filter(Boolean)
            .join('; ') || '-'
        );
      },
    },
    {
      header: 'SKS Mengajar',
      accessor: (row: Record<string, unknown>) => {
        const dosenList = row.dosenPengajarKelas as { sksBebanMengajar?: number | null }[] | undefined;
        const fallbackSks = (row.mataKuliah as { sksTotal?: number } | null | undefined)?.sksTotal ?? 0;
        return (
          dosenList
            ?.map((d) => d.sksBebanMengajar ?? fallbackSks)
            .filter((v) => v !== undefined)
            .join('; ') || '-'
        );
      },
    },
    { header: 'ID PDDIKTI', accessor: 'idPddikti' },
  ];
  const workspace = useWorkspace();

  const [search, setSearch] = createSignal('');
  const [debouncedSearch, setDebouncedSearch] = createSignal('');
  let searchDebounceTimer: ReturnType<typeof setTimeout> | undefined;
  const [selectedMatkulFilter, setSelectedMatkulFilter] = createSignal<number | undefined>(undefined);
  const [selectedDosenFilter, setSelectedDosenFilter] = createSignal<number | undefined>(undefined);
  const { page, limit, setPage, setLimit, resetPage } = usePagination();

  onCleanup(() => clearTimeout(searchDebounceTimer));

  // Fetch Kelas Data
  const [kelas, { refetch }] = createResource(
    () => ({
      search: debouncedSearch(),
      page: page(),
      limit: limit(),
      prodiId: workspace.activeProdiId(),
      periodeId: workspace.activePeriodeId(),
      mataKuliahId: selectedMatkulFilter(),
      dosenId: selectedDosenFilter(),
    }),
    ({ search, page, limit, prodiId, periodeId, mataKuliahId, dosenId }) =>
      kelasKuliahController.getAll(
        search,
        page,
        limit,
        prodiId || undefined,
        periodeId || undefined,
        mataKuliahId,
        dosenId,
      ),
  );

  // Fetch Dropdown Data
  const [matkuls] = createResource(
    () => workspace.activeProdiId(),
    (prodiId) =>
      mataKuliahController.getAll(undefined, 1, 1000, undefined, undefined, undefined, undefined, prodiId || undefined),
  );
  const [periodes] = createResource(() => periodeAkademikController.getAll(undefined, 1, 100));
  const [dosens] = createResource(() => dosenController.getAll(undefined, 1, 1000));

  // Reset matkulId when prodi changes and matkuls refetch
  createEffect(() => {
    const data = matkuls()?.data;
    if (data && data.length > 0 && !data.find((m) => m.id === matkulId())) {
      setMatkulId(data[0].id);
    }
  });

  // Sorting
  const [sortBy, setSortBy] = createSignal('nama');
  const [sortOrder, setSortOrder] = createSignal<'asc' | 'desc'>('asc');
  const toggleSort = (field: string) => {
    if (sortBy() === field) setSortOrder(sortOrder() === 'asc' ? 'desc' : 'asc');
    else {
      setSortBy(field);
      setSortOrder('asc');
    }
  };
  const sortedData = () => {
    const data = kelas()?.data || [];
    return [...data].sort((a, b) => {
      const aVal = (a as unknown as Record<string, unknown>)[sortBy()] ?? '';
      const bVal = (b as unknown as Record<string, unknown>)[sortBy()] ?? '';
      const cmp = String(aVal).localeCompare(String(bVal), 'id');
      return sortOrder() === 'asc' ? cmp : -cmp;
    });
  };

  // Form State
  const [showModal, setShowModal] = createSignal(false);
  const [editId, setEditId] = createSignal<number | null>(null);
  const [matkulId, setMatkulId] = createSignal<number>(0);
  const [periodeId, setPeriodeId] = createSignal('');
  const [namaKelas, setNamaKelas] = createSignal('');
  const [errorMsg, setErrorMsg] = createSignal('');

  // Plot Dosen State
  const [showPlotModal, setShowPlotModal] = createSignal(false);
  const [plotKelasId, setPlotKelasId] = createSignal<number>(0);
  const [plotKelasInfo, setPlotKelasInfo] = createSignal<{ label: string; sksMk: number } | null>(null);
  const [plotDosenId, setPlotDosenId] = createSignal<number>(0);
  const [plotSks, setPlotSks] = createSignal('0');

  const resolveDefaultPlotSks = (item: IKelas): number => {
    if (typeof item.mataKuliah?.sksTotal === 'number') {
      return item.mataKuliah.sksTotal;
    }
    const matchedMk = matkuls()?.data?.find((m) => m.id === item.mataKuliahId);
    if (typeof matchedMk?.sksTotal === 'number') {
      return matchedMk.sksTotal;
    }
    return 0;
  };

  const openAddModal = () => {
    setEditId(null);
    const firstMatkul = matkuls()?.data?.[0]?.id || 0;
    const firstPeriode = periodes()?.data?.[0]?.id || '';
    setMatkulId(firstMatkul);
    setPeriodeId(firstPeriode);
    setNamaKelas('');
    setErrorMsg('');
    setShowModal(true);
  };

  const openEditModal = (item: IKelas) => {
    setEditId(item.id);
    setMatkulId(item.mataKuliahId);
    setPeriodeId(item.periodeId);
    setNamaKelas(item.namaKelas);
    setErrorMsg('');
    setShowModal(true);
  };

  const openPlotModal = (item: IKelas) => {
    const defaultSks = resolveDefaultPlotSks(item);
    setPlotKelasId(item.id);
    setPlotKelasInfo({
      label: `${item.namaKelas} — ${item.mataKuliah?.nama || '-'} (${item.mataKuliah?.kode || '-'})`,
      sksMk: defaultSks,
    });
    const firstDosen = dosens()?.data?.[0]?.id || 0;
    setPlotDosenId(firstDosen);
    setPlotSks(String(defaultSks));
    setErrorMsg('');
    setShowPlotModal(true);
  };

  const handleSave = async (e: Event) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      const payload = {
        mataKuliahId: Number(matkulId()),
        periodeId: periodeId(),
        namaKelas: namaKelas(),
      };

      if (editId()) {
        await kelasKuliahController.update(editId()!, payload);
        toast.showToast('Kelas kuliah berhasil diperbarui', 'success');
      } else {
        await kelasKuliahController.create(payload);
        toast.showToast('Kelas kuliah berhasil ditambahkan', 'success');
      }
      setShowModal(false);
      refetch();
    } catch (e: unknown) {
      setErrorMsg((e as Error).message || 'Gagal menyimpan data');
      toast.showToast((e as Error).message || 'Gagal menyimpan data', 'error');
    }
  };

  const handlePlot = async (e: Event) => {
    e.preventDefault();
    setErrorMsg('');
    if (!plotDosenId() || Number(plotDosenId()) <= 0) {
      const msg = 'Silakan pilih dosen pengampu terlebih dahulu.';
      setErrorMsg(msg);
      toast.showToast(msg, 'error');
      return;
    }
    const rawSks = plotSks().trim();
    const parsedSks = rawSks === '' ? Number.NaN : Number(rawSks);
    if (!Number.isInteger(parsedSks) || parsedSks < 0 || parsedSks > 24) {
      const msg = 'Beban mengajar (SKS) harus berupa bilangan bulat antara 0 sampai 24.';
      setErrorMsg(msg);
      toast.showToast(msg, 'error');
      return;
    }
    try {
      await dosenPengajarController.create({
        dosenId: Number(plotDosenId()),
        kelasKuliahId: Number(plotKelasId()),
        sksBebanMengajar: parsedSks,
      });
      setShowPlotModal(false);
      toast.showToast('Dosen berhasil di-plot ke kelas', 'success');
      refetch();
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Gagal melakukan plotting dosen';
      setErrorMsg(message);
      toast.showToast(message, 'error');
    }
  };

  const handleUnplot = async (plottingId: number) => {
    if (!confirm('Apakah Anda yakin ingin membatalkan plotting dosen ini?')) return;
    try {
      await dosenPengajarController.delete(plottingId);
      toast.showToast('Plotting dosen berhasil dihapus', 'success');
      refetch();
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal membatalkan plotting', 'error');
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Apakah Anda yakin ingin menghapus Kelas Kuliah ini?')) return;
    try {
      await kelasKuliahController.delete(id);
      toast.showToast('Kelas kuliah berhasil dihapus', 'success');
      refetch();
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal menghapus data', 'error');
    }
  };

  const [showImportModal, setShowImportModal] = createSignal(false);
  const [importFile, setImportFile] = createSignal<File | null>(null);
  const [importResult, setImportResult] = createSignal<{
    success: number;
    failed: number;
    errors: { row: number; namaKelas: string; error: string }[];
  } | null>(null);
  const [importLoading, setImportLoading] = createSignal(false);

  const sampleTemplateRows = [
    ['kode_prodi', 'kode_mata_kuliah', 'periode_id', 'nama_kelas', 'nip_dosen', 'sks_beban_mengajar', 'id_pddikti'],
    ['TI', 'TI001', '20241', '1A', '198501012010011001', '3', ''],
    ['TI', 'TI001', '20241', '1A', '198705152015012002', '2', ''],
    ['TI', 'TI002', '20241', '2B', '198501012010011001;198705152015012002', '3;3', ''],
  ];

  const handleDownloadTemplate = () => {
    const rawCsv = sampleTemplateRows
      .map((row) =>
        row
          .map((cell) =>
            cell.includes(',') || cell.includes(';') || cell.includes('\n') ? `"${cell.replace(/"/g, '""')}"` : cell,
          )
          .join(','),
      )
      .join('\r\n');
    const content = `\uFEFF${rawCsv}`;
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'template-kelas-kuliah.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFileChange = (e: Event) => {
    const input = e.target as HTMLInputElement;
    setImportFile(input.files?.[0] || null);
  };

  const handleImportCsv = async (rows: string[][]) => {
    if (!rows || rows.length === 0) {
      return {
        successCount: 0,
        errors: [{ line: 1, error: 'File CSV kosong atau format tidak sesuai.' }],
      };
    }

    let hasProdiColumn = true;
    let startIndex = 0;
    if (rows.length > 0 && isHeaderRow(rows[0][0], ['kode_prodi', 'prodi', 'kode_mata_kuliah', 'kode_matakuliah'])) {
      startIndex = 1;
      const firstColHeader = rows[0][0]?.toLowerCase().trim();
      if (firstColHeader === 'kode_mata_kuliah' || firstColHeader === 'kode_matakuliah') {
        hasProdiColumn = false;
      }
    }

    const items: {
      kodeProdi?: string;
      kodeMataKuliah?: string;
      periodeId: string;
      namaKelas: string;
      nipDosen?: string;
      sksBebanMengajar?: number | string;
      idPddikti?: string;
    }[] = [];

    for (let i = startIndex; i < rows.length; i++) {
      const row = rows[i];
      if (!row || row.length < 3) continue;

      let kodeProdi: string | undefined;
      let kodeMataKuliah: string | undefined;
      let periodeId = '';
      let namaKelas = '';
      let nipDosen: string | undefined;
      let sksBebanMengajar: string | number | undefined;
      let idPddikti: string | undefined;

      if (hasProdiColumn) {
        kodeProdi = row[0]?.trim() || undefined;
        kodeMataKuliah = row[1]?.trim() || undefined;
        periodeId = row[2]?.trim() || '';
        namaKelas = row[3]?.trim() || '';
        nipDosen = row[4]?.trim() || undefined;
        sksBebanMengajar = row[5]?.trim() || undefined;
        idPddikti = row[6]?.trim() || undefined;
      } else {
        kodeMataKuliah = row[0]?.trim() || undefined;
        periodeId = row[1]?.trim() || '';
        namaKelas = row[2]?.trim() || '';
        nipDosen = row[3]?.trim() || undefined;
        sksBebanMengajar = row[4]?.trim() || undefined;
        idPddikti = row[5]?.trim() || undefined;
      }

      if (periodeId && namaKelas) {
        items.push({ kodeProdi, kodeMataKuliah, periodeId, namaKelas, nipDosen, sksBebanMengajar, idPddikti });
      }
    }

    if (items.length === 0) {
      return {
        successCount: 0,
        errors: [{ line: 1, error: 'Tidak ada data valid untuk diimpor dalam file CSV.' }],
      };
    }

    const result = await kelasKuliahController.import(items);
    return {
      successCount: result.success,
      errors: (result.errors || []).map((e) => ({
        line: e.row + (startIndex > 0 ? 1 : 0),
        error: `${e.namaKelas ? `[${e.namaKelas}] ` : ''}${e.error}`,
      })),
    };
  };

  return (
    <MainLayout>
      <div class="flex flex-col gap-6">
        <div class="flex justify-between items-center flex-wrap gap-4">
          <div>
            <h1 class="text-2xl font-extrabold text-secondary-800 dark:text-white">Kelas Kuliah</h1>
            <p class="text-sm text-secondary-500 dark:text-secondary-200">
              Kelola pembagian kelas mata kuliah untuk periode akademik tertentu.
            </p>
          </div>
          <div class="flex items-center gap-2 flex-wrap">
            <ExportButtonGroup
              onFetchAll={async () => {
                const res = await kelasKuliahController.getAll(
                  search(),
                  1,
                  10000,
                  workspace.activeProdiId() || undefined,
                  workspace.activePeriodeId() || undefined,
                  selectedMatkulFilter(),
                  selectedDosenFilter(),
                );
                return res.data;
              }}
              columns={exportColumns}
              filename={`Kelas_Kuliah_${getTodayString()}`}
              title="Daftar Kelas Kuliah"
              subtitle="Data Kelas Kuliah SIMAK Vokasi"
            />
            <Button variant="secondary" onClick={() => setShowImportModal(true)}>
              📥 Impor CSV
            </Button>
            <Button onClick={openAddModal}>+ Tambah Kelas</Button>
          </div>
        </div>

        {/* Filter Toolbar */}
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4 bg-white p-4 rounded-2xl border border-secondary-100 dark:bg-secondary-900 dark:border-secondary-800">
          <Input
            label="Pencarian"
            placeholder="Cari kelas, MK, atau dosen..."
            value={search()}
            onInput={(e) => {
              const value = e.currentTarget.value;
              setSearch(value);
              clearTimeout(searchDebounceTimer);
              searchDebounceTimer = setTimeout(() => {
                setDebouncedSearch(value);
                resetPage();
              }, 400);
            }}
          />
          <SearchableSelect
            label="Filter Mata Kuliah"
            placeholder="-- Semua Mata Kuliah --"
            value={selectedMatkulFilter() || ''}
            options={[
              { label: '-- Semua Mata Kuliah --', value: '' },
              ...(matkuls()?.data.map((m) => ({ label: `${m.kode} - ${m.nama}`, value: m.id })) || []),
            ]}
            onChange={(val) => {
              setSelectedMatkulFilter(val ? Number(val) : undefined);
              resetPage();
            }}
          />
          <SearchableSelect
            label="Filter Dosen Pengajar"
            placeholder="-- Semua Dosen --"
            value={selectedDosenFilter() || ''}
            options={[
              { label: '-- Semua Dosen --', value: '' },
              ...(dosens()?.data.map((d) => ({ label: `${d.nip ? `${d.nip} - ` : ''}${d.nama}`, value: d.id })) || []),
            ]}
            onChange={(val) => {
              setSelectedDosenFilter(val ? Number(val) : undefined);
              resetPage();
            }}
          />
          <Show when={search() || selectedMatkulFilter() !== undefined || selectedDosenFilter() !== undefined}>
            <div class="md:col-span-3 flex justify-end">
              <Button
                variant="secondary"
                onClick={() => {
                  setSearch('');
                  setDebouncedSearch('');
                  setSelectedMatkulFilter(undefined);
                  setSelectedDosenFilter(undefined);
                  resetPage();
                }}
                class="!py-1 !px-3 text-xs"
              >
                Reset Filter
              </Button>
            </div>
          </Show>
        </div>

        <Suspense fallback={<TableLoadingFallback />}>
          <Table
            headers={[
              <SortableHeader field="namaKelas" sortBy={sortBy()} sortOrder={sortOrder()} onSort={toggleSort}>
                Nama Kelas
              </SortableHeader>,
              <SortableHeader field="nama" sortBy={sortBy()} sortOrder={sortOrder()} onSort={toggleSort}>
                Mata Kuliah
              </SortableHeader>,
              <SortableHeader field="periodeId" sortBy={sortBy()} sortOrder={sortOrder()} onSort={toggleSort}>
                Periode Akademik
              </SortableHeader>,
              <SortableHeader field="dosenPengajarKelas" sortBy={sortBy()} sortOrder={sortOrder()} onSort={toggleSort}>
                Dosen Pengajar
              </SortableHeader>,
              'Jumlah Mahasiswa',
              'Aksi',
            ]}
          >
            <For each={sortedData()}>
              {(item) => (
                <tr class="hover:bg-secondary-50/50 dark:hover:bg-secondary-800/50 transition-colors">
                  <td class="px-6 py-4 font-semibold text-secondary-800 dark:text-secondary-200">{item.namaKelas}</td>
                  <td class="px-6 py-4 text-secondary-700 dark:text-secondary-200">
                    {item.mataKuliah?.nama}{' '}
                    <span class="text-xs text-secondary-400 dark:text-secondary-200 font-mono">
                      ({item.mataKuliah?.kode})
                    </span>
                  </td>
                  <td class="px-6 py-4 text-secondary-600 dark:text-secondary-200">
                    {item.periodeAkademik?.nama || item.periodeId}
                  </td>
                  <td class="px-6 py-4 text-secondary-700 dark:text-secondary-200">
                    <div class="flex flex-wrap gap-1.5 items-center">
                      <For each={item.dosenPengajarKelas}>
                        {(dp) => (
                          <span class="inline-flex items-center gap-1 bg-action-50 text-action border border-brand-100 rounded px-2 py-0.5 text-xs font-semibold dark:bg-brand-900/30 dark:text-white dark:border-brand-800">
                            {dp.dosen?.nama} ({dp.sksBebanMengajar ?? item.mataKuliah?.sksTotal ?? 0} SKS)
                            <button
                              onClick={() => handleUnplot(dp.id)}
                              class="text-red-500 hover:text-red-700 font-bold ml-1 text-sm focus:outline-none"
                              title="Batalkan plotting dosen"
                            >
                              ×
                            </button>
                          </span>
                        )}
                      </For>
                      <button
                        onClick={() => openPlotModal(item)}
                        class="inline-flex items-center px-2 py-0.5 text-xs font-semibold border border-dashed border-brand-300 dark:border-brand-700 text-action dark:text-brand-400 hover:bg-action-50/55 dark:hover:bg-action/20 rounded transition-all focus:outline-none"
                      >
                        + Plot Dosen
                      </button>
                    </div>
                  </td>
                  <td class="px-6 py-4 text-secondary-800 dark:text-secondary-200 font-semibold">
                    {item.mahasiswaCount ?? 0}
                  </td>
                  <td class="px-6 py-4 flex gap-2">
                    <Button
                      variant="primary"
                      onClick={() => navigate(`/rps?mataKuliahId=${item.mataKuliahId}&periodeId=${item.periodeId}`)}
                      class="!py-1 !px-2.5 text-xs"
                    >
                      RPS
                    </Button>
                    <Button variant="secondary" onClick={() => openEditModal(item)} class="!py-1 !px-2.5 text-xs">
                      Edit
                    </Button>
                    <Button variant="danger" onClick={() => handleDelete(item.id)} class="!py-1 !px-2.5 text-xs">
                      Hapus
                    </Button>
                  </td>
                </tr>
              )}
            </For>
            <Show when={kelas()?.data.length === 0}>
              <tr>
                <td colspan="5" class="px-6 py-10 text-center text-secondary-400 dark:text-secondary-200">
                  Tidak ada data kelas kuliah ditemukan.
                </td>
              </tr>
            </Show>
          </Table>

          {/* Pagination */}
          <Show when={kelas() && kelas()!.meta.totalPages > 1}>
            <Pagination
              currentPage={page()}
              totalPages={kelas()!.meta.totalPages}
              total={kelas()!.meta.total}
              limit={limit()}
              onPageChange={setPage}
              onLimitChange={setLimit}
            />
          </Show>
        </Suspense>

        {/* Modal Add/Edit Kelas */}
        <Modal
          show={showModal()}
          title={editId() ? 'Edit Kelas Kuliah' : 'Tambah Kelas Kuliah'}
          onClose={() => setShowModal(false)}
        >
          <form onSubmit={handleSave} class="flex flex-col gap-4">
            <Show when={errorMsg()}>
              <div class="p-3 bg-red-50 text-red-600 rounded-lg text-xs font-semibold border border-red-100">
                {errorMsg()}
              </div>
            </Show>
            <SearchableSelect
              label="Mata Kuliah"
              value={matkulId()}
              onChange={(val) => setMatkulId(Number(val))}
              options={matkuls()?.data.map((m) => ({ label: `${m.kode} - ${m.nama}`, value: m.id })) || []}
              placeholder="Cari Kode atau Nama Mata Kuliah..."
            />
            <SearchableSelect
              label="Periode Akademik"
              value={periodeId()}
              onChange={(val) => setPeriodeId(String(val))}
              options={periodes()?.data.map((p) => ({ label: p.nama, value: p.id })) || []}
              placeholder="Cari Periode Akademik..."
            />
            <Input
              label="Nama Kelas"
              required
              value={namaKelas()}
              onInput={(e) => setNamaKelas(e.currentTarget.value)}
              placeholder="Contoh: 1A, 2B, dll."
            />
            <div class="flex justify-end gap-2 border-t dark:border-secondary-800 pt-4">
              <Button type="button" variant="secondary" onClick={() => setShowModal(false)}>
                Batal
              </Button>
              <Button type="submit">Simpan</Button>
            </div>
          </form>
        </Modal>

        {/* Modal Plotting Dosen */}
        <Modal show={showPlotModal()} title="Plot Dosen Pengajar" onClose={() => setShowPlotModal(false)}>
          <form onSubmit={handlePlot} class="flex flex-col gap-4">
            <Show when={errorMsg()}>
              <div class="p-3 bg-red-50 text-red-600 rounded-lg text-xs font-semibold border border-red-100">
                {errorMsg()}
              </div>
            </Show>
            <Show when={plotKelasInfo()}>
              {(info) => (
                <div class="rounded-xl border border-secondary-200/80 bg-secondary-50/70 px-3.5 py-2.5 text-xs text-secondary-700 dark:border-secondary-800 dark:bg-secondary-800/40 dark:text-secondary-200">
                  <div class="font-semibold">{info().label}</div>
                  <div class="mt-0.5 text-secondary-500 dark:text-secondary-400">
                    SKS Mata Kuliah: <span class="font-semibold">{info().sksMk} SKS</span> (dapat disesuaikan manual)
                  </div>
                </div>
              )}
            </Show>
            <SearchableSelect
              label="Dosen Pengampu"
              value={plotDosenId()}
              onChange={(val) => setPlotDosenId(Number(val))}
              options={
                dosens()?.data.map((d) => ({ label: `${d.nip ? `${d.nip} - ` : ''}${d.nama}`, value: d.id })) || []
              }
              placeholder="Cari Dosen..."
            />
            <Input
              type="number"
              min={0}
              max={24}
              step={1}
              required
              label="Beban Mengajar (SKS)"
              value={plotSks()}
              onInput={(e) => setPlotSks(e.currentTarget.value)}
              placeholder={`Default SKS MK: ${plotKelasInfo()?.sksMk ?? 0}`}
            />
            <div class="flex justify-end gap-2 border-t dark:border-secondary-800 pt-4">
              <Button type="button" variant="secondary" onClick={() => setShowPlotModal(false)}>
                Batal
              </Button>
              <Button type="submit">Plot Dosen</Button>
            </div>
          </form>
        </Modal>

        {/* Modal Import CSV */}
        <ImportCsvModal
          show={showImportModal()}
          onClose={() => setShowImportModal(false)}
          importUrl="/kelas-kuliah/import"
          onImport={handleImportCsv}
          templateHeaders={[
            'kode_prodi',
            'kode_mata_kuliah',
            'periode_id',
            'nama_kelas',
            'nip_dosen',
            'sks_beban_mengajar',
            'id_pddikti',
          ]}
          customTemplateRows={sampleTemplateRows}
          title="Kelas Kuliah + Dosen Pengajar"
          onSuccess={() => refetch()}
        />
      </div>
    </MainLayout>
  );
}
