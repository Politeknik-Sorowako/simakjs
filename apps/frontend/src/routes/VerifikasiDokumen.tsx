import { useNavigate, useParams } from '@solidjs/router';
import { createEffect, createSignal, For, type JSX, Match, Show, Switch } from 'solid-js';
import logoPoliteknik from '../assets/logo.png';
import { Button } from '../components/ui/Button';
import { TurnstileWidget } from '../components/ui/TurnstileWidget';
import { useAuth } from '../contexts/AuthContext';
import {
  type ApprovalTrackingStep,
  documentSignatureController,
  type SealedDocumentSnapshotResult,
  type SignatureInfo,
} from '../controllers/documentSignatureController';
import { generateSealedKhsPdf, type SealedKhsMataKuliah } from '../utils/khs-pdf';
import { generateSealedDocumentPdf } from '../utils/sealed-document-pdf';

const TURNSTILE_SITE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined) || '';

function extractKode(raw: string): string {
  const m = raw.trim().match(/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i);
  return m ? m[0] : raw.trim();
}

function formatDocType(docType?: string | null): string {
  switch (docType) {
    case 'KHS':
      return 'Kartu Hasil Studi (KHS)';
    case 'BKD':
      return 'Laporan Beban Kerja Dosen (BKD)';
    case 'SKPI':
      return 'Surat Keterangan Pendamping Ijazah (SKPI)';
    case 'TRANSKRIP':
      return 'Transkrip Akademik';
    case 'TL_COACHING':
      return 'Formulir Coaching & Pembinaan Mahasiswa';
    case 'TL_PEMANGGILAN_ORTU':
      return 'Berita Acara Pembinaan & Pemanggilan Orang Tua';
    case 'TL_BA_KOMDIS':
      return 'Berita Acara Sidang Komisi Disiplin';
    default:
      return docType || '-';
  }
}

function fmt2(val: unknown): string {
  if (val === null || val === undefined || val === '') return '-';
  const num = Number(val);
  return Number.isNaN(num) ? '-' : num.toFixed(2);
}

function confirmLabelFor(docType?: string | null): string {
  return docType === 'BKD' ? 'NIP / NUPTK Dosen' : 'NIM Mahasiswa';
}

function confirmPlaceholderFor(docType?: string | null): string {
  return docType === 'BKD' ? 'Masukkan NIP atau NUPTK dosen...' : 'Masukkan NIM mahasiswa...';
}

function isBkdDoc(docType?: string | null): boolean {
  return docType === 'BKD';
}

function buildResultInfo(res: SignatureInfo): Record<string, string> {
  const base: Record<string, string> = {
    'Jenis Dokumen': formatDocType(res.docType),
  };
  if (isBkdDoc(res.docType)) {
    base['Nama Dosen'] = res.namaMask || '-';
  } else {
    base.Nama = res.namaMask || '-';
    base.NIM = res.nimMask || '-';
  }
  if (res.prodi) base['Program Studi'] = res.prodi;
  if (res.periodeNama) base.Periode = res.periodeNama;
  base['Waktu TTE'] = res.signedAtWITA ? `${res.signedAtWITA} (WITA)` : '-';
  base['UUID Dokumen'] = res.verifyUuid || '-';
  base['Fingerprint (SHA-256)'] = res.docHash || res.docHashShort || '-';
  return base;
}

function snapshotSummaryItems(docType: string, snap: Record<string, unknown>): { label: string; value: string }[] {
  const nested =
    snap.snapshot && typeof snap.snapshot === 'object' ? (snap.snapshot as Record<string, unknown>) : undefined;
  const str = (v: unknown, fallback = '-') => (v === null || v === undefined || v === '' ? fallback : String(v));
  if (docType === 'BKD') {
    const ring = (snap.ringkasan as Record<string, unknown> | undefined) ?? {};
    const sks = (ring.sksDiampu as Record<string, unknown> | undefined) ?? {};
    return [
      { label: 'Nama Dosen', value: str(snap.dosenNama ?? snap.nama) },
      { label: 'NIP / NUPTK', value: [str(snap.nip, ''), str(snap.nuptk, '')].filter(Boolean).join(' / ') || '-' },
      { label: 'Program Studi', value: str(snap.prodi) },
      { label: 'Periode', value: str(snap.periodeNama ?? snap.periodeId) },
      {
        label: 'SKS Diampu',
        value: `${str(sks.total ?? ring.grandSks ?? 0)} (Teori ${str(sks.teori ?? 0)} · Prak ${str(sks.praktikum ?? 0)})`,
      },
      { label: 'Total Pertemuan', value: str(ring.grandPertemuan ?? ring.totalPertemuan ?? 0) },
      { label: 'Total Menit', value: str(ring.grandMenit ?? ring.totalMenit ?? 0) },
      { label: 'Bimbingan', value: str(ring.totalBimbingan ?? 0) },
    ];
  }
  if (docType === 'SKPI') {
    return [
      { label: 'Nama Mahasiswa', value: str(snap.nama) },
      { label: 'NIM', value: str(snap.nim) },
      { label: 'Program Studi', value: str(snap.prodi) },
      { label: 'Tahun Terbit', value: str(snap.tahunTerbit) },
      { label: 'Total Kegiatan', value: str(snap.totalKegiatan) },
      { label: 'Total Poin', value: str(snap.totalPoin) },
    ];
  }
  const source = nested ?? snap;
  const items: { label: string; value: string }[] = [];
  for (const [k, v] of Object.entries(source)) {
    if (items.length >= 12) break;
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      items.push({ label: k, value: String(v) });
    }
  }
  return items.length > 0
    ? items
    : [
        { label: 'Nama', value: str(snap.nama) },
        { label: 'NIM', value: str(snap.nim) },
        { label: 'Program Studi', value: str(snap.prodi) },
      ];
}

export default function VerifikasiDokumen() {
  const params = useParams<{ uuid: string }>();
  const navigate = useNavigate();
  const auth = useAuth();
  const [input, setInput] = createSignal('');
  const [currentUuid, setCurrentUuid] = createSignal(params.uuid ?? '');
  const [result, setResult] = createSignal<SignatureInfo | null>(null);
  const [loading, setLoading] = createSignal(false);
  const [formError, setFormError] = createSignal('');
  const [turnstileToken, setTurnstileToken] = createSignal('');
  const [turnstileReset, setTurnstileReset] = createSignal(0);
  const [attemptedUuid, setAttemptedUuid] = createSignal('');

  // State konfirmasi identitas (NIM / NIP-NUPTK) untuk membuka snapshot tersegel & unduh PDF.
  const [confirmValue, setConfirmValue] = createSignal('');
  const [unlockLoading, setUnlockLoading] = createSignal(false);
  const [unlockError, setUnlockError] = createSignal('');
  const [unlockedSnapshot, setUnlockedSnapshot] = createSignal<SealedDocumentSnapshotResult | null>(null);
  const [pdfDownloading, setPdfDownloading] = createSignal(false);

  const showVerificationForm = () => result()?.status !== 'VALID';

  const resetVerification = () => {
    setResult(null);
    setInput('');
    setCurrentUuid('');
    setAttemptedUuid('');
    setFormError('');
    setConfirmValue('');
    setUnlockError('');
    setUnlockedSnapshot(null);
    resetCaptcha();
    navigate('/verifikasi', { replace: true });
  };

  const resetCaptcha = () => {
    if (!TURNSTILE_SITE_KEY) return;
    setTurnstileToken('');
    setTurnstileReset((c) => c + 1);
  };

  const runVerify = async (code: string, token: string) => {
    if (!code || loading()) return;
    setLoading(true);
    setFormError('');
    setUnlockedSnapshot(null);
    setUnlockError('');
    try {
      const res = await documentSignatureController
        .verifyPublic(code, token)
        .catch((): SignatureInfo => ({ status: 'NOT_FOUND' }));
      if (res.error) {
        setFormError(res.error);
        setResult(null);
        return;
      }
      setResult(res);
    } finally {
      setLoading(false);
      resetCaptcha();
    }
  };

  const maybeVerify = () => {
    const code = currentUuid();
    const token = turnstileToken();
    if (!code || loading()) return;
    if (TURNSTILE_SITE_KEY && !token) return;
    if (attemptedUuid() === code) return;
    setAttemptedUuid(code);
    void runVerify(code, token);
  };
  createEffect(maybeVerify);

  const submit = () => {
    const code = extractKode(input());
    if (!code) return;
    if (TURNSTILE_SITE_KEY && !turnstileToken()) {
      setFormError('Selesaikan verifikasi keamanan terlebih dahulu.');
      return;
    }
    setFormError('');
    setCurrentUuid(code);
    setAttemptedUuid('');
    const base = window.location.pathname.startsWith('/v/') ? '/v' : '/verifikasi';
    navigate(`${base}/${code}`, { replace: true });
  };

  const handleUnlockSnapshot = async (e: Event) => {
    e.preventDefault();
    const code = result()?.verifyUuid || currentUuid();
    const value = confirmValue().trim();
    if (!code || !value) return;
    if (TURNSTILE_SITE_KEY && !turnstileToken()) {
      setUnlockError('Selesaikan verifikasi keamanan terlebih dahulu.');
      return;
    }
    setUnlockLoading(true);
    setUnlockError('');
    try {
      const snap = await documentSignatureController.unlockPublicSnapshot(code, value, turnstileToken());
      setUnlockedSnapshot(snap);
    } catch (err: unknown) {
      setUnlockError(err instanceof Error ? err.message : 'Identitas tidak cocok atau gagal membuka rincian dokumen.');
      setUnlockedSnapshot(null);
    } finally {
      setUnlockLoading(false);
      resetCaptcha();
    }
  };

  const handleDownloadPdf = async () => {
    const snap = unlockedSnapshot();
    if (!snap) return;
    setPdfDownloading(true);
    try {
      if (snap.docType === 'KHS') {
        await generateSealedKhsPdf({
          verifyUuid: snap.verifyUuid,
          verifyUrl: snap.verifyUrl,
          docHash: snap.docHash,
          signedAtWITA: snap.signedAtWITA,
          signerNama: snap.signerNama,
          signerJabatan: snap.signerJabatan,
          payloadSnapshot: snap.payloadSnapshot,
          kop: snap.kop,
          kopLogoDataUrl: snap.kopLogoDataUrl,
          pejabatFallback: snap.pejabatFallback,
        });
      } else {
        await generateSealedDocumentPdf({
          docType: snap.docType,
          verifyUuid: snap.verifyUuid,
          verifyUrl: snap.verifyUrl,
          docHash: snap.docHash,
          signedAtWITA: snap.signedAtWITA,
          signerNama: snap.signerNama,
          signerJabatan: snap.signerJabatan,
          payloadSnapshot: snap.payloadSnapshot,
          kop: snap.kop,
          kopLogoDataUrl: snap.kopLogoDataUrl,
        });
      }
    } finally {
      setPdfDownloading(false);
    }
  };

  const downloadLabel = () => {
    switch (unlockedSnapshot()?.docType) {
      case 'KHS':
        return 'Unduh PDF KHS Resmi (TTE)';
      case 'BKD':
        return 'Unduh PDF BKD Resmi (TTE)';
      case 'SKPI':
        return 'Unduh PDF SKPI Resmi (TTE)';
      case 'TRANSKRIP':
        return 'Unduh PDF Transkrip Resmi (TTE)';
      default:
        return 'Unduh PDF Dokumen Resmi (TTE)';
    }
  };

  const snapshotMataKuliah = (): SealedKhsMataKuliah[] => {
    const raw = unlockedSnapshot()?.payloadSnapshot?.mataKuliah;
    return Array.isArray(raw) ? (raw as SealedKhsMataKuliah[]) : [];
  };

  return (
    <div class="min-h-screen flex items-center justify-center p-4 py-10 bg-secondary-50 dark:bg-secondary-950">
      <div
        class={`w-full transition-all bg-white dark:bg-secondary-900 rounded-2xl border border-secondary-200/80 dark:border-secondary-800 p-5 sm:p-8 ${
          unlockedSnapshot() ? 'max-w-3xl' : 'max-w-xl'
        }`}
      >
        <div class="text-center mb-6">
          <img
            src={logoPoliteknik}
            alt="Logo Politeknik Sorowako"
            class="mx-auto mb-3 h-16 w-16 object-contain sm:h-20 sm:w-20"
          />
          <p class="text-caption font-semibold uppercase tracking-[0.2em] text-secondary-500 dark:text-secondary-300">
            Politeknik Sorowako
          </p>
          <h1 class="mt-1 text-xl font-heading font-bold text-secondary-900 dark:text-white sm:text-2xl">
            Verifikasi Dokumen
          </h1>
          <p class="mt-1 text-sm text-secondary-500 dark:text-secondary-300">
            Memeriksa keaslian tanda tangan digital &amp; jejak pengesahan dokumen resmi Politeknik Sorowako.
          </p>
        </div>

        <Show when={showVerificationForm()}>
          <Show when={TURNSTILE_SITE_KEY}>
            <div class="mb-2 flex flex-col items-center">
              <TurnstileWidget
                siteKey={TURNSTILE_SITE_KEY}
                theme={auth.theme() === 'dark' ? 'dark' : 'light'}
                onVerify={(token) => {
                  setTurnstileToken(token);
                  setFormError('');
                }}
                onExpire={() => setTurnstileToken('')}
                onError={() => setTurnstileToken('')}
                resetCounter={turnstileReset()}
              />
              <Show when={!turnstileToken()}>
                <span class="mt-1 text-xs text-secondary-400 dark:text-secondary-500">
                  Selesaikan verifikasi keamanan sebelum memeriksa dokumen.
                </span>
              </Show>
            </div>
          </Show>

          <Show when={formError()}>
            <p class="mb-2 text-center text-xs font-semibold text-danger-600 dark:text-danger-400">{formError()}</p>
          </Show>
        </Show>

        <Show when={showVerificationForm()}>
          <form
            class="mb-6 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <input
              value={input()}
              onInput={(e) => setInput(e.currentTarget.value)}
              placeholder="Tempel kode atau tautan verifikasi…"
              aria-label="Kode atau tautan verifikasi"
              class="w-full rounded-xl border border-secondary-200 bg-secondary-50 px-3 py-2 text-sm text-secondary-800 placeholder:text-secondary-400 dark:border-secondary-700 dark:bg-secondary-800 dark:text-secondary-100"
            />
            <Button type="submit" variant="primary">
              Verifikasi
            </Button>
          </form>
        </Show>

        <Show
          when={!loading() && result()}
          fallback={
            <Show
              when={loading()}
              fallback={
                <div class="flex flex-col items-center justify-center py-8 text-center text-secondary-500 dark:text-secondary-300">
                  <svg
                    class="mb-2 h-6 w-6 text-secondary-400"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    aria-hidden="true"
                  >
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
                    />
                  </svg>
                  <p class="text-sm">
                    {currentUuid()
                      ? 'Selesaikan verifikasi keamanan untuk memeriksa keaslian dokumen.'
                      : 'Masukkan kode atau tautan verifikasi dari dokumen untuk memulai pemeriksaan.'}
                  </p>
                </div>
              }
            >
              <div class="flex flex-col items-center justify-center py-10 text-secondary-500 dark:text-secondary-300">
                <div class="mb-3 h-6 w-6 animate-spin rounded-full border-2 border-action border-t-transparent" />
                <p class="text-sm">Memeriksa keaslian dokumen…</p>
              </div>
            </Show>
          }
        >
          <Switch fallback={null}>
            <Match when={result()?.status === 'VALID' ? result() : undefined}>
              {(res) => (
                <div class="space-y-5">
                  <ResultCard
                    type="success"
                    icon={
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    }
                    title="Dokumen Valid & Asli"
                    subtitle="Tanda tangan digital dokumen ini terverifikasi, unik, dan diterbitkan oleh Politeknik Sorowako."
                    data={() => {
                      const info = buildResultInfo(res());
                      if (!info['UUID Dokumen'] || info['UUID Dokumen'] === '-') {
                        info['UUID Dokumen'] = currentUuid();
                      }
                      return info;
                    }}
                  />

                  {/* Timeline Tracking Pengesahan */}
                  <Show when={res().approvalTracking && res().approvalTracking!.length > 0}>
                    <TrackingTimeline steps={res().approvalTracking!} />
                  </Show>

                  {/* Kartu konfirmasi identitas & unduh salinan resmi (semua jenis dokumen) */}
                  <Show when={res().canDownloadSealedPdf}>
                    <div class="rounded-2xl border border-action/20 bg-action-50/40 p-5 dark:border-blue-800 dark:bg-blue-950/25">
                      <h3 class="text-sm font-bold text-secondary-900 dark:text-white">
                        {isBkdDoc(res().docType)
                          ? 'Verifikasi Keidentikan & Unduh Salinan Resmi BKD'
                          : 'Verifikasi Keidentikan & Unduh Salinan Resmi Dokumen'}
                      </h3>
                      <p class="mt-1 text-xs text-secondary-600 dark:text-secondary-300">
                        {isBkdDoc(res().docType)
                          ? 'Masukkan NIP atau NUPTK dosen pemilik dokumen untuk membuka rincian tersegel dan mengunduh file PDF BKD resmi yang identik dengan aslinya.'
                          : 'Masukkan NIM mahasiswa pemilik dokumen untuk membuka rincian tersegel dan mengunduh file PDF resmi yang identik dengan aslinya.'}
                      </p>

                      <Show when={TURNSTILE_SITE_KEY && !unlockedSnapshot()}>
                        <div class="mt-3 flex flex-col items-center">
                          <TurnstileWidget
                            siteKey={TURNSTILE_SITE_KEY}
                            theme={auth.theme() === 'dark' ? 'dark' : 'light'}
                            onVerify={(token) => {
                              setTurnstileToken(token);
                              setUnlockError('');
                            }}
                            onExpire={() => setTurnstileToken('')}
                            onError={() => setTurnstileToken('')}
                            resetCounter={turnstileReset()}
                          />
                          <Show when={!turnstileToken()}>
                            <span class="mt-1 text-xs text-secondary-400 dark:text-secondary-500">
                              Selesaikan verifikasi keamanan untuk membuka &amp; mengunduh dokumen.
                            </span>
                          </Show>
                        </div>
                      </Show>

                      <Show
                        when={unlockedSnapshot()}
                        fallback={
                          <form class="mt-3 flex flex-col sm:flex-row gap-2" onSubmit={handleUnlockSnapshot}>
                            <input
                              type="text"
                              value={confirmValue()}
                              onInput={(e) => setConfirmValue(e.currentTarget.value)}
                              placeholder={confirmPlaceholderFor(res().docType)}
                              aria-label={confirmLabelFor(res().docType)}
                              class="w-full rounded-xl border border-secondary-200 bg-white px-3.5 py-2 text-sm text-secondary-900 dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
                            />
                            <button
                              type="submit"
                              disabled={unlockLoading() || !confirmValue().trim()}
                              class="whitespace-nowrap rounded-full bg-action px-5 py-2 text-sm font-bold text-white transition-all hover:bg-action-dark active:scale-95 disabled:opacity-50"
                            >
                              {unlockLoading() ? 'Memverifikasi...' : 'Buka & Unduh'}
                            </button>
                          </form>
                        }
                      >
                        {(snap) => (
                          <div class="mt-4 space-y-4">
                            <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3 border border-secondary-200/70 dark:bg-secondary-900 dark:border-secondary-700">
                              <Show
                                when={snap().docType === 'KHS'}
                                fallback={
                                  <div class="text-xs text-secondary-700 dark:text-secondary-200">
                                    <p class="font-bold text-secondary-900 dark:text-white">
                                      {formatDocType(snap().docType)}
                                    </p>
                                    <p>Rincian dokumen berhasil dibuka &amp; terverifikasi.</p>
                                  </div>
                                }
                              >
                                <div class="text-xs text-secondary-700 dark:text-secondary-200">
                                  <p class="font-bold text-secondary-900 dark:text-white">
                                    {String(snap().payloadSnapshot.nama ?? '-')} (
                                    {String(snap().payloadSnapshot.nim ?? '-')})
                                  </p>
                                  <p>
                                    IPS: <b>{fmt2(snap().payloadSnapshot.ipSemester)}</b> • IPK:{' '}
                                    <b>{fmt2(snap().payloadSnapshot.ipk)}</b> • Total SKS:{' '}
                                    <b>{String(snap().payloadSnapshot.totalSks ?? '-')}</b>
                                  </p>
                                </div>
                              </Show>
                              <button
                                type="button"
                                onClick={() => void handleDownloadPdf()}
                                disabled={pdfDownloading()}
                                class="rounded-full bg-emerald-600 px-5 py-2 text-xs font-bold text-white transition-all hover:bg-emerald-700 active:scale-95 disabled:opacity-50"
                              >
                                {pdfDownloading() ? 'Menyiapkan PDF...' : downloadLabel()}
                              </button>
                            </div>

                            <Show
                              when={snap().docType === 'KHS'}
                              fallback={
                                <div class="rounded-xl border border-secondary-200 bg-white p-3 dark:border-secondary-700 dark:bg-secondary-900">
                                  <dl class="grid grid-cols-1 gap-x-6 gap-y-1.5 text-xs sm:grid-cols-2">
                                    <For each={snapshotSummaryItems(snap().docType, snap().payloadSnapshot)}>
                                      {(item) => (
                                        <div class="flex items-start justify-between gap-3 border-b border-secondary-100 py-1 dark:border-secondary-800">
                                          <dt class="shrink-0 text-secondary-500 dark:text-secondary-300">
                                            {item.label}
                                          </dt>
                                          <dd class="text-right font-semibold text-secondary-900 dark:text-white break-words">
                                            {item.value}
                                          </dd>
                                        </div>
                                      )}
                                    </For>
                                  </dl>
                                </div>
                              }
                            >
                              <div class="overflow-x-auto rounded-xl border border-secondary-200 bg-white dark:border-secondary-700 dark:bg-secondary-900">
                                <table class="w-full text-left text-xs border-collapse">
                                  <thead>
                                    <tr class="bg-secondary-50 text-secondary-500 uppercase font-bold dark:bg-secondary-800 dark:text-secondary-300">
                                      <th class="p-2.5">Kode</th>
                                      <th class="p-2.5">Mata Kuliah</th>
                                      <th class="p-2.5 text-center">SKS</th>
                                      <th class="p-2.5 text-center">Huruf</th>
                                      <th class="p-2.5 text-center">Indeks</th>
                                    </tr>
                                  </thead>
                                  <tbody class="divide-y divide-secondary-100 dark:divide-secondary-800">
                                    <For each={snapshotMataKuliah()}>
                                      {(mk) => (
                                        <tr>
                                          <td class="p-2.5 font-mono">{mk.kode}</td>
                                          <td class="p-2.5 font-semibold text-secondary-900 dark:text-white">
                                            {mk.nama}
                                          </td>
                                          <td class="p-2.5 text-center">{mk.sks}</td>
                                          <td class="p-2.5 text-center font-bold">{mk.nilaiHuruf ?? '-'}</td>
                                          <td class="p-2.5 text-center">{fmt2(mk.nilaiIndeks)}</td>
                                        </tr>
                                      )}
                                    </For>
                                  </tbody>
                                </table>
                              </div>
                            </Show>
                          </div>
                        )}
                      </Show>

                      <Show when={unlockError()}>
                        <p class="mt-2 text-xs font-semibold text-danger-600 dark:text-danger-400">{unlockError()}</p>
                      </Show>
                    </div>
                  </Show>

                  <div class="text-center">
                    <button
                      type="button"
                      onClick={resetVerification}
                      class="text-sm font-semibold text-action underline hover:text-primary-700"
                    >
                      Verifikasi dokumen lain
                    </button>
                  </div>
                </div>
              )}
            </Match>

            <Match when={result()?.status === 'REVOKED' ? result() : undefined}>
              {(res) => (
                <div class="space-y-4">
                  <ResultCard
                    type="danger"
                    icon={
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M17 16l-4-4m0 0l-4-4m4 4l-4 4m4-4l4-4m-9 9H3a2 2 0 01-2-2v-8a2 2 0 012-2h18a2 2 0 012 2v8a2 2 0 01-2 2h-5"
                      />
                    }
                    title="Dokumen DICABUT"
                    subtitle="Tanda tangan digital dokumen ini telah dicabut oleh penerbit atau nilai berubah. Dokumen tidak lagi berlaku."
                  />
                  <Show when={res().approvalTracking && res().approvalTracking!.length > 0}>
                    <TrackingTimeline steps={res().approvalTracking!} />
                  </Show>
                </div>
              )}
            </Match>

            <Match when={result()?.status === 'TAMPERED' || result()?.status === 'NOT_FOUND'}>
              <ResultCard
                type="danger"
                icon={
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="2"
                    d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                  />
                }
                title="Dokumen Tidak Valid"
                subtitle="Kode verifikasi tidak dikenali atau dokumen tidak dapat diverifikasi. Pastikan QR/kode yang dipindai benar."
              />
            </Match>
          </Switch>
        </Show>

        <div class="mt-6 text-center">
          <a href="/" class="text-sm font-semibold text-action underline hover:text-primary-700">
            Kembali ke beranda
          </a>
        </div>
      </div>
    </div>
  );
}

function TrackingTimeline(props: { steps: ApprovalTrackingStep[] }) {
  return (
    <div class="rounded-2xl border border-secondary-200/80 bg-secondary-50/60 p-4 dark:border-secondary-700 dark:bg-secondary-800/60">
      <h3 class="text-xs font-bold uppercase tracking-wider text-secondary-500 dark:text-secondary-300 mb-3">
        Timeline Tracking Pengesahan
      </h3>
      <ol class="space-y-3">
        <For each={props.steps}>
          {(step, idx) => (
            <li class="flex items-start gap-3">
              <span
                class={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  step.status === 'APPROVED'
                    ? 'bg-emerald-600 text-white'
                    : step.status === 'REVOKED'
                      ? 'bg-rose-600 text-white'
                      : 'bg-amber-500 text-white'
                }`}
              >
                {step.status === 'APPROVED' ? '✓' : step.status === 'REVOKED' ? '!' : idx() + 1}
              </span>
              <div class="text-xs">
                <p class="font-bold text-secondary-900 dark:text-white">{step.label}</p>
                <p class="text-secondary-600 dark:text-secondary-300">
                  {step.nama || '-'}
                  {step.jabatan ? ` • ${step.jabatan}` : ''}
                </p>
                <Show when={step.nuptk && !/^istc[-_]/i.test(step.nuptk.trim()) ? step.nuptk.trim() : null}>
                  {(nuptk) => <p class="text-[11px] text-secondary-500 dark:text-secondary-400">NUPTK. {nuptk()}</p>}
                </Show>
                <Show when={step.approvedAtWITA}>
                  <p class="text-[11px] text-secondary-500 dark:text-secondary-400">{step.approvedAtWITA} (WITA)</p>
                </Show>
              </div>
            </li>
          )}
        </For>
      </ol>
    </div>
  );
}

interface ResultCardProps {
  type: 'success' | 'danger';
  title: string;
  subtitle: string;
  icon: JSX.Element;
  data?: () => Record<string, string>;
}

function ResultCard(props: ResultCardProps) {
  const isSuccess = () => props.type === 'success';
  return (
    <div class="text-center">
      <div
        class={`mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full ${
          isSuccess()
            ? 'bg-success-50 text-success-600 dark:bg-success-900/30 dark:text-success-400'
            : 'bg-danger-50 text-danger-600 dark:bg-danger-900/30 dark:text-danger-400'
        }`}
      >
        <svg class="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor">
          {props.icon}
        </svg>
      </div>
      <h2
        class={`text-lg font-heading font-bold ${
          isSuccess() ? 'text-success-700 dark:text-success-400' : 'text-danger-700 dark:text-danger-400'
        }`}
      >
        {props.title}
      </h2>
      <p class="mt-1 text-sm text-secondary-600 dark:text-secondary-400">{props.subtitle}</p>

      <Show when={props.data}>
        <dl class="mt-5 space-y-2 rounded-xl bg-secondary-50 dark:bg-secondary-800 p-4 text-left">
          <For each={Object.entries(props.data!())}>
            {([label, value]) => (
              <div class="flex items-start justify-between gap-3 text-sm">
                <dt class="shrink-0 text-secondary-500 dark:text-secondary-300">{label}</dt>
                <dd class="font-semibold text-secondary-800 dark:text-secondary-100 break-all text-right">
                  {label.includes('Hash') ||
                  label.includes('SHA') ||
                  label.includes('Fingerprint') ||
                  label.includes('UUID') ? (
                    <span class="font-mono text-xs">{value}</span>
                  ) : (
                    value
                  )}
                </dd>
              </div>
            )}
          </For>
        </dl>
      </Show>
    </div>
  );
}
