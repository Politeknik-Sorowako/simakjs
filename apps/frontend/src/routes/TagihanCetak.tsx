import { useParams, useSearchParams } from '@solidjs/router';
import { createResource, Show } from 'solid-js';
import PrintShell, { PrintStatus } from '../components/cetak/PrintShell';
import { tagihanController } from '../controllers/tagihanController';

function formatRupiah(num: number): string {
  return `Rp ${num.toLocaleString('id-ID')}`;
}

export default function TagihanCetak() {
  const params = useParams();
  const [searchParams] = useSearchParams();
  const isReceipt = () => searchParams.jenis === 'receipt';

  const [data] = createResource(
    () => {
      const id = Number(params.tagihanId);
      return Number.isFinite(id) && id > 0 ? id : null;
    },
    async (id) => (id ? tagihanController.getById(id) : null),
  );

  return (
    <PrintShell
      title={isReceipt() ? 'Bukti Pembayaran SPP' : 'Invoice / Tagihan Biaya Pendidikan'}
      ready={!data.loading && Boolean(data())}
      pageSize="A4"
      backHref="/keuangan"
    >
      <Show
        when={!data.error}
        fallback={<div class="py-12 text-center text-sm text-red-600">{String(data.error)}</div>}
      >
        <Show when={!data.loading && data()} fallback={<PrintStatus loading={data.loading} label="tagihan" />}>
          {(() => {
            const item = data()!.data;
            const nama = item.mahasiswa?.nama || '-';
            const nim = item.mahasiswa?.nim || '-';
            const nominal = Number(item.nominal) || 0;
            const terbayar = Number(item.nominalTerbayar) || 0;
            return (
              <div class="mx-auto max-w-[720px] text-[12px] text-slate-900">
                <h3 class="m-0 mb-3 text-center text-[13px] font-bold uppercase tracking-widest text-slate-600">
                  {isReceipt() ? 'BUKTI RESMI PEMBAYARAN SPP (RECEIPT)' : 'INVOICE / TAGIHAN BIAYA PENDIDIKAN'}
                </h3>

                <div class="mb-3 grid grid-cols-2 gap-4 text-[12px] font-medium text-slate-600">
                  <div class="space-y-0.5">
                    <p class="m-0">
                      Nama{isReceipt() ? ' Mahasiswa' : ''}: <span class="font-bold text-slate-900">{nama}</span>
                    </p>
                    <p class="m-0">
                      NIM: <span class="font-bold text-slate-900">{nim}</span>
                    </p>
                    <Show when={!isReceipt()}>
                      <p class="m-0">
                        Prodi: <span class="font-bold text-slate-900">{item.mahasiswa?.programStudiId || '-'}</span>
                      </p>
                    </Show>
                  </div>
                  <div class="space-y-0.5 text-right">
                    <p class="m-0">
                      Periode: <span class="font-bold text-slate-900">{item.periodeId}</span>
                    </p>
                    <Show
                      when={isReceipt()}
                      fallback={
                        <p class="m-0">
                          Status: <span class="font-bold uppercase text-slate-900">{item.status}</span>
                        </p>
                      }
                    >
                      <p class="m-0">
                        Tanggal Bayar:{' '}
                        <span class="font-bold text-slate-900">
                          {item.tanggalBayar ? new Date(item.tanggalBayar).toLocaleDateString('id-ID') : '-'}
                        </span>
                      </p>
                    </Show>
                  </div>
                </div>

                <Show
                  when={isReceipt()}
                  fallback={
                    <table class="w-full border-collapse text-[12px]">
                      <thead>
                        <tr>
                          <th class="border border-slate-300 bg-slate-100 p-2 text-left">Deskripsi Komponen</th>
                          <th class="border border-slate-300 bg-slate-100 p-2 text-right">Jumlah</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td class="border border-slate-300 p-2">Uang Kuliah Tunggal (UKT) / SPP Semester</td>
                          <td class="border border-slate-300 p-2 text-right font-semibold">{formatRupiah(nominal)}</td>
                        </tr>
                        <tr class="font-bold">
                          <td class="border border-slate-300 p-2 text-right">Total Tagihan:</td>
                          <td class="border border-slate-300 p-2 text-right text-red-700">{formatRupiah(nominal)}</td>
                        </tr>
                        <tr class="font-bold">
                          <td class="border border-slate-300 p-2 text-right">Telah Terbayar:</td>
                          <td class="border border-slate-300 p-2 text-right">{formatRupiah(terbayar)}</td>
                        </tr>
                        <tr class="font-bold">
                          <td class="border border-slate-300 p-2 text-right">Sisa Kewajiban:</td>
                          <td class="border border-slate-300 p-2 text-right text-red-600">
                            {formatRupiah(Math.max(nominal - terbayar, 0))}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  }
                >
                  <table class="w-full border-collapse text-[12px]">
                    <thead>
                      <tr>
                        <th class="border border-slate-300 bg-slate-100 p-2 text-left">Rincian Pembayaran</th>
                        <th class="border border-slate-300 bg-slate-100 p-2 text-right">Jumlah Terbayar</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td class="border border-slate-300 p-2">Pembayaran Biaya Pendidikan Semester</td>
                        <td class="border border-slate-300 p-2 text-right font-semibold">{formatRupiah(terbayar)}</td>
                      </tr>
                      <tr class="font-bold">
                        <td class="border border-slate-300 p-2 text-right">Total Kewajiban Tagihan:</td>
                        <td class="border border-slate-300 p-2 text-right">{formatRupiah(nominal)}</td>
                      </tr>
                      <tr class="font-bold">
                        <td class="border border-slate-300 p-2 text-right">Status Pembayaran:</td>
                        <td class="border border-slate-300 p-2 text-right uppercase">
                          {item.status === 'lunas' ? 'LUNAS' : 'CICILAN / SEBAGIAN'}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  <p class="mt-6 text-center text-[10px] text-slate-500">
                    Bukti pembayaran ini sah dan dikeluarkan secara otomatis oleh sistem akademik Politeknik Sorowako.
                  </p>
                </Show>
              </div>
            );
          })()}
        </Show>
      </Show>
    </PrintShell>
  );
}
