const TOKEN =
  /\s*(?:(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?)|([()*/+-]))/iuy;

type Token = { readonly number: number } | { readonly operator: string };

function tokenize(text: string): Token[] | undefined {
  const tokens: Token[] = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.length) {
    if (text.slice(TOKEN.lastIndex).trim() === "") break;
    const match = TOKEN.exec(text);
    if (match === null) return undefined;
    const [, number, operator] = match;
    tokens.push(
      number === undefined
        ? { operator: operator ?? "" }
        : { number: Number(number) },
    );
  }
  return tokens;
}

class Parser {
  #index = 0;

  constructor(private readonly tokens: readonly Token[]) {}

  parse(): number | undefined {
    const value = this.sum();
    return this.#index === this.tokens.length ? value : undefined;
  }

  private peek(operator: string): boolean {
    const token = this.tokens[this.#index];
    return (
      token !== undefined && "operator" in token && token.operator === operator
    );
  }

  private sum(): number | undefined {
    let value = this.product();
    while (value !== undefined && (this.peek("+") || this.peek("-"))) {
      const add = this.peek("+");
      this.#index++;
      const right = this.product();
      value =
        right === undefined ? undefined : add ? value + right : value - right;
    }
    return value;
  }

  private product(): number | undefined {
    let value = this.unary();
    while (value !== undefined && (this.peek("*") || this.peek("/"))) {
      const multiply = this.peek("*");
      this.#index++;
      const right = this.unary();
      value =
        right === undefined
          ? undefined
          : multiply
            ? value * right
            : value / right;
    }
    return value;
  }

  private unary(): number | undefined {
    if (this.peek("-")) {
      this.#index++;
      const value = this.unary();
      return value === undefined ? undefined : -value;
    }
    if (this.peek("(")) {
      this.#index++;
      const value = this.sum();
      if (!this.peek(")")) return undefined;
      this.#index++;
      return value;
    }
    const token = this.tokens[this.#index];
    if (token === undefined || !("number" in token)) return undefined;
    this.#index++;
    return token.number;
  }
}

/**
 * The value of an arithmetic expression of plain numbers: `+ - * /`,
 * parentheses and a leading minus. Undefined for anything else, a unit or a
 * name included, and for a result that is not a finite number.
 */
export function evaluate(text: string): number | undefined {
  const tokens = tokenize(text);
  if (tokens === undefined || tokens.length === 0) return undefined;
  const value = new Parser(tokens).parse();
  return value !== undefined && Number.isFinite(value) ? value : undefined;
}
