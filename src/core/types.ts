export type Language = 'zh' | 'en';
export type ThemeMode = 'light' | 'dark';

export type TokenKind =
  | 'mnemonic'
  | 'register'
  | 'immediate'
  | 'memory'
  | 'symbol'
  | 'address'
  | 'punctuation'
  | 'comment';

export interface TokenMeta {
  baseReg?: string;
  indexReg?: string;
  scale?: number;
  disp?: string;
  targetAddr?: string;
  targetSymbol?: string;
  regCanonical?: RegisterName;
  regWidthBits?: 8 | 16 | 32 | 64;
}

export interface AsmToken {
  text: string;
  kind: TokenKind;
  normalized?: string;
  meta?: TokenMeta;
}

export interface AsmInstruction {
  address: string;
  addressNum: number;
  offsetLabel?: string;
  bytes?: string;
  mnemonic: string;
  rawOperands: string;
  operands: string[];
  tokens: AsmToken[];
  comment?: string;
  functionName: string;
  jumpTargetAddr?: string;
  jumpTargetSymbol?: string;
  isCall: boolean;
  isJump: boolean;
  isConditionalJump: boolean;
  isReturn: boolean;
  rawLine: string;
  lineIndex: number;
}

export interface AsmFunction {
  name: string;
  startAddr: string;
  endAddr: string;
  startAddrNum: number;
  endAddrNum: number;
  instructions: AsmInstruction[];
  colorIndex: number;
}

export type ScopeKind = 'function' | 'loop' | 'branch';

export type ScopeColorId =
  | 'fn-0'
  | 'fn-1'
  | 'fn-2'
  | 'fn-3'
  | 'loop-1'
  | 'loop-2'
  | 'loop-3'
  | 'branch-1'
  | 'branch-2';

export interface CodeScope {
  id: string;
  kind: ScopeKind;
  depth: number;
  labelZh: string;
  labelEn: string;
  colorId: ScopeColorId;
  functionName: string;
  startAddrNum: number;
  endAddrNum: number;
  headerAddr?: string;
  backEdgeFromAddr?: string;
}

export interface AnalyzedInstruction extends AsmInstruction {
  scopeIds: string[];
  primaryScopeId: string;
  colorId: ScopeColorId;
  loopDepth: number;
  branchDepth: number;
  indentRails: Array<{ scopeId: string; colorId: ScopeColorId; kind: ScopeKind }>;
  isLoopHeader: boolean;
  isLoopBackEdge: boolean;
}

export interface ParsedProgram {
  functions: AsmFunction[];
  instructions: AnalyzedInstruction[];
  byAddress: Map<string, AnalyzedInstruction>;
  byName: Map<string, AsmFunction>;
  scopes: CodeScope[];
  entryAddress: string;
  entryFunction: string;
  is32Bit: boolean;
  detectedStrings: RodataEntry[];
  warnings: string[];
}

export interface CLine {
  id: string;
  text: string;
  indent: number;
  scopeIds: string[];
  primaryScopeId: string;
  colorId: ScopeColorId;
  indentRails: Array<{ scopeId: string; colorId: ScopeColorId; kind: ScopeKind }>;
  asmAddresses: string[];
  functionName: string;
  comment?: string;
}

export interface CVarInfo {
  name: string;
  kind: 'stack' | 'register' | 'param';
  asmRef: string;
  baseReg?: RegisterName;
  stackOffset?: number;
  hintZh?: string;
  hintEn?: string;
}

export interface DecompileResult {
  lines: CLine[];
  fullCode: string;
  vars: Record<string, CVarInfo>;
}

export type RegisterName =
  | 'rax'
  | 'rbx'
  | 'rcx'
  | 'rdx'
  | 'rsi'
  | 'rdi'
  | 'rbp'
  | 'rsp'
  | 'r8'
  | 'r9'
  | 'r10'
  | 'r11'
  | 'r12'
  | 'r13'
  | 'r14'
  | 'r15'
  | 'rip';

export interface FlagsState {
  zf: boolean;
  sf: boolean;
  cf: boolean;
  of: boolean;
}

export interface StackFrame {
  functionName: string;
  entryAddr: string;
  returnAddr: string;
  framePointerHex: string;
}

export type GdbStatus =
  | 'ready'
  | 'paused'
  | 'defused'
  | 'exploded'
  | 'halted'
  | 'error';

export interface GdbLogEntry {
  id: number;
  command?: string;
  text: string;
  kind: 'info' | 'cmd' | 'warn' | 'error' | 'success';
}

export interface Breakpoint {
  address: string;
  enabled: boolean;
  hits: number;
  functionName?: string;
}

export interface RodataEntry {
  address: string;
  label?: string;
  kind: 'string' | 'int32_array' | 'int64_array';
  value: string;
}

export interface GdbSnapshot {
  regs: Record<RegisterName, bigint>;
  flags: FlagsState;
  memory: Map<bigint, number>;
  callStack: StackFrame[];
  status: GdbStatus;
  statusMessage?: string;
  stepCount: number;
  lastChangedRegs: RegisterName[];
  lastMemoryWrites: Array<{ addr: string; valueHex: string }>;
}

export interface TokenExplanation {
  token: string;
  category: 'register' | 'memory' | 'mnemonic' | 'address' | 'symbol' | 'immediate';
  title: string;
  subtitle: string;
  summaryZh: string;
  summaryEn: string;
  liveValue?: {
    hex: string;
    signed: string;
    unsigned: string;
    hint?: string;
  };
  contextRoleZh?: string;
  contextRoleEn?: string;
  tipsZh?: string[];
  tipsEn?: string[];
}

export interface BombPreset {
  id: string;
  titleZh: string;
  titleEn: string;
  subtitleZh: string;
  subtitleEn: string;
  defaultInput: string;
  answerHintZh: string;
  answerHintEn: string;
  rodata: RodataEntry[];
  assembly: string;
}
