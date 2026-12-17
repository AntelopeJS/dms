import { parseStyleText } from "./declarations.mjs";

/**
 * @typedef {{ line: number, column: number }} Position
 * @typedef {{ start: Position, end: Position }} Location
 * @typedef {{ type: "Declaration", property: string, value: string, start: number, block: number, range: [number, number], loc: Location }} DeclarationNode
 * @typedef {{ type: "Apply", token: string, block: number, range: [number, number], loc: Location }} ApplyNode
 * @typedef {{ type: "Stylesheet", body: (DeclarationNode | ApplyNode)[], range: [number, number], loc: Location }} StylesheetNode
 * @typedef {StylesheetNode | DeclarationNode | ApplyNode} CssNode
 * @typedef {{ kind: 1, target: CssNode, phase: 1 | 2, args: [CssNode] }} VisitStep
 */

/** @type {"text"} */
const FILE_TYPE = "text";
/** @type {0 | 1} */
const LINE_START = 1;
/** @type {0 | 1} */
const COLUMN_START = 0;
const LINE_BREAK = /\r\n|[\r\n\u2028\u2029]/g;
const VISITOR_KEYS = { Stylesheet: ["body"], Declaration: [], Apply: [] };

/**
 * @param {string | Uint8Array} body
 * @returns {body is string} Whether `body` is text, as it is for a stylesheet.
 */
function isText(body) {
  return typeof body === "string";
}

/**
 * @param {number} from
 * @param {number} to
 * @returns {[number, number]} The range between two offsets.
 */
function span(from, to) {
  return [from, to];
}

/**
 * @param {string} text
 * @returns {number[]} The offset where each line of `text` starts.
 */
function lineStartsOf(text) {
  const starts = [0];
  for (const match of text.matchAll(LINE_BREAK))
    starts.push(match.index + match[0].length);
  return starts;
}

/**
 * @param {readonly number[]} lineStarts
 * @param {number} index
 * @returns {Position} The line, from 1, and the column, from 0, of `index`.
 */
function positionOf(lineStarts, index) {
  let low = 0;
  let high = lineStarts.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (lineStarts[middle] <= index) low = middle;
    else high = middle - 1;
  }
  return { line: low + 1, column: index - lineStarts[low] };
}

/**
 * @param {unknown} node
 * @returns {node is DeclarationNode} Whether `node` is a declaration of a stylesheet.
 */
export function isDeclarationNode(node) {
  return (
    typeof node === "object" &&
    node !== null &&
    "type" in node &&
    node.type === "Declaration"
  );
}

/**
 * @param {unknown} node
 * @returns {node is ApplyNode} Whether `node` is a class of an `@apply` line.
 */
export function isApplyNode(node) {
  return (
    typeof node === "object" &&
    node !== null &&
    "type" in node &&
    node.type === "Apply"
  );
}

/**
 * Reads the declarations and the `@apply` classes of a stylesheet, in source
 * order.
 *
 * @param {string} text
 * @returns {StylesheetNode} The tree of `text`.
 */
function parseStylesheet(text) {
  const lineStarts = lineStartsOf(text);
  /**
   * @param {number} from
   * @param {number} to
   * @returns {Location} The location of the offsets.
   */
  const loc = (from, to) => ({
    start: positionOf(lineStarts, from),
    end: positionOf(lineStarts, to),
  });
  const { declarations, applies } = parseStyleText(text, 0);
  /** @type {(DeclarationNode | ApplyNode)[]} */
  const body = [
    ...declarations.map(
      /** @returns {DeclarationNode} */ (declaration) => {
        const range = span(
          declaration.start,
          declaration.start + declaration.value.length,
        );
        return {
          type: "Declaration",
          ...declaration,
          range,
          loc: loc(...range),
        };
      },
    ),
    ...applies.map(
      /** @returns {ApplyNode} */ ({ text: token, start, block }) => {
        const range = span(start, start + token.length);
        return { type: "Apply", token, block, range, loc: loc(...range) };
      },
    ),
  ].sort((a, b) => a.range[0] - b.range[0]);
  return {
    type: "Stylesheet",
    body,
    range: span(0, text.length),
    loc: loc(0, text.length),
  };
}

/**
 * The source of a stylesheet, which ESLint reads through the language API: its
 * text and lines, the location of an offset, and the traversal of its nodes.
 */
export class CssSourceCode {
  /** The stylesheet as written. */
  text;

  /** The root of the tree. */
  ast;

  /** The lines of the text. */
  lines;

  /** No parser provides services for a stylesheet. */
  parserServices = {};

  /** The keys the traversal follows, per node type. */
  visitorKeys = VISITOR_KEYS;

  /**
   * The offset where each line starts.
   *
   * @type {number[]}
   */
  lineStarts;

  /**
   * @param {string} text
   * @param {StylesheetNode} ast
   */
  constructor(text, ast) {
    this.text = text;
    this.ast = ast;
    this.lines = text.split(LINE_BREAK);
    this.lineStarts = lineStartsOf(text);
  }

  /**
   * @param {number} index
   * @returns {Position} The line, from 1, and the column, from 0, of `index`.
   */
  getLocFromIndex(index) {
    return positionOf(this.lineStarts, index);
  }

  /**
   * @param {Position} position
   * @returns {number} The offset of `position`.
   */
  getIndexFromLoc({ line, column }) {
    return this.lineStarts[line - 1] + column;
  }

  /**
   * @param {{ range?: [number, number] }} [node]
   * @returns {string} The text of `node`, or the whole text.
   */
  getText(node) {
    return node?.range
      ? this.text.slice(node.range[0], node.range[1])
      : this.text;
  }

  /**
   * A stylesheet exposes no comment node, since comments are skipped. This and
   * {@link CssSourceCode.getScope} let a JavaScript rule that a config applies
   * to every file read an empty program instead of throwing.
   *
   * @returns {never[]} No comment.
   */
  getAllComments() {
    return [];
  }

  /**
   * @returns {{ isStrict: boolean }} The scope of a stylesheet, which declares nothing.
   */
  getScope() {
    return { isStrict: false };
  }

  /**
   * @param {CssNode} node
   * @returns {Location} The location of `node`.
   */
  getLoc(node) {
    return node.loc;
  }

  /**
   * @param {CssNode} node
   * @returns {[number, number]} The range of `node`.
   */
  getRange(node) {
    return node.range;
  }

  /**
   * @returns {Generator<VisitStep>} The steps that enter and leave each node.
   */
  *traverse() {
    yield { kind: 1, target: this.ast, phase: 1, args: [this.ast] };
    for (const node of this.ast.body) {
      yield { kind: 1, target: node, phase: 1, args: [node] };
      yield { kind: 1, target: node, phase: 2, args: [node] };
    }
    yield { kind: 1, target: this.ast, phase: 2, args: [this.ast] };
  }
}

/**
 * The `dms/css` language: a stylesheet read for its declarations and its
 * `@apply` lines, with no dependency. Comments, selectors and at-rule preludes
 * are skipped; a nested rule or an at-rule is read like a flat one.
 */
export const cssLanguage = {
  fileType: FILE_TYPE,
  lineStart: LINE_START,
  columnStart: COLUMN_START,
  nodeTypeKey: "type",
  visitorKeys: VISITOR_KEYS,
  defaultLanguageOptions: {
    ecmaVersion: "latest",
    sourceType: "module",
    parserOptions: { ecmaFeatures: {} },
  },
  validateLanguageOptions() {},
  /**
   * @param {{ body: string | Uint8Array }} file
   * @returns {{ ok: true, ast: StylesheetNode }} The parsed stylesheet.
   */
  parse(file) {
    return { ok: true, ast: parseStylesheet(textOf(file)) };
  },
  /**
   * @param {{ body: string | Uint8Array }} file
   * @param {{ ok: true, ast: StylesheetNode }} parsed
   * @returns {CssSourceCode} The source ESLint hands to the rules.
   */
  createSourceCode(file, parsed) {
    return new CssSourceCode(textOf(file), parsed.ast);
  },
};

/**
 * @param {{ body: string | Uint8Array }} file
 * @returns {string} The text of `file`.
 */
function textOf({ body }) {
  return isText(body) ? body : new TextDecoder().decode(body);
}
