import { createEffect, createResource, createSignal, For, onCleanup, Show, Suspense } from 'solid-js';
import { MainLayout } from '../components/MainLayout';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import {
  KelasMahasiswa,
  KelasMahasiswaAnggota,
  kelasMahasiswaController,
} from '../controllers/kelasMahasiswaController';
import { periodeAkademikController } from '../controllers/periodeAkademikController';
import { prodiController } from '../controllers/prodiController';
import { parseCsv } from '../utils/csv';

interface ImportErrorRow {
  row: number;
  pesan: string;
}

export default function KelasMahasiswaPage() {
  const auth = useAuth();
  const toast = useToast();
  const workspace = useWorkspace();

  const [periodeId, setPeriodeId] = createSignal(workspace.activePeriodeId() ?? '');
  const [prodiId, setProdiId] = createSignal(workspace.activeProdiId() ?? 0);
  const [search, setSearch] = createSignal('');
  const [debouncedSearch, setDebouncedSearch] = createSignal('');
  const [includeInactive, setIncludeInactive] = createSignal(false);

  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(searchTimer));
  const handleSearch = (value: string) => {
    setSearch(value);
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => setDebouncedSearch(value), 300);
  };

  const [periodes] = createResource(() => periodeAkademikController.getAll(undefined, 1, 100));
  const [prodis] = createResource(() => prodiController.getAll(undefined, 1, 100));

  const prodiOptions = () => {
    const list = prodis()?.data ?? [];
    const scope = auth.user()?.prodiIds;
    if (scope === null || scope === undefined) return list;
    return list.filter((prodi) => scope.includes(prodi.id));
  };

  createEffect(() => {
    if (!periodeId()) {
      const list = periodes()?.data;
      if (list && list.length > 0) {
        const active = list.find((p) => p.aktif);
        setPeriodeId(active ? active.id : list[0].id);
      }
    }
  });

  createEffect(() => {
    const list = prodiOptions();
    if (!prodiId() && list.length > 0) setProdiId(list[0].id);
  });

  const [kelas, { refetch }] = createResource(
    () => ({
      periodeId: periodeId(),
      prodiId: prodiId(),
      search: debouncedSearch(),
      includeInactive: includeInactive(),
    }),
    async (params) => {
      if (!params.periodeId || !params.prodiId) return null;
      try {
        return await kelasMahasiswaController.getAll({
          periodeId: params.periodeId,
          programStudiId: params.prodiId,
          search: params.search || undefined,
          includeInactive: params.includeInactive,
        });
      } catch (err: unknown) {
        toast.showToast(err instanceof Error ? err.message : 'Gagal memuat kelas mahasiswa', 'error');
        return null;
      }
    },
  );

  const [detailKelas, setDetailKelas] = createSignal<KelasMahasiswa | null>(null);
  const [anggota, { refetch: refetchAnggota }] = createResource(detailKelas, async (kelasTerpilih) => {
    if (!kelasTerpilih) return null;
    try {
      const res = await kelasMahasiswaController.getAnggota(kelasTerpilih.id);
      return res.data as KelasMahasiswaAnggota[];
    } catch (err: unknown) {
      toast.showToast(err instanceof Error ? err.message : 'Gagal memuat anggota kelas', 'error');
      return null;
    }
  });

  // ----- Modal tambah/edit -----
  const [showForm, setShowForm] = createSignal(false);
  const [editing, setEditing] = createSignal<KelasMahasiswa | null>(null);
  const [formTingkat, setFormTingkat] = createSignal('1');
  const [formHuruf, setFormHuruf] = createSignal('A');
  const [formSpesialisasi, setFormSpesialisasi] = createSignal('');
  const [saving, setSaving] = createSignal(false);

  const openCreate = () => {
    setEditing(null);
    setFormTingkat('1');
    setFormHuruf('A');
    setFormSpesialisasi('');
    setShowForm(true);
  };

  const openEdit = (item: KelasMahasiswa) => {
    setEditing(item);
    setFormTingkat(String(item.tingkat));
    setFormHuruf(item.huruf);
    setFormSpesialisasi(item.spesialisasi ?? '');
    setShowForm(true);
  };

  const submitForm = async (e: Event) => {
    e.preventDefault();
    if (!periodeId() || !prodiId()) {
      toast.showToast('Pilih periode dan program studi terlebih dahulu', 'info');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        tingkat: Number(formTingkat()),
        huruf: formHuruf().trim().toUpperCase(),
        spesialisasi: formSpesialisasi(),
      };
      if (editing()) {
        await kelasMahasiswaController.update(editing()!.id, payload);
        toast.showToast('Kelas mahasiswa diperbarui', 'success');
      } else {
        await kelasMahasiswaController.create({ ...payload, periodeId: periodeId(), programStudiId: prodiId() });
        toast.showToast('Kelas mahasiswa dibuat', 'success');
      }
      setShowForm(false);
      refetch();
    } catch (err: unknown) {
      toast.showToast(err instanceof Error ? err.message : 'Gagal menyimpan kelas mahasiswa', 'error');
    } finally {
      setSaving(false);
    }
  };

  const hapusKelas = async (item: KelasMahasiswa) => {
    if (!confirm(`Hapus/nonaktifkan kelas ${item.label}?`)) return;
    try {
      const res = await kelasMahasiswaController.delete(item.id);
      toast.showToast(res.message ?? 'Kelas dihapus', 'success');
      refetch();
    } catch (err: unknown) {
      toast.showToast(err instanceof Error ? err.message : 'Gagal menghapus kelas', 'error');
    }
  };

  // ----- Modal impor -----
  const [showImport, setShowImport] = createSignal<'definisi' | 'anggota' | null>(null);
  const [importText, setImportText] = createSignal('');
  const [importing, setImporting] = createSignal(false);
  const [importResult, setImportResult] = createSignal<{
    success: number;
    skipped: number;
    failed: number;
    errors: ImportErrorRow[];
  } | null>(null);

  const openImport = (mode: 'definisi' | 'anggota') => {
    setImportText('');
    setImportResult(null);
    setShowImport(mode);
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setImportText(await file.text());
  };

  const submitImport = async () => {
    const mode = showImport();
    if (!mode || !periodeId() || !prodiId()) return;
    const rows = parseCsv(importText()).filter((row) => row.some((cell) => cell.trim() !== ''));
    if (rows.length === 0) {
      toast.showToast('Tidak ada data untuk diimpor', 'info');
      return;
    }
    const header = rows[0].map((cell) => cell.trim().toLowerCase());
    const dataRows = header.some((cell) => ['nim', 'tingkat', 'huruf'].includes(cell)) ? rows.slice(1) : rows;
    const col = (row: string[], name: string) => {
      const idx = header.indexOf(name);
      return idx >= 0 ? (row[idx] ?? '').trim() : '';
    };

    setImporting(true);
    try {
      const result =
        mode === 'definisi'
          ? await kelasMahasiswaController.importDefinisi(
              periodeId(),
              prodiId(),
              dataRows.map((row) => {
                const cells = row.map((c) => c.trim());
                const hasHeader = header.includes('tingkat');
                return {
                  tingkat: hasHeader ? col(row, 'tingkat') : (cells[0] ?? ''),
                  huruf: hasHeader ? col(row, 'huruf') : (cells[1] ?? ''),
                  spesialisasi: hasHeader ? col(row, 'spesialisasi') : (cells[2] ?? ''),
                };
              }),
            )
          : await kelasMahasiswaController.importAnggota(
              periodeId(),
              prodiId(),
              dataRows.map((row) => {
                const cells = row.map((c) => c.trim());
                const hasHeader = header.includes('nim');
                return {
                  nim: hasHeader ? col(row, 'nim') : (cells[0] ?? ''),
                  tingkat: hasHeader ? col(row, 'tingkat') : (cells[1] ?? ''),
                  huruf: hasHeader ? col(row, 'huruf') : (cells[2] ?? ''),
                  spesialisasi: hasHeader ? col(row, 'spesialisasi') : (cells[3] ?? ''),
                };
              }),
            );
      setImportResult(result);
      toast.showToast(
        `Impor selesai: ${result.success} berhasil, ${result.skipped} dilewati, ${result.failed} gagal`,
        result.failed > 0 ? 'info' : 'success',
      );
      refetch();
    } catch (err: unknown) {
      toast.showToast(err instanceof Error ? err.message : 'Gagal mengimpor', 'error');
    } finally {
      setImporting(false);
    }
  };

  // ----- Modal salin -----
  const [showCopy, setShowCopy] = createSignal(false);
  const [copySource, setCopySource] = createSignal('');
  const [copyOffset, setCopyOffset] = createSignal('0');
  const [copyInclude, setCopyInclude] = createSignal(true);
  const [copyMode, setCopyMode] = createSignal<'merge' | 'replace'>('merge');
  const [copying, setCopying] = createSignal(false);

  const submitCopy = async () => {
    if (!copySource() || !periodeId() || !prodiId()) {
      toast.showToast('Lengkapi periode sumber dan target', 'info');
      return;
    }
    setCopying(true);
    try {
      const res = await kelasMahasiswaController.copy({
        sourcePeriodeId: copySource(),
        targetPeriodeId: periodeId(),
        programStudiId: prodiId(),
        tingkatOffset: Number(copyOffset()),
        includeAnggota: copyInclude(),
        mode: copyMode(),
      });
      toast.showToast(
        `Salin selesai: ${res.data.kelasDibuat} kelas baru, ${res.data.anggotaDibuat} anggota`,
        'success',
      );
      setShowCopy(false);
      refetch();
    } catch (err: unknown) {
      toast.showToast(err instanceof Error ? err.message : 'Gagal menyalin kelas', 'error');
    } finally {
      setCopying(false);
    }
  };

  const removeAnggota = async (mhs: KelasMahasiswaAnggota) => {
    const kelasAktif = detailKelas();
    if (!kelasAktif) return;
    if (!confirm(`Keluarkan ${mhs.nama} dari kelas ini?`)) return;
    try {
      // Pakai periode kelas yang sedang dibuka, bukan filter periode di halaman,
      // agar tidak menghapus keanggotaan pada periode lain saat filter berubah.
      await kelasMahasiswaController.removeAnggota(kelasAktif.periodeId, mhs.mahasiswaId);
      toast.showToast('Mahasiswa dikeluarkan dari kelas', 'success');
      refetchAnggota();
      refetch();
    } catch (err: unknown) {
      toast.showToast(err instanceof Error ? err.message : 'Gagal mengeluarkan mahasiswa', 'error');
    }
  };

  const selectClass =
    'w-full text-xs rounded-xl border border-secondary-200/80 dark:border-secondary-700 bg-secondary-50/50 dark:bg-secondary-800/60 px-3 py-2 text-secondary-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-action';

  return (
    <MainLayout>
      <div class="space-y-5">
        <div class="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 class="page-title">Kelas Mahasiswa</h1>
            <p class="page-subtitle">
              Referensi kelas per semester (tingkat + huruf + spesialisasi) yang dipakai laporan akademik.
            </p>
          </div>
          <div class="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => openImport('definisi')}>
              Impor Definisi
            </Button>
            <Button variant="secondary" onClick={() => openImport('anggota')}>
              Impor Anggota
            </Button>
            <Button variant="secondary" onClick={() => setShowCopy(true)}>
              Salin Periode
            </Button>
            <Button onClick={openCreate}>Tambah Kelas</Button>
          </div>
        </div>

        <div class="rounded-2xl border border-secondary-200/80 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-4">
          <div class="grid gap-3 md:grid-cols-4">
            <div>
              <label
                class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1.5"
                for="km-periode"
              >
                Periode
              </label>
              <select
                id="km-periode"
                value={periodeId()}
                onChange={(e) => setPeriodeId(e.currentTarget.value)}
                class={selectClass}
              >
                <For each={periodes()?.data ?? []}>{(p) => <option value={p.id}>{p.nama}</option>}</For>
              </select>
            </div>
            <div>
              <label
                class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1.5"
                for="km-prodi"
              >
                Program Studi
              </label>
              <select
                id="km-prodi"
                value={prodiId()}
                onChange={(e) => setProdiId(Number(e.currentTarget.value))}
                class={selectClass}
              >
                <For each={prodiOptions()}>{(p) => <option value={p.id}>{p.nama}</option>}</For>
              </select>
            </div>
            <div>
              <label
                class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1.5"
                for="km-search"
              >
                Cari
              </label>
              <input
                id="km-search"
                type="search"
                value={search()}
                onInput={(e) => handleSearch(e.currentTarget.value)}
                placeholder="Cari kelas / spesialisasi…"
                class="w-full text-xs rounded-xl border border-secondary-200/80 dark:border-secondary-700 bg-secondary-50/50 dark:bg-secondary-800/60 px-3 py-2 text-secondary-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-action"
              />
            </div>
            <label class="flex items-end gap-2 pb-2 text-xs text-secondary-600 dark:text-secondary-300">
              <input
                type="checkbox"
                checked={includeInactive()}
                onChange={(e) => setIncludeInactive(e.currentTarget.checked)}
                class="rounded border-secondary-300 text-action focus:ring-action"
              />
              Tampilkan kelas nonaktif
            </label>
          </div>
        </div>

        <Suspense fallback={<div class="text-sm text-secondary-500">Memuat…</div>}>
          <div class="overflow-hidden rounded-2xl border border-secondary-200/80 dark:border-secondary-800 bg-white dark:bg-secondary-900">
            <table class="w-full text-sm">
              <thead class="bg-secondary-50 dark:bg-secondary-800/60">
                <tr>
                  <th class="px-4 py-3 text-left text-xs font-semibold text-secondary-600 dark:text-secondary-300">
                    No
                  </th>
                  <th class="px-4 py-3 text-left text-xs font-semibold text-secondary-600 dark:text-secondary-300">
                    Kelas
                  </th>
                  <th class="px-4 py-3 text-left text-xs font-semibold text-secondary-600 dark:text-secondary-300">
                    Spesialisasi
                  </th>
                  <th class="px-4 py-3 text-right text-xs font-semibold text-secondary-600 dark:text-secondary-300">
                    Anggota
                  </th>
                  <th class="px-4 py-3 text-left text-xs font-semibold text-secondary-600 dark:text-secondary-300">
                    Status
                  </th>
                  <th class="px-4 py-3 text-right text-xs font-semibold text-secondary-600 dark:text-secondary-300">
                    Aksi
                  </th>
                </tr>
              </thead>
              <tbody>
                <For
                  each={kelas()?.data ?? []}
                  fallback={
                    <tr>
                      <td colspan={6} class="px-4 py-10 text-center text-sm text-secondary-500">
                        Belum ada kelas pada periode ini. Impor definisi atau tambah manual.
                      </td>
                    </tr>
                  }
                >
                  {(item, index) => (
                    <tr class="border-t border-secondary-100 dark:border-secondary-800">
                      <td class="px-4 py-2 text-secondary-500">{index() + 1}</td>
                      <td class="px-4 py-2 font-semibold text-secondary-900 dark:text-white">
                        {item.tingkat}
                        {item.huruf}
                      </td>
                      <td class="px-4 py-2 text-secondary-600 dark:text-secondary-300">{item.spesialisasi || '—'}</td>
                      <td class="px-4 py-2 text-right tabular-nums">{item.jumlahAnggota}</td>
                      <td class="px-4 py-2">
                        <span
                          class={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            item.isActive
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : 'bg-secondary-100 text-secondary-500 dark:bg-secondary-800'
                          }`}
                        >
                          {item.isActive ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      <td class="px-4 py-2 text-right">
                        <div class="inline-flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailKelas(item)}
                            class="rounded-full px-3 py-1 text-[11px] font-semibold text-action hover:bg-action/10"
                          >
                            Anggota
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(item)}
                            class="rounded-full px-3 py-1 text-[11px] font-semibold text-secondary-600 hover:bg-secondary-100 dark:text-secondary-300 dark:hover:bg-secondary-800"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => hapusKelas(item)}
                            class="rounded-full px-3 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                          >
                            Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
          </div>
        </Suspense>
      </div>

      {/* Modal form */}
      <Modal show={showForm()} title={editing() ? 'Edit Kelas' : 'Tambah Kelas'} onClose={() => setShowForm(false)}>
        <form onSubmit={submitForm} class="space-y-4">
          <div class="grid grid-cols-2 gap-3">
            <Input
              label="Tingkat (1–8)"
              type="number"
              min="1"
              max="8"
              required
              value={formTingkat()}
              onInput={(e) => setFormTingkat(e.currentTarget.value)}
            />
            <Input
              label="Huruf Kelas"
              required
              maxLength={1}
              value={formHuruf()}
              onInput={(e) => setFormHuruf(e.currentTarget.value.toUpperCase())}
              placeholder="A"
            />
          </div>
          <Input
            label="Spesialisasi (opsional)"
            value={formSpesialisasi()}
            onInput={(e) => setFormSpesialisasi(e.currentTarget.value)}
            placeholder="Kosongkan bila kelas umum"
          />
          <div class="flex justify-end gap-2 border-t border-secondary-100 dark:border-secondary-800 pt-4">
            <Button type="button" variant="secondary" onClick={() => setShowForm(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={saving()}>
              {saving() ? 'Menyimpan…' : 'Simpan'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal impor */}
      <Modal
        show={showImport() !== null}
        title={showImport() === 'definisi' ? 'Impor Definisi Kelas' : 'Impor Anggota Kelas'}
        onClose={() => setShowImport(null)}
        maxWidth="lg"
      >
        <div class="space-y-3">
          <p class="text-xs text-secondary-500 dark:text-secondary-400">
            {showImport() === 'definisi'
              ? 'Kolom: tingkat, huruf, spesialisasi (opsional). Spesialisasi boleh kosong.'
              : 'Kolom: nim, tingkat, huruf, spesialisasi (opsional). Isi spesialisasi bila lebih dari satu kelas XY.'}
          </p>
          <input
            type="file"
            accept=".csv,text/csv,text/plain"
            onChange={(e) => handleFile(e.currentTarget.files?.[0])}
            class="block w-full text-xs"
          />
          <textarea
            value={importText()}
            onInput={(e) => setImportText(e.currentTarget.value)}
            rows={8}
            placeholder={
              showImport() === 'definisi'
                ? 'tingkat,huruf,spesialisasi\n1,A,\n1,B,'
                : 'nim,tingkat,huruf,spesialisasi\n22030001,1,A,'
            }
            class="w-full rounded-xl border border-secondary-200 dark:border-secondary-700 bg-secondary-50/50 dark:bg-secondary-800/60 px-3 py-2 font-mono text-xs text-secondary-900 dark:text-white"
          />
          <Show when={importResult()}>
            {(result) => (
              <div class="space-y-2 rounded-xl border border-secondary-200 dark:border-secondary-800 p-3 text-xs">
                <div class="font-semibold">
                  Berhasil {result().success} · Dilewati {result().skipped} · Gagal {result().failed}
                </div>
                <Show when={result().errors.length > 0}>
                  <ul class="max-h-32 overflow-y-auto space-y-0.5 text-rose-600 dark:text-rose-300">
                    <For each={result().errors.slice(0, 50)}>
                      {(err) => (
                        <li>
                          Baris {err.row}: {err.pesan}
                        </li>
                      )}
                    </For>
                  </ul>
                </Show>
              </div>
            )}
          </Show>
          <div class="flex justify-end gap-2 border-t border-secondary-100 dark:border-secondary-800 pt-4">
            <Button variant="secondary" onClick={() => setShowImport(null)}>
              Tutup
            </Button>
            <Button onClick={submitImport} disabled={importing()}>
              {importing() ? 'Mengimpor…' : 'Impor'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal salin */}
      <Modal show={showCopy()} title="Salin Kelas dari Periode Lain" onClose={() => setShowCopy(false)}>
        <div class="space-y-4">
          <div>
            <label
              class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1.5"
              for="copy-source"
            >
              Periode Sumber
            </label>
            <select
              id="copy-source"
              value={copySource()}
              onChange={(e) => setCopySource(e.currentTarget.value)}
              class={selectClass}
            >
              <option value="">Pilih periode sumber…</option>
              <For each={(periodes()?.data ?? []).filter((p) => p.id !== periodeId())}>
                {(p) => <option value={p.id}>{p.nama}</option>}
              </For>
            </select>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <Input
              label="Penyesuaian Tingkat"
              type="number"
              value={copyOffset()}
              onInput={(e) => setCopyOffset(e.currentTarget.value)}
              placeholder="0 atau 1"
            />
            <div>
              <label
                class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1.5"
                for="copy-mode"
              >
                Mode Anggota
              </label>
              <select
                id="copy-mode"
                value={copyMode()}
                onChange={(e) => setCopyMode(e.currentTarget.value as 'merge' | 'replace')}
                class={selectClass}
              >
                <option value="merge">Gabung (lewati yang ada)</option>
                <option value="replace">Timpa anggota pada kelas target hasil pemetaan</option>
              </select>
            </div>
          </div>
          <label class="flex items-center gap-2 text-xs text-secondary-600 dark:text-secondary-300">
            <input
              type="checkbox"
              checked={copyInclude()}
              onChange={(e) => setCopyInclude(e.currentTarget.checked)}
              class="rounded border-secondary-300 text-action focus:ring-action"
            />
            Sertakan anggota kelas
          </label>
          <div class="flex justify-end gap-2 border-t border-secondary-100 dark:border-secondary-800 pt-4">
            <Button variant="secondary" onClick={() => setShowCopy(false)}>
              Batal
            </Button>
            <Button onClick={submitCopy} disabled={copying()}>
              {copying() ? 'Menyalin…' : 'Salin'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal anggota */}
      <Modal
        show={detailKelas() !== null}
        title={`Anggota ${detailKelas()?.label ?? ''}`}
        onClose={() => setDetailKelas(null)}
        maxWidth="lg"
      >
        <div class="space-y-3">
          <Suspense fallback={<div class="text-xs text-secondary-500">Memuat anggota…</div>}>
            <div class="max-h-80 overflow-y-auto rounded-xl border border-secondary-200 dark:border-secondary-800">
              <table class="w-full text-xs">
                <thead class="bg-secondary-50 dark:bg-secondary-800/60">
                  <tr>
                    <th class="px-3 py-2 text-left font-semibold">NIM</th>
                    <th class="px-3 py-2 text-left font-semibold">Nama</th>
                    <th class="px-3 py-2 text-left font-semibold">Angkatan</th>
                    <th class="px-3 py-2 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  <For
                    each={anggota() ?? []}
                    fallback={
                      <tr>
                        <td colspan={4} class="px-3 py-6 text-center text-secondary-500">
                          Belum ada anggota pada kelas ini.
                        </td>
                      </tr>
                    }
                  >
                    {(mhs) => (
                      <tr class="border-t border-secondary-100 dark:border-secondary-800">
                        <td class="px-3 py-2 font-mono">{mhs.nim}</td>
                        <td class="px-3 py-2">{mhs.nama}</td>
                        <td class="px-3 py-2">{mhs.angkatan ?? '—'}</td>
                        <td class="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => removeAnggota(mhs)}
                            class="rounded-full px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                          >
                            Keluarkan
                          </button>
                        </td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </div>
          </Suspense>
        </div>
      </Modal>
    </MainLayout>
  );
}
