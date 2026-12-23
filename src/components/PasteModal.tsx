import { Upload, X } from 'lucide-react';
import { useRef, useState } from 'react';
import type { Language, RodataEntry } from '../core/types';

interface PasteModalProps {
  lang: Language;
  initialAssembly: string;
  initialInput: string;
  initialRodata: RodataEntry[];
  onClose: () => void;
  onApply: (assembly: string, input: string, rodata: RodataEntry[]) => void;
}

function serializeRodata(entries: RodataEntry[]): string {
  return entries
    .map((e) => `${e.address} | ${e.kind} | ${e.value}`)
    .join('\n');
}

function parseRodataLines(raw: string): RodataEntry[] {
  const result: RodataEntry[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split('|').map((s) => s.trim());
    if (parts.length >= 3) {
      const kind =
        parts[1] === 'int32_array' || parts[1] === 'int64_array'
          ? parts[1]
          : 'string';
      result.push({
        address: parts[0],
        kind,
        value: parts.slice(2).join(' | '),
      });
    } else if (parts.length === 2) {
      result.push({
        address: parts[0],
        kind: 'string',
        value: parts[1],
      });
    }
  }
  return result;
}

export function PasteModal({
  lang,
  initialAssembly,
  initialInput,
  initialRodata,
  onClose,
  onApply,
}: PasteModalProps) {
  const [asmText, setAsmText] = useState(initialAssembly);
  const [inputText, setInputText] = useState(initialInput);
  const [rodataText, setRodataText] = useState(() => serializeRodata(initialRodata));
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setAsmText(text);
    e.target.value = '';
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onApply(asmText, inputText, parseRodataLines(rodataText));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-xs">
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-pane)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              {lang === 'zh'
                ? '自定义汇编：粘贴或上传文件 (objdump -d / gdb disas)'
                : 'Custom Assembly: Paste or Upload (objdump -d / gdb disas)'}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              {lang === 'zh'
                ? '支持直接粘贴 objdump -d / GDB disassemble 输出，或上传 .s / .asm / .txt 文本文件'
                : 'Paste objdump -d / gdb disassemble output or upload a .s / .asm / .txt file'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                {lang === 'zh' ? '汇编代码 (x86 / x86-64 AT&T)' : 'Assembly Code'}
              </label>
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".s,.asm,.txt,.dump,.disas,text/plain"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <Upload className="h-3 w-3 text-blue-600 dark:text-blue-400" />
                  <span>{lang === 'zh' ? '从文件上传' : 'Upload File'}</span>
                </button>
              </div>
            </div>
            <textarea
              value={asmText}
              onChange={(e) => setAsmText(e.target.value)}
              rows={12}
              spellCheck={false}
              placeholder="0000000000400ee0 <phase_1>:&#10;  400ee0: 48 83 ec 08   sub $0x8,%rsp&#10;  ..."
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-2.5 font-mono-code text-xs text-[var(--text-primary)] outline-none focus:border-blue-500"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                {lang === 'zh'
                  ? '程序输入 (Bomb stdin / %rdi 字符串)'
                  : 'Program Input (stdin / %rdi)'}
              </label>
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-1.5 font-mono-code text-xs text-[var(--text-primary)] outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                {lang === 'zh'
                  ? '只读/全局内存区 .rodata（选填，每行: 地址 | 类型 | 内容）'
                  : '.rodata / .data Memory (optional, addr | type | value)'}
              </label>
              <textarea
                value={rodataText}
                onChange={(e) => setRodataText(e.target.value)}
                rows={3}
                spellCheck={false}
                placeholder="0x80497c0 | string | Public speaking is very easy."
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-2 font-mono-code text-[11px] text-[var(--text-primary)] outline-none focus:border-blue-500"
              />
              <p className="mt-1 text-[10.5px] leading-snug text-[var(--text-muted)]">
                {lang === 'zh'
                  ? '说明：纯文本汇编只包含地址（如 $0x80497c0），不包含该地址存放的字符串/跳转表/链表节点。内置 6 个 Bomb-Phase 已自动填好此区；自己粘贴新汇编时可按需补充。'
                  : 'Disassembly text only has addresses (like $0x80497c0), not the strings/tables stored there. Built-in Bomb-Phase 1..6 pre-fill this automatically.'}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-4 py-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-pane)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            {lang === 'zh' ? '取消' : 'Cancel'}
          </button>
          <button
            type="submit"
            className="rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            {lang === 'zh' ? '识别并加载到 Web GDB' : 'Parse & Load into GDB'}
          </button>
        </div>
      </form>
    </div>
  );
}
