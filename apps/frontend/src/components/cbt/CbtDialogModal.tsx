import { createEffect, createSignal, Show } from 'solid-js';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

export interface CbtDialogConfig {
  type?: 'confirm' | 'alert' | 'prompt';
  variant?: 'primary' | 'danger' | 'warning' | 'info' | 'success';
  title: string;
  message: string;
  submessage?: string;
  confirmText?: string;
  cancelText?: string;
  // Khusus tipe 'prompt'
  inputLabel?: string;
  inputPlaceholder?: string;
  inputValue?: string;
  inputRequired?: boolean;
  inputType?: 'text' | 'textarea';
  // Callback
  onConfirm?: (val?: string) => void | Promise<void>;
  onCancel?: () => void;
  isLoading?: boolean;
}

export function createCbtDialog() {
  const [dialog, setDialog] = createSignal<CbtDialogConfig | null>(null);

  const confirm = (options: {
    title: string;
    message: string;
    submessage?: string;
    variant?: 'primary' | 'danger' | 'warning' | 'info' | 'success';
    confirmText?: string;
    cancelText?: string;
    onConfirm: () => void | Promise<void>;
  }) => {
    setDialog({
      type: 'confirm',
      variant: options.variant || 'primary',
      title: options.title,
      message: options.message,
      submessage: options.submessage,
      confirmText: options.confirmText,
      cancelText: options.cancelText,
      onConfirm: options.onConfirm,
    });
  };

  const alert = (options: {
    title: string;
    message: string;
    submessage?: string;
    variant?: 'primary' | 'danger' | 'warning' | 'info' | 'success';
    confirmText?: string;
    onConfirm?: () => void;
  }) => {
    setDialog({
      type: 'alert',
      variant: options.variant || 'primary',
      title: options.title,
      message: options.message,
      submessage: options.submessage,
      confirmText: options.confirmText || 'Mengerti',
      onConfirm: options.onConfirm,
    });
  };

  const prompt = (options: {
    title: string;
    message: string;
    submessage?: string;
    inputLabel?: string;
    inputPlaceholder?: string;
    inputValue?: string;
    inputRequired?: boolean;
    inputType?: 'text' | 'textarea';
    variant?: 'primary' | 'danger' | 'warning' | 'info' | 'success';
    confirmText?: string;
    cancelText?: string;
    onConfirm: (val: string) => void | Promise<void>;
  }) => {
    setDialog({
      type: 'prompt',
      variant: options.variant || 'warning',
      title: options.title,
      message: options.message,
      submessage: options.submessage,
      inputLabel: options.inputLabel,
      inputPlaceholder: options.inputPlaceholder,
      inputValue: options.inputValue,
      inputRequired: options.inputRequired,
      inputType: options.inputType || 'textarea',
      confirmText: options.confirmText || 'Lanjutkan',
      cancelText: options.cancelText || 'Batal',
      onConfirm: (val) => options.onConfirm(val || ''),
    });
  };

  const close = () => setDialog(null);

  return {
    dialog,
    setDialog,
    confirm,
    alert,
    prompt,
    close,
  };
}

interface CbtDialogModalProps {
  dialog: CbtDialogConfig | null;
  onClose: () => void;
}

export function CbtDialogModal(props: CbtDialogModalProps) {
  const [inputText, setInputText] = createSignal('');
  const [isSubmitting, setIsSubmitting] = createSignal(false);
  const [validationError, setValidationError] = createSignal('');

  // Sinkronisasi default value saat prompt dibuka
  createEffect(() => {
    const d = props.dialog;
    if (d && d.type === 'prompt') {
      setInputText(d.inputValue || '');
      setValidationError('');
    } else {
      setInputText('');
      setValidationError('');
    }
  });

  const getIcon = () => {
    const variant = props.dialog?.variant || 'primary';
    const type = props.dialog?.type || 'alert';

    if (type === 'prompt') {
      return {
        symbol: '🔄',
        bg: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800',
      };
    }

    switch (variant) {
      case 'danger':
        return {
          symbol: '⚠️',
          bg: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200 dark:border-rose-800',
        };
      case 'warning':
        return {
          symbol: '⚡',
          bg: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800',
        };
      case 'success':
        return {
          symbol: '✅',
          bg: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
        };
      case 'info':
        return {
          symbol: 'ℹ️',
          bg: 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300 border-sky-200 dark:border-sky-800',
        };
      default:
        return {
          symbol: '💬',
          bg: 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border-blue-200 dark:border-blue-800',
        };
    }
  };

  const handleConfirm = async () => {
    const d = props.dialog;
    if (!d) return;

    if (d.type === 'prompt' && d.inputRequired !== false && !inputText().trim()) {
      setValidationError('Bidang isian ini wajib diisi.');
      return;
    }

    try {
      setIsSubmitting(true);
      if (d.onConfirm) {
        await d.onConfirm(d.type === 'prompt' ? inputText().trim() : undefined);
      }
      if (props.dialog === d) {
        props.onClose();
      }
    } catch {
      // Biarkan dialog tetap terbuka atau ditangani oleh callback
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancel = () => {
    props.dialog?.onCancel?.();
    props.onClose();
  };

  return (
    <Modal
      show={Boolean(props.dialog)}
      onClose={handleCancel}
      title={props.dialog?.title || 'Konfirmasi'}
      maxWidth="md"
    >
      <div class="space-y-4 pt-1">
        <div class="flex items-start gap-3.5">
          <div
            class={`w-11 h-11 shrink-0 rounded-2xl flex items-center justify-center text-xl border shadow-2xs ${
              getIcon().bg
            }`}
          >
            <span>{getIcon().symbol}</span>
          </div>
          <div class="space-y-1 flex-1">
            <h4 class="text-body font-bold text-secondary-900 dark:text-secondary-100">{props.dialog?.title}</h4>
            <p class="text-caption text-secondary-600 dark:text-secondary-300 leading-relaxed whitespace-pre-line">
              {props.dialog?.message}
            </p>
          </div>
        </div>

        {/* Submessage / Notice Card jika ada */}
        <Show when={props.dialog?.submessage}>
          <div class="p-3.5 rounded-2xl bg-secondary-50 dark:bg-secondary-800/60 border border-secondary-200/70 dark:border-secondary-700/70 text-xs text-secondary-600 dark:text-secondary-300 leading-relaxed">
            {props.dialog?.submessage}
          </div>
        </Show>

        {/* Form Input khusus Prompt */}
        <Show when={props.dialog?.type === 'prompt'}>
          <div class="space-y-1.5 pt-1">
            <label class="block text-caption font-semibold text-secondary-700 dark:text-secondary-300">
              {props.dialog?.inputLabel || 'Keterangan:'}
              <Show when={props.dialog?.inputRequired !== false}>
                <span class="text-rose-500 ml-1">*</span>
              </Show>
            </label>
            <Show
              when={props.dialog?.inputType === 'textarea'}
              fallback={
                <input
                  type="text"
                  autofocus
                  value={inputText()}
                  onInput={(e) => {
                    setInputText(e.currentTarget.value);
                    if (validationError()) setValidationError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleConfirm();
                    }
                  }}
                  placeholder={props.dialog?.inputPlaceholder || 'Ketik di sini...'}
                  class="w-full px-4 py-2.5 rounded-2xl border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-body focus:outline-none focus:ring-2 focus:ring-action/30 focus:border-action"
                />
              }
            >
              <textarea
                rows={3}
                autofocus
                value={inputText()}
                onInput={(e) => {
                  setInputText(e.currentTarget.value);
                  if (validationError()) setValidationError('');
                }}
                placeholder={props.dialog?.inputPlaceholder || 'Ketik keterangan di sini...'}
                class="w-full p-3.5 rounded-2xl border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-body focus:outline-none focus:ring-2 focus:ring-action/30 focus:border-action"
              />
            </Show>
            <Show when={validationError()}>
              <p class="text-[11px] text-rose-500 font-medium">{validationError()}</p>
            </Show>
          </div>
        </Show>

        {/* Tombol Aksi */}
        <div class="flex items-center justify-end gap-2.5 pt-3 border-t border-secondary-100 dark:border-secondary-800">
          <Show when={props.dialog?.type === 'confirm' || props.dialog?.type === 'prompt'}>
            <Button
              type="button"
              variant="secondary"
              class="rounded-full px-5 py-2 text-caption"
              disabled={isSubmitting() || props.dialog?.isLoading}
              onClick={handleCancel}
            >
              {props.dialog?.cancelText || 'Batal'}
            </Button>
          </Show>
          <Button
            type="button"
            variant={
              props.dialog?.variant === 'danger'
                ? 'danger'
                : props.dialog?.variant === 'warning'
                  ? 'warning'
                  : 'primary'
            }
            class="rounded-full px-5 py-2 text-caption flex items-center gap-1.5"
            disabled={isSubmitting() || props.dialog?.isLoading}
            onClick={handleConfirm}
          >
            <Show when={isSubmitting() || props.dialog?.isLoading}>
              <span class="w-3.5 h-3.5 rounded-full border-2 border-white border-t-transparent animate-spin" />
            </Show>
            <span>
              {props.dialog?.confirmText ||
                (props.dialog?.type === 'confirm'
                  ? 'Konfirmasi'
                  : props.dialog?.type === 'prompt'
                    ? 'Lanjutkan'
                    : 'Mengerti')}
            </span>
          </Button>
        </div>
      </div>
    </Modal>
  );
}
