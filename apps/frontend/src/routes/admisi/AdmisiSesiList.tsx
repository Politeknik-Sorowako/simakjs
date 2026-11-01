import { A } from '@solidjs/router';
import { createResource, createSignal, For, Show } from 'solid-js';
import { MainLayout } from '../../components/MainLayout';
import { Button } from '../../components/ui/Button';
import { useToast } from '../../contexts/ToastContext';
import { admisiAdminController } from '../../controllers/admisiAdminController';
import { periodeAkademikController } from '../../controllers/periodeAkademikController';

export default function AdmisiSesiList() {
  const toast = useToast();
  const [sessions, { refetch }] = createResource(() => admisiAdminController.getSessions());
  const [periodes] = createResource(() =>
    periodeAkademikController.getAll('', 1, 100, 'id', 'desc').then((r) => r.data || []),
  );
  const [showForm, setShowForm] = createSignal(false);
  const [editingSessionId, setEditingSessionId] = createSignal<number | null>(null);
  const [form, setForm] = createSignal<Record<string, string>>({});
  const [saving, setSaving] = createSignal(false);
  const [deleting, setDeleting] = createSignal<number | null>(null);

  const startCreate = () => {
    setEditingSessionId(null);
    const activeP = (periodes() || []).find((p) => p.aktif);
    setForm({
      periodeId: activeP ? activeP.id : '',
    });
    setShowForm(true);
  };

  const startEdit = (session: {
    id: number;
    kode?: string;
    nama: string;
    periodeId?: string | null;
    deskripsi?: string;
    tanggalMulai: string;
    tanggalTutup: string;
    tanggalVerif?: string;
    tanggalUjian?: string;
    tanggalPengumuman?: string;
    kuota?: number;
  }) => {
    setEditingSessionId(session.id);
    setForm({
      kode: session.kode || '',
      nama: session.nama || '',
      periodeId: session.periodeId || '',
      deskripsi: session.deskripsi || '',
      tanggalMulai: session.tanggalMulai || '',
      tanggalTutup: session.tanggalTutup || '',
      tanggalVerif: session.tanggalVerif || '',
      tanggalUjian: session.tanggalUjian || '',
      tanggalPengumuman: session.tanggalPengumuman || '',
      kuota: session.kuota ? String(session.kuota) : '',
    });
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        kode: form().kode,
        nama: form().nama,
        periodeId: form().periodeId || null,
        deskripsi: form().deskripsi || undefined,
        tanggalMulai: form().tanggalMulai,
        tanggalTutup: form().tanggalTutup,
        tanggalAkhir: form().tanggalTutup,
        tanggalVerif: form().tanggalVerif || undefined,
        tanggalUjian: form().tanggalUjian || undefined,
        tanggalPengumuman: form().tanggalPengumuman || undefined,
        kuota: form().kuota ? Number(form().kuota) : undefined,
      };

      if (editingSessionId()) {
        await admisiAdminController.updateSession(editingSessionId()!, payload);
        toast.showToast('Sesi admisi berhasil diperbarui!', 'success');
      } else {
        await admisiAdminController.createSession(payload);
        toast.showToast('Sesi berhasil dibuat!', 'success');
      }

      setShowForm(false);
      setEditingSessionId(null);
      refetch();
    } catch (err: unknown) {
      toast.showToast((err as Error).message || 'Gagal menyimpan sesi', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (id: number, current: boolean) => {
    try {
      await admisiAdminController.updateSession(id, { isActive: !current });
      refetch();
      toast.showToast('Status sesi diubah', 'success');
    } catch (err: unknown) {
      toast.showToast((err as Error).message, 'error');
    }
  };

  return (
    <MainLayout>
      <div class="p-4 md:p-6 max-w-6xl mx-auto">
        <div class="flex items-center justify-between mb-6">
          <div>
            <h1 class="text-2xl font-bold">Manajemen Sesi Admisi</h1>
            <p class="text-sm text-secondary-500">Kelola gelombang dan jalur pendaftaran</p>
          </div>
          <Button onClick={() => (showForm() ? setShowForm(false) : startCreate())}>
            {showForm() ? 'Batal' : '+ Sesi Baru'}
          </Button>
        </div>

        <Show when={showForm()}>
          <form
            onSubmit={handleSubmit}
            class="bg-white dark:bg-secondary-800/40 border border-secondary-200 dark:border-secondary-700 rounded-xl p-5 mb-6 grid md:grid-cols-3 gap-4 shadow-sm"
          >
            <div class="md:col-span-3 flex items-center justify-between border-b border-secondary-100 dark:border-secondary-700/60 pb-2">
              <h2 class="text-base font-bold text-ink dark:text-white">
                {editingSessionId() ? '✏️ Edit Sesi / Jalur Admisi' : '✨ Buat Sesi / Jalur Admisi Baru'}
              </h2>
              <span class="text-xs text-secondary-500">
                {editingSessionId() ? `ID Sesi: ${editingSessionId()}` : 'Jalur PMB Baru'}
              </span>
            </div>
            <div>
              <label class="text-sm font-medium block mb-1">Periode Semester</label>
              <select
                value={form().periodeId || ''}
                onChange={(e) => setForm((p) => ({ ...p, periodeId: e.currentTarget.value }))}
                class="w-full px-3 py-2 border border-secondary-300 dark:border-secondary-600 rounded-lg bg-white dark:bg-secondary-800 text-sm"
              >
                <option value="">-- Tanpa Periode --</option>
                <For each={periodes() || []}>
                  {(p) => (
                    <option value={p.id}>
                      {p.nama} ({p.id}){p.aktif ? ' - Aktif' : ''}
                    </option>
                  )}
                </For>
              </select>
            </div>
            <div>
              <label class="text-sm font-medium block mb-1">Kode</label>
              <input
                required
                value={form().kode || ''}
                onInput={(e) => setForm((p) => ({ ...p, kode: e.currentTarget.value }))}
                class="w-full px-3 py-2 border border-secondary-300 dark:border-secondary-600 rounded-lg bg-white dark:bg-secondary-800 text-sm"
                placeholder="GEL-1"
              />
            </div>
            <div>
              <label class="text-sm font-medium block mb-1">Nama</label>
              <input
                required
                value={form().nama || ''}
                onInput={(e) => setForm((p) => ({ ...p, nama: e.currentTarget.value }))}
                class="w-full px-3 py-2 border border-secondary-300 dark:border-secondary-600 rounded-lg bg-white dark:bg-secondary-800 text-sm"
                placeholder="Gelombang 1"
              />
            </div>
            <div>
              <label class="text-sm font-medium block mb-1">Deskripsi</label>
              <input
                value={form().deskripsi || ''}
                onInput={(e) => setForm((p) => ({ ...p, deskripsi: e.currentTarget.value }))}
                class="w-full px-3 py-2 border border-secondary-300 dark:border-secondary-600 rounded-lg bg-white dark:bg-secondary-800 text-sm"
              />
            </div>
            <div>
              <label class="text-sm font-medium block mb-1">Tgl Mulai</label>
              <input
                required
                type="date"
                value={form().tanggalMulai || ''}
                onInput={(e) => setForm((p) => ({ ...p, tanggalMulai: e.currentTarget.value }))}
                class="w-full px-3 py-2 border border-secondary-300 dark:border-secondary-600 rounded-lg bg-white dark:bg-secondary-800 text-sm"
              />
            </div>
            <div>
              <label class="text-sm font-medium block mb-1">Tgl Tutup</label>
              <input
                required
                type="date"
                value={form().tanggalTutup || ''}
                onInput={(e) => setForm((p) => ({ ...p, tanggalTutup: e.currentTarget.value }))}
                class="w-full px-3 py-2 border border-secondary-300 dark:border-secondary-600 rounded-lg bg-white dark:bg-secondary-800 text-sm"
              />
            </div>
            <div>
              <label class="text-sm font-medium block mb-1">Batas Pendaftar (Opsional)</label>
              <input
                type="number"
                placeholder="Kosongkan jika tak terbatas"
                value={form().kuota || ''}
                onInput={(e) => setForm((p) => ({ ...p, kuota: e.currentTarget.value }))}
                class="w-full px-3 py-2 border border-secondary-300 dark:border-secondary-600 rounded-lg bg-white dark:bg-secondary-800 text-sm"
              />
              <p class="text-[11px] text-secondary-400 mt-1">
                Pendaftaran otomatis ditutup jika pelamar mencapai batas ini.
              </p>
            </div>
            <div>
              <label class="text-sm font-medium block mb-1">Tgl Verif (opsional)</label>
              <input
                type="date"
                value={form().tanggalVerif || ''}
                onInput={(e) => setForm((p) => ({ ...p, tanggalVerif: e.currentTarget.value }))}
                class="w-full px-3 py-2 border border-secondary-300 dark:border-secondary-600 rounded-lg bg-white dark:bg-secondary-800 text-sm"
              />
            </div>
            <div>
              <label class="text-sm font-medium block mb-1">Tgl Ujian (opsional)</label>
              <input
                type="date"
                value={form().tanggalUjian || ''}
                onInput={(e) => setForm((p) => ({ ...p, tanggalUjian: e.currentTarget.value }))}
                class="w-full px-3 py-2 border border-secondary-300 dark:border-secondary-600 rounded-lg bg-white dark:bg-secondary-800 text-sm"
              />
            </div>
            <div>
              <label class="text-sm font-medium block mb-1">Tgl Pengumuman (opsional)</label>
              <input
                type="date"
                value={form().tanggalPengumuman || ''}
                onInput={(e) => setForm((p) => ({ ...p, tanggalPengumuman: e.currentTarget.value }))}
                class="w-full px-3 py-2 border border-secondary-300 dark:border-secondary-600 rounded-lg bg-white dark:bg-secondary-800 text-sm"
              />
            </div>
            <div class="md:col-span-3 flex items-center justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setShowForm(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={saving()}>
                {saving() ? 'Menyimpan...' : editingSessionId() ? 'Simpan Perubahan Sesi' : 'Buat Sesi'}
              </Button>
            </div>
          </form>
        </Show>

        <Show when={sessions.loading}>
          <div class="text-center py-8 text-secondary-400">Memuat...</div>
        </Show>

        <Show when={sessions.loading}>
          <div class="text-center py-8 text-secondary-400">Memuat...</div>
        </Show>

        <Show when={sessions()}>
          {(() => {
            const today = new Date();
            type SessionItem = {
              id: number;
              kode?: string;
              nama: string;
              periodeId?: string | null;
              periodeNama?: string | null;
              deskripsi?: string;
              tanggalMulai: string;
              tanggalTutup: string;
              tanggalVerif?: string;
              tanggalUjian?: string;
              tanggalPengumuman?: string;
              kuota?: number;
              isActive: boolean;
            };
            const all = (sessions()!.data || []) as SessionItem[];

            const aktif = all.filter(
              (s) => s.isActive && today >= new Date(s.tanggalMulai) && today <= new Date(s.tanggalTutup),
            );
            const akanDatang = all.filter((s) => s.isActive && today < new Date(s.tanggalMulai));
            const ditutup = all.filter((s) => s.isActive && today > new Date(s.tanggalTutup));
            const nonaktif = all.filter((s) => !s.isActive);

            const sections: { label: string; icon: string; color: string; items: SessionItem[] }[] = [];
            if (aktif.length)
              sections.push({ label: 'Sedang Berlangsung', icon: '🟢', color: 'border-l-green-500', items: aktif });
            if (akanDatang.length)
              sections.push({ label: 'Akan Datang', icon: '🟡', color: 'border-l-amber-400', items: akanDatang });
            if (nonaktif.length)
              sections.push({ label: 'Nonaktif', icon: '⚪', color: 'border-l-gray-400', items: nonaktif });
            if (ditutup.length)
              sections.push({ label: 'Sudah Ditutup', icon: '🔴', color: 'border-l-red-400', items: ditutup });

            return (
              <div class="space-y-6">
                <For each={sections}>
                  {(sec) => (
                    <div>
                      <h3 class="text-sm font-semibold text-secondary-500 uppercase tracking-wider mb-3 flex items-center gap-2">
                        {sec.icon} {sec.label} ({sec.items.length})
                      </h3>
                      <div class="grid gap-3">
                        <For each={sec.items}>
                          {(session: SessionItem) => {
                            const mulai = new Date(session.tanggalMulai);
                            const tutup = new Date(session.tanggalTutup);
                            const visibleToPublic = session.isActive && today >= mulai && today <= tutup;
                            return (
                              <div
                                class={`bg-white dark:bg-secondary-800/40 border border-secondary-200 dark:border-secondary-700 rounded-xl p-4 border-l-4 ${sec.color}`}
                              >
                                <div class="flex items-center justify-between">
                                  <div class="flex-1">
                                    <div class="flex items-center gap-2">
                                      <span class="font-semibold">{session.nama}</span>
                                      <Show when={session.periodeNama || session.periodeId}>
                                        <span class="text-xs px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 font-medium">
                                          🎓 {session.periodeNama || session.periodeId}
                                        </span>
                                      </Show>
                                      <span
                                        class={`text-xs px-2 py-0.5 rounded-full ${visibleToPublic ? 'bg-action-100 text-action' : 'bg-gray-100 text-gray-400'}`}
                                      >
                                        {visibleToPublic ? 'Terlihat' : 'Tersembunyi'}
                                      </span>
                                    </div>
                                    <div class="text-xs text-secondary-400 mt-0.5">
                                      {mulai.toLocaleDateString('id-ID', {
                                        day: 'numeric',
                                        month: 'long',
                                        year: 'numeric',
                                      })}{' '}
                                      —{' '}
                                      {tutup.toLocaleDateString('id-ID', {
                                        day: 'numeric',
                                        month: 'long',
                                        year: 'numeric',
                                      })}
                                    </div>
                                    <Show when={session.kuota}>
                                      <div class="text-xs text-secondary-500 font-medium mt-0.5">
                                        Batas Pendaftar: {session.kuota} orang (Dibatasi)
                                      </div>
                                    </Show>
                                    <Show when={!session.kuota}>
                                      <div class="text-xs text-secondary-400 mt-0.5">Batas Pendaftar: Tak Terbatas</div>
                                    </Show>
                                  </div>
                                  <div class="flex gap-2 flex-shrink-0 ml-4">
                                    <Show when={sec.label !== 'Nonaktif'}>
                                      <button
                                        onClick={() => handleToggleActive(session.id, true)}
                                        class="text-xs px-2 py-1 rounded border border-amber-300 text-amber-600 hover:bg-amber-50"
                                      >
                                        Nonaktifkan
                                      </button>
                                    </Show>
                                    <Show when={sec.label === 'Nonaktif'}>
                                      <button
                                        onClick={() => handleToggleActive(session.id, false)}
                                        class="text-xs px-2 py-1 rounded border border-green-300 text-green-600 hover:bg-green-50"
                                      >
                                        Aktifkan
                                      </button>
                                    </Show>
                                    <button
                                      type="button"
                                      onClick={() => startEdit(session)}
                                      class="text-xs px-2.5 py-1 rounded border border-secondary-300 dark:border-secondary-600 text-ink dark:text-white hover:bg-secondary-50 dark:hover:bg-secondary-700/60 font-medium cursor-pointer"
                                    >
                                      Edit
                                    </button>
                                    <A
                                      href={`/admisi/manajemen/sesi/${session.id}`}
                                      class="text-xs px-2.5 py-1 rounded border border-brand-300 text-action hover:bg-action-50 font-medium"
                                    >
                                      Detail
                                    </A>
                                  </div>
                                </div>
                              </div>
                            );
                          }}
                        </For>
                      </div>
                    </div>
                  )}
                </For>
              </div>
            );
          })()}
        </Show>
      </div>
    </MainLayout>
  );
}
