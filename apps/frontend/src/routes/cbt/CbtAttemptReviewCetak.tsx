import { useParams } from '@solidjs/router';
import { createResource, For, Show } from 'solid-js';
import PrintShell from '../../components/cetak/PrintShell';
import { MarkdownViewer } from '../../components/ui/MarkdownViewer';
import { API_URL, getAbsoluteStorageUrl } from '../../utils/api';
import type { CbtReviewData } from './cbt-print-types';

export default function CbtAttemptReviewCetak() {
  const params = useParams();

  const [data] = createResource(
    () => {
      const scheduleId = Number(params.scheduleId);
      const attemptId = Number(params.attemptId);
      if (!Number.isFinite(scheduleId) || !Number.isFinite(attemptId) || scheduleId <= 0 || attemptId <= 0) return null;
      return { scheduleId, attemptId };
    },
    async (target): Promise<CbtReviewData | null> => {
      if (!target) return null;
      const res = await fetch(`${API_URL}/cbt/schedules/${target.scheduleId}/attempts/${target.attemptId}/review`, {
        credentials: 'include',
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat lembar jawaban peserta.');
      return json.data as CbtReviewData;
    },
  );

  const formatTime = (iso: string | null | undefined) =>
    iso ? new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '-';

  return (
    <PrintShell
      title={`Review Lembar Jawaban - ${data()?.participant.namaLengkap || ''}`}
      ready={!data.loading && Boolean(data())}
      pageSize="A4"
      backHref={params.scheduleId ? `/cbt/grading/${params.scheduleId}` : '/cbt/manage'}
    >
      <Show
        when={!data.error}
        fallback={<div class="py-12 text-center text-sm text-red-600">{String(data.error)}</div>}
      >
        <Show
          when={!data.loading && data()}
          fallback={<div class="py-12 text-center text-sm">Memuat lembar jawaban...</div>}
        >
          {(() => {
            const d = data()!;
            return (
              <div class="text-[12px] text-slate-900">
                <div class="mb-3 text-center">
                  <h2 class="m-0 text-[17px] font-extrabold">REVIEW LEMBAR JAWABAN PESERTA</h2>
                  <p class="m-0 mt-0.5 text-[12px] text-slate-600">
                    {d.schedule.namaSesi} • [{d.exam.kodeUjian}] {d.exam.judul}
                  </p>
                </div>

                <div class="mb-3 grid grid-cols-2 gap-2 rounded border border-slate-300 p-3 text-[12px]">
                  <div>
                    <strong>Nama Peserta:</strong> {d.participant.namaLengkap}
                  </div>
                  <div>
                    <strong>Nomor Peserta:</strong> {d.participant.nomorPeserta}
                  </div>
                  <div>
                    <strong>Tipe Peserta:</strong> {d.participant.tipePeserta}
                  </div>
                  <div>
                    <strong>Program Studi / Instansi:</strong> {d.participant.instansiAtauProdi || '-'}
                  </div>
                  <div>
                    <strong>Waktu Mulai:</strong> {formatTime(d.attempt.startedAt)}
                  </div>
                  <div>
                    <strong>Waktu Selesai:</strong> {formatTime(d.attempt.submittedAt)}
                  </div>
                </div>

                <div class="mb-3 grid grid-cols-4 gap-2 text-center">
                  <div class="rounded border border-slate-300 p-2">
                    <div class="text-[10px] text-slate-500">Skor Akhir (Terskalakan)</div>
                    <div class="text-base font-bold">{d.attempt.scaledScore ?? 0} / 100</div>
                  </div>
                  <div class="rounded border border-slate-300 p-2">
                    <div class="text-[10px] text-slate-500">Skor Mentah</div>
                    <div class="text-base font-bold">
                      {d.attempt.finalScore ?? 0} / {d.attempt.maxScore ?? 0}
                    </div>
                  </div>
                  <div class="rounded border border-slate-300 p-2">
                    <div class="text-[10px] text-slate-500">Status Kelulusan</div>
                    <div class="text-base font-bold">{d.attempt.isPassed ? 'LULUS' : 'TIDAK LULUS'}</div>
                  </div>
                  <div class="rounded border border-slate-300 p-2">
                    <div class="text-[10px] text-slate-500">Ringkasan</div>
                    <div class="text-[11px]">
                      {d.summary.correctCount} benar · {d.summary.incorrectCount} salah · {d.summary.unansweredCount}{' '}
                      kosong
                    </div>
                  </div>
                </div>

                <For each={d.questions}>
                  {(q) => {
                    const ans = q.studentAnswer;
                    const statusLabel = ans?.isCorrect
                      ? 'BENAR'
                      : ans?.scoreEarned && ans.scoreEarned > 0
                        ? 'SEBAGIAN'
                        : 'SALAH / KOSONG';
                    return (
                      <div class="mb-3 break-inside-avoid rounded border border-slate-300 p-3">
                        <div class="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-1.5">
                          <div class="flex flex-wrap items-center gap-2 font-semibold">
                            <span>{q.urutan}.</span>
                            <span class="rounded bg-slate-100 px-1.5 text-[10px]">{q.tipeSoal}</span>
                            <span class="text-[11px] text-slate-600">Bobot: {q.bobot} Poin</span>
                            <Show when={ans?.isDoubtful}>
                              <span class="rounded border border-amber-300 bg-amber-50 px-1.5 text-[10px] text-amber-700">
                                ★ Ragu-ragu
                              </span>
                            </Show>
                          </div>
                          <div class="flex items-center gap-2 text-[11px]">
                            <span class="rounded bg-slate-100 px-2 font-bold">{statusLabel}</span>
                            <span class="font-bold">
                              Skor: {ans?.scoreEarned ?? 0} / {q.bobot}
                            </span>
                          </div>
                        </div>

                        <Show when={q.passage}>
                          <div class="mb-2 rounded border border-blue-200 bg-blue-50 p-2 text-[11px]">
                            <div class="font-bold">📖 {q.passage?.judul}</div>
                            <MarkdownViewer content={q.passage?.kontenMarkdown || ''} imagePreset="question" />
                          </div>
                        </Show>

                        <div class="mb-2">
                          <MarkdownViewer content={q.pertanyaanMarkdown} imagePreset="question" />
                        </div>

                        <Show when={q.options && q.options.length > 0}>
                          <div class="mb-2 space-y-1">
                            <For each={q.options}>
                              {(opt) => (
                                <div
                                  class={`flex items-start gap-1.5 rounded border p-1.5 text-[11px] ${
                                    opt.isSelected && opt.isCorrect
                                      ? 'border-green-400 bg-green-50'
                                      : opt.isSelected
                                        ? 'border-rose-400 bg-rose-50'
                                        : opt.isCorrect
                                          ? 'border-green-200 bg-green-50/40'
                                          : 'border-slate-200'
                                  }`}
                                >
                                  <span class="font-bold">{opt.label}.</span>
                                  <div class="flex-1">
                                    <MarkdownViewer content={opt.teksMarkdown} imagePreset="option" />
                                  </div>
                                  <div class="flex shrink-0 flex-col items-end gap-0.5 text-[10px] font-bold">
                                    <Show when={opt.isSelected}>
                                      <span>{opt.isCorrect ? '✓ Jawaban Peserta' : '✕ Jawaban Peserta'}</span>
                                    </Show>
                                    <Show when={opt.isCorrect && !opt.isSelected}>
                                      <span>★ Kunci Benar</span>
                                    </Show>
                                  </div>
                                </div>
                              )}
                            </For>
                          </div>
                        </Show>

                        <Show when={q.tipeSoal === 'ESSAY' || q.tipeSoal === 'SHORT_ANSWER'}>
                          <div class="mb-2 rounded border border-slate-200 bg-slate-50 p-2">
                            <div class="text-[10px] font-bold text-slate-600">Jawaban Tertulis Peserta:</div>
                            <div class="mt-1 whitespace-pre-wrap">
                              {ans?.answerText || (
                                <span class="italic text-slate-400">Peserta tidak mengisi jawaban</span>
                              )}
                            </div>
                            <Show when={(ans?.attachments || []).length > 0}>
                              <div class="mt-2 flex flex-wrap gap-2">
                                <For each={ans?.attachments || []}>
                                  {(att) => (
                                    <Show when={att.mimeType?.startsWith('image/')}>
                                      <img
                                        src={getAbsoluteStorageUrl(att.url)}
                                        alt={att.fileName}
                                        class="max-h-40 rounded border border-slate-300"
                                      />
                                    </Show>
                                  )}
                                </For>
                              </div>
                            </Show>
                            <Show when={ans?.graderFeedback}>
                              <div class="mt-2 border-t border-slate-200 pt-1 text-[11px]">
                                <strong>Catatan Korektor / Feedback:</strong> {ans?.graderFeedback}
                              </div>
                            </Show>
                          </div>
                        </Show>
                      </div>
                    );
                  }}
                </For>
              </div>
            );
          })()}
        </Show>
      </Show>
    </PrintShell>
  );
}
