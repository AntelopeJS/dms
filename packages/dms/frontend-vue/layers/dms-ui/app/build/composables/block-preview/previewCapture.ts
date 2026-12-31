import { BLOCK_ATTRIBUTES } from "../blocks/blockDataState";
import {
  fontFaceRules,
  inlineImages,
  loadedFontCss,
} from "./previewCaptureAssets";
import {
  nextTask,
  rasterize,
  type CapturePause,
  type Rasterizer,
} from "./previewRaster";

/** How long the page has to stop loading before the capture gives up. */
const SETTLE_TIMEOUT_MS = 20_000;

/** How long the frame has to keep its markup and its height before it is drawn. */
const QUIET_MS = 300;

/** How long the capture waits for an animation frame a hidden document never runs. */
const FRAME_FALLBACK_MS = 100;

/** How long the capture waits before it asks again whether the blocks have loaded. */
const POLL_MS = 100;

/** The properties of `<body>` the frame inherits from it, which the capture puts on the element it draws the frame in, but for its line height ({@link bodyLineHeight}). */
const BODY_PROPERTIES = [
  "font-family",
  "color",
  "background-color",
  "font-size",
] as const;

/** The font size, in pixels, of the element that tells whether `<body>`'s line height follows the font size. */
const PROBE_FONT_SIZE_PX = 100;

/** The attribute names of HTML an SVG image can hold: XML refuses a prefix nothing declares, and most signs. */
const XML_NAME = /^[a-z_][\w.-]*$/i;

const XHTML = "http://www.w3.org/1999/xhtml";
const SVG = "http://www.w3.org/2000/svg";

const LOADING_BLOCK = `[${BLOCK_ATTRIBUTES.state}="loading"]`;

/** What an element says of itself while it draws a skeleton, a chart Apex has not drawn yet, or a block whose file is still loading. */
const BUSY = '[aria-busy="true"]';

/** The wrapper of each block of a page, which the preview draws whether the block has mounted or not. */
const PAGE_BLOCK = "[data-dms-preview-block]";

/** What a block shows while it loads what it draws. */
const SKELETON = ".animate-pulse";

/** How long the page may have no block drawn, or one still a skeleton, before it is taken for one that draws nothing. */
const UNDRAWN_GRACE_MS = 400;

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    const fallback = setTimeout(resolve, FRAME_FALLBACK_MS);
    requestAnimationFrame(() => {
      clearTimeout(fallback);
      resolve();
    });
  });
}

/**
 * Resolves once the fonts have loaded, no data block is still loading its
 * first answer, no element of `frame` says it is busy, two frames have been
 * drawn, and `frame` has kept its markup and its height for {@link QUIET_MS},
 * which is what a chart animating or a count-up delays. A frame that never
 * stays still, or keeps an element busy, is drawn as it is at
 * {@link SETTLE_TIMEOUT_MS}; it rejects when blocks are still loading then,
 * and when `signal` aborts, which ends its polling.
 * It is the point where the page is final: the capture draws the frame once
 * it resolves, and a frame of the Overview shows its live drawing from then
 * on, so the image and the drawing that replaces it are the same.
 */
export async function whenSettled(
  frame: HTMLElement,
  signal?: AbortSignal,
): Promise<void> {
  const deadline = Date.now() + SETTLE_TIMEOUT_MS;
  let changedAt = Date.now();
  let height = frame.getBoundingClientRect().height;
  const observer = new MutationObserver(() => {
    changedAt = Date.now();
  });
  observer.observe(frame, {
    childList: true,
    subtree: true,
    attributes: true,
    characterData: true,
  });
  try {
    do {
      signal?.throwIfAborted();
      await document.fonts.ready;
      await nextFrame();
      await nextFrame();
      signal?.throwIfAborted();
      const next = frame.getBoundingClientRect().height;
      if (next !== height) {
        height = next;
        changedAt = Date.now();
      }
      const isLoading =
        document.fonts.status === "loading" ||
        document.querySelector(LOADING_BLOCK) !== null ||
        frame.querySelector(BUSY) !== null;
      if (!isLoading && Date.now() - changedAt >= QUIET_MS) return;
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    } while (Date.now() < deadline);
  } finally {
    observer.disconnect();
  }
  if (document.querySelector(LOADING_BLOCK) === null) return;
  throw new Error("The page is still loading");
}

/** Whether the page has no block yet, one that has drawn nothing (its component is still loading), or a skeleton. */
function hasUndrawnBlocks(): boolean {
  const blocks = [...document.querySelectorAll(PAGE_BLOCK)];
  return (
    blocks.length === 0 ||
    blocks.some((block) => block.getBoundingClientRect().height === 0) ||
    document.querySelector(SKELETON) !== null
  );
}

/** Resolves when a block's state or the frame's markup changes, or after {@link POLL_MS}, whichever comes first. */
function whenBlocksChange(frame: HTMLElement): Promise<void> {
  return new Promise((resolve) => {
    const observer = new MutationObserver(done);
    const timer = setTimeout(done, POLL_MS);
    function done(): void {
      clearTimeout(timer);
      observer.disconnect();
      resolve();
    }
    observer.observe(frame, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [BLOCK_ATTRIBUTES.state],
    });
  });
}

/**
 * Resolves as soon as the fonts have loaded, no data block is still loading
 * its first answer, and every block of the page has drawn something and no
 * skeleton shows (for {@link UNDRAWN_GRACE_MS} at most, since a page may draw
 * no block), one frame later: the preview tells its parent a render is drawn
 * then, so the live frame replaces the page's image without waiting for what
 * {@link whenSettled} waits for. It does not wait for the frame to keep
 * its markup and height, since a count-up or a chart animating restarts that
 * wait and keeps the page from being seen while it is ready to be. It rejects
 * when blocks are still loading at {@link SETTLE_TIMEOUT_MS}, and when
 * `signal` aborts, which ends its polling.
 */
export async function whenDrawn(
  frame: HTMLElement,
  signal?: AbortSignal,
): Promise<void> {
  const startedAt = Date.now();
  const deadline = startedAt + SETTLE_TIMEOUT_MS;
  for (;;) {
    signal?.throwIfAborted();
    await document.fonts.ready;
    await nextFrame();
    signal?.throwIfAborted();
    const isLoading =
      document.fonts.status === "loading" ||
      document.querySelector(LOADING_BLOCK) !== null;
    const isUndrawn =
      Date.now() - startedAt < UNDRAWN_GRACE_MS && hasUndrawnBlocks();
    if (!isLoading && !isUndrawn) return;
    if (Date.now() >= deadline) throw new Error("The page is still loading");
    await whenBlocksChange(frame);
  }
}

function escapeXml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
}

function escapeAttribute(text: string): string {
  return escapeXml(text).replaceAll('"', "&quot;");
}

/** The style sheets of the document, which the frame is styled by. */
function styleSheets(): CSSStyleSheet[] {
  return [...document.styleSheets, ...document.adoptedStyleSheets];
}

/** The text of every rule of the style sheets but the `@font-face` ones, which {@link loadedFontCss} writes again with their files inside. */
function rulesText(): string {
  const text: string[] = [];
  for (const sheet of styleSheets()) {
    try {
      for (const rule of sheet.cssRules) {
        if (!(rule instanceof CSSFontFaceRule)) text.push(rule.cssText);
      }
    } catch {
      continue;
    }
  }
  return text.join("\n");
}

/**
 * The line height `<body>` gives the frame. `getComputedStyle` answers with the
 * pixels a unitless line height came to for `<body>` itself, which each
 * element of another font size would then inherit as a fixed height, taller
 * than the live page's. An element of a larger font size tells which it is:
 * its line height is the number times its size when `<body>` declares a
 * number, and `<body>`'s own height when it declares a length.
 */
function bodyLineHeight(): string {
  const body = getComputedStyle(document.body).lineHeight;
  const probe = document.createElement("span");
  probe.style.fontSize = `${PROBE_FONT_SIZE_PX}px`;
  document.body.append(probe);
  const probed = Number.parseFloat(getComputedStyle(probe).lineHeight);
  probe.remove();
  return Number.isFinite(probed) && probed !== Number.parseFloat(body)
    ? String(probed / PROBE_FONT_SIZE_PX)
    : body;
}

/** What `<html>` and `<body>` give the frame, as the declarations of the element it is drawn in: the custom properties the theme sets on `<html>`, and the text and background of `<body>`. */
function inheritedDeclarations(): string {
  const root = getComputedStyle(document.documentElement);
  const declarations: string[] = [];
  for (const name of root) {
    if (name.startsWith("--")) {
      declarations.push(`${name}:${root.getPropertyValue(name)}`);
    }
  }
  const body = getComputedStyle(document.body);
  for (const name of BODY_PROPERTIES) {
    declarations.push(`${name}:${body.getPropertyValue(name)}`);
  }
  declarations.push(`line-height:${bodyLineHeight()}`);
  return declarations.join(";");
}

/** Replaces each canvas of `clone` with an image of what `frame` has drawn on its own. */
export function replaceCanvases(frame: Element, clone: Element): void {
  const copies = clone.querySelectorAll("canvas");
  frame.querySelectorAll("canvas").forEach((canvas, index) => {
    const copy = copies[index];
    if (!copy) return;
    try {
      const image = document.createElement("img");
      image.src = canvas.toDataURL();
      image.setAttribute("style", canvas.getAttribute("style") ?? "");
      image.width = canvas.width;
      image.height = canvas.height;
      copy.replaceWith(image);
    } catch {
      copy.remove();
    }
  });
}

function isElement(node: Node): node is Element {
  return node.nodeType === Node.ELEMENT_NODE;
}

/** The document `iframe` shows: the one its `srcdoc` holds, which a sandboxed frame keeps from the page, else the one it loaded when the page may read it. */
function documentOf(iframe: HTMLIFrameElement): Document | undefined {
  const source = iframe.getAttribute("srcdoc");
  if (source !== null) {
    return new DOMParser().parseFromString(source, "text/html");
  }
  return iframe.contentDocument ?? undefined;
}

/**
 * The document `iframe` shows, drawn the size of its box as an SVG image of its
 * own, so its style sheets stay its own, as a data URL. Undefined for an
 * iframe with no document the page can read, no size, or fully transparent,
 * as the twin a sketch keeps only to measure its markup is.
 */
async function frameImage(
  iframe: HTMLIFrameElement,
): Promise<string | undefined> {
  const shown = documentOf(iframe);
  const { width, height } = iframe.getBoundingClientRect();
  if (
    !shown ||
    width === 0 ||
    height === 0 ||
    getComputedStyle(iframe).opacity === "0"
  ) {
    return undefined;
  }
  const root = await standaloneClone(shown.documentElement);
  for (const unread of root.querySelectorAll("base, meta")) unread.remove();
  root.setAttribute(
    "style",
    `${root.getAttribute("style") ?? ""};min-height:${Math.ceil(height)}px`,
  );
  const markup = new XMLSerializer().serializeToString(root);
  const svg = `<svg xmlns="${SVG}" width="${Math.ceil(width)}" height="${Math.ceil(height)}"><foreignObject width="100%" height="100%">${markup}</foreignObject></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Replaces each iframe of `clone`, which an SVG image never draws, with an
 * image of its document ({@link frameImage}) of its size and look, or, when
 * there is none, with a box of its size and look.
 */
async function replaceFrames(frame: Element, clone: Element): Promise<void> {
  const copies = clone.querySelectorAll("iframe");
  await Promise.all(
    [...frame.querySelectorAll("iframe")].map(async (iframe, index) => {
      const copy = copies[index];
      if (!copy) return;
      const image = await frameImage(iframe);
      const replacement = document.createElement(image ? "img" : "div");
      replacement.className = iframe.className;
      replacement.setAttribute("style", iframe.getAttribute("style") ?? "");
      if (image) {
        replacement.setAttribute("src", image);
        replacement.setAttribute("alt", "");
      }
      copy.replaceWith(replacement);
    }),
  );
}

/** The ids of the elements the `<use>` of `root` point at, and those they point at in turn. */
function referencedIds(root: Element): Set<string> {
  const ids = new Set<string>();
  const pending = [root];
  while (pending.length > 0) {
    const scope = pending.pop();
    for (const use of scope?.querySelectorAll("use") ?? []) {
      const id = (
        use.getAttribute("href") ??
        use.getAttribute("xlink:href") ??
        ""
      ).slice(1);
      const target = id ? document.getElementById(id) : null;
      if (target && !ids.has(id)) {
        ids.add(id);
        pending.push(target);
      }
    }
  }
  return ids;
}

/** A hidden `<svg>` holding the elements the `<use>` of `clone` point at: icons are a sprite outside the frame, which the image would not reach. */
function spriteOf(clone: Element): SVGSVGElement {
  const sprite = document.createElementNS(SVG, "svg");
  sprite.setAttribute("style", "display:none");
  for (const id of referencedIds(clone)) {
    const target = document.getElementById(id);
    if (target) sprite.append(target.cloneNode(true));
  }
  return sprite;
}

/**
 * Drops each attribute of the HTML of `clone` whose name XML refuses, such as
 * the `data:collapsed` of a chart's legend: one of them, and the browser
 * decodes nothing of the image.
 */
function dropRefusedAttributes(clone: Element): void {
  for (const element of [clone, ...clone.querySelectorAll("*")]) {
    if (element.namespaceURI !== XHTML) continue;
    for (const name of element.getAttributeNames()) {
      if (!XML_NAME.test(name)) element.removeAttribute(name);
    }
  }
}

/** Writes what each textarea holds into its copy: a value set by script is in no markup. */
function writeTextareas(root: Element, clone: Element): void {
  const copies = clone.querySelectorAll("textarea");
  root.querySelectorAll("textarea").forEach((area, index) => {
    const copy = copies[index];
    if (copy) copy.textContent = area.value;
  });
}

/** `root`'s markup as the image draws it: the elements as they are now, their canvases as images, their iframes as images of their documents, their pictures inside, nothing that runs or loads. */
async function standaloneClone(root: Element): Promise<Element> {
  const clone = root.cloneNode(true);
  if (!isElement(clone)) throw new TypeError("The frame is not an element");
  writeTextareas(root, clone);
  for (const script of clone.querySelectorAll("script")) script.remove();
  dropRefusedAttributes(clone);
  replaceCanvases(root, clone);
  await replaceFrames(root, clone);
  await inlineImages(clone);
  return clone;
}

/** The SVG that draws `frame` in an element of its size, which carries what the document gives the frame. */
async function frameSvg(
  frame: HTMLElement,
  width: number,
  height: number,
  pause: CapturePause,
): Promise<string> {
  const [clone, fontCss] = await Promise.all([
    standaloneClone(frame),
    loadedFontCss(document.fonts, fontFaceRules(styleSheets())),
  ]);
  await pause();
  clone.prepend(spriteOf(clone));
  const markup = new XMLSerializer().serializeToString(clone);
  const declarations = `${inheritedDeclarations()};width:${width}px;height:${height}px;overflow:hidden`;
  const html = `<div xmlns="${XHTML}" class="${escapeAttribute(document.documentElement.className)}" style="${escapeAttribute(declarations)}"><style>${escapeXml(`${rulesText()}\n${fontCss}`)}</style>${markup}</div>`;
  const rootSize = getComputedStyle(document.documentElement).fontSize;
  return `<svg xmlns="${SVG}" width="${width}" height="${height}" style="font-size:${escapeAttribute(rootSize)}"><foreignObject width="100%" height="100%">${html}</foreignObject></svg>`;
}

/**
 * Draws `frame`, as it is on screen now, to an image: a Blob, WebP where the
 * browser encodes it, at half the frame's size. It waits first for the fonts
 * and for every data block to leave `loading`, then clones the frame with
 * the document's style rules, the theme's custom properties and what `<body>`
 * gives its text, the fonts and pictures it uses as data URLs and its icons
 * as an inline sprite, and has the browser draw that markup as an SVG
 * `<foreignObject>`. Capture libraries inline every computed style instead,
 * which takes seconds on a page of this size. A sketch's iframe is drawn as
 * an image of its document, the markup its `srcdoc` holds, which keeps its
 * own style sheets; an iframe whose document the page cannot read is drawn
 * as an empty box of its size. A picture or a style's `url()` that cannot be
 * read is left out. The preview answers a `capture` message with it. Each
 * step once the frame is still (the clone, the markup, each drawing) waits
 * on `pause` first, by default for the tasks waiting to run.
 */
export async function capturePreviewFrame(
  frame: HTMLElement,
  draw: Rasterizer = rasterize,
  pause: CapturePause = nextTask,
): Promise<Blob> {
  await whenSettled(frame);
  await pause();
  const rect = frame.getBoundingClientRect();
  const width = Math.ceil(rect.width);
  const height = Math.ceil(rect.height);
  if (width === 0 || height === 0) throw new Error("The frame has no size");
  const svg = await frameSvg(frame, width, height, pause);
  await pause();
  return draw(svg, width, height, pause);
}
