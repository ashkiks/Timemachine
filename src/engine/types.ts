export type Language = 'c' | 'cpp' | 'java' | 'python';

export type Event =
  | { op: number; type: 'iteration'; loopId: number; iteration: number; lang: Language }
  | { op: number; type: 'assign'; name: string; value: number; fn: string }
  | { op: number; type: 'cond'; expr: string; result: boolean; fn: string }
  | { op: number; type: 'enter'; fn: string }
  | { op: number; type: 'exit'; fn: string };

export interface Token {
  type: 'number' | 'identifier' | 'string' | 'symbol' | 'newline' | 'indent' | 'dedent' | 'eof';
  lexeme: string;
  line: number;
  column: number;
}

export type BinaryOperator = '+' | '-' | '*' | '/' | '//' | '%' | '>' | '<' | '>=' | '<=' | '==' | '!=';

export type Expression =
  | { kind: 'number'; value: number; line: number }
  | { kind: 'variable'; name: string; line: number }
  | { kind: 'unary'; operator: '+' | '-'; operand: Expression; line: number }
  | { kind: 'binary'; operator: BinaryOperator; left: Expression; right: Expression; line: number };

export type Printable = Expression | string;

export type BodyStatement =
  | { kind: 'declare'; name: string; value: Expression; line: number }
  | {
      kind: 'assign';
      name: string;
      operator: '=' | '+=';
      value: Expression;
      createsVariable: boolean;
      line: number;
    }
  | { kind: 'output'; values: Printable[]; line: number };

export interface ForLoop {
  kind: 'for';
  loopId: number;
  name: string;
  initializer: Expression;
  declaresVariable: boolean;
  condition: Expression;
  conditionText: string;
  update: { name: string; value: Expression };
  body: BodyStatement[];
  line: number;
}

export interface WhileLoop {
  kind: 'while';
  loopId: number;
  condition: Expression;
  conditionText: string;
  body: BodyStatement[];
  line: number;
}

export interface DoWhileLoop {
  kind: 'doWhile';
  loopId: number;
  condition: Expression;
  conditionText: string;
  body: BodyStatement[];
  line: number;
}

export interface RangeLoop {
  kind: 'range';
  loopId: number;
  name: string;
  start: Expression;
  end: Expression;
  step: Expression;
  conditionText: string;
  body: BodyStatement[];
  line: number;
}

export type LoopStatement = ForLoop | WhileLoop | DoWhileLoop | RangeLoop;

export type ProgramStatement = LoopStatement | BodyStatement;

export interface Program {
  language: Language;
  statements: ProgramStatement[];
  loops: LoopStatement[];
}