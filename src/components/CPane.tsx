import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import type { CLine, CVarInfo, DecompileResult, Language } from '../core/types';
import { SCOPE_STYLES } from './scopeColors';

interface CPaneProps {
  decompiled: DecompileResult;
  lang: Language;
  currentRipHex: string;
  explainMode: boolean;
  selectedTokenKey: string | null;
  hoveredScopeId: string | null;
  highlightedAddresses: Set<string>;
  onHoverAddresses: (addrs: string[]) => void;
  onSelectCToken: (tokenText: string, line: CLine, key: string) => void;
}

const C_KEYWORDS = new Set([
  'void',
  'int',
  'long',
  'char',
  'do',
  'while',
  'if',
  'else',
  'return',
  'goto',
  'switch',
  'case',
  'break',
  'continue',
]);

interface CChunk {
  text: string;
  interactive: boolean;
  varInfo?: CVarInfo;
}

function tokenizeCLine(
  text: string,
  fnName: string,
  vars: Record<string, CVarInfo>,
): CChunk[] {
  const chunks: CChunk[] = [];
  const regex = /"(?:[^"\\]|\\.)*"|0x[0-9a-fA-F]+|[A-Za-z_][A-Za-z0-9_]*|\d+|[^"A-Za-z0-9_]+/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const tok = match[0];
    const isIdent = /^[A-Za-z_][A-Za-z0-9_]*$/.test(tok);
    const isHexOrNum = /^(?:0x[0-9a-fA-F]+|\d+)$/.test(tok);
    const isKeyword = isIdent && C_KEYWORDS.has(tok);
    const varInfo = isIdent ? vars[`${fnName}:${tok}`] ?? vars[tok] : undefined;
    const interactive = (isIdent && !isKeyword) || isHexOrNum;
    chunks.push({ text: tok, interactive, varInfo });
  }
  return chunks;
}

export function CPane({
  decompiled,
  lang,
  currentRipHex,
  explainMode,
  selectedTokenKey,
  hoveredScopeId,
  highlightedAddresses,
  onHoverAddresses,
  onSelectCToken,
}: CPaneProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(decompiled.fullCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore clipboard permissions error
    }
  };

  return (
    <section className="flex h-full min-h-0 flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-pane)]">
      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-1.5">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            {lang === 'zh' ? '同步 C 语言翻译 (同色映射)' : 'Decompiled C (Color-Synced)'}
          </span>
          <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-pane)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
            {explainMode
              ? lang === 'zh'
                ? '点击变量(如 v_52)看含义'
                : 'Click vars to explain'
              : lang === 'zh'
                ? '悬停代码联动汇编'
                : 'Hover to sync'}
          </span>
        </div>

        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-pane)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-600" />
              <span>{lang === 'zh' ? '已复制' : 'Copied'}</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              <span>{lang === 'zh' ? '复制 C' : 'Copy'}</span>
            </>
          )}
        </button>
      </div>

      <div className="flex-1 overflow-auto py-2 code-surface">
        {decompiled.lines.map((line, idx) => {
          const style = SCOPE_STYLES[line.colorId];
          const isCurrentActive = line.asmAddresses.includes(currentRipHex);
          const isHoverLinked = line.asmAddresses.some((a) =>
            highlightedAddresses.has(a),
          );
          const isScopeHover =
            hoveredScopeId !== null && line.scopeIds.includes(hoveredScopeId);

          if (!line.text) {
            return <div key={line.id} className="h-3" />;
          }

          const chunks = tokenizeCLine(line.text, line.functionName, decompiled.vars);

          return (
            <div
              key={line.id}
              onMouseEnter={() => onHoverAddresses(line.asmAddresses)}
              onMouseLeave={() => onHoverAddresses([])}
              className={`flex items-stretch px-3 transition-colors ${
                isCurrentActive
                  ? 'bg-blue-500/15 ring-1 ring-inset ring-blue-500/40 dark:bg-blue-500/20'
                  : isHoverLinked || isScopeHover
                    ? 'bg-amber-400/15 dark:bg-amber-400/15'
                    : style.rowTint
              } hover:bg-[var(--bg-hover)]/80`}
            >
              <span className="w-7 shrink-0 select-none text-right pr-2.5 text-[11px] text-[var(--text-muted)]">
                {idx + 1}
              </span>

              {/* Matching Scope Rails */}
              <div className="flex items-stretch gap-1 pr-2">
                {line.indentRails.map((rail) => (
                  <span
                    key={rail.scopeId}
                    className={`w-[3px] rounded-full ${SCOPE_STYLES[rail.colorId].railBg} ${
                      rail.kind === 'function' ? 'opacity-45' : 'opacity-90'
                    }`}
                  />
                ))}
              </div>

              <div
                style={{ paddingLeft: `${line.indent * 16}px` }}
                className={`flex-1 whitespace-pre-wrap break-words ${style.textClass} ${
                  line.indent === 0 ? 'font-semibold' : ''
                }`}
              >
                {chunks.map((chunk, cIdx) => {
                  const key = `${line.id}:${cIdx}`;
                  const isSelected = selectedTokenKey === key;
                  const tip = chunk.varInfo
                    ? `${chunk.text} → ${chunk.varInfo.asmRef}`
                    : undefined;

                  if (!explainMode || !chunk.interactive) {
                    return (
                      <span key={key} title={tip}>
                        {chunk.text}
                      </span>
                    );
                  }

                  return (
                    <button
                      key={key}
                      type="button"
                      title={tip}
                      onClick={() => onSelectCToken(chunk.text, line, key)}
                      className={`rounded px-0.5 underline decoration-dotted underline-offset-3 decoration-amber-500/60 transition hover:bg-amber-200/60 dark:hover:bg-amber-500/25 ${
                        isSelected
                          ? 'bg-amber-300/70 ring-1 ring-amber-500 dark:bg-amber-500/35'
                          : ''
                      }`}
                    >
                      {chunk.text}
                    </button>
                  );
                })}
                {line.comment && (
                  <span className="ml-3 font-normal text-[var(--text-muted)]">
                    // {line.comment}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
