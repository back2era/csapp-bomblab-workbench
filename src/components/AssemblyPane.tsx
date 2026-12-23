import { ClipboardPaste, Play } from 'lucide-react';
import { useState } from 'react';
import type {
  AnalyzedInstruction,
  AsmToken,
  Breakpoint,
  Language,
  ParsedProgram,
} from '../core/types';
import { SCOPE_STYLES } from './scopeColors';

interface AssemblyPaneProps {
  program: ParsedProgram;
  lang: Language;
  currentRipHex: string;
  breakpoints: Map<string, Breakpoint>;
  explainMode: boolean;
  selectedTokenKey: string | null;
  hoveredScopeId: string | null;
  highlightedAddresses: Set<string>;
  onToggleBreakpoint: (address: string) => void;
  onSelectToken: (token: AsmToken, inst: AnalyzedInstruction, key: string) => void;
  onHoverAddresses: (addrs: string[]) => void;
  onOpenPaste: () => void;
}

export function AssemblyPane({
  program,
  lang,
  currentRipHex,
  breakpoints,
  explainMode,
  selectedTokenKey,
  hoveredScopeId,
  highlightedAddresses,
  onToggleBreakpoint,
  onSelectToken,
  onHoverAddresses,
  onOpenPaste,
}: AssemblyPaneProps) {
  const [offsetFormat, setOffsetFormat] = useState<'hex' | 'dec'>('hex');

  return (
    <section className="flex h-full min-h-0 flex-col bg-[var(--bg-pane)]">
      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-1.5">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            {lang === 'zh' ? '汇编反汇编 & 断点调试' : 'Disassembly & Breakpoints'}
          </span>
          <span className="rounded bg-[var(--bg-pane)] px-1.5 py-0.5 font-mono-code text-[10px] text-[var(--text-muted)] border border-[var(--border-hairline)]">
            {program.instructions.length} {lang === 'zh' ? '条指令' : 'insns'}
          </span>
          <button
            type="button"
            onClick={() => setOffsetFormat((f) => (f === 'hex' ? 'dec' : 'hex'))}
            title={
              lang === 'zh'
                ? '切换函数内偏移显示格式：十六进制 (<+0x39>) / GDB十进制 (<+57>)'
                : 'Toggle offset format: Hex (<+0x39>) vs GDB Decimal (<+57>)'
            }
            className="rounded border border-[var(--border-hairline)] bg-[var(--bg-pane)] px-1.5 py-0.5 font-mono-code text-[10px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            {offsetFormat === 'hex'
              ? lang === 'zh'
                ? '偏移: +0x'
                : 'Offset: +0x'
              : lang === 'zh'
                ? '偏移: GDB +Dec'
                : 'Offset: +Dec'}
          </button>
        </div>
        <span className="text-[11px] text-[var(--text-muted)]">
          {explainMode
            ? lang === 'zh'
              ? '点击单词查看解释'
              : 'Click tokens to explain'
            : lang === 'zh'
              ? '点击地址设断点'
              : 'Click addr for breakpoint'}
        </span>
      </div>

      <div className="flex-1 overflow-auto py-1 code-surface">
        {program.functions.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center font-sans">
            <div className="max-w-sm rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)] p-6">
              <ClipboardPaste className="mx-auto h-7 w-7 text-blue-600 dark:text-blue-400" />
              <h3 className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
                {lang === 'zh' ? '当前为自定义空白区' : 'Custom Workspace (Empty)'}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                {lang === 'zh'
                  ? '粘贴 objdump -d / gdb disassemble 输出，或上传本地汇编文件即可开始彩色结构分析与 Web GDB 调试。'
                  : 'Paste objdump -d / gdb disassemble output or upload an assembly file to start debugging.'}
              </p>
              <button
                type="button"
                onClick={onOpenPaste}
                className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                <span>{lang === 'zh' ? '粘贴或上传汇编' : 'Paste or Upload Asm'}</span>
              </button>
            </div>
          </div>
        ) : (
          program.functions.map((fn) => {
          const fnInstrs = program.instructions.filter((i) => i.functionName === fn.name);
          const fnScope = program.scopes.find((s) => s.id === `fn:${fn.name}`);
          const fnStyle = fnScope ? SCOPE_STYLES[fnScope.colorId] : SCOPE_STYLES['fn-0'];

          return (
            <div key={fn.name} className="mb-3">
              {/* Function Section Header */}
              <div className="sticky top-0 z-10 flex items-center justify-between border-y border-[var(--border-hairline)] bg-[var(--bg-subtle)]/95 px-3 py-1 backdrop-blur-xs">
                <div className="flex items-center gap-2">
                  <span className={`h-2 w-2 rounded-full ${fnStyle.dotClass}`} />
                  <span className={`text-xs font-semibold ${fnStyle.textClass}`}>
                    &lt;{fn.name}&gt;
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {fn.startAddr}
                  </span>
                </div>
                <span className={`rounded-full border px-2 py-0 text-[10px] font-sans font-medium ${fnStyle.badgeClass}`}>
                  {lang === 'zh' ? fnScope?.labelZh : fnScope?.labelEn}
                </span>
              </div>

              {/* Instruction Rows */}
              <div>
                {fnInstrs.map((inst) => {
                  const isCurrentRip = inst.address === currentRipHex;
                  const bp = breakpoints.get(inst.address);
                  const style = SCOPE_STYLES[inst.colorId];
                  const isScopeHighlighted =
                    hoveredScopeId !== null && inst.scopeIds.includes(hoveredScopeId);
                  const isLinkHighlighted = highlightedAddresses.has(inst.address);
                  const isBombCall =
                    inst.isCall && inst.jumpTargetSymbol?.includes('explode_bomb');
                  const relOffset = Math.max(0, inst.addressNum - fn.startAddrNum);
                  const offsetStr =
                    offsetFormat === 'hex'
                      ? `<+0x${relOffset.toString(16)}>`
                      : `<+${relOffset}>`;

                  return (
                    <div
                      key={inst.address}
                      onMouseEnter={() =>
                        onHoverAddresses(
                          inst.jumpTargetAddr
                            ? [inst.address, inst.jumpTargetAddr]
                            : [inst.address],
                        )
                      }
                      onMouseLeave={() => onHoverAddresses([])}
                      className={`group flex items-stretch px-2 transition-colors ${
                        isCurrentRip
                          ? 'bg-blue-500/15 ring-1 ring-inset ring-blue-500/40 dark:bg-blue-500/20'
                          : isLinkHighlighted || isScopeHighlighted
                            ? 'bg-amber-400/15 dark:bg-amber-400/15'
                            : style.rowTint
                      } hover:bg-[var(--bg-hover)]/80`}
                    >
                      {/* Breakpoint + PC + Offset Gutter */}
                      <button
                        type="button"
                        onClick={() => onToggleBreakpoint(inst.address)}
                        title={
                          `${bp ? 'Remove' : 'Set'} breakpoint @ ${inst.address} (+0x${relOffset.toString(16)} / +${relOffset})`
                        }
                        className="flex w-36 shrink-0 items-center gap-1.5 pr-2 text-left select-none"
                      >
                        <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                          {bp ? (
                            <span className="h-2.5 w-2.5 rounded-full bg-red-500 shadow-xs ring-2 ring-red-500/25" />
                          ) : isCurrentRip ? (
                            <Play className="h-3 w-3 fill-blue-600 text-blue-600 dark:fill-blue-400 dark:text-blue-400" />
                          ) : (
                            <span className="h-2 w-2 rounded-full bg-red-400/0 transition group-hover:bg-red-400/45" />
                          )}
                        </span>
                        <span
                          className={`text-[11.5px] ${
                            isCurrentRip
                              ? 'font-semibold text-blue-700 dark:text-blue-300'
                              : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {inst.address.replace(/^0x/, '')}
                        </span>
                        <span className="ml-auto text-[10.5px] text-[var(--text-muted)] opacity-80">
                          {offsetStr}
                        </span>
                      </button>

                      {/* Multi-rail scope indent indicators */}
                      <div className="flex items-stretch gap-1 pr-2">
                        {inst.indentRails.map((rail) => (
                          <span
                            key={rail.scopeId}
                            className={`w-[3px] rounded-full ${SCOPE_STYLES[rail.colorId].railBg} ${
                              rail.kind === 'function' ? 'opacity-45' : 'opacity-90'
                            }`}
                          />
                        ))}
                      </div>

                      {/* Tokens */}
                      <div className="flex flex-1 flex-wrap items-center gap-x-0.5 py-0.5">
                        {inst.tokens.map((tok, tIdx) => {
                          const tokenKey = `${inst.address}:${tIdx}`;
                          const isSelected = selectedTokenKey === tokenKey;
                          const isInteractive =
                            explainMode && tok.kind !== 'punctuation' && tok.kind !== 'comment';

                          let tokColorClass = style.textClass;
                          if (tok.kind === 'mnemonic') {
                            tokColorClass = `${style.textClass} font-semibold`;
                          } else if (tok.kind === 'register') {
                            tokColorClass =
                              inst.loopDepth > 0 || fn.colorIndex > 0
                                ? style.textClass
                                : 'text-sky-700 dark:text-sky-300';
                          } else if (tok.kind === 'immediate') {
                            tokColorClass = 'text-emerald-700 dark:text-emerald-300';
                          } else if (tok.kind === 'symbol') {
                            tokColorClass = isBombCall
                              ? 'text-red-600 dark:text-red-400 font-semibold'
                              : 'text-indigo-700 dark:text-indigo-300 font-medium';
                          } else if (tok.kind === 'punctuation') {
                            tokColorClass = 'text-[var(--text-muted)]';
                          }

                          if (!isInteractive) {
                            return (
                              <span
                                key={tokenKey}
                                className={`${tokColorClass} whitespace-pre`}
                              >
                                {tok.text}
                              </span>
                            );
                          }

                          return (
                            <button
                              key={tokenKey}
                              type="button"
                              onClick={() => onSelectToken(tok, inst, tokenKey)}
                              className={`rounded px-0.5 whitespace-pre underline decoration-dotted underline-offset-3 decoration-amber-500/60 transition hover:bg-amber-200/60 dark:hover:bg-amber-500/25 ${
                                isSelected
                                  ? 'bg-amber-300/70 ring-1 ring-amber-500 dark:bg-amber-500/35'
                                  : ''
                              } ${tokColorClass}`}
                            >
                              {tok.text}
                            </button>
                          );
                        })}

                        {inst.isLoopHeader && (
                          <span className="ml-2 rounded bg-blue-100/80 px-1 py-0 font-sans text-[10px] font-medium text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                            ↻ loop
                          </span>
                        )}
                        {isBombCall && (
                          <span className="ml-2 rounded bg-red-100 px-1.5 py-0 font-sans text-[10px] font-semibold text-red-700 dark:bg-red-950/70 dark:text-red-300">
                            💣 bomb
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })
        )}
      </div>
    </section>
  );
}
