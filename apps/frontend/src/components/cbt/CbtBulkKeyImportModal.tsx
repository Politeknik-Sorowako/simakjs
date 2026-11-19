import { createEffect, createMemo, createSignal, For, Show } from 'solid-js';
import { API_URL } from '../../utils/api';
import {
  type ParsedAnswerKeyResult,
  parseAnswerKeyFileClient,
  parseAnswerKeyText,
  resolveKeyLabelsForQuestion,
} from '../../utils/cbtAnswerKeyParser';
import { Button } from '../ui/Button';
import { stripMarkdown } from '../ui/MarkdownViewer';
import { Modal } from '../ui/Modal';

export interface CbtBulkKeyQuestionSummary {
  id: number;
  nomorUrut: number;
  tipeSoal: 'PILIHAN_GANDA' | 'ESAI' | 'ISIAN_SINGKAT';
  rawTipeSoal?: string;
  pertanyaan: string;
  kunciJawaban: string | null;
  opsi: Array<{ label: string; text: string }>;
}

interface CbtBulkKeyImportModalProps {
  show: boolean;
  examId: number;
  examTitle: string;
  questions: CbtBulkKeyQuestionSummary[];
  onClose: () => void;
  onSuccess: () => void;
}

type DiffStatus = 'changed' | 'unchanged' | 'unmatched' | 'ignored';

interface DiffRow {
  questionId: number;
  nomorUrut: number;
  snippet: string;
  currentKey: string;
  nextLabels: string[] | null;
  nextKey: string;
  status: DiffStatus;
}

const ELIGIBLE_RAW_TYPES = new Set(['SINGLE_CHOICE', 'TRUE_FALSE', 'MULTIPLE_CHOICE']);

function normalizeKeyComparison(labelsRaw: string | null): string {
  if (!labelsRaw) return '';
  return labelsRaw
    .split(/[\s,]+/)
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .sort()
    .join(',');
}

export function CbtBulkKeyImportModal(props: CbtBulkKeyImportModalProps) {
  const [keyTextInput, setKeyTextInput] = createSignal('');
  const [uploadedKeys, setUploadedKeys] = createSignal<{ fileName: string; result: ParsedAnswerKeyResult } | null>(
    null,
  );
  const [isParsingFile, setIsParsingFile] = createSignal(false);
  const [isSaving, setIsSaving] = createSignal(false);
  const [errorMsg, setErrorMsg] = createSignal('');

  createEffect(() => {
    if (props.show) {
      setKeyTextInput('');
      setUploadedKeys(null);
      setErrorMsg('');
    }
  });

  const activeParsed = createMemo<ParsedAnswerKeyResult | null>(() => {
    const uploaded = uploadedKeys();
    if (uploaded) return uploaded.result;
    const raw = keyTextInput().trim();
    if (!raw) return null;
    return parseAnswerKeyText(raw);
  });

  const diffSummary = createMemo(() => {
    const parsed = activeParsed();
    const rows: DiffRow[] = [];
    let choiceSeqIdx = 0;

    for (let idx = 0; idx < props.questions.length; idx++) {
      const q = props.questions[idx];
      const isEligible = q.rawTipeSoal
        ? ELIGIBLE_RAW_TYPES.has(q.rawTipeSoal) && q.opsi.length >= 2
        : q.tipeSoal === 'PILIHAN_GANDA' && q.opsi.length >= 2;

      const cleanSnippet = stripMarkdown(q.pertanyaan).slice(0, 72) || '(Butir bergambar)';
      const currentKey = q.kunciJawaban?.trim() || '-';

      if (!isEligible) {
        rows.push({
          questionId: q.id,
          nomorUrut: q.nomorUrut || idx + 1,
          snippet: cleanSnippet,
          currentKey,
          nextLabels: null,
          nextKey: '-',
          status: 'ignored',
        });
        continue;
      }

      const matched = parsed
        ? resolveKeyLabelsForQuestion(
            parsed,
            q.nomorUrut,
            idx + 1,
            choiceSeqIdx,
            q.opsi.map((o) => o.label),
            q.rawTipeSoal === 'MULTIPLE_CHOICE',
          )
        : null;
      choiceSeqIdx++;

      if (!matched) {
        rows.push({
          questionId: q.id,
          nomorUrut: q.nomorUrut || idx + 1,
          snippet: cleanSnippet,
          currentKey,
          nextLabels: null,
          nextKey: currentKey,
          status: 'unmatched',
        });
        continue;
      }

      const nextKey = matched.join(', ');
      const isSame = normalizeKeyComparison(q.kunciJawaban) === normalizeKeyComparison(nextKey);
      rows.push({
        questionId: q.id,
        nomorUrut: q.nomorUrut || idx + 1,
        snippet: cleanSnippet,
        currentKey,
        nextLabels: matched,
        nextKey,
        status: isSame ? 'unchanged' : 'changed',
      });
    }

    const changedRows = rows.filter((r) => r.status === 'changed');
    const unchangedRows = rows.filter((r) => r.status === 'unchanged');
    const unmatchedCount = rows.filter((r) => r.status === 'unmatched').length;

    return {
      rows,
      changedRows,
      matchedCount: changedRows.length + unchangedRows.length,
      changedCount: changedRows.length,
      unchangedCount: unchangedRows.length,
      unmatchedCount,
    };
  });

  const handleFileUpload = async (e: Event) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    setErrorMsg('');
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.txt') || lower.endsWith('.csv') || lower.endsWith('.md')) {
      try {
        const text = await file.text();
        setUploadedKeys(null);
        setKeyTextInput(text);
      } catch (err: unknown) {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal membaca berkas teks kunci jawaban.');
      }
      return;
    }

    setIsParsingFile(true);
    try {
      const result = await parseAnswerKeyFileClient(file, API_URL);
      if (result.totalDetected === 0) {
        setErrorMsg(`Tidak ditemukan daftar kunci jawaban yang valid di dalam berkas "${file.name}".`);
        setUploadedKeys(null);
      } else {
        setUploadedKeys({ fileName: file.name, result });
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses berkas kunci jawaban.');
    } finally {
      setIsParsingFile(false);
    }
  };

  const handleSaveKeys = async () => {
    const { changedRows } = diffSummary();
    if (changedRows.length === 0) return;

    setIsSaving(true);
    setErrorMsg('');
    try {
      const token = localStorage.getItem('token');
      const updates = changedRows
        .filter((r): r is DiffRow & { nextLabels: string[] } => Array.isArray(r.nextLabels) && r.nextLabels.length > 0)
        .map((r) => ({
          questionId: r.questionId,
          correctLabels: r.nextLabels,
        }));

      const res = await fetch(`${API_URL}/cbt/exams/${props.examId}/questions/bulk-keys`, {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ updates }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menyimpan perubahan kunci jawaban.');
      }

      props.onSuccess();
      props.onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan saat menyimpan kunci jawaban.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      show={props.show}
      onClose={props.onClose}
      title={`Impor Kunci Jawaban Massal • ${props.examTitle}`}
      maxWidth="xl"
    >
      <div class="flex flex-col gap-4">
        <div class="p-3.5 rounded-2xl bg-pearl dark:bg-secondary-800/40 border border-secondary-200 dark:border-secondary-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p class="text-caption font-semibold text-secondary-900 dark:text-secondary-100">
              Tempel Daftar Kunci atau Unggah Berkas Terpisah
            </p>
            <p class="text-[11px] text-secondary-500 dark:text-secondary-400">
              Mendukung format <code class="font-mono">1. A, 2. C</code>, <code class="font-mono">1.A 2.B</code>,
              salinan Excel (<code class="font-mono">1[tab]A</code>), CSV, maupun deret{' '}
              <code class="font-mono">A B C D</code>.
            </p>
          </div>
          <label class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold bg-secondary-100 hover:bg-secondary-200 dark:bg-secondary-800 dark:hover:bg-secondary-700 text-secondary-800 dark:text-secondary-200 cursor-pointer transition active:scale-95 shrink-0">
            <span>{isParsingFile() ? 'Memproses...' : '📄 Unggah (.txt / .csv / .docx)'}</span>
            <input
              type="file"
              accept=".txt,.csv,.md,.docx"
              disabled={isParsingFile()}
              onChange={handleFileUpload}
              class="hidden"
            />
          </label>
        </div>

        <Show when={uploadedKeys()}>
          {(uk) => (
            <div class="px-3.5 py-2 rounded-xl bg-action/10 border border-action/20 flex items-center justify-between gap-2 text-caption text-secondary-900 dark:text-secondary-100">
              <span>
                Berkas kunci aktif: <strong class="font-semibold">{uk().fileName}</strong> ({uk().result.totalDetected}{' '}
                kunci terdeteksi)
              </span>
              <button
                type="button"
                onClick={() => setUploadedKeys(null)}
                class="text-xs font-semibold text-action hover:underline"
              >
                Gunakan Input Teks
              </button>
            </div>
          )}
        </Show>

        <Show when={!uploadedKeys()}>
          <textarea
            rows={4}
            value={keyTextInput()}
            onInput={(e) => setKeyTextInput(e.currentTarget.value)}
            placeholder={'Tempel kunci jawaban di sini, contoh:\n1. B\n2. C\n3. A\natau: 1.B 2.C 3.A / A, B, C, D'}
            class="w-full rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-950 px-3.5 py-2.5 text-caption font-mono text-secondary-900 dark:text-secondary-100 focus:outline-none focus:border-action-focus"
          />
        </Show>

        <Show when={errorMsg()}>
          <div class="p-3 rounded-xl bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border border-rose-200 dark:border-rose-900 text-caption font-medium">
            {errorMsg()}
          </div>
        </Show>

        {/* Pratinjau Perubahan Kunci */}
        <Show when={activeParsed()}>
          {(parsed) => (
            <div class="flex flex-col gap-2.5 border-t border-secondary-200 dark:border-secondary-800 pt-3">
              <div class="flex flex-wrap items-center justify-between gap-2 text-caption">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="px-2.5 py-1 rounded-full bg-secondary-100 dark:bg-secondary-800 text-secondary-700 dark:text-secondary-300 font-medium">
                    Terdeteksi: {parsed().totalDetected} ({parsed().mode === 'numbered' ? 'Bernomor' : 'Berurutan'})
                  </span>
                  <span class="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 font-semibold">
                    Berubah: {diffSummary().changedCount}
                  </span>
                  <span class="px-2.5 py-1 rounded-full bg-secondary-100 dark:bg-secondary-800 text-secondary-600 dark:text-secondary-400">
                    Tetap: {diffSummary().unchangedCount}
                  </span>
                  <Show when={diffSummary().unmatchedCount > 0}>
                    <span class="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                      Tidak tercakup: {diffSummary().unmatchedCount}
                    </span>
                  </Show>
                </div>
              </div>

              <div class="max-h-60 overflow-y-auto rounded-xl border border-secondary-200 dark:border-secondary-800 divide-y divide-secondary-100 dark:divide-secondary-800">
                <For each={diffSummary().rows}>
                  {(row) => (
                    <div
                      class={`px-3 py-2 flex items-center justify-between gap-3 text-caption ${
                        row.status === 'changed'
                          ? 'bg-emerald-50/40 dark:bg-emerald-950/15'
                          : row.status === 'ignored'
                            ? 'opacity-50'
                            : ''
                      }`}
                    >
                      <div class="min-w-0 flex-1">
                        <span class="font-semibold text-secondary-900 dark:text-secondary-100 mr-2">
                          No. {row.nomorUrut}
                        </span>
                        <span class="text-secondary-500 dark:text-secondary-400 truncate">{row.snippet}</span>
                      </div>
                      <div class="shrink-0 flex items-center gap-1.5 font-mono text-xs">
                        <Show
                          when={row.status === 'changed'}
                          fallback={
                            <span class="text-secondary-500 dark:text-secondary-400">
                              {row.status === 'ignored' ? 'Non-PG' : `Tetap (${row.currentKey})`}
                            </span>
                          }
                        >
                          <span class="px-1.5 py-0.5 rounded bg-secondary-100 dark:bg-secondary-800 text-secondary-600 dark:text-secondary-400 line-through">
                            {row.currentKey}
                          </span>
                          <span class="text-secondary-400">→</span>
                          <span class="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold">
                            {row.nextKey}
                          </span>
                        </Show>
                      </div>
                    </div>
                  )}
                </For>
              </div>
            </div>
          )}
        </Show>

        <div class="flex items-center justify-end gap-2.5 pt-3 border-t border-secondary-200 dark:border-secondary-800">
          <Button
            type="button"
            variant="secondary"
            onClick={props.onClose}
            disabled={isSaving()}
            class="rounded-full text-xs"
          >
            Batal
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={diffSummary().changedCount === 0 || isSaving()}
            onClick={handleSaveKeys}
            class="rounded-full text-xs font-semibold"
          >
            {isSaving()
              ? 'Menyimpan...'
              : `Simpan ${diffSummary().changedCount > 0 ? `${diffSummary().changedCount} ` : ''}Perubahan Kunci`}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
