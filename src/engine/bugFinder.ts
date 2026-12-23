import { parse } from './parser';
import type {
  Event,
  Expression,
  Language,
  LoopStatement,
  Program,
} from './types';

export interface BugReport {
  id: string;
  severity: 'warning' | 'error';
  title: string;
  detail: string;
  loopId?: number;
  op?: number;
  line?: number;
}

const MAX_EVENTS = 10_000;

export function detectBugs(events: Event[], source: string, lang: Language): BugReport[] {
  const reports: BugReport[] = [];

  if (events.length >= MAX_EVENTS) {
    reports.push({
      id: 'execution-limit',
      severity: 'error',
      title: 'Possible infinite loop',
      detail: 'Possible infinite loop (reached 10,000 operation cap).',
      op: events[events.length - 1]?.op ?? 0,
    });
  }

  reports.push(...detectEarlyReturn(source, events, lang));
  reports.push(...detectSourceOverwrittenAccumulators(source, events, lang));

  let program: Program;
  try {
    program = parse(source, lang);
  } catch {
    return reports;
  }

  const lines = source.split(/\r?\n/);
  const conditionCursors = new Map<string, number>();
  for (const loop of program.loops) {
    const iterations = events.filter((event) => event.type === 'iteration' && event.loopId === loop.loopId);
    const allConditions = events.filter((event) => event.type === 'cond' && event.expr === loop.conditionText);
    const conditionCursor = conditionCursors.get(loop.conditionText) ?? 0;
    const expectedConditions = iterations.length + (loop.kind === 'doWhile' ? 0 : 1);
    const conditions = allConditions.slice(conditionCursor, conditionCursor + expectedConditions);
    conditionCursors.set(loop.conditionText, conditionCursor + conditions.length);
    const firstCondition = conditions[0];
    const firstIteration = iterations[0];
    const loopOp = firstIteration?.op ?? firstCondition?.op ?? events[0]?.op ?? 0;

    if (iterations.length === 0 && firstCondition?.type === 'cond' && !firstCondition.result) {
      reports.push({
        id: `loop-${loop.loopId}-never-runs`,
        severity: 'warning',
        title: 'Loop never executes',
        detail: 'Loop body never executed (condition false at start).',
        loopId: loop.loopId,
        op: firstCondition.op,
        line: loop.line,
      });
    }

    const offByOne = detectOffByOne(loop, lines);
    if (offByOne) {
      const assignment = findLoopAssignment(events, iterations, offByOne.name);
      reports.push({
        id: `loop-${loop.loopId}-off-by-one`,
        severity: 'warning',
        title: 'Possible off-by-one',
        detail: offByOne.detail,
        loopId: loop.loopId,
        op: assignment ?? loopOp,
        line: loop.line,
      });
    }

    const unchanged = findUnchangedConditionVariable(loop);
    if (unchanged) {
      reports.push({
        id: `loop-${loop.loopId}-unchanged-condition`,
        severity: 'warning',
        title: 'Loop condition variable is not updated',
        detail: 'Loop condition variable is not modified inside the loop (possible infinite loop).',
        loopId: loop.loopId,
        op: loopOp,
        line: loop.line,
      });
    }

  }

  return reports;
}

function detectOffByOne(loop: LoopStatement, lines: string[]): { name: string; detail: string } | null {
  if (loop.kind === 'range') return null;

  const comparison = loop.condition;
  if (comparison.kind !== 'binary' || !['<', '<='].includes(comparison.operator)) return null;
  if (comparison.left.kind !== 'variable') return null;

  const current = comparison.left.name;
  const startsAtZero = loop.kind === 'for'
    ? evaluateConstant(loop.initializer) === 0
    : findInitialValue(lines, loop.line, current) === 0;
  if (!startsAtZero || !incrementsByOne(loop, current)) return null;

  const limitName = comparison.right.kind === 'variable'
    ? comparison.right.name
    : String(evaluateConstant(comparison.right));
  if (comparison.operator === '<' && comparison.right.kind !== 'variable') return null;
  if (comparison.operator === '<') {
    return {
      name: current,
      detail: `Loop runs ${limitName} times (0..${limitName}-1) — check if inclusive bound was intended.`,
    };
  }
  return {
    name: current,
    detail: `The inclusive bound can run one more time than a half-open range; verify whether ${limitName} should be included.`,
  };
}

function incrementsByOne(loop: LoopStatement, name: string): boolean {
  if (loop.kind === 'for') return isPlusOne(loop.update.value, name);
  return loop.body.some((statement) => statement.kind === 'assign' && statement.name === name && (
    statement.operator === '+=' ? evaluateConstant(statement.value) === 1 : isPlusOne(statement.value, name)
  ));
}

function isPlusOne(expression: Expression, name: string): boolean {
  return expression.kind === 'binary' && expression.operator === '+' &&
    expression.left.kind === 'variable' && expression.left.name === name &&
    evaluateConstant(expression.right) === 1;
}

function findInitialValue(lines: string[], loopLine: number, name: string): number | undefined {
  const assignment = new RegExp(`(?:\\bint\\s+)?\\b${escapeRegExp(name)}\\s*=\\s*(-?\\d+(?:\\.\\d+)?)\\s*;?`);
  for (let index = Math.min(loopLine - 2, lines.length - 1); index >= 0; index -= 1) {
    const match = lines[index].match(assignment);
    if (match) return Number(match[1]);
  }
  return undefined;
}

function findUnchangedConditionVariable(loop: LoopStatement): string | null {
  const condition = loop.kind === 'range' ? null : loop.condition;
  if (!condition) return null;
  const readNames = new Set<string>();
  collectVariables(condition, readNames);
  const writtenNames = new Set(loop.body.flatMap((statement) =>
    statement.kind === 'assign' || statement.kind === 'declare' ? [statement.name] : [],
  ));
  if ([...readNames].some((name) => writtenNames.has(name) || (loop.kind === 'for' && loop.update.name === name))) {
    return null;
  }
  const comparison = condition.kind === 'binary' && ['<', '<=', '>', '>=', '==', '!='].includes(condition.operator)
    ? condition
    : null;
  return comparison?.left.kind === 'variable'
    ? comparison.left.name
    : comparison?.right.kind === 'variable'
      ? comparison.right.name
      : [...readNames][0] ?? null;
}

function collectVariables(expression: Expression, names: Set<string>): void {
  if (expression.kind === 'variable') names.add(expression.name);
  if (expression.kind === 'unary') collectVariables(expression.operand, names);
  if (expression.kind === 'binary') {
    collectVariables(expression.left, names);
    collectVariables(expression.right, names);
  }
}

function findLoopAssignment(events: Event[], iterations: Event[], name: string): number | undefined {
  const firstIteration = iterations[0];
  if (!firstIteration) return undefined;
  const nextIteration = iterations[1];
  const assignment = events.find((event) => event.type === 'assign' && event.name === name &&
    event.op > firstIteration.op && (!nextIteration || event.op < nextIteration.op));
  return assignment?.op;
}

function detectSourceOverwrittenAccumulators(
  source: string,
  events: Event[],
  language: Language,
): BugReport[] {
  const lines = source.split(/\r?\n/);
  const reports: BugReport[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const header = lines[index].trim();
    if (!/^(?:for|while|do)\b/.test(header)) continue;

    const body = language === 'python'
      ? getPythonLoopBody(lines, index)
      : getCLoopBody(lines, index);
    if (!body) continue;

    const priorAssignments = new Set<string>();
    const assignmentPattern = language === 'python'
      ? /^\s*([A-Za-z_]\w*)\s*=\s*(?!=).+$/gm
      : /(?:\bint\s+)?\b([A-Za-z_]\w*)\s*=\s*(?!=)[^;\n]+;/g;
    for (const match of lines.slice(0, index).join('\n').matchAll(assignmentPattern)) {
      priorAssignments.add(match[1]);
    }

    const writes = body.matchAll(language === 'python'
      ? /^\s*([A-Za-z_]\w*)\s*(\+=|=(?!=))\s*(.+)$/gm
      : /(?:\bint\s+)?\b([A-Za-z_]\w*)\s*(\+=|=(?!=))\s*([^;\n]+);/g);
    const firstWriteByName = new Map<string, RegExpMatchArray>();
    for (const write of writes) {
      if (!firstWriteByName.has(write[1])) firstWriteByName.set(write[1], write);
    }

    const line = index + 1;
    for (const [name, firstWrite] of firstWriteByName) {
      if (firstWrite[2] !== '=' || !priorAssignments.has(name) ||
        new RegExp(`\\b${escapeRegExp(name)}\\b`).test(firstWrite[3])) continue;
      reports.push({
        id: `source-loop-${line}-overwritten-accumulator-${name}`,
        severity: 'warning',
        title: 'Accumulator may be overwritten',
        detail: `“${name}” is assigned a new value in the loop instead of adding to its earlier value.`,
        op: events.find((event) => event.type === 'iteration')?.op ?? events[0]?.op ?? 0,
        line,
      });
    }
  }
  return reports;
}

function getCLoopBody(lines: string[], headerLine: number): string | null {
  const source = lines.join('\n');
  const lineStart = lines.slice(0, headerLine).join('\n').length + (headerLine > 0 ? 1 : 0);
  const open = source.indexOf('{', lineStart);
  if (open < 0) return null;
  const close = findMatchingBrace(source, open);
  return close < 0 ? null : source.slice(open + 1, close);
}

function getPythonLoopBody(lines: string[], headerLine: number): string | null {
  const indent = lines[headerLine].match(/^\s*/)?.[0].length ?? 0;
  let end = headerLine + 1;
  while (end < lines.length && (!lines[end].trim() || (lines[end].match(/^\s*/)?.[0].length ?? 0) > indent)) end += 1;
  return lines.slice(headerLine + 1, end).join('\n');
}

function detectEarlyReturn(source: string, events: Event[], language: Language): BugReport[] {
  const reports: BugReport[] = [];
  const functionBodies = language === 'python' ? findPythonFunctions(source) : findCFunctions(source);
  for (const fn of functionBodies) {
    const pattern = language === 'python'
      ? /for\s+([A-Za-z_]\w*)\s+in\s+range\(\s*1\s*,\s*([A-Za-z_]\w*)\s*\)\s*:/
      : /for\s*\(\s*(?:int\s+)?([A-Za-z_]\w*)\s*=\s*1\s*;\s*\1\s*<\s*([A-Za-z_]\w*)\s*;/;
    const loop = pattern.exec(fn.body);
    const returnIndex = fn.body.indexOf('return');
    if (!loop || returnIndex < loop.index) continue;
    const line = source.slice(0, fn.start).split(/\r?\n/).length;
    reports.push({
      id: `function-${fn.name}-missing-final-iteration`,
      severity: 'warning',
      title: 'Return value may miss the final iteration',
      detail: `The loop in ${fn.name}() visits 1 through ${loop[2]} - 1 before returning; check whether the upper bound should be included.`,
      op: events.find((event) => event.type === 'iteration')?.op ?? events[0]?.op ?? 0,
      line,
    });
  }
  return reports;
}

function findCFunctions(source: string): { name: string; body: string; start: number }[] {
  const functions: { name: string; body: string; start: number }[] = [];
  const header = /(?:\b(?:int|long|double|float|void|bool)\s+)?([A-Za-z_]\w*)\s*\([^)]*\)\s*\{/g;
  for (const match of source.matchAll(header)) {
    if (['for', 'while', 'if', 'switch'].includes(match[1])) continue;
    const open = match.index! + match[0].lastIndexOf('{');
    const close = findMatchingBrace(source, open);
    if (close >= 0) functions.push({ name: match[1], body: source.slice(open + 1, close), start: match.index! });
  }
  return functions;
}

function findMatchingBrace(source: string, openingIndex: number): number {
  let depth = 0;
  for (let index = openingIndex; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1;
    if (source[index] === '}' && --depth === 0) return index;
  }
  return -1;
}

function findPythonFunctions(source: string): { name: string; body: string; start: number }[] {
  const lines = source.split(/\r?\n/);
  const functions: { name: string; body: string; start: number }[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index].match(/^(\s*)def\s+([A-Za-z_]\w*)\s*\([^)]*\)\s*:/);
    if (!match) continue;
    const indent = match[1].length;
    let end = index + 1;
    while (end < lines.length && (!lines[end].trim() || (lines[end].match(/^\s*/)?.[0].length ?? 0) > indent)) end += 1;
    functions.push({ name: match[2], body: lines.slice(index + 1, end).join('\n'), start: lines.slice(0, index).join('\n').length + (index > 0 ? 1 : 0) });
    index = end - 1;
  }
  return functions;
}

function evaluateConstant(expression: Expression): number | undefined {
  if (expression.kind === 'number') return expression.value;
  if (expression.kind === 'unary') {
    const value = evaluateConstant(expression.operand);
    return value === undefined ? undefined : expression.operator === '-' ? -value : value;
  }
  if (expression.kind !== 'binary') return undefined;
  const left = evaluateConstant(expression.left);
  const right = evaluateConstant(expression.right);
  if (left === undefined || right === undefined) return undefined;
  switch (expression.operator) {
    case '+': return left + right;
    case '-': return left - right;
    case '*': return left * right;
    case '/': return right === 0 ? undefined : left / right;
    case '//': return right === 0 ? undefined : Math.floor(left / right);
    case '%': return right === 0 ? undefined : left % right;
    default: return undefined;
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}