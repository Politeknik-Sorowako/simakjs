import { createEffect, createSignal, For, onCleanup, Show } from 'solid-js';
import { useToast } from '../../contexts/ToastContext';
import { PaymentOrder, paymentController } from '../../controllers/paymentController';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

interface PaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  kategori: 'ukt' | 'pmb_pendaftaran' | 'pmb_daftar_ulang';
  nominal: number;
  judulTagihan: string;
  tagihanId?: number;
  terminKe?: number;
  applicationId?: number;
  onSuccess?: (order: PaymentOrder) => void;
}

export function PaymentModal(props: PaymentModalProps) {
  const toast = useToast();
  const [method, setMethod] = createSignal<'qris' | 'va' | 'transfer_manual'>('qris');
  const [selectedBank, setSelectedBank] = createSignal<'bca' | 'bni' | 'bri' | 'mandiri'>('bni');
  const [activeOrder, setActiveOrder] = createSignal<PaymentOrder | null>(null);
  const [isCreating, setIsCreating] = createSignal(false);
  const [isSimulating, setIsSimulating] = createSignal(false);
  const [isPaidSuccess, setIsPaidSuccess] = createSignal(false);

  // Manual proof inputs
  const [proofUrl, setProofUrl] = createSignal('');
  const [proofNotes, setProofNotes] = createSignal('');
  const [isSubmittingProof, setIsSubmittingProof] = createSignal(false);

  let pollInterval: ReturnType<typeof setInterval> | undefined;

  onCleanup(() => {
    if (pollInterval) clearInterval(pollInterval);
  });

  // Reset state when modal opens
  createEffect(() => {
    if (props.isOpen) {
      setActiveOrder(null);
      setIsPaidSuccess(false);
      setProofUrl('');
      setProofNotes('');
      if (pollInterval) clearInterval(pollInterval);
    }
  });

  // Start polling when an active pending order is present
  createEffect(() => {
    if (activeOrder() && activeOrder()!.status === 'pending' && !isPaidSuccess()) {
      if (pollInterval) clearInterval(pollInterval);
      pollInterval = setInterval(async () => {
        try {
          const res = await paymentController.getStatus(activeOrder()!.orderId);
          if (res?.data?.status === 'paid') {
            setIsPaidSuccess(true);
            setActiveOrder(res.data);
            if (pollInterval) clearInterval(pollInterval);
            toast.showToast('Pembayaran berhasil terverifikasi secara realtime!', 'success');
            props.onSuccess?.(res.data);
          }
        } catch {
          // ignore transient polling errors
        }
      }, 3000);
    }
  });

  const handleCreateOrder = async () => {
    setIsCreating(true);
    try {
      const res = await paymentController.createOrder({
        kategori: props.kategori,
        nominal: props.nominal,
        metodePembayaran: method(),
        channelKode: method() === 'va' ? selectedBank() : method() === 'qris' ? 'gopay' : 'manual',
        tagihanId: props.tagihanId,
        terminKe: props.terminKe,
        applicationId: props.applicationId,
      });

      setActiveOrder(res.data);
      toast.showToast('Kode pembayaran berhasil diterbitkan', 'success');
    } catch (err: unknown) {
      toast.showToast((err as Error).message || 'Gagal membuat order pembayaran', 'error');
    } finally {
      setIsCreating(false);
    }
  };

  const handleSimulatePayment = async () => {
    if (!activeOrder()) return;
    setIsSimulating(true);
    try {
      const res = await paymentController.simulateSuccess(activeOrder()!.orderId);
      setIsPaidSuccess(true);
      setActiveOrder(res.data);
      if (pollInterval) clearInterval(pollInterval);
      toast.showToast('Simulasi pelunasan berhasil! Status diaktifkan realtime.', 'success');
      props.onSuccess?.(res.data);
    } catch (err: unknown) {
      toast.showToast((err as Error).message || 'Gagal simulasi pembayaran', 'error');
    } finally {
      setIsSimulating(false);
    }
  };

  const qrImageSrc = () => {
    const raw = (activeOrder()?.qrString || activeOrder()?.orderId || '').trim();
    if (/^https?:\/\//i.test(raw)) return raw;
    return `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(raw)}`;
  };

  const handleSubmitProof = async () => {
    if (!activeOrder()) return;
    if (!proofUrl()) {
      toast.showToast('Masukkan link atau nama berkas bukti transfer', 'error');
      return;
    }
    setIsSubmittingProof(true);
    try {
      await paymentController.submitManualProof(activeOrder()!.orderId, proofUrl(), proofNotes());
      toast.showToast('Bukti transfer terkirim. Menunggu verifikasi admin keuangan.', 'success');
      props.onClose();
    } catch (err: unknown) {
      toast.showToast((err as Error).message || 'Gagal mengirim bukti transfer', 'error');
    } finally {
      setIsSubmittingProof(false);
    }
  };

  const banks = [
    { id: 'bni', name: 'Bank BNI', code: '8808' },
    { id: 'bri', name: 'Bank BRI', code: '7788' },
    { id: 'mandiri', name: 'Bank Mandiri', code: '8910' },
    { id: 'bca', name: 'Bank BCA', code: '12345' },
  ];

  return (
    <Modal isOpen={props.isOpen} onClose={props.onClose} title="Pembayaran Online" maxWidth="lg">
      <div class="p-6 flex flex-col gap-5">
        {/* Header Tagihan */}
        <div class="bg-secondary-50 dark:bg-secondary-800/60 p-4 rounded-xl border border-secondary-200 dark:border-secondary-700 flex justify-between items-center">
          <div>
            <div class="text-caption font-semibold text-secondary-500 uppercase tracking-wider">Rincian Pembayaran</div>
            <div class="font-bold text-secondary-900 dark:text-white text-base">{props.judulTagihan}</div>
          </div>
          <div class="text-right">
            <div class="text-caption text-secondary-500">Total Nominal</div>
            <div class="text-xl font-extrabold text-action font-mono">Rp {props.nominal.toLocaleString('id-ID')}</div>
          </div>
        </div>

        {/* State 1: Sukses Terbayar */}
        <Show when={isPaidSuccess()}>
          <div class="bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-800 rounded-2xl p-6 text-center flex flex-col items-center gap-3 animate-fade-in">
            <div class="w-16 h-16 rounded-full bg-green-500 text-white flex items-center justify-center text-3xl shadow-lg shadow-green-500/20">
              ✓
            </div>
            <h3 class="text-xl font-bold text-green-900 dark:text-green-300">Pembayaran Berhasil!</h3>
            <p class="text-sm text-green-700 dark:text-green-400 max-w-md">
              Transaksi Anda telah terverifikasi realtime. Status perkuliahan/pendaftaran Anda telah otomatis
              diperbarui.
            </p>
            <div class="text-xs font-mono text-secondary-500 bg-white/80 dark:bg-secondary-900 px-3 py-1.5 rounded-lg border border-green-200 dark:border-green-800">
              Order ID: {activeOrder()?.orderId}
            </div>
            <div class="mt-4 flex gap-3">
              <Button variant="primary" onClick={props.onClose}>
                Selesai & Tutup
              </Button>
            </div>
          </div>
        </Show>

        {/* State 2: Menampilkan QRIS / VA yang Sudah Digenerate */}
        <Show when={activeOrder() && !isPaidSuccess()}>
          <div class="flex flex-col gap-4">
            <div class="border border-secondary-200 dark:border-secondary-700 rounded-2xl p-5 bg-white dark:bg-secondary-900 shadow-sm">
              <div class="flex justify-between items-center mb-4">
                <span class="text-xs font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-action-50 text-action dark:bg-action/20">
                  {activeOrder()?.metodePembayaran.toUpperCase()} {activeOrder()?.channelKode?.toUpperCase() || ''}
                </span>
                <span class="text-xs text-amber-600 dark:text-amber-400 font-medium flex items-center gap-1.5 animate-pulse">
                  <span class="w-2 h-2 rounded-full bg-amber-500" />
                  Menunggu Pembayaran Realtime...
                </span>
              </div>

              {/* Tampilan QRIS */}
              <Show when={activeOrder()?.metodePembayaran === 'qris'}>
                <div class="flex flex-col items-center text-center p-4">
                  <div class="bg-white p-3 rounded-2xl border-2 border-dashed border-secondary-300 dark:border-secondary-600 shadow-sm inline-block mb-3">
                    {/* QR Code SVG / Placeholder with real standard format */}
                    <img src={qrImageSrc()} alt="QRIS Code" class="w-48 h-48 rounded-lg" />
                  </div>
                  <div class="text-xs text-secondary-500 max-w-sm">
                    Buka aplikasi e-wallet (GoPay, OVO, ShopeePay, DANA) atau Mobile Banking (BCA, Mandiri, BRI, BNI),
                    lalu pilih scan QRIS di atas.
                  </div>
                </div>
              </Show>

              {/* Tampilan Virtual Account */}
              <Show when={activeOrder()?.metodePembayaran === 'va'}>
                <div class="flex flex-col items-center text-center p-4">
                  <div class="text-xs text-secondary-500 mb-1">Nomor Virtual Account</div>
                  <div class="text-2xl font-mono font-black tracking-widest text-action bg-secondary-100 dark:bg-secondary-800 px-6 py-2 rounded-xl mb-3 flex items-center gap-3">
                    {activeOrder()?.vaNumber}
                    <button
                      class="text-xs text-secondary-600 hover:text-action underline"
                      onClick={() => {
                        navigator.clipboard.writeText(activeOrder()?.vaNumber || '');
                        toast.showToast('Nomor VA disalin ke clipboard', 'success');
                      }}
                    >
                      Salin
                    </button>
                  </div>
                  <div class="text-xs text-secondary-500 max-w-sm">
                    Transfer sesuai nominal ke nomor Virtual Account di atas melalui ATM, Internet Banking, atau Mobile
                    Banking.
                  </div>
                </div>
              </Show>

              {/* Tampilan Transfer Manual (Upload Bukti) */}
              <Show when={activeOrder()?.metodePembayaran === 'transfer_manual'}>
                <div class="flex flex-col gap-3 p-2">
                  <div class="bg-secondary-50 dark:bg-secondary-800 p-3 rounded-lg text-xs space-y-1">
                    <div class="font-bold text-secondary-800 dark:text-white">Rekening Resmi Politeknik Sorowako:</div>
                    <div>
                      Bank Mandiri: <span class="font-mono font-bold">152-00-1234567-8</span> a.n Politeknik Sorowako
                    </div>
                    <div>
                      Bank BNI: <span class="font-mono font-bold">098-765432-1</span> a.n Politeknik Sorowako
                    </div>
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                      Link / Nama Berkas Bukti Transfer
                    </label>
                    <input
                      type="text"
                      placeholder="Contoh: https://storage.../bukti-transfer.jpg atau transfer-mandiri-26okt.pdf"
                      class="w-full px-3 py-2 text-sm bg-secondary-50 border border-secondary-200 rounded-lg dark:bg-secondary-800 dark:border-secondary-700"
                      value={proofUrl()}
                      onInput={(e) => setProofUrl(e.currentTarget.value)}
                    />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                      Catatan Pembayar (Opsional)
                    </label>
                    <input
                      type="text"
                      placeholder="Nama pemilik rekening pengirim, bank asal..."
                      class="w-full px-3 py-2 text-sm bg-secondary-50 border border-secondary-200 rounded-lg dark:bg-secondary-800 dark:border-secondary-700"
                      value={proofNotes()}
                      onInput={(e) => setProofNotes(e.currentTarget.value)}
                    />
                  </div>
                  <Button variant="primary" onClick={handleSubmitProof} disabled={isSubmittingProof()}>
                    {isSubmittingProof() ? 'Mengirim...' : 'Kirim Bukti Pembayaran'}
                  </Button>
                </div>
              </Show>
            </div>

            {/* Sandbox Simulation Helper (Non-production only) */}
            <Show when={!import.meta.env.PROD}>
              <div class="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-4 rounded-xl flex items-center justify-between">
                <div>
                  <div class="text-xs font-bold text-amber-800 dark:text-amber-300">Mode Uji Coba Sandbox</div>
                  <div class="text-xs text-amber-700 dark:text-amber-400">
                    Simulasikan pembayaran lunas instan tanpa kartu/rekening nyata.
                  </div>
                </div>
                <Button
                  variant="secondary"
                  onClick={handleSimulatePayment}
                  disabled={isSimulating()}
                  class="text-xs py-1.5 px-3 border-amber-300 text-amber-900 hover:bg-amber-100"
                >
                  {isSimulating() ? 'Memproses...' : '⚡ Bayar Sekarang (Simulasi)'}
                </Button>
              </div>
            </Show>
          </div>
        </Show>

        {/* State 3: Pemilihan Metode Bayar (Sebelum Order Dibuat) */}
        <Show when={!activeOrder() && !isPaidSuccess()}>
          <div class="flex flex-col gap-4">
            <div class="text-sm font-semibold text-secondary-800 dark:text-white">Pilih Kanal Pembayaran:</div>

            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Card QRIS */}
              <div
                class={`p-4 rounded-xl border-2 cursor-pointer transition-all flex flex-col items-center text-center gap-2 ${
                  method() === 'qris'
                    ? 'border-action bg-action-50/50 dark:bg-action/10'
                    : 'border-secondary-200 dark:border-secondary-700 hover:border-secondary-300'
                }`}
                onClick={() => setMethod('qris')}
              >
                <div class="text-2xl">📱</div>
                <div class="font-bold text-sm text-secondary-900 dark:text-white">QRIS Realtime</div>
                <div class="text-xs text-secondary-500">GoPay, OVO, ShopeePay, BCA, Livin, BRImo</div>
              </div>

              {/* Card Virtual Account */}
              <div
                class={`p-4 rounded-xl border-2 cursor-pointer transition-all flex flex-col items-center text-center gap-2 ${
                  method() === 'va'
                    ? 'border-action bg-action-50/50 dark:bg-action/10'
                    : 'border-secondary-200 dark:border-secondary-700 hover:border-secondary-300'
                }`}
                onClick={() => setMethod('va')}
              >
                <div class="text-2xl">🏦</div>
                <div class="font-bold text-sm text-secondary-900 dark:text-white">Virtual Account</div>
                <div class="text-xs text-secondary-500">Multi-Bank BNI, BRI, Mandiri, BCA</div>
              </div>

              {/* Card Transfer Manual */}
              <div
                class={`p-4 rounded-xl border-2 cursor-pointer transition-all flex flex-col items-center text-center gap-2 ${
                  method() === 'transfer_manual'
                    ? 'border-action bg-action-50/50 dark:bg-action/10'
                    : 'border-secondary-200 dark:border-secondary-700 hover:border-secondary-300'
                }`}
                onClick={() => setMethod('transfer_manual')}
              >
                <div class="text-2xl">📑</div>
                <div class="font-bold text-sm text-secondary-900 dark:text-white">Transfer Manual</div>
                <div class="text-xs text-secondary-500">Unggah bukti transfer rekening kampus</div>
              </div>
            </div>

            {/* Sub-pilihan Bank jika memilih VA */}
            <Show when={method() === 'va'}>
              <div class="flex flex-col gap-2 p-3 bg-secondary-50 dark:bg-secondary-800/40 rounded-xl border border-secondary-200 dark:border-secondary-700">
                <label class="text-xs font-semibold text-secondary-600 dark:text-secondary-300">
                  Pilih Bank Virtual Account:
                </label>
                <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <For each={banks}>
                    {(b) => (
                      <button
                        type="button"
                        class={`py-2 px-3 rounded-lg border text-xs font-bold transition-all ${
                          selectedBank() === b.id
                            ? 'border-action bg-action text-white'
                            : 'border-secondary-200 bg-white dark:bg-secondary-800 text-secondary-700 dark:text-secondary-200'
                        }`}
                        onClick={() => setSelectedBank(b.id as 'bca' | 'bni' | 'bri' | 'mandiri')}
                      >
                        {b.name}
                      </button>
                    )}
                  </For>
                </div>
              </div>
            </Show>

            <div class="flex justify-end gap-3 mt-2">
              <Button variant="secondary" onClick={props.onClose}>
                Batal
              </Button>
              <Button variant="primary" onClick={handleCreateOrder} disabled={isCreating()}>
                {isCreating() ? 'Menerbitkan...' : 'Lanjutkan Pembayaran'}
              </Button>
            </div>
          </div>
        </Show>
      </div>
    </Modal>
  );
}
