import {
  type DefaultTreeAdapterTypes,
  defaultTreeAdapter,
  parse,
} from "parse5";

type Node = DefaultTreeAdapterTypes.Node;
type Element = DefaultTreeAdapterTypes.Element;

const LINE_BREAK = "\n";
const PARAGRAPH_BREAK = "\n\n";
const SPACE = " ";

/** Elements that hold nothing a reader of plain text is shown. */
const UNREAD_ELEMENTS = new Set([
  "head",
  "img",
  "noscript",
  "picture",
  "script",
  "style",
  "svg",
  "template",
  "title",
]);

/** Elements whose text stands on lines of its own. */
const BLOCK_ELEMENTS = new Set([
  "address",
  "article",
  "aside",
  "blockquote",
  "dd",
  "div",
  "dl",
  "dt",
  "footer",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hr",
  "li",
  "main",
  "ol",
  "p",
  "pre",
  "section",
  "table",
  "td",
  "th",
  "tr",
  "ul",
]);

const HIDDEN_STYLE = /(?:^|;)\s*display\s*:\s*none/i;
const WEB_LINK = /^https?:\/\//i;
const WHITESPACE_RUN = /\s+/g;
const BLANK_LINES = /\n{3,}/g;

function attributeOf(element: Element, name: string): string {
  return element.attrs.find((entry) => entry.name === name)?.value ?? "";
}

function isRead(element: Element): boolean {
  return (
    !UNREAD_ELEMENTS.has(element.tagName) &&
    !HIDDEN_STYLE.test(attributeOf(element, "style"))
  );
}

/**
 * What a link adds after its label: its address, which plain text cannot hide
 * behind the label. Nothing for a link whose label is already its address.
 */
function linkAddress(element: Element, label: string): string {
  const address = attributeOf(element, "href").trim();
  if (element.tagName !== "a" || !WEB_LINK.test(address)) return "";
  const shown = label.trim();
  if (shown === address) return "";
  return shown === "" ? address : `: ${address}`;
}

function asBlock(element: Element, text: string): string {
  return BLOCK_ELEMENTS.has(element.tagName)
    ? `${PARAGRAPH_BREAK}${text}${PARAGRAPH_BREAK}`
    : text;
}

function readNode(node: Node): string {
  if (defaultTreeAdapter.isTextNode(node)) {
    return node.value.replaceAll(WHITESPACE_RUN, SPACE);
  }
  if (!defaultTreeAdapter.isElementNode(node) || !isRead(node)) return "";
  if (node.tagName === "br") return LINE_BREAK;
  const inner = node.childNodes.map((child) => readNode(child)).join("");
  return asBlock(node, `${inner}${linkAddress(node, inner)}`);
}

/**
 * The plain-text reading of an HTML email, sent beside it as the message's
 * `text/plain` part: what a client that shows no HTML displays. Each block of
 * the HTML is a paragraph, a link keeps its address after its label, and what
 * the HTML hides (its head, styles, images, a hidden preview line) is left
 * out.
 */
export function emailPlainText(html: string): string {
  return parse(html)
    .childNodes.map((node) => readNode(node))
    .join("")
    .split(LINE_BREAK)
    .map((line) => line.trim())
    .join(LINE_BREAK)
    .replaceAll(BLANK_LINES, PARAGRAPH_BREAK)
    .trim();
}
