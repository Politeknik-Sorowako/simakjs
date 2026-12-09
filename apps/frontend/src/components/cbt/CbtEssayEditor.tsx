import { createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { API_URL, getAbsoluteStorageUrl } from '../../utils/api';
import { MarkdownViewer } from '../ui/MarkdownViewer';
import { CbtDialogModal, createCbtDialog } from './CbtDialogModal';
import { type CbtEssayCameraAttachment, CbtEssayCameraCapture } from './CbtEssayCameraCapture';

export interface CbtEssayEditorProps {
  attemptId: number;
  questionId: number;
  value: string;
  onSaveToServer: (text: string) => Promise<void>;
  onContentChange?: (text: string) => void;
  placeholder?: string;
  disabled?: boolean;
  sessionToken?: string;
  deviceFingerprint?: string;
  attachments?: CbtEssayCameraAttachment[];
  onAttachmentsChange?: (attachments: CbtEssayCameraAttachment[]) => void;
}

type SaveState = 'SAVED_SERVER' | 'SAVING_LOCAL' | 'SYNCING_SERVER' | 'OFFLINE_LOCAL';

const TOOLBAR_BTN =
  'px-2.5 py-1.5 rounded-lg text-caption font-semibold text-secondary-700 dark:text-secondary-200 hover:bg-secondary-200/70 dark:hover:bg-secondary-700/80 active:scale-95 transition-all disabled:opacity-40 flex items-center gap-1.5 shrink-0 whitespace-nowrap';

export function CbtEssayEditor(props: CbtEssayEditorProps) {
  const cbtDialog = createCbtDialog();
  const [content, setContent] = createSignal(props.value || '');
  const [viewMode, setViewMode] = createSignal<'write' | 'preview' | 'split'>('write');
  const [saveStatus, setSaveStatus] = createSignal<SaveState>('SAVED_SERVER');
  const [lastSavedTime, setLastSavedTime] = createSignal<string>('');
  const [isUploading, setIsUploading] = createSignal(false);
  const [showEquationModal, setShowEquationModal] = createSignal(false);
  const [isFullscreen, setIsFullscreen] = createSignal(false);

  let textareaRef: HTMLTextAreaElement | undefined;
  let fileInputRef: HTMLInputElement | undefined;
  let imageInputRef: HTMLInputElement | undefined;
  let debounceTimer: number | undefined;
  let lastSavedServerText = props.value || '';

  const storageKey = () => `cbt_essay_draft_${props.attemptId}_${props.questionId}`;

  // Inisialisasi draft lokal jika ada
  onMount(() => {
    const key = storageKey();
    const localDraft = sessionStorage.getItem(key);
    if (localDraft !== null && localDraft !== props.value) {
      setContent(localDraft);
      setSaveStatus('OFFLINE_LOCAL');
    } else {
      setContent(props.value || '');
      setSaveStatus('SAVED_SERVER');
      // Draf sisa yang isinya sama dengan nilai server sudah tidak diperlukan.
      if (localDraft !== null) sessionStorage.removeItem(key);
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen()) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    onCleanup(() => {
      window.removeEventListener('keydown', handleKeyDown);
    });
  });

  // Pembersihan timer saat unmount
  onCleanup(() => {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      flushSaveToServer(content());
    }
  });

  const flushSaveToServer = async (text: string) => {
    // Dirty check: hindari pemborosan bandwidth & CPU server bila jawaban tidak berubah
    if (text.trim() === lastSavedServerText.trim() && saveStatus() === 'SAVED_SERVER') {
      return;
    }

    try {
      setSaveStatus('SYNCING_SERVER');
      await props.onSaveToServer(text);
      lastSavedServerText = text;
      setSaveStatus('SAVED_SERVER');
      // Draf lokal tidak diperlukan lagi setelah tersimpan di server; sisa draf
      // basi inilah yang dulu membuat jawaban kosong terisi kembali saat remount.
      sessionStorage.removeItem(storageKey());
      const now = new Date();
      setLastSavedTime(
        `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`,
      );
    } catch {
      setSaveStatus('OFFLINE_LOCAL');
    }
  };

  const handleInput = (newText: string) => {
    setContent(newText);
    setSaveStatus('SAVING_LOCAL');
    props.onContentChange?.(newText);

    // 1. Simpan instan ke memori lokal browser (0ms latency, zero load ke database/server)
    try {
      sessionStorage.setItem(storageKey(), newText);
    } catch {
      // Storage quota guard
    }

    // 2. Debounce pintar berdurasi 4.5 detik + random jitter (0-800ms) agar ribuan peserta tidak request serentak
    if (debounceTimer) clearTimeout(debounceTimer);
    const jitter = Math.floor(Math.random() * 800);
    debounceTimer = window.setTimeout(() => {
      flushSaveToServer(newText);
    }, 4500 + jitter);
  };

  const insertText = (before: string, after = '', fallback = 'teks') => {
    const el = textareaRef;
    if (!el) return;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    const val = content();
    const selected = val.slice(start, end) || fallback;
    const next = val.slice(0, start) + before + selected + after + val.slice(end);
    handleInput(next);
    queueMicrotask(() => {
      el.focus();
      const pos = start + before.length + selected.length + after.length;
      el.setSelectionRange(pos, pos);
    });
  };

  // Mencegah deteksi pelanggaran saat membuka pemilih file native OS
  const triggerFilePicker = (isImage: boolean) => {
    window.dispatchEvent(new CustomEvent('cbt:file-picker-start'));
    if (isImage) {
      imageInputRef?.click();
    } else {
      fileInputRef?.click();
    }
  };

  // Upload attachment file atau image
  const uploadFile = async (file: File, isImage: boolean) => {
    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('attemptId', String(props.attemptId));
      formData.append('questionId', String(props.questionId));

      const res = await fetch(`${API_URL}/cbt/portal/upload`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          ...(props.sessionToken ? { 'x-cbt-session-token': props.sessionToken } : {}),
          ...(props.deviceFingerprint ? { 'x-cbt-device-id': props.deviceFingerprint } : {}),
        },
        body: formData,
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal mengunggah berkas.');

      const fileUrl = json.fileUrl;
      if (isImage || json.isImage) {
        insertText(`\n![${json.fileName}](${fileUrl})\n`, '');
      } else {
        insertText(`\n[📎 Unduh Lampiran: ${json.fileName}](${fileUrl})\n`, '');
      }
    } catch (e: unknown) {
      cbtDialog.alert({
        title: 'Gagal Mengunggah Berkas',
        message: e instanceof Error ? e.message : 'Gagal mengunggah berkas.',
        variant: 'danger',
      });
    } finally {
      setIsUploading(false);
      window.dispatchEvent(new CustomEvent('cbt:file-picker-end'));
    }
  };

  const handleCameraUploaded = async (attachment: CbtEssayCameraAttachment) => {
    const next = [...(props.attachments || []), attachment];
    props.onAttachmentsChange?.(next);
    insertText(`\n![${attachment.fileName}](${attachment.url})\n`, '');
    await flushSaveToServer(content());
  };

  const handleRemoveAttachment = async (attachmentId: string) => {
    if (props.disabled) return;
    try {
      const res = await fetch(`${API_URL}/cbt/portal/session/attachments/${attachmentId}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(props.sessionToken ? { 'x-cbt-session-token': props.sessionToken } : {}),
          ...(props.deviceFingerprint ? { 'x-cbt-device-id': props.deviceFingerprint } : {}),
        },
        body: JSON.stringify({
          attemptId: props.attemptId,
          sessionToken: props.sessionToken,
          deviceFingerprint: props.deviceFingerprint,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal menghapus lampiran.');
      props.onAttachmentsChange?.((props.attachments || []).filter((item) => item.id !== attachmentId));
    } catch (e: unknown) {
      cbtDialog.alert({
        title: 'Gagal Menghapus Lampiran',
        message: e instanceof Error ? e.message : 'Gagal menghapus lampiran.',
        variant: 'danger',
      });
    }
  };

  // Paste image listener dari clipboard
  const handlePaste = (e: ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;

    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf('image') !== -1) {
        const file = items[i].getAsFile();
        if (file) {
          e.preventDefault();
          uploadFile(file, true);
          break;
        }
      }
    }
  };

  return (
    <div
      class={`w-full flex flex-col bg-white dark:bg-secondary-900 overflow-hidden shadow-sm transition-all ${
        isFullscreen()
          ? 'fixed inset-0 z-50 w-screen h-screen rounded-none p-3 sm:p-5 flex flex-col justify-between'
          : 'rounded-2xl border border-secondary-300 dark:border-secondary-700 focus-within:ring-2 focus-within:ring-action/20 focus-within:border-action'
      }`}
    >
      {/* Header Khusus Saat Mode Layar Penuh (Fullscreen) */}
      <Show when={isFullscreen()}>
        <div class="px-3 py-2 bg-action/10 dark:bg-action/20 border-b border-action/20 flex items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span class="text-caption font-bold text-action flex items-center gap-1.5">
              <span>✏️</span> Lembar Jawaban Esai — Mode Layar Penuh (Fokus Menulis)
            </span>
          </div>
          <button
            type="button"
            class="px-3 py-1 rounded-full bg-white dark:bg-secondary-800 text-caption font-bold text-secondary-800 dark:text-secondary-100 hover:bg-secondary-100 dark:hover:bg-secondary-700 border border-secondary-300 dark:border-secondary-600 shadow-xs flex items-center gap-1.5 active:scale-95 transition"
            onClick={() => setIsFullscreen(false)}
            title="Keluar dari mode layar penuh (Esc)"
          >
            <span>✕</span> Perkecil / Selesai
          </button>
        </div>
      </Show>

      {/* 1. Toolbar Atas (Responsif Mobile dengan Horizontal Scroll) */}
      <div class="px-3 py-2 bg-secondary-50 dark:bg-secondary-800/80 border-b border-secondary-200 dark:border-secondary-700/80 flex flex-wrap items-center justify-between gap-2">
        {/* Tombol Format Markdown (Dapat di-scroll halus di layar HP) */}
        <div class="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5 max-w-full">
          <button
            type="button"
            class={TOOLBAR_BTN}
            title="Tebal (Bold)"
            disabled={props.disabled}
            onClick={() => insertText('**', '**', 'teks tebal')}
          >
            <strong>B</strong>
          </button>
          <button
            type="button"
            class={TOOLBAR_BTN}
            title="Miring (Italic)"
            disabled={props.disabled}
            onClick={() => insertText('*', '*', 'teks miring')}
          >
            <em>I</em>
          </button>
          <button
            type="button"
            class={TOOLBAR_BTN}
            title="Judul Bab (Heading)"
            disabled={props.disabled}
            onClick={() => insertText('\n### ', '\n', 'Judul Bagian')}
          >
            H
          </button>
          <button
            type="button"
            class={TOOLBAR_BTN}
            title="Kutipan (Quote)"
            disabled={props.disabled}
            onClick={() => insertText('\n> ', '\n', 'Catatan penting')}
          >
            ”
          </button>
          <button
            type="button"
            class={TOOLBAR_BTN}
            title="Daftar Poin (List)"
            disabled={props.disabled}
            onClick={() => insertText('\n- ', '\n', 'Poin jawaban')}
          >
            • List
          </button>
          <button
            type="button"
            class={TOOLBAR_BTN}
            title="Daftar Angka (Numbered List)"
            disabled={props.disabled}
            onClick={() => insertText('\n1. ', '\n', 'Langkah pertama')}
          >
            1. List
          </button>
          <button
            type="button"
            class={TOOLBAR_BTN}
            title="Tabel Sederhana"
            disabled={props.disabled}
            onClick={() => insertText('\n| Kolom 1 | Kolom 2 |\n| :--- | :--- |\n| Data A | Data B |\n', '')}
          >
            ⊞ Tabel
          </button>

          <div class="w-px h-5 bg-secondary-300 dark:bg-secondary-700 mx-1 shrink-0" />

          {/* Notasi Equation / Rumus Matematika */}
          <button
            type="button"
            class={`${TOOLBAR_BTN} text-action bg-action/10 hover:bg-action/20`}
            title="Sisipkan Rumus Matematika / Fisika (KaTeX Equation)"
            disabled={props.disabled}
            onClick={() => setShowEquationModal(true)}
          >
            <span>∑ Rumus</span>
          </button>

          {/* Ambil Foto dengan Kamera (HP/Webcam/Scanner) */}
          <CbtEssayCameraCapture
            attemptId={props.attemptId}
            questionId={props.questionId}
            sessionToken={props.sessionToken}
            deviceFingerprint={props.deviceFingerprint}
            disabled={props.disabled || isUploading()}
            onUploaded={handleCameraUploaded}
          />

          {/* Upload Gambar (Dengan Bypass Cheat Detection) */}
          <button
            type="button"
            class={TOOLBAR_BTN}
            title="Unggah Gambar / Diagram Jawaban"
            disabled={props.disabled || isUploading()}
            onClick={() => triggerFilePicker(true)}
          >
            <span>🖼️ Gambar</span>
          </button>
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            class="hidden"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              if (file) uploadFile(file, true);
              e.currentTarget.value = '';
            }}
            onCancel={() => {
              window.dispatchEvent(new CustomEvent('cbt:file-picker-end'));
            }}
          />

          {/* Lampirkan File (Dengan Bypass Cheat Detection) */}
          <button
            type="button"
            class={TOOLBAR_BTN}
            title="Lampirkan Dokumen Pendukung (PDF, DOCX, ZIP)"
            disabled={props.disabled || isUploading()}
            onClick={() => triggerFilePicker(false)}
          >
            <span>📎 Lampiran</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.xlsx,.pptx,.zip,.txt"
            class="hidden"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              if (file) uploadFile(file, false);
              e.currentTarget.value = '';
            }}
            onCancel={() => {
              window.dispatchEvent(new CustomEvent('cbt:file-picker-end'));
            }}
          />

          <div class="w-px h-5 bg-secondary-300 dark:bg-secondary-700 mx-1 shrink-0" />

          {/* Tombol Fullscreen / Perbesar */}
          <button
            type="button"
            class={`${TOOLBAR_BTN} ${isFullscreen() ? 'bg-action/20 text-action font-bold' : ''}`}
            title={isFullscreen() ? 'Perkecil Layar Editor (Esc)' : 'Tampilkan Editor Layar Penuh'}
            onClick={() => setIsFullscreen(!isFullscreen())}
          >
            <span>{isFullscreen() ? '✕ Perkecil' : '⛶ Layar Penuh'}</span>
          </button>
        </div>

        {/* Mode Tampilan & Status Autosave */}
        <div class="flex items-center gap-2 flex-wrap">
          {/* Status Penyimpanan */}
          <div class="text-[11px] font-medium flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-secondary-100 dark:bg-secondary-700/60 border border-secondary-200 dark:border-secondary-600">
            <Show when={saveStatus() === 'SAVED_SERVER'}>
              <span class="w-2 h-2 rounded-full bg-emerald-500" />
              <span class="text-emerald-700 dark:text-emerald-400">
                Tersimpan di Cloud {lastSavedTime() ? `(${lastSavedTime()})` : ''}
              </span>
            </Show>
            <Show when={saveStatus() === 'SAVING_LOCAL'}>
              <span class="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
              <span class="text-amber-700 dark:text-amber-400">Menyimpan lokal...</span>
            </Show>
            <Show when={saveStatus() === 'SYNCING_SERVER'}>
              <span class="w-2 h-2 rounded-full bg-blue-500 animate-ping" />
              <span class="text-blue-700 dark:text-blue-400">Sinkronisasi Cloud...</span>
            </Show>
            <Show when={saveStatus() === 'OFFLINE_LOCAL'}>
              <span class="w-2 h-2 rounded-full bg-orange-500" />
              <span class="text-orange-700 dark:text-orange-400">Tersimpan lokal (Offline)</span>
            </Show>
          </div>

          {/* Segmented View Mode */}
          <div class="inline-flex rounded-lg bg-secondary-200/80 dark:bg-secondary-700 p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              class={`px-2.5 py-1 rounded-md transition ${
                viewMode() === 'write'
                  ? 'bg-white dark:bg-secondary-900 text-secondary-900 dark:text-secondary-100 shadow-sm'
                  : 'text-secondary-600 dark:text-secondary-400 hover:text-secondary-900'
              }`}
              onClick={() => setViewMode('write')}
            >
              ✍️ Tulis
            </button>
            <button
              type="button"
              class={`px-2.5 py-1 rounded-md transition ${
                viewMode() === 'preview'
                  ? 'bg-white dark:bg-secondary-900 text-secondary-900 dark:text-secondary-100 shadow-sm'
                  : 'text-secondary-600 dark:text-secondary-400 hover:text-secondary-900'
              }`}
              onClick={() => setViewMode('preview')}
            >
              👁️ Pratinjau
            </button>
            <button
              type="button"
              class={`hidden sm:inline-block px-2.5 py-1 rounded-md transition ${
                viewMode() === 'split'
                  ? 'bg-white dark:bg-secondary-900 text-secondary-900 dark:text-secondary-100 shadow-sm'
                  : 'text-secondary-600 dark:text-secondary-400 hover:text-secondary-900'
              }`}
              onClick={() => setViewMode('split')}
            >
              ◫ Split
            </button>
          </div>
        </div>
      </div>

      {/* 2. Area Editor & Preview */}
      <div class={`relative ${isFullscreen() ? 'flex-1 overflow-hidden' : 'min-h-[220px]'}`}>
        {/* Uploading Indicator Overlay */}
        <Show when={isUploading()}>
          <div class="absolute inset-0 z-20 bg-white/70 dark:bg-secondary-900/70 backdrop-blur-xs flex items-center justify-center gap-2 text-caption font-semibold text-action">
            <span class="w-4 h-4 border-2 border-action border-t-transparent rounded-full animate-spin" />
            Mengunggah berkas lampiran...
          </div>
        </Show>

        <div
          class={`h-full grid ${
            viewMode() === 'split'
              ? 'grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-secondary-200 dark:divide-secondary-700'
              : 'grid-cols-1'
          }`}
        >
          {/* Sisi Editor Input */}
          <Show when={viewMode() === 'write' || viewMode() === 'split'}>
            <div class={`p-3 ${isFullscreen() ? 'h-full flex flex-col' : ''}`}>
              <textarea
                ref={textareaRef}
                value={content()}
                onInput={(e) => handleInput(e.currentTarget.value)}
                onBlur={() => flushSaveToServer(content())}
                onPaste={handlePaste}
                disabled={props.disabled}
                spellcheck={false}
                autocorrect="off"
                autocapitalize="off"
                autocomplete="off"
                placeholder={
                  props.placeholder ||
                  'Tulis uraian jawaban Anda di sini. Anda dapat memformat teks (tebal, miring, list), menyisipkan rumus ($E=mc^2$), serta menempelkan screenshot gambar (Ctrl+V)...'
                }
                rows={isFullscreen() ? 20 : viewMode() === 'split' ? 12 : 8}
                class="w-full h-full p-2 bg-transparent text-body text-secondary-900 dark:text-secondary-100 placeholder:text-secondary-400 focus:outline-none resize-y font-sans leading-relaxed"
              />
            </div>
          </Show>

          {/* Sisi Pratinjau (Preview Live KaTeX & Markdown) */}
          <Show when={viewMode() === 'preview' || viewMode() === 'split'}>
            <div
              class={`p-4 bg-secondary-50/40 dark:bg-secondary-950/40 overflow-y-auto ${
                isFullscreen() ? 'h-full max-h-[calc(100vh-140px)]' : 'max-h-[480px]'
              }`}
            >
              <Show
                when={content().trim().length > 0}
                fallback={
                  <div class="text-caption text-secondary-400 italic py-8 text-center">
                    Pratinjau jawaban Markdown & rumus matematika akan muncul di sini...
                  </div>
                }
              >
                <div class="text-caption font-semibold text-secondary-500 uppercase tracking-wider mb-2">
                  Pratinjau Hasil Jawaban:
                </div>
                <MarkdownViewer content={content()} class="text-body" imagePreset="question" />
              </Show>
            </div>
          </Show>
        </div>
      </div>

      {/* Strip Lampiran Foto Jawaban */}
      <Show when={(props.attachments || []).length > 0}>
        <div class="px-3 py-2 bg-secondary-50 dark:bg-secondary-800/60 border-t border-secondary-200 dark:border-secondary-700 flex items-center gap-2 overflow-x-auto no-scrollbar">
          <span class="text-[11px] font-bold text-secondary-500 dark:text-secondary-400 shrink-0">
            📷 Foto Jawaban ({props.attachments?.length}/3)
          </span>
          <For each={props.attachments || []}>
            {(attachment) => (
              <div class="relative shrink-0 group">
                <a
                  href={getAbsoluteStorageUrl(attachment.url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="block w-16 h-16 rounded-lg overflow-hidden border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900"
                  title={attachment.fileName}
                >
                  <Show
                    when={attachment.mimeType.startsWith('image/')}
                    fallback={
                      <div class="w-full h-full flex items-center justify-center text-2xl text-secondary-500">📄</div>
                    }
                  >
                    <img
                      src={getAbsoluteStorageUrl(attachment.url)}
                      alt={attachment.fileName}
                      class="w-full h-full object-cover"
                      loading="lazy"
                    />
                  </Show>
                </a>
                <Show when={!props.disabled}>
                  <button
                    type="button"
                    onClick={() => void handleRemoveAttachment(attachment.id)}
                    class="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-600 text-white text-[10px] font-bold shadow-sm hover:bg-rose-700 active:scale-95 transition"
                    title="Hapus foto jawaban"
                  >
                    ✕
                  </button>
                </Show>
                <Show when={attachment.blurScore != null && attachment.blurScore < 100}>
                  <span
                    class="absolute bottom-0 left-0 right-0 bg-amber-500/90 text-white text-[9px] font-bold text-center py-0.5"
                    title="Foto terdeteksi kurang tajam. Pertimbangkan mengambil ulang."
                  >
                    Buram
                  </span>
                </Show>
              </div>
            )}
          </For>
        </div>
      </Show>

      {/* 3. Footer Bar: Hint & Manual Flush */}
      <div class="px-3.5 py-1.5 bg-secondary-50 dark:bg-secondary-800/50 border-t border-secondary-200/80 dark:border-secondary-700/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-secondary-500">
        <span>
          💡 Tips: Tekan <strong>Ctrl+V</strong> untuk menempelkan screenshot langsung, atau gunakan simbol{' '}
          <strong>$rumus$</strong> untuk persamaan.
        </span>
        <button
          type="button"
          class="font-semibold text-action hover:underline active:scale-95 transition"
          onClick={() => flushSaveToServer(content())}
        >
          💾 Simpan Sekarang
        </button>
      </div>

      {/* Modal Cepat Notasi Equation / KaTeX */}
      <Show when={showEquationModal()}>
        <div class="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div class="max-w-md w-full bg-white dark:bg-secondary-900 rounded-2xl p-5 border border-secondary-200 dark:border-secondary-700 shadow-xl space-y-4">
            <div class="flex items-center justify-between border-b border-secondary-100 dark:border-secondary-800 pb-2.5">
              <h3 class="text-subheadline font-bold text-secondary-900 dark:text-secondary-100 flex items-center gap-2">
                <span>∑</span> Pilihan Cepat Notasi Persamaan
              </h3>
              <button
                type="button"
                onClick={() => setShowEquationModal(false)}
                class="text-secondary-400 hover:text-secondary-600 font-bold"
              >
                ✕
              </button>
            </div>

            <p class="text-caption text-secondary-600 dark:text-secondary-400">
              Pilih templat rumus matematika atau fisika berikut untuk disisipkan ke dalam jawaban Anda:
            </p>

            <div class="grid grid-cols-2 gap-2 text-caption">
              <button
                type="button"
                class="p-2.5 rounded-xl border border-secondary-200 dark:border-secondary-700 hover:border-action hover:bg-action/5 text-left transition"
                onClick={() => {
                  insertText(' $x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$ ', '');
                  setShowEquationModal(false);
                }}
              >
                <div class="font-bold text-action">Rumus Kuadrat</div>
                <div class="text-[11px] text-secondary-500 font-mono mt-0.5">{'x = \\frac{-b \\pm...'}</div>
              </button>

              <button
                type="button"
                class="p-2.5 rounded-xl border border-secondary-200 dark:border-secondary-700 hover:border-action hover:bg-action/5 text-left transition"
                onClick={() => {
                  insertText(' $\\frac{a}{b}$ ', '');
                  setShowEquationModal(false);
                }}
              >
                <div class="font-bold text-action">Pecahan (Fraction)</div>
                <div class="text-[11px] text-secondary-500 font-mono mt-0.5">{'\\frac{a}{b}'}</div>
              </button>

              <button
                type="button"
                class="p-2.5 rounded-xl border border-secondary-200 dark:border-secondary-700 hover:border-action hover:bg-action/5 text-left transition"
                onClick={() => {
                  insertText(' $\\sqrt{x}$ ', '');
                  setShowEquationModal(false);
                }}
              >
                <div class="font-bold text-action">Akar (Square Root)</div>
                <div class="text-[11px] text-secondary-500 font-mono mt-0.5">{'\\sqrt{x}'}</div>
              </button>

              <button
                type="button"
                class="p-2.5 rounded-xl border border-secondary-200 dark:border-secondary-700 hover:border-action hover:bg-action/5 text-left transition"
                onClick={() => {
                  insertText(' $\\sum_{i=1}^{n} x_i$ ', '');
                  setShowEquationModal(false);
                }}
              >
                <div class="font-bold text-action">Sigma / Jumlah</div>
                <div class="text-[11px] text-secondary-500 font-mono mt-0.5">{'\\sum_{i=1}^{n}'}</div>
              </button>

              <button
                type="button"
                class="p-2.5 rounded-xl border border-secondary-200 dark:border-secondary-700 hover:border-action hover:bg-action/5 text-left transition"
                onClick={() => {
                  insertText(' $\\int_{a}^{b} f(x) \\,dx$ ', '');
                  setShowEquationModal(false);
                }}
              >
                <div class="font-bold text-action">Integral Tentu</div>
                <div class="text-[11px] text-secondary-500 font-mono mt-0.5">{'\\int_{a}^{b}'}</div>
              </button>

              <button
                type="button"
                class="p-2.5 rounded-xl border border-secondary-200 dark:border-secondary-700 hover:border-action hover:bg-action/5 text-left transition"
                onClick={() => {
                  insertText(' $x_1^2 + x_2^2$ ', '');
                  setShowEquationModal(false);
                }}
              >
                <div class="font-bold text-action">Pangkat & Indeks</div>
                <div class="text-[11px] text-secondary-500 font-mono mt-0.5">x_1^2 + x_2^2</div>
              </button>
            </div>

            <div class="pt-2 flex justify-end">
              <button
                type="button"
                class="px-4 py-2 rounded-full bg-secondary-200 dark:bg-secondary-700 hover:bg-secondary-300 text-caption font-semibold"
                onClick={() => setShowEquationModal(false)}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      </Show>

      {/* CBT Dialog Modal */}
      <CbtDialogModal dialog={cbtDialog.dialog()} onClose={cbtDialog.close} />
    </div>
  );
}
