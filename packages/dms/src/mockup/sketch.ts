import { compositionNameSchema } from "@antelopejs/interface-dms/base/composition-definition";
import { z } from "zod";
import type { JsonObject, MockupIssue, MockupNode } from "./model";
import { zodIssues } from "./model";
import { cssRefusals } from "./sketch-css";
import { checkMarkup, type PageLink, staysInStyle } from "./sketch-html";
import {
  SKETCH_MAX_CAPTION,
  SKETCH_MAX_HEIGHT,
  SKETCH_MAX_SOURCE,
  SKETCH_MIN_HEIGHT,
  SKETCH_STATE_PATTERN,
} from "./sketch-limits";
import { TextMemo } from "./text-memo";
import { userText } from "./warning-text";

/** The node type of a sketch: static HTML and CSS of a part the DMS lacks. */
export const SKETCH_TYPE = "sketch";

export const SKETCH_DEFAULT_HEIGHT = 320;
/** How tall a custom page's sketch is drawn when it sets no `height`. */
export const SKETCH_PAGE_DEFAULT_HEIGHT = 800;
export {
  SKETCH_MAX_CAPTION,
  SKETCH_MAX_HEIGHT,
  SKETCH_MAX_SOURCE,
  SKETCH_MIN_HEIGHT,
};

/** The name a state may not take: the sketch's own `html` is its default state. */
export const SKETCH_DEFAULT_STATE = "default";

const stateNameSchema = z
  .string()
  .regex(
    SKETCH_STATE_PATTERN,
    "a state's name is a lowercase letter, then lowercase letters, digits and -, such as empty or error",
  )
  .refine((name) => name !== SKETCH_DEFAULT_STATE, {
    message: `"${SKETCH_DEFAULT_STATE}" is the sketch's own html: name the state otherwise`,
  });

/** The fields of a sketch: its markup, style sheet, height and named states, which a custom page holds too. */
const sketchFieldsSchema = z.object({
  html: z.string().max(SKETCH_MAX_SOURCE),
  css: z.string().max(SKETCH_MAX_SOURCE).optional(),
  height: z
    .number()
    .int()
    .min(SKETCH_MIN_HEIGHT)
    .max(SKETCH_MAX_HEIGHT)
    .optional(),
  states: z
    .record(stateNameSchema, z.string().max(SKETCH_MAX_SOURCE))
    .optional(),
});

const FINGERPRINT = /^[0-9a-f]{64}$/;

/**
 * The reusable component a sketch became: the named composition, and the
 * fingerprint of what the sketch drew then, which a later edit no longer
 * matches.
 */
export const sketchComponentSchema = z.strictObject({
  name: compositionNameSchema,
  sketch: z.string().regex(FINGERPRINT, "a SHA-256 digest in hex"),
});

const sketchOptionsSchema = sketchFieldsSchema
  .extend({
    caption: z.string().max(SKETCH_MAX_CAPTION).optional(),
    component: sketchComponentSchema.optional(),
  })
  .strict();

/** How a check reads a sketch's links. */
export interface SketchCheckOptions {
  /**
   * The URL an `<a href="page:<id>">` goes to, or undefined when `id` is no
   * page id, which refuses the sketch. The link is drawn with that URL and
   * `target="_top"`. Without it, an `<a>` links only to an `#anchor`.
   */
  pageLink?: PageLink;
}

/**
 * Where a mockup sketch's `page:<id>` links go: the URL of the link written
 * at the spec pointer `pointer`, or undefined when `id` is no page id.
 */
export type SketchLinks = (id: string, pointer: string) => string | undefined;

/** A sketch's source: the markup of its body and its style sheet. */
export interface SketchSource {
  html: string;
  css?: string;
}

/** One thing a sketch holds that it may not, and the field that holds it. */
export interface SketchRefusal {
  field: "html" | "css";
  what: string;
}

/**
 * A checked sketch: the sketch to draw, its markup written back from the tree
 * the check read, or what it holds that it may not.
 */
export type SketchCheck =
  | { ok: true; sketch: SketchSource }
  | { ok: false; refusals: SketchRefusal[] };

const UNREADABLE = "markup or CSS too large for the parser to read";

/** A sketch's source as a caller of the published subpath may hand it: checked to be strings before anything reads it. */
const SketchSourceSchema = z.object({
  html: z.string(),
  css: z.string().optional(),
});

/**
 * What `read` answers, or `unreadable` when it runs out of room: a string too
 * long for the engine or a stack too deep throws a `RangeError`, which a check
 * turns into a refusal rather than an exception. Any other error is a bug and
 * is thrown.
 */
function readable<T>(read: () => T, unreadable: T): T {
  try {
    return read();
  } catch (error) {
    if (error instanceof RangeError) return unreadable;
    throw error;
  }
}

/**
 * Checks a sketch the way the viewer's frame will read it. `html` is parsed
 * with an HTML parser as the frame's body, and every element and attribute of
 * the tree must be on the sketch allowlist; a URL may only be an `#anchor` or
 * a `data:image/` URL. The CSS of `css`, of `<style>` elements and of `style`
 * and SVG attributes is read with its escapes decoded. A sketch that passes is
 * answered with its markup written back from the parsed tree, which is what
 * the frame must draw. This module needs only `zod`, `parse5`, `@csstools/css-tokenizer` and the
 * zod-only `@antelopejs/interface-dms/base/composition-definition`, so a process
 * without the AntelopeJS runtime can require it as `@antelopejs/dms/sketch`.
 * `html` and `css` each hold at most {@link SKETCH_MAX_SOURCE} characters, and
 * a field that is not a string, from a caller that skipped the types, is
 * refused rather than read.
 *
 * Draw only `checked.sketch`, never the source the check was given: the
 * viewer's `buildSketchDocument` draws the markup it is handed as is, so the
 * check holds only for the markup it answered.
 */
export function checkSketch(
  source: SketchSource,
  options: SketchCheckOptions = {},
): SketchCheck {
  const read = SketchSourceSchema.safeParse(source);
  if (!read.success) {
    const field = read.error.issues[0]?.path[0] === "css" ? "css" : "html";
    return {
      ok: false,
      refusals: [{ field, what: "a field that is not a string" }],
    };
  }
  const sketch = read.data;
  const oversized = (["html", "css"] as const).flatMap((field) =>
    (sketch[field]?.length ?? 0) > SKETCH_MAX_SOURCE
      ? [{ field, what: `more than ${SKETCH_MAX_SOURCE} characters` }]
      : [],
  );
  if (oversized.length > 0) return { ok: false, refusals: oversized };
  const markup = readable(() => checkMarkup(sketch.html, options.pageLink), {
    refusals: [UNREADABLE],
    body: "",
  });
  const { css } = sketch;
  const cssFound =
    css === undefined
      ? []
      : readable(
          () => [
            ...(staysInStyle(css)
              ? []
              : ["markup such as </style> that ends the style element"]),
            ...cssRefusals(css),
          ],
          [UNREADABLE],
        );
  const refusals: SketchRefusal[] = [
    ...markup.refusals.map((what) => ({ field: "html" as const, what })),
    ...cssFound.map((what) => ({ field: "css" as const, what })),
  ];
  if (refusals.length > 0) return { ok: false, refusals };
  return {
    ok: true,
    sketch:
      sketch.css === undefined
        ? { html: markup.body }
        : { html: markup.body, css: sketch.css },
  };
}

/**
 * What a sketch holds that it may not, as {@link checkSketch} finds it: empty
 * when it may be drawn. An empty list does not make the source safe to draw:
 * draw the sketch {@link checkSketch} answers.
 */
export function sketchRefusals(sketch: SketchSource): string[] {
  const checked = checkSketch(sketch);
  return checked.ok ? [] : checked.refusals.map(({ what }) => what);
}

/** `sketch` where `node` sat: its id, slot and span, which its layout path and its parent read. */
function placed(node: MockupNode, sketch: MockupNode): MockupNode {
  const result: MockupNode = { ...sketch };
  if (node.id !== undefined) result.id = node.id;
  if (node.slot !== undefined) result.slot = node.slot;
  if (node.colSpan !== undefined) result.colSpan = node.colSpan;
  return result;
}

/**
 * Called with each sketch the check answered, and the spec pointers of its
 * markup and of its style sheet. `sheet` is the style sheet a named state is
 * drawn with, which is read once, with the default markup.
 */
export type SketchDrawn = (
  sketch: SketchSource,
  htmlAt: string,
  cssAt: string,
  sheet?: string,
) => void;

/** What compiling a sketch reports to: its issues, where its `page:<id>` links go, and who reads what it draws. */
export interface SketchScope {
  issues: MockupIssue[];
  links: SketchLinks;
  drawn: SketchDrawn;
}

/** A check of a sketch's source, with each page link it asked for and the URL it was answered. */
interface KeptCheck {
  check: SketchCheck;
  links: readonly (readonly [string, string | undefined])[];
}

/** The checks of the sketches recent compiles read: a compile checks again only a sketch whose source or links changed. */
const checks = new TextMemo<KeptCheck>();

interface SketchSite extends SketchScope {
  at: string;
  /** The style sheet of the sketch a named state belongs to. */
  sheet?: string;
}

/**
 * The sketch to draw for `source`, whose markup is the field at `htmlAt`, or
 * an empty one when the check refuses it, each refusal reported at its field.
 */
function drawnAt(
  source: SketchSource,
  htmlAt: string,
  site: SketchSite,
  noun = "sketch",
): SketchSource {
  const { html, css } = source;
  const pageLink = (id: string) => site.links(id, htmlAt);
  const { check: checked } = checks.read(
    [html, css],
    () => {
      const links: [string, string | undefined][] = [];
      const check = checkSketch(css === undefined ? { html } : { html, css }, {
        pageLink: (id) => {
          const url = pageLink(id);
          links.push([id, url]);
          return url;
        },
      });
      return { check, links };
    },
    ({ links }) => links.every(([id, url]) => pageLink(id) === url),
  );
  if (checked.ok) {
    site.drawn(checked.sketch, htmlAt, `${site.at}/css`, site.sheet);
    return checked.sketch;
  }
  for (const { field, what } of checked.refusals) {
    site.issues.push({
      path: field === "html" ? htmlAt : `${site.at}/css`,
      message: `a ${noun} is static HTML and CSS, so it may not hold ${what}`,
      ...userText(
        `${noun.charAt(0).toUpperCase()}${noun.slice(1)} holds forbidden markup`,
        "Keep it to static HTML and CSS",
      ),
    });
  }
  return { html: "" };
}

/**
 * The sketch the viewer draws for `source`, a sketch the spec holds at
 * `pointer` and `noun` names: markup or CSS the sketch check refuses is listed
 * at its field of `scope.issues` and the sketch emitted empty, so none of it
 * reaches the frame.
 */
export function drawSketch(
  source: SketchSource,
  pointer: string,
  noun: string,
  scope: SketchScope,
): SketchSource {
  return drawnAt(source, `${pointer}/html`, { ...scope, at: pointer }, noun);
}

/**
 * The options the viewer draws a sketch with, from its written fields at
 * `site.at`: its markup and each named state checked as the frame reads them,
 * the style sheet once, with the markup, and the page links rewritten. A
 * refused markup or state is emitted empty, so none of it reaches the frame.
 */
function compileSketchFields(
  fields: z.infer<typeof sketchOptionsSchema>,
  site: SketchSite,
): JsonObject {
  const { html, css, height, caption, states } = fields;
  const drawn = drawnAt(
    css === undefined ? { html } : { html, css },
    `${site.at}/html`,
    site,
  );
  const options: JsonObject = {
    html: drawn.html,
    height: height ?? SKETCH_DEFAULT_HEIGHT,
  };
  if (drawn.css !== undefined) options.css = drawn.css;
  if (caption !== undefined) options.caption = caption;
  if (states !== undefined) {
    const stateSite = css === undefined ? site : { ...site, sheet: css };
    options.states = Object.fromEntries(
      Object.entries(states).map(([name, markup]) => [
        name,
        drawnAt({ html: markup }, `${site.at}/states/${name}`, stateSite).html,
      ]),
    );
  }
  return options;
}

/**
 * The sketch a custom page is drawn as, from its sketch fields, written on
 * the page at `at`: the page's whole tree, which no spec node holds.
 */
export function compileSketchPage(
  fields: JsonObject,
  at: string,
  scope: SketchScope,
): MockupNode {
  const parsed = sketchFieldsSchema.strict().safeParse(fields);
  if (!parsed.success) {
    scope.issues.push(...zodIssues(at, parsed.error, fields));
    return { type: SKETCH_TYPE, options: { html: "" } };
  }
  const options = compileSketchFields(
    {
      ...parsed.data,
      height: parsed.data.height ?? SKETCH_PAGE_DEFAULT_HEIGHT,
    },
    { ...scope, at },
  );
  return { type: SKETCH_TYPE, options };
}

/**
 * The sketch the viewer draws for `node`, with its issues. A sketch holding
 * forbidden markup is refused: it is emitted empty, so none of it reaches the
 * frame.
 */
export function compileSketch(
  node: MockupNode,
  pointer: string,
  scope: SketchScope,
): MockupNode {
  if (node.children?.length) {
    scope.issues.push({
      path: `${pointer}/children`,
      message: "a sketch has no children",
      ...userText("A sketch has children", "Remove them: a sketch draws alone"),
    });
  }
  const at = `${pointer}/options`;
  const written = node.options ?? {};
  const parsed = sketchOptionsSchema.safeParse(written);
  if (!parsed.success) {
    scope.issues.push(...zodIssues(at, parsed.error, written));
    return placed(node, { type: SKETCH_TYPE, options: { html: "" } });
  }
  const options = compileSketchFields(parsed.data, { ...scope, at });
  return placed(node, { type: SKETCH_TYPE, options });
}
