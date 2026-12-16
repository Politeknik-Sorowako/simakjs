import { useParams, useSearchParams } from '@solidjs/router';
import { createResource, For, Show } from 'solid-js';
import KopSurat, { KOPI_FALLBACK } from '../../components/cetak/KopSurat';
import PrintShell, { PrintStatus } from '../../components/cetak/PrintShell';
import { MarkdownViewer } from '../../components/ui/MarkdownViewer';
import { systemController } from '../../controllers/systemController';
import { API_URL, getAbsoluteStorageUrl } from '../../utils/api';
import type { PrintExamPackageData } from './cbt-print-types';

function formatShortAnswerKey(val?: string[] | string | null): string {
  if (!val) return '';
  if (Array.isArray(val)) {
    return val
      .map((v) => String(v).trim())
      .filter(Boolean)
      .join(', ');
  }
  return String(val).trim();
}

function formatQuestionTypeLabel(tipe: string): string {
  switch (tipe) {
    case 'SINGLE_CHOICE':
      return 'Pilihan Ganda';
    case 'MULTIPLE_CHOICE':
      return 'Pilihan Ganda Kompleks';
    case 'WEIGHTED_CHOICE':
      return 'Pilihan Berbobot';
    case 'TRUE_FALSE':
      return 'Benar / Salah';
    case 'SHORT_ANSWER':
    case 'ISIAN_SINGKAT':
      return 'Isian Singkat';
    case 'ESSAY':
    case 'ESAI':
      return 'Esai / Uraian';
    default:
      return tipe;
  }
}

export default function CbtExamNaskahCetak() {
  const params = useParams();
  const [searchParams] = useSearchParams();
  // Kop untuk halaman lanjutan (LJK & kunci jawaban) yang tercetak terpisah.
  const [kop] = createResource(() => systemController.getKop().catch(() => null));

  const mode = () => {
    const m = searchParams.mode;
    if (m === 'QUESTIONS_WITH_LJK' || m === 'QUESTIONS_WITH_KEYS') return m;
    return 'QUESTIONS_ONLY';
  };
  const includeStudentBox = () => searchParams.identitas !== '0';
  const includePoints = () => searchParams.poin !== '0';
  const fontSize = () => {
    const f = searchParams.font;
    if (f === 'sm') return '12px';
    if (f === 'lg') return '15px';
    return '13.5px';
  };

  const [data] = createResource(
    () => {
      const id = Number(params.examId);
      return Number.isFinite(id) && id > 0 ? id : null;
    },
    async (examId): Promise<PrintExamPackageData | null> => {
      if (!examId) return null;
      const res = await fetch(`${API_URL}/cbt/exams/${examId}/print-data`, { credentials: 'include' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat naskah soal');
      const payload = json?.data ?? json;
      if (!payload?.exam) throw new Error('Data naskah soal tidak ditemukan.');
      return payload as PrintExamPackageData;
    },
  );

  const questions = () => data()?.questions || [];

  return (
    <PrintShell
      title={`Naskah Soal - ${data()?.exam.judul || 'Ujian CBT'}`}
      ready={!data.loading && Boolean(data())}
      pageSize="A4"
      margin="12mm 15mm 15mm 15mm"
      backHref="/cbt/manage"
    >
      <Show
        when={!data.error}
        fallback={<div class="py-12 text-center text-sm text-red-600">{String(data.error)}</div>}
      >
        <Show when={!data.loading && data()} fallback={<PrintStatus loading={data.loading} label="naskah soal" />}>
          {(() => {
            const exam = data()!.exam;
            const qs = questions();
            const modeVal = mode();
            return (
              <div style={{ 'font-size': fontSize(), 'line-height': 1.5, color: '#0f172a' }}>
                <div class="mb-2 text-center">
                  <h3 class="m-0 text-[13px] font-bold uppercase text-slate-700">
                    NASKAH SOAL UJIAN (PAPER-BASED TEST FALLBACK)
                  </h3>
                  <p class="m-0 mt-0.5 text-[11px] text-slate-500">{exam.judul}</p>
                </div>
                <hr class="my-2 border-t-2 border-slate-900" />

                <table class="mb-2 w-full border-collapse text-[12px]">
                  <tbody>
                    <tr>
                      <td class="w-[18%] p-1 font-bold">Mata Kuliah</td>
                      <td class="w-[32%] p-1">: {exam.mataKuliahNama || exam.judul}</td>
                      <td class="w-[18%] p-1 font-bold">Waktu / Durasi</td>
                      <td class="p-1">: {exam.durasiMenit} Menit</td>
                    </tr>
                    <tr>
                      <td class="p-1 font-bold">Kode Naskah</td>
                      <td class="p-1">: {exam.kodeUjian}</td>
                      <td class="p-1 font-bold">Jumlah Soal</td>
                      <td class="p-1">
                        : {qs.length} Butir ({exam.totalPoints} Poin)
                      </td>
                    </tr>
                    <tr>
                      <td class="p-1 font-bold">Penyusun / Dosen</td>
                      <td class="p-1">: {exam.ownerNamaSnapshot || '-'}</td>
                      <td class="p-1 font-bold">Passing Grade</td>
                      <td class="p-1">: {exam.passingGrade}</td>
                    </tr>
                  </tbody>
                </table>

                <Show when={includeStudentBox()}>
                  <div class="mb-3 rounded border-[1.5px] border-slate-900 bg-slate-50 p-2 text-[12px]">
                    <table class="w-full border-collapse">
                      <tbody>
                        <tr>
                          <td class="w-[22%] p-1 font-bold">Nama Mahasiswa</td>
                          <td class="w-[43%] p-1">: _________________________________________</td>
                          <td class="w-[16%] p-1 font-bold">Program Studi</td>
                          <td class="p-1">: _________________</td>
                        </tr>
                        <tr>
                          <td class="p-1 font-bold">NIM / No. Peserta</td>
                          <td class="p-1">: _________________________________________</td>
                          <td class="p-1 font-bold">Tanda Tangan</td>
                          <td class="p-1">: _________________</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </Show>

                <div class="mb-3 rounded border border-dashed border-slate-500 bg-slate-50 p-2 text-[11px] text-slate-700">
                  <strong>PETUNJUK UMUM:</strong> 1. Bacalah basmalah / do'a sebelum mulai mengerjakan soal. 2. Periksa
                  dan laporkan kepada pengawas jika terdapat tulisan yang kurang jelas, rusak, atau halaman yang kurang.
                  3. Dahulukan menjawab soal-soal yang Anda anggap mudah. 4. Dilarang bekerja sama atau menggunakan alat
                  komunikasi / catatan tanpa izin pengawas.
                </div>

                <For each={qs}>
                  {(q, index) => {
                    const prev = index() > 0 ? qs[index() - 1] : null;
                    const showTopic = (q.topicNama?.trim() || null) !== (prev?.topicNama?.trim() || null);
                    const passageKey = q.passage ? `${q.passage.id ?? q.passage.judul ?? 'passage'}` : null;
                    const prevPassageKey = prev?.passage
                      ? `${prev.passage.id ?? prev.passage.judul ?? 'passage'}`
                      : null;
                    const showPassage = Boolean(q.passage) && passageKey !== prevPassageKey;
                    const qImgSrc = q.mediaUrl ? getAbsoluteStorageUrl(q.mediaUrl) : '';
                    const isEssay = q.tipeSoal === 'ESSAY' || q.tipeSoal === 'ESAI';
                    const isShort = q.tipeSoal === 'SHORT_ANSWER' || q.tipeSoal === 'ISIAN_SINGKAT';
                    const shortKey = formatShortAnswerKey(q.kunciIsianSingkat);
                    return (
                      <>
                        <Show when={showTopic && q.topicNama?.trim()}>
                          <div class="my-3 border-l-4 border-slate-700 bg-slate-100 px-2 py-1 text-[12px] font-bold uppercase tracking-wide text-slate-800">
                            📂 Bagian / Kelompok: {q.topicNama}
                          </div>
                        </Show>
                        <div class="mb-3.5 break-inside-avoid">
                          <Show when={showPassage && q.passage}>
                            <div class="mb-2 rounded border border-slate-300 bg-slate-50 p-2 text-[12px]">
                              <Show when={q.passage?.judul}>
                                <div class="mb-1 font-bold text-slate-800">📖 {q.passage?.judul}</div>
                              </Show>
                              <MarkdownViewer content={q.passage?.kontenMarkdown || ''} imagePreset="question" />
                            </div>
                          </Show>

                          <div class="flex items-start gap-1.5">
                            <span class="min-w-[22px] font-bold">{index() + 1}.</span>
                            <div class="min-w-0 flex-1">
                              <div class="flex items-baseline justify-between gap-2">
                                <div class="min-w-0 flex-1">
                                  <MarkdownViewer content={q.pertanyaanMarkdown} imagePreset="question" />
                                </div>
                                <Show when={includePoints()}>
                                  <span class="shrink-0 whitespace-nowrap text-[11px] font-bold text-slate-600">
                                    [{q.bobot} Poin]
                                  </span>
                                </Show>
                              </div>
                              <Show when={qImgSrc}>
                                <img
                                  src={qImgSrc}
                                  alt={`Lampiran Soal ${index() + 1}`}
                                  class="mt-1.5 max-h-[220px] max-w-full rounded border border-slate-200"
                                />
                              </Show>
                            </div>
                          </div>

                          <Show when={q.options && q.options.length > 0}>
                            <div class="mt-1.5 ml-7 flex flex-col gap-1">
                              <For each={q.options}>
                                {(opt) => {
                                  const isKey = modeVal === 'QUESTIONS_WITH_KEYS' && opt.isCorrect;
                                  const optImgSrc = opt.mediaUrl ? getAbsoluteStorageUrl(opt.mediaUrl) : '';
                                  return (
                                    <div
                                      class={`flex items-baseline gap-1.5 ${isKey ? 'font-semibold text-green-800' : ''}`}
                                    >
                                      <span class="text-[12px] text-slate-500">{isKey ? '●' : '○'}</span>
                                      <strong class="min-w-4">{opt.label}.</strong>
                                      <div class="min-w-0 flex-1">
                                        <div class="flex flex-wrap items-baseline gap-1.5">
                                          <div class="inline-flex [&_p]:inline [&_p]:m-0">
                                            <MarkdownViewer content={opt.teksMarkdown} imagePreset="option" />
                                          </div>
                                          <Show when={isKey}>
                                            <span class="rounded bg-green-100 px-1 text-[10px] font-bold text-green-800">
                                              ✓ KUNCI
                                            </span>
                                          </Show>
                                        </div>
                                        <Show when={optImgSrc}>
                                          <img
                                            src={optImgSrc}
                                            alt={`Gambar Opsi ${opt.label}`}
                                            class="mt-1.5 max-h-[220px] max-w-full rounded border border-slate-200"
                                          />
                                        </Show>
                                      </div>
                                    </div>
                                  );
                                }}
                              </For>
                            </div>
                          </Show>

                          <Show when={!(q.options && q.options.length > 0) && isEssay}>
                            <div class="mt-1.5 ml-7">
                              <div class="space-y-[22px] pt-2">
                                <div class="h-[1px] border-b border-dotted border-slate-400" />
                                <div class="h-[1px] border-b border-dotted border-slate-400" />
                                <div class="h-[1px] border-b border-dotted border-slate-400" />
                                <div class="h-[1px] border-b border-dotted border-slate-400" />
                              </div>
                              <Show when={modeVal === 'QUESTIONS_WITH_KEYS' && q.pedomanPenskoranMarkdown}>
                                <div class="mt-1.5 rounded border border-green-200 bg-green-50 p-2 text-[11px] text-green-800">
                                  <strong>Pedoman Penskoran:</strong>
                                  <MarkdownViewer content={q.pedomanPenskoranMarkdown || ''} imagePreset="question" />
                                </div>
                              </Show>
                            </div>
                          </Show>

                          <Show when={!(q.options && q.options.length > 0) && isShort}>
                            <div class="mt-1.5 ml-7 text-slate-700">
                              Jawaban: __________________________________________________________________
                              <Show when={modeVal === 'QUESTIONS_WITH_KEYS' && shortKey}>
                                <div class="mt-1.5 rounded border border-green-200 bg-green-50 p-2 text-[11px] text-green-800">
                                  <strong>Kunci Jawaban:</strong> {shortKey}
                                </div>
                              </Show>
                            </div>
                          </Show>
                        </div>
                      </>
                    );
                  }}
                </For>

                <Show when={modeVal === 'QUESTIONS_WITH_LJK'}>
                  <div class="print-page-break mt-6">
                    <div class="mb-3 text-center">
                      <h2 class="m-0 text-[17px] font-extrabold uppercase">
                        LEMBAR JAWAB KOMPUTER / FORMULIR JAWABAN UJIAN
                      </h2>
                    </div>
                    <table class="mb-3 w-full border-collapse text-[12px]">
                      <tbody>
                        <tr>
                          <td class="w-[18%] p-1 font-bold">Mata Kuliah</td>
                          <td class="w-[32%] p-1">: {exam.mataKuliahNama || exam.judul}</td>
                          <td class="w-[18%] p-1 font-bold">Nama Peserta</td>
                          <td class="p-1">: ________________________________________</td>
                        </tr>
                        <tr>
                          <td class="p-1 font-bold">Kode Naskah</td>
                          <td class="p-1">: {exam.kodeUjian}</td>
                          <td class="p-1 font-bold">NIM / No. Peserta</td>
                          <td class="p-1">: ________________________________________</td>
                        </tr>
                        <tr>
                          <td class="p-1 font-bold">Tanggal Ujian</td>
                          <td class="p-1">: ____________________</td>
                          <td class="p-1 font-bold">Tanda Tangan</td>
                          <td class="p-1">: ____________________</td>
                        </tr>
                      </tbody>
                    </table>
                    <p class="mb-2 text-[11px] text-slate-600">
                      * Hitamkan atau silang (X) salah satu lingkaran pilihan jawaban yang paling tepat.
                    </p>
                    <div class="grid grid-cols-4 gap-x-3.5 gap-y-2">
                      <For each={qs}>
                        {(q, idx) => {
                          const isEssay = q.tipeSoal === 'ESSAY' || q.tipeSoal === 'ESAI';
                          const isShort = q.tipeSoal === 'SHORT_ANSWER' || q.tipeSoal === 'ISIAN_SINGKAT';
                          return (
                            <div class="flex items-center justify-between border-b border-dotted border-slate-200 py-0.5 text-[11px]">
                              <span class="min-w-[22px] font-bold">{idx() + 1}.</span>
                              <Show
                                when={!isEssay && !isShort}
                                fallback={
                                  <span class="text-[10px] italic text-slate-500">
                                    [{isEssay ? 'Uraian' : 'Isian'}]
                                  </span>
                                }
                              >
                                <div class="flex gap-1 font-mono">
                                  <For
                                    each={
                                      q.options && q.options.length > 0
                                        ? q.options.map((o) => o.label)
                                        : ['A', 'B', 'C', 'D', 'E']
                                    }
                                  >
                                    {(label) => <span>( {label} )</span>}
                                  </For>
                                </div>
                              </Show>
                            </div>
                          );
                        }}
                      </For>
                    </div>
                  </div>
                </Show>

                <Show when={modeVal === 'QUESTIONS_WITH_KEYS'}>
                  <div class="print-page-break mt-6">
                    <div class="mb-3 text-center">
                      <h2 class="m-0 text-[17px] font-extrabold uppercase">
                        KUNCI JAWABAN &amp; RUBRIK PENSKORAN (ARSIP DOSEN)
                      </h2>
                    </div>
                    <table class="w-full border-collapse text-[12px]">
                      <thead>
                        <tr>
                          <th class="w-[45px] border border-slate-300 bg-slate-100 p-1.5 font-bold">No.</th>
                          <th class="w-[130px] border border-slate-300 bg-slate-100 p-1.5 font-bold">Kelompok</th>
                          <th class="w-[115px] border border-slate-300 bg-slate-100 p-1.5 font-bold">Tipe Soal</th>
                          <th class="w-[65px] border border-slate-300 bg-slate-100 p-1.5 font-bold">Bobot</th>
                          <th class="border border-slate-300 bg-slate-100 p-1.5 font-bold">Kunci Jawaban / Pedoman</th>
                        </tr>
                      </thead>
                      <tbody>
                        <For each={qs}>
                          {(q, idx) => {
                            const shortKey = formatShortAnswerKey(q.kunciIsianSingkat);
                            const corrects = (q.options || []).filter((o) => o.isCorrect);
                            return (
                              <tr>
                                <td class="border border-slate-300 p-1.5 text-center font-bold">{idx() + 1}</td>
                                <td class="border border-slate-300 p-1.5 text-[11px]">{q.topicNama || '-'}</td>
                                <td class="border border-slate-300 p-1.5 text-[11px]">
                                  {formatQuestionTypeLabel(q.tipeSoal)}
                                </td>
                                <td class="border border-slate-300 p-1.5 text-center font-bold">{q.bobot}</td>
                                <td class="border border-slate-300 p-1.5">
                                  <Show
                                    when={corrects.length > 0}
                                    fallback={
                                      <Show
                                        when={shortKey}
                                        fallback={
                                          <Show when={q.pedomanPenskoranMarkdown} fallback={<span>-</span>}>
                                            <MarkdownViewer
                                              content={q.pedomanPenskoranMarkdown || ''}
                                              imagePreset="question"
                                            />
                                          </Show>
                                        }
                                      >
                                        {shortKey}
                                      </Show>
                                    }
                                  >
                                    <For each={corrects}>
                                      {(c, i) => (
                                        <>
                                          <Show when={i() > 0}> ; </Show>
                                          {c.label}. <MarkdownViewer content={c.teksMarkdown} imagePreset="option" />
                                        </>
                                      )}
                                    </For>
                                  </Show>
                                </td>
                              </tr>
                            );
                          }}
                        </For>
                      </tbody>
                    </table>
                  </div>
                </Show>
              </div>
            );
          })()}
        </Show>
      </Show>
    </PrintShell>
  );
}
