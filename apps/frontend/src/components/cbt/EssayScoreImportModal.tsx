import { createSignal, For, Show } from 'solid-js';
import * as XLSX from 'xlsx';
import { detectDelimiter, parseCsv } from '../../utils/csv';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { Tabs } from '../ui/Tabs';

export type EssayImportMode = 'PER_SOAL' | 'SKOR_AKHIR';

export interface EssayImportRow {
  nomorPeserta: string;
  nomorSoal?: number;
  score: number;
  feedback?: string;
}

interface EssayScoreImportModalProps {
  show: boolean;
  onClose: () => void;
  perNumberTemplateRows: string[][];
  finalScoreTemplateRows: string[][];
  onImport: (
    mode: EssayImportMode,
    rows: EssayImportRow[],
  ) => Promise<{ successCount: number; errors: { line: number; error: string }[] }>;
  onSuccess: () => void;
}

const HEADER_HINTS = ['nim', 'nomor peserta', 'peserta', 'soal', 'skor', 'score', 'nilai', 'feedback', 'catatan'];

function parseNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const cleaned = String(value).replace(',', '.').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function looksLikeHeader(row: string[]): boolean {
  const joined = row.join(' ').toLowerCase();
  return HEADER_HINTS.some((hint) => joined.includes(hint));
}

export function EssayScoreImportModal(props: EssayScoreImportModalProps) {
  const [mode, setMode] = createSignal<EssayImportMode>('PER_SOAL');
  const [activeTab, setActiveTab] = createSignal<'upload' | 'paste'>('upload');
  const [pasteContent, setPasteContent] = createSignal('');
  const [customDelimiter, setCustomDelimiter] = createSignal('auto');
  const [detectedDelimiterName, setDetectedDelimiterName] = createSignal('');
  const [parsedRows, setParsedRows] = createSignal<string[][]>([]);
  const [errorMsg, setErrorMsg] = createSignal('');
  const [successMsg, setSuccessMsg] = createSignal('');
  const [loading, setLoading] = createSignal(false);
  const [importReport, setImportReport] = createSignal<{
    successCount: number;
    errors: { line: number; error: string }[];
  } | null>(null);

  const templateRows = () => (mode() === 'PER_SOAL' ? props.perNumberTemplateRows : props.finalScoreTemplateRows);

  const resetFeedback = () => {
    setErrorMsg('');
    setSuccessMsg('');
    setImportReport(null);
  };

  const parseText = (text: string, manualDelim: string): string[][] => {
    const delim = manualDelim === 'auto' ? undefined : manualDelim;
    const detected = detectDelimiter(text);
    if (detected === ';') setDetectedDelimiterName('Titik Koma (;)');
    else if (detected === '\t') setDetectedDelimiterName('Tab');
    else setDetectedDelimiterName('Koma (,)');
    return parseCsv(text, delim);
  };

  const handleFileChange = async (e: Event) => {
    const target = e.target as HTMLInputElement;
    const selectedFile = target.files?.[0];
    resetFeedback();
    if (!selectedFile) {
      setParsedRows([]);
      return;
    }

    const fileName = selectedFile.name.toLowerCase();
    if (fileName.endsWith('.xlsx') || fileName.endsWith('.xls')) {
      try {
        const buffer = await selectedFile.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        if (!sheetName) {
          setErrorMsg('File Excel tidak memiliki lembar kerja (sheet).');
          return;
        }
        const rows = XLSX.utils.sheet_to_json<string[]>(workbook.Sheets[sheetName], {
          header: 1,
          raw: false,
          defval: '',
        });
        setDetectedDelimiterName('Excel Spreadsheet');
        setParsedRows(rows.filter((row) => row.some((cell) => String(cell).trim() !== '')));
      } catch (err: unknown) {
        setErrorMsg(`Gagal membaca file Excel: ${err instanceof Error ? err.message : String(err)}`);
      }
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = String(event.target?.result ?? '');
      setParsedRows(parseText(text, customDelimiter()));
    };
    reader.readAsText(selectedFile);
  };

  const handlePasteChange = (text: string) => {
    setPasteContent(text);
    resetFeedback();
    if (!text.trim()) {
      setParsedRows([]);
      setDetectedDelimiterName('');
      return;
    }
    setParsedRows(parseText(text, customDelimiter()));
  };

  const downloadTemplate = (format: 'xlsx' | 'csv') => {
    const rows = templateRows();
    const fileName = `template_impor_skor_esai_${mode() === 'PER_SOAL' ? 'per_soal' : 'skor_akhir'}`;
    if (format === 'xlsx') {
      const ws = XLSX.utils.aoa_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Template');
      XLSX.writeFile(wb, `${fileName}.xlsx`);
      return;
    }

    const csv = rows
      .map((row) =>
        row
          .map((cell) =>
            cell.includes(',') || cell.includes(';') || cell.includes('\n') ? `"${cell.replace(/"/g, '""')}"` : cell,
          )
          .join(','),
      )
      .join('\r\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${fileName}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const buildRows = (): { rows: EssayImportRow[]; errors: { line: number; error: string }[] } => {
    const raw = parsedRows();
    const errors: { line: number; error: string }[] = [];
    const rows: EssayImportRow[] = [];
    if (raw.length === 0) return { rows, errors };

    const hasHeader = looksLikeHeader(raw[0]);
    const dataRows = hasHeader ? raw.slice(1) : raw;

    dataRows.forEach((row, index) => {
      const line = index + (hasHeader ? 2 : 1);
      const nomorPeserta = String(row[0] ?? '').trim();
      if (!nomorPeserta) {
        errors.push({ line, error: 'NIM / Nomor Peserta kosong.' });
        return;
      }

      if (mode() === 'PER_SOAL') {
        const nomorSoal = parseNumber(row[1]);
        const score = parseNumber(row[2]);
        if (nomorSoal === null) {
          errors.push({ line, error: 'Nomor soal tidak valid.' });
          return;
        }
        if (score === null) {
          errors.push({ line, error: 'Skor tidak valid.' });
          return;
        }
        rows.push({
          nomorPeserta,
          nomorSoal,
          score,
          feedback: String(row[3] ?? '').trim() || undefined,
        });
        return;
      }

      const score = parseNumber(row[1]);
      if (score === null) {
        errors.push({ line, error: 'Skor akhir tidak valid.' });
        return;
      }
      rows.push({ nomorPeserta, score, feedback: String(row[2] ?? '').trim() || undefined });
    });

    return { rows, errors };
  };

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    if (parsedRows().length === 0) {
      setErrorMsg(activeTab() === 'upload' ? 'Silakan pilih file terlebih dahulu.' : 'Silakan tempel data dahulu.');
      return;
    }

    const { rows, errors: parseErrors } = buildRows();
    if (rows.length === 0) {
      setImportReport({ successCount: 0, errors: parseErrors });
      setErrorMsg('Tidak ada baris valid untuk diimpor. Periksa format kolom.');
      return;
    }

    setLoading(true);
    resetFeedback();

    try {
      const result = await props.onImport(mode(), rows);
      const errors = [...parseErrors, ...result.errors];
      setImportReport({ successCount: result.successCount, errors });

      if (errors.length > 0) {
        if (result.successCount > 0) {
          setSuccessMsg(`Berhasil mengimpor ${result.successCount} baris skor (dengan beberapa catatan).`);
          props.onSuccess();
        } else {
          setErrorMsg('Gagal mengimpor skor. Periksa detail error di bawah.');
        }
      } else {
        setSuccessMsg(`Berhasil mengimpor seluruh skor (${result.successCount} baris).`);
        setTimeout(() => {
          props.onSuccess();
          props.onClose();
        }, 1200);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan sistem.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal show={props.show} onClose={props.onClose} title="Impor Skor Esai" maxWidth="lg">
      <div class="flex flex-col gap-4">
        <div class="flex flex-col sm:flex-row justify-between sm:items-center gap-3 bg-action-50/70 dark:bg-secondary-800/50 p-3 rounded-xl border border-action-100 dark:border-secondary-800">
          <div>
            <p class="text-xs font-semibold text-secondary-800 dark:text-white">Unduh Template Standar:</p>
            <p class="text-fine text-secondary-500 dark:text-secondary-400">
              Gunakan Excel (.xlsx) agar pemisah desimal tidak bermasalah.
            </p>
          </div>
          <div class="flex items-center gap-2">
            <Button variant="primary" size="sm" onClick={() => downloadTemplate('xlsx')}>
              Excel (.xlsx)
            </Button>
            <Button variant="secondary" size="sm" onClick={() => downloadTemplate('csv')}>
              CSV (.csv)
            </Button>
          </div>
        </div>

        {/* Mode impor */}
        <div class="flex flex-col gap-1.5">
          <span class="text-xs font-semibold text-secondary-700 dark:text-secondary-200">Mode Impor</span>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              aria-pressed={mode() === 'PER_SOAL'}
              onClick={() => {
                setMode('PER_SOAL');
                resetFeedback();
                setParsedRows([]);
              }}
              class={`text-left p-3 rounded-xl border transition-all active:scale-[0.99] ${
                mode() === 'PER_SOAL'
                  ? 'border-action bg-action-50/60 dark:bg-action/10'
                  : 'border-secondary-200 hover:border-action/50 dark:border-secondary-700'
              }`}
            >
              <span class="block text-xs font-bold text-secondary-800 dark:text-secondary-100">Per Nomor Soal</span>
              <span class="block text-fine text-secondary-500 dark:text-secondary-400 mt-0.5">
                Kolom: NIM, No. Soal, Skor, Feedback (opsional)
              </span>
            </button>
            <button
              type="button"
              aria-pressed={mode() === 'SKOR_AKHIR'}
              onClick={() => {
                setMode('SKOR_AKHIR');
                resetFeedback();
                setParsedRows([]);
              }}
              class={`text-left p-3 rounded-xl border transition-all active:scale-[0.99] ${
                mode() === 'SKOR_AKHIR'
                  ? 'border-action bg-action-50/60 dark:bg-action/10'
                  : 'border-secondary-200 hover:border-action/50 dark:border-secondary-700'
              }`}
            >
              <span class="block text-xs font-bold text-secondary-800 dark:text-secondary-100">Skor Akhir Saja</span>
              <span class="block text-fine text-secondary-500 dark:text-secondary-400 mt-0.5">
                Kolom: NIM, Total Skor Esai, Feedback (opsional). Skor dibagi proporsional ke tiap butir.
              </span>
            </button>
          </div>
        </div>

        <div class="p-3 bg-secondary-50 dark:bg-secondary-800/50 border border-secondary-200 dark:border-secondary-800 rounded-lg text-xs text-secondary-600 dark:text-secondary-300 leading-relaxed">
          <Show
            when={mode() === 'PER_SOAL'}
            fallback={
              <>
                Mode <strong>Skor Akhir</strong> mendistribusikan total skor esai peserta ke setiap butir esai/isian
                singkat secara proporsional menurut bobot maksimal butir. Total skor tidak boleh melebihi jumlah bobot
                esai peserta.
              </>
            }
          >
            Nomor soal mengikuti urutan paket soal (nomor yang tercetak pada naskah), bukan urutan tampilan peserta yang
            mungkin diacak.
          </Show>
        </div>

        <Tabs
          size="sm"
          active={activeTab()}
          onChange={setActiveTab}
          tabs={[
            { key: 'upload', label: 'Unggah File (.xlsx / .csv)' },
            { key: 'paste', label: 'Tempel dari Spreadsheet' },
          ]}
        />

        <form onSubmit={handleSubmit} class="flex flex-col gap-4">
          <Show when={activeTab() === 'upload'}>
            <div class="flex flex-col gap-2">
              <label class="text-xs font-semibold text-secondary-700 dark:text-secondary-200">
                Pilih File Excel (.xlsx, .xls) atau CSV (.csv)
              </label>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileChange}
                class="w-full text-xs text-secondary-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-xs file:font-semibold file:bg-action-50 file:text-action hover:file:bg-action-100 dark:file:bg-secondary-800 dark:file:text-white"
              />
            </div>
          </Show>

          <Show when={activeTab() === 'paste'}>
            <div class="flex flex-col gap-2">
              <label class="text-xs font-semibold text-secondary-700 dark:text-secondary-200">
                Tempel Baris Data dari Excel / Google Sheets:
              </label>
              <textarea
                value={pasteContent()}
                onInput={(e) => handlePasteChange(e.currentTarget.value)}
                rows={6}
                placeholder={
                  mode() === 'PER_SOAL'
                    ? 'Contoh (dengan header):\nNIM\tNo. Soal\tSkor\tFeedback\n2024001\t3\t18.5\tPenjelasan lengkap'
                    : 'Contoh (dengan header):\nNIM\tSkor Akhir\tFeedback\n2024001\t22.5\tSecara umum baik'
                }
                class="w-full font-mono text-xs border border-secondary-300 dark:border-secondary-700 rounded-xl p-2.5 bg-white dark:bg-secondary-900 text-secondary-800 dark:text-secondary-200 placeholder:text-secondary-400 focus:ring-1 focus:ring-action focus:outline-none"
              />
            </div>
          </Show>

          <div class="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-secondary-50 dark:bg-secondary-800/40 border border-secondary-200 dark:border-secondary-800 rounded-xl text-xs">
            <div class="flex items-center gap-2">
              <span class="text-secondary-500 font-medium">Format Terdeteksi:</span>
              <span class="px-2 py-0.5 rounded-full text-fine font-bold bg-action-50 text-action border border-action-100 dark:bg-action/20 dark:text-action-ondark dark:border-action/30">
                {detectedDelimiterName() || 'Otomatis'}
              </span>
            </div>
            <select
              value={customDelimiter()}
              onChange={(e) => {
                setCustomDelimiter(e.currentTarget.value);
                if (activeTab() === 'paste' && pasteContent()) {
                  setParsedRows(parseText(pasteContent(), e.currentTarget.value));
                }
              }}
              class="text-fine border border-secondary-300 dark:border-secondary-700 rounded-md py-1 px-2 bg-white dark:bg-secondary-900 text-secondary-800 dark:text-secondary-200"
            >
              <option value="auto">Auto-Detect</option>
              <option value=",">Koma (,)</option>
              <option value=";">Titik Koma (;)</option>
              <option value="&#9;">Tab (\t)</option>
            </select>
          </div>

          <Show when={parsedRows().length > 0}>
            <div class="flex flex-col gap-1.5">
              <span class="text-fine font-semibold text-secondary-500">
                Preview ({parsedRows().length} baris terdeteksi):
              </span>
              <div class="max-h-40 overflow-auto border border-secondary-200 dark:border-secondary-800 rounded-xl">
                <table class="min-w-full divide-y divide-secondary-200 dark:divide-secondary-800 text-left text-xs bg-white dark:bg-secondary-900">
                  <thead class="bg-secondary-50 dark:bg-secondary-800 text-secondary-600 dark:text-secondary-400 font-bold sticky top-0">
                    <tr>
                      <For each={parsedRows()[0]}>{(head) => <th class="px-3 py-2 whitespace-nowrap">{head}</th>}</For>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-secondary-100 dark:divide-secondary-800">
                    <For each={parsedRows().slice(1, 6)}>
                      {(row) => (
                        <tr>
                          <For each={row}>
                            {(cell) => (
                              <td class="px-3 py-1.5 whitespace-nowrap text-secondary-700 dark:text-secondary-200">
                                {cell}
                              </td>
                            )}
                          </For>
                        </tr>
                      )}
                    </For>
                  </tbody>
                </table>
              </div>
            </div>
          </Show>

          <Show when={errorMsg()}>
            <div class="p-3 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800">
              {errorMsg()}
            </div>
          </Show>

          <Show when={successMsg()}>
            <div class="p-3 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800">
              {successMsg()}
            </div>
          </Show>

          <Show when={importReport() && importReport()!.errors.length > 0}>
            <div class="max-h-40 overflow-auto rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200 space-y-1">
              <p class="font-bold">{importReport()!.errors.length} baris bermasalah:</p>
              <For each={importReport()!.errors.slice(0, 100)}>
                {(err) => (
                  <div class="font-mono text-[11px]">
                    Baris {err.line}: {err.error}
                  </div>
                )}
              </For>
            </div>
          </Show>

          <div class="flex items-center justify-end gap-2 pt-2 border-t border-secondary-200 dark:border-secondary-800">
            <Button type="button" variant="secondary" class="rounded-full" onClick={props.onClose}>
              Batal
            </Button>
            <Button type="submit" variant="primary" class="rounded-full" disabled={loading()}>
              {loading() ? 'Mengimpor...' : 'Impor Skor'}
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
