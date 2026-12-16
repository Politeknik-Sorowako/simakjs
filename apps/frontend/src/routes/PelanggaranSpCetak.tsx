import { useParams } from '@solidjs/router';
import { createResource, Show } from 'solid-js';
import PrintShell from '../components/cetak/PrintShell';
import { MarkdownViewer } from '../components/ui/MarkdownViewer';
import { bimbinganController } from '../controllers/bimbinganController';

export default function PelanggaranSpCetak() {
  const params = useParams();

  const [data] = createResource(
    () => {
      const mhsId = Number(params.mhsId);
      const id = Number(params.id);
      return Number.isFinite(mhsId) && Number.isFinite(id) ? { mhsId, id } : null;
    },
    async (target) => {
      if (!target) return null;
      const rekap = await bimbinganController.getPelanggaranByMhsId(target.mhsId);
      return (rekap.pelanggaranList || []).find((p) => p.id === target.id) || null;
    },
  );

  return (
    <PrintShell
      title={`Surat Peringatan - ${data()?.namaMahasiswa || ''}`}
      ready={!data.loading && Boolean(data())}
      pageSize="A4"
      margin="18mm"
      backHref="/pelanggaran"
    >
      <Show
        when={!data.error}
        fallback={<div class="py-12 text-center text-sm text-red-600">{String(data.error)}</div>}
      >
        <Show
          when={!data.loading && data()}
          fallback={<div class="py-12 text-center text-sm">Memuat dokumen SP...</div>}
        >
          {(() => {
            const item = data()!;
            const isTertulis = item.jenisSanksi === 4;
            const tanggal = new Date(item.tanggal).toLocaleDateString('id-ID', { dateStyle: 'full' });
            return (
              <div class="mx-auto max-w-[680px] text-[12px] leading-relaxed text-black">
                <div class="my-3 text-center">
                  <p class="m-0 text-[13px] font-bold tracking-widest">
                    KEMENTERIAN PENDIDIKAN TINGGI, RISET, DAN TEKNOLOGI
                  </p>
                  <h4 class="m-0 text-[14px] font-bold uppercase underline">
                    SURAT PERINGATAN KEDISIPLINAN {isTertulis ? 'TERTULIS (SP TERTULIS)' : 'LISAN (SP LISAN)'}
                  </h4>
                  <p class="m-0 text-[11px] text-slate-600">
                    Berdasarkan Buku Pedoman Akademik (BPA) Pasal 25, 26, &amp; 28
                  </p>
                </div>

                <div class="my-3 rounded border border-slate-300 bg-slate-50 p-2.5">
                  <div class="grid grid-cols-[200px_1fr] gap-x-2 py-0.5">
                    <span class="font-semibold text-slate-600">Nama Mahasiswa</span>
                    <span>: {item.namaMahasiswa || '-'}</span>
                  </div>
                  <div class="grid grid-cols-[200px_1fr] gap-x-2 py-0.5">
                    <span class="font-semibold text-slate-600">NIM</span>
                    <span>: {item.nim || '-'}</span>
                  </div>
                  <div class="grid grid-cols-[200px_1fr] gap-x-2 py-0.5">
                    <span class="font-semibold text-slate-600">Program Studi</span>
                    <span>: {item.prodiNama || '-'}</span>
                  </div>
                </div>

                <p class="my-2.5 leading-relaxed">
                  Dengan ini diberikan peringatan indisipliner kepada mahasiswa bersangkutan atas pelanggaran yang
                  terjadi pada:
                </p>

                <div class="my-3 rounded border border-slate-300 p-2.5">
                  <div class="grid grid-cols-[200px_1fr] gap-x-2 py-0.5">
                    <span class="font-semibold text-slate-600">Tanggal Kejadian</span>
                    <span>: {tanggal}</span>
                  </div>
                  <Show when={item.nomorPasal}>
                    <div class="grid grid-cols-[200px_1fr] gap-x-2 py-0.5">
                      <span class="font-semibold text-slate-600">Pasal BPA</span>
                      <span class="font-bold">
                        : {item.nomorPasal} - {item.bunyiPasal}
                      </span>
                    </div>
                  </Show>
                  <div class="grid grid-cols-[200px_1fr] gap-x-2 py-0.5">
                    <span class="font-semibold text-slate-600">Jenis Pelanggaran</span>
                    <span class="font-bold">: {item.jenisPelanggaran}</span>
                  </div>
                  <div class="grid grid-cols-[200px_1fr] gap-x-2 py-0.5">
                    <span class="font-semibold text-slate-600">Tingkat Sanksi</span>
                    <span class="font-bold">
                      :{' '}
                      {isTertulis
                        ? 'Peringatan Tertulis (Degradasi Nilai Mutu Sikap -1.00)'
                        : 'Peringatan Lisan (Degradasi Nilai Mutu Sikap -0.25)'}
                    </span>
                  </div>
                  <div class="grid grid-cols-[200px_1fr] gap-x-2 py-0.5">
                    <span class="font-semibold text-slate-600">Dilaporkan Oleh</span>
                    <span class="font-bold">: {item.pelapor || 'Petugas Kedisiplinan'}</span>
                  </div>
                  <div class="grid grid-cols-[200px_1fr] items-start gap-x-2 py-0.5">
                    <span class="font-semibold text-slate-600">Keterangan / Kronologi</span>
                    <div class="col-span-1">
                      <MarkdownViewer content={item.keterangan} class="text-[12px]" />
                    </div>
                  </div>
                </div>

                <p class="my-2.5 text-[11px] leading-relaxed text-slate-600">
                  Mahasiswa diharapkan mematuhi Buku Pedoman Akademik Politeknik Sorowako. Apabila melakukan pelanggaran
                  berulang, akan dikenakan sanksi peringatan tingkat berikutnya hingga pemberhentian (Drop Out).
                </p>

                <div class="mt-7 grid grid-cols-3 gap-3 border-t border-dashed border-slate-400 pt-4 text-center">
                  <div class="flex h-28 flex-col justify-between">
                    <span class="font-semibold">Mahasiswa Bersangkutan,</span>
                    <div>
                      <p class="m-0 font-bold underline">{item.namaMahasiswa || '....................'}</p>
                      <p class="m-0 text-[10px] text-slate-500">NIM. {item.nim || '...............'}</p>
                    </div>
                  </div>
                  <div class="flex h-28 flex-col justify-between">
                    <span class="font-semibold">
                      Mengetahui,
                      <br />
                      Dosen Pembimbing Akademik
                    </span>
                    <div>
                      <p class="m-0 font-bold underline">_________________________</p>
                      <p class="m-0 text-[10px] text-slate-500">NIP/NIDN Dosen PA</p>
                    </div>
                  </div>
                  <div class="flex h-28 flex-col justify-between">
                    <span class="font-semibold">
                      Menyetujui,
                      <br />
                      Ketua Program Studi
                    </span>
                    <div>
                      <p class="m-0 font-bold underline">_________________________</p>
                      <p class="m-0 text-[10px] text-slate-500">Ketua Program Studi</p>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
        </Show>
      </Show>
    </PrintShell>
  );
}
