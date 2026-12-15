import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Info,
  Lock,
  ShieldAlert,
  X,
  XCircle,
} from 'lucide-react';

export interface UserAvatarProps {
  name: string;
  avatarUrl?: string;
  size?: 'sm' | 'md' | 'lg';
}

export function UserAvatar({ name, avatarUrl, size = 'md' }: UserAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  const sizeClass =
    size === 'sm' ? 'w-8 h-8 text-xs' : size === 'lg' ? 'w-14 h-14 text-base' : 'w-9 h-9 text-xs';

  if (avatarUrl && !imgFailed) {
    return (
      <img
        src={avatarUrl}
        alt={`Fotografía de ${name}`}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${sizeClass} rounded-md object-cover border border-slate-200 shrink-0 bg-slate-100`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-md bg-slate-800 text-white font-semibold flex items-center justify-center shrink-0 border border-slate-700`}
      aria-label={name}
    >
      {initials || 'US'}
    </div>
  );
}

type Tone = 'success' | 'warning' | 'danger' | 'neutral' | 'info';

const TONE_MAP: Record<Tone, string> = {
  success: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  danger: 'bg-red-50 text-[#B91C1C] border-red-200',
  neutral: 'bg-slate-100 text-slate-700 border-slate-200',
  info: 'bg-sky-50 text-sky-800 border-sky-200',
};

export function SemanticTag({
  tone,
  label,
  icon = 'auto',
}: {
  tone: Tone;
  label: string;
  icon?: 'auto' | 'lock' | 'shield' | 'clock' | 'none';
}) {
  const renderIcon = () => {
    if (icon === 'none') return null;
    if (icon === 'lock') return <Lock className="w-3.5 h-3.5 shrink-0" />;
    if (icon === 'shield') return <ShieldAlert className="w-3.5 h-3.5 shrink-0" />;
    if (icon === 'clock') return <Clock className="w-3.5 h-3.5 shrink-0" />;
    if (tone === 'success') return <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />;
    if (tone === 'warning') return <AlertTriangle className="w-3.5 h-3.5 shrink-0" />;
    if (tone === 'danger') return <XCircle className="w-3.5 h-3.5 shrink-0" />;
    if (tone === 'info') return <Info className="w-3.5 h-3.5 shrink-0" />;
    return <AlertCircle className="w-3.5 h-3.5 shrink-0" />;
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium rounded border whitespace-nowrap ${TONE_MAP[tone]}`}
    >
      {renderIcon()}
      <span>{label}</span>
    </span>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-xl',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidthClass} bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden my-auto`}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 bg-slate-50/70">
          <div className="min-w-0">
            <h3 id="modal-title" className="text-base font-semibold text-slate-900 truncate">
              {title}
            </h3>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 transition-colors cursor-pointer"
            aria-label="Cerrar ventana"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 max-h-[80vh] overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export interface FeedbackMessage {
  id: number;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  detail?: string;
}

export function ToastStack({
  messages,
  onDismiss,
}: {
  messages: FeedbackMessage[];
  onDismiss: (id: number) => void;
}) {
  if (messages.length === 0) return null;

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 max-w-md w-full px-4 sm:px-0 pointer-events-none no-print">
      {messages.map((m) => {
        const tone =
          m.type === 'success'
            ? 'border-emerald-300 bg-white text-slate-900'
            : m.type === 'error'
            ? 'border-[#EC111A] bg-white text-slate-900'
            : m.type === 'warning'
            ? 'border-amber-300 bg-white text-slate-900'
            : 'border-slate-300 bg-white text-slate-900';

        return (
          <div
            key={m.id}
            role="status"
            className={`pointer-events-auto border rounded-lg shadow-lg p-4 flex items-start gap-3 ${tone}`}
          >
            <div className="mt-0.5 shrink-0">
              {m.type === 'success' && <CheckCircle2 className="w-5 h-5 text-emerald-700" />}
              {m.type === 'error' && <ShieldAlert className="w-5 h-5 text-[#EC111A]" />}
              {m.type === 'warning' && <AlertTriangle className="w-5 h-5 text-amber-700" />}
              {m.type === 'info' && <Info className="w-5 h-5 text-slate-700" />}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-slate-900">{m.title}</p>
              {m.detail && <p className="text-xs text-slate-600 mt-1 leading-relaxed">{m.detail}</p>}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(m.id)}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label="Descartar notificación"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
