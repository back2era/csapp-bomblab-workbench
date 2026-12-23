import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  HelpCircle,
  Layers,
  ListChecks,
  Terminal,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import {
  ALL_REGS,
  MASK_32,
  formatHex,
  toSigned,
} from '../core/registers';
import {
  getStackWords,
  looksLikePrintableString,
} from '../core/simulator';
import type { GdbSession } from '../core/simulator';
import type { Language, RegisterName } from '../core/types';

interface GdbInspectorProps {
  session: GdbSession;
  lang: Language;
  answerHint?: string;
  onApplyInput: (newInput: string) => void;
  onToggleBreakpoint: (addr: string) => void;
}

type InspectorTab = 'regs' | 'stack' | 'bps' | 'log';

export function GdbInspector({
  session,
  lang,
  answerHint,
  onApplyInput,
  onToggleBreakpoint,
}: GdbInspectorProps) {
  const [tab, setTab] = useState<InspectorTab>('regs');
  const [draftInput, setDraftInput] = useState(session.inputText);
  const [showHint, setShowHint] = useState(false);

  // Sync draftInput when preset/session input changes externally
  const [lastSyncedInput, setLastSyncedInput] = useState(session.inputText);
  if (session.inputText !== lastSyncedInput) {
    setLastSyncedInput(session.inputText);
    setDraftInput(session.inputText);
  }

  const { snapshot, breakpoints, logs } = session;
  const ripHex = formatHex(snapshot.regs.rip);
  const stackRows = getStackWords(snapshot, 8, session.program.is32Bit);
  const bpList = Array.from(breakpoints.values());

  const handleSubmitInput = (e: React.FormEvent) => {
    e.preventDefault();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    onApplyInput(draftInput);
  };

  return (
    <aside className="flex h-full min-h-0 flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-pane)]">
      {/* Top: Input & Bomb Status */}
      <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-2.5 space-y-2">
        <form onSubmit={handleSubmitInput} className="flex items-center gap-1.5">
          <input
            type="text"
            value={draftInput}
            onChange={(e) => setDraftInput(e.target.value)}
            aria-label={lang === 'zh' ? 'Bomb 输入字符串' : 'Bomb input'}
            placeholder={lang === 'zh' ? '输入测试字符串/数字...' : 'Input string / numbers...'}
            className="h-7 flex-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-pane)] px-2 font-mono-code text-xs text-[var(--text-primary)] outline-none focus:border-blue-500"
          />
          <button
            type="submit"
            className="h-7 shrink-0 rounded-md bg-blue-600 px-2.5 text-xs font-medium text-white transition hover:bg-blue-700"
          >
            {lang === 'zh' ? '应用' : 'Apply'}
          </button>
          {answerHint && (
            <button
              type="button"
              onClick={() => setShowHint((v) => !v)}
              title={lang === 'zh' ? '查看提示' : 'Show hint'}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-pane)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              <HelpCircle className="h-3.5 w-3.5" />
            </button>
          )}
        </form>

        {showHint && answerHint && (
          <div className="rounded-md border border-amber-200 bg-amber-50/80 px-2.5 py-1.5 text-[11px] text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
            {answerHint}
          </div>
        )}

        {/* Status Banner */}
        <div
          className={`flex items-center justify-between rounded-md border px-2.5 py-1.5 text-xs font-medium ${
            snapshot.status === 'exploded'
              ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300'
              : snapshot.status === 'defused'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300'
                : 'border-[var(--border-hairline)] bg-[var(--bg-pane)] text-[var(--text-secondary)]'
          }`}
        >
          <div className="flex items-start gap-1.5 min-w-0">
            {snapshot.status === 'exploded' ? (
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            ) : snapshot.status === 'defused' ? (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            ) : (
              <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-blue-500" />
            )}
            <span className="leading-snug break-words">
              {snapshot.statusMessage ??
                (lang === 'zh'
                  ? `暂停 @ ${ripHex} (第 ${snapshot.stepCount} 步)`
                  : `Paused @ ${ripHex} (step ${snapshot.stepCount})`)}
            </span>
          </div>
          <span className="ml-2 shrink-0 font-mono-code text-[10px] opacity-75">
            #{snapshot.stepCount}
          </span>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="grid grid-cols-4 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-1 gap-1 text-[11px]">
        {[
          { id: 'regs', icon: Cpu, zh: '寄存器', en: 'Regs' },
          { id: 'stack', icon: Layers, zh: '栈/内存', en: 'Stack' },
          { id: 'bps', icon: ListChecks, zh: `断点(${bpList.length})`, en: `BPs(${bpList.length})` },
          { id: 'log', icon: Terminal, zh: '日志', en: 'Log' },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as InspectorTab)}
              className={`flex items-center justify-center gap-1 rounded-md py-1 font-medium transition ${
                active
                  ? 'bg-[var(--bg-pane)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="h-3 w-3" />
              <span>{lang === 'zh' ? item.zh : item.en}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-auto p-2.5">
        {tab === 'regs' && (
          <div className="space-y-2.5">
            {/* EFLAGS */}
            <div className="flex items-center justify-between rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-[11px]">
              <span className="font-semibold text-[var(--text-secondary)]">EFLAGS</span>
              <div className="flex items-center gap-1.5 font-mono-code">
                {(
                  [
                    ['ZF', snapshot.flags.zf],
                    ['SF', snapshot.flags.sf],
                    ['CF', snapshot.flags.cf],
                    ['OF', snapshot.flags.of],
                  ] as const
                ).map(([name, val]) => (
                  <span
                    key={name}
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      val
                        ? 'bg-blue-600 text-white'
                        : 'bg-[var(--bg-pane)] text-[var(--text-muted)] border border-[var(--border-hairline)]'
                    }`}
                  >
                    {name}={val ? '1' : '0'}
                  </span>
                ))}
              </div>
            </div>

            {/* Registers Table */}
            <div className="divide-y divide-[var(--border-hairline)] rounded-lg border border-[var(--border-hairline)] overflow-hidden">
              {ALL_REGS.map((reg: RegisterName) => {
                const val = snapshot.regs[reg];
                const changed = snapshot.lastChangedRegs.includes(reg);
                const signed32 = toSigned(val & MASK_32, 32).toString();
                const strHint = looksLikePrintableString(snapshot.memory, val);

                return (
                  <div
                    key={reg}
                    className={`flex items-center justify-between px-2.5 py-1 font-mono-code text-[11.5px] transition-colors ${
                      changed
                        ? 'bg-amber-100/70 dark:bg-amber-950/50'
                        : 'bg-[var(--bg-pane)]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-9 shrink-0 font-semibold ${
                          changed
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        %{reg}
                      </span>
                      <span className="truncate text-[var(--text-primary)]">
                        {formatHex(val)}
                      </span>
                    </div>
                    <div className="ml-2 flex items-center gap-2 shrink-0 text-[10.5px] text-[var(--text-muted)]">
                      {strHint ? (
                        <span className="max-w-[110px] truncate rounded bg-emerald-50 px-1.5 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                          "{strHint}"
                        </span>
                      ) : (
                        <span>{signed32}</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'stack' && (
          <div className="space-y-3">
            <div>
              <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {lang === 'zh' ? '当前栈顶 (%rsp 向上)' : 'Stack (%rsp)'}
              </h4>
              <div className="divide-y divide-[var(--border-hairline)] rounded-lg border border-[var(--border-hairline)] overflow-hidden font-mono-code text-[11px]">
                {stackRows.map((row) => (
                  <div key={row.addrHex} className="flex items-center justify-between px-2.5 py-1">
                    <span className="text-[var(--text-muted)]">
                      +0x{row.offset.toString(16)}
                    </span>
                    <span className="text-[var(--text-primary)]">{row.valueHex}</span>
                    <span className="text-[10px] text-[var(--text-muted)]">
                      {row.asciiHint ? `"${row.asciiHint}"` : row.signed32}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {lang === 'zh' ? '只读数据 (.rodata & stdin)' : '.rodata & stdin'}
              </h4>
              <div className="space-y-1.5 font-mono-code text-[11px]">
                <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-2">
                  <div className="text-[10px] text-[var(--text-muted)]">0x604000 (stdin / %rdi)</div>
                  <div className="mt-0.5 text-emerald-700 dark:text-emerald-300 break-all">
                    "{session.inputText}"
                  </div>
                </div>
                {session.rodata.map((entry, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-2"
                  >
                    <div className="text-[10px] text-[var(--text-muted)]">
                      {entry.address} {entry.label ? `(${entry.label})` : ''}
                    </div>
                    <div className="mt-0.5 text-[var(--text-primary)] break-all">
                      {entry.kind === 'string' ? `"${entry.value}"` : entry.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'bps' && (
          <div className="space-y-3">
            <div>
              <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {lang === 'zh' ? '断点列表 (Breakpoints)' : 'Breakpoints'}
              </h4>
              {bpList.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[var(--border-hairline)] p-3 text-center text-xs text-[var(--text-muted)]">
                  {lang === 'zh'
                    ? '暂无断点。点击汇编行左侧地址即可添加断点。'
                    : 'No breakpoints yet. Click an address in the disassembly gutter.'}
                </div>
              ) : (
                <div className="divide-y divide-[var(--border-hairline)] rounded-lg border border-[var(--border-hairline)] overflow-hidden">
                  {bpList.map((bp) => (
                    <div
                      key={bp.address}
                      className="flex items-center justify-between px-2.5 py-1.5 text-xs"
                    >
                      <div className="flex items-center gap-2 font-mono-code">
                        <span className="h-2 w-2 rounded-full bg-red-500" />
                        <span className="font-semibold text-[var(--text-primary)]">
                          {bp.address}
                        </span>
                        {bp.functionName && (
                          <span className="text-[11px] text-[var(--text-muted)]">
                            &lt;{bp.functionName}&gt;
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onToggleBreakpoint(bp.address)}
                        className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {lang === 'zh' ? '调用栈 (Call Stack)' : 'Call Stack'}
              </h4>
              <div className="space-y-1 font-mono-code text-[11px]">
                {[...snapshot.callStack].reverse().map((frame, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-1.5"
                  >
                    <span className="font-semibold text-[var(--text-primary)]">
                      #{i} {frame.functionName}()
                    </span>
                    <span className="text-[10px] text-[var(--text-muted)]">
                      ret {frame.returnAddr}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'log' && (
          <div className="space-y-1 font-mono-code text-[11px]">
            {logs.map((entry) => (
              <div
                key={entry.id}
                className={`rounded px-2 py-1 leading-relaxed ${
                  entry.kind === 'error'
                    ? 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300'
                    : entry.kind === 'success'
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                      : entry.kind === 'warn'
                        ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
                        : entry.kind === 'cmd'
                          ? 'text-blue-700 dark:text-blue-300 font-semibold'
                          : 'text-[var(--text-secondary)]'
                }`}
              >
                {entry.kind === 'cmd' ? `(gdb) ${entry.text}` : entry.text}
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
