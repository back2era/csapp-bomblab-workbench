import { describe, expect, it } from 'vitest';
import { analyzeProgram } from '../src/core/analyzer';
import { decompileToC } from '../src/core/decompiler';
import { explainCToken, explainToken } from '../src/core/explainer';
import { BOMB_PRESETS } from '../src/core/presets';
import {
  continueExecution,
  createGdbSession,
  finishFunction,
  stepBack,
  stepInstruction,
  stepOver,
  toggleBreakpoint,
} from '../src/core/simulator';

const NESTED_LOOPS_FIXTURE = {
  id: 'nested-loops',
  defaultInput: '3 4',
  rodata: [{ address: '0x402600', label: 'fmt_2d', kind: 'string' as const, value: '%d %d' }],
  assembly: `0000000000401100 <phase_nested>:
  401100:   53                      push   %rbx
  401101:   41 54                   push   %r12
  401103:   48 83 ec 18             sub    $0x18,%rsp
  401107:   48 8d 54 24 0c          lea    0xc(%rsp),%rdx
  40110c:   48 8d 4c 24 08          lea    0x8(%rsp),%rcx
  401111:   be 00 26 40 00          mov    $0x402600,%esi
  401116:   e8 25 ff ff ff          callq  400e40 <__isoc99_sscanf>
  40111b:   83 f8 02                cmp    $0x2,%eax
  40111e:   74 05                   je     401125 <phase_nested+0x25>
  401120:   e8 15 03 00 00          callq  40143a <explode_bomb>
  401125:   45 31 e4                xor    %r12d,%r12d
  401128:   bb 00 00 00 00          mov    $0x0,%ebx
  40112d:   bd 00 00 00 00          mov    $0x0,%ebp
  401132:   89 df                   mov    %ebx,%edi
  401134:   89 ee                   mov    %ebp,%esi
  401136:   e8 35 00 00 00          callq  401170 <mix_step>
  40113b:   41 01 c4                add    %eax,%r12d
  40113e:   83 c5 01                add    $0x1,%ebp
  401141:   3b 6c 24 0c             cmp    0xc(%rsp),%ebp
  401145:   7c eb                   jl     401132 <phase_nested+0x32>
  401147:   83 c3 01                add    $0x1,%ebx
  40114a:   3b 5c 24 08             cmp    0x8(%rsp),%ebx
  40114e:   7c dd                   jl     40112d <phase_nested+0x2d>
  401150:   45 85 e4                test   %r12d,%r12d
  401153:   7f 05                   jg     40115a <phase_nested+0x5a>
  401155:   e8 e0 02 00 00          callq  40143a <explode_bomb>
  40115a:   48 83 c4 18             add    $0x18,%rsp
  40115e:   41 5c                   pop    %r12
  401160:   5b                      pop    %rbx
  401161:   c3                      retq

0000000000401170 <mix_step>:
  401170:   8d 04 37                lea    (%rdi,%rsi,1),%eax
  401173:   83 c0 01                add    $0x1,%eax
  401176:   c3                      retq`,
};

function runPresetToEnd(id: string, input: string) {
  const preset =
    id === 'nested-loops'
      ? NESTED_LOOPS_FIXTURE
      : BOMB_PRESETS.find((p) => p.id === id)!;
  const prog = analyzeProgram(preset.assembly);
  let session = createGdbSession(prog, input, preset.rodata);
  session = continueExecution(session);
  return session;
}

describe('BombScope Core Engine', () => {
  it('lists Bomb-Phase 1..6 cleanly in presets', () => {
    expect(BOMB_PRESETS.map((p) => p.titleZh)).toEqual([
      'Bomb-Phase 1',
      'Bomb-Phase 2',
      'Bomb-Phase 3',
      'Bomb-Phase 4',
      'Bomb-Phase 5',
      'Bomb-Phase 6',
    ]);
  });

  it('detects outer loop, inner nested loop, and nested function colors', () => {
    const nested = NESTED_LOOPS_FIXTURE;
    const prog = analyzeProgram(nested.assembly);

    expect(prog.is32Bit).toBe(false);
    expect(prog.functions.map((f) => f.name)).toEqual(['phase_nested', 'mix_step']);

    const innerLoopInst = prog.byAddress.get('0x401136'); // call mix_step inside inner loop
    const outerLoopInst = prog.byAddress.get('0x40114a'); // outer loop cmp
    const calleeInst = prog.byAddress.get('0x401170'); // inside mix_step

    expect(innerLoopInst?.loopDepth).toBe(2);
    expect(innerLoopInst?.colorId).toBe('loop-2');

    expect(outerLoopInst?.loopDepth).toBe(1);
    expect(outerLoopInst?.colorId).toBe('loop-1');

    expect(calleeInst?.colorId).toBe('fn-1');
  });

  it('detects nested loops in D:\\bomb phase_6 and 32-bit mode', () => {
    const p6 = BOMB_PRESETS.find((p) => p.id === 'bomb-phase-6')!;
    const prog = analyzeProgram(p6.assembly);
    expect(prog.is32Bit).toBe(true);

    // 8048dec is inside inner loop (8048de6..8048dfa) inside outer loop (8048dc0..8048e00)
    const innerInst = prog.byAddress.get('0x8048dec');
    expect(innerInst?.loopDepth).toBe(2);
    expect(innerInst?.colorId).toBe('loop-2');
  });

  it('parses GDB disassemble format cleanly', () => {
    const gdbText = `
Dump of assembler code for function mini_fn:
   0x0000000000400500 <+0>:     mov    $0x5,%eax
=> 0x0000000000400505 <+5>:     add    $0x3,%eax
   0x0000000000400508 <+8>:     retq
End of assembler dump.
`;
    const prog = analyzeProgram(gdbText);
    expect(prog.entryFunction).toBe('mini_fn');
    expect(prog.instructions).toHaveLength(3);
    expect(prog.instructions[1].address).toBe('0x400505');
  });

  it('defuses and explodes all 6 D:\\bomb phases accurately in Web GDB', () => {
    // Phase 1
    expect(runPresetToEnd('bomb-phase-1', 'Public speaking is very easy.').snapshot.status).toBe(
      'defused',
    );
    expect(runPresetToEnd('bomb-phase-1', 'wrong input').snapshot.status).toBe('exploded');

    // Phase 2
    expect(runPresetToEnd('bomb-phase-2', '1 2 6 24 120 720').snapshot.status).toBe('defused');
    expect(runPresetToEnd('bomb-phase-2', '1 2 4 8 16 32').snapshot.status).toBe('exploded');

    // Phase 3 (switch jump table)
    expect(runPresetToEnd('bomb-phase-3', '0 q 777').snapshot.status).toBe('defused');
    expect(runPresetToEnd('bomb-phase-3', '5 t 458').snapshot.status).toBe('defused');
    expect(runPresetToEnd('bomb-phase-3', '0 q 123').snapshot.status).toBe('exploded');

    // Phase 4 (recursive Fibonacci func4)
    expect(runPresetToEnd('bomb-phase-4', '9').snapshot.status).toBe('defused');
    expect(runPresetToEnd('bomb-phase-4', '8').snapshot.status).toBe('exploded');

    // Phase 5 (cipher array.123 -> giants)
    expect(runPresetToEnd('bomb-phase-5', 'opekma').snapshot.status).toBe('defused');
    expect(runPresetToEnd('bomb-phase-5', 'abcdef').snapshot.status).toBe('exploded');

    // Phase 6 (nested loops + linked list node1..node6 sort)
    expect(runPresetToEnd('bomb-phase-6', '4 2 6 3 1 5').snapshot.status).toBe('defused');
    expect(runPresetToEnd('bomb-phase-6', '1 2 3 4 5 6').snapshot.status).toBe('exploded');

    // x86-64 nested loops preset
    expect(runPresetToEnd('nested-loops', '3 4').snapshot.status).toBe('defused');
    expect(runPresetToEnd('nested-loops', 'bad').snapshot.status).toBe('exploded');
  });

  it('supports breakpoints, ni, si, finish, and stepBack', () => {
    const preset = NESTED_LOOPS_FIXTURE;
    const prog = analyzeProgram(preset.assembly);
    let session = createGdbSession(prog, '2 2', preset.rodata);

    // Set breakpoint right at call mix_step (0x401136)
    session = toggleBreakpoint(session, '0x401136');
    session = continueExecution(session);
    expect(session.snapshot.regs.rip).toBe(0x401136n);
    expect(session.snapshot.callStack).toHaveLength(1);

    // si steps INTO mix_step
    session = stepInstruction(session);
    expect(session.snapshot.regs.rip).toBe(0x401170n);
    expect(session.snapshot.callStack).toHaveLength(2);
    expect(session.snapshot.callStack[1].functionName).toBe('mix_step');

    // stepBack reverts back to 0x401136
    session = stepBack(session);
    expect(session.snapshot.regs.rip).toBe(0x401136n);
    expect(session.snapshot.callStack).toHaveLength(1);

    // ni steps OVER call mix_step without stopping inside
    session = stepOver(session);
    expect(session.snapshot.regs.rip).toBe(0x40113bn);
    expect(session.snapshot.callStack).toHaveLength(1);
    expect(session.snapshot.regs.rax).toBe(1n); // mix_step(0, 0) = 0 + 0 + 1

    // si into mix_step again on next iter, then finish out
    session = toggleBreakpoint(session, '0x401136'); // remove bp
    session = toggleBreakpoint(session, '0x401136'); // re-add bp
    session = continueExecution(session);
    session = stepInstruction(session);
    expect(session.snapshot.callStack).toHaveLength(2);
    session = finishFunction(session);
    expect(session.snapshot.callStack).toHaveLength(1);
    expect(session.snapshot.regs.rip).toBe(0x40113bn);
  });

  it('decompiles to C with matching colorIds and assembly address links', () => {
    const preset = NESTED_LOOPS_FIXTURE;
    const prog = analyzeProgram(preset.assembly);
    const res = decompileToC(prog, preset.rodata, 'zh');

    const colorIds = new Set(res.lines.map((l) => l.colorId));
    expect(colorIds.has('loop-1')).toBe(true);
    expect(colorIds.has('loop-2')).toBe(true);
    expect(colorIds.has('fn-1')).toBe(true);

    expect(res.fullCode).toContain('mix_step');
    expect(res.fullCode).toContain('explode_bomb()');

    // Also verify D:\bomb phase_4 decompilation shows func4
    const p4 = BOMB_PRESETS.find((p) => p.id === 'bomb-phase-4')!;
    const p4C = decompileToC(analyzeProgram(p4.assembly), p4.rodata, 'zh');
    expect(p4C.fullCode).toContain('func4');
    expect(p4C.fullCode).toContain('sscanf');
  });

  it('explains registers and .rodata addresses with live GDB state', () => {
    const p1 = BOMB_PRESETS.find((p) => p.id === 'bomb-phase-1')!;
    const prog = analyzeProgram(p1.assembly);
    const session = createGdbSession(prog, 'hello', p1.rodata);

    const pushInst = prog.byAddress.get('0x8048b2c')!; // pushl $0x80497c0
    const immTok = pushInst.tokens.find((t) => t.kind === 'immediate')!;
    const immExp = explainToken(immTok, pushInst, session.snapshot, prog);
    expect(immExp.liveValue?.hint).toContain('Public speaking is very easy.');
  });

  it('explains C stack variables like v_52 and v_24 with live GDB values', () => {
    const p6 = BOMB_PRESETS.find((p) => p.id === 'bomb-phase-6')!;
    const prog = analyzeProgram(p6.assembly);
    const decompiled = decompileToC(prog, p6.rodata, 'zh');
    let session = createGdbSession(prog, '4 2 6 3 1 5', p6.rodata);
    // Pause inside phase_6 frame right after read_six_numbers
    session = toggleBreakpoint(session, '0x8048dc0');
    session = continueExecution(session);

    const v52Line = decompiled.lines.find((l) => l.text.includes('v_52'))!;
    const v52Exp = explainCToken('v_52', v52Line, decompiled.vars, session.snapshot, prog, p6.rodata);
    expect(v52Exp.title).toContain('-0x34(%ebp)');
    expect(v52Exp.liveValue?.hint).toContain('node1');

    const v24Line = decompiled.lines.find((l) => l.text.includes('v_24'))!;
    const v24Exp = explainCToken('v_24', v24Line, decompiled.vars, session.snapshot, prog, p6.rodata);
    expect(v24Exp.title).toContain('-0x18(%ebp)');
    expect(v24Exp.liveValue?.hint).toContain('4, 2, 6, 3, 1, 5');
  });
});
