import type { Language, Token } from './types';

interface CommentState {
  inBlockComment: boolean;
}

const multiCharacterOperators = ['++', '+=', '<=', '>=', '==', '!=', '<<', '//'];
const singleCharacterSymbols = new Set('+-*/%<>=(){};,.:');

export function tokenize(source: string, language: Language): Token[] {
  const tokens: Token[] = [];
  const indentation = [0];
  const commentState: CommentState = { inBlockComment: false };
  const lines = source.split(/\r?\n/);

  lines.forEach((rawLine, index) => {
    const line = index + 1;
    const leadingWhitespace = rawLine.match(/^[\t ]*/)?.[0] ?? '';
    const code = stripComments(rawLine.slice(leadingWhitespace.length), language, commentState);

    if (language === 'python' && code.trim().length > 0) {
      const currentIndent = indentationWidth(leadingWhitespace);
      const previousIndent = indentation[indentation.length - 1];
      if (currentIndent > previousIndent) {
        indentation.push(currentIndent);
        tokens.push({ type: 'indent', lexeme: String(currentIndent), line, column: 1 });
      } else if (currentIndent < previousIndent) {
        while (indentation.length > 1 && currentIndent < indentation[indentation.length - 1]) {
          indentation.pop();
          tokens.push({ type: 'dedent', lexeme: '', line, column: 1 });
        }
        if (currentIndent !== indentation[indentation.length - 1]) {
          throw new SyntaxError(`Inconsistent indentation at line ${line}.`);
        }
      }
    }

    scanLine(code, line, leadingWhitespace.length + 1, tokens);
    tokens.push({ type: 'newline', lexeme: '\n', line, column: rawLine.length + 1 });
  });

  if (commentState.inBlockComment) {
    throw new SyntaxError(`Unterminated block comment at line ${lines.length}.`);
  }

  if (language === 'python') {
    while (indentation.length > 1) {
      indentation.pop();
      tokens.push({ type: 'dedent', lexeme: '', line: lines.length + 1, column: 1 });
    }
  }

  tokens.push({ type: 'eof', lexeme: '', line: lines.length + 1, column: 1 });
  return tokens;
}

function stripComments(line: string, language: Language, state: CommentState): string {
  let output = '';
  let quote: string | null = null;
  let escaped = false;

  for (let index = 0; index < line.length;) {
    const character = line[index];
    const next = line[index + 1];

    if (state.inBlockComment) {
      if (character === '*' && next === '/') {
        output += '  ';
        state.inBlockComment = false;
        index += 2;
      } else {
        output += character === '\t' ? '\t' : ' ';
        index += 1;
      }
      continue;
    }

    if (quote) {
      output += character;
      if (escaped) {
        escaped = false;
      } else if (character === '\\') {
        escaped = true;
      } else if (character === quote) {
        quote = null;
      }
      index += 1;
      continue;
    }

    if (character === '"' || character === "'") {
      quote = character;
      output += character;
      index += 1;
      continue;
    }

    if ((language === 'python' && character === '#') ||
      (language !== 'python' && character === '/' && next === '/')) {
      break;
    }

    if (language !== 'python' && character === '/' && next === '*') {
      output += '  ';
      state.inBlockComment = true;
      index += 2;
      continue;
    }

    output += character;
    index += 1;
  }

  return output;
}

function scanLine(lineSource: string, line: number, startingColumn: number, tokens: Token[]): void {
  let index = 0;

  while (index < lineSource.length) {
    const character = lineSource[index];
    const column = startingColumn + index;

    if (character === ' ' || character === '\t' || character === '\f') {
      index += 1;
      continue;
    }

    if (/[0-9]/.test(character)) {
      const start = index;
      while (/[0-9]/.test(lineSource[index] ?? '')) index += 1;
      if (lineSource[index] === '.' && /[0-9]/.test(lineSource[index + 1] ?? '')) {
        index += 1;
        while (/[0-9]/.test(lineSource[index] ?? '')) index += 1;
      }
      const lexeme = lineSource.slice(start, index);
      if (!Number.isFinite(Number(lexeme))) {
        throw new SyntaxError(`Number is out of range at line ${line}, column ${column}.`);
      }
      tokens.push({ type: 'number', lexeme, line, column });
      continue;
    }

    if (/[A-Za-z_]/.test(character)) {
      const start = index;
      index += 1;
      while (/[A-Za-z0-9_]/.test(lineSource[index] ?? '')) index += 1;
      tokens.push({ type: 'identifier', lexeme: lineSource.slice(start, index), line, column });
      continue;
    }

    if (character === '"' || character === "'") {
      const quote = character;
      const start = index + 1;
      index += 1;
      let escaped = false;
      while (index < lineSource.length) {
        const current = lineSource[index];
        if (escaped) {
          escaped = false;
        } else if (current === '\\') {
          escaped = true;
        } else if (current === quote) {
          break;
        }
        index += 1;
      }
      if (lineSource[index] !== quote) {
        throw new SyntaxError(`Unterminated string at line ${line}, column ${column}.`);
      }
      tokens.push({ type: 'string', lexeme: lineSource.slice(start, index), line, column });
      index += 1;
      continue;
    }

    const operator = multiCharacterOperators.find((candidate) => lineSource.startsWith(candidate, index));
    if (operator) {
      tokens.push({ type: 'symbol', lexeme: operator, line, column });
      index += operator.length;
      continue;
    }

    if (singleCharacterSymbols.has(character)) {
      tokens.push({ type: 'symbol', lexeme: character, line, column });
      index += 1;
      continue;
    }

    throw new SyntaxError(`Unexpected character '${character}' at line ${line}, column ${column}.`);
  }
}

function indentationWidth(whitespace: string): number {
  let width = 0;
  for (const character of whitespace) {
    width = character === '\t' ? width + (8 - width % 8) : width + 1;
  }
  return width;
}