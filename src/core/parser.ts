import { lookupRegister } from './registers';
import type {
  AsmFunction,
  AsmInstruction,
  AsmToken,
  RodataEntry,
  TokenMeta,
} from './types';

const CONDITIONAL_JUMPS = new Set([
  'je',
  'jz',
  'jne',
  'jnz',
  'jg',
  'jnle',
  'jge',
  'jnl',
  'jl',
  'jnge',
  'jle',
  'jng',
  'ja',
  'jnbe',
  'jae',
  'jnb',
  'jnc',
  'jb',
  'jnae',
  'jc',
  'jbe',
  'jna',
  'js',
  'jns',
  'jo',
  'jno',
  'jp',
  'jpe',
  'jnp',
  'jpo',
]);

export function normalizeAddress(raw: string | number): { hex: string; num: number } {
  const num =
    typeof raw === 'number'
      ? raw
      : parseInt(raw.trim().replace(/^0x/i, ''), 16);
  const safeNum = Number.isFinite(num) ? num : 0;
  return { hex: '0x' + safeNum.toString(16), num: safeNum };
}

export function normalizeMnemonic(raw: string): string {
  const m = raw.trim().toLowerCase();
  if (m === 'callq' || m === 'calll') return 'call';
  if (m === 'retq' || m === 'retl') return 'ret';
  if (m === 'jmpq' || m === 'jmpl') return 'jmp';
  if (m === 'leaveq' || m === 'leavel') return 'leave';
  if (m === 'cltq') return 'cdqe';
  if (m === 'cltd') return 'cdq';
  if (m === 'cqto') return 'cqo';
  if (m === 'nopw' || m === 'nopl') return 'nop';
  return m;
}

export function splitOperands(rawOperands: string): string[] {
  const trimmed = rawOperands.trim();
  if (!trimmed) return [];
  const result: string[] = [];
  let depth = 0;
  let current = '';
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) {
      if (current.trim()) result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) result.push(current.trim());
  return result;
}

export function parseMemoryOperand(op: string): TokenMeta | null {
  // AT&T: disp(base,index,scale) or (%rsp) or 0x8(%rsp) or -0x4(%rbp) or (,%rax,4) or 0x6032f0(,%rax,4)
  const attMatch = op.match(
    /^([+-]?(?:0x)?[0-9a-fA-F]*)\(\s*([^,)]*)\s*(?:,\s*([^,)]*)\s*(?:,\s*([1248])\s*)?)?\)$/,
  );
  if (attMatch) {
    const [, disp, base, index, scale] = attMatch;
    return {
      disp: disp || '0',
      baseReg: base ? base.trim() : undefined,
      indexReg: index ? index.trim() : undefined,
      scale: scale ? Number(scale) : 1,
    };
  }
  // RIP-relative: 0x200a15(%rip)
  // Already matched by attMatch!
  // Intel bracket: [rbp - 4] or [rsp + 0x8]
  const intelMatch = op.match(/^\[([^\]]+)\]$/);
  if (intelMatch) {
    return {
      disp: intelMatch[1].trim(),
    };
  }
  return null;
}

function tokenizeOperand(op: string, isJumpOrCall: boolean): AsmToken[] {
  const tokens: AsmToken[] = [];
  const trimmed = op.trim();
  if (!trimmed) return tokens;

  // Symbol annotation after address, e.g. "401338 <strings_not_equal>" or "0x40143a <explode_bomb>" or "400f00 <phase_1+0x20>"
  const symMatch = trimmed.match(/^((?:0x)?[0-9a-fA-F]+)\s+(<[^>]+>)$/);
  if (symMatch) {
    const addr = normalizeAddress(symMatch[1]);
    const symName = symMatch[2].slice(1, -1).split('+')[0];
    tokens.push({
      text: symMatch[1],
      kind: 'address',
      normalized: addr.hex,
      meta: { targetAddr: addr.hex, targetSymbol: symName },
    });
    tokens.push({ text: ' ', kind: 'punctuation' });
    tokens.push({
      text: symMatch[2],
      kind: 'symbol',
      normalized: symName,
      meta: { targetAddr: addr.hex, targetSymbol: symName },
    });
    return tokens;
  }

  // Pure register (%rax, %edi, rax, edi)
  const regInfo = lookupRegister(trimmed);
  if (regInfo && (trimmed.startsWith('%') || /^[a-z0-9]+$/i.test(trimmed))) {
    tokens.push({
      text: trimmed,
      kind: 'register',
      normalized: regInfo.canonical,
      meta: { regCanonical: regInfo.canonical, regWidthBits: regInfo.bits },
    });
    return tokens;
  }

  // Immediate ($0x8, $-4, $0x402400)
  if (trimmed.startsWith('$')) {
    tokens.push({
      text: trimmed,
      kind: 'immediate',
      normalized: trimmed.slice(1),
    });
    return tokens;
  }

  // Memory operand with parens, e.g. 0x8(%rsp), (%rbx,%rax,4)
  const memMeta = parseMemoryOperand(trimmed);
  if (memMeta) {
    tokens.push({
      text: trimmed,
      kind: 'memory',
      meta: memMeta,
    });
    return tokens;
  }

  // Indirect jump/call like *%rax or *0x402500(,%rax,8)
  if (trimmed.startsWith('*')) {
    tokens.push({ text: '*', kind: 'punctuation' });
    tokens.push(...tokenizeOperand(trimmed.slice(1), isJumpOrCall));
    return tokens;
  }

  // Jump target bare hex or label
  if (isJumpOrCall) {
    if (/^(?:0x)?[0-9a-fA-F]+$/.test(trimmed)) {
      const addr = normalizeAddress(trimmed);
      tokens.push({
        text: trimmed,
        kind: 'address',
        normalized: addr.hex,
        meta: { targetAddr: addr.hex },
      });
      return tokens;
    }
    tokens.push({
      text: trimmed,
      kind: 'symbol',
      normalized: trimmed,
      meta: { targetSymbol: trimmed },
    });
    return tokens;
  }

  // Bare hex address or decimal
  if (/^(?:0x)?[0-9a-fA-F]+$/.test(trimmed)) {
    tokens.push({
      text: trimmed,
      kind: 'immediate',
      normalized: trimmed,
    });
    return tokens;
  }

  tokens.push({ text: trimmed, kind: 'symbol', normalized: trimmed });
  return tokens;
}

function buildInstructionTokens(
  mnemonic: string,
  operands: string[],
  isJumpOrCall: boolean,
): AsmToken[] {
  const tokens: AsmToken[] = [
    {
      text: mnemonic,
      kind: 'mnemonic',
      normalized: normalizeMnemonic(mnemonic),
    },
  ];
  if (operands.length > 0) {
    tokens.push({ text: ' ', kind: 'punctuation' });
    operands.forEach((op, idx) => {
      if (idx > 0) tokens.push({ text: ', ', kind: 'punctuation' });
      tokens.push(...tokenizeOperand(op, isJumpOrCall));
    });
  }
  return tokens;
}

function isHexString(s: string): boolean {
  return /^(?:0x)?[0-9a-fA-F]+$/.test(s);
}

export interface RawParseOutput {
  functions: AsmFunction[];
  instructions: AsmInstruction[];
  detectedStrings: RodataEntry[];
  warnings: string[];
}

export function parseAssemblyText(input: string): RawParseOutput {
  const lines = input.split(/\r?\n/);
  const instructions: AsmInstruction[] = [];
  const functionsMap = new Map<string, AsmFunction>();
  const labelToAddr = new Map<string, string>();
  const detectedStrings: RodataEntry[] = [];
  const warnings: string[] = [];

  let currentFunc = 'main_asm';
  let nextSyntheticAddr = 0x401000;
  let funcOrder = 0;

  const ensureFunc = (name: string, startHex: string, startNum: number) => {
    if (!functionsMap.has(name)) {
      functionsMap.set(name, {
        name,
        startAddr: startHex,
        endAddr: startHex,
        startAddrNum: startNum,
        endAddrNum: startNum,
        instructions: [],
        colorIndex: funcOrder++,
      });
    }
    return functionsMap.get(name)!;
  };

  // First pass: parse lines
  const pendingLabelRefs: Array<{ instIdx: number; label: string }> = [];

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // GDB "Dump of assembler code for function phase_1:"
    const gdbFuncMatch = trimmed.match(/^Dump of assembler code for function ([^:]+):/i);
    if (gdbFuncMatch) {
      currentFunc = gdbFuncMatch[1].trim();
      continue;
    }

    // Ignore objdump / gdb noise headers
    if (
      /^Dump of assembler code/i.test(trimmed) ||
      /^End of assembler dump/i.test(trimmed) ||
      /^Disassembly of section/i.test(trimmed) ||
      /^file format /i.test(trimmed) ||
      trimmed.startsWith('...') ||
      trimmed.startsWith(';') ||
      trimmed.startsWith('//')
    ) {
      // Also parse optional "@rodata 0x402400 = ..." hints in comments
      const rodataMatch = trimmed.match(
        /^(?:;|\/\/|#)\s*@rodata\s+((?:0x)?[0-9a-fA-F]+)\s*=\s*"([^"]*)"/i,
      );
      if (rodataMatch) {
        const addr = normalizeAddress(rodataMatch[1]);
        detectedStrings.push({
          address: addr.hex,
          kind: 'string',
          value: rodataMatch[2],
        });
      }
      continue;
    }

    // objdump function header: "0000000000400ee0 <phase_1>:" or "<phase_1>:"
    const objFuncMatch = trimmed.match(/^(?:([0-9a-fA-F]+)\s+)?<([^>]+)>:\s*$/);
    if (objFuncMatch) {
      const addrPart = objFuncMatch[1];
      currentFunc = objFuncMatch[2].trim();
      if (addrPart) {
        const norm = normalizeAddress(addrPart);
        ensureFunc(currentFunc, norm.hex, norm.num);
        nextSyntheticAddr = Math.max(nextSyntheticAddr, norm.num);
      }
      continue;
    }

    // Plain label line: "phase_1:" or ".L3:"
    const plainLabelMatch = trimmed.match(/^([A-Za-z_.][A-Za-z0-9_.$]*):\s*(?:#.*)?$/);
    if (plainLabelMatch) {
      const lbl = plainLabelMatch[1];
      if (!lbl.startsWith('.')) {
        currentFunc = lbl;
      } else {
        const synth = normalizeAddress(nextSyntheticAddr);
        labelToAddr.set(lbl, synth.hex);
      }
      continue;
    }

    // Extract inline comment (# ... or // ... or ; ...)
    let codePart = trimmed;
    let comment: string | undefined;
    const hashIdx = codePart.search(/(?<!\$)#|\/\/|;/);
    if (hashIdx >= 0) {
      comment = codePart.slice(hashIdx).replace(/^(?:#|\/\/|;)\s*/, '').trim();
      codePart = codePart.slice(0, hashIdx).trim();
    }

    // Try extracting rodata string hint from comment like `# 0x402400 "Border..."`
    if (comment) {
      const cStr = comment.match(/((?:0x)?[0-9a-fA-F]+)\s+"([^"]+)"/);
      if (cStr) {
        const addr = normalizeAddress(cStr[1]);
        if (!detectedStrings.some((s) => s.address === addr.hex)) {
          detectedStrings.push({
            address: addr.hex,
            kind: 'string',
            value: cStr[2],
          });
        }
      }
    }

    if (!codePart) continue;

    // Strip leading GDB arrow "=>"
    codePart = codePart.replace(/^=>\s*/, '').trim();

    let addressHex = '';
    let addressNum = 0;
    let offsetLabel: string | undefined;
    let bytes: string | undefined;
    let instructionText = codePart;

    // Pattern A: GDB format "0x0000000000400ee0 <+0>:  sub $0x8,%rsp"
    const gdbLineMatch = codePart.match(
      /^(0x[0-9a-fA-F]+)\s*(?:(<[^>]+>))?\s*:\s*(.+)$/,
    );
    // Pattern B: objdump format "400ee0:  48 83 ec 08   sub $0x8,%rsp"
    const objLineMatch = !gdbLineMatch
      ? codePart.match(/^([0-9a-fA-F]{4,16}):\s+(.+)$/)
      : null;

    if (gdbLineMatch) {
      const norm = normalizeAddress(gdbLineMatch[1]);
      addressHex = norm.hex;
      addressNum = norm.num;
      offsetLabel = gdbLineMatch[2];
      instructionText = gdbLineMatch[3].trim();
    } else if (objLineMatch) {
      const norm = normalizeAddress(objLineMatch[1]);
      addressHex = norm.hex;
      addressNum = norm.num;
      let rest = objLineMatch[2].trim();
      // Strip optional hex machine-code bytes like "48 83 ec 08" before mnemonic
      const bytesMatch = rest.match(/^((?:[0-9a-fA-F]{2}\s+){1,15})([a-zA-Z].*)$/);
      if (bytesMatch) {
        bytes = bytesMatch[1].trim();
        rest = bytesMatch[2].trim();
      }
      instructionText = rest;
    } else {
      const norm = normalizeAddress(nextSyntheticAddr);
      addressHex = norm.hex;
      addressNum = norm.num;
      nextSyntheticAddr += 4;
    }

    if (addressNum >= nextSyntheticAddr) {
      nextSyntheticAddr = addressNum + 4;
    }

    // Handle optional `rep` / `repz` / `data16` / `bnd` prefix
    let prefix = '';
    const prefixMatch = instructionText.match(
      /^(repz|repnz|rep|lock|bnd|data16)\s+(.+)$/i,
    );
    if (prefixMatch) {
      prefix = prefixMatch[1].toLowerCase() + ' ';
      instructionText = prefixMatch[2].trim();
    }

    const instrParts = instructionText.match(/^([a-zA-Z0-9_.]+)(?:\s+(.*))?$/);
    if (!instrParts) {
      warnings.push(`Line ${i + 1}: Could not parse "${trimmed}"`);
      continue;
    }

    const rawMnemonic = prefix + instrParts[1];
    const canonicalMnem = normalizeMnemonic(instrParts[1]);
    const rawOperands = (instrParts[2] || '').trim();
    const operands = splitOperands(rawOperands);

    const isCall = canonicalMnem === 'call';
    const isConditionalJump = CONDITIONAL_JUMPS.has(canonicalMnem);
    const isJump = canonicalMnem === 'jmp' || isConditionalJump;
    const isReturn = canonicalMnem === 'ret';

    let jumpTargetAddr: string | undefined;
    let jumpTargetSymbol: string | undefined;

    if ((isJump || isCall) && operands.length > 0) {
      const targetOp = operands[0].replace(/^\*/, '');
      const addrSym = targetOp.match(/^((?:0x)?[0-9a-fA-F]+)\s+<([^>]+)>/);
      if (addrSym) {
        jumpTargetAddr = normalizeAddress(addrSym[1]).hex;
        jumpTargetSymbol = addrSym[2].split('+')[0];
      } else if (isHexString(targetOp)) {
        jumpTargetAddr = normalizeAddress(targetOp).hex;
      } else if (!targetOp.startsWith('%') && !targetOp.includes('(')) {
        jumpTargetSymbol = targetOp;
      }
    }

    const tokens = buildInstructionTokens(rawMnemonic, operands, isJump || isCall);
    const fn = ensureFunc(currentFunc, addressHex, addressNum);
    fn.endAddr = addressHex;
    fn.endAddrNum = addressNum;
    if (addressNum < fn.startAddrNum) {
      fn.startAddrNum = addressNum;
      fn.startAddr = addressHex;
    }

    // Track synthetic labels that pointed to this address
    for (const [lbl, lAddr] of labelToAddr.entries()) {
      if (lAddr === addressHex) {
        labelToAddr.set(lbl, addressHex);
      }
    }

    const inst: AsmInstruction = {
      address: addressHex,
      addressNum,
      offsetLabel,
      bytes,
      mnemonic: canonicalMnem,
      rawOperands,
      operands,
      tokens,
      comment,
      functionName: currentFunc,
      jumpTargetAddr,
      jumpTargetSymbol,
      isCall,
      isJump,
      isConditionalJump,
      isReturn,
      rawLine,
      lineIndex: i,
    };

    const instIdx = instructions.length;
    instructions.push(inst);
    fn.instructions.push(inst);

    if (jumpTargetSymbol && !jumpTargetAddr) {
      pendingLabelRefs.push({ instIdx, label: jumpTargetSymbol });
    }
  }

  // Resolve symbolic label/function targets
  for (const ref of pendingLabelRefs) {
    const inst = instructions[ref.instIdx];
    const lblAddr = labelToAddr.get(ref.label);
    const fn = functionsMap.get(ref.label);
    if (lblAddr) {
      inst.jumpTargetAddr = lblAddr;
    } else if (fn) {
      inst.jumpTargetAddr = fn.startAddr;
    }
    for (const tok of inst.tokens) {
      if (tok.kind === 'symbol' && inst.jumpTargetAddr) {
        tok.meta = { ...tok.meta, targetAddr: inst.jumpTargetAddr };
      }
    }
  }

  return {
    functions: Array.from(functionsMap.values()),
    instructions,
    detectedStrings,
    warnings,
  };
}
