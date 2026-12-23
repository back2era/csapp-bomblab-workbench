import { useEffect, useMemo, useState } from 'react';
import { AssemblyPane } from './components/AssemblyPane';
import { CPane } from './components/CPane';
import { ExplainPopover } from './components/ExplainPopover';
import { GdbInspector } from './components/GdbInspector';
import { PasteModal } from './components/PasteModal';
import { ScopeLegend } from './components/ScopeLegend';
import { Toolbar } from './components/Toolbar';
import type { CodeFontId } from './components/Toolbar';
import { analyzeProgram } from './core/analyzer';
import { decompileToC } from './core/decompiler';
import { explainCToken, explainToken } from './core/explainer';
import { BOMB_PRESETS } from './core/presets';
import { formatHex } from './core/registers';
import {
  continueExecution,
  createGdbSession,
  finishFunction,
  resetSession,
  stepBack,
  stepInstruction,
  stepOver,
  toggleBreakpoint,
} from './core/simulator';
import type { GdbSession } from './core/simulator';
import type {
  AnalyzedInstruction,
  AsmToken,
  CLine,
  Language,
  RodataEntry,
  ThemeMode,
} from './core/types';

export function App() {
  const initialPreset = BOMB_PRESETS[0];

  const [lang, setLang] = useState<Language>('zh');
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [activePresetId, setActivePresetId] = useState<string>(initialPreset.id);
  const [assemblyText, setAssemblyText] = useState<string>(initialPreset.assembly);
  const [rodata, setRodata] = useState<RodataEntry[]>(initialPreset.rodata);

  const [explainMode, setExplainMode] = useState<boolean>(true);
  const [showCPane, setShowCPane] = useState<boolean>(false);
  const [showPasteModal, setShowPasteModal] = useState<boolean>(false);

  const [codeFont, setCodeFont] = useState<CodeFontId>(() => {
    const saved = localStorage.getItem('bombscope-font');
    return saved === 'ibm' || saved === 'system' ? saved : 'jetbrains';
  });
  const [codeSize, setCodeSize] = useState<number>(() => {
    const saved = Number(localStorage.getItem('bombscope-size'));
    return Number.isFinite(saved) && saved >= 11 && saved <= 18 ? saved : 13;
  });
  const [codeLeading, setCodeLeading] = useState<number>(() => {
    const saved = Number(localStorage.getItem('bombscope-leading'));
    return Number.isFinite(saved) && saved >= 1.4 && saved <= 2.1 ? saved : 1.7;
  });

  const [hoveredScopeId, setHoveredScopeId] = useState<string | null>(null);
  const [hoveredAddresses, setHoveredAddresses] = useState<string[]>([]);
  const [selectedToken, setSelectedToken] = useState<
    | {
        source: 'asm';
        key: string;
        token: AsmToken;
        inst: AnalyzedInstruction;
      }
    | {
        source: 'c';
        key: string;
        tokenText: string;
        line: CLine;
      }
    | null
  >(null);

  const program = useMemo(() => analyzeProgram(assemblyText), [assemblyText]);

  const [session, setSession] = useState<GdbSession>(() =>
    createGdbSession(program, initialPreset.defaultInput, initialPreset.rodata),
  );

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
  }, [theme]);

  // Sync typography CSS variables and persist user choice
  useEffect(() => {
    const root = document.documentElement;
    const monoStack =
      codeFont === 'jetbrains'
        ? "'JetBrains Mono', ui-monospace, 'SF Mono', 'Cascadia Mono', Consolas, monospace"
        : codeFont === 'ibm'
          ? "'IBM Plex Mono', ui-monospace, 'SF Mono', 'Cascadia Mono', Consolas, monospace"
          : "ui-monospace, 'SF Mono', 'Cascadia Mono', Consolas, monospace";
    root.style.setProperty('--mono', monoStack);
    root.style.setProperty('--code-size', `${codeSize}px`);
    root.style.setProperty('--code-line-height', String(codeLeading));
    localStorage.setItem('bombscope-font', codeFont);
    localStorage.setItem('bombscope-size', String(codeSize));
    localStorage.setItem('bombscope-leading', String(codeLeading));
  }, [codeFont, codeSize, codeLeading]);

  const decompiled = useMemo(
    () => decompileToC(program, rodata, lang),
    [program, rodata, lang],
  );

  const activePreset = useMemo(
    () => BOMB_PRESETS.find((p) => p.id === activePresetId),
    [activePresetId],
  );

  const currentRipHex = formatHex(session.snapshot.regs.rip);
  const highlightedAddressSet = useMemo(
    () => new Set(hoveredAddresses),
    [hoveredAddresses],
  );

  const liveExplanation = useMemo(() => {
    if (!explainMode || !selectedToken) return null;
    if (selectedToken.source === 'c') {
      return explainCToken(
        selectedToken.tokenText,
        selectedToken.line,
        decompiled.vars,
        session.snapshot,
        program,
        rodata,
      );
    }
    const latestInst =
      program.byAddress.get(selectedToken.inst.address) ?? selectedToken.inst;
    return explainToken(selectedToken.token, latestInst, session.snapshot, program);
  }, [explainMode, selectedToken, decompiled.vars, program, rodata, session.snapshot]);

  const loadNewProgram = (
    nextAsm: string,
    nextInput: string,
    nextRodata: RodataEntry[],
    presetId: string,
  ) => {
    const nextProg = analyzeProgram(nextAsm);
    setActivePresetId(presetId);
    setAssemblyText(nextAsm);
    setRodata(nextRodata);
    setSelectedToken(null);
    setSession(createGdbSession(nextProg, nextInput, nextRodata));
  };

  const handleSelectPreset = (id: string) => {
    if (id === 'custom') {
      loadNewProgram('', '', [], 'custom');
      setShowPasteModal(true);
      return;
    }
    const preset = BOMB_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    loadNewProgram(preset.assembly, preset.defaultInput, preset.rodata, preset.id);
  };

  const handleApplyPaste = (
    nextAsm: string,
    nextInput: string,
    nextRodata: RodataEntry[],
  ) => {
    loadNewProgram(nextAsm, nextInput, nextRodata, 'custom');
    setShowPasteModal(false);
  };

  const handleToggleExplainMode = () => {
    setExplainMode((prev) => {
      if (prev) setSelectedToken(null);
      return !prev;
    });
  };

  // Keyboard shortcuts (capture phase): ArrowRight -> ni, Space -> Continue, Escape -> close dialogs
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedToken(null);
        setShowPasteModal(false);
        return;
      }
      if (showPasteModal || e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowRight' || e.code === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        setSession((s) => stepOver(s));
      } else if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        setSession((s) => continueExecution(s));
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [showPasteModal]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[var(--bg-app)] text-[var(--text-primary)]">
      <Toolbar
        lang={lang}
        theme={theme}
        activePresetId={activePresetId}
        gdbStatus={session.snapshot.status}
        canStepBack={session.history.length > 0}
        explainMode={explainMode}
        showCPane={showCPane}
        codeFont={codeFont}
        codeSize={codeSize}
        codeLeading={codeLeading}
        onSelectPreset={handleSelectPreset}
        onOpenPaste={() => setShowPasteModal(true)}
        onRestart={() => setSession((s) => resetSession(s))}
        onContinue={() => setSession((s) => continueExecution(s))}
        onStepOver={() => setSession((s) => stepOver(s))}
        onStepInto={() => setSession((s) => stepInstruction(s))}
        onFinish={() => setSession((s) => finishFunction(s))}
        onStepBack={() => setSession((s) => stepBack(s))}
        onToggleExplainMode={handleToggleExplainMode}
        onTranslateToC={() => setShowCPane((v) => !v)}
        onToggleLang={() => setLang((l) => (l === 'zh' ? 'en' : 'zh'))}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onChangeCodeFont={setCodeFont}
        onChangeCodeSize={setCodeSize}
        onChangeCodeLeading={setCodeLeading}
      />

      <ScopeLegend
        scopes={program.scopes}
        lang={lang}
        hoveredScopeId={hoveredScopeId}
        onHoverScope={setHoveredScopeId}
        explainMode={explainMode}
      />

      {/* Main Split Workspace */}
      <main
        className={`grid min-h-0 flex-1 grid-cols-1 ${
          showCPane
            ? 'lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_350px]'
            : 'lg:grid-cols-[minmax(0,1fr)_360px]'
        }`}
      >
        <AssemblyPane
          program={program}
          lang={lang}
          currentRipHex={currentRipHex}
          breakpoints={session.breakpoints}
          explainMode={explainMode}
          selectedTokenKey={selectedToken?.key ?? null}
          hoveredScopeId={hoveredScopeId}
          highlightedAddresses={highlightedAddressSet}
          onToggleBreakpoint={(addr) => setSession((s) => toggleBreakpoint(s, addr))}
          onSelectToken={(token, inst, key) =>
            setSelectedToken((prev) =>
              prev?.key === key ? null : { source: 'asm', key, token, inst },
            )
          }
          onHoverAddresses={setHoveredAddresses}
          onOpenPaste={() => setShowPasteModal(true)}
        />

        {showCPane && (
          <CPane
            decompiled={decompiled}
            lang={lang}
            currentRipHex={currentRipHex}
            explainMode={explainMode}
            selectedTokenKey={selectedToken?.key ?? null}
            hoveredScopeId={hoveredScopeId}
            highlightedAddresses={highlightedAddressSet}
            onHoverAddresses={setHoveredAddresses}
            onSelectCToken={(tokenText, line, key) =>
              setSelectedToken((prev) =>
                prev?.key === key ? null : { source: 'c', key, tokenText, line },
              )
            }
          />
        )}

        <GdbInspector
          session={session}
          lang={lang}
          answerHint={
            activePreset
              ? lang === 'zh'
                ? activePreset.answerHintZh
                : activePreset.answerHintEn
              : undefined
          }
          onApplyInput={(newInput) => setSession((s) => resetSession(s, newInput))}
          onToggleBreakpoint={(addr) => setSession((s) => toggleBreakpoint(s, addr))}
        />
      </main>

      {liveExplanation && (
        <ExplainPopover
          explanation={liveExplanation}
          lang={lang}
          onClose={() => setSelectedToken(null)}
        />
      )}

      {showPasteModal && (
        <PasteModal
          lang={lang}
          initialAssembly={assemblyText}
          initialInput={session.inputText}
          initialRodata={rodata}
          onClose={() => setShowPasteModal(false)}
          onApply={handleApplyPaste}
        />
      )}
    </div>
  );
}

export default App;
