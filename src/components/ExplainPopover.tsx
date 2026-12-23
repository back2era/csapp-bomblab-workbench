import { X } from 'lucide-react';
import type { Language, TokenExplanation } from '../core/types';

interface ExplainPopoverProps {
  explanation: TokenExplanation;
  lang: Language;
  onClose: () => void;
}

export function ExplainPopover({
  explanation,
  lang,
  onClose,
}: ExplainPopoverProps) {
  const summary = lang === 'zh' ? explanation.summaryZh : explanation.summaryEn;
  const contextRole =
    lang === 'zh' ? explanation.contextRoleZh : explanation.contextRoleEn;
  const tips = lang === 'zh' ? explanation.tipsZh : explanation.tipsEn;

  return (
    <div
      role="dialog"
      aria-label={explanation.title}
      className="fixed bottom-4 left-4 z-50 w-[min(420px,calc(100vw-2rem))] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-pane)]/95 p-3.5 shadow-xl backdrop-blur-md"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono-code text-xs font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-200">
              {explanation.token}
            </span>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              {explanation.title}
            </h3>
          </div>
          <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
            {explanation.subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close explanation"
          className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-primary)]">
        {summary}
      </p>

      {contextRole && (
        <div className="mt-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)]">
          <span className="font-semibold text-[var(--text-primary)]">
            {lang === 'zh' ? '当前上下文：' : 'Context: '}
          </span>
          {contextRole}
        </div>
      )}

      {explanation.liveValue && (
        <div className="mt-2.5 rounded-lg border border-blue-200/80 bg-blue-50/60 p-2.5 text-xs dark:border-blue-900 dark:bg-blue-950/40">
          <div className="font-semibold text-blue-800 dark:text-blue-200 mb-1">
            {lang === 'zh' ? '当前 GDB 运行态数值' : 'Live GDB Value'}
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono-code text-[11px]">
            <div>
              <span className="text-[var(--text-muted)]">Hex: </span>
              <span className="font-semibold text-[var(--text-primary)]">
                {explanation.liveValue.hex}
              </span>
            </div>
            <div>
              <span className="text-[var(--text-muted)]">Dec: </span>
              <span className="text-[var(--text-primary)]">
                {explanation.liveValue.signed}
              </span>
            </div>
          </div>
          {explanation.liveValue.hint && (
            <div className="mt-1.5 font-mono-code text-[11px] font-medium text-emerald-700 dark:text-emerald-300 break-all">
              {explanation.liveValue.hint}
            </div>
          )}
        </div>
      )}

      {tips && tips.length > 0 && (
        <ul className="mt-2 space-y-1 text-[11px] text-[var(--text-secondary)]">
          {tips.map((t, idx) => (
            <li key={idx}>• {t}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
