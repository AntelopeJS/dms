import { relative } from "node:path";
import { concreteOf, stepOf } from "./subjects.mjs";
import { either, measure, pixels, splitTopLevel } from "./values.mjs";
import { EMAIL_SHADOW_STEPS, HALO_STEPS } from "./vocabulary.mjs";

/**
 * @typedef {import("eslint").Rule.RuleContext} RuleContext
 * @typedef {import("./vocabulary.mjs").ShadowLayer} ShadowLayer
 */

const EMAIL_FOLDER = /^(?:e-?mails?|(?:e-?mail-|mail-)templates?)$/;
const DASHBOARD_FOLDER = /^(?:pages|components|layouts)$/;
const EMAIL_NAME =
  /^(?:e-?mails?|(?:e-?mail-|mail-)templates?)(?:-(?:renderer|render|layout|builder|html|preview|body|wrapper))?$/;
const VUE_EMAIL_IMPORT =
  /\b(?:from|import|require\s*\()\s*\(?\s*["'](?:@vue-email\/|vue-email["'/])/;
const VUE_EMAIL_TAG =
  /<(?:E(?:Html|Head|Body|Preview|Container|Section|Row|Column|Text|Heading|Button|Link|Img|Hr|Font|Tailwind|CodeBlock|CodeInline|Markdown)|e-(?:html|head|body|preview|container|section|row|column|text|heading|button|link|img|hr|font|tailwind|code-block|code-inline|markdown))(?=[\s/>])/;

/** @type {WeakMap<object, boolean>} */
const emailFiles = new WeakMap();

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>} Whether `value` is an object.
 */
function isRecord(value) {
  return typeof value === "object" && value !== null;
}

/**
 * @param {unknown} settings The shared settings of a lint run.
 * @returns {boolean | undefined} `settings.dms.email` when it is a boolean.
 */
function emailSetting(settings) {
  const dms = isRecord(settings) ? settings.dms : undefined;
  const email = isRecord(dms) ? dms.email : undefined;
  return email === true || email === false ? email : undefined;
}

/**
 * @param {string} path The path of a file relative to the working directory.
 * @returns {boolean} Whether a folder of `path` or the name of its file says e-mail: a folder `email`, `emails`, `e-mail`, `mail-template` or `email-template` (singular or plural), or a file whose name, before its extension, has a dot-separated part such as `email`, `email-renderer` or `welcome.email`. A folder only counts above the first dashboard folder (`pages`, `components`, `layouts`, as in `app/pages/settings/email/`), where the page is about e-mail and renders none. Names are lowercase and whole, so `emailInput.vue`, `EmailField.vue`, `email-input.vue` and `emails-list/` are not e-mail, and a path above the working directory is not either.
 */
function namesEmail(path) {
  const parts = path.split(/[\\/]/);
  if (parts[0] === "..") return false;
  const file = parts.pop() ?? "";
  const stem = file.split(".").slice(0, -1);
  const dashboard = parts.findIndex((part) => DASHBOARD_FOLDER.test(part));
  const folders = dashboard < 0 ? parts : parts.slice(0, dashboard);
  return (
    folders.some((part) => EMAIL_FOLDER.test(part)) ||
    stem.some((part) => EMAIL_NAME.test(part))
  );
}

/**
 * @param {RuleContext} context
 * @returns {boolean} Whether the file renders an e-mail, where a mail client drops CSS variables: `settings.dms.email` when it is a boolean, otherwise whether its path under the working directory names e-mail, it imports `vue-email` or `@vue-email/…`, or a `.vue` template uses one of its components. Computed once per file.
 */
export function isEmailFile(context) {
  const { sourceCode } = context;
  let email = emailFiles.get(sourceCode);
  if (email === undefined) {
    email =
      emailSetting(context.settings) ??
      (namesEmail(relative(context.cwd, context.filename)) ||
        VUE_EMAIL_IMPORT.test(sourceCode.text) ||
        (context.filename.endsWith(".vue") &&
          VUE_EMAIL_TAG.test(sourceCode.text)));
    emailFiles.set(sourceCode, email);
  }
  return email;
}

/**
 * @param {string} text
 * @returns {number | undefined} The length of `text` in px, or `undefined` when it is no absolute length.
 */
function pixelsOf(text) {
  return measure(text)?.number === 0 ? 0 : pixels(text);
}

/**
 * @param {string} value
 * @returns {ShadowLayer[] | undefined} The layers of a `box-shadow` value, colours left out, or `undefined` when a layer has no two to four absolute lengths.
 */
function shadowLayers(value) {
  /** @type {ShadowLayer[]} */
  const layers = [];
  for (const { text } of splitTopLevel(value, ",")) {
    const parts = splitTopLevel(text, " ").map((part) => part.text);
    const lengths = parts
      .filter((part) => measure(part) !== undefined)
      .map(pixelsOf);
    const [x, y, blur = 0, spread = 0] = lengths;
    if (
      lengths.length < 2 ||
      lengths.length > 4 ||
      x === undefined ||
      y === undefined ||
      blur === undefined ||
      spread === undefined
    )
      return undefined;
    layers.push({
      inset: parts.some((part) => part.toLowerCase() === "inset"),
      x,
      y,
      blur,
      spread,
    });
  }
  return layers;
}

/**
 * @param {readonly ShadowLayer[]} layers
 * @param {readonly ShadowLayer[]} step
 * @returns {boolean} Whether `layers` have the geometry of `step`.
 */
function sameGeometry(layers, step) {
  return (
    layers.length === step.length &&
    layers.every(
      (layer, index) =>
        layer.inset === step[index].inset &&
        layer.x === step[index].x &&
        layer.y === step[index].y &&
        layer.blur === step[index].blur &&
        layer.spread === step[index].spread,
    )
  );
}

/**
 * @param {ShadowLayer} layer
 * @returns {string} The layer's offsets and blur, and its spread when it has one, in CSS.
 */
function layerText({ inset, x, y, blur, spread }) {
  const lengths = [x, y, blur, ...(spread ? [spread] : [])].map((length) =>
    length ? `${length}px` : "0",
  );
  return `${inset ? "inset " : ""}${lengths.join(" ")}`;
}

/**
 * @param {string} quoted The declaration, as a message quotes it.
 * @param {string} root The shadow utility root of the property.
 * @param {string} value
 * @returns {string | undefined} The message of the raw shadow `value` is in an e-mail, which has no variable to point at: only `box-shadow` has steps, written out with their colour, and a halo. `undefined` when it is one.
 */
export function emailShadowMessage(quoted, root, value) {
  if (root !== "shadow")
    return `'${quoted}' draws a raw shadow: an e-mail has no ${root} step.`;
  const layers = shadowLayers(value);
  const [halo] = layers ?? [];
  if (
    layers &&
    (Object.values(EMAIL_SHADOW_STEPS).some((step) =>
      sameGeometry(layers, step),
    ) ||
      (layers.length === 1 &&
        !halo.inset &&
        halo.x === 0 &&
        halo.y === 0 &&
        halo.blur === 0 &&
        HALO_STEPS.some(({ width }) => width === halo.spread)))
  )
    return undefined;
  const steps = Object.entries(EMAIL_SHADOW_STEPS).map(
    ([name, step]) => `${step.map(layerText).join(", ")} (shadow-${name})`,
  );
  return `'${quoted}' draws a raw shadow: write a shadow step out with its colour, ${either(steps)}.`;
}

const SPACING_CALC =
  /^calc\(\s*var\(\s*--spacing\s*\)\s*\*\s*(-?)(\d+(?:\.\d+)?)\s*\)/;
const STEP_VARIABLE =
  /^--(text|font-weight|leading|tracking|radius)-([a-z\d]+)$/;
/** @type {Readonly<Record<string, string>>} */
const ROOT_OF_THEME = { "font-weight": "font", radius: "rounded" };

/**
 * @param {string} name
 * @param {string} text The text that reads the variable.
 * @param {number} index The offset of the name in `text`.
 * @returns {string} The message of a CSS variable read in an e-mail, where a mail client drops it: it names the concrete value of a step variable.
 */
export function emailVariableMessage(name, text, index) {
  const step = STEP_VARIABLE.exec(name);
  const from = text.lastIndexOf("calc(", index);
  const found =
    name === "--spacing" && from >= 0
      ? SPACING_CALC.exec(text.slice(from))
      : null;
  const calc = found && from + found[0].length > index ? found : null;
  const value = step
    ? concreteOf(stepOf(ROOT_OF_THEME[step[1]] ?? step[1], step[2]))
    : calc
      ? concreteOf({ ...stepOf("p", calc[2]), negative: calc[1] === "-" })
      : name === "--spacing" && concreteOf(stepOf("p", "1"));
  const advice = value
    ? `write ${value} for ${calc?.[0] ?? name}`
    : "write its value out";
  return `'${name}' is a CSS variable, which mail clients drop: ${advice} in this e-mail.`;
}
