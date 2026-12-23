import { parseAssemblyText } from './parser';
import type {
  AnalyzedInstruction,
  AsmFunction,
  CodeScope,
  ParsedProgram,
  ScopeColorId,
  ScopeKind,
} from './types';

function pickLoopColor(depth: number): ScopeColorId {
  if (depth <= 1) return 'loop-1';
  if (depth === 2) return 'loop-2';
  return 'loop-3';
}

function pickFunctionColor(index: number): ScopeColorId {
  const mod = index % 4;
  return `fn-${mod}` as ScopeColorId;
}

interface RawLoopInterval {
  headerAddrNum: number;
  headerAddr: string;
  backEdgeAddrNum: number;
  backEdgeAddr: string;
  functionName: string;
}

export function analyzeProgram(assemblyText: string): ParsedProgram {
  const raw = parseAssemblyText(assemblyText);
  const scopes: CodeScope[] = [];
  const analyzed: AnalyzedInstruction[] = [];
  const byAddress = new Map<string, AnalyzedInstruction>();
  const byName = new Map<string, AsmFunction>();

  for (const fn of raw.functions) {
    byName.set(fn.name, fn);
  }

  // Choose entry function: prefer phase_*, main, or first non-helper function
  const entryFuncObj =
    raw.functions.find((f) => /^phase_\d+/i.test(f.name)) ??
    raw.functions.find((f) => f.name === 'main') ??
    raw.functions[0];

  const entryFunction = entryFuncObj?.name ?? 'main';
  const entryAddress = entryFuncObj?.startAddr ?? raw.instructions[0]?.address ?? '0x401000';

  // Build per-function scopes & loops
  const funcScopeMap = new Map<string, CodeScope>();
  const funcLoopsMap = new Map<string, CodeScope[]>();

  raw.functions.forEach((fn, idx) => {
    const fnColor = pickFunctionColor(idx);
    const fnScope: CodeScope = {
      id: `fn:${fn.name}`,
      kind: 'function',
      depth: 0,
      labelZh: idx === 0 ? `主函数 ${fn.name}` : `子函数 ${fn.name}`,
      labelEn: idx === 0 ? `Primary ${fn.name}` : `Function ${fn.name}`,
      colorId: fnColor,
      functionName: fn.name,
      startAddrNum: fn.startAddrNum,
      endAddrNum: fn.endAddrNum,
    };
    scopes.push(fnScope);
    funcScopeMap.set(fn.name, fnScope);

    // Find back-edges inside this function: jumpTargetAddrNum <= inst.addressNum
    const addrToInst = new Map(fn.instructions.map((ins) => [ins.address, ins]));
    const loopMapByHeader = new Map<number, RawLoopInterval>();

    for (const inst of fn.instructions) {
      if (!inst.isJump || !inst.jumpTargetAddr) continue;
      const targetInst = addrToInst.get(inst.jumpTargetAddr);
      if (!targetInst) continue;
      if (targetInst.addressNum <= inst.addressNum) {
        const existing = loopMapByHeader.get(targetInst.addressNum);
        if (!existing || inst.addressNum > existing.backEdgeAddrNum) {
          loopMapByHeader.set(targetInst.addressNum, {
            headerAddrNum: targetInst.addressNum,
            headerAddr: targetInst.address,
            backEdgeAddrNum: inst.addressNum,
            backEdgeAddr: inst.address,
            functionName: fn.name,
          });
        }
      }
    }

    // Sort outer -> inner (earliest start, widest span first)
    const intervals = Array.from(loopMapByHeader.values()).sort((a, b) => {
      if (a.headerAddrNum !== b.headerAddrNum) return a.headerAddrNum - b.headerAddrNum;
      return b.backEdgeAddrNum - a.backEdgeAddrNum;
    });

    // Compute nesting depth for each loop interval
    const loopScopes: CodeScope[] = intervals.map((iv, lIdx) => {
      let depth = 1;
      for (const other of intervals) {
        if (other === iv) continue;
        const contains =
          other.headerAddrNum <= iv.headerAddrNum &&
          other.backEdgeAddrNum >= iv.backEdgeAddrNum;
        if (contains) depth++;
      }
      const colorId = pickLoopColor(depth);
      const scope: CodeScope = {
        id: `loop:${fn.name}:${lIdx + 1}`,
        kind: 'loop',
        depth,
        labelZh:
          depth === 1
            ? `外层循环 (Loop ${lIdx + 1})`
            : `内层嵌套循环 (深度 ${depth})`,
        labelEn:
          depth === 1
            ? `Outer Loop ${lIdx + 1}`
            : `Nested Loop (Depth ${depth})`,
        colorId,
        functionName: fn.name,
        startAddrNum: iv.headerAddrNum,
        endAddrNum: iv.backEdgeAddrNum,
        headerAddr: iv.headerAddr,
        backEdgeFromAddr: iv.backEdgeAddr,
      };
      scopes.push(scope);
      return scope;
    });

    funcLoopsMap.set(fn.name, loopScopes);
  });

  // Annotate every instruction with scopes, rails, and primary color
  for (const inst of raw.instructions) {
    const fnScope = funcScopeMap.get(inst.functionName)!;
    const loops = (funcLoopsMap.get(inst.functionName) ?? []).filter(
      (lp) =>
        inst.addressNum >= lp.startAddrNum && inst.addressNum <= lp.endAddrNum,
    );
    // Order outer -> inner
    loops.sort((a, b) => a.depth - b.depth);

    const activeScopes: CodeScope[] = [fnScope, ...loops];
    const scopeIds = activeScopes.map((s) => s.id);
    const innermost = activeScopes[activeScopes.length - 1];

    const isLoopHeader = loops.some((lp) => lp.headerAddr === inst.address);
    const isLoopBackEdge = loops.some((lp) => lp.backEdgeFromAddr === inst.address);

    // If instruction is a `call` to a defined function in this program, tint call badge or show function color
    let colorId: ScopeColorId = innermost.colorId;
    if (loops.length === 0 && inst.isCall && inst.jumpTargetSymbol) {
      const targetFnScope = funcScopeMap.get(inst.jumpTargetSymbol);
      if (targetFnScope) {
        colorId = targetFnScope.colorId;
      }
    }

    const indentRails: Array<{
      scopeId: string;
      colorId: ScopeColorId;
      kind: ScopeKind;
    }> = activeScopes.map((s) => ({
      scopeId: s.id,
      colorId: s.colorId,
      kind: s.kind,
    }));

    const item: AnalyzedInstruction = {
      ...inst,
      scopeIds,
      primaryScopeId: innermost.id,
      colorId,
      loopDepth: loops.length,
      branchDepth: 0,
      indentRails,
      isLoopHeader,
      isLoopBackEdge,
    };

    analyzed.push(item);
    byAddress.set(item.address, item);
  }

  const is32Bit = raw.instructions.some(
    (inst) =>
      /\b(%esp|%ebp)\b/i.test(inst.rawOperands) ||
      /\b(pushl|popl|retl|calll|jmpl)\b/i.test(inst.rawLine),
  ) &&
    !raw.instructions.some((inst) => /\b(%rsp|%rbp|%rdi|%rsi)\b/i.test(inst.rawOperands));

  return {
    functions: raw.functions,
    instructions: analyzed,
    byAddress,
    byName,
    scopes,
    entryAddress,
    entryFunction,
    is32Bit,
    detectedStrings: raw.detectedStrings,
    warnings: raw.warnings,
  };
}
