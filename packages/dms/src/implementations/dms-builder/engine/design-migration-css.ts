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
  isTokenString,
  isTokenURL,
  isTokenWhitespace,
  isTokenFunction,
  tokenize,
} from "@csstools/css-tokenizer";

export interface SourceRange {
  readonly start: number;
  readonly end: number;
}

export interface CssDeclaration extends SourceRange {
  readonly property: string;
  readonly value: string;
  readonly important: boolean;
}

export interface CssStatement extends SourceRange {
  readonly atRule: string | undefined;
  readonly prelude: string;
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

export function cssTokens(css: string): CSSToken[] {
  return tokenize({ css }).filter((token) => !isTokenEOF(token));
}

export function compactText(tokens: readonly CSSToken[]): string {
  return tokens
    .filter((token) => !isTokenComment(token))
    .map((token) => (isTokenWhitespace(token) ? " " : token[1]))
    .join("")
    .replaceAll(/ {2,}/gu, " ")
    .trim();
}

function endOf(token: CSSToken): number {
  return token[3] + 1;
}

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

  skipBlank(): CSSToken | undefined {
    let token = this.tokens[this.#index];
    while (token !== undefined && isBlank(token)) {
      this.#index += 1;
      token = this.tokens[this.#index];
    }
    return token;
  }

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

/** What each `@import` of the stylesheet names, as written. */
export function cssImports(source: string): string[] {
  return parseStylesheet(source)
    .filter((imported) => imported.atRule === "import")
    .flatMap(({ prelude }) => {
      const name = cssTokens(prelude).find(
        (token) => isTokenString(token) || isTokenURL(token),
      );
      return name === undefined ? [] : [name[4].value];
    });
}

export function isEmptyStylesheet(source: string): boolean {
  return cssTokens(source).every(isBlank);
}
