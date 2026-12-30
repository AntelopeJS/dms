import { ButtonVariant } from "@antelopejs/interface-dms/base/types/button";
import {
  type DefaultTreeAdapterTypes,
  defaultTreeAdapter,
  parseFragment,
} from "parse5";
import { z } from "zod";
import { COMPOSITION_TYPE } from "./compositions";
import { isJsonObject, type Json, jsonPointer } from "./json";
import type { MockupNode, MockupSpecPage } from "./model";
import { SKETCH_TYPE } from "./sketch";
import { type CssText, markupCss } from "./sketch-html";
import { type CSSToken, cssTokenizer } from "./sketch-tokens";

const {
  isTokenCloseCurly,
  isTokenColon,
  isTokenIdent,
  isTokenOpenCurly,
  isTokenSemicolon,
  isTokenWhiteSpaceOrComment,
  tokenize,
} = cssTokenizer;

/** Two words or figures joined by a dot, a bullet or a bar, or two words by a spaced slash or dash: "Paid · Card", "Orders / Returns". */
const JOINED_WORDS =
  /[\p{L}\p{N}]\s*[·•∙|]\s*[\p{L}\p{N}]|\p{L}\s+[/–—]\s+\p{L}/u;
const SEPARATOR = /[·•∙|/–—]/u;
const EXCERPT_MARGIN = 20;
/** Option keys that hold code, markup, a link or an icon, never text a reader sees. */
const NOT_COPY: ReadonlySet<string> = new Set([
  "code",
  "css",
  "fetchUrl",
  "href",
  "html",
  "icon",
  "states",
  "to",
  "url",
]);
/** Strings that reference a fixture, a page, an icon, a route or a template. */
const NOT_COPY_TEXT = /^(?:fixture:|page:|i-|\/|https?:|\{\{)/;
/** A sparkles icon by its name in any icon set (`i-ph-sparkle`, `i-lucide-sparkles`), or the emoji. */
const SPARKLES = /\bi-[\w-]*sparkle|✨/iu;
/** The markup attributes a reader sees or hears as text. */
const COPY_ATTRIBUTES: ReadonlySet<string> = new Set([
  "alt",
  "aria-label",
  "placeholder",
  "title",
]);
const UNREAD_ELEMENTS: ReadonlySet<string> = new Set(["script", "style"]);
const LEFT_BORDERS: ReadonlySet<string> = new Set([
  "border-left",
  "border-left-color",
  "border-inline-start",
  "border-inline-start-color",
]);
const COLOR_LITERAL =
  /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(/i;
/** Variables a border reads that are no colour, or the neutral border colour. */
const NOT_A_COLOR = /^--(?:ui-border|border-width|text-|spacing)|radius/;
const VARIABLE = /var\(\s*(--[\w-]+)/g;
const PRIMARY = "primary";

type Node = DefaultTreeAdapterTypes.Node;

/** The fields of a sketch, or of a custom page that is one, that draw it. */
const sketchFieldsSchema = z.object({
  html: z.string(),
  css: z.string().optional(),
  states: z.record(z.string(), z.string()).optional(),
});

type SketchFields = z.infer<typeof sketchFieldsSchema>;

function isText(value: Json | undefined): value is string {
  return typeof value === "string";
}

function excerpt(text: string, index: number, length: number): string {
  const start = Math.max(0, index - EXCERPT_MARGIN);
  const end = Math.min(text.length, index + length + EXCERPT_MARGIN);
  return `${start > 0 ? "…" : ""}${text.slice(start, end).trim()}${end < text.length ? "…" : ""}`;
}

function separatorWarning(text: string, at: string): string[] {
  const match = JOINED_WORDS.exec(text);
  if (match === null) return [];
  const separator = SEPARATOR.exec(match[0])?.[0] ?? "";
  return [
    `${at}: "${excerpt(text, match.index, match[0].length)}" joins words with "${separator}": write it as a phrase ("Paid by card") or give each value its own field, column or badge`,
  ];
}

/** Each string of `value` a reader sees, with its pointer under `at`. */
function copyOf(value: Json, at: string): { text: string; at: string }[] {
  if (isText(value)) {
    return NOT_COPY_TEXT.test(value) ? [] : [{ text: value, at }];
  }
  if (Array.isArray(value)) {
    return value.flatMap((item, index) => copyOf(item, `${at}/${index}`));
  }
  if (!isJsonObject(value)) return [];
  return Object.entries(value).flatMap(([key, item]) =>
    NOT_COPY.has(key) ? [] : copyOf(item, `${at}${jsonPointer([key])}`),
  );
}

/** The text a reader sees of a sketch's markup, whitespace folded, then each attribute read as text. */
function markupCopy(markup: string): string[] {
  let body = "";
  const attributes: string[] = [];
  const pending: Node[] = [...parseFragment(markup).childNodes].reverse();
  for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
    if (defaultTreeAdapter.isTextNode(node)) {
      body += node.value;
    } else if (
      defaultTreeAdapter.isElementNode(node) &&
      !UNREAD_ELEMENTS.has(node.tagName)
    ) {
      for (const { name, value } of node.attrs) {
        if (COPY_ATTRIBUTES.has(name)) attributes.push(value);
      }
      pending.push(...[...node.childNodes].reverse());
    }
  }
  return [body.replace(/\s+/g, " "), ...attributes];
}

function significant(tokens: readonly CSSToken[], from: number): number {
  let at = from;
  while (at < tokens.length && isTokenWhiteSpaceOrComment(tokens[at])) {
    at += 1;
  }
  return at;
}

/** Where the declaration whose value starts at `from` ends: its `;`, its rule's `}`, or a `{` when it was a selector. */
function declarationEnd(tokens: readonly CSSToken[], from: number): number {
  let at = from;
  while (
    at < tokens.length &&
    !isTokenSemicolon(tokens[at]) &&
    !isTokenCloseCurly(tokens[at]) &&
    !isTokenOpenCurly(tokens[at])
  ) {
    at += 1;
  }
  return at;
}

function isColored(value: string): boolean {
  return (
    COLOR_LITERAL.test(value) ||
    [...value.matchAll(VARIABLE)].some(
      ([, name]) => name !== undefined && !NOT_A_COLOR.test(name),
    )
  );
}

/** Each left border declaration of `text` that draws a colour other than the neutral border, as `property: value`. */
function coloredLeftBorders({ kind, css }: CssText): string[] {
  if (kind === "value") return [];
  const tokens = tokenize({ css });
  const found: string[] = [];
  let depth = kind === "declarations" ? 1 : 0;
  let startsDeclaration = kind === "declarations";
  for (let at = 0; at < tokens.length; at += 1) {
    const token = tokens[at];
    if (isTokenWhiteSpaceOrComment(token)) continue;
    const opensDeclaration = startsDeclaration;
    startsDeclaration = false;
    if (isTokenOpenCurly(token)) {
      depth += 1;
      startsDeclaration = true;
    } else if (isTokenCloseCurly(token) || isTokenSemicolon(token)) {
      if (isTokenCloseCurly(token)) depth -= 1;
      startsDeclaration = depth > 0;
    } else if (
      opensDeclaration &&
      depth > 0 &&
      isTokenIdent(token) &&
      LEFT_BORDERS.has(token[4].value.toLowerCase())
    ) {
      const colon = significant(tokens, at + 1);
      if (!isTokenColon(tokens[colon])) continue;
      const end = declarationEnd(tokens, colon + 1);
      if (isTokenOpenCurly(tokens[end])) continue;
      const value = tokens
        .slice(colon + 1, end)
        .map((part) => part[1])
        .join("")
        .trim();
      if (isColored(value)) found.push(`${token[4].value}: ${value}`);
      at = end - 1;
    }
  }
  return found;
}

function sketchWarnings(sketch: SketchFields, at: string): string[] {
  const markups = [
    { markup: sketch.html, at: `${at}/html` },
    ...Object.entries(sketch.states ?? {}).map(([name, markup]) => ({
      markup,
      at: `${at}/states${jsonPointer([name])}`,
    })),
  ];
  const sheets = [
    ...(sketch.css === undefined
      ? []
      : [
          {
            css: [{ kind: "sheet" as const, css: sketch.css }],
            at: `${at}/css`,
          },
        ]),
    ...markups.map(({ markup, at: field }) => ({
      css: markupCss(markup),
      at: field,
    })),
  ];
  return [
    ...markups.flatMap(({ markup, at: field }) =>
      markupCopy(markup).flatMap((text) => separatorWarning(text, field)),
    ),
    ...(SPARKLES.test(
      [
        sketch.html,
        sketch.css ?? "",
        ...Object.values(sketch.states ?? {}),
      ].join("\n"),
    )
      ? [
          `${at}: the sketch draws a sparkles icon: use an icon that names what the part does, or none`,
        ]
      : []),
    ...sheets.flatMap(({ css, at: field }) =>
      css
        .flatMap(coloredLeftBorders)
        .map(
          (declaration) =>
            `${field}: "${declaration}" draws a coloured left border: drop it and show the state with a badge, or use var(--ui-border) for a plain divider`,
        ),
    ),
  ];
}

function sketchOf(fields: unknown): SketchFields | undefined {
  return sketchFieldsSchema.safeParse(fields).data;
}

function nodeWarnings(node: MockupNode, at: string): string[] {
  const options = node.options ?? {};
  const sketch = node.type === SKETCH_TYPE ? sketchOf(options) : undefined;
  const own = [
    ...copyOf(options, `${at}/options`).flatMap(({ text, at: field }) =>
      separatorWarning(text, field),
    ),
    ...(sketch === undefined ? [] : sketchWarnings(sketch, `${at}/options`)),
  ];
  const sparkles =
    node.type === COMPOSITION_TYPE && SPARKLES.test(JSON.stringify(options))
      ? [
          `${at}: the composition shows a sparkles icon: use an icon that names what the part does, or none`,
        ]
      : [];
  return [
    ...own,
    ...sparkles,
    ...(node.children ?? []).flatMap((child, index) =>
      nodeWarnings(child, `${at}/children/${index}`),
    ),
  ];
}

function primaryButtonWarnings(page: MockupSpecPage, at: string): string[] {
  const filled = (page.headerActions ?? []).flatMap((action, index) =>
    action.color === PRIMARY &&
    (action.variant ?? ButtonVariant.solid) === ButtonVariant.solid
      ? [`${at}/headerActions/${index}`]
      : [],
  );
  if (filled.length < 2) return [];
  return [
    `${filled.join(", ")}: ${filled.length} filled primary buttons on one page: keep one, the page's main action, and give the others "variant": "outline" or leave out their "color"`,
  ];
}

/**
 * What a spec page writes against the UI rules a program can tell, each
 * line naming its JSON pointer under `at` and the fix: words joined by a
 * separator character, a sparkles icon in a custom part, a coloured left
 * border in a sketch, more than one filled primary header button. These are
 * warnings: they never fail a verification.
 */
export function uiRuleWarnings(page: MockupSpecPage, at: string): string[] {
  const head = [
    { text: page.title, at: `${at}/title` },
    { text: page.description, at: `${at}/description` },
    ...(page.headerActions ?? []).flatMap(({ label, confirm }, index) => {
      const button = `${at}/headerActions/${index}`;
      return [
        { text: label, at: `${button}/label` },
        ...Object.entries(confirm ?? {}).flatMap(([key, text]) =>
          isText(text) && key !== "icon"
            ? [{ text, at: `${button}/confirm/${key}` }]
            : [],
        ),
      ];
    }),
  ].flatMap(({ text, at: field }) =>
    text === undefined ? [] : separatorWarning(text, field),
  );
  const custom = page.custom === true ? sketchOf(page) : undefined;
  return [
    ...head,
    ...primaryButtonWarnings(page, at),
    ...(custom === undefined ? [] : sketchWarnings(custom, at)),
    ...page.tree.flatMap((node, index) =>
      nodeWarnings(node, `${at}/tree/${index}`),
    ),
  ];
}
