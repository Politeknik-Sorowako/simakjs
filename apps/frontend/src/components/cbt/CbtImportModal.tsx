import { createSignal, For, Show } from 'solid-js';
import { API_URL } from '../../utils/api';
import {
  type ParsedAnswerKeyResult,
  parseAnswerKeyFileClient,
  parseAnswerKeyText,
  resolveKeyLabelsForQuestion,
} from '../../utils/cbtAnswerKeyParser';
import { Button } from '../ui/Button';
import { MarkdownViewer } from '../ui/MarkdownViewer';
import { Modal } from '../ui/Modal';

export interface ParsedQuestion {
  no?: number;
  tipeSoal: string;
  tingkatKesulitan: string;
  bobot: number;
  subCpmk?: string;
  topik?: string;
  pertanyaanMarkdown: string;
  opsi: Array<{
    label: string;
    teksMarkdown: string;
    isCorrect: boolean;
    scoreWeight: number;
  }>;
  kunciIsianSingkat?: string[];
  pedomanPenskoranMarkdown?: string;
  isDefaultKey?: boolean;
  errors?: string[];
}

interface CbtImportModalProps {
  show?: boolean;
  bankId?: number;
  initialTab?: 'upload' | 'guide';
  onClose: () => void;
  onSuccessSave?: (count: number) => void;
  onSuccess?: () => void;
}

export function CbtImportModal(props: CbtImportModalProps) {
  const effectiveBankId = () => props.bankId || 1;
  const [activeTab, setActiveTab] = createSignal<'upload' | 'guide'>(props.initialTab || 'upload');
  const [selectedFile, setSelectedFile] = createSignal<File | null>(null);
  const [isParsing, setIsParsing] = createSignal(false);
  const [isSaving, setIsSaving] = createSignal(false);
  const [errorMsg, setErrorMsg] = createSignal('');
  const [parseResult, setParseResult] = createSignal<{
    totalSoal: number;
    validSoal: number;
    invalidSoal: number;
    questions: ParsedQuestion[];
    mediaExtractedCount: number;
  } | null>(null);

  const [showKeyImportPanel, setShowKeyImportPanel] = createSignal(false);
  const [keyTextInput, setKeyTextInput] = createSignal('');
  const [isParsingKeyFile, setIsParsingKeyFile] = createSignal(false);
  const [keyImportFeedback, setKeyImportFeedback] = createSignal<{
    type: 'success' | 'warning' | 'error';
    message: string;
  } | null>(null);

  const isChoiceType = (tipe: string) => ['SINGLE_CHOICE', 'TRUE_FALSE', 'MULTIPLE_CHOICE'].includes(tipe);
  const defaultKeyCount = () => (parseResult()?.questions || []).filter((q) => q.isDefaultKey).length;
  const hasChoiceQuestions = () => (parseResult()?.questions || []).some((q) => isChoiceType(q.tipeSoal));

  const resetKeyImportState = () => {
    setShowKeyImportPanel(false);
    setKeyTextInput('');
    setKeyImportFeedback(null);
  };

  const applyParsedKeysToPreview = (parsed: ParsedAnswerKeyResult) => {
    if (parsed.totalDetected === 0) {
      setKeyImportFeedback({
        type: 'warning',
        message: 'Tidak ditemukan pola kunci jawaban yang valid. Contoh format: "1. A, 2. C, 3. B" atau "A B C D".',
      });
      return;
    }

    let appliedCount = 0;
    let remainingDefaultCount = 0;

    setParseResult((prev) => {
      if (!prev) return prev;
      let choiceSeqIdx = 0;

      const updatedQuestions = prev.questions.map((q, idx) => {
        if (!isChoiceType(q.tipeSoal)) {
          if (q.isDefaultKey) remainingDefaultCount++;
          return q;
        }

        const matchedLabels = resolveKeyLabelsForQuestion(
          parsed,
          q.no,
          idx + 1,
          choiceSeqIdx,
          q.opsi.map((o) => o.label),
          q.tipeSoal === 'MULTIPLE_CHOICE',
        );
        choiceSeqIdx++;

        if (!matchedLabels) {
          if (q.isDefaultKey) remainingDefaultCount++;
          return q;
        }

        const targetSet = new Set(matchedLabels);
        const updatedOpsi = q.opsi.map((o) => {
          const isCorrect = targetSet.has(o.label.toUpperCase());
          return {
            ...o,
            isCorrect,
            scoreWeight: isCorrect ? q.bobot : 0,
          };
        });

        appliedCount++;
        return {
          ...q,
          opsi: updatedOpsi,
          isDefaultKey: false,
        };
      });

      const validSoal = updatedQuestions.filter((q) => !q.errors || q.errors.length === 0).length;
      return {
        ...prev,
        questions: updatedQuestions,
        validSoal,
        invalidSoal: updatedQuestions.length - validSoal,
      };
    });

    setKeyImportFeedback({
      type: appliedCount > 0 ? 'success' : 'warning',
      message:
        appliedCount > 0
          ? `Berhasil menerapkan ${appliedCount} kunci jawaban dari ${parsed.totalDetected} kunci terdeteksi.${
              remainingDefaultCount > 0 ? ` ${remainingDefaultCount} soal masih memakai kunci default A.` : ''
            }`
          : 'Tidak ada nomor soal/opsi yang cocok dengan daftar kunci yang diimpor.',
    });
  };

  const handleApplyPastedKeys = () => {
    const parsed = parseAnswerKeyText(keyTextInput());
    applyParsedKeysToPreview(parsed);
  };

  const handleKeyFileUpload = async (e: Event) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    setIsParsingKeyFile(true);
    setKeyImportFeedback(null);
    try {
      const parsed = await parseAnswerKeyFileClient(file, API_URL);
      applyParsedKeysToPreview(parsed);
    } catch (err: unknown) {
      setKeyImportFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal memproses berkas kunci jawaban.',
      });
    } finally {
      setIsParsingKeyFile(false);
    }
  };

  const handleSelectOptionKey = (questionIdx: number, optionLabel: string) => {
    setParseResult((prev) => {
      if (!prev) return prev;
      const updatedQuestions = prev.questions.map((q, idx) => {
        if (idx !== questionIdx) return q;
        const isMulti = q.tipeSoal === 'MULTIPLE_CHOICE';
        const updatedOpsi = q.opsi.map((o) => {
          if (isMulti) {
            if (o.label !== optionLabel) return o;
            const nextCorrect = !o.isCorrect;
            return { ...o, isCorrect: nextCorrect, scoreWeight: nextCorrect ? q.bobot : 0 };
          }
          const nextCorrect = o.label === optionLabel;
          return { ...o, isCorrect: nextCorrect, scoreWeight: nextCorrect ? q.bobot : 0 };
        });

        return {
          ...q,
          opsi: updatedOpsi,
          isDefaultKey: false,
        };
      });

      const validSoal = updatedQuestions.filter((q) => !q.errors || q.errors.length === 0).length;
      return {
        ...prev,
        questions: updatedQuestions,
        validSoal,
        invalidSoal: updatedQuestions.length - validSoal,
      };
    });
  };

  const handleDownloadTemplate = (format: 'docx' | 'markdown' | 'csv') => {
    window.open(`${API_URL}/cbt/templates/${format}`, '_blank');
  };

  const handleFileChange = (e: Event) => {
    const input = e.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      setSelectedFile(input.files[0]);
      setErrorMsg('');
      setParseResult(null);
      resetKeyImportState();
    }
  };

  const handleUploadAndParse = async () => {
    const file = selectedFile();
    if (!file) {
      setErrorMsg('Pilih berkas template soal terlebih dahulu.');
      return;
    }

    setIsParsing(true);
    setErrorMsg('');

    try {
      const token = localStorage.getItem('token');
      const formData = new FormData();
      formData.append('bankId', effectiveBankId().toString());
      formData.append('file', file);

      const res = await fetch(`${API_URL}/cbt/banks/${effectiveBankId()}/import/parse`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memproses berkas soal.');
      }

      resetKeyImportState();
      setParseResult(data);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan saat mem-parse berkas.');
    } finally {
      setIsParsing(false);
    }
  };

  const handleSaveToBank = async () => {
    const pr = parseResult();
    if (!pr || pr.validSoal === 0) return;

    setIsSaving(true);
    setErrorMsg('');

    try {
      const token = localStorage.getItem('token');
      const validQuestions = pr.questions.filter((q) => !q.errors || q.errors.length === 0);

      const res = await fetch(`${API_URL}/cbt/banks/${effectiveBankId()}/import/save`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          bankId: effectiveBankId(),
          questions: validQuestions,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menyimpan soal ke database.');
      }

      if (props.onSuccessSave) {
        props.onSuccessSave(data.savedCount || validQuestions.length);
      }
      if (props.onSuccess) {
        props.onSuccess();
      }
      props.onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan butir soal.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      show={props.show ?? true}
      onClose={props.onClose}
      title="Impor Soal Massal (Word, Markdown, CSV, Google Docs)"
      maxWidth="2xl"
    >
      <div class="flex flex-col gap-4">
        {/* Tab Navigasi: Unggah Berkas vs Panduan Naskah */}
        <div class="flex items-center gap-2 border-b border-secondary-200 dark:border-secondary-800 pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('upload')}
            class={`px-4 py-2 rounded-full text-xs font-semibold flex items-center gap-2 transition active:scale-95 ${
              activeTab() === 'upload'
                ? 'bg-action text-white shadow-sm'
                : 'bg-secondary-100 text-secondary-700 hover:bg-secondary-200 dark:bg-secondary-800 dark:text-secondary-300'
            }`}
          >
            <span>📥</span>
            <span>Unggah & Impor Berkas</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('guide')}
            class={`px-4 py-2 rounded-full text-xs font-semibold flex items-center gap-2 transition active:scale-95 ${
              activeTab() === 'guide'
                ? 'bg-action text-white shadow-sm'
                : 'bg-secondary-100 text-secondary-700 hover:bg-secondary-200 dark:bg-secondary-800 dark:text-secondary-300'
            }`}
          >
            <span>📖</span>
            <span>Panduan Format Naskah</span>
          </button>
        </div>

        {/* TAB 1: UNGGAH & IMPOR BERKAS */}
        <Show when={activeTab() === 'upload'}>
          {/* Banner Unduhan Template Resmi */}
          <div class="p-4 rounded-2xl bg-action/5 border border-action/20 flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
            <div>
              <h4 class="text-subheadline font-semibold text-secondary-900 dark:text-secondary-100">
                Unduh Template Soal Fleksibel & Dinamis
              </h4>
              <p class="text-caption text-secondary-600 dark:text-secondary-400">
                Mendukung format naskah bebas bernomor (1. Pertanyaan... a. ... b. ... #Kunci: A). Tipe otomatis Pilihan
                Ganda, bobot & kesulitan opsional.
              </p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => handleDownloadTemplate('docx')}>
                Word (.docx)
              </Button>
              <Button type="button" variant="secondary" size="sm" onClick={() => handleDownloadTemplate('markdown')}>
                Markdown (.zip)
              </Button>
              <Button type="button" variant="secondary" size="sm" onClick={() => handleDownloadTemplate('csv')}>
                CSV
              </Button>
            </div>
          </div>

          {/* Form Pemilihan Berkas */}
          <div class="flex flex-col gap-2">
            <label class="text-caption font-semibold text-secondary-700 dark:text-secondary-300">
              Pilih Berkas Soal (.docx, .zip, .md, .csv)
            </label>
            <div class="flex items-center gap-3">
              <input
                type="file"
                accept=".docx,.zip,.md,.txt,.csv"
                onChange={handleFileChange}
                class="block w-full text-caption text-secondary-700 dark:text-secondary-300 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-caption file:font-semibold file:bg-action file:text-white hover:file:bg-action-dark cursor-pointer"
              />
              <Button
                type="button"
                variant="primary"
                disabled={!selectedFile() || isParsing()}
                onClick={handleUploadAndParse}
              >
                {isParsing() ? 'Memproses...' : 'Pratinjau'}
              </Button>
            </div>
          </div>

          <Show when={errorMsg()}>
            <div class="p-3 rounded-xl bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border border-rose-200 dark:border-rose-900 text-caption font-medium">
              {errorMsg()}
            </div>
          </Show>

          {/* Layar Pratinjau Interaktif */}
          <Show when={parseResult()}>
            {(pr) => (
              <div class="flex flex-col gap-4 border-t border-secondary-200 dark:border-secondary-800 pt-4">
                <div class="flex items-center justify-between">
                  <div>
                    <h4 class="text-subheadline font-semibold text-secondary-900 dark:text-secondary-100">
                      Hasil Validasi & Pratinjau Soal
                    </h4>
                    <p class="text-caption text-secondary-500">
                      Total: {pr().totalSoal} | Valid:{' '}
                      <span class="text-emerald-600 font-semibold">{pr().validSoal}</span> | Gagal:{' '}
                      <span class="text-rose-600 font-semibold">{pr().invalidSoal}</span>
                      <Show when={pr().mediaExtractedCount > 0}>
                        {' '}
                        | Media Gambar: <span class="text-action font-semibold">{pr().mediaExtractedCount}</span>
                      </Show>
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="primary"
                    disabled={pr().validSoal === 0 || isSaving()}
                    onClick={handleSaveToBank}
                  >
                    {isSaving() ? 'Menyimpan...' : `Simpan ${pr().validSoal} Soal ke Bank`}
                  </Button>
                </div>

                <Show when={hasChoiceQuestions()}>
                  <div
                    class={`p-3 rounded-xl border text-caption flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      defaultKeyCount() > 0
                        ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200 border-amber-200 dark:border-amber-900'
                        : 'bg-secondary-50 text-secondary-700 dark:bg-secondary-800/40 dark:text-secondary-300 border-secondary-200 dark:border-secondary-800'
                    }`}
                  >
                    <div class="flex-1">
                      <Show
                        when={defaultKeyCount() > 0}
                        fallback={
                          <span>
                            Seluruh kunci jawaban pilihan ganda telah ditetapkan. Anda tetap dapat mengklik opsi pada
                            kartu atau mengimpor daftar kunci massal untuk menggantinya.
                          </span>
                        }
                      >
                        <span class="font-semibold">{defaultKeyCount()} soal</span> belum menyertakan penanda{' '}
                        <span class="font-semibold">#Kunci:</span> dan otomatis ditetapkan ke{' '}
                        <span class="font-semibold">kunci default A</span>. Anda dapat langsung menyimpan, mengimpor
                        daftar kunci massal, atau klik opsi jawaban langsung pada kartu soal.
                      </Show>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      class="shrink-0 rounded-full text-xs font-semibold"
                      onClick={() => setShowKeyImportPanel((prev) => !prev)}
                    >
                      🔑 {showKeyImportPanel() ? 'Tutup Panel Kunci' : 'Impor Kunci Jawaban'}
                    </Button>
                  </div>
                </Show>

                <Show when={showKeyImportPanel()}>
                  <div class="p-4 rounded-2xl bg-pearl dark:bg-secondary-900 border border-secondary-200 dark:border-secondary-800 flex flex-col gap-3">
                    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h5 class="text-caption font-semibold text-secondary-900 dark:text-secondary-100">
                          Impor Kunci Jawaban Massal
                        </h5>
                        <p class="text-[11px] text-secondary-500 dark:text-secondary-400">
                          Tempel daftar kunci (contoh: <code class="font-mono">1. A, 2. C, 3. B</code> atau{' '}
                          <code class="font-mono">A B C D</code>) atau unggah berkas{' '}
                          <code class="font-mono">.txt / .csv / .docx</code>.
                        </p>
                      </div>
                      <label class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-secondary-100 hover:bg-secondary-200 dark:bg-secondary-800 dark:hover:bg-secondary-700 text-secondary-700 dark:text-secondary-200 cursor-pointer transition active:scale-95 shrink-0">
                        <span>{isParsingKeyFile() ? 'Memproses...' : '📄 Unggah File Kunci'}</span>
                        <input
                          type="file"
                          accept=".txt,.csv,.md,.docx"
                          disabled={isParsingKeyFile()}
                          onChange={handleKeyFileUpload}
                          class="hidden"
                        />
                      </label>
                    </div>

                    <textarea
                      rows={3}
                      value={keyTextInput()}
                      onInput={(e) => setKeyTextInput(e.currentTarget.value)}
                      placeholder={'Contoh format:\n1. B\n2. C\n3. D\natau sebaris: 1.B 2.C 3.D atau A, B, C, D'}
                      class="w-full rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-950 px-3 py-2 text-caption font-mono text-secondary-900 dark:text-secondary-100 focus:outline-none focus:border-action-focus"
                    />

                    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div class="flex-1">
                        <Show when={keyImportFeedback()}>
                          {(fb) => (
                            <p
                              class={`text-[11px] font-medium ${
                                fb().type === 'success'
                                  ? 'text-emerald-700 dark:text-emerald-300'
                                  : fb().type === 'error'
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : 'text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              {fb().message}
                            </p>
                          )}
                        </Show>
                      </div>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={!keyTextInput().trim()}
                        onClick={handleApplyPastedKeys}
                        class="rounded-full text-xs font-semibold"
                      >
                        Terapkan Kunci
                      </Button>
                    </div>
                  </div>
                </Show>

                <div class="max-h-[380px] overflow-y-auto flex flex-col gap-3 pr-1">
                  <For each={pr().questions}>
                    {(q, qIdx) => (
                      <div
                        class={`p-4 rounded-xl border text-caption flex flex-col gap-2 ${
                          q.errors && q.errors.length > 0
                            ? 'border-rose-300 bg-rose-50/50 dark:border-rose-900 dark:bg-rose-950/20'
                            : 'border-secondary-200 dark:border-secondary-800 bg-pearl dark:bg-secondary-900'
                        }`}
                      >
                        <div class="flex items-center justify-between font-semibold text-secondary-600 dark:text-secondary-400">
                          <span>
                            No. {q.no} • {q.tipeSoal} • Bobot: {q.bobot}
                          </span>
                          <span class="px-2 py-0.5 rounded-full text-[11px] bg-secondary-100 dark:bg-secondary-800">
                            {q.tingkatKesulitan}
                          </span>
                        </div>

                        <div class="text-secondary-900 dark:text-secondary-100 font-medium">
                          <MarkdownViewer content={q.pertanyaanMarkdown} imagePreset="question" />
                        </div>

                        <Show when={q.opsi && q.opsi.length > 0}>
                          <div class="grid grid-cols-1 md:grid-cols-2 gap-2 mt-1">
                            <For each={q.opsi}>
                              {(o) => (
                                <button
                                  type="button"
                                  aria-pressed={o.isCorrect}
                                  onClick={() => isChoiceType(q.tipeSoal) && handleSelectOptionKey(qIdx(), o.label)}
                                  class={`w-full text-left p-2 rounded-lg border text-caption flex items-start gap-2 transition ${
                                    isChoiceType(q.tipeSoal)
                                      ? 'cursor-pointer hover:border-action/60'
                                      : 'cursor-default'
                                  } ${
                                    o.isCorrect
                                      ? 'border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-300 font-medium'
                                      : 'border-secondary-200 dark:border-secondary-800'
                                  }`}
                                >
                                  <span class="font-bold shrink-0 mt-0.5">{o.label}.</span>
                                  <div class="flex-1 min-w-0">
                                    <MarkdownViewer content={o.teksMarkdown} imagePreset="option" />
                                  </div>
                                  <Show when={o.isCorrect && isChoiceType(q.tipeSoal)}>
                                    <span
                                      class={`shrink-0 text-[11px] px-1.5 py-0.5 rounded font-semibold ${
                                        q.isDefaultKey
                                          ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                                          : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                      }`}
                                    >
                                      {q.isDefaultKey ? `Default: ${o.label}` : '✓ Kunci'}
                                    </span>
                                  </Show>
                                  <Show when={o.scoreWeight > 0 && q.tipeSoal === 'WEIGHTED_CHOICE'}>
                                    <span class="text-[11px] px-1.5 py-0.5 rounded bg-action/10 text-action">
                                      +{o.scoreWeight}
                                    </span>
                                  </Show>
                                </button>
                              )}
                            </For>
                          </div>
                        </Show>

                        <Show when={q.errors && q.errors.length > 0}>
                          <div class="text-rose-600 dark:text-rose-400 text-caption font-semibold mt-1">
                            ⚠️ {q.errors?.join(' | ')}
                          </div>
                        </Show>
                      </div>
                    )}
                  </For>
                </div>
              </div>
            )}
          </Show>
        </Show>

        {/* TAB 2: PANDUAN FORMAT NASKAH FLEKSIBEL */}
        <Show when={activeTab() === 'guide'}>
          <div class="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
            <div class="p-4 rounded-2xl bg-secondary-50 dark:bg-secondary-800/40 border border-secondary-200 dark:border-secondary-700/60 space-y-2">
              <h4 class="text-subheadline font-bold text-secondary-900 dark:text-secondary-100 flex items-center gap-2">
                <span>📖</span> Format Naskah Bebas & Fleksibel CBT
              </h4>
              <p class="text-caption text-secondary-600 dark:text-secondary-300 leading-relaxed">
                Sistem SIMAK CBT Politeknik Sorowako mendukung format penulisan naskah bebas (Word / Markdown / CSV)
                tanpa mewajibkan pembuatan tabel yang kaku. Dosen dapat langsung menulis atau menyalin butir soal dari
                dokumen Microsoft Word biasa.
              </p>
            </div>

            {/* Quick Download Template */}
            <div class="p-3.5 rounded-2xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/40 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <span class="text-caption font-bold text-blue-900 dark:text-blue-200 block">
                  Unduh Berkas Template Resmi:
                </span>
                <span class="text-[11px] text-blue-700 dark:text-blue-300 block">
                  Contoh berkas yang siap diisi dengan ratusan butir soal.
                </span>
              </div>
              <div class="flex items-center gap-2 flex-wrap">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  class="rounded-full text-xs font-semibold"
                  onClick={() => handleDownloadTemplate('docx')}
                >
                  📄 Word (.docx)
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  class="rounded-full text-xs font-semibold"
                  onClick={() => handleDownloadTemplate('markdown')}
                >
                  📦 Markdown (.zip)
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  class="rounded-full text-xs font-semibold"
                  onClick={() => handleDownloadTemplate('csv')}
                >
                  📊 CSV
                </Button>
              </div>
            </div>

            {/* Code Box: Contoh Format Bebas */}
            <div class="p-4 rounded-2xl bg-secondary-900 text-secondary-100 font-mono text-caption space-y-1.5 border border-secondary-800 shadow-inner overflow-x-auto">
              <div class="text-action font-semibold text-[11px] uppercase tracking-wider">
                // Contoh Format Naskah Fleksibel:
              </div>
              <div class="text-secondary-300">
                1. Perhatikan diagram berikut. Satuan SI untuk daya listrik aktif adalah:
              </div>
              <div class="pl-4 text-secondary-300">a. Watt</div>
              <div class="pl-4 text-secondary-300">b. Joule</div>
              <div class="pl-4 text-secondary-300">c. Volt</div>
              <div class="pl-4 text-secondary-300">d. Ampere</div>
              <div class="pt-1 text-emerald-400 font-semibold">#Kunci: A</div>
              <div class="text-secondary-400">
                #Pembahasan: Daya listrik P = V x I dinyatakan dalam Watt. (Opsional)
              </div>
              <div class="text-secondary-400">#Opsi: SEDANG, BOBOT=1.0 (Opsional)</div>
              <div class="my-2 border-t border-secondary-800"></div>
              <div class="text-secondary-300">
                2. Jelaskan fungsi dari interlock kontak pada kendali kontaktor motor 3 fasa!
              </div>
              <div class="text-amber-400 font-semibold">#Tipe: ESAI, BOBOT=5.0</div>
              <div class="text-secondary-400">
                #Rubrik: Menjelaskan pencegahan korsleting arus bolak-balik. (Opsional)
              </div>
            </div>

            {/* Key Guidelines */}
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-caption text-secondary-700 dark:text-secondary-300">
              <div class="p-3.5 rounded-2xl bg-pearl dark:bg-secondary-900 border border-secondary-200 dark:border-secondary-800 space-y-1">
                <span class="font-bold text-secondary-900 dark:text-secondary-100 block">
                  🎯 Deteksi & Default Kunci Jawaban
                </span>
                <p class="text-[11px] text-secondary-500 leading-relaxed">
                  Kunci dideteksi via <code class="font-mono text-emerald-600 dark:text-emerald-400">#Kunci: A</code>,
                  blok <code class="font-mono text-emerald-600 dark:text-emerald-400">KUNCI JAWABAN</code> di akhir
                  naskah, teks opsi <strong class="text-secondary-900 dark:text-secondary-100">bold</strong> di Word,
                  atau fitur <strong>🔑 Impor Kunci Jawaban</strong>. Jika tidak ditentukan, kunci default otomatis{' '}
                  <strong class="text-secondary-900 dark:text-secondary-100">A</strong>.
                </p>
              </div>

              <div class="p-3.5 rounded-2xl bg-pearl dark:bg-secondary-900 border border-secondary-200 dark:border-secondary-800 space-y-1">
                <span class="font-bold text-secondary-900 dark:text-secondary-100 block">
                  🖼️ Dukungan Gambar Tersemat
                </span>
                <p class="text-[11px] text-secondary-500 leading-relaxed">
                  Gambar yang disisipkan (inline image) langsung di dalam dokumen Microsoft Word (.docx) atau berkas ZIP
                  akan diekstrak dan diunggah otomatis ke server.
                </p>
              </div>

              <div class="p-3.5 rounded-2xl bg-pearl dark:bg-secondary-900 border border-secondary-200 dark:border-secondary-800 space-y-1">
                <span class="font-bold text-secondary-900 dark:text-secondary-100 block">
                  📐 Rumus Matematika KaTeX
                </span>
                <p class="text-[11px] text-secondary-500 leading-relaxed">
                  Gunakan format KaTeX seperti <code class="font-mono text-action">$E = mc^2$</code> untuk rumus inline
                  atau <code class="font-mono text-action">$$...$$</code> untuk persamaan matematika blok besar.
                </p>
              </div>

              <div class="p-3.5 rounded-2xl bg-pearl dark:bg-secondary-900 border border-secondary-200 dark:border-secondary-800 space-y-1">
                <span class="font-bold text-secondary-900 dark:text-secondary-100 block">
                  ⚖️ Bobot & Tingkat Kesulitan
                </span>
                <p class="text-[11px] text-secondary-500 leading-relaxed">
                  Tambahkan tag <code class="font-mono text-action">#Opsi: BOBOT=2.5, SULIT</code>. Jika tidak
                  ditentukan, bobot butir soal otomatis bernilai default 1.0.
                </p>
              </div>
            </div>

            {/* Action Bar */}
            <div class="flex items-center justify-between pt-3 border-t border-secondary-200 dark:border-secondary-800">
              <span class="text-caption text-secondary-500">Berkas naskah soal Anda sudah siap?</span>
              <Button
                type="button"
                variant="primary"
                size="sm"
                class="rounded-full text-caption font-semibold flex items-center gap-1.5"
                onClick={() => setActiveTab('upload')}
              >
                <span>Mulai Unggah Berkas</span>
                <span>➔</span>
              </Button>
            </div>
          </div>
        </Show>
      </div>
    </Modal>
  );
}
