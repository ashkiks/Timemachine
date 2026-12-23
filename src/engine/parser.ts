import { tokenize } from './lexer';
import type {
  BodyStatement,
  Expression,
  Language,
  LoopStatement,
  Program,
  ProgramStatement,
  Token,
} from './types';

const binaryPrecedence: Record<string, number> = {
  '==': 1,
  '!=': 1,
  '<': 1,
  '<=': 1,
  '>': 1,
  '>=': 1,
  '+': 2,
  '-': 2,
  '*': 3,
  '/': 3,
  '//': 3,
  '%': 3,
};

export function parse(source: string, language: Language): Program {
  return new Parser(tokenize(source, language), language).parseProgram();
}

class Parser {
  private current = 0;
  private nextLoopId = 1;

  constructor(private readonly tokens: Token[], private readonly language: Language) {}

  parseProgram(): Program {
    const statements = this.language === 'python' ? this.parsePythonProgram() : this.parseCProgram();
    const loops = statements.filter(isLoopStatement);
    if (loops.length === 0) {
      this.fail(this.peek(), 'Add at least one supported loop to run the visualizer.');
    }
    return { language: this.language, statements, loops };
  }

  private parseCProgram(): ProgramStatement[] {
    const statements: ProgramStatement[] = [];
    while (!this.checkType('eof')) {
      this.skipNewlines();
      if (this.checkType('eof')) break;

      if (this.match('for')) {
        statements.push(this.parseCFor(this.previous()));
      } else if (this.match('while')) {
        statements.push(this.parseCWhile(this.previous()));
      } else if (this.match('do')) {
        statements.push(this.parseCDoWhile(this.previous()));
      } else {
        statements.push(this.parseCStatement());
      }
    }
    return statements;
  }

  private parseCFor(keyword: Token): LoopStatement {
    const loopId = this.nextLoopId++;
    this.skipNewlines();
    this.consume('(', "Expected '(' after for.");
    this.skipNewlines();
    const declaresVariable = this.match('int');
    const name = this.consumeIdentifier('Expected a loop variable in the for initializer.');
    this.consume('=', "Expected '=' in the for initializer.");
    const initializer = this.parseExpression();
    this.consume(';', "Expected ';' after the for initializer.");
    const condition = this.parseExpression();
    this.consume(';', "Expected ';' after the for condition.");
    const update = this.parseCForUpdate();
    this.consume(')', "Expected ')' after the for header.");
    this.skipNewlines();
    const body = this.parseCBlock();

    return {
      kind: 'for',
      loopId,
      name: name.lexeme,
      initializer,
      declaresVariable,
      condition,
      conditionText: formatExpression(condition),
      update,
      body,
      line: keyword.line,
    };
  }

  private parseCForUpdate(): { name: string; value: Expression } {
    if (this.match('++')) {
      const name = this.consumeIdentifier('Expected a variable after ++.');
      return { name: name.lexeme, value: addOne(name) };
    }

    const name = this.consumeIdentifier('Expected a supported for-loop update.');
    if (this.match('++')) {
      return { name: name.lexeme, value: addOne(name) };
    }
    if (this.match('+=')) {
      const amount = this.parseExpression();
      return {
        name: name.lexeme,
        value: { kind: 'binary', operator: '+', left: variable(name), right: amount, line: name.line },
      };
    }
    this.consume('=', "Expected i++, ++i, i += k, or i = i + 1 in the for update.");
    return { name: name.lexeme, value: this.parseExpression() };
  }

  private parseCWhile(keyword: Token): LoopStatement {
    const loopId = this.nextLoopId++;
    this.skipNewlines();
    this.consume('(', "Expected '(' after while.");
    const condition = this.parseExpression();
    this.consume(')', "Expected ')' after the while condition.");
    this.skipNewlines();
    const body = this.parseCBlock();
    return {
      kind: 'while',
      loopId,
      condition,
      conditionText: formatExpression(condition),
      body,
      line: keyword.line,
    };
  }

  private parseCDoWhile(keyword: Token): LoopStatement {
    const loopId = this.nextLoopId++;
    this.skipNewlines();
    const body = this.parseCBlock();
    this.skipNewlines();
    this.consume('while', "Expected while after the do-loop body.");
    this.consume('(', "Expected '(' after while.");
    const condition = this.parseExpression();
    this.consume(')', "Expected ')' after the do-while condition.");
    this.consume(';', "Expected ';' after the do-while condition.");
    return {
      kind: 'doWhile',
      loopId,
      condition,
      conditionText: formatExpression(condition),
      body,
      line: keyword.line,
    };
  }

  private parseCBlock(): BodyStatement[] {
    this.consume('{', "Expected '{' before the loop body.");
    const body: BodyStatement[] = [];
    while (true) {
      this.skipNewlines();
      if (this.match('}')) return body;
      if (this.checkType('eof')) this.fail(this.peek(), "Expected '}' after the loop body.");
      if (this.check('for') || this.check('while') || this.check('do')) {
        this.fail(this.peek(), 'Nested loops are not supported in this version.');
      }
      body.push(this.parseCStatement());
    }
  }

  private parseCStatement(): BodyStatement {
    const start = this.peek();
    if (this.match('int')) {
      const name = this.consumeIdentifier('Expected a variable name after int.');
      this.consume('=', "Expected '=' after the variable name.");
      const value = this.parseExpression();
      this.consume(';', "Expected ';' after the declaration.");
      return { kind: 'declare', name: name.lexeme, value, line: start.line };
    }

    if (this.check('cout')) return this.parseCout();
    if (this.check('System')) return this.parseJavaPrint();
    if (this.check('printf')) return this.parsePrintf();

    if (this.checkType('identifier')) {
      const name = this.advance();
      if (!this.match('=') && !this.match('+=')) {
        this.fail(this.peek(), "Expected '=' or '+=' in an assignment.");
      }
      const operator = this.previous().lexeme as '=' | '+=';
      const value = this.parseExpression();
      this.consume(';', "Expected ';' after the assignment.");
      return { kind: 'assign', name: name.lexeme, operator, value, createsVariable: false, line: name.line };
    }

    this.fail(start, 'Only declarations, assignments, and simple output statements are supported.');
  }

  private parseCout(): BodyStatement {
    const start = this.consume('cout', 'Expected cout.');
    const values: (Expression | string)[] = [];
    do {
      this.consume('<<', "Expected '<<' after cout.");
      values.push(this.parsePrintable());
    } while (this.check('<<'));
    this.consume(';', "Expected ';' after cout output.");
    return { kind: 'output', values, line: start.line };
  }

  private parseJavaPrint(): BodyStatement {
    const start = this.consume('System', 'Expected System.out.println.');
    this.consume('.', "Expected '.' after System.");
    this.consume('out', "Expected 'out' after System.");
    this.consume('.', "Expected '.' after System.out.");
    this.consume('println', 'Only System.out.println is supported for Java output.');
    this.consume('(', "Expected '(' after println.");
    const value = this.parsePrintable();
    this.consume(')', "Expected ')' after the printed value.");
    this.consume(';', "Expected ';' after println.");
    return { kind: 'output', values: [value], line: start.line };
  }

  private parsePrintf(): BodyStatement {
    const start = this.consume('printf', 'Expected printf.');
    this.consume('(', "Expected '(' after printf.");
    const format = this.consumeType('string', 'printf requires a supported %d format string.');
    if (format.lexeme !== '%d' && format.lexeme !== '%d\\n') {
      this.fail(format, 'printf only supports "%d" and "%d\\n" formats.');
    }
    this.consume(',', "Expected a value after the printf format string.");
    const value = this.parseExpression();
    this.consume(')', "Expected ')' after the printf value.");
    this.consume(';', "Expected ';' after printf.");
    return { kind: 'output', values: [value], line: start.line };
  }

  private parsePythonProgram(): ProgramStatement[] {
    const statements: ProgramStatement[] = [];
    while (!this.checkType('eof')) {
      this.skipNewlines();
      if (this.checkType('eof')) break;
      if (this.match('for')) {
        statements.push(this.parsePythonFor(this.previous()));
      } else if (this.match('while')) {
        statements.push(this.parsePythonWhile(this.previous()));
      } else {
        statements.push(this.parsePythonStatement());
        this.consumeType('newline', 'Expected a newline after the statement.');
      }
    }
    return statements;
  }

  private parsePythonFor(keyword: Token): LoopStatement {
    const loopId = this.nextLoopId++;
    const name = this.consumeIdentifier('Expected a loop variable after for.');
    this.consume('in', "Expected 'in' after the loop variable.");
    this.consume('range', "Python for-loops must iterate over range().");
    this.consume('(', "Expected '(' after range.");
    const args = [this.parseExpression()];
    while (this.match(',')) args.push(this.parseExpression());
    if (args.length > 3) this.fail(this.previous(), 'range() accepts one, two, or three arguments.');
    this.consume(')', "Expected ')' after range arguments.");
    this.consume(':', "Expected ':' after the range expression.");
    const body = this.parsePythonBlock();
    const zero: Expression = { kind: 'number', value: 0, line: keyword.line };
    const one: Expression = { kind: 'number', value: 1, line: keyword.line };
    const start = args.length === 1 ? zero : args[0];
    const end = args.length === 1 ? args[0] : args[1];
    const step = args.length === 3 ? args[2] : one;
    const displayArgs = args.map(formatExpression).join(', ');

    return {
      kind: 'range',
      loopId,
      name: name.lexeme,
      start,
      end,
      step,
      conditionText: `${name.lexeme} in range(${displayArgs})`,
      body,
      line: keyword.line,
    };
  }

  private parsePythonWhile(keyword: Token): LoopStatement {
    const loopId = this.nextLoopId++;
    const condition = this.parseExpression();
    this.consume(':', "Expected ':' after the while condition.");
    const body = this.parsePythonBlock();
    return {
      kind: 'while',
      loopId,
      condition,
      conditionText: formatExpression(condition),
      body,
      line: keyword.line,
    };
  }

  private parsePythonBlock(): BodyStatement[] {
    this.consumeType('newline', 'Expected a newline before the indented loop body.');
    this.skipNewlines();
    this.consumeType('indent', 'Expected an indented loop body.');
    const body: BodyStatement[] = [];

    while (!this.checkType('dedent') && !this.checkType('eof')) {
      this.skipNewlines();
      if (this.checkType('dedent')) break;
      if (this.checkType('indent')) this.fail(this.peek(), 'Nested scopes are not supported.');
      body.push(this.parsePythonStatement());
      this.consumeType('newline', 'Expected a newline after the statement.');
    }

    this.consumeType('dedent', 'Expected the loop body to end at its original indentation.');
    if (body.length === 0) this.fail(this.previous(), 'Loop bodies cannot be empty.');
    return body;
  }

  private parsePythonStatement(): BodyStatement {
    const start = this.peek();
    if (this.match('print')) {
      this.consume('(', "Expected '(' after print.");
      const value = this.parsePrintable();
      this.consume(')', "Expected ')' after the printed value.");
      return { kind: 'output', values: [value], line: start.line };
    }

    const name = this.consumeIdentifier('Only assignments and print() statements are supported.');
    if (!this.match('=') && !this.match('+=')) {
      this.fail(this.peek(), "Expected '=' or '+=' in the Python assignment.");
    }
    const operator = this.previous().lexeme as '=' | '+=';
    const value = this.parseExpression();
    return { kind: 'assign', name: name.lexeme, operator, value, createsVariable: true, line: name.line };
  }


  private parsePrintable(): Expression | string {
    if (this.checkType('string')) return this.advance().lexeme;
    return this.parseExpression();
  }

  private parseExpression(minimumPrecedence = 0): Expression {
    this.skipCNewlines();
    let left = this.parseUnary();

    while (true) {
      this.skipCNewlines();
      const operator = this.peek();
      const operatorPrecedence = binaryPrecedence[operator.lexeme];
      if (operatorPrecedence === undefined || operatorPrecedence < minimumPrecedence) break;
      this.advance();
      const right = this.parseExpression(operatorPrecedence + 1);
      left = {
        kind: 'binary',
        operator: operator.lexeme as Extract<Expression, { kind: 'binary' }>['operator'],
        left,
        right,
        line: operator.line,
      };
    }

    return left;
  }

  private parseUnary(): Expression {
    this.skipCNewlines();
    if (this.match('-') || this.match('+')) {
      const operator = this.previous();
      return {
        kind: 'unary',
        operator: operator.lexeme as '+' | '-',
        operand: this.parseUnary(),
        line: operator.line,
      };
    }
    return this.parsePrimary();
  }

  private parsePrimary(): Expression {
    this.skipCNewlines();
    if (this.checkType('number')) {
      const token = this.advance();
      return { kind: 'number', value: Number(token.lexeme), line: token.line };
    }
    if (this.checkType('identifier')) {
      const token = this.advance();
      return { kind: 'variable', name: token.lexeme, line: token.line };
    }
    if (this.match('(')) {
      const expression = this.parseExpression();
      this.consume(')', "Expected ')' after the expression.");
      return expression;
    }
    this.fail(this.peek(), 'Expected a number, variable, or parenthesized arithmetic expression.');
  }

  private skipCNewlines(): void {
    if (this.language !== 'python') this.skipNewlines();
  }

  private skipNewlines(): void {
    while (this.matchType('newline')) {
      // Physical newlines are insignificant in C-like syntax and ignored between Python statements.
    }
  }

  private consumeIdentifier(message: string): Token {
    return this.consumeType('identifier', message);
  }

  private consumeType(type: Token['type'], message: string): Token {
    if (this.checkType(type)) return this.advance();
    this.fail(this.peek(), message);
  }

  private consume(lexeme: string, message: string): Token {
    if (this.check(lexeme)) return this.advance();
    this.fail(this.peek(), message);
  }

  private matchType(type: Token['type']): boolean {
    if (!this.checkType(type)) return false;
    this.advance();
    return true;
  }

  private match(lexeme: string): boolean {
    if (!this.check(lexeme)) return false;
    this.advance();
    return true;
  }

  private checkType(type: Token['type']): boolean {
    return this.peek().type === type;
  }

  private check(lexeme: string): boolean {
    return this.peek().lexeme === lexeme;
  }

  private advance(): Token {
    if (!this.checkType('eof')) this.current += 1;
    return this.tokens[this.current - 1];
  }

  private peek(): Token {
    return this.tokens[this.current];
  }

  private previous(): Token {
    return this.tokens[this.current - 1];
  }

  private fail(token: Token, message: string): never {
    throw new SyntaxError(`${message} At line ${token.line}, column ${token.column}.`);
  }
}

function isLoopStatement(statement: ProgramStatement): statement is LoopStatement {
  return statement.kind === 'for' || statement.kind === 'while' ||
    statement.kind === 'doWhile' || statement.kind === 'range';
}

function variable(token: Token): Expression {
  return { kind: 'variable', name: token.lexeme, line: token.line };
}

function addOne(token: Token): Expression {
  return {
    kind: 'binary',
    operator: '+',
    left: variable(token),
    right: { kind: 'number', value: 1, line: token.line },
    line: token.line,
  };
}

function formatExpression(expression: Expression): string {
  switch (expression.kind) {
    case 'number':
      return String(expression.value);
    case 'variable':
      return expression.name;
    case 'unary':
      return `${expression.operator}${formatExpression(expression.operand)}`;
    case 'binary':
      return `(${formatExpression(expression.left)} ${expression.operator} ${formatExpression(expression.right)})`;
  }
}