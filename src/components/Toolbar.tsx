import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  ClipboardPaste,
  Code2,
  Languages,
  Minus,
  Moon,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Sun,
  Type,
  Undo2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { BOMB_PRESETS } from '../core/presets';
import type { GdbStatus, Language, ThemeMode } from '../core/types';

export type CodeFontId = 'jetbrains' | 'ibm' | 'system';

interface ToolbarProps {
  lang: Language;
  theme: ThemeMode;
  activePresetId: string;
  gdbStatus: GdbStatus;
  canStepBack: boolean;
  explainMode: boolean;
  showCPane: boolean;
  codeFont: CodeFontId;
  codeSize: number;
  codeLeading: number;
  onSelectPreset: (id: string) => void;
  onOpenPaste: () => void;
  onRestart: () => void;
  onContinue: () => void;
  onStepOver: () => void;
  onStepInto: () => void;
  onFinish: () => void;
  onStepBack: () => void;
  onToggleExplainMode: () => void;
  onTranslateToC: () => void;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onChangeCodeFont: (font: CodeFontId) => void;
  onChangeCodeSize: (size: number) => void;
  onChangeCodeLeading: (leading: number) => void;
}

export function Toolbar({
  lang,
  theme,
  activePresetId,
  gdbStatus,
  canStepBack,
  explainMode,
  showCPane,
  codeFont,
  codeSize,
  codeLeading,
  onSelectPreset,
  onOpenPaste,
  onRestart,
  onContinue,
  onStepOver,
  onStepInto,
  onFinish,
  onStepBack,
  onToggleExplainMode,
  onTranslateToC,
  onToggleLang,
  onToggleTheme,
  onChangeCodeFont,
  onChangeCodeSize,
  onChangeCodeLeading,
}: ToolbarProps) {
  const isStopped = gdbStatus === 'exploded' || gdbStatus === 'defused' || gdbStatus === 'halted';
  const [fontMenuOpen, setFontMenuOpen] = useState(false);
  const [presetMenuOpen, setPresetMenuOpen] = useState(false);
  const fontMenuRef = useRef<HTMLDivElement>(null);
  const presetMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!fontMenuOpen && !presetMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (fontMenuRef.current && !fontMenuRef.current.contains(e.target as Node)) {
        setFontMenuOpen(false);
      }
      if (presetMenuRef.current && !presetMenuRef.current.contains(e.target as Node)) {
        setPresetMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [fontMenuOpen, presetMenuOpen]);

  const activePresetLabel =
    activePresetId === 'custom'
      ? lang === 'zh'
        ? '自定义'
        : 'Custom'
      : (() => {
          const p = BOMB_PRESETS.find((item) => item.id === activePresetId);
          return p ? (lang === 'zh' ? p.titleZh : p.titleEn) : 'Bomb-Phase 1';
        })();

  return (
    <header className="relative z-30 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-pane)]/90 px-3 py-2 backdrop-blur-md select-none">
      {/* Left: macOS/Debian Window Identity + Preset & Paste */}
      <div className="flex items-center gap-2.5">
        <div className="hidden sm:flex items-center gap-1.5 pr-1">
          <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57] border border-black/10" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e] border border-black/10" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#28c840] border border-black/10" />
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">
            BombScope
          </span>
          <span className="hidden md:inline-block rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
            x86-64 GDB
          </span>
        </div>

        <div className="h-4 w-px bg-[var(--border-hairline)]" />

        {/* Custom macOS/Debian Preset Dropdown (never traps Space/ArrowRight focus) */}
        <div className="relative" ref={presetMenuRef}>
          <button
            type="button"
            aria-label={lang === 'zh' ? '选择示例关卡' : 'Select Preset'}
            aria-expanded={presetMenuOpen}
            onClick={() => setPresetMenuOpen((v) => !v)}
            className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
          >
            <span>{activePresetLabel}</span>
            <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          </button>

          {presetMenuOpen && (
            <div
              role="menu"
              aria-label={lang === 'zh' ? '选择示例关卡' : 'Select Preset'}
              className="absolute left-0 mt-1.5 w-44 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-pane)] p-1 shadow-xl z-50"
            >
              {BOMB_PRESETS.map((p) => {
                const selected = activePresetId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={selected}
                    onClick={(e) => {
                      setPresetMenuOpen(false);
                      e.currentTarget.blur();
                      onSelectPreset(p.id);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition ${
                      selected
                        ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                        : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    <span>{lang === 'zh' ? p.titleZh : p.titleEn}</span>
                    {selected && <Check className="h-3.5 w-3.5" />}
                  </button>
                );
              })}
              <div className="my-1 h-px bg-[var(--border-hairline)]" />
              <button
                type="button"
                role="menuitemradio"
                aria-checked={activePresetId === 'custom'}
                onClick={(e) => {
                  setPresetMenuOpen(false);
                  e.currentTarget.blur();
                  onSelectPreset('custom');
                }}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition ${
                  activePresetId === 'custom'
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <span>{lang === 'zh' ? '自定义' : 'Custom'}</span>
                {activePresetId === 'custom' && <Check className="h-3.5 w-3.5" />}
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenPaste}
          className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-pane)] px-2.5 text-xs font-medium text-[var(--text-primary)] shadow-[0_1px_1px_rgba(0,0,0,0.03)] transition hover:bg-[var(--bg-hover)] active:scale-[0.98]"
        >
          <ClipboardPaste className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
          <span>{lang === 'zh' ? '粘贴汇编' : 'Paste Asm'}</span>
        </button>
      </div>

      {/* Center: Primary Web GDB Controls */}
      <div
        role="toolbar"
        aria-label="GDB Controls"
        className="flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5"
      >
        <button
          type="button"
          onClick={onRestart}
          title={lang === 'zh' ? '重置并重新运行 (r / run)' : 'Restart execution (run)'}
          className="inline-flex h-6.5 items-center gap-1 rounded-md px-2 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-pane)] hover:shadow-xs"
        >
          <RotateCcw className="h-3.5 w-3.5 text-slate-600 dark:text-slate-300" />
          <span>{lang === 'zh' ? '重置' : 'Run'}</span>
        </button>

        <button
          type="button"
          onClick={onContinue}
          disabled={isStopped}
          title={lang === 'zh' ? '继续执行直到断点 (快捷键: Space 空格)' : 'Continue to next breakpoint (Space)'}
          className="inline-flex h-6.5 items-center gap-1 rounded-md px-2 text-xs font-medium text-emerald-700 dark:text-emerald-300 transition hover:bg-[var(--bg-pane)] hover:shadow-xs disabled:opacity-40"
        >
          <Play className="h-3.5 w-3.5 fill-current" />
          <span>{lang === 'zh' ? '继续' : 'Continue'}</span>
          <kbd className="rounded border border-emerald-300/70 bg-emerald-50/80 px-1 py-0 font-mono-code text-[10px] font-medium text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            Space
          </kbd>
        </button>

        <div className="h-4 w-px bg-[var(--border-hairline)]" />

        <button
          type="button"
          onClick={onStepOver}
          disabled={isStopped}
          title={lang === 'zh' ? '单步步过，不进入 call (快捷键: → 方向键)' : 'Step over call (ArrowRight →)'}
          className="inline-flex h-6.5 items-center gap-1 rounded-md px-2 text-xs font-semibold text-blue-700 dark:text-blue-300 transition hover:bg-[var(--bg-pane)] hover:shadow-xs disabled:opacity-40"
        >
          <ArrowRight className="h-3.5 w-3.5" />
          <span>ni</span>
          <kbd className="rounded border border-blue-300/70 bg-blue-50/80 px-1 py-0 font-mono-code text-[10px] font-medium text-blue-700 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
            →
          </kbd>
        </button>

        <button
          type="button"
          onClick={onStepInto}
          disabled={isStopped}
          title={lang === 'zh' ? '单步步入，进入 call (si)' : 'Step into call (si)'}
          className="inline-flex h-6.5 items-center gap-1 rounded-md px-2 text-xs font-semibold text-violet-700 dark:text-violet-300 transition hover:bg-[var(--bg-pane)] hover:shadow-xs disabled:opacity-40"
        >
          <ArrowDownRight className="h-3.5 w-3.5" />
          <span>si</span>
        </button>

        <button
          type="button"
          onClick={onFinish}
          disabled={isStopped}
          title={lang === 'zh' ? '跳出当前函数 (finish)' : 'Step out of function (finish)'}
          className="inline-flex h-6.5 items-center gap-1 rounded-md px-2 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-pane)] hover:shadow-xs disabled:opacity-40"
        >
          <ArrowUpRight className="h-3.5 w-3.5" />
          <span>finish</span>
        </button>

        <button
          type="button"
          onClick={onStepBack}
          disabled={!canStepBack}
          title={lang === 'zh' ? '回退上一步状态' : 'Step back 1 instruction'}
          className="inline-flex h-6.5 items-center gap-1 rounded-md px-2 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-pane)] hover:shadow-xs disabled:opacity-35"
        >
          <Undo2 className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">{lang === 'zh' ? '回退' : 'Back'}</span>
        </button>
      </div>

      {/* Right: Explain Toggle, Translate to C, Theme & Lang */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          aria-pressed={explainMode}
          onClick={onToggleExplainMode}
          title={
            lang === 'zh'
              ? '开启后，点击汇编中的任意寄存器、地址或指令即可弹出含义解释'
              : 'Toggle click-to-explain mode for registers, addresses, and instructions'
          }
          className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition active:scale-[0.98] ${
            explainMode
              ? 'border-amber-400/70 bg-amber-50 text-amber-800 shadow-xs dark:border-amber-500/50 dark:bg-amber-950/50 dark:text-amber-200'
              : 'border-[var(--border-hairline)] bg-[var(--bg-pane)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>
            {lang === 'zh'
              ? `解释模式: ${explainMode ? '开' : '关'}`
              : `Explain: ${explainMode ? 'ON' : 'OFF'}`}
          </span>
        </button>

        <button
          type="button"
          aria-pressed={showCPane}
          onClick={onTranslateToC}
          className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition active:scale-[0.98] ${
            showCPane
              ? 'border-blue-600 bg-blue-600 text-white shadow-xs hover:bg-blue-700'
              : 'border-[var(--border-hairline)] bg-[var(--bg-pane)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
          }`}
        >
          <Code2 className="h-3.5 w-3.5" />
          <span>{lang === 'zh' ? '一键转 C' : 'Decompile C'}</span>
        </button>

        {/* Font & Typography Popover */}
        <div className="relative" ref={fontMenuRef}>
          <button
            type="button"
            aria-expanded={fontMenuOpen}
            onClick={() => setFontMenuOpen((v) => !v)}
            title={lang === 'zh' ? '调节代码字体、字号与行距' : 'Adjust code font & size'}
            className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs font-medium transition ${
              fontMenuOpen
                ? 'border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                : 'border-[var(--border-hairline)] bg-[var(--bg-pane)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <Type className="h-3.5 w-3.5" />
            <span className="font-mono-code text-[11px]">{codeSize}px</span>
          </button>

          {fontMenuOpen && (
            <div className="absolute right-0 mt-1.5 w-68 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-pane)] p-3 shadow-xl z-50 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  {lang === 'zh' ? '代码排版设置' : 'Typography'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onChangeCodeFont('jetbrains');
                    onChangeCodeSize(13);
                    onChangeCodeLeading(1.7);
                  }}
                  className="text-[11px] text-blue-600 hover:underline dark:text-blue-400"
                >
                  {lang === 'zh' ? '恢复默认' : 'Reset'}
                </button>
              </div>

              {/* Font Family */}
              <div className="space-y-1">
                <div className="text-[11px] font-medium text-[var(--text-muted)]">
                  {lang === 'zh' ? '等宽字体' : 'Monospace Font'}
                </div>
                <div className="grid grid-cols-1 gap-1">
                  {(
                    [
                      ['jetbrains', 'JetBrains Mono', '清晰锐利 · 推荐'],
                      ['ibm', 'IBM Plex Mono', 'Debian 工程风'],
                      ['system', 'Cascadia / Consolas', '系统默认等宽'],
                    ] as const
                  ).map(([id, label, desc]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onChangeCodeFont(id)}
                      className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs transition ${
                        codeFont === id
                          ? 'border-blue-500 bg-blue-50/70 text-blue-800 dark:bg-blue-950/50 dark:text-blue-200'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <span className="font-medium">{label}</span>
                      <span className="text-[10px] text-[var(--text-muted)]">{desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Font Size */}
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-[var(--text-muted)]">
                  {lang === 'zh' ? '代码字号' : 'Font Size'}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Decrease font size"
                    onClick={() => onChangeCodeSize(Math.max(11, codeSize - 0.5))}
                    className="inline-flex h-6 w-6 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="w-12 text-center font-mono-code text-xs font-semibold text-[var(--text-primary)]">
                    {codeSize}px
                  </span>
                  <button
                    type="button"
                    aria-label="Increase font size"
                    onClick={() => onChangeCodeSize(Math.min(18, codeSize + 0.5))}
                    className="inline-flex h-6 w-6 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>

              {/* Line Height */}
              <div className="space-y-1">
                <div className="text-[11px] font-medium text-[var(--text-muted)]">
                  {lang === 'zh' ? '行间距' : 'Line Height'}
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      [1.5, lang === 'zh' ? '紧凑' : 'Tight'],
                      [1.7, lang === 'zh' ? '标准' : 'Normal'],
                      [1.9, lang === 'zh' ? '舒展' : 'Relaxed'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => onChangeCodeLeading(val)}
                      className={`rounded-md border py-1 text-[11px] font-medium transition ${
                        Math.abs(codeLeading - val) < 0.05
                          ? 'border-blue-500 bg-blue-50/70 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      {label} ({val})
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleLang}
          title="Switch Language / 切换语言"
          className="inline-flex h-7 w-8 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-pane)] text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-hover)]"
        >
          <Languages className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          title={lang === 'zh' ? '切换浅色/深色主题' : 'Toggle Light/Dark theme'}
          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-pane)] text-[var(--text-secondary)] transition hover:bg-[var(--bg-hover)]"
        >
          {theme === 'light' ? (
            <Moon className="h-3.5 w-3.5" />
          ) : (
            <Sun className="h-3.5 w-3.5" />
          )}
        </button>
      </div>
    </header>
  );
}
