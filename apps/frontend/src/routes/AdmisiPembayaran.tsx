import { useNavigate, useParams } from '@solidjs/router';
import { createResource, createSignal, For, Show } from 'solid-js';
import { PaymentModal } from '../components/keuangan/PaymentModal';
import { MainLayout } from '../components/MainLayout';
import { Button } from '../components/ui/Button';
import { useToast } from '../contexts/ToastContext';
import { admisiController } from '../controllers/admisiController';

export default function AdmisiPembayaran() {
  const params = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [selectedBank, setSelectedBank] = createSignal<number | null>(null);
  const [generating, setGenerating] = createSignal(false);
  const [showPaymentModal, setShowPaymentModal] = createSignal(false);

  const [app, { refetch: refetchApp }] = createResource(
    () => Number(params.id),
    (id) => admisiController.getApplicationDetail(id).then((r) => r.data),
  );
  const [banks] = createResource(() => admisiController.getActiveBanks());
  const [paymentStatus, { refetch: refetchPaymentStatus }] = createResource(
    () => Number(params.id),
    (id) => admisiController.getPaymentStatus(id).then((r) => r.data),
  );

  const handleGenerateLegacyVA = async () => {
    if (!selectedBank()) return;
    setGenerating(true);
    try {
      await admisiController.generateVA(Number(params.id), selectedBank()!);
      refetchPaymentStatus();
      refetchApp();
      toast.showToast('Tiket Virtual Account berhasil diterbitkan/diperbarui!', 'success');
    } catch (err: unknown) {
      toast.showToast((err as Error).message, 'error');
    } finally {
      setGenerating(false);
    }
  };

  const existingVA = () => {
    const ps = paymentStatus();
    if (ps && ps.length > 0) return ps[ps.length - 1];
    return null;
  };

  const isAlreadyPaid = () => {
    const va = existingVA();
    if (va?.isPaid) return true;
    const a = app();
    if (a && ['menunggu_verifikasi', 'terverifikasi', 'lulus', 'tidak_lulus'].includes(a.status)) {
      return true;
    }
    return false;
  };

  return (
    <MainLayout>
      <div class="p-4 md:p-6 max-w-3xl mx-auto">
        <button
          onClick={() => navigate(`/admisi/pendaftaran/${params.id}`)}
          class="text-sm text-action hover:text-action mb-4 inline-flex items-center gap-1.5"
        >
          ← Kembali ke Detail Pendaftaran
        </button>

        <div class="flex items-center justify-between mb-2">
          <h1 class="text-2xl font-bold">Pembayaran Biaya Pendaftaran</h1>
          <span class="text-xs font-mono px-3 py-1 bg-secondary-100 dark:bg-secondary-800 rounded-full">
            #{app()?.noPendaftar || params.id}
          </span>
        </div>
        <p class="text-sm text-secondary-500 mb-6">
          Selesaikan pembayaran biaya formulir pendaftaran PMB untuk melanjutkan ke tahapan verifikasi berkas dan
          seleksi.
        </p>

        {/* STATUS LUNAS / TERBAYAR */}
        <Show when={isAlreadyPaid()}>
          <div class="bg-white dark:bg-secondary-800/40 border border-green-200 dark:border-green-800 rounded-3xl p-8 mb-6 text-center shadow-sm">
            <div class="w-16 h-16 mx-auto mb-4 bg-green-100 dark:bg-green-900/30 text-green-600 rounded-full flex items-center justify-center text-3xl">
              ✓
            </div>
            <h2 class="font-bold text-xl text-green-700 dark:text-green-400 mb-1">Pembayaran Berhasil Diterima</h2>
            <p class="text-sm text-secondary-600 dark:text-secondary-300 max-w-md mx-auto mb-6">
              Terima kasih! Pembayaran biaya pendaftaran Anda telah tuntas diverifikasi secara realtime. Berkas
              pendaftaran Anda kini siap diproses.
            </p>
            <Button onClick={() => navigate(`/admisi/pendaftaran/${params.id}`)} class="rounded-full px-6">
              Lanjutkan ke Halaman Pendaftaran →
            </Button>
          </div>
        </Show>

        {/* BELUM LUNAS: PILIHAN PEMBAYARAN ONLINE CEPAT & MUDAH */}
        <Show when={!isAlreadyPaid()}>
          {/* PRIMARY OPTION: ONLINE REALTIME PAYMENT CARD */}
          <div class="bg-gradient-to-br from-action/5 via-action/10 to-transparent dark:from-action/10 dark:via-action/5 border border-action/30 rounded-3xl p-6 mb-6 shadow-sm">
            <div class="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-action text-white mb-2">
                  <span class="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                  Rekomendasi • Verifikasi Otomatis Realtime
                </span>
                <h3 class="text-lg font-bold text-secondary-900 dark:text-white">
                  Pembayaran Instan (QRIS & Virtual Account)
                </h3>
                <p class="text-xs text-secondary-500 dark:text-secondary-400 mt-1">
                  Bayar langsung lewat QRIS (GoPay, OVO, Dana, ShopeePay, Mobile Banking) atau Virtual Account (BCA,
                  BNI, BRI, Mandiri) dengan status lunas otomatis seketika.
                </p>
              </div>
              <div class="text-right sm:min-w-[140px]">
                <div class="text-xs text-secondary-500 mb-1">Total Tagihan</div>
                <div class="text-xl font-bold text-action font-mono">Rp 250.000</div>
                <Button
                  onClick={() => setShowPaymentModal(true)}
                  class="mt-2 w-full rounded-full shadow-md hover:shadow-lg transition-all"
                >
                  Bayar Sekarang →
                </Button>
              </div>
            </div>
          </div>

          {/* ACTIVE VA TICKET (IF ANY) */}
          <Show when={existingVA()} keyed>
            {(va) => (
              <div class="bg-white dark:bg-secondary-800/40 border border-secondary-200 dark:border-secondary-700 rounded-3xl p-6 mb-6 text-center shadow-sm">
                <div class="text-3xl mb-2">⏳</div>
                <h2 class="font-semibold text-lg mb-1">Tiket Virtual Account Aktif</h2>
                <div class="bg-secondary-50 dark:bg-secondary-800 rounded-2xl p-4 inline-block mt-2">
                  <div class="text-xs text-secondary-400">Nomor Virtual Account</div>
                  <div class="text-2xl font-bold font-mono tracking-wider text-action">{va.vaNumber}</div>
                </div>
                <div class="mt-3 text-sm text-secondary-500">
                  Bank: {va.nama || `ID ${va.vaBankId}`} | Rp {va.nominal?.toLocaleString('id-ID')}
                </div>
                <p class="text-xs text-secondary-400 mt-2">
                  Transfer ke nomor VA di atas atau gunakan tombol Bayar Sekarang untuk QRIS / VA Otomatis.
                </p>
              </div>
            )}
          </Show>

          {/* SECONDARY / ALTERNATIVE MANUAL BANK VA */}
          <div class="bg-white dark:bg-secondary-800/40 border border-secondary-200 dark:border-secondary-700 rounded-3xl p-5 mb-6">
            <h2 class="font-semibold text-sm text-secondary-800 dark:text-secondary-200 mb-2">
              Kanal Bank Manual Terdaftar
            </h2>
            <p class="text-xs text-secondary-500 mb-4">
              Pilih bank mitra apabila ingin menggenerate tiket VA konvensional:
            </p>
            <div class="grid gap-3">
              <For each={banks()?.data || []}>
                {(bank) => (
                  <div
                    onClick={() => setSelectedBank(bank.id)}
                    class={`flex items-center justify-between p-3.5 rounded-2xl border-2 cursor-pointer transition-colors ${
                      selectedBank() === bank.id
                        ? 'border-action bg-action-50 dark:bg-action/20'
                        : 'border-secondary-200 dark:border-secondary-700 hover:border-brand-300'
                    }`}
                  >
                    <div class="flex items-center gap-3">
                      <div
                        class={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                          selectedBank() === bank.id ? 'border-action' : 'border-secondary-300'
                        }`}
                      >
                        {selectedBank() === bank.id && <div class="w-2.5 h-2.5 rounded-full bg-action" />}
                      </div>
                      <div>
                        <span class="font-medium text-sm">{bank.nama}</span>
                        {bank.isMidtrans && (
                          <span class="text-[10px] ml-2 px-2 py-0.5 bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300 rounded-full font-semibold">
                            Otomatis
                          </span>
                        )}
                      </div>
                    </div>
                    <span class="text-xs text-secondary-400 font-mono">Kode: {bank.kode}</span>
                  </div>
                )}
              </For>
            </div>

            <div class="flex justify-end gap-3 mt-4 pt-4 border-t border-secondary-100 dark:border-secondary-800">
              <Button
                variant="secondary"
                onClick={handleGenerateLegacyVA}
                disabled={!selectedBank() || generating()}
                class="rounded-full text-xs"
              >
                {generating() ? 'Memproses...' : 'Generate Tiket Bank Manual'}
              </Button>
            </div>
          </div>
        </Show>

        {/* PAYMENT MODAL (UNIFIED ONLINE CHECKOUT) */}
        <PaymentModal
          isOpen={showPaymentModal()}
          onClose={() => setShowPaymentModal(false)}
          kategori="pmb_pendaftaran"
          nominal={250000}
          judulTagihan={`Biaya Pendaftaran PMB #${app()?.noPendaftar || params.id}`}
          applicationId={Number(params.id)}
          onSuccess={() => {
            setShowPaymentModal(false);
            refetchApp();
            refetchPaymentStatus();
            toast.showToast('Pembayaran pendaftaran PMB berhasil!', 'success');
          }}
        />
      </div>
    </MainLayout>
  );
}
