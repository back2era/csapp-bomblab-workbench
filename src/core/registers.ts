import type { RegisterName } from './types';

export interface RegInfo {
  canonical: RegisterName;
  bits: 8 | 16 | 32 | 64;
  highByte?: boolean;
  abiRoleZh: string;
  abiRoleEn: string;
  conventionZh: string;
  conventionEn: string;
}

export const ALL_REGS: RegisterName[] = [
  'rax',
  'rbx',
  'rcx',
  'rdx',
  'rsi',
  'rdi',
  'rbp',
  'rsp',
  'r8',
  'r9',
  'r10',
  'r11',
  'r12',
  'r13',
  'r14',
  'r15',
  'rip',
];

const ABI_ROLES: Record<
  RegisterName,
  { roleZh: string; roleEn: string; convZh: string; convEn: string }
> = {
  rax: {
    roleZh: '函数返回值 / 累加器（%eax 为低 32 位）',
    roleEn: 'Return value / Accumulator (%eax = lower 32 bits)',
    convZh: '调用者保存 (Caller-saved)',
    convEn: 'Caller-saved',
  },
  rbx: {
    roleZh: '通用基址寄存器（常在循环中保存数组指针或持久变量）',
    roleEn: 'General-purpose base register (often holds array base or loop state)',
    convZh: '被调用者保存 (Callee-saved)',
    convEn: 'Callee-saved',
  },
  rcx: {
    roleZh: '第 4 个整数/指针参数 / 计数器',
    roleEn: '4th integer/pointer argument / loop counter',
    convZh: '调用者保存 (Caller-saved)',
    convEn: 'Caller-saved',
  },
  rdx: {
    roleZh: '第 3 个整数/指针参数 / 乘除高位',
    roleEn: '3rd integer/pointer argument / mul-div high word',
    convZh: '调用者保存 (Caller-saved)',
    convEn: 'Caller-saved',
  },
  rsi: {
    roleZh: '第 2 个整数/指针参数（如 sscanf 格式串或对比目标）',
    roleEn: '2nd integer/pointer argument (e.g. sscanf format or target string)',
    convZh: '调用者保存 (Caller-saved)',
    convEn: 'Caller-saved',
  },
  rdi: {
    roleZh: '第 1 个整数/指针参数（BombLab 中常为当前输入行 char *input）',
    roleEn: '1st integer/pointer argument (often char *input in BombLab)',
    convZh: '调用者保存 (Caller-saved)',
    convEn: 'Caller-saved',
  },
  rbp: {
    roleZh: '栈帧基址指针 / 被调用者保存寄存器',
    roleEn: 'Base frame pointer / Callee-saved register',
    convZh: '被调用者保存 (Callee-saved)',
    convEn: 'Callee-saved',
  },
  rsp: {
    roleZh: '栈顶指针（指向当前栈帧最低地址，向下增长）',
    roleEn: 'Stack pointer (points to top of stack, grows downward)',
    convZh: '特殊指针 (Stack Pointer)',
    convEn: 'Special pointer',
  },
  r8: {
    roleZh: '第 5 个整数/指针参数',
    roleEn: '5th integer/pointer argument',
    convZh: '调用者保存 (Caller-saved)',
    convEn: 'Caller-saved',
  },
  r9: {
    roleZh: '第 6 个整数/指针参数',
    roleEn: '6th integer/pointer argument',
    convZh: '调用者保存 (Caller-saved)',
    convEn: 'Caller-saved',
  },
  r10: {
    roleZh: '临时寄存器 / 静态链指针',
    roleEn: 'Temporary register',
    convZh: '调用者保存 (Caller-saved)',
    convEn: 'Caller-saved',
  },
  r11: {
    roleZh: '临时寄存器',
    roleEn: 'Temporary register',
    convZh: '调用者保存 (Caller-saved)',
    convEn: 'Caller-saved',
  },
  r12: {
    roleZh: '跨函数调用持久保存的局部变量寄存器',
    roleEn: 'Persistent local variable across function calls',
    convZh: '被调用者保存 (Callee-saved)',
    convEn: 'Callee-saved',
  },
  r13: {
    roleZh: '跨函数调用持久保存的局部变量寄存器',
    roleEn: 'Persistent local variable across function calls',
    convZh: '被调用者保存 (Callee-saved)',
    convEn: 'Callee-saved',
  },
  r14: {
    roleZh: '跨函数调用持久保存的局部变量寄存器',
    roleEn: 'Persistent local variable across function calls',
    convZh: '被调用者保存 (Callee-saved)',
    convEn: 'Callee-saved',
  },
  r15: {
    roleZh: '跨函数调用持久保存的局部变量寄存器',
    roleEn: 'Persistent local variable across function calls',
    convZh: '被调用者保存 (Callee-saved)',
    convEn: 'Callee-saved',
  },
  rip: {
    roleZh: '指令指针（当前或下一条即将执行的机器指令地址）',
    roleEn: 'Instruction pointer (address of current/next instruction)',
    convZh: '程序计数器 (Program Counter)',
    convEn: 'Program Counter',
  },
};

const REG_ALIAS_TABLE: Record<
  string,
  { canonical: RegisterName; bits: 8 | 16 | 32 | 64; highByte?: boolean }
> = {
  rax: { canonical: 'rax', bits: 64 },
  eax: { canonical: 'rax', bits: 32 },
  ax: { canonical: 'rax', bits: 16 },
  al: { canonical: 'rax', bits: 8 },
  ah: { canonical: 'rax', bits: 8, highByte: true },

  rbx: { canonical: 'rbx', bits: 64 },
  ebx: { canonical: 'rbx', bits: 32 },
  bx: { canonical: 'rbx', bits: 16 },
  bl: { canonical: 'rbx', bits: 8 },
  bh: { canonical: 'rbx', bits: 8, highByte: true },

  rcx: { canonical: 'rcx', bits: 64 },
  ecx: { canonical: 'rcx', bits: 32 },
  cx: { canonical: 'rcx', bits: 16 },
  cl: { canonical: 'rcx', bits: 8 },
  ch: { canonical: 'rcx', bits: 8, highByte: true },

  rdx: { canonical: 'rdx', bits: 64 },
  edx: { canonical: 'rdx', bits: 32 },
  dx: { canonical: 'rdx', bits: 16 },
  dl: { canonical: 'rdx', bits: 8 },
  dh: { canonical: 'rdx', bits: 8, highByte: true },

  rsi: { canonical: 'rsi', bits: 64 },
  esi: { canonical: 'rsi', bits: 32 },
  si: { canonical: 'rsi', bits: 16 },
  sil: { canonical: 'rsi', bits: 8 },

  rdi: { canonical: 'rdi', bits: 64 },
  edi: { canonical: 'rdi', bits: 32 },
  di: { canonical: 'rdi', bits: 16 },
  dil: { canonical: 'rdi', bits: 8 },

  rbp: { canonical: 'rbp', bits: 64 },
  ebp: { canonical: 'rbp', bits: 32 },
  bp: { canonical: 'rbp', bits: 16 },
  bpl: { canonical: 'rbp', bits: 8 },

  rsp: { canonical: 'rsp', bits: 64 },
  esp: { canonical: 'rsp', bits: 32 },
  sp: { canonical: 'rsp', bits: 16 },
  spl: { canonical: 'rsp', bits: 8 },

  rip: { canonical: 'rip', bits: 64 },
  eip: { canonical: 'rip', bits: 32 },
};

for (let i = 8; i <= 15; i++) {
  const canon = `r${i}` as RegisterName;
  REG_ALIAS_TABLE[`r${i}`] = { canonical: canon, bits: 64 };
  REG_ALIAS_TABLE[`r${i}d`] = { canonical: canon, bits: 32 };
  REG_ALIAS_TABLE[`r${i}w`] = { canonical: canon, bits: 16 };
  REG_ALIAS_TABLE[`r${i}b`] = { canonical: canon, bits: 8 };
}

export function lookupRegister(raw: string): RegInfo | null {
  const clean = raw.trim().replace(/^%/, '').toLowerCase();
  const entry = REG_ALIAS_TABLE[clean];
  if (!entry) return null;
  const abi = ABI_ROLES[entry.canonical];
  return {
    canonical: entry.canonical,
    bits: entry.bits,
    highByte: entry.highByte,
    abiRoleZh: abi.roleZh,
    abiRoleEn: abi.roleEn,
    conventionZh: abi.convZh,
    conventionEn: abi.convEn,
  };
}

export function getRegAbiInfo(reg: RegisterName) {
  return ABI_ROLES[reg];
}

export const MASK_64 = (1n << 64n) - 1n;
export const MASK_32 = (1n << 32n) - 1n;
export const MASK_16 = (1n << 16n) - 1n;
export const MASK_8 = (1n << 8n) - 1n;

export function maskForBits(bits: 8 | 16 | 32 | 64): bigint {
  if (bits === 64) return MASK_64;
  if (bits === 32) return MASK_32;
  if (bits === 16) return MASK_16;
  return MASK_8;
}

export function toSigned(val: bigint, bits: 8 | 16 | 32 | 64): bigint {
  const masked = val & maskForBits(bits);
  const signBit = 1n << BigInt(bits - 1);
  if ((masked & signBit) !== 0n) {
    return masked - (1n << BigInt(bits));
  }
  return masked;
}

export function signExtend(val: bigint, fromBits: 8 | 16 | 32, toBits: 32 | 64): bigint {
  const s = toSigned(val, fromBits);
  return s & maskForBits(toBits);
}

export function readRegSized(
  regs: Record<RegisterName, bigint>,
  rawReg: string,
): { value: bigint; bits: 8 | 16 | 32 | 64; canonical: RegisterName } | null {
  const info = lookupRegister(rawReg);
  if (!info) return null;
  const full = regs[info.canonical] & MASK_64;
  if (info.highByte) {
    return { value: (full >> 8n) & MASK_8, bits: 8, canonical: info.canonical };
  }
  return {
    value: full & maskForBits(info.bits),
    bits: info.bits,
    canonical: info.canonical,
  };
}

export function writeRegSized(
  regs: Record<RegisterName, bigint>,
  rawReg: string,
  newValue: bigint,
): RegisterName | null {
  const info = lookupRegister(rawReg);
  if (!info) return null;
  const cur = regs[info.canonical] & MASK_64;
  if (info.bits === 64) {
    regs[info.canonical] = newValue & MASK_64;
  } else if (info.bits === 32) {
    // x86-64 rule: writing 32-bit register zero-extends upper 32 bits
    regs[info.canonical] = newValue & MASK_32;
  } else if (info.bits === 16) {
    regs[info.canonical] = (cur & ~MASK_16) | (newValue & MASK_16);
  } else if (info.highByte) {
    regs[info.canonical] = (cur & ~(MASK_8 << 8n)) | ((newValue & MASK_8) << 8n);
  } else {
    regs[info.canonical] = (cur & ~MASK_8) | (newValue & MASK_8);
  }
  return info.canonical;
}

export function formatHex(val: bigint, padBytes = 0): string {
  const unsigned = val & MASK_64;
  const s = unsigned.toString(16);
  if (padBytes > 0) {
    return '0x' + s.padStart(padBytes * 2, '0');
  }
  return '0x' + s;
}
