import { parse } from './parser';
import type {
  BodyStatement,
  Event,
  Expression,
  Language,
  LoopStatement,
  Program,
  ProgramStatement,
} from './types';

const MAX_EVENTS = 10000;

export interface InterpreterOptions {
  maxSteps?: number;
}

export class ExecutionLimitError extends Error {
  constructor(readonly events: Event[]) {
    super('Execution limit reached (10000 ops)');
    this.name = 'ExecutionLimitError';
  }
}

type EventPayload<T extends Event = Event> = T extends Event ? Omit<T, 'op'> : never;

export function interpret(source: string, language: Language, options: InterpreterOptions = {}): Event[] {
  const program = parse(source, language);
  return new Interpreter(options.maxSteps ?? 10_000).run(program);
}

class Interpreter {
  private readonly variables = new Map<string, number>();
  private readonly events: Event[] = [];
  private steps = 0;

  constructor(private readonly maxSteps: number) {
    if (!Number.isInteger(maxSteps) || maxSteps < 1) {
      throw new RangeError('maxSteps must be a positive integer.');
    }
  }

  run(program: Program): Event[] {
    this.emit({ type: 'enter', fn: 'main' });
    for (const statement of program.statements) {
      if (isLoopStatement(statement)) {
        this.executeLoop(statement, program.language);
      } else {
        this.executeBody([statement]);
      }
    }
    this.emit({ type: 'exit', fn: 'main' });
    return this.events;
  }

  private executeLoop(loop: LoopStatement, language: Language): void {
    switch (loop.kind) {
      case 'for': {
        this.assign(loop.name, this.evaluate(loop.initializer), loop.line, loop.declaresVariable);
        let iteration = 1;
        while (this.evaluateCondition(loop.condition, loop.conditionText)) {
          this.emit({ type: 'iteration', loopId: loop.loopId, iteration, lang: language });
          this.executeBody(loop.body);
          this.consumeStep();
          this.assign(loop.update.name, this.evaluate(loop.update.value), loop.line);
          iteration += 1;
        }
        return;
      }
      case 'while': {
        let iteration = 1;
        while (this.evaluateCondition(loop.condition, loop.conditionText)) {
          this.emit({ type: 'iteration', loopId: loop.loopId, iteration, lang: language });
          this.executeBody(loop.body);
          iteration += 1;
        }
        return;
      }
      case 'doWhile': {
        let iteration = 1;
        do {
          this.emit({ type: 'iteration', loopId: loop.loopId, iteration, lang: language });
          this.executeBody(loop.body);
          iteration += 1;
        } while (this.evaluateCondition(loop.condition, loop.conditionText));
        return;
      }
      case 'range': {
        const start = this.evaluate(loop.start);
        const end = this.evaluate(loop.end);
        const step = this.evaluate(loop.step);
        if (![start, end, step].every(Number.isInteger)) {
          throw new RangeError(`range() arguments must be integers at line ${loop.line}.`);
        }
        if (step === 0) throw new RangeError(`range() arg 3 must not be zero at line ${loop.line}.`);

        let iteration = 1;
        for (let value = start; step > 0 ? value < end : value > end; value += step) {
          this.consumeStep();
          this.emit({ type: 'cond', expr: loop.conditionText, result: true, fn: 'main' });
          this.assign(loop.name, value, loop.line, true);
          this.emit({ type: 'iteration', loopId: loop.loopId, iteration, lang: language });
          this.executeBody(loop.body);
          iteration += 1;
        }
        this.consumeStep();
        this.emit({ type: 'cond', expr: loop.conditionText, result: false, fn: 'main' });
      }
    }
  }

  private executeBody(body: BodyStatement[]): void {
    for (const statement of body) {
      this.consumeStep();
      switch (statement.kind) {
        case 'declare':
          this.assign(statement.name, this.evaluate(statement.value), statement.line, true);
          break;
        case 'assign': {
          const current = this.variables.get(statement.name);
          const assignedValue = this.evaluate(statement.value);
          let value = assignedValue;
          if (statement.operator === '+=') {
            if (current === undefined) {
              throw new ReferenceError(`Variable '${statement.name}' is not defined at line ${statement.line}.`);
            }
            value = current + assignedValue;
          } else if (current === undefined && !statement.createsVariable) {
            throw new ReferenceError(`Variable '${statement.name}' is not defined at line ${statement.line}.`);
          }
          this.assign(statement.name, value, statement.line, statement.createsVariable);
          break;
        }
        case 'output':
          for (const value of statement.values) {
            if (typeof value !== 'string') this.evaluate(value);
          }
          break;
      }
    }
  }

  private evaluateCondition(expression: Expression, source: string): boolean {
    this.consumeStep();
    const result = this.evaluate(expression) !== 0;
    this.emit({ type: 'cond', expr: source, result, fn: 'main' });
    return result;
  }

  private assign(name: string, value: number, line: number, declaresVariable = false): void {
    if (!Number.isFinite(value)) {
      throw new RangeError(`A variable must have a finite numeric value at line ${line}.`);
    }
    if (!declaresVariable && !this.variables.has(name)) {
      throw new ReferenceError(`Variable '${name}' is not defined at line ${line}.`);
    }
    this.variables.set(name, value);
    this.emit({ type: 'assign', name, value, fn: 'main' });
  }

  private evaluate(expression: Expression): number {
    switch (expression.kind) {
      case 'number':
        return expression.value;
      case 'variable': {
        const value = this.variables.get(expression.name);
        if (value === undefined) {
          throw new ReferenceError(`Variable '${expression.name}' is not defined at line ${expression.line}.`);
        }
        return value;
      }
      case 'unary': {
        const value = this.evaluate(expression.operand);
        return expression.operator === '-' ? -value : value;
      }
      case 'binary': {
        const left = this.evaluate(expression.left);
        const right = this.evaluate(expression.right);
        switch (expression.operator) {
          case '+': return left + right;
          case '-': return left - right;
          case '*': return left * right;
          case '/':
            if (right === 0) throw new RangeError(`Division by zero at line ${expression.line}.`);
            return left / right;
          case '//':
            if (right === 0) throw new RangeError(`Division by zero at line ${expression.line}.`);
            return Math.floor(left / right);
          case '%':
            if (right === 0) throw new RangeError(`Modulo by zero at line ${expression.line}.`);
            return left % right;
          case '>': return Number(left > right);
          case '<': return Number(left < right);
          case '>=': return Number(left >= right);
          case '<=': return Number(left <= right);
          case '==': return Number(left === right);
          case '!=': return Number(left !== right);
        }
      }
    }
  }

  private consumeStep(): void {
    this.steps += 1;
    if (this.steps > this.maxSteps) {
      throw new RangeError(`Execution stopped after exceeding the ${this.maxSteps}-step limit.`);
    }
  }

  private emit(event: EventPayload): void {
    if (this.events.length >= MAX_EVENTS) {
      throw new ExecutionLimitError([...this.events]);
    }
    this.events.push({ op: this.events.length + 1, ...event } as Event);
  }
}

function isLoopStatement(statement: ProgramStatement): statement is LoopStatement {
  return statement.kind === 'for' || statement.kind === 'while' ||
    statement.kind === 'doWhile' || statement.kind === 'range';
}