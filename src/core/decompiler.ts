import { lookupRegister } from './registers';
import type {
  AnalyzedInstruction,
  AsmFunction,
  CLine,
  CVarInfo,
  CodeScope,
  DecompileResult,
  Language,
  ParsedProgram,
  RegisterName,
  RodataEntry,
  ScopeColorId,
  ScopeKind,
} from './types';

function parseHexOrDec(raw: string): number | null {
  const s = raw.trim().replace(/^\$/, '');
  if (!s) return null;
  const neg = s.startsWith('-');
  const body = neg || s.startsWith('+') ? s.slice(1) : s;
  let n = NaN;
  if (/^0x[0-9a-fA-F]+$/i.test(body)) n = parseInt(body, 16);
  else if (/^[0-9]+$/.test(body)) n = parseInt(body, 10);
  if (Number.isNaN(n)) return null;
  return neg ? -n : n;
}

function formatConst(raw: string, rodataMap: Map<string, string>): string {
  const clean = raw.trim().replace(/^\$/, '');
  const n = parseHexOrDec(clean);
  if (n !== null) {
    const hexKey = '0x' + (n >>> 0).toString(16);
    const hexKey64 = '0x' + n.toString(16);
    const str = rodataMap.get(hexKey) ?? rodataMap.get(hexKey64);
    if (str !== undefined) {
      return JSON.stringify(str);
    }
    if (n >= 0x20 && n <= 0x7e && clean.startsWith('0x') && n > 9) {
      return `${n} /* 0x${n.toString(16)} */`;
    }
    if (Math.abs(n) > 4096) {
      return `0x${(n >>> 0).toString(16)}`;
    }
    return String(n);
  }
  return clean;
}

function invertCond(cond: string): string {
  const map: Record<string, string> = {
    '==': '!=',
    '!=': '==',
    '<': '>=',
    '<=': '>',
    '>': '<=',
    '>=': '<',
    '(unsigned)<': '(unsigned)>=',
    '(unsigned)<=': '(unsigned)>',
    '(unsigned)>': '(unsigned)<=',
    '(unsigned)>=': '(unsigned)<',
  };
  return map[cond] ?? `!(${cond})`;
}

function jumpCondToOp(mnemonic: string): { op: string; unsigned?: boolean } {
  const cond = mnemonic.slice(1);
  switch (cond) {
    case 'e':
    case 'z':
      return { op: '==' };
    case 'ne':
    case 'nz':
      return { op: '!=' };
    case 'g':
    case 'nle':
      return { op: '>' };
    case 'ge':
    case 'nl':
      return { op: '>=' };
    case 'l':
    case 'nge':
      return { op: '<' };
    case 'le':
    case 'ng':
      return { op: '<=' };
    case 'a':
    case 'nbe':
      return { op: '>', unsigned: true };
    case 'ae':
    case 'nb':
    case 'nc':
      return { op: '>=', unsigned: true };
    case 'b':
    case 'nae':
    case 'c':
      return { op: '<', unsigned: true };
    case 'be':
    case 'na':
      return { op: '<=', unsigned: true };
    case 's':
      return { op: '< 0' };
    case 'ns':
      return { op: '>= 0' };
    default:
      return { op: cond };
  }
}

function isSimplePrologueEpilogue(inst: AnalyzedInstruction): boolean {
  const m = inst.mnemonic;
  if (m === 'endbr64' || m === 'nop') return true;
  if (
    (m === 'push' || m === 'pushq' || m === 'pushl' || m === 'pop' || m === 'popq' || m === 'popl') &&
    inst.operands[0]
  ) {
    const r = lookupRegister(inst.operands[0])?.canonical;
    // In 32-bit cdecl, pushl %eax/%edx is passing an argument before `call`, NOT prologue!
    if (
      r === 'rbp' ||
      r === 'rbx' ||
      r === 'r12' ||
      r === 'r13' ||
      r === 'r14' ||
      r === 'r15' ||
      ((m === 'pushl' || m === 'popl') && (r === 'rsi' || r === 'rdi'))
    ) {
      return true;
    }
  }
  if ((m === 'sub' || m === 'subq' || m === 'subl' || m === 'add' || m === 'addq' || m === 'addl') && inst.operands.length === 2) {
    const dst = lookupRegister(inst.operands[1])?.canonical;
    if (dst === 'rsp') return true;
  }
  if ((m === 'mov' || m === 'movq' || m === 'movl') && inst.operands.length === 2) {
    const src = lookupRegister(inst.operands[0] ?? '')?.canonical;
    const dst = lookupRegister(inst.operands[1] ?? '')?.canonical;
    if ((src === 'rsp' && dst === 'rbp') || (src === 'rbp' && dst === 'rsp')) return true;
    if (src && src === dst) return true; // alignment NOP like movl %esi, %esi
  }
  if (m === 'leal' || m === 'lea') {
    const src = inst.operands[0]?.replace(/\s+/g, '');
    const dst = lookupRegister(inst.operands[1] ?? '')?.canonical;
    if (dst === 'rsp') return true; // leal -0x18(%ebp), %esp
    if (src === '(%esi)' && dst === 'rsi') return true; // GCC 32-bit align NOP
  }
  if (m === 'leave') return true;
  return false;
}

class ExprTracker {
  private regs = new Map<RegisterName, string>();
  private stackSlots = new Map<string, string>();
  private rodataMap: Map<string, string>;
  private slotCounter = 0;

  private fnName: string;
  private varMap: Record<string, CVarInfo>;

  constructor(
    fnName: string,
    rodataMap: Map<string, string>,
    varMap: Record<string, CVarInfo>,
  ) {
    this.fnName = fnName;
    this.rodataMap = rodataMap;
    this.varMap = varMap;

    const regParam = (name: string, asmRef: string, baseReg: RegisterName, zh: string, en: string) => {
      this.registerVar({
        name,
        kind: 'param',
        asmRef,
        baseReg,
        hintZh: zh,
        hintEn: en,
      });
    };

    if (/^phase_\d+/i.test(fnName)) {
      this.regs.set('rdi', 'input');
      regParam('input', '%rdi / 0x8(%ebp)', 'rdi', '当前 Bomb 关卡输入的整行字符串指针 (`char *input`)。', 'Input string pointer (`char *input`) passed to the phase.');
    } else {
      this.regs.set('rdi', 'arg1');
      regParam('arg1', '%rdi / 0x8(%ebp)', 'rdi', '函数的第 1 个传入参数。', '1st argument passed to this function.');
    }
    this.regs.set('rsi', 'arg2');
    this.regs.set('rdx', 'arg3');
    this.regs.set('rcx', 'arg4');
    this.regs.set('r8', 'arg5');
    this.regs.set('r9', 'arg6');
    this.regs.set('rsp', 'sp');
    this.regs.set('rbp', 'fp');

    regParam('arg2', '%rsi / 0xc(%ebp)', 'rsi', '函数的第 2 个传入参数。', '2nd argument passed to this function.');
    regParam('arg3', '%rdx / 0x10(%ebp)', 'rdx', '函数的第 3 个传入参数。', '3rd argument passed to this function.');
    regParam('arg4', '%rcx / 0x14(%ebp)', 'rcx', '函数的第 4 个传入参数。', '4th argument passed to this function.');

    this.registerVar({
      name: 'res',
      kind: 'register',
      asmRef: '%eax / %rax',
      baseReg: 'rax',
      hintZh: '临时结果与函数返回值变量，对应汇编累加器寄存器 `%eax` / `%rax`。',
      hintEn: 'Temporary result / return value variable mapped to `%eax` / `%rax`.',
    });

    const regVars: Array<[RegisterName, string, string]> = [
      ['rbx', '%ebx / %rbx', '通用基址寄存器，常在循环中充当循环变量 `i`/`j` 或数组/链表指针。'],
      ['rdi', '%edi / %rdi', '寄存器变量（在 phase_6 中常充当外层循环下标 `i`）。'],
      ['rsi', '%esi / %rsi', '寄存器变量（在链表/数组循环中常充当当前指针 `p`）。'],
      ['rdx', '%edx / %rdx', '通用数据/偏移寄存器。'],
      ['rcx', '%ecx / %rcx', '通用计数/数组基址寄存器。'],
      ['rbp', '%ebp / %rbp', '基址寄存器（或 64 位代码中的循环内层计数变量）。'],
      ['r12', '%r12d / %r12', '被调用者保存的局部变量寄存器（跨函数调用不丢失，常作累加和）。'],
      ['r13', '%r13d / %r13', '被调用者保存的局部变量寄存器。'],
      ['r14', '%r14d / %r14', '被调用者保存的局部变量寄存器。'],
      ['r15', '%r15d / %r15', '被调用者保存的局部变量寄存器。'],
    ];
    for (const [canon, ref, zh] of regVars) {
      this.registerVar({
        name: canon,
        kind: 'register',
        asmRef: ref,
        baseReg: canon,
        hintZh: `对应汇编寄存器 \`${ref}\`：${zh}`,
        hintEn: `Mapped to assembly register \`${ref}\`.`,
      });
    }
  }

  registerVar(info: CVarInfo) {
    const key = `${this.fnName}:${info.name}`;
    const existing = this.varMap[key];
    this.varMap[key] = existing ? { ...existing, ...info } : info;
  }

  annotateVar(name: string, hintZh: string, hintEn: string) {
    const key = `${this.fnName}:${name}`;
    if (this.varMap[key]) {
      this.varMap[key] = { ...this.varMap[key], hintZh, hintEn };
    }
  }

  getReg(raw: string): string {
    const info = lookupRegister(raw);
    if (!info) return raw;
    return this.regs.get(info.canonical) ?? info.canonical;
  }

  setReg(raw: string, expr: string) {
    const info = lookupRegister(raw);
    if (!info) return;
    this.regs.set(info.canonical, expr);
  }

  nameForMem(op: string): string {
    const clean = op.trim();
    const existing = this.stackSlots.get(clean);
    if (existing) return existing;

    // Recognize rsp/rbp offsets -> readable local names
    const m = clean.match(/^([+-]?(?:0x)?[0-9a-fA-F]*)\(([^,)]+)(?:,([^,)]+)(?:,([1248]))?)?\)$/);
    if (m) {
      const [, dispRaw, baseRaw, idxRaw] = m;
      const baseCanon = lookupRegister(baseRaw)?.canonical;
      if (baseCanon === 'rsp' || baseCanon === 'rbp') {
        if (!idxRaw) {
          const disp = dispRaw ? parseHexOrDec(dispRaw) ?? 0 : 0;
          if (baseCanon === 'rbp' && disp === 8) {
            return /^phase_\d+/i.test(this.fnName) ? 'input' : 'arg1';
          }
          if (baseCanon === 'rbp' && disp === 12) return 'arg2';
          const label = disp === 0 ? 'v0' : disp < 0 ? `v_${Math.abs(disp)}` : `v_${disp}`;
          this.stackSlots.set(clean, label);
          const signDescZh = disp < 0 ? `下方 ${Math.abs(disp)} 字节` : `上方 ${disp} 字节`;
          const signDescEn = disp < 0 ? `${Math.abs(disp)} bytes below` : `${disp} bytes above`;
          this.registerVar({
            name: label,
            kind: 'stack',
            asmRef: clean,
            baseReg: baseCanon,
            stackOffset: disp,
            hintZh: `栈上局部变量（位于 \`%${baseCanon}\` ${signDescZh}），直接对应汇编操作数 \`${clean}\`。`,
            hintEn: `Stack local variable (${signDescEn} \`%${baseCanon}\`), corresponding to \`${clean}\`.`,
          });
          return label;
        }
        const idxExpr = this.getReg(idxRaw);
        return `stack[${idxExpr}]`;
      }
      if (baseCanon && idxRaw) {
        const baseName = this.getReg(baseRaw);
        const idxName = this.getReg(idxRaw);
        return `${baseName}[${idxName}]`;
      }
      if (baseCanon && !idxRaw) {
        const baseName = this.getReg(baseRaw);
        const disp = dispRaw ? parseHexOrDec(dispRaw) ?? 0 : 0;
        if (disp === 0) return `*${baseName}`;
        if (disp % 4 === 0 && disp >= 0 && disp <= 40) {
          return `${baseName}[${disp / 4}]`;
        }
        return `*(${baseName} + ${disp})`;
      }
    }

    const slot = `mem_${++this.slotCounter}`;
    this.stackSlots.set(clean, slot);
    return slot;
  }

  formatOperand(op: string): string {
    const s = op.trim();
    if (s.startsWith('$')) return formatConst(s, this.rodataMap);
    const r = lookupRegister(s);
    if (r) return this.getReg(s);
    if (s.includes('(')) return this.nameForMem(s);
    return formatConst(s, this.rodataMap);
  }

  formatLea(op: string): string {
    const m = op.match(/^([+-]?(?:0x)?[0-9a-fA-F]*)\(([^,)]*)(?:,([^,)]*)(?:,([1248]))?)?\)$/);
    if (!m) return op;
    const [, dispRaw, baseRaw, idxRaw, scaleRaw] = m;
    const disp = dispRaw ? parseHexOrDec(dispRaw) ?? 0 : 0;
    const baseCanon = baseRaw ? lookupRegister(baseRaw)?.canonical : undefined;

    if (baseCanon === 'rip') {
      const hex = '0x' + (disp >>> 0).toString(16);
      const s = this.rodataMap.get(hex);
      if (s !== undefined) return JSON.stringify(s);
      return `&rodata_${hex}`;
    }

    if (baseCanon === 'rsp' || baseCanon === 'rbp') {
      const slot = this.nameForMem(op);
      return `&${slot}`;
    }

    const parts: string[] = [];
    if (baseRaw && idxRaw && baseRaw.trim() === idxRaw.trim()) {
      const b = this.getReg(baseRaw);
      const factor = 1 + (scaleRaw ? Number(scaleRaw) : 1);
      parts.push(`${factor} * ${b}`);
    } else {
      if (baseRaw) parts.push(this.getReg(baseRaw));
      if (idxRaw) {
        const idx = this.getReg(idxRaw);
        const scale = scaleRaw ? Number(scaleRaw) : 1;
        parts.push(scale > 1 ? `${idx} * ${scale}` : idx);
      }
    }
    if (disp !== 0) {
      if (disp > 0) parts.push(String(disp));
      else return `${parts.join(' + ') || '0'} - ${Math.abs(disp)}`;
    }
    return parts.join(' + ') || '0';
  }
}

export function decompileToC(
  program: ParsedProgram,
  rodataExtra: RodataEntry[] = [],
  lang: Language = 'zh',
): DecompileResult {
  const rodataMap = new Map<string, string>();
  for (const entry of [...program.detectedStrings, ...rodataExtra]) {
    if (entry.kind === 'string') {
      rodataMap.set(entry.address.toLowerCase(), entry.value);
    }
  }

  const lines: CLine[] = [];
  const varMap: Record<string, CVarInfo> = {};
  let lineCounter = 0;

  const pushLine = (
    text: string,
    indent: number,
    refInst: AnalyzedInstruction,
    asmAddresses: string[],
    overrideScope?: CodeScope,
    comment?: string,
  ) => {
    const scopeId = overrideScope?.id ?? refInst.primaryScopeId;
    const colorId: ScopeColorId = overrideScope?.colorId ?? refInst.colorId;
    const scopeIds = overrideScope
      ? Array.from(new Set([...refInst.scopeIds, overrideScope.id]))
      : refInst.scopeIds;

    const rails: Array<{ scopeId: string; colorId: ScopeColorId; kind: ScopeKind }> =
      refInst.indentRails;

    lines.push({
      id: `c-${++lineCounter}`,
      text,
      indent,
      scopeIds,
      primaryScopeId: scopeId,
      colorId,
      indentRails: rails,
      asmAddresses,
      functionName: refInst.functionName,
      comment,
    });
  };

  const scopeById = new Map(program.scopes.map((s) => [s.id, s]));

  program.functions.forEach((fn: AsmFunction, fnIdx: number) => {
    const fnInstrs = program.instructions.filter((i) => i.functionName === fn.name);
    if (fnInstrs.length === 0) return;

    const firstInst = fnInstrs[0];
    const fnScope = scopeById.get(`fn:${fn.name}`);
    const isPhase = /^phase_\d+/i.test(fn.name);
    const sig = isPhase
      ? `void ${fn.name}(char *input) {`
      : fn.name === 'func4'
        ? program.is32Bit
          ? `int func4(int arg1) {`
          : `int func4(int arg1, int arg2, int arg3) {`
        : program.is32Bit
          ? `int ${fn.name}(int arg1, int arg2) {`
          : `long ${fn.name}(long arg1, long arg2, long arg3) {`;

    if (fnIdx > 0) {
      pushLine('', 0, firstInst, [], fnScope);
    }
    pushLine(
      sig,
      0,
      firstInst,
      [firstInst.address],
      fnScope,
      lang === 'zh' ? fnScope?.labelZh : fnScope?.labelEn,
    );

    const tracker = new ExprTracker(fn.name, rodataMap, varMap);
    const activeLoopStack: CodeScope[] = [];
    const openedLoopIds = new Set<string>();
    const loopHeaderSet = new Set<string>();
    const loopBackEdgeMap = new Map<string, CodeScope>();

    for (const s of program.scopes) {
      if (s.kind === 'loop' && s.functionName === fn.name) {
        if (s.headerAddr) loopHeaderSet.add(s.headerAddr);
        if (s.backEdgeFromAddr) loopBackEdgeMap.set(s.backEdgeFromAddr, s);
      }
    }

    let lastCmp: { lhs: string; rhs: string; addrs: string[] } | null = null;
    let lastTestZero: { expr: string; addrs: string[] } | null = null;
    let pushedArgs: string[] = [];

    const buildCondFromJump = (inst: AnalyzedInstruction, invert = false): string => {
      const { op } = jumpCondToOp(inst.mnemonic);
      const finalOp = invert ? invertCond(op) : op;
      if (lastTestZero) {
        const expr = lastTestZero.expr;
        if (inst.mnemonic === 'je' || inst.mnemonic === 'jz') {
          return invert ? `${expr} != 0` : `${expr} == 0`;
        }
        if (inst.mnemonic === 'jne' || inst.mnemonic === 'jnz') {
          return invert ? `${expr} == 0` : `${expr} != 0`;
        }
        return `${expr} ${finalOp} 0`;
      }
      if (lastCmp) {
        return `${lastCmp.lhs} ${finalOp} ${lastCmp.rhs}`;
      }
      return `cond_${inst.mnemonic}`;
    };

    const callTargetIsBomb = (addr?: string): boolean => {
      if (!addr) return false;
      const target = program.byAddress.get(addr);
      if (!target) return false;
      return (
        target.isCall &&
        (target.jumpTargetSymbol?.includes('explode_bomb') ?? false)
      );
    };

    for (let idx = 0; idx < fnInstrs.length; idx++) {
      const inst = fnInstrs[idx];

      // Enter any loop(s) whose header is this instruction
      const startingLoops = program.scopes
        .filter(
          (s) =>
            s.kind === 'loop' &&
            s.functionName === fn.name &&
            s.headerAddr === inst.address &&
            !openedLoopIds.has(s.id),
        )
        .sort((a, b) => a.depth - b.depth);

      for (const lp of startingLoops) {
        openedLoopIds.add(lp.id);
        activeLoopStack.push(lp);
        const loopComment =
          lang === 'zh'
            ? `${lp.labelZh} 开始 (${lp.headerAddr} → ${lp.backEdgeFromAddr})`
            : `${lp.labelEn} (${lp.headerAddr} → ${lp.backEdgeFromAddr})`;

        // Try extracting a friendly loop header if back-edge has a cmp
        const backInst = lp.backEdgeFromAddr
          ? program.byAddress.get(lp.backEdgeFromAddr)
          : undefined;
        let loopHeader = `do {`;
        if (backInst && backInst.isConditionalJump) {
          loopHeader = `do {`;
        }
        pushLine(
          loopHeader,
          1 + (activeLoopStack.length - 1),
          inst,
          [inst.address],
          lp,
          loopComment,
        );
      }

      const indent = 1 + activeLoopStack.length;

      if (isSimplePrologueEpilogue(inst)) {
        continue;
      }

      const m = inst.mnemonic;
      const ops = inst.operands;

      if (m === 'jmp') {
        if (ops[0]?.startsWith('*')) {
          pushLine(
            `switch (${tracker.getReg('rax')}) { /* jump table ${ops[0].slice(1)} */`,
            indent,
            inst,
            [inst.address],
          );
          continue;
        }
        if (inst.jumpTargetAddr) {
          const targetScope = loopBackEdgeMap.get(inst.address);
          if (targetScope) {
            pushLine(
              `} while (1);`,
              1 + Math.max(0, activeLoopStack.length - 1),
              inst,
              [inst.address],
              targetScope,
            );
            activeLoopStack.pop();
            continue;
          }
          const targetInst = program.byAddress.get(inst.jumpTargetAddr);
          if (targetInst && targetInst.addressNum > inst.addressNum) {
            continue;
          }
        }
      }

      if (m === 'push' || m === 'pushl' || m === 'pushq') {
        pushedArgs.push(tracker.formatOperand(ops[0]));
        continue;
      }

      if (m === 'incl' || m === 'inc' || m === 'incq') {
        const target = tracker.formatOperand(ops[0]);
        const r = lookupRegister(ops[0]);
        const name = r ? (r.canonical === 'rax' ? 'res' : r.canonical) : target;
        pushLine(`${name}++;`, indent, inst, [inst.address]);
        if (r) tracker.setReg(ops[0], name);
        continue;
      }

      if (m === 'decl' || m === 'dec' || m === 'decq') {
        const target = tracker.formatOperand(ops[0]);
        const r = lookupRegister(ops[0]);
        const name = r ? (r.canonical === 'rax' ? 'res' : r.canonical) : target;
        pushLine(`${name}--;`, indent, inst, [inst.address]);
        if (r) tracker.setReg(ops[0], name);
        continue;
      }

      if (m === 'cmp' || m === 'cmpl' || m === 'cmpq' || m === 'cmpb' || m === 'cmpw') {
        const src = tracker.formatOperand(ops[0]);
        const dst = tracker.formatOperand(ops[1]);
        lastCmp = { lhs: dst, rhs: src, addrs: [inst.address] };
        lastTestZero = null;
        continue;
      }

      if (m === 'test' || m === 'testl' || m === 'testq' || m === 'testb') {
        const a = tracker.formatOperand(ops[0]);
        const b = tracker.formatOperand(ops[1]);
        lastTestZero = {
          expr: a === b ? a : `(${a} & ${b})`,
          addrs: [inst.address],
        };
        lastCmp = null;
        continue;
      }

      // Handle loop back-edge conditional jump
      const backLoop = loopBackEdgeMap.get(inst.address);
      if (backLoop && inst.isConditionalJump) {
        const cond = buildCondFromJump(inst, false);
        const condAddrs = [
          ...(lastCmp?.addrs ?? lastTestZero?.addrs ?? []),
          inst.address,
        ];
        pushLine(
          `} while (${cond});`,
          1 + Math.max(0, activeLoopStack.length - 1),
          inst,
          condAddrs,
          backLoop,
          lang === 'zh' ? `${backLoop.labelZh} 结束条件` : `${backLoop.labelEn} condition`,
        );
        activeLoopStack.pop();
        lastCmp = null;
        lastTestZero = null;
        continue;
      }

      // Handle forward conditional jumps
      if (inst.isConditionalJump) {
        const targetInst = inst.jumpTargetAddr
          ? program.byAddress.get(inst.jumpTargetAddr)
          : undefined;
        const nextInst = fnInstrs[idx + 1];
        const condAddrs = [
          ...(lastCmp?.addrs ?? lastTestZero?.addrs ?? []),
          inst.address,
        ];

        // Pattern: `jCC skip_bomb; call explode_bomb`
        if (nextInst?.isCall && nextInst.jumpTargetSymbol?.includes('explode_bomb')) {
          const failCond = buildCondFromJump(inst, true);
          pushLine(
            `if (${failCond}) explode_bomb();`,
            indent,
            inst,
            [...condAddrs, nextInst.address],
          );
          idx++; // consume the explode_bomb call
          lastCmp = null;
          lastTestZero = null;
          continue;
        }

        // Pattern: `jCC bomb_block`
        if (callTargetIsBomb(inst.jumpTargetAddr)) {
          const failCond = buildCondFromJump(inst, false);
          pushLine(`if (${failCond}) explode_bomb();`, indent, inst, condAddrs);
          lastCmp = null;
          lastTestZero = null;
          continue;
        }

        // Pattern: loop exit jump (target is outside active loop)
        const topLoop = activeLoopStack[activeLoopStack.length - 1];
        if (
          topLoop &&
          targetInst &&
          targetInst.addressNum > topLoop.endAddrNum
        ) {
          const breakCond = buildCondFromJump(inst, false);
          pushLine(
            `if (${breakCond}) break;`,
            indent,
            inst,
            condAddrs,
            topLoop,
          );
          lastCmp = null;
          lastTestZero = null;
          continue;
        }

        const cond = buildCondFromJump(inst, false);
        pushLine(
          `if (${cond}) goto L_${inst.jumpTargetAddr ?? 'target'};`,
          indent,
          inst,
          condAddrs,
        );
        lastCmp = null;
        lastTestZero = null;
        continue;
      }

      // Data movement & arithmetic
      if (
        m === 'mov' ||
        m === 'movl' ||
        m === 'movq' ||
        m === 'movzbl' ||
        m === 'movsbl' ||
        m === 'movslq' ||
        m === 'movabs' ||
        m === 'movabsq'
      ) {
        const srcExpr = tracker.formatOperand(ops[0]);
        const dstReg = lookupRegister(ops[1]);
        if (dstReg) {
          tracker.setReg(ops[1], srcExpr);
          // Emit assignment for meaningful destinations or local vars
          if (
            dstReg.canonical !== 'rdi' &&
            dstReg.canonical !== 'rsi' &&
            dstReg.canonical !== 'rdx' &&
            dstReg.canonical !== 'rcx'
          ) {
            const varName =
              dstReg.canonical === 'rax' ? 'res' : dstReg.canonical;
            if (dstReg.canonical === 'rax' || ops[0].includes('(')) {
              pushLine(`${varName} = ${srcExpr};`, indent, inst, [inst.address]);
              tracker.setReg(ops[1], varName);
            }
          }
        } else {
          const dstName = tracker.nameForMem(ops[1]);
          pushLine(`${dstName} = ${srcExpr};`, indent, inst, [inst.address]);
          if (/^0x[0-9a-f]+$/i.test(srcExpr)) {
            tracker.annotateVar(
              dstName,
              `栈上局部变量（对应汇编 \`${ops[1]}\`），此处被赋值为全局/数据地址 \`${srcExpr}\`。`,
              `Stack variable (\`${ops[1]}\`), initialized with address \`${srcExpr}\`.`,
            );
          }
        }
        continue;
      }

      if (m === 'lea' || m === 'leal' || m === 'leaq') {
        const expr = tracker.formatLea(ops[0]);
        const dstReg = lookupRegister(ops[1]);
        if (dstReg) {
          tracker.setReg(ops[1], expr);
          if (dstReg.canonical === 'rax') {
            pushLine(`res = ${expr};`, indent, inst, [inst.address]);
            tracker.setReg('rax', 'res');
          }
        }
        continue;
      }

      if (m === 'xor' || m === 'xorl' || m === 'xorq') {
        const r0 = lookupRegister(ops[0])?.canonical;
        const r1 = lookupRegister(ops[1])?.canonical;
        if (r0 && r0 === r1) {
          tracker.setReg(ops[1], '0');
          if (r1 !== 'rax') {
            pushLine(`${r1} = 0;`, indent, inst, [inst.address]);
            tracker.setReg(ops[1], r1);
          } else {
            pushLine(`res = 0;`, indent, inst, [inst.address]);
            tracker.setReg(ops[1], 'res');
          }
        } else {
          const rhs = tracker.formatOperand(ops[0]);
          const lhs = tracker.formatOperand(ops[1]);
          pushLine(`${lhs} ^= ${rhs};`, indent, inst, [inst.address]);
        }
        continue;
      }

      if (m === 'add' || m === 'addl' || m === 'addq') {
        const src = tracker.formatOperand(ops[0]);
        const dstReg = lookupRegister(ops[1]);
        if (dstReg) {
          const cur = tracker.getReg(ops[1]);
          const nextExpr = src === '1' ? `${cur} + 1` : `${cur} + ${src}`;
          if (dstReg.canonical === 'rbx' || dstReg.canonical === 'rax' || dstReg.canonical === 'rbp' || dstReg.canonical.startsWith('r1')) {
            const varName = dstReg.canonical === 'rax' ? 'res' : dstReg.canonical;
            pushLine(
              src === '1' ? `${varName}++;` : `${varName} += ${src};`,
              indent,
              inst,
              [inst.address],
            );
            tracker.setReg(ops[1], varName);
          } else {
            tracker.setReg(ops[1], `(${nextExpr})`);
          }
        } else {
          const memName = tracker.nameForMem(ops[1]);
          pushLine(
            src === '1' ? `${memName}++;` : `${memName} += ${src};`,
            indent,
            inst,
            [inst.address],
          );
        }
        continue;
      }

      if (m === 'sub' || m === 'subl' || m === 'subq') {
        const src = tracker.formatOperand(ops[0]);
        const dstReg = lookupRegister(ops[1]);
        if (dstReg) {
          const cur = tracker.getReg(ops[1]);
          if (dstReg.canonical === 'rax' || dstReg.canonical === 'rbx' || dstReg.canonical.startsWith('r1')) {
            const varName = dstReg.canonical === 'rax' ? 'res' : dstReg.canonical;
            pushLine(`${varName} -= ${src};`, indent, inst, [inst.address]);
            tracker.setReg(ops[1], varName);
          } else {
            tracker.setReg(ops[1], `(${cur} - ${src})`);
          }
        } else {
          const memName = tracker.nameForMem(ops[1]);
          pushLine(`${memName} -= ${src};`, indent, inst, [inst.address]);
        }
        continue;
      }

      if (m === 'imul' || m === 'imull' || m === 'imulq') {
        if (ops.length === 2) {
          const src = tracker.formatOperand(ops[0]);
          const dst = tracker.formatOperand(ops[1]);
          const varName = lookupRegister(ops[1])?.canonical === 'rax' ? 'res' : dst;
          pushLine(`${varName} = ${dst} * ${src};`, indent, inst, [inst.address]);
          tracker.setReg(ops[1], varName);
        } else if (ops.length === 3) {
          const imm = tracker.formatOperand(ops[0]);
          const src = tracker.formatOperand(ops[1]);
          const varName = lookupRegister(ops[2])?.canonical === 'rax' ? 'res' : tracker.getReg(ops[2]);
          pushLine(`${varName} = ${src} * ${imm};`, indent, inst, [inst.address]);
          tracker.setReg(ops[2], varName);
        }
        continue;
      }

      if (m === 'sar' || m === 'sarl' || m === 'shr' || m === 'shrl') {
        const cnt = ops.length === 2 ? parseHexOrDec(ops[0]) ?? 1 : 1;
        const target = ops.length === 2 ? ops[1] : ops[0];
        const cur = tracker.formatOperand(target);
        const div = 1 << cnt;
        const varName = lookupRegister(target)?.canonical === 'rax' ? 'res' : cur;
        pushLine(`${varName} = ${cur} / ${div};`, indent, inst, [inst.address]);
        tracker.setReg(target, varName);
        continue;
      }

      if (m === 'shl' || m === 'shll' || m === 'sal' || m === 'sall') {
        const cnt = ops.length === 2 ? parseHexOrDec(ops[0]) ?? 1 : 1;
        const target = ops.length === 2 ? ops[1] : ops[0];
        const cur = tracker.formatOperand(target);
        const mul = 1 << cnt;
        const varName = lookupRegister(target)?.canonical === 'rax' ? 'res' : cur;
        pushLine(`${varName} = ${cur} * ${mul};`, indent, inst, [inst.address]);
        tracker.setReg(target, varName);
        continue;
      }

      if (m === 'call') {
        const sym = (inst.jumpTargetSymbol ?? inst.jumpTargetAddr ?? 'func')
          .replace(/@plt$/i, '')
          .replace(/@@.*$/, '');
        // In 32-bit cdecl, pushedArgs is pushed right-to-left, so reverse gives arg1, arg2, ...
        const cdeclArgs = [...pushedArgs].reverse();
        pushedArgs = [];

        if (sym === 'explode_bomb') {
          pushLine(`explode_bomb();`, indent, inst, [inst.address]);
          continue;
        }
        if (sym === 'strings_not_equal') {
          const a1 = program.is32Bit && cdeclArgs[0] ? cdeclArgs[0] : tracker.getReg('rdi');
          const a2 = program.is32Bit && cdeclArgs[1] ? cdeclArgs[1] : tracker.getReg('rsi');
          pushLine(
            `res = strings_not_equal(${a1}, ${a2});`,
            indent,
            inst,
            [inst.address],
          );
          tracker.setReg('rax', 'res');
          continue;
        }
        if (sym === 'string_length') {
          const a1 = program.is32Bit && cdeclArgs[0] ? cdeclArgs[0] : tracker.getReg('rdi');
          pushLine(`res = string_length(${a1});`, indent, inst, [inst.address]);
          tracker.setReg('rax', 'res');
          continue;
        }
        if (sym === 'read_six_numbers') {
          const a1 = program.is32Bit && cdeclArgs[0] ? cdeclArgs[0] : tracker.getReg('rdi');
          const a2 = program.is32Bit && cdeclArgs[1] ? cdeclArgs[1] : tracker.getReg('rsi');
          pushLine(`read_six_numbers(${a1}, ${a2});`, indent, inst, [inst.address]);
          const cleanTarget = a2.replace(/^&/, '');
          if (cleanTarget.startsWith('v_') || cleanTarget === 'v0') {
            tracker.annotateVar(
              cleanTarget,
              `栈上 int[6] 数组的首元素位置！\`read_six_numbers\` 把你输入的 6 个整数依次写入从 \`${cleanTarget}\` 开始的连续 24 字节。`,
              `Base of stack \`int[6]\` array filled by \`read_six_numbers\`.`,
            );
          }
          continue;
        }
        if (sym === '__isoc99_sscanf' || sym === 'sscanf') {
          const argsList =
            program.is32Bit && cdeclArgs.length >= 2
              ? cdeclArgs.join(', ')
              : `${tracker.getReg('rdi')}, ${tracker.getReg('rsi')}, ${tracker.getReg('rdx')}, ${tracker.getReg('rcx')}`;
          pushLine(`res = sscanf(${argsList});`, indent, inst, [inst.address]);
          tracker.setReg('rax', 'res');
          continue;
        }
        const calleeScope = scopeById.get(`fn:${sym}`);
        const args =
          program.is32Bit && cdeclArgs.length > 0
            ? cdeclArgs.join(', ')
            : sym === 'func4'
              ? `${tracker.getReg('rdi')}, ${tracker.getReg('rsi')}, ${tracker.getReg('rdx')}`
              : `${tracker.getReg('rdi')}, ${tracker.getReg('rsi')}`;
        pushLine(
          `res = ${sym}(${args});`,
          indent,
          inst,
          [inst.address],
          activeLoopStack.length === 0 ? calleeScope : undefined,
          calleeScope
            ? lang === 'zh'
              ? `调用嵌套函数 ${sym}`
              : `Calls ${sym}`
            : undefined,
        );
        tracker.setReg('rax', 'res');
        continue;
      }

      if (m === 'ret') {
        const retExpr = isPhase ? '' : ` ${tracker.getReg('rax')}`;
        pushLine(`return${retExpr};`, indent, inst, [inst.address], fnScope);
        continue;
      }

      // Fallback readable statement for unhandled opcodes
      pushLine(
        `/* ${inst.mnemonic} ${inst.rawOperands} */`,
        indent,
        inst,
        [inst.address],
      );
    }

    // Close any unclosed loop scopes safely
    while (activeLoopStack.length > 0) {
      const lp = activeLoopStack.pop()!;
      pushLine(`}`, 1 + activeLoopStack.length, fnInstrs[fnInstrs.length - 1], [], lp);
    }

    pushLine(`}`, 0, fnInstrs[fnInstrs.length - 1], [], fnScope);
  });

  const fullCode = lines
    .map((l) => `${'  '.repeat(l.indent)}${l.text}${l.comment ? `  // ${l.comment}` : ''}`)
    .join('\n');

  return { lines, fullCode, vars: varMap };
}
