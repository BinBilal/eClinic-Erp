import React from 'react';
import { AlertCircle, CheckCircle2, RefreshCw } from 'lucide-react';

export const ToastBanner: React.FC<{
  toast: { message: string; type: 'success' | 'error' } | null;
}> = ({ toast }) => {
  if (!toast) return null;
  return (
    <div
      role="status"
      className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg border text-xs font-semibold flex items-center gap-2 max-w-md ${
        toast.type === 'success'
          ? 'bg-[#1E396A] text-white border-[#1E396A]'
          : 'bg-[#DC2626] text-white border-red-700'
      }`}
    >
      {toast.type === 'success' ? (
        <CheckCircle2 className="h-4 w-4 text-[#F05D21] shrink-0" />
      ) : (
        <AlertCircle className="h-4 w-4 text-white shrink-0" />
      )}
      <span>{toast.message}</span>
    </div>
  );
};

export const LoadingPanel: React.FC<{ message?: string; label?: string }> = ({
  message,
  label,
}) => (
  <div className="bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-8 flex flex-col items-center justify-center gap-3 text-center">
    <RefreshCw className="h-5 w-5 text-[#396BA4] dark:text-sky-400 animate-spin" />
    <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
      {message ?? label ?? 'Loading workspace records...'}
    </p>
  </div>
);

export const ErrorRetryPanel: React.FC<{
  message: string;
  onRetry?: () => void;
}> = ({ message, onRetry }) => (
  <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
    <div className="flex items-start gap-2.5 text-xs text-[#DC2626] dark:text-red-300">
      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
      <span>{message}</span>
    </div>
    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#DC2626] hover:bg-red-700 text-white text-xs font-semibold shrink-0"
      >
        <RefreshCw className="h-3.5 w-3.5" />
        Retry
      </button>
    )}
  </div>
);
