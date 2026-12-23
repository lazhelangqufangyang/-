import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AlertTriangle, Loader2 } from 'lucide-react';

type ConfirmDialogProps = {
  open: boolean;
  title: string;
  desc?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning';
  busy?: boolean;
  icon?: ReactNode;
  onCancel: () => void;
  onConfirm: () => void;
};

/** 鍗遍櫓鐨勩€佷笉鍙€嗙殑鎿嶄綔缁熶竴璧拌繖涓簩娆＄‘璁わ紝鏇夸唬娴忚鍣ㄥ師鐢?confirm */
export default function ConfirmDialog({
  open,
  title,
  desc,
  confirmLabel = '确认',
  cancelLabel = '取消',
  tone = 'danger',
  busy = false,
  icon,
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const lastFocused = useRef<HTMLElement | null>(null);
  const onCancelRef = useRef(onCancel);
  const reduceMotion = useReducedMotion();
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    onCancelRef.current = onCancel;
  });

  useEffect(() => {
    if (!open) return undefined;

    lastFocused.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        event.preventDefault();
        onCancelRef.current();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    const focusTimer = window.setTimeout(() => cancelRef.current?.focus(), 60);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      lastFocused.current?.focus?.();
    };
  }, [open, busy]);

  const trapFocus = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab') return;
    const root = panelRef.current;
    if (!root) return;
    const buttons = Array.from(root.querySelectorAll<HTMLElement>('button:not([disabled])'));
    if (!buttons.length) return;
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const danger = tone === 'danger';
  const iconColor = danger ? 'bg-red-50 text-red-500' : 'bg-amber-50 text-amber-600';
  const confirmClass = danger
    ? 'bg-[#E63946] text-white shadow-[0_6px_16px_rgba(230,57,70,0.22)]'
    : 'bg-[#C9A24B] text-[#17120A] shadow-[0_6px_16px_rgba(201,162,75,0.24)]';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/40 px-6 backdrop-blur-sm"
          onClick={busy ? undefined : onCancel}
        >
          <motion.div
            ref={panelRef}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={descId}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 8 }}
            animate={reduceMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 6 }}
            transition={reduceMotion ? { duration: 0.15 } : { type: 'spring', stiffness: 320, damping: 26 }}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={trapFocus}
            className="w-full max-w-[320px] rounded-3xl bg-[#241f18] p-5 shadow-2xl outline-none"
          >
            <div className={`flex h-11 w-11 items-center justify-center rounded-2xl ${iconColor}`}>
              {icon ?? <AlertTriangle size={20} strokeWidth={2} />}
            </div>

            <h2 id={titleId} className="mt-4 text-lg font-extrabold tracking-tight text-[#f3ecdc]">
              {title}
            </h2>
            {desc ? <p id={descId} className="mt-2 text-xs leading-relaxed text-[#a89e8a]">{desc}</p> : null}

            <div className="mt-5 flex gap-2.5">
              <button
                ref={cancelRef}
                type="button"
                disabled={busy}
                onClick={onCancel}
                className="h-11 flex-1 rounded-xl bg-[#1d1913] text-xs font-bold text-[#a89e8a] transition-transform disabled:opacity-50 active:scale-[0.98]"
              >
                {cancelLabel}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={onConfirm}
                className={`flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition-transform disabled:opacity-50 active:scale-[0.98] ${confirmClass}`}
              >
                {busy && <Loader2 size={14} className="animate-spin" />}
                {busy ? '处理中…' : confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
