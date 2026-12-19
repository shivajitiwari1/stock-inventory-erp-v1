'use client';

import * as React from 'react';
import { Toast } from './toast';

type ToastVariant = 'default' | 'success' | 'error' | 'warning' | 'info';

interface ToastState {
  id: string;
  title?: string;
  description?: string;
  variant?: ToastVariant;
}

interface ToastContextType {
  toast: (opts: { title?: string; description?: string; variant?: ToastVariant }) => void;
  dismiss: (id: string) => void;
  toasts: ToastState[];
}

const ToastContext = React.createContext<ToastContextType>({
  toast: () => {},
  dismiss: () => {},
  toasts: [],
});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = React.useState<ToastState[]>([]);

  const toast = React.useCallback((opts: { title?: string; description?: string; variant?: ToastVariant }) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((prev) => [...prev, { id, ...opts }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 5000);
  }, []);

  const dismiss = React.useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return (
    <ToastContext.Provider value={{ toast, dismiss, toasts }}>
      {children}
      {toasts.map((t) => (
        <Toast
          key={t.id}
          open
          onClose={() => dismiss(t.id)}
          title={t.title}
          description={t.description}
          variant={t.variant}
        />
      ))}
    </ToastContext.Provider>
  );
}

export const useToast = () => React.useContext(ToastContext);
