import { createEffect, createResource, createSignal, For, Show } from 'solid-js';
import { useToast } from '../../contexts/ToastContext';
import { type Dosen, dosenController } from '../../controllers/dosenController';
import { prodiController } from '../../controllers/prodiController';
import {
  type PejabatAkademikConfig,
  type PejabatSignerItem,
  systemController,
} from '../../controllers/systemController';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Input } from '../ui/Input';

function formatDosenFullName(d: Dosen): string {
  const depan = d.gelarDepan?.trim() || '';
  const nama = d.nama.trim();
  const belakang = d.gelarBelakang?.trim() || '';
  const base = [depan, nama].filter(Boolean).join(' ');
  return belakang ? `${base}, ${belakang}` : base;
}

function cleanNuptk(val?: string | null): string {
  if (!val) return '';
  const trimmed = val.trim();
  if (!trimmed || /^istc[-_]/i.test(trimmed)) return '';
  return trimmed;
}

function emptyItem(defaultJabatan: string): PejabatSignerItem {
  return { dosenId: null, nama: '', nuptk: '', nip: '', jabatan: defaultJabatan };
}

/**
 * Tab "Pejabat Penandatangan" — pengaturan global nama lengkap + gelar, NUPTK,
 * dan jabatan Wakil Direktur I Bidang Akademik serta Ketua Program Studi
 * masing-masing Program Studi untuk pencantuman resmi pada KHS & Transkrip
 * (termasuk saat di-approve/override oleh Admin).
 */
export default function TabPejabatAkademik() {
  const toast = useToast();
  const [config, { refetch }] = createResource(() => systemController.getPejabatAkademik());
  const [prodis] = createResource(async () => {
    const res = await prodiController.getAll(undefined, 1, 100);
    return res.data ?? [];
  });
  const [dosens] = createResource(async () => {
    const res = await dosenController.getAll(undefined, 1, 500, undefined, 'nama', 'asc');
    return res.data ?? [];
  });

  const [wadir1, setWadir1] = createSignal<PejabatSignerItem>(emptyItem('Wakil Direktur I Bidang Akademik'));
  const [kaprodiMap, setKaprodiMap] = createSignal<Record<string, PejabatSignerItem>>({});
  const [initialized, setInitialized] = createSignal(false);
  const [saving, setSaving] = createSignal(false);
  const [notice, setNotice] = createSignal('');

  createEffect(() => {
    const cfg = config();
    if (cfg && !initialized()) {
      const wNuptk = cleanNuptk(cfg.wadir1?.nuptk ?? cfg.wadir1?.nip);
      setWadir1({
        dosenId: cfg.wadir1?.dosenId ?? null,
        nama: cfg.wadir1?.nama ?? '',
        nuptk: wNuptk,
        nip: wNuptk,
        jabatan: cfg.wadir1?.jabatan || 'Wakil Direktur I Bidang Akademik',
      });
      const sanitizedMap: Record<string, PejabatSignerItem> = {};
      for (const [key, item] of Object.entries(cfg.kaprodiByProdi ?? {})) {
        const kNuptk = cleanNuptk(item.nuptk ?? item.nip);
        sanitizedMap[key] = {
          dosenId: item.dosenId ?? null,
          nama: item.nama ?? '',
          nuptk: kNuptk,
          nip: kNuptk,
          jabatan: item.jabatan ?? '',
        };
      }
      setKaprodiMap(sanitizedMap);
      setInitialized(true);
    }
  });

  // Bila dosens() selesai dimuat setelah config(), isi otomatis NUPTK yang masih kosong berdasarkan dosenId
  createEffect(() => {
    const dosenList = dosens() ?? [];
    if (!initialized() || dosenList.length === 0) return;
    const w = wadir1();
    if (w.dosenId && !w.nuptk) {
      const found = dosenList.find((d) => d.id === w.dosenId);
      const resolved = cleanNuptk(found?.nuptk);
      if (resolved) patchWadir1({ nuptk: resolved, nip: resolved });
    }
    const currentMap = kaprodiMap();
    let changed = false;
    const nextMap: Record<string, PejabatSignerItem> = { ...currentMap };
    for (const [key, item] of Object.entries(currentMap)) {
      if (item.dosenId && !item.nuptk) {
        const found = dosenList.find((d) => d.id === item.dosenId);
        const resolved = cleanNuptk(found?.nuptk);
        if (resolved) {
          nextMap[key] = { ...item, nuptk: resolved, nip: resolved };
          changed = true;
        }
      }
    }
    if (changed) setKaprodiMap(nextMap);
  });

  const getKaprodi = (prodiId: number, prodiNama: string): PejabatSignerItem => {
    return kaprodiMap()[String(prodiId)] ?? emptyItem(`Ketua Program Studi ${prodiNama}`);
  };

  const patchWadir1 = (patch: Partial<PejabatSignerItem>) => {
    setWadir1((prev) => ({ ...prev, ...patch }));
  };

  const patchKaprodi = (prodiId: number, prodiNama: string, patch: Partial<PejabatSignerItem>) => {
    const key = String(prodiId);
    setKaprodiMap((prev) => {
      const base = prev[key] ?? emptyItem(`Ketua Program Studi ${prodiNama}`);
      return { ...prev, [key]: { ...base, ...patch } };
    });
  };

  const onSelectDosenWadir1 = (dosenIdStr: string) => {
    if (!dosenIdStr) {
      patchWadir1({ dosenId: null });
      return;
    }
    const found = (dosens() ?? []).find((d) => String(d.id) === dosenIdStr);
    if (!found) return;
    const resolvedNuptk = cleanNuptk(found.nuptk);
    patchWadir1({
      dosenId: found.id,
      nama: formatDosenFullName(found),
      nuptk: resolvedNuptk,
      nip: resolvedNuptk,
    });
  };

  const onSelectDosenKaprodi = (prodiId: number, prodiNama: string, dosenIdStr: string) => {
    if (!dosenIdStr) {
      patchKaprodi(prodiId, prodiNama, { dosenId: null });
      return;
    }
    const found = (dosens() ?? []).find((d) => String(d.id) === dosenIdStr);
    if (!found) return;
    const resolvedNuptk = cleanNuptk(found.nuptk);
    patchKaprodi(prodiId, prodiNama, {
      dosenId: found.id,
      nama: formatDosenFullName(found),
      nuptk: resolvedNuptk,
      nip: resolvedNuptk,
    });
  };

  const handleSave = async () => {
    setSaving(true);
    setNotice('');
    try {
      const cleanedKaprodi: Record<string, PejabatSignerItem> = {};
      for (const [k, item] of Object.entries(kaprodiMap())) {
        const kNuptk = cleanNuptk(item.nuptk || item.nip);
        if (item.nama.trim() || kNuptk || item.dosenId) {
          cleanedKaprodi[k] = {
            dosenId: item.dosenId,
            nama: item.nama.trim(),
            nuptk: kNuptk,
            nip: kNuptk,
            jabatan: item.jabatan.trim(),
          };
        }
      }
      const wNuptk = cleanNuptk(wadir1().nuptk || wadir1().nip);
      const payload: PejabatAkademikConfig = {
        wadir1: {
          dosenId: wadir1().dosenId,
          nama: wadir1().nama.trim(),
          nuptk: wNuptk,
          nip: wNuptk,
          jabatan: wadir1().jabatan.trim() || 'Wakil Direktur I Bidang Akademik',
        },
        kaprodiByProdi: cleanedKaprodi,
      };
      await systemController.updatePejabatAkademik(payload);
      setInitialized(false);
      await refetch();
      setNotice('Pengaturan pejabat penandatangan berhasil disimpan.');
      toast.showToast('Pengaturan pejabat penandatangan diperbarui.', 'success');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Gagal menyimpan pengaturan pejabat penandatangan.';
      setNotice(msg);
      toast.showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const sampleProdi = () => (prodis() ?? [])[0] ?? null;
  const sampleKaprodi = () => {
    const p = sampleProdi();
    return p ? getKaprodi(p.id, p.nama) : emptyItem('Ketua Program Studi');
  };

  return (
    <div class="flex flex-col gap-6">
      <p class="text-sm text-secondary-500 dark:text-secondary-400">
        Tentukan nama lengkap (beserta gelar) dan NUPTK pejabat penandatangan resmi agar selalu tercantum pada hasil
        cetak &amp; PDF KHS serta Transkrip Nilai Akademik, termasuk apabila approval dilakukan oleh Admin. Bila
        dikosongkan, sistem otomatis memakai akun aktif ber-role terkait.
      </p>

      <Show when={notice()}>
        <div class="rounded-xl border border-success-200 bg-success-50 px-4 py-3 text-sm text-success-700 dark:border-success-800 dark:bg-success-900/30 dark:text-success-400">
          {notice()}
        </div>
      </Show>

      {/* Kartu 1: Wakil Direktur I Bidang Akademik */}
      <Card>
        <div class="flex flex-col gap-4">
          <div>
            <h2 class="text-base font-bold text-secondary-900 dark:text-white">Wakil Direktur I Bidang Akademik</h2>
            <p class="text-xs text-secondary-500 dark:text-secondary-400">
              Pejabat penandatangan "Mengetahui" lintas seluruh Program Studi.
            </p>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label class="flex flex-col gap-1.5 text-sm font-semibold text-secondary-700 dark:text-secondary-200 md:col-span-2">
              Pilih Cepat dari Data Dosen
              <select
                value={wadir1().dosenId ? String(wadir1().dosenId) : ''}
                onChange={(e) => onSelectDosenWadir1(e.currentTarget.value)}
                class="rounded-xl border border-secondary-200 bg-white px-3.5 py-2.5 text-sm text-secondary-800 focus:border-action focus:outline-none dark:border-secondary-700 dark:bg-secondary-900 dark:text-secondary-100"
              >
                <option value="">— Isi manual / kosongkan —</option>
                <For each={dosens() ?? []}>
                  {(d) => (
                    <option value={String(d.id)}>
                      {formatDosenFullName(d)} (
                      {cleanNuptk(d.nuptk) ? `NUPTK: ${cleanNuptk(d.nuptk)}` : 'Belum ada NUPTK'})
                    </option>
                  )}
                </For>
              </select>
            </label>

            <label class="flex flex-col gap-1.5 text-sm font-semibold text-secondary-700 dark:text-secondary-200">
              Nama Lengkap &amp; Gelar
              <Input
                value={wadir1().nama}
                onInput={(e) => patchWadir1({ nama: e.currentTarget.value })}
                placeholder="Contoh: Dr. Budi Santoso, S.T., M.T."
                maxLength={200}
              />
            </label>

            <label class="flex flex-col gap-1.5 text-sm font-semibold text-secondary-700 dark:text-secondary-200">
              NUPTK
              <Input
                value={wadir1().nuptk}
                onInput={(e) => patchWadir1({ nuptk: e.currentTarget.value, nip: e.currentTarget.value })}
                placeholder="Contoh: 1234567890123456"
                maxLength={50}
              />
            </label>

            <label class="flex flex-col gap-1.5 text-sm font-semibold text-secondary-700 dark:text-secondary-200 md:col-span-2">
              Label Jabatan
              <Input
                value={wadir1().jabatan}
                onInput={(e) => patchWadir1({ jabatan: e.currentTarget.value })}
                placeholder="Wakil Direktur I Bidang Akademik"
                maxLength={150}
              />
            </label>
          </div>
        </div>
      </Card>

      {/* Kartu 2: Ketua Program Studi Masing-Masing Prodi */}
      <Card>
        <div class="flex flex-col gap-5">
          <div>
            <h2 class="text-base font-bold text-secondary-900 dark:text-white">
              Ketua Program Studi (Per Program Studi)
            </h2>
            <p class="text-xs text-secondary-500 dark:text-secondary-400">
              Pejabat penandatangan "Menyetujui" sesuai program studi mahasiswa.
            </p>
          </div>

          <Show
            when={(prodis() ?? []).length > 0}
            fallback={<p class="text-sm text-secondary-400 italic">Memuat daftar program studi...</p>}
          >
            <div class="divide-y divide-secondary-100 dark:divide-secondary-800">
              <For each={prodis() ?? []}>
                {(prodi) => {
                  const item = () => getKaprodi(prodi.id, prodi.nama);
                  return (
                    <div class="py-4 first:pt-0 last:pb-0 flex flex-col gap-3">
                      <div class="flex items-center justify-between gap-2">
                        <span class="text-sm font-bold text-secondary-900 dark:text-white">
                          {prodi.nama}{' '}
                          <span class="text-xs font-normal text-secondary-500">
                            ({prodi.jenjang} · {prodi.kode})
                          </span>
                        </span>
                      </div>

                      <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <label class="flex flex-col gap-1 text-xs font-semibold text-secondary-600 dark:text-secondary-300">
                          Pilih Cepat Dosen
                          <select
                            value={item().dosenId ? String(item().dosenId) : ''}
                            onChange={(e) => onSelectDosenKaprodi(prodi.id, prodi.nama, e.currentTarget.value)}
                            class="rounded-xl border border-secondary-200 bg-white px-3 py-2 text-sm text-secondary-800 focus:border-action focus:outline-none dark:border-secondary-700 dark:bg-secondary-900 dark:text-secondary-100"
                          >
                            <option value="">— Isi manual / kosongkan —</option>
                            <For each={dosens() ?? []}>
                              {(d) => (
                                <option value={String(d.id)}>
                                  {formatDosenFullName(d)} (
                                  {cleanNuptk(d.nuptk) ? `NUPTK: ${cleanNuptk(d.nuptk)}` : 'Belum ada NUPTK'})
                                </option>
                              )}
                            </For>
                          </select>
                        </label>

                        <label class="flex flex-col gap-1 text-xs font-semibold text-secondary-600 dark:text-secondary-300">
                          Nama Lengkap &amp; Gelar
                          <Input
                            value={item().nama}
                            onInput={(e) => patchKaprodi(prodi.id, prodi.nama, { nama: e.currentTarget.value })}
                            placeholder="Nama lengkap Kaprodi"
                            maxLength={200}
                          />
                        </label>

                        <label class="flex flex-col gap-1 text-xs font-semibold text-secondary-600 dark:text-secondary-300">
                          NUPTK
                          <Input
                            value={item().nuptk}
                            onInput={(e) =>
                              patchKaprodi(prodi.id, prodi.nama, {
                                nuptk: e.currentTarget.value,
                                nip: e.currentTarget.value,
                              })
                            }
                            placeholder="Contoh: 1234567890123456"
                            maxLength={50}
                          />
                        </label>
                      </div>
                    </div>
                  );
                }}
              </For>
            </div>
          </Show>
        </div>
      </Card>

      {/* Kartu 3: Pratinjau Blok Pengesahan KHS */}
      <Card>
        <p class="mb-4 text-xs font-bold uppercase tracking-wider text-secondary-400">
          Pratinjau Blok Pengesahan KHS (Setelah Disetujui)
        </p>
        <div class="rounded-2xl border border-secondary-100 bg-white p-6 dark:border-secondary-800 dark:bg-secondary-950">
          <div class="grid grid-cols-3 items-start gap-4 text-xs text-secondary-700 dark:text-secondary-200">
            <div class="text-center">
              <p>Mengetahui,</p>
              <p class="font-semibold">{wadir1().jabatan || 'Wakil Direktur I Bidang Akademik'}</p>
              <div class="my-3 flex h-12 items-center justify-center">
                <span class="rounded-lg border border-action/30 bg-action-50 px-2.5 py-1 text-[10px] font-semibold text-action">
                  Disahkan Digital
                </span>
              </div>
              <p class="font-bold underline">{wadir1().nama || '...............................................'}</p>
              <Show when={cleanNuptk(wadir1().nuptk)}>
                <p class="mt-0.5 text-[11px] text-secondary-500">NUPTK. {cleanNuptk(wadir1().nuptk)}</p>
              </Show>
            </div>

            <div class="flex flex-col items-center justify-center text-center pt-5">
              <div class="flex h-16 w-16 items-center justify-center rounded-xl border border-dashed border-secondary-300 text-[10px] text-secondary-400">
                QR TTE
              </div>
              <span class="mt-1 text-[10px] text-secondary-400">Verifikasi /v/:uuid</span>
            </div>

            <div class="text-center">
              <p>Menyetujui,</p>
              <p class="font-semibold">
                {sampleKaprodi().jabatan ||
                  (sampleProdi() ? `Ketua Program Studi ${sampleProdi()!.nama}` : 'Ketua Program Studi')}
              </p>
              <div class="my-3 flex h-12 items-center justify-center">
                <span class="rounded-lg border border-action/30 bg-action-50 px-2.5 py-1 text-[10px] font-semibold text-action">
                  Disetujui Digital
                </span>
              </div>
              <p class="font-bold underline">
                {sampleKaprodi().nama || '...............................................'}
              </p>
              <Show when={cleanNuptk(sampleKaprodi().nuptk)}>
                <p class="mt-0.5 text-[11px] text-secondary-500">NUPTK. {cleanNuptk(sampleKaprodi().nuptk)}</p>
              </Show>
            </div>
          </div>
        </div>
      </Card>

      <div class="flex justify-end">
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving() || config.loading}
          class="rounded-full bg-action px-6 py-2.5 text-sm font-bold text-white transition-all hover:bg-action-dark active:scale-95 disabled:opacity-50"
        >
          {saving() ? 'Menyimpan...' : 'Simpan Pengaturan Pejabat'}
        </button>
      </div>
    </div>
  );
}
