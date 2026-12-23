import type { CodeScope, Language } from '../core/types';
import { SCOPE_STYLES } from './scopeColors';

interface ScopeLegendProps {
  scopes: CodeScope[];
  lang: Language;
  hoveredScopeId: string | null;
  onHoverScope: (id: string | null) => void;
  explainMode: boolean;
}

export function ScopeLegend({
  scopes,
  lang,
  hoveredScopeId,
  onHoverScope,
  explainMode,
}: ScopeLegendProps) {
  if (scopes.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-1.5 text-[11px]">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-medium text-[var(--text-muted)] mr-1">
          {lang === 'zh' ? '代码结构色标:' : 'Scopes:'}
        </span>
        {scopes.map((scope) => {
          const style = SCOPE_STYLES[scope.colorId];
          const isHovered = hoveredScopeId === scope.id;
          return (
            <button
              key={scope.id}
              type="button"
              onMouseEnter={() => onHoverScope(scope.id)}
              onMouseLeave={() => onHoverScope(null)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-medium transition ${style.badgeClass} ${
                isHovered ? 'ring-2 ring-blue-400/60 scale-[1.02]' : ''
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${style.dotClass}`} />
              <span>{lang === 'zh' ? scope.labelZh : scope.labelEn}</span>
            </button>
          );
        })}
      </div>
      <div className="text-[var(--text-muted)]">
        {explainMode
          ? lang === 'zh'
            ? '💡 解释模式已开启：点击任意寄存器 / 地址 / 指令查看含义'
            : '💡 Explain Mode ON: click any register, address, or opcode'
          : lang === 'zh'
            ? '提示：点击左侧行地址可设置/取消 GDB 断点'
            : 'Tip: Click an address in the gutter to toggle a breakpoint'}
      </div>
    </div>
  );
}
