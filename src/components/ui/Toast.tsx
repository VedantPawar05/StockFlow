'use client';

import React, { createContext, useCallback, useContext, useState } from 'react';

type ToastVariant = 'success' | 'error' | 'warning' | 'info';

interface ToastItem {
  id: number;
  message: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  showToast: (message: string, variant?: ToastVariant) => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
});

export function useToast() {
  return useContext(ToastContext);
}

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const showToast = useCallback((message: string, variant: ToastVariant = 'success') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, message, variant }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  const iconByVariant: Record<ToastVariant, string> = {
    success: 'check_circle',
    error: 'error',
    warning: 'warning',
    info: 'info',
  };

  const iconColorByVariant: Record<ToastVariant, string> = {
    success: 'text-light-secondary-container',
    error: 'text-light-inverse-primary',
    warning: 'text-warning-container',
    info: 'text-light-tertiary-container',
  };

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-gutter-lg right-gutter-lg z-[60] flex flex-col gap-gutter-sm pointer-events-none max-w-sm"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="pointer-events-auto bg-light-inverse-surface text-light-inverse-on-surface px-gutter-md py-gutter-sm rounded border border-border-strong shadow-lg flex items-center gap-gutter-sm"
          >
            <span
              className={`material-symbols-outlined text-title-md shrink-0 ${iconColorByVariant[toast.variant]}`}
              aria-hidden="true"
            >
              {iconByVariant[toast.variant]}
            </span>
            <span className="font-body text-body-sm flex-1">{toast.message}</span>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
              className="text-light-inverse-on-surface/70 hover:text-light-inverse-on-surface"
              aria-label="Dismiss notification"
            >
              <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                close
              </span>
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};
