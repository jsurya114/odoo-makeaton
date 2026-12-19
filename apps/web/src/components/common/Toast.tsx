// Small message toasts. An error toast is announced at once to screen readers; both kinds close by themselves.
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CircleCheck, TriangleAlert, X } from 'lucide-react';

export type ToastTone = 'success' | 'error';
type ToastItem = { id: number; tone: ToastTone; message: string };
type ToastApi = { show: (tone: ToastTone, message: string) => void };

const ToastContext = createContext<ToastApi | null>(null);
const SHOW_MS = 7000;

export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback(
    (id: number) => setToasts((items) => items.filter((item) => item.id !== id)),
    [],
  );
  const show = useCallback(
    (tone: ToastTone, message: string) => {
      const id = nextId.current++;
      setToasts((items) => [...items.slice(-2), { id, tone, message }]);
      window.setTimeout(() => dismiss(id), SHOW_MS);
    },
    [dismiss],
  );
  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="fixed inset-x-4 bottom-4 z-50 grid justify-items-end gap-2 sm:left-auto sm:max-w-md">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.tone === 'error' ? 'alert' : 'status'}
            className={`flex w-full animate-rise items-start gap-3 rounded-2xl border bg-surface p-4 text-sm shadow-lift ${
              toast.tone === 'error' ? 'border-red-200 text-danger' : 'border-brand-200 text-brand-800'
            }`}
          >
            <span
              aria-hidden="true"
              className={`grid size-8 shrink-0 place-items-center rounded-full ${toast.tone === 'error' ? 'bg-status-danger-bg' : 'bg-brand-50'}`}
            >
              {toast.tone === 'error' ? (
                <TriangleAlert className="size-4" />
              ) : (
                <CircleCheck className="size-4" />
              )}
            </span>
            <p className="flex-1 self-center font-medium">{toast.message}</p>
            <button
              type="button"
              className="grid size-8 place-items-center rounded-lg text-muted hover:bg-canvas"
              aria-label={t('common.close')}
              onClick={() => dismiss(toast.id)}
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast needs a ToastProvider above it');
  return api;
}
