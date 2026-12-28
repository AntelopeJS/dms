import type { DimensionValue } from "../token-values";
import { MAX_DEPTH } from "./proposal";

const TOKEN =
  /\s*(?:(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?)|([()*/+-]))/iuy;

type Token = { readonly number: number } | { readonly operator: string };

type Evaluation = { readonly value: number } | { readonly reason: string };

function tokenize(text: string): Token[] | undefined {
  const tokens: Token[] = [];
  TOKEN.lastIndex = 0;
  const end = text.trimEnd().length;
  while (TOKEN.lastIndex < end) {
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
  #depth = 0;
  #tooDeep = false;

  constructor(private readonly tokens: readonly Token[]) {}

  parse(): Evaluation | undefined {
    const value = this.sum();
    if (this.#tooDeep)
      return {
        reason: `arithmetic nested more than ${MAX_DEPTH} parentheses or minus signs deep, the most an import reads`,
      };
    return value !== undefined &&
      this.#index === this.tokens.length &&
      Number.isFinite(value)
      ? { value }
      : undefined;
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
    const negate = this.peek("-");
    if (!negate && !this.peek("(")) return this.number();
    if (this.#depth === MAX_DEPTH) {
      this.#tooDeep = true;
      return undefined;
    }
    this.#index++;
    this.#depth++;
    const value = negate ? this.unary() : this.group();
    this.#depth--;
    return value === undefined ? undefined : negate ? -value : value;
  }

  private group(): number | undefined {
    const value = this.sum();
    if (!this.peek(")")) return undefined;
    this.#index++;
    return value;
  }

  private number(): number | undefined {
    const token = this.tokens[this.#index];
    if (token === undefined || !("number" in token)) return undefined;
    this.#index++;
    return token.number;
  }
}

export function evaluate(text: string): Evaluation | undefined {
  const tokens = tokenize(text);
  if (tokens === undefined || tokens.length === 0) return undefined;
  return new Parser(tokens).parse();
}

const MEASURE =
  /(?<![\d.])((?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(px|rem)\b/giu;
export const SPACED_NEGATIVE = /[\w.)]\s+-(?=[\d.(])/u;

/** The length that math on lengths of one unit gives, undefined when its result is no length. */
export function evaluateLength(
  text: string,
):
  | { readonly value: DimensionValue }
  | { readonly reason: string }
  | undefined {
  const units = new Set(
    [...text.matchAll(MEASURE)].map(([, , unit]) => unit?.toLowerCase()),
  );
  if (units.size !== 1 || SPACED_NEGATIVE.test(text)) return undefined;
  const once = evaluate(text.replaceAll(MEASURE, "($1*1)"));
  const twice = evaluate(text.replaceAll(MEASURE, "($1*2)"));
  if (once === undefined || "reason" in once) return once;
  return twice !== undefined &&
    "value" in twice &&
    twice.value === once.value * 2
    ? { value: { value: once.value, unit: units.has("rem") ? "rem" : "px" } }
    : undefined;
}
