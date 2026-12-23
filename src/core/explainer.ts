import {
  MASK_32,
  MASK_64,
  formatHex,
  getRegAbiInfo,
  lookupRegister,
  readRegSized,
  toSigned,
} from './registers';
import {
  looksLikePrintableString,
  readMemSized,
} from './simulator';
import type {
  AnalyzedInstruction,
  AsmToken,
  CLine,
  CVarInfo,
  GdbSnapshot,
  ParsedProgram,
  RodataEntry,
  TokenExplanation,
} from './types';

const MNEMONIC_DOCS: Record<
  string,
  { zh: string; en: string; tipZh?: string; tipEn?: string }
> = {
  mov: {
    zh: '数据传送：将源操作数（左）复制到目的操作数（右）。注意 AT&T 语法是「源在前，目的在后」。',
    en: 'Move data from source (left) to destination (right). AT&T syntax is src, dst.',
    tipZh: '写 32 位寄存器（如 %eax）会自动将对应 64 位寄存器（%rax）高 32 位清零。',
    tipEn: 'Writing a 32-bit register (e.g. %eax) zero-extends into the 64-bit %rax.',
  },
  movl: {
    zh: '32 位数据传送（4 字节）：将源操作数复制到目的操作数，并把目标 64 位寄存器的高 32 位清零。',
    en: '32-bit move (4 bytes): copies src to dst and zero-extends 32-bit registers to 64-bit.',
  },
  movq: {
    zh: '64 位数据传送（8 字节）：常用于传递指针、栈地址或 64 位整数。',
    en: '64-bit move (8 bytes): used for pointers, stack addresses, or 64-bit ints.',
  },
  movzbl: {
    zh: '零扩展传送（1 字节 → 4 字节）：读取一个字节（char/uint8_t）并在高位补 0 放入 32 位寄存器。',
    en: 'Zero-extend byte to 32-bit dword: reads 1 byte and pads upper bits with 0.',
  },
  movsbl: {
    zh: '符号扩展传送（1 字节 → 4 字节）：保留符号位扩展 char 到 int。',
    en: 'Sign-extend byte to 32-bit dword.',
  },
  lea: {
    zh: '加载有效地址（Load Effective Address）：只计算内存表达式的地址本身，不访存！GCC 极常用 lea 做 `a + k*b + c` 快速整数乘法与加法。',
    en: 'Load Effective Address: computes the address expression WITHOUT reading memory. Often used by GCC for fast `a + k*b + c` arithmetic.',
    tipZh: '例如 `lea (%rax,%rax,2), %eax` 等价于 `eax = eax * 3`！',
    tipEn: 'e.g. `lea (%rax,%rax,2), %eax` computes `eax = eax * 3`.',
  },
  leaq: {
    zh: '64 位加载有效地址：不访存，直接将地址或线性算术表达式结果存入目的寄存器（常见于传递栈变量指针 &x 给 sscanf / read_six_numbers）。',
    en: '64-bit Load Effective Address: computes address without dereferencing, often passing `&local_var` to sscanf/read_six_numbers.',
  },
  leal: {
    zh: '32 位加载有效地址：通常等价于 32 位整数线性算术 `dst = base + index*scale + disp`。',
    en: '32-bit LEA: usually GCC arithmetic optimization `dst = base + index*scale + disp`.',
  },
  sub: {
    zh: '减法（dst = dst - src）：若对 %rsp 执行 `sub $0x28, %rsp`，表示在栈上分配 40 字节局部变量空间。',
    en: 'Subtract (dst -= src). `sub $N, %rsp` allocates N bytes of local stack space.',
  },
  subq: {
    zh: '64 位减法：常见于函数开头开辟栈帧 `sub $0x18, %rsp`。',
    en: '64-bit subtract: commonly allocates stack frame space at function entry.',
  },
  add: {
    zh: '加法（dst = dst + src）：若对 %rsp 执行 `add $0x28, %rsp`，表示释放栈帧空间。',
    en: 'Add (dst += src). `add $N, %rsp` deallocates stack space before `ret`.',
  },
  addl: {
    zh: '32 位加法（dst += src），常见于循环变量递增或累加求和。',
    en: '32-bit add (dst += src), common for loop counters or accumulators.',
  },
  addq: {
    zh: '64 位加法，常用于指针步进（如数组指针 `+4` 跳到下一个 int）或释放栈空间。',
    en: '64-bit add, often advancing a pointer or freeing stack space.',
  },
  cmp: {
    zh: '比较指令（计算 dst - src，不保存结果，仅更新标志位 ZF/SF/CF/OF）。AT&T 语法顺序极易看反：`cmp A, B` 后续 `jg` 表示「若 B > A 跳转」。',
    en: 'Compare (computes dst - src, updates flags only). Remember AT&T order: `cmp A, B` followed by `jg` means jump if B > A.',
    tipZh: '口诀：把 cmp 和后面的条件跳转连起来按「右 op 左」阅读！',
    tipEn: 'Read `cmp A, B` + `jCC` as: jump if `B CC A`.',
  },
  cmpl: {
    zh: '32 位整数比较（计算 右操作数 - 左操作数），只改标志位不改寄存器。',
    en: '32-bit compare (computes dst - src), updates condition codes only.',
  },
  test: {
    zh: '按位与测试（计算 dst & src，只改标志位）。`test %eax, %eax` 常用来判断函数返回值是否为 0。',
    en: 'Bitwise AND test (updates flags only). `test %eax, %eax` checks whether `%eax == 0`.',
    tipZh: '在 BombLab 中，`call strings_not_equal` 后紧跟 `test %eax,%eax; je ...` 表示返回 0（字符串相等）时跳过炸弹！',
    tipEn: 'After `strings_not_equal`, `test %eax,%eax; je` skips `explode_bomb` when return value is 0.',
  },
  testl: {
    zh: '32 位按位与测试，最常见用法 `testl %eax, %eax` 判断是否等于 0 或负数。',
    en: '32-bit bitwise test, commonly `testl %eax, %eax` to test for zero/negative.',
  },
  xor: {
    zh: '按位异或。`xor %eax, %eax` 是 x86-64 最标准的清零惯用法（等价于 `eax = 0`）。',
    en: 'Bitwise XOR. `xor %eax, %eax` is the standard idiom to zero a register.',
  },
  xorl: {
    zh: '32 位按位异或。`xorl %eax, %eax` 即设置 `%rax = 0`。',
    en: '32-bit XOR. `xorl %eax, %eax` sets `%rax = 0`.',
  },
  call: {
    zh: '函数调用：将下一条指令地址压入栈中作为返回地址，并跳转到目标函数。',
    en: 'Function call: pushes return address onto stack and jumps to target function.',
  },
  ret: {
    zh: '函数返回：从栈顶弹出返回地址并跳回调用者；返回值存放在 %rax/%eax 中。',
    en: 'Return: pops return address from stack and jumps back to caller; return value is in %rax.',
  },
  je: {
    zh: '相等/为零时跳转（ZF == 1）。通常对应 C 语言的 `==` 判断。',
    en: 'Jump if Equal / Zero (ZF == 1).',
  },
  jne: {
    zh: '不相等/非零时跳转（ZF == 0）。在循环末尾常作为「继续循环」条件，或在检查点跳向/跳过炸弹。',
    en: 'Jump if Not Equal / Not Zero (ZF == 0).',
  },
  jg: {
    zh: '有符号大于时跳转（右 > 左）。',
    en: 'Jump if Greater (signed, dst > src).',
  },
  jge: {
    zh: '有符号大于等于时跳转（右 >= 左）。',
    en: 'Jump if Greater or Equal (signed, dst >= src).',
  },
  jl: {
    zh: '有符号小于时跳转（右 < 左）。',
    en: 'Jump if Less (signed, dst < src).',
  },
  jle: {
    zh: '有符号小于等于时跳转（右 <= 左）。',
    en: 'Jump if Less or Equal (signed, dst <= src).',
  },
  ja: {
    zh: '无符号大于时跳转（常见于 switch 边界检查或数组越界检查，负数会被当成超大无符号数）。',
    en: 'Jump if Above (unsigned, dst > src). Often used in switch bounds checks.',
  },
  jae: {
    zh: '无符号大于等于时跳转。',
    en: 'Jump if Above or Equal (unsigned, dst >= src).',
  },
  jb: {
    zh: '无符号小于时跳转。',
    en: 'Jump if Below (unsigned, dst < src).',
  },
  jbe: {
    zh: '无符号小于等于时跳转。',
    en: 'Jump if Below or Equal (unsigned, dst <= src).',
  },
  jmp: {
    zh: '无条件跳转（对应循环回边、`else` 分支或 `switch` 跳转表）。',
    en: 'Unconditional jump (loop back-edge, else branch, or switch jump table).',
  },
  imul: {
    zh: '有符号整数乘法。',
    en: 'Signed integer multiplication.',
  },
  sar: {
    zh: '算术右移（保留符号位）：有符号除以 2^k 的常见编译器优化。',
    en: 'Arithmetic shift right (preserves sign bit): compiler optimization for signed division by 2^k.',
  },
  shr: {
    zh: '逻辑右移（高位补 0）：无符号除以 2^k。',
    en: 'Logical shift right (zero-fills): unsigned division by 2^k.',
  },
  shl: {
    zh: '左移：乘以 2^k。',
    en: 'Shift left: multiply by 2^k.',
  },
  push: {
    zh: '压栈：先将 %rsp 减 8，再把值写入栈顶（函数开头常用来保存 %rbx/%rbp/%r12 等被调用者保存寄存器）。',
    en: 'Push onto stack: decrements %rsp by 8 and writes value (saves callee-saved registers).',
  },
  pop: {
    zh: '出栈：从 %rsp 读取 8 字节并使 %rsp 加 8（恢复保存的寄存器）。',
    en: 'Pop from stack: reads 8 bytes at %rsp and increments %rsp by 8.',
  },
};

const SYMBOL_DOCS: Record<string, { zh: string; en: string }> = {
  explode_bomb: {
    zh: '💣 炸弹引爆函数！只要程序控制流进入这里，本次输入就失败了。逆向的核心目标就是让所有条件分支绕开调用它的路径。',
    en: '💣 BombLab failure routine! Reaching this call fails the phase. Your goal is to steer control flow around every call to it.',
  },
  strings_not_equal: {
    zh: 'CS:APP 内置辅助函数：比较 %rdi 与 %rsi 指向的两个字符串。相等返回 0（%eax=0），不等返回 1。',
    en: 'CS:APP helper: compares C-strings at %rdi and %rsi. Returns 0 if equal, 1 if different.',
  },
  read_six_numbers: {
    zh: 'CS:APP 内置辅助函数：从 %rdi（输入字符串）读取 6 个整数，并按 4 字节步长写入 %rsi 指向的 int[6] 数组。不足 6 个直接引爆！',
    en: 'CS:APP helper: parses 6 integers from %rdi into the int[6] buffer at %rsi. Calls explode_bomb if fewer than 6.',
  },
  __isoc99_sscanf: {
    zh: '标准库 sscanf：%rdi 为输入串，%rsi 为格式串（如 "%d %d"），%rdx/%rcx/%r8... 为各输出变量地址，返回成功匹配的个数到 %eax。',
    en: 'libc sscanf: %rdi=input, %rsi=format string, %rdx/%rcx/%r8...=output pointers. Returns match count in %eax.',
  },
  sscanf: {
    zh: '标准库 sscanf：%rdi 为输入串，%rsi 为格式串，%rdx/%rcx... 为输出指针。',
    en: 'libc sscanf: parses formatted input from %rdi using format %rsi.',
  },
  string_length: {
    zh: 'CS:APP 内置函数：计算 %rdi 指向字符串的长度，结果返回在 %eax。',
    en: 'CS:APP helper: returns strlen(%rdi) in %eax.',
  },
};

function parseLiteralBigInt(raw: string): bigint | null {
  const clean = raw.trim().replace(/^\$/, '');
  const neg = clean.startsWith('-');
  const body = neg || clean.startsWith('+') ? clean.slice(1) : clean;
  let v: bigint;
  if (/^0x[0-9a-fA-F]+$/i.test(body)) v = BigInt(body);
  else if (/^[0-9]+$/.test(body)) v = BigInt(body);
  else return null;
  return neg ? -v : v;
}

export function explainToken(
  token: AsmToken,
  inst: AnalyzedInstruction,
  snapshot: GdbSnapshot,
  program: ParsedProgram,
): TokenExplanation {
  if (token.kind === 'register') {
    const info = lookupRegister(token.text);
    const live = readRegSized(snapshot.regs, token.text);
    const abi = info ? getRegAbiInfo(info.canonical) : null;
    const strHint = live ? looksLikePrintableString(snapshot.memory, live.value) : null;
    const bits = info?.bits ?? 64;
    const signedVal = live ? toSigned(live.value, bits).toString() : '0';

    let contextRoleZh = '';
    let contextRoleEn = '';
    if (info?.canonical === 'rsp') {
      contextRoleZh = '当前函数栈顶指针，局部变量和临时数组通常用 `偏移(%rsp)` 访问。';
      contextRoleEn = 'Current top of stack; local vars are accessed via `offset(%rsp)`.';
    } else if (info?.canonical === 'rdi' && inst.address === program.entryAddress) {
      contextRoleZh = '函数入口第 1 个参数，在 BombLab phase 中即玩家输入的整行字符串指针。';
      contextRoleEn = '1st function argument at entry: pointer to the user input line in BombLab.';
    } else if (inst.isLoopHeader || inst.loopDepth > 0) {
      contextRoleZh = `位于第 ${inst.loopDepth} 层循环内，常用于保存循环计数器、数组基址或累加结果。`;
      contextRoleEn = `Inside loop depth ${inst.loopDepth}; often holds loop index, pointer, or accumulator.`;
    }

    return {
      token: token.text,
      category: 'register',
      title: `${token.text} (${bits}-bit → ${info?.canonical.toUpperCase() ?? ''})`,
      subtitle: `${abi?.convZh ?? 'Register'} / ${abi?.convEn ?? ''}`,
      summaryZh: abi?.roleZh ?? 'x86-64 通用寄存器',
      summaryEn: abi?.roleEn ?? 'x86-64 general-purpose register',
      liveValue: live
        ? {
            hex: formatHex(live.value),
            signed: signedVal,
            unsigned: live.value.toString(),
            hint: strHint ? `指向字符串: "${strHint}"` : undefined,
          }
        : undefined,
      contextRoleZh: contextRoleZh || undefined,
      contextRoleEn: contextRoleEn || undefined,
      tipsZh:
        bits === 32
          ? [`当前指令访问低 32 位（%${info?.canonical} 的一半），写入时会自动清零高 32 位。`]
          : undefined,
      tipsEn:
        bits === 32
          ? [`32-bit view of %${info?.canonical}; writes zero-extend to 64 bits.`]
          : undefined,
    };
  }

  if (token.kind === 'memory') {
    const meta = token.meta ?? {};
    const partsZh: string[] = [];
    const partsEn: string[] = [];
    let ea = 0n;
    let eaValid = true;

    if (meta.disp && meta.disp !== '0') {
      const d = parseLiteralBigInt(meta.disp);
      if (d !== null) ea += d;
      partsZh.push(`偏移 ${meta.disp}`);
      partsEn.push(`disp ${meta.disp}`);
    }
    if (meta.baseReg) {
      const baseClean = meta.baseReg.replace(/^%/, '').toLowerCase();
      if (baseClean === 'rip') {
        ea += BigInt(inst.addressNum + 4);
        partsZh.push(`基址 %rip (当前指令附近全局/只读数据)`);
        partsEn.push(`base %rip (PC-relative global/rodata)`);
      } else {
        const r = readRegSized(snapshot.regs, meta.baseReg);
        if (r) ea += r.value;
        else eaValid = false;
        partsZh.push(`基址 ${meta.baseReg}`);
        partsEn.push(`base ${meta.baseReg}`);
      }
    }
    if (meta.indexReg) {
      const idx = readRegSized(snapshot.regs, meta.indexReg);
      const scale = meta.scale ?? 1;
      if (idx) ea += idx.value * BigInt(scale);
      else eaValid = false;
      partsZh.push(`下标 ${meta.indexReg} × ${scale}`);
      partsEn.push(`index ${meta.indexReg} * ${scale}`);
    }

    ea = ea & MASK_64;
    const isLea = inst.mnemonic.startsWith('lea');
    const memVal32 = eaValid ? readMemSized(snapshot.memory, ea, 32) : 0n;
    const memVal64 = eaValid ? readMemSized(snapshot.memory, ea, 64) : 0n;
    const strHint = eaValid
      ? (looksLikePrintableString(snapshot.memory, ea) ??
        looksLikePrintableString(snapshot.memory, memVal64))
      : null;

    const isStack =
      meta.baseReg?.toLowerCase().includes('sp') ||
      meta.baseReg?.toLowerCase().includes('bp');

    return {
      token: token.text,
      category: 'memory',
      title: `内存操作数 ${token.text}`,
      subtitle: isLea ? '仅计算地址 (LEA, 不读内存)' : isStack ? '栈帧局部变量 / 数组槽位' : '内存寻址 (Base + Index×Scale + Disp)',
      summaryZh: `寻址公式：${partsZh.join(' + ') || '直接地址'}${isStack ? '。这通常代表栈上的局部变量或数组元素（如 num[i]）。' : '。'}`,
      summaryEn: `Address expression: ${partsEn.join(' + ') || 'direct'}${isStack ? ' (local stack variable or array element).' : '.'}`,
      liveValue: eaValid
        ? {
            hex: formatHex(ea),
            signed: `32-bit值: ${toSigned(memVal32, 32)}`,
            unsigned: `64-bit值: ${formatHex(memVal64)}`,
            hint: strHint ? `字符串: "${strHint}"` : undefined,
          }
        : undefined,
      contextRoleZh: isLea
        ? '注意：在 lea 指令中它只是算术公式或取地址 `&var`，并不真正读取该地址的内存。'
        : undefined,
      contextRoleEn: isLea
        ? 'Inside `lea`, this computes `&var` or arithmetic without dereferencing memory.'
        : undefined,
    };
  }

  if (token.kind === 'symbol' || token.kind === 'address') {
    const sym = token.meta?.targetSymbol ?? token.normalized ?? token.text;
    const addr = token.meta?.targetAddr ?? token.normalized;
    const doc = SYMBOL_DOCS[sym];
    const rodataStr = addr
      ? looksLikePrintableString(snapshot.memory, BigInt(addr))
      : null;
    const localFn = program.byName.get(sym);

    return {
      token: token.text,
      category: token.kind === 'symbol' ? 'symbol' : 'address',
      title: `${sym}${addr ? ` (${addr})` : ''}`,
      subtitle: localFn ? '当前汇编中的子函数' : doc ? 'CS:APP / 标准库符号' : '程序地址 / 跳转目标',
      summaryZh:
        doc?.zh ??
        (localFn
          ? `跳转到本程序内的函数 \`${localFn.name}\`（起始地址 ${localFn.startAddr}，共 ${localFn.instructions.length} 条指令）。`
          : `代码地址或跳转目标 ${addr ?? token.text}。`),
      summaryEn:
        doc?.en ??
        (localFn
          ? `Calls disassembled function \`${localFn.name}\` at ${localFn.startAddr}.`
          : `Target address ${addr ?? token.text}.`),
      liveValue: rodataStr
        ? {
            hex: addr ?? '',
            signed: '-',
            unsigned: '-',
            hint: `只读字符串 (.rodata): "${rodataStr}"`,
          }
        : undefined,
    };
  }

  if (token.kind === 'immediate') {
    const val = parseLiteralBigInt(token.text);
    const strHint =
      val !== null && val > 0x1000n
        ? looksLikePrintableString(snapshot.memory, val)
        : null;
    const asciiChar =
      val !== null && val >= 0x20n && val <= 0x7en
        ? `'${String.fromCharCode(Number(val))}'`
        : null;

    return {
      token: token.text,
      category: 'immediate',
      title: `立即数 ${token.text}`,
      subtitle: strHint ? '指向 .rodata 字符串常量的地址' : '常量数字 / 字符编码',
      summaryZh: strHint
        ? `这是一个常量地址，指向只读数据区 (.rodata) 中的字符串 "${strHint}"。`
        : `汇编常量（以 $ 开头表示数值本身，不是内存地址）。${asciiChar ? ` 若作为 ASCII 字符，对应 ${asciiChar}。` : ''}`,
      summaryEn: strHint
        ? `Constant pointer to .rodata string "${strHint}".`
        : `Immediate constant ($ prefix means literal value, not dereference).${asciiChar ? ` ASCII: ${asciiChar}.` : ''}`,
      liveValue:
        val !== null
          ? {
              hex: formatHex(val),
              signed: val.toString(),
              unsigned: (val & MASK_64).toString(),
              hint: strHint ? `字符串: "${strHint}"` : asciiChar ? `ASCII ${asciiChar}` : undefined,
            }
          : undefined,
    };
  }

  // Mnemonic
  const normMnem = (token.normalized ?? token.text).toLowerCase();
  const baseMnem = normMnem.replace(/(q|l|w|b)$/, '');
  const doc = MNEMONIC_DOCS[normMnem] ?? MNEMONIC_DOCS[baseMnem];
  return {
    token: token.text,
    category: 'mnemonic',
    title: `指令 ${token.text}`,
    subtitle: `x86-64 操作码 (${normMnem})`,
    summaryZh: doc?.zh ?? `x86-64 机器指令 \`${token.text}\`。`,
    summaryEn: doc?.en ?? `x86-64 instruction \`${token.text}\`.`,
    tipsZh: doc?.tipZh ? [doc.tipZh] : undefined,
    tipsEn: doc?.tipEn ? [doc.tipEn] : undefined,
  };
}

export function explainCToken(
  tokenText: string,
  line: CLine,
  vars: Record<string, CVarInfo>,
  snapshot: GdbSnapshot,
  program: ParsedProgram,
  rodata: RodataEntry[],
): TokenExplanation {
  const clean = tokenText.trim();

  // 1. Variable lookup (stack slots like v_52, v_48, v_24, register vars like rdi/rbx/res, or params like input)
  const varInfo = vars[`${line.functionName}:${clean}`] ?? vars[clean];
  if (varInfo) {
    if (varInfo.kind === 'stack' && varInfo.baseReg && varInfo.stackOffset !== undefined) {
      const baseVal = snapshot.regs[varInfo.baseReg];
      const mask = program.is32Bit ? MASK_32 : MASK_64;
      const ea = (baseVal + BigInt(varInfo.stackOffset)) & mask;
      const val32 = readMemSized(snapshot.memory, ea, 32);
      const val64 = readMemSized(snapshot.memory, ea, 64);
      const strHint =
        looksLikePrintableString(snapshot.memory, ea) ??
        looksLikePrintableString(snapshot.memory, val32) ??
        looksLikePrintableString(snapshot.memory, val64);
      const roMatch = [...program.detectedStrings, ...rodata].find(
        (r) => r.address.toLowerCase() === formatHex(val32).toLowerCase(),
      );

      // Preview consecutive 6 ints if this looks like an array slot (e.g. read_six_numbers)
      const arrVals: string[] = [];
      for (let i = 0; i < 6; i++) {
        const elem = readMemSized(snapshot.memory, (ea + BigInt(i * 4)) & mask, 32);
        arrVals.push(toSigned(elem, 32).toString());
      }

      return {
        token: clean,
        category: 'memory',
        title: `栈局部变量 ${clean} (${varInfo.asmRef})`,
        subtitle: `地址: ${formatHex(ea)} · 来自汇编 ${varInfo.asmRef}`,
        summaryZh:
          varInfo.hintZh ??
          `这是编译器在栈上分配的局部变量（\`v_${Math.abs(varInfo.stackOffset)}\` 表示距离 \`%${varInfo.baseReg}\` 偏移 ${varInfo.stackOffset} 字节），对应汇编 ${varInfo.asmRef}。`,
        summaryEn:
          varInfo.hintEn ??
          `Stack local variable at \`${varInfo.asmRef}\` (${varInfo.stackOffset} bytes from \`%${varInfo.baseReg}\`).`,
        liveValue: {
          hex: formatHex(program.is32Bit ? val32 : val64),
          signed: toSigned(val32, 32).toString(),
          unsigned: val32.toString(),
          hint: strHint
            ? `指向字符串: "${strHint}"`
            : roMatch
              ? `指向 .rodata (${roMatch.label ?? roMatch.address}): ${roMatch.value}`
              : `若作数组: [${arrVals.join(', ')}]`,
        },
        contextRoleZh: `C 代码中的 \`${clean}\` 与左侧汇编 \`${varInfo.asmRef}\` 读写同一块栈内存。`,
        contextRoleEn: `\`${clean}\` in C maps directly to \`${varInfo.asmRef}\` in assembly.`,
      };
    }

    // Register or param variable
    const regName = varInfo.baseReg ?? 'rax';
    const liveVal = snapshot.regs[regName];
    const bits: 32 | 64 = program.is32Bit ? 32 : 64;
    const masked = liveVal & (bits === 32 ? MASK_32 : MASK_64);
    const strHint = looksLikePrintableString(snapshot.memory, masked);
    const abi = getRegAbiInfo(regName);

    return {
      token: clean,
      category: 'register',
      title: `C 变量 ${clean} (${varInfo.asmRef})`,
      subtitle: `${abi.convZh} · 对应寄存器 %${regName}`,
      summaryZh: varInfo.hintZh ?? abi.roleZh,
      summaryEn: varInfo.hintEn ?? abi.roleEn,
      liveValue: {
        hex: formatHex(masked),
        signed: toSigned(masked, bits).toString(),
        unsigned: masked.toString(),
        hint: strHint ? `指向字符串: "${strHint}"` : undefined,
      },
      contextRoleZh: `对应左侧汇编中的 \`${varInfo.asmRef}\`（相关指令: ${line.asmAddresses.join(', ') || '当前函数'}）。`,
      contextRoleEn: `Maps to \`${varInfo.asmRef}\` in assembly.`,
    };
  }

  // 2. Symbol / helper function name (e.g. explode_bomb, read_six_numbers, func4)
  if (SYMBOL_DOCS[clean]) {
    const doc = SYMBOL_DOCS[clean];
    return {
      token: clean,
      category: 'symbol',
      title: `函数 ${clean}()`,
      subtitle: 'CS:APP BombLab / 标准库函数',
      summaryZh: doc.zh,
      summaryEn: doc.en,
    };
  }
  const localFn = program.byName.get(clean);
  if (localFn) {
    return {
      token: clean,
      category: 'symbol',
      title: `子函数 ${clean}()`,
      subtitle: `起始地址 ${localFn.startAddr} · 共 ${localFn.instructions.length} 条指令`,
      summaryZh: `反汇编程序内部定义的子函数 \`${clean}\`，可用 GDB 的 \`si\` 步入或 \`ni\` 步过。`,
      summaryEn: `Local function \`${clean}\` at ${localFn.startAddr}. Step in with \`si\` or over with \`ni\`.`,
    };
  }

  // 3. Hex / numeric constant (e.g. 0x804b26c)
  const lit = parseLiteralBigInt(clean);
  if (lit !== null) {
    const hexKey = formatHex(lit).toLowerCase();
    const roMatch = [...program.detectedStrings, ...rodata].find(
      (r) => r.address.toLowerCase() === hexKey,
    );
    const strHint =
      lit > 0x1000n ? looksLikePrintableString(snapshot.memory, lit) : null;
    const asciiChar =
      lit >= 0x20n && lit <= 0x7en ? `'${String.fromCharCode(Number(lit))}'` : null;

    return {
      token: clean,
      category: 'immediate',
      title: `常量 ${clean}`,
      subtitle: roMatch ? `指向数据区 ${roMatch.label ?? hexKey}` : '数值 / 地址常量',
      summaryZh: roMatch
        ? `该常量地址对应数据区 \`${roMatch.label ?? hexKey}\`：${roMatch.kind === 'string' ? `"${roMatch.value}"` : roMatch.value}`
        : strHint
          ? `指向只读字符串 "${strHint}"。`
          : `常量数值 ${lit.toString()}（十六进制 ${hexKey}）${asciiChar ? `，对应 ASCII 字符 ${asciiChar}` : ''}。`,
      summaryEn: roMatch
        ? `Data section \`${roMatch.label ?? hexKey}\`: ${roMatch.value}`
        : `Constant ${lit.toString()} (${hexKey}).`,
      liveValue: {
        hex: hexKey,
        signed: lit.toString(),
        unsigned: (lit & MASK_64).toString(),
        hint: strHint
          ? `字符串: "${strHint}"`
          : roMatch
            ? `${roMatch.label ?? 'data'}: ${roMatch.value}`
            : asciiChar
              ? `ASCII ${asciiChar}`
              : undefined,
      },
    };
  }

  // 4. Fallback for generic C identifiers (e.g. mem_1)
  return {
    token: clean,
    category: 'symbol',
    title: `C 标识符 ${clean}`,
    subtitle: `对应汇编地址: ${line.asmAddresses.join(', ') || line.functionName}`,
    summaryZh: `对应左侧汇编语句（${line.asmAddresses.join(', ') || '当前作用域'}）中的变量或符号。悬停此行可高亮对应的汇编指令。`,
    summaryEn: `C identifier linked to assembly (${line.asmAddresses.join(', ')}).`,
  };
}
