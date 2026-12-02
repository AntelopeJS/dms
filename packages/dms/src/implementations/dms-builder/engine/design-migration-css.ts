import {
  type CSSToken,
  isTokenAtKeyword,
  isTokenCloseCurly,
  isTokenCloseParen,
  isTokenCloseSquare,
  isTokenColon,
  isTokenComment,
  isTokenEOF,
  isTokenIdent,
  isTokenOpenCurly,
  isTokenOpenParen,
  isTokenOpenSquare,
  isTokenSemicolon,
  isTokenWhitespace,
  isTokenFunction,
  tokenize,
} from "@csstools/css-tokenizer";

/** A source range of a stylesheet: `start` included, `end` excluded. */
export interface SourceRange {
  readonly start: number;
  readonly end: number;
}

/** A `property: value` of a block, its range running to the `;` that ends it. */
export interface CssDeclaration extends SourceRange {
  readonly property: string;
  /** The value's source text, without `!important` and the whitespace around it. */
  readonly value: string;
  readonly important: boolean;
}

/** A rule or an at-rule, with what its block holds. */
export interface CssStatement extends SourceRange {
  /** `undefined` for a qualified rule, the at-keyword's name for an at-rule. */
  readonly atRule: string | undefined;
  /** The selector of a rule, the prelude of an at-rule, comments out and whitespace collapsed. */
  readonly prelude: string;
  /** `undefined` for an at-rule that ends with `;`. */
  readonly block: CssBlock | undefined;
}

export interface CssBlock {
  readonly declarations: readonly CssDeclaration[];
  readonly statements: readonly CssStatement[];
}

const OPENERS = new Map<string, string>([
  ["(", ")"],
  ["[", "]"],
  ["{", "}"],
]);

function opens(token: CSSToken): boolean {
  return (
    isTokenOpenParen(token) ||
    isTokenOpenSquare(token) ||
    isTokenOpenCurly(token) ||
    isTokenFunction(token)
  );
}

function closes(token: CSSToken): boolean {
  return (
    isTokenCloseParen(token) ||
    isTokenCloseSquare(token) ||
    isTokenCloseCurly(token)
  );
}

function isBlank(token: CSSToken): boolean {
  return isTokenWhitespace(token) || isTokenComment(token);
}

/** The tokens of a CSS text, the end-of-file token left out. */
export function cssTokens(css: string): CSSToken[] {
  return tokenize({ css }).filter((token) => !isTokenEOF(token));
}

/** The text of tokens with comments out, whitespace collapsed to one space and trimmed. */
export function compactText(tokens: readonly CSSToken[]): string {
  return tokens
    .filter((token) => !isTokenComment(token))
    .map((token) => (isTokenWhitespace(token) ? " " : token[1]))
    .join("")
    .replaceAll(/ {2,}/gu, " ")
    .trim();
}

/** Where a token's text ends in the source, excluded. */
function endOf(token: CSSToken): number {
  return token[3] + 1;
}

/** The tokens inside a block, and where the block ends in the source. */
interface BlockTokens {
  readonly tokens: CSSToken[];
  readonly end: number;
}

class Reader {
  #index = 0;

  constructor(private readonly tokens: readonly CSSToken[]) {}

  peek(): CSSToken | undefined {
    return this.tokens[this.#index];
  }

  next(): CSSToken | undefined {
    const token = this.tokens[this.#index];
    this.#index += 1;
    return token;
  }

  /** Skips whitespace and comments, and returns the token after them. */
  skipBlank(): CSSToken | undefined {
    let token = this.tokens[this.#index];
    while (token !== undefined && isBlank(token)) {
      this.#index += 1;
      token = this.tokens[this.#index];
    }
    return token;
  }

  /**
   * The tokens up to the first `;` or `{` outside any parenthesis, bracket or
   * block, or up to the `}` that closes the enclosing block; the stop token
   * is not consumed. With `bracesNest`, a `{` nests like a parenthesis: a
   * custom property's value may hold a block.
   */
  until(bracesNest: boolean): CSSToken[] {
    const taken: CSSToken[] = [];
    const expected: string[] = [];
    for (let token = this.peek(); token !== undefined; token = this.peek()) {
      if (expected.length === 0) {
        if (isTokenSemicolon(token) || isTokenCloseCurly(token)) break;
        if (isTokenOpenCurly(token) && !bracesNest) break;
      }
      if (opens(token))
        expected.push(OPENERS.get(token[1].at(-1) ?? "") ?? ")");
      else if (closes(token) && expected.at(-1) === token[1]) expected.pop();
      taken.push(token);
      this.next();
    }
    return taken;
  }

  /** The tokens of the block whose `{` was just consumed; its `}` is consumed, and its end returned. */
  block(): BlockTokens {
    const tokens: CSSToken[] = [];
    let depth = 0;
    for (let token = this.next(); token !== undefined; token = this.next()) {
      if (isTokenOpenCurly(token)) depth += 1;
      if (isTokenCloseCurly(token)) {
        if (depth === 0) return { tokens, end: endOf(token) };
        depth -= 1;
      }
      tokens.push(token);
    }
    const last = tokens.at(-1);
    return { tokens, end: last === undefined ? 0 : endOf(last) };
  }
}

const IMPORTANT = /!\s*important$/iu;

function declaration(
  source: string,
  tokens: readonly CSSToken[],
  terminator: CSSToken | undefined,
): CssDeclaration | undefined {
  const [name, ...rest] = tokens;
  if (name === undefined || !isTokenIdent(name)) return undefined;
  const colon = rest.findIndex((token) => !isBlank(token));
  const separator = rest[colon];
  if (separator === undefined || !isTokenColon(separator)) return undefined;
  const value = rest.slice(colon + 1);
  const first = value.find((token) => !isBlank(token));
  const last = value.findLast((token) => !isBlank(token));
  const text =
    first === undefined || last === undefined
      ? ""
      : source.slice(first[2], endOf(last));
  const important = IMPORTANT.test(text);
  return {
    property: name[4].value,
    value: important ? text.replace(IMPORTANT, "").trimEnd() : text,
    important,
    start: name[2],
    end:
      terminator === undefined
        ? endOf(tokens.at(-1) ?? name)
        : endOf(terminator),
  };
}

function isCustomProperty(name: CSSToken): boolean {
  return isTokenIdent(name) && name[4].value.startsWith("--");
}

function parseBlock(source: string, tokens: readonly CSSToken[]): CssBlock {
  const reader = new Reader(tokens);
  const declarations: CssDeclaration[] = [];
  const statements: CssStatement[] = [];
  for (
    let token = reader.skipBlank();
    token !== undefined;
    token = reader.skipBlank()
  ) {
    if (isTokenSemicolon(token)) {
      reader.next();
      continue;
    }
    if (!isTokenIdent(token)) {
      statements.push(parseStatement(source, reader, token));
      continue;
    }
    const taken = reader.until(isCustomProperty(token));
    const stop = reader.peek();
    if (stop !== undefined && isTokenOpenCurly(stop)) {
      statements.push(statement(source, reader, undefined, taken));
      continue;
    }
    const parsed = declaration(
      source,
      taken,
      stop !== undefined && isTokenSemicolon(stop) ? stop : undefined,
    );
    if (stop !== undefined && isTokenSemicolon(stop)) reader.next();
    if (parsed !== undefined) declarations.push(parsed);
  }
  return { declarations, statements };
}

/**
 * The rule or at-rule whose prelude was just read, with the block that
 * follows it. One that a `;` ends instead, such as `@layer a, b;`, has no
 * block; a qualified rule that does is not valid CSS, and is kept as text.
 */
function statement(
  source: string,
  reader: Reader,
  atKeyword: CSSToken | undefined,
  prelude: readonly CSSToken[],
): CssStatement {
  const stop = reader.next();
  const contents =
    stop !== undefined && isTokenOpenCurly(stop) ? reader.block() : undefined;
  const last = stop ?? prelude.at(-1) ?? atKeyword;
  const end = contents?.end ?? (last === undefined ? 0 : endOf(last));
  const first = atKeyword ?? prelude.find((token) => !isBlank(token));
  return {
    atRule:
      atKeyword !== undefined && isTokenAtKeyword(atKeyword)
        ? atKeyword[4].value.toLowerCase()
        : undefined,
    prelude: compactText(prelude),
    start: first?.[2] ?? end,
    end,
    block: contents && parseBlock(source, contents.tokens),
  };
}

/** The statement that starts at `first`, the reader's next token. */
function parseStatement(
  source: string,
  reader: Reader,
  first: CSSToken,
): CssStatement {
  if (!isTokenAtKeyword(first)) {
    return statement(source, reader, undefined, reader.until(false));
  }
  reader.next();
  return statement(source, reader, first, reader.until(false));
}

/** The top-level statements of a stylesheet, each with its range in `source`. */
export function parseStylesheet(source: string): readonly CssStatement[] {
  const reader = new Reader(cssTokens(source));
  const statements: CssStatement[] = [];
  for (
    let token = reader.skipBlank();
    token !== undefined;
    token = reader.skipBlank()
  ) {
    if (isTokenSemicolon(token) || isTokenCloseCurly(token)) {
      reader.next();
      continue;
    }
    statements.push(parseStatement(source, reader, token));
  }
  return statements;
}

/** Whether a stylesheet holds nothing but whitespace and comments. */
export function isEmptyStylesheet(source: string): boolean {
  return cssTokens(source).every(isBlank);
}
