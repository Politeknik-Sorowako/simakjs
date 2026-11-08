import { A, useParams } from '@solidjs/router';
import { createResource, createSignal, Match, Show, Switch } from 'solid-js';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { rombelPraktikumController } from '../controllers/rombelPraktikumController';

export default function RombelEnroll() {
  const params = useParams<{ token: string }>();
  const auth = useAuth();
  const toast = useToast();
  const [enrolling, setEnrolling] = createSignal(false);
  const [enrolled, setEnrolled] = createSignal(false);
  const [error, setError] = createSignal('');

  const token = () => params.token;
  const dashboardHref = () => (auth.user()?.role === 'calon_mahasiswa' ? '/admisi/dashboard' : '/dashboard');

  const [info] = createResource(token, async (tok) => {
    if (!tok) return null;
    try {
      return await rombelPraktikumController.getPublicRombel(tok);
    } catch {
      setError('Token tidak valid atau sudah tidak aktif.');
      return null;
    }
  });

  const handleEnroll = async () => {
    const tok = token();
    if (!tok) return;
    setEnrolling(true);
    setError('');
    try {
      await rombelPraktikumController.enrollByToken(tok);
      setEnrolled(true);
      toast.showToast('Pendaftaran berhasil!', 'success');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal mendaftar. Mungkin sudah terdaftar atau kelas penuh.');
    } finally {
      setEnrolling(false);
    }
  };

  return (
    <div class="min-h-screen flex items-center justify-center p-4 bg-secondary-50 dark:bg-secondary-950">
      <div class="w-full max-w-lg bg-white dark:bg-secondary-900 rounded-2xl border border-secondary-200/80 dark:border-secondary-800 p-8">
        <Switch
          fallback={<div class="text-secondary-500 dark:text-secondary-300 text-center py-10">Memuat informasi...</div>}
        >
          <Match when={info.error || (info() === null && !info.loading)}>
            <div class="text-center py-10">
              <p class="text-danger-600 dark:text-danger-400 font-semibold mb-4">
                Link pendaftaran tidak valid atau telah dinonaktifkan.
              </p>
              <A href={auth.user() ? dashboardHref() : '/login'} class="text-action underline text-sm">
                {auth.user() ? 'Kembali ke Dashboard' : 'Kembali ke aplikasi'}
              </A>
            </div>
          </Match>
          <Match when={info()}>
            {(i) => (
              <div class="space-y-6">
                <div class="text-center">
                  <Badge variant={i().enrollmentEnabled ? 'success' : 'warning'}>
                    {i().enrollmentEnabled ? 'Pendaftaran Terbuka' : 'Pendaftaran Ditutup'}
                  </Badge>
                  <h1 class="mt-3 text-2xl font-heading font-bold text-secondary-900 dark:text-white">
                    {i().namaGroup}
                  </h1>
                  <p class="mt-1 text-sm text-secondary-500 dark:text-secondary-300">
                    {i().mataKuliah?.kode && i().mataKuliah?.nama
                      ? `${i().mataKuliah?.kode} — ${i().mataKuliah?.nama}`
                      : 'Rombel Praktikum'}
                  </p>
                </div>

                <div class="bg-secondary-50 dark:bg-secondary-800 rounded-xl p-4 text-sm space-y-2">
                  <p class="text-secondary-700 dark:text-secondary-200">
                    Instruktur: <span class="font-semibold">{i().instruktur?.nama || 'Belum ditentukan'}</span>
                  </p>
                  <p class="text-secondary-700 dark:text-secondary-200">
                    Terdaftar:{' '}
                    <span class="font-semibold">
                      {i().enrolledCount}
                      {i().enrollmentMaxStudents ? ` / ${i().enrollmentMaxStudents}` : ''}
                    </span>
                  </p>
                  <Show when={i().keterangan}>
                    <p class="text-secondary-600 dark:text-secondary-300">{i().keterangan}</p>
                  </Show>
                  <Show when={i().enrollmentExpiresAt}>
                    <p class="text-secondary-500 dark:text-secondary-400">
                      Berakhir: {new Date(i().enrollmentExpiresAt!).toLocaleString()}
                    </p>
                  </Show>
                </div>

                <Switch>
                  <Match when={!auth.bootstrapped()}>
                    <div class="text-center text-secondary-500 dark:text-secondary-300 text-sm py-4">
                      Memeriksa sesi akun...
                    </div>
                  </Match>
                  <Match when={enrolled()}>
                    <div class="text-center space-y-4 py-4">
                      <p class="text-success-600 dark:text-success-400 font-semibold">
                        Berhasil! Anda telah terdaftar pada rombel ini.
                      </p>
                      <A href={dashboardHref()} class="inline-block">
                        <Button variant="secondary">Kembali ke Dashboard</Button>
                      </A>
                    </div>
                  </Match>
                  <Match when={!auth.user()}>
                    <div class="text-center">
                      <p class="text-sm text-secondary-500 dark:text-secondary-300 mb-4">
                        Silakan masuk sebagai mahasiswa terlebih dahulu untuk mendaftar.
                      </p>
                      <A href={`/login?redirect=${encodeURIComponent(`/rombel/enroll/${token()}`)}`}>
                        <Button>Masuk / Login</Button>
                      </A>
                    </div>
                  </Match>
                  <Match when={auth.user()?.role !== 'mahasiswa'}>
                    <div class="text-center space-y-4">
                      <p class="text-sm text-warning-600 dark:text-warning-400 font-semibold">
                        Hanya akun mahasiswa yang dapat mendaftar mandiri.
                      </p>
                      <A href={dashboardHref()} class="inline-block">
                        <Button variant="secondary">Kembali ke Dashboard</Button>
                      </A>
                    </div>
                  </Match>
                  <Match when={auth.user()?.role === 'mahasiswa'}>
                    <div class="space-y-3">
                      <Show when={error() !== ''}>
                        <p class="text-sm text-danger-600 dark:text-danger-400 text-center">{error()}</p>
                      </Show>
                      <Button
                        onClick={handleEnroll}
                        loading={enrolling()}
                        disabled={!i().enrollmentEnabled}
                        class="w-full"
                        variant="primary"
                      >
                        {enrolling() ? 'Mendaftar...' : 'Daftar / Join Rombel'}
                      </Button>
                      <div class="text-center pt-1">
                        <A href={dashboardHref()} class="text-sm text-action hover:underline">
                          Kembali ke Dashboard
                        </A>
                      </div>
                    </div>
                  </Match>
                </Switch>
              </div>
            )}
          </Match>
        </Switch>
      </div>
    </div>
  );
}
