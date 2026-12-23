import { parseMemoryOperand } from './parser';
import {
  ALL_REGS,
  MASK_32,
  MASK_64,
  formatHex,
  lookupRegister,
  maskForBits,
  readRegSized,
  signExtend,
  toSigned,
  writeRegSized,
} from './registers';
import type {
  AnalyzedInstruction,
  Breakpoint,
  FlagsState,
  GdbLogEntry,
  GdbSnapshot,
  ParsedProgram,
  RegisterName,
  RodataEntry,
} from './types';

export const STACK_BASE = 0x7fffffffe000n;
export const STACK_BASE_32 = 0xffffd000n;
export const INPUT_BUF_ADDR = 0x604000n;
export const RETURN_SENTINEL = 0xdeadbeef0000n;
export const RETURN_SENTINEL_32 = 0xdeadbeefn;
const MAX_RUN_STEPS = 4000;

export interface GdbSession {
  program: ParsedProgram;
  snapshot: GdbSnapshot;
  history: GdbSnapshot[];
  breakpoints: Map<string, Breakpoint>;
  logs: GdbLogEntry[];
  nextLogId: number;
  inputText: string;
  rodata: RodataEntry[];
}

function createEmptyRegs(): Record<RegisterName, bigint> {
  const regs = {} as Record<RegisterName, bigint>;
  for (const r of ALL_REGS) {
    regs[r] = 0n;
  }
  return regs;
}

export function cloneSnapshot(snap: GdbSnapshot): GdbSnapshot {
  return {
    regs: { ...snap.regs },
    flags: { ...snap.flags },
    memory: new Map(snap.memory),
    callStack: snap.callStack.map((f) => ({ ...f })),
    status: snap.status,
    statusMessage: snap.statusMessage,
    stepCount: snap.stepCount,
    lastChangedRegs: [...snap.lastChangedRegs],
    lastMemoryWrites: snap.lastMemoryWrites.map((w) => ({ ...w })),
  };
}

export function readMemU8(mem: Map<bigint, number>, addr: bigint): number {
  return mem.get(addr & MASK_64) ?? 0;
}

export function readMemSized(
  mem: Map<bigint, number>,
  addr: bigint,
  bits: 8 | 16 | 32 | 64,
): bigint {
  const bytes = bits / 8;
  let val = 0n;
  for (let i = 0; i < bytes; i++) {
    const b = BigInt(readMemU8(mem, addr + BigInt(i)));
    val |= b << BigInt(i * 8);
  }
  return val;
}

export function writeMemSized(
  mem: Map<bigint, number>,
  addr: bigint,
  bits: 8 | 16 | 32 | 64,
  val: bigint,
) {
  const bytes = bits / 8;
  const masked = val & maskForBits(bits);
  for (let i = 0; i < bytes; i++) {
    const byteVal = Number((masked >> BigInt(i * 8)) & 0xffn);
    mem.set((addr + BigInt(i)) & MASK_64, byteVal);
  }
}

export function writeCString(mem: Map<bigint, number>, addr: bigint, text: string) {
  const encoder = new TextEncoder();
  const bytes = encoder.encode(text);
  for (let i = 0; i < bytes.length; i++) {
    mem.set((addr + BigInt(i)) & MASK_64, bytes[i]);
  }
  mem.set((addr + BigInt(bytes.length)) & MASK_64, 0);
}

export function readCString(mem: Map<bigint, number>, addr: bigint, maxLen = 128): string {
  if (addr === 0n) return '';
  const bytes: number[] = [];
  for (let i = 0; i < maxLen; i++) {
    const b = readMemU8(mem, addr + BigInt(i));
    if (b === 0) break;
    // Allow printable ASCII / UTF-8 bytes
    bytes.push(b);
  }
  if (bytes.length === 0) return '';
  try {
    return new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(bytes));
  } catch {
    return '';
  }
}

export function looksLikePrintableString(mem: Map<bigint, number>, addr: bigint): string | null {
  if (addr < 0x1000n) return null;
  const s = readCString(mem, addr, 80);
  if (s.length < 2) return null;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code < 0x20 || code > 0x7e) return null;
  }
  return s;
}

function parseNumberLiteral(raw: string): bigint {
  const s = raw.trim();
  if (!s) return 0n;
  const neg = s.startsWith('-');
  const body = neg || s.startsWith('+') ? s.slice(1) : s;
  let val = 0n;
  if (/^0x[0-9a-fA-F]+$/i.test(body)) {
    val = BigInt(body);
  } else if (/^[0-9]+$/.test(body)) {
    val = BigInt(body);
  } else if (/^[0-9a-fA-F]+$/.test(body)) {
    val = BigInt('0x' + body);
  } else {
    return 0n;
  }
  return (neg ? -val : val) & MASK_64;
}

function computeEffectiveAddress(
  op: string,
  regs: Record<RegisterName, bigint>,
  nextRip: bigint,
  is32Bit = false,
): bigint | null {
  const meta = parseMemoryOperand(op);
  if (!meta) return null;

  let ea = meta.disp ? parseNumberLiteral(meta.disp) : 0n;

  if (meta.baseReg) {
    const baseClean = meta.baseReg.replace(/^%/, '').toLowerCase();
    if (baseClean === 'rip') {
      ea += nextRip;
    } else {
      const r = readRegSized(regs, meta.baseReg);
      if (r) ea += r.value;
    }
  }

  if (meta.indexReg) {
    const idx = readRegSized(regs, meta.indexReg);
    if (idx) {
      const scale = BigInt(meta.scale ?? 1);
      ea += idx.value * scale;
    }
  }

  return ea & (is32Bit ? MASK_32 : MASK_64);
}

function inferOpBits(mnemonic: string, operands: string[]): 8 | 16 | 32 | 64 {
  const m = mnemonic.toLowerCase();
  if (m.endsWith('q') && m !== 'cdq' && m !== 'cqo') return 64;
  if (m.endsWith('l') && m !== 'call' && m !== 'shl' && m !== 'sal' && m !== 'jl' && m !== 'jle' && m !== 'mul')
    return 32;
  if (m.endsWith('w')) return 16;
  if (m.endsWith('b') && m !== 'sub' && m !== 'jb' && m !== 'jbe') return 8;

  for (const op of operands) {
    const r = lookupRegister(op);
    if (r) return r.bits;
  }
  return 64;
}

function evaluateCondition(cond: string, flags: FlagsState): boolean {
  switch (cond) {
    case 'e':
    case 'z':
      return flags.zf;
    case 'ne':
    case 'nz':
      return !flags.zf;
    case 'g':
    case 'nle':
      return !flags.zf && flags.sf === flags.of;
    case 'ge':
    case 'nl':
      return flags.sf === flags.of;
    case 'l':
    case 'nge':
      return flags.sf !== flags.of;
    case 'le':
    case 'ng':
      return flags.zf || flags.sf !== flags.of;
    case 'a':
    case 'nbe':
      return !flags.cf && !flags.zf;
    case 'ae':
    case 'nb':
    case 'nc':
      return !flags.cf;
    case 'b':
    case 'nae':
    case 'c':
      return flags.cf;
    case 'be':
    case 'na':
      return flags.cf || flags.zf;
    case 's':
      return flags.sf;
    case 'ns':
      return !flags.sf;
    case 'o':
      return flags.of;
    case 'no':
      return !flags.of;
    default:
      return false;
  }
}

function updateFlagsSub(
  dstVal: bigint,
  srcVal: bigint,
  bits: 8 | 16 | 32 | 64,
): { result: bigint; flags: FlagsState } {
  const mask = maskForBits(bits);
  const a = dstVal & mask;
  const b = srcVal & mask;
  const res = (a - b) & mask;
  const signBit = 1n << BigInt(bits - 1);
  const zf = res === 0n;
  const sf = (res & signBit) !== 0n;
  const cf = a < b;
  const aSign = (a & signBit) !== 0n;
  const bSign = (b & signBit) !== 0n;
  const of = aSign !== bSign && sf !== aSign;
  return { result: res, flags: { zf, sf, cf, of } };
}

function updateFlagsAdd(
  dstVal: bigint,
  srcVal: bigint,
  bits: 8 | 16 | 32 | 64,
): { result: bigint; flags: FlagsState } {
  const mask = maskForBits(bits);
  const a = dstVal & mask;
  const b = srcVal & mask;
  const sum = a + b;
  const res = sum & mask;
  const signBit = 1n << BigInt(bits - 1);
  const zf = res === 0n;
  const sf = (res & signBit) !== 0n;
  const cf = sum > mask;
  const aSign = (a & signBit) !== 0n;
  const bSign = (b & signBit) !== 0n;
  const of = aSign === bSign && sf !== aSign;
  return { result: res, flags: { zf, sf, cf, of } };
}

function updateFlagsLogic(val: bigint, bits: 8 | 16 | 32 | 64): FlagsState {
  const mask = maskForBits(bits);
  const res = val & mask;
  const signBit = 1n << BigInt(bits - 1);
  return {
    zf: res === 0n,
    sf: (res & signBit) !== 0n,
    cf: false,
    of: false,
  };
}

function seedMemory(
  program: ParsedProgram,
  inputText: string,
  rodata: RodataEntry[],
): Map<bigint, number> {
  const mem = new Map<bigint, number>();

  // Input buffer at INPUT_BUF_ADDR
  writeCString(mem, INPUT_BUF_ADDR, inputText);

  // Merge detectedStrings + user rodata (user rodata overrides)
  const combined = [...program.detectedStrings, ...rodata];
  for (const entry of combined) {
    const addr = parseNumberLiteral(entry.address);
    if (addr === 0n) continue;
    if (entry.kind === 'string') {
      writeCString(mem, addr, entry.value);
    } else if (entry.kind === 'int32_array') {
      const nums = entry.value
        .split(/[\s,]+/)
        .map((x) => x.trim())
        .filter(Boolean);
      nums.forEach((n, idx) => {
        writeMemSized(mem, addr + BigInt(idx * 4), 32, parseNumberLiteral(n));
      });
    } else if (entry.kind === 'int64_array') {
      const nums = entry.value
        .split(/[\s,]+/)
        .map((x) => x.trim())
        .filter(Boolean);
      nums.forEach((n, idx) => {
        writeMemSized(mem, addr + BigInt(idx * 8), 64, parseNumberLiteral(n));
      });
    }
  }

  return mem;
}

export function createGdbSession(
  program: ParsedProgram,
  inputText = 'Border relations with Canada have never been better.',
  rodata: RodataEntry[] = [],
): GdbSession {
  const snapshot = buildInitialSnapshot(program, inputText, rodata);
  return {
    program,
    snapshot,
    history: [],
    breakpoints: new Map(),
    logs: [
      {
        id: 1,
        text: `GDB ready at <${program.entryFunction}> (${program.entryAddress}). Set breakpoints or click ni / si / Continue.`,
        kind: 'info',
      },
    ],
    nextLogId: 2,
    inputText,
    rodata,
  };
}

function buildInitialSnapshot(
  program: ParsedProgram,
  inputText: string,
  rodata: RodataEntry[],
): GdbSnapshot {
  const regs = createEmptyRegs();
  const entryAddr = parseNumberLiteral(program.entryAddress);
  const mem = seedMemory(program, inputText, rodata);

  if (program.is32Bit) {
    const initialEsp = STACK_BASE_32 - 8n;
    writeMemSized(mem, initialEsp, 32, RETURN_SENTINEL_32);
    writeMemSized(mem, initialEsp + 4n, 32, INPUT_BUF_ADDR);

    regs.rip = entryAddr;
    regs.rsp = initialEsp;
    regs.rbp = STACK_BASE_32;

    return {
      regs,
      flags: { zf: false, sf: false, cf: false, of: false },
      memory: mem,
      callStack: [
        {
          functionName: program.entryFunction,
          entryAddr: program.entryAddress,
          returnAddr: formatHex(RETURN_SENTINEL_32),
          framePointerHex: formatHex(STACK_BASE_32),
        },
      ],
      status: 'ready',
      stepCount: 0,
      lastChangedRegs: [],
      lastMemoryWrites: [],
    };
  }

  const initialRsp = STACK_BASE - 8n;
  // Push return sentinel on top of stack so `ret` from top-level phase finishes cleanly
  writeMemSized(mem, initialRsp, 64, RETURN_SENTINEL);

  regs.rip = entryAddr;
  regs.rsp = initialRsp;
  regs.rbp = STACK_BASE;
  regs.rdi = INPUT_BUF_ADDR; // Default arg1: user input string

  return {
    regs,
    flags: { zf: false, sf: false, cf: false, of: false },
    memory: mem,
    callStack: [
      {
        functionName: program.entryFunction,
        entryAddr: program.entryAddress,
        returnAddr: formatHex(RETURN_SENTINEL),
        framePointerHex: formatHex(STACK_BASE),
      },
    ],
    status: 'ready',
    stepCount: 0,
    lastChangedRegs: [],
    lastMemoryWrites: [],
  };
}

export function resetSession(
  session: GdbSession,
  newInput?: string,
  newRodata?: RodataEntry[],
): GdbSession {
  const inputText = newInput !== undefined ? newInput : session.inputText;
  const rodata = newRodata !== undefined ? newRodata : session.rodata;
  const snapshot = buildInitialSnapshot(session.program, inputText, rodata);
  return {
    ...session,
    inputText,
    rodata,
    snapshot,
    history: [],
    logs: [
      ...session.logs.slice(-40),
      {
        id: session.nextLogId,
        command: 'run',
        text: `Restarted at <${session.program.entryFunction}> (${session.program.entryAddress}) with input "${inputText}"`,
        kind: 'info',
      },
    ],
    nextLogId: session.nextLogId + 1,
  };
}

export function toggleBreakpoint(session: GdbSession, address: string): GdbSession {
  const next = new Map(session.breakpoints);
  const existing = next.get(address);
  let logText = '';
  if (existing) {
    next.delete(address);
    logText = `Deleted breakpoint at ${address}`;
  } else {
    const inst = session.program.byAddress.get(address);
    next.set(address, {
      address,
      enabled: true,
      hits: 0,
      functionName: inst?.functionName,
    });
    logText = `Breakpoint set at ${address}${inst ? ` <${inst.functionName}>` : ''}`;
  }
  return {
    ...session,
    breakpoints: next,
    logs: [
      ...session.logs.slice(-40),
      { id: session.nextLogId, command: `b *${address}`, text: logText, kind: 'cmd' },
    ],
    nextLogId: session.nextLogId + 1,
  };
}

function getNextSequentialAddress(
  program: ParsedProgram,
  inst: AnalyzedInstruction,
): bigint {
  const idx = program.instructions.findIndex((i) => i.address === inst.address);
  if (idx >= 0 && idx + 1 < program.instructions.length) {
    const nextInst = program.instructions[idx + 1];
    if (nextInst.functionName === inst.functionName) {
      return BigInt(nextInst.addressNum);
    }
  }
  return BigInt(inst.addressNum + 4);
}

function handleIntrinsicCall(
  symbol: string,
  snap: GdbSnapshot,
  callerAddr: string,
  is32Bit: boolean,
  addLog: (text: string, kind: GdbLogEntry['kind']) => void,
): { handled: boolean; exploded?: boolean } {
  const clean = symbol.replace(/@plt$/i, '').replace(/@@.*$/, '').toLowerCase();
  const arg1 = is32Bit ? readMemSized(snap.memory, snap.regs.rsp, 32) : snap.regs.rdi;
  const arg2 = is32Bit ? readMemSized(snap.memory, snap.regs.rsp + 4n, 32) : snap.regs.rsi;

  if (clean === 'explode_bomb') {
    snap.status = 'exploded';
    snap.statusMessage = `💥 BOOM! explode_bomb() triggered at ${callerAddr}`;
    addLog(snap.statusMessage, 'error');
    return { handled: true, exploded: true };
  }

  if (clean === 'strings_not_equal') {
    const s1 = readCString(snap.memory, arg1);
    const s2 = readCString(snap.memory, arg2);
    const eq = s1 === s2;
    snap.regs.rax = eq ? 0n : 1n;
    snap.lastChangedRegs.push('rax');
    addLog(
      `strings_not_equal("${s1}", "${s2}") -> ${eq ? '0 (equal!)' : '1 (not equal)'}`,
      eq ? 'success' : 'warn',
    );
    return { handled: true };
  }

  if (clean === 'string_length') {
    const s = readCString(snap.memory, arg1);
    snap.regs.rax = BigInt(s.length);
    snap.lastChangedRegs.push('rax');
    addLog(`string_length("${s}") -> ${s.length}`, 'info');
    return { handled: true };
  }

  if (clean === 'read_six_numbers') {
    const inputStr = readCString(snap.memory, arg1);
    const outPtr = arg2;
    const matches = inputStr.match(/-?(?:0x[0-9a-fA-F]+|\d+)/g) ?? [];
    if (matches.length < 6) {
      snap.status = 'exploded';
      snap.statusMessage = `💥 read_six_numbers("${inputStr}") expected 6 integers, got ${matches.length} -> explode_bomb!`;
      addLog(snap.statusMessage, 'error');
      return { handled: true, exploded: true };
    }
    for (let i = 0; i < 6; i++) {
      const val = parseNumberLiteral(matches[i]);
      const target = outPtr + BigInt(i * 4);
      writeMemSized(snap.memory, target, 32, val);
      snap.lastMemoryWrites.push({
        addr: formatHex(target),
        valueHex: formatHex(val & MASK_32),
      });
    }
    snap.regs.rax = 6n;
    snap.lastChangedRegs.push('rax');
    addLog(
      `read_six_numbers("${inputStr}") -> wrote [${matches.slice(0, 6).join(', ')}] at ${formatHex(outPtr)}`,
      'info',
    );
    return { handled: true };
  }

  if (clean === '__isoc99_sscanf' || clean === 'sscanf') {
    const inputStr = readCString(snap.memory, arg1);
    const fmtStr = readCString(snap.memory, arg2);
    const destPtrs: bigint[] = is32Bit
      ? [
          readMemSized(snap.memory, snap.regs.rsp + 8n, 32),
          readMemSized(snap.memory, snap.regs.rsp + 12n, 32),
          readMemSized(snap.memory, snap.regs.rsp + 16n, 32),
          readMemSized(snap.memory, snap.regs.rsp + 20n, 32),
          readMemSized(snap.memory, snap.regs.rsp + 24n, 32),
        ]
      : [
          snap.regs.rdx,
          snap.regs.rcx,
          snap.regs.r8,
          snap.regs.r9,
          readMemSized(snap.memory, snap.regs.rsp, 64),
          readMemSized(snap.memory, snap.regs.rsp + 8n, 64),
        ];

    const specifiers = fmtStr.match(/%(?:ld|lu|lx|d|u|x|i|c|s)/g) ?? [];
    const tokens = inputStr.trim().split(/\s+/).filter(Boolean);
    let matched = 0;
    for (let i = 0; i < specifiers.length && i < tokens.length; i++) {
      const spec = specifiers[i];
      const tok = tokens[i];
      const ptr = destPtrs[i];
      if (!ptr) break;
      if (spec === '%c') {
        writeMemSized(snap.memory, ptr, 8, BigInt(tok.charCodeAt(0)));
        matched++;
      } else if (spec === '%s') {
        writeCString(snap.memory, ptr, tok);
        matched++;
      } else {
        const parsed = spec === '%x' ? parseInt(tok, 16) : parseInt(tok, 10);
        if (Number.isNaN(parsed)) break;
        const bits: 32 | 64 = spec.startsWith('%l') ? 64 : 32;
        writeMemSized(snap.memory, ptr, bits, BigInt(parsed));
        matched++;
      }
    }
    snap.regs.rax = BigInt(matched);
    snap.lastChangedRegs.push('rax');
    addLog(`sscanf("${inputStr}", "${fmtStr}") -> matched ${matched}`, 'info');
    return { handled: true };
  }

  if (clean === 'strtol' || clean === 'atoi') {
    const s = readCString(snap.memory, arg1).trim();
    const num = parseInt(s, 10);
    snap.regs.rax = Number.isNaN(num) ? 0n : BigInt(num) & MASK_64;
    snap.lastChangedRegs.push('rax');
    addLog(`${clean}("${s}") -> ${toSigned(snap.regs.rax, 64)}`, 'info');
    return { handled: true };
  }

  if (clean === 'phase_defused') {
    addLog(`phase_defused() called`, 'success');
    return { handled: true };
  }

  return { handled: false };
}

function executeSingleInstruction(
  program: ParsedProgram,
  prevSnap: GdbSnapshot,
): { nextSnap: GdbSnapshot; logs: Array<{ text: string; kind: GdbLogEntry['kind'] }> } {
  const snap = cloneSnapshot(prevSnap);
  snap.lastChangedRegs = [];
  snap.lastMemoryWrites = [];
  const emittedLogs: Array<{ text: string; kind: GdbLogEntry['kind'] }> = [];
  const addLog = (text: string, kind: GdbLogEntry['kind']) => emittedLogs.push({ text, kind });

  if (snap.status === 'exploded' || snap.status === 'defused' || snap.status === 'halted') {
    return { nextSnap: snap, logs: emittedLogs };
  }

  const ripHex = formatHex(snap.regs.rip);
  const inst = program.byAddress.get(ripHex);

  if (!inst) {
    const sentinel = program.is32Bit ? RETURN_SENTINEL_32 : RETURN_SENTINEL;
    if (snap.regs.rip === sentinel) {
      snap.status = 'defused';
      snap.statusMessage = '✅ Returned cleanly without triggering explode_bomb!';
      addLog(snap.statusMessage, 'success');
      return { nextSnap: snap, logs: emittedLogs };
    }
    snap.status = 'halted';
    snap.statusMessage = `Execution reached end of known disassembly at ${ripHex}`;
    addLog(snap.statusMessage, 'info');
    return { nextSnap: snap, logs: emittedLogs };
  }

  snap.status = 'paused';
  snap.stepCount += 1;

  const nextSeqRip = getNextSequentialAddress(program, inst);
  const m = inst.mnemonic;
  const ops = inst.operands;
  const ptrBits: 32 | 64 = program.is32Bit ? 32 : 64;
  const ptrBytes = program.is32Bit ? 4n : 8n;
  const ptrMask = program.is32Bit ? MASK_32 : MASK_64;
  const bits = inferOpBits(m, ops);

  const readOp = (op: string, opBits: 8 | 16 | 32 | 64 = bits): bigint => {
    if (op.startsWith('$')) {
      return parseNumberLiteral(op.slice(1)) & maskForBits(opBits);
    }
    const r = readRegSized(snap.regs, op);
    if (r) return r.value & maskForBits(opBits);
    const ea = computeEffectiveAddress(op, snap.regs, nextSeqRip, program.is32Bit);
    if (ea !== null) {
      return readMemSized(snap.memory, ea, opBits);
    }
    return parseNumberLiteral(op) & maskForBits(opBits);
  };

  const writeOp = (op: string, val: bigint, opBits: 8 | 16 | 32 | 64 = bits) => {
    const canon = writeRegSized(snap.regs, op, val);
    if (canon) {
      if (!snap.lastChangedRegs.includes(canon)) snap.lastChangedRegs.push(canon);
      return;
    }
    const ea = computeEffectiveAddress(op, snap.regs, nextSeqRip, program.is32Bit);
    if (ea !== null) {
      writeMemSized(snap.memory, ea, opBits, val);
      snap.lastMemoryWrites.push({
        addr: formatHex(ea),
        valueHex: formatHex(val & maskForBits(opBits)),
      });
    }
  };

  let jumped = false;

  if (m === 'nop' || m === 'endbr64') {
    // No-op
  } else if (
    m === 'mov' ||
    m === 'movq' ||
    m === 'movl' ||
    m === 'movw' ||
    m === 'movb' ||
    m === 'movabs' ||
    m === 'movabsq'
  ) {
    const val = readOp(ops[0], bits);
    writeOp(ops[1], val, bits);
  } else if (m === 'movzbl' || m === 'movzbq' || m === 'movzwl' || m === 'movzwq') {
    const srcBits: 8 | 16 = m.includes('b') ? 8 : 16;
    const dstBits: 32 | 64 = m.endsWith('q') ? 64 : 32;
    const val = readOp(ops[0], srcBits);
    writeOp(ops[1], val, dstBits);
  } else if (m === 'movsbl' || m === 'movsbq' || m === 'movswl' || m === 'movswq' || m === 'movslq') {
    const srcBits: 8 | 16 | 32 = m.includes('b') ? 8 : m.includes('w') ? 16 : 32;
    const dstBits: 32 | 64 = m.endsWith('q') ? 64 : 32;
    const val = readOp(ops[0], srcBits);
    writeOp(ops[1], signExtend(val, srcBits, dstBits), dstBits);
  } else if (m === 'lea' || m === 'leaq' || m === 'leal') {
    const ea = computeEffectiveAddress(ops[0], snap.regs, nextSeqRip, program.is32Bit);
    if (ea !== null) {
      const dstBits = lookupRegister(ops[1])?.bits ?? bits;
      writeOp(ops[1], ea, dstBits);
    }
  } else if (m === 'push' || m === 'pushq' || m === 'pushl') {
    const pBits: 32 | 64 = m === 'pushl' ? 32 : m === 'pushq' ? 64 : ptrBits;
    const pBytes = pBits === 32 ? 4n : 8n;
    const val = readOp(ops[0], pBits);
    snap.regs.rsp = (snap.regs.rsp - pBytes) & ptrMask;
    if (!snap.lastChangedRegs.includes('rsp')) snap.lastChangedRegs.push('rsp');
    writeMemSized(snap.memory, snap.regs.rsp, pBits, val);
  } else if (m === 'pop' || m === 'popq' || m === 'popl') {
    const pBits: 32 | 64 = m === 'popl' ? 32 : m === 'popq' ? 64 : ptrBits;
    const pBytes = pBits === 32 ? 4n : 8n;
    const val = readMemSized(snap.memory, snap.regs.rsp, pBits);
    snap.regs.rsp = (snap.regs.rsp + pBytes) & ptrMask;
    if (!snap.lastChangedRegs.includes('rsp')) snap.lastChangedRegs.push('rsp');
    writeOp(ops[0], val, pBits);
  } else if (m === 'add' || m === 'addq' || m === 'addl' || m === 'addw' || m === 'addb') {
    const src = readOp(ops[0], bits);
    const dst = readOp(ops[1], bits);
    const { result, flags } = updateFlagsAdd(dst, src, bits);
    snap.flags = flags;
    writeOp(ops[1], result, bits);
  } else if (m === 'sub' || m === 'subq' || m === 'subl' || m === 'subw' || m === 'subb') {
    const src = readOp(ops[0], bits);
    const dst = readOp(ops[1], bits);
    const { result, flags } = updateFlagsSub(dst, src, bits);
    snap.flags = flags;
    writeOp(ops[1], result, bits);
  } else if (m === 'inc' || m === 'incl' || m === 'incq') {
    const dst = readOp(ops[0], bits);
    const { result, flags } = updateFlagsAdd(dst, 1n, bits);
    snap.flags = { ...flags, cf: snap.flags.cf };
    writeOp(ops[0], result, bits);
  } else if (m === 'dec' || m === 'decl' || m === 'decq') {
    const dst = readOp(ops[0], bits);
    const { result, flags } = updateFlagsSub(dst, 1n, bits);
    snap.flags = { ...flags, cf: snap.flags.cf };
    writeOp(ops[0], result, bits);
  } else if (m === 'neg' || m === 'negl' || m === 'negq') {
    const dst = readOp(ops[0], bits);
    const { result, flags } = updateFlagsSub(0n, dst, bits);
    snap.flags = flags;
    writeOp(ops[0], result, bits);
  } else if (m === 'not' || m === 'notl' || m === 'notq') {
    const dst = readOp(ops[0], bits);
    writeOp(ops[0], ~dst & maskForBits(bits), bits);
  } else if (m === 'imul' || m === 'imull' || m === 'imulq') {
    if (ops.length === 1) {
      const s = toSigned(readOp(ops[0], bits), bits);
      const a = toSigned(readRegSized(snap.regs, bits === 64 ? '%rax' : '%eax')!.value, bits);
      const prod = a * s;
      if (bits === 64) {
        snap.regs.rax = prod & MASK_64;
        snap.regs.rdx = (prod >> 64n) & MASK_64;
      } else {
        snap.regs.rax = prod & MASK_32;
        snap.regs.rdx = (prod >> 32n) & MASK_32;
      }
      snap.lastChangedRegs.push('rax', 'rdx');
    } else if (ops.length === 2) {
      const s = toSigned(readOp(ops[0], bits), bits);
      const d = toSigned(readOp(ops[1], bits), bits);
      writeOp(ops[1], (d * s) & maskForBits(bits), bits);
    } else if (ops.length === 3) {
      const imm = toSigned(readOp(ops[0], bits), bits);
      const s = toSigned(readOp(ops[1], bits), bits);
      writeOp(ops[2], (s * imm) & maskForBits(bits), bits);
    }
  } else if (m === 'cdq') {
    const eaxSigned = toSigned(snap.regs.rax & MASK_32, 32);
    snap.regs.rdx = eaxSigned < 0n ? MASK_32 : 0n;
    snap.lastChangedRegs.push('rdx');
  } else if (m === 'cqo') {
    const raxSigned = toSigned(snap.regs.rax, 64);
    snap.regs.rdx = raxSigned < 0n ? MASK_64 : 0n;
    snap.lastChangedRegs.push('rdx');
  } else if (m === 'cdqe') {
    snap.regs.rax = signExtend(snap.regs.rax & MASK_32, 32, 64);
    snap.lastChangedRegs.push('rax');
  } else if (m === 'idiv' || m === 'idivl' || m === 'idivq') {
    const divisor = toSigned(readOp(ops[0], bits), bits);
    if (divisor !== 0n) {
      const shift = BigInt(bits);
      const high = toSigned(snap.regs.rdx & maskForBits(bits), bits);
      const low = snap.regs.rax & maskForBits(bits);
      const dividend = (high << shift) | low;
      const q = dividend / divisor;
      const r = dividend % divisor;
      snap.regs.rax = q & maskForBits(bits);
      snap.regs.rdx = r & maskForBits(bits);
      snap.lastChangedRegs.push('rax', 'rdx');
    }
  } else if (m === 'and' || m === 'andq' || m === 'andl' || m === 'andb') {
    const res = readOp(ops[0], bits) & readOp(ops[1], bits);
    snap.flags = updateFlagsLogic(res, bits);
    writeOp(ops[1], res, bits);
  } else if (m === 'or' || m === 'orq' || m === 'orl' || m === 'orb') {
    const res = readOp(ops[0], bits) | readOp(ops[1], bits);
    snap.flags = updateFlagsLogic(res, bits);
    writeOp(ops[1], res, bits);
  } else if (m === 'xor' || m === 'xorq' || m === 'xorl' || m === 'xorb') {
    const res = readOp(ops[0], bits) ^ readOp(ops[1], bits);
    snap.flags = updateFlagsLogic(res, bits);
    writeOp(ops[1], res, bits);
  } else if (m === 'shl' || m === 'shll' || m === 'shlq' || m === 'sal' || m === 'sall' || m === 'salq') {
    const cnt = ops.length === 1 ? 1n : readOp(ops[0], 8) & 0x3fn;
    const target = ops.length === 1 ? ops[0] : ops[1];
    const res = (readOp(target, bits) << cnt) & maskForBits(bits);
    snap.flags = updateFlagsLogic(res, bits);
    writeOp(target, res, bits);
  } else if (m === 'shr' || m === 'shrl' || m === 'shrq') {
    const cnt = ops.length === 1 ? 1n : readOp(ops[0], 8) & 0x3fn;
    const target = ops.length === 1 ? ops[0] : ops[1];
    const res = (readOp(target, bits) >> cnt) & maskForBits(bits);
    snap.flags = updateFlagsLogic(res, bits);
    writeOp(target, res, bits);
  } else if (m === 'sar' || m === 'sarl' || m === 'sarq') {
    const cnt = ops.length === 1 ? 1n : readOp(ops[0], 8) & 0x3fn;
    const target = ops.length === 1 ? ops[0] : ops[1];
    const signedVal = toSigned(readOp(target, bits), bits);
    const res = (signedVal >> cnt) & maskForBits(bits);
    snap.flags = updateFlagsLogic(res, bits);
    writeOp(target, res, bits);
  } else if (m === 'cmp' || m === 'cmpq' || m === 'cmpl' || m === 'cmpw' || m === 'cmpb') {
    const src = readOp(ops[0], bits);
    const dst = readOp(ops[1], bits);
    const { flags } = updateFlagsSub(dst, src, bits);
    snap.flags = flags;
  } else if (m === 'test' || m === 'testq' || m === 'testl' || m === 'testw' || m === 'testb') {
    const res = readOp(ops[0], bits) & readOp(ops[1], bits);
    snap.flags = updateFlagsLogic(res, bits);
  } else if (m.startsWith('set') && ops.length === 1) {
    const cond = m.slice(3);
    const bit = evaluateCondition(cond, snap.flags) ? 1n : 0n;
    writeOp(ops[0], bit, 8);
  } else if (m.startsWith('cmov') && ops.length === 2) {
    const cond = m.replace(/q$|l$|w$/, '').slice(4);
    if (evaluateCondition(cond, snap.flags)) {
      const val = readOp(ops[0], bits);
      writeOp(ops[1], val, bits);
    }
  } else if (m === 'jmp') {
    let targetAddr: bigint | null = null;
    if (inst.jumpTargetAddr) {
      targetAddr = parseNumberLiteral(inst.jumpTargetAddr);
    } else if (ops[0]?.startsWith('*')) {
      const inner = ops[0].slice(1);
      const r = readRegSized(snap.regs, inner);
      if (r) {
        targetAddr = r.value;
      } else {
        const ea = computeEffectiveAddress(inner, snap.regs, nextSeqRip, program.is32Bit);
        if (ea !== null) targetAddr = readMemSized(snap.memory, ea, ptrBits);
      }
    }
    if (targetAddr !== null && targetAddr !== 0n) {
      snap.regs.rip = targetAddr;
      jumped = true;
    }
  } else if (inst.isConditionalJump) {
    const cond = m.slice(1);
    if (evaluateCondition(cond, snap.flags) && inst.jumpTargetAddr) {
      snap.regs.rip = parseNumberLiteral(inst.jumpTargetAddr);
      jumped = true;
    }
  } else if (m === 'call') {
    const targetFn =
      (inst.jumpTargetSymbol && program.byName.get(inst.jumpTargetSymbol)) ||
      (inst.jumpTargetAddr && program.byAddress.get(inst.jumpTargetAddr)
        ? program.byName.get(program.byAddress.get(inst.jumpTargetAddr)!.functionName)
        : undefined);

    if (targetFn) {
      // Push return address & enter callee
      snap.regs.rsp = (snap.regs.rsp - ptrBytes) & ptrMask;
      writeMemSized(snap.memory, snap.regs.rsp, ptrBits, nextSeqRip);
      snap.lastChangedRegs.push('rsp');
      snap.callStack.push({
        functionName: targetFn.name,
        entryAddr: targetFn.startAddr,
        returnAddr: formatHex(nextSeqRip),
        framePointerHex: formatHex(snap.regs.rbp),
      });
      snap.regs.rip = BigInt(targetFn.startAddrNum);
      jumped = true;
    } else {
      const sym = inst.jumpTargetSymbol ?? inst.jumpTargetAddr ?? 'unknown';
      const res = handleIntrinsicCall(sym, snap, inst.address, program.is32Bit, addLog);
      if (!res.handled) {
        addLog(`External call <${sym}> stubbed (returns 0 in %rax)`, 'info');
        snap.regs.rax = 0n;
        snap.lastChangedRegs.push('rax');
      }
      if (res.exploded) {
        return { nextSnap: snap, logs: emittedLogs };
      }
    }
  } else if (m === 'leave') {
    snap.regs.rsp = snap.regs.rbp;
    const savedRbp = readMemSized(snap.memory, snap.regs.rsp, ptrBits);
    snap.regs.rsp = (snap.regs.rsp + ptrBytes) & ptrMask;
    snap.regs.rbp = savedRbp;
    snap.lastChangedRegs.push('rsp', 'rbp');
  } else if (m === 'ret') {
    const sentinel = program.is32Bit ? RETURN_SENTINEL_32 : RETURN_SENTINEL;
    const retAddr = readMemSized(snap.memory, snap.regs.rsp, ptrBits);
    snap.regs.rsp = (snap.regs.rsp + ptrBytes) & ptrMask;
    snap.lastChangedRegs.push('rsp');
    if (snap.callStack.length > 1) {
      snap.callStack.pop();
    }
    if (retAddr === sentinel || retAddr === 0n) {
      snap.regs.rip = sentinel;
      snap.status = 'defused';
      snap.statusMessage = '✅ Returned from function without exploding! Phase defused.';
      addLog(snap.statusMessage, 'success');
      return { nextSnap: snap, logs: emittedLogs };
    }
    snap.regs.rip = retAddr;
    jumped = true;
  }

  if (!jumped) {
    snap.regs.rip = nextSeqRip;
  }
  if (!snap.lastChangedRegs.includes('rip')) {
    snap.lastChangedRegs.push('rip');
  }

  return { nextSnap: snap, logs: emittedLogs };
}

function appendLogs(
  session: GdbSession,
  command: string | undefined,
  emitted: Array<{ text: string; kind: GdbLogEntry['kind'] }>,
): { logs: GdbLogEntry[]; nextLogId: number } {
  const logs = [...session.logs];
  let nextId = session.nextLogId;
  if (command) {
    logs.push({ id: nextId++, command, text: command, kind: 'cmd' });
  }
  for (const item of emitted) {
    logs.push({ id: nextId++, text: item.text, kind: item.kind });
  }
  return { logs: logs.slice(-60), nextLogId: nextId };
}

export function stepInstruction(session: GdbSession): GdbSession {
  const history = [...session.history.slice(-150), cloneSnapshot(session.snapshot)];
  const { nextSnap, logs: emitted } = executeSingleInstruction(
    session.program,
    session.snapshot,
  );
  const { logs, nextLogId } = appendLogs(session, 'si', emitted);
  return {
    ...session,
    snapshot: nextSnap,
    history,
    logs,
    nextLogId,
  };
}

export function stepOver(session: GdbSession): GdbSession {
  const curRipHex = formatHex(session.snapshot.regs.rip);
  const curInst = session.program.byAddress.get(curRipHex);
  const targetDepth = session.snapshot.callStack.length;

  // If not a local `call` into a disassembled function, `ni` is identical to 1 step
  const isLocalCall =
    curInst?.isCall &&
    ((curInst.jumpTargetSymbol && session.program.byName.has(curInst.jumpTargetSymbol)) ||
      (curInst.jumpTargetAddr && session.program.byAddress.has(curInst.jumpTargetAddr)));

  if (!isLocalCall) {
    const history = [...session.history.slice(-150), cloneSnapshot(session.snapshot)];
    const { nextSnap, logs: emitted } = executeSingleInstruction(
      session.program,
      session.snapshot,
    );
    const { logs, nextLogId } = appendLogs(session, 'ni', emitted);
    return { ...session, snapshot: nextSnap, history, logs, nextLogId };
  }

  const history = [...session.history.slice(-150), cloneSnapshot(session.snapshot)];
  let snap = session.snapshot;
  const allEmitted: Array<{ text: string; kind: GdbLogEntry['kind'] }> = [];
  const nextBps = new Map(session.breakpoints);

  for (let i = 0; i < MAX_RUN_STEPS; i++) {
    const res = executeSingleInstruction(session.program, snap);
    snap = res.nextSnap;
    allEmitted.push(...res.logs);

    if (snap.status === 'exploded' || snap.status === 'defused' || snap.status === 'halted') {
      break;
    }

    const ripHex = formatHex(snap.regs.rip);
    const bp = nextBps.get(ripHex);
    if (bp && bp.enabled) {
      nextBps.set(ripHex, { ...bp, hits: bp.hits + 1 });
      allEmitted.push({ text: `Hit breakpoint at ${ripHex}`, kind: 'warn' });
      break;
    }

    if (snap.callStack.length <= targetDepth) {
      break;
    }
  }

  const { logs, nextLogId } = appendLogs(session, 'ni', allEmitted);
  return { ...session, snapshot: snap, history, breakpoints: nextBps, logs, nextLogId };
}

export function finishFunction(session: GdbSession): GdbSession {
  const startDepth = session.snapshot.callStack.length;
  const history = [...session.history.slice(-150), cloneSnapshot(session.snapshot)];
  let snap = session.snapshot;
  const allEmitted: Array<{ text: string; kind: GdbLogEntry['kind'] }> = [];
  const nextBps = new Map(session.breakpoints);

  for (let i = 0; i < MAX_RUN_STEPS; i++) {
    const res = executeSingleInstruction(session.program, snap);
    snap = res.nextSnap;
    allEmitted.push(...res.logs);

    if (snap.status === 'exploded' || snap.status === 'defused' || snap.status === 'halted') {
      break;
    }

    const ripHex = formatHex(snap.regs.rip);
    const bp = nextBps.get(ripHex);
    if (bp && bp.enabled) {
      nextBps.set(ripHex, { ...bp, hits: bp.hits + 1 });
      allEmitted.push({ text: `Hit breakpoint at ${ripHex}`, kind: 'warn' });
      break;
    }

    if (snap.callStack.length < startDepth) {
      break;
    }
  }

  const { logs, nextLogId } = appendLogs(session, 'finish', allEmitted);
  return { ...session, snapshot: snap, history, breakpoints: nextBps, logs, nextLogId };
}

export function continueExecution(session: GdbSession): GdbSession {
  const history = [...session.history.slice(-150), cloneSnapshot(session.snapshot)];
  let snap = session.snapshot;
  const allEmitted: Array<{ text: string; kind: GdbLogEntry['kind'] }> = [];
  const nextBps = new Map(session.breakpoints);
  let steps = 0;

  for (let i = 0; i < MAX_RUN_STEPS; i++) {
    const res = executeSingleInstruction(session.program, snap);
    snap = res.nextSnap;
    allEmitted.push(...res.logs);
    steps++;

    if (snap.status === 'exploded' || snap.status === 'defused' || snap.status === 'halted') {
      break;
    }

    const ripHex = formatHex(snap.regs.rip);
    const bp = nextBps.get(ripHex);
    if (bp && bp.enabled) {
      nextBps.set(ripHex, { ...bp, hits: bp.hits + 1 });
      allEmitted.push({
        text: `Breakpoint ${ripHex} hit after ${steps} instruction(s)`,
        kind: 'warn',
      });
      break;
    }
  }

  if (steps >= MAX_RUN_STEPS && snap.status === 'paused') {
    allEmitted.push({
      text: `Paused after ${MAX_RUN_STEPS} instructions (loop safety limit)`,
      kind: 'warn',
    });
  }

  const { logs, nextLogId } = appendLogs(session, 'c', allEmitted);
  return { ...session, snapshot: snap, history, breakpoints: nextBps, logs, nextLogId };
}

export function stepBack(session: GdbSession): GdbSession {
  if (session.history.length === 0) return session;
  const prev = session.history[session.history.length - 1];
  const { logs, nextLogId } = appendLogs(session, 'step-back', [
    { text: `Reverted to step #${prev.stepCount} (${formatHex(prev.regs.rip)})`, kind: 'info' },
  ]);
  return {
    ...session,
    snapshot: prev,
    history: session.history.slice(0, -1),
    logs,
    nextLogId,
  };
}

export function getStackWords(
  snap: GdbSnapshot,
  count = 8,
  is32Bit = false,
): Array<{ offset: number; addrHex: string; valueHex: string; signed32: string; asciiHint?: string }> {
  const rows: Array<{
    offset: number;
    addrHex: string;
    valueHex: string;
    signed32: string;
    asciiHint?: string;
  }> = [];
  const step = is32Bit ? 4 : 8;
  const bits: 32 | 64 = is32Bit ? 32 : 64;
  const mask = is32Bit ? MASK_32 : MASK_64;
  for (let i = 0; i < count; i++) {
    const offset = i * step;
    const addr = (snap.regs.rsp + BigInt(offset)) & mask;
    const word = readMemSized(snap.memory, addr, bits);
    const low32 = toSigned(word & MASK_32, 32).toString();
    const asciiHint = looksLikePrintableString(snap.memory, word) ?? undefined;
    rows.push({
      offset,
      addrHex: formatHex(addr),
      valueHex: formatHex(word),
      signed32: low32,
      asciiHint,
    });
  }
  return rows;
}
