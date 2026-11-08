import { createSignal, For, Show } from 'solid-js';
import { API_URL } from '../../utils/api';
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
  errors?: string[];
}

interface CbtImportModalProps {
  show?: boolean;
  bankId?: number;
  onClose: () => void;
  onSuccessSave?: (count: number) => void;
  onSuccess?: () => void;
}

export function CbtImportModal(props: CbtImportModalProps) {
  const effectiveBankId = () => props.bankId || 1;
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

  const handleDownloadTemplate = (format: 'docx' | 'markdown' | 'csv') => {
    window.open(`${API_URL}/cbt/templates/${format}`, '_blank');
  };

  const handleFileChange = (e: Event) => {
    const input = e.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      setSelectedFile(input.files[0]);
      setErrorMsg('');
      setParseResult(null);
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
      <div class="flex flex-col gap-5">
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

              <div class="max-h-[380px] overflow-y-auto flex flex-col gap-3 pr-1">
                <For each={pr().questions}>
                  {(q) => (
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
                        <MarkdownViewer content={q.pertanyaanMarkdown} />
                      </div>

                      <Show when={q.opsi && q.opsi.length > 0}>
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-2 mt-1">
                          <For each={q.opsi}>
                            {(o) => (
                              <div
                                class={`p-2 rounded-lg border text-caption flex items-start gap-2 ${
                                  o.isCorrect
                                    ? 'border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-300 font-medium'
                                    : 'border-secondary-200 dark:border-secondary-800'
                                }`}
                              >
                                <span class="font-bold">{o.label}.</span>
                                <div class="flex-1">
                                  <MarkdownViewer content={o.teksMarkdown} />
                                </div>
                                <Show when={o.scoreWeight > 0 && q.tipeSoal === 'WEIGHTED_CHOICE'}>
                                  <span class="text-[11px] px-1.5 py-0.5 rounded bg-action/10 text-action">
                                    +{o.scoreWeight}
                                  </span>
                                </Show>
                              </div>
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
      </div>
    </Modal>
  );
}
