/**
 * @typedef {import("./template-types.mjs").TemplateBlock} TemplateBlock
 * @typedef {import("./template-types.mjs").TemplateServices} TemplateServices
 * @typedef {{ block: TemplateBlock, text: string, start: number, scss: boolean }} StyleBlock
 * A `<style>` block, its text as the file writes it and the offset of that text.
 */

const PLAIN_CSS = new Set(["css", "postcss"]);
const SCSS = "scss";

/**
 * @param {TemplateBlock} block
 * @returns {"css" | "scss" | undefined} The language of `block` when it is a `<style>` written in plain CSS or SCSS, which are the only ones read.
 */
function styleLanguage(block) {
  if (block.name !== "style") return undefined;
  const lang = block.startTag.attributes.find(
    (attribute) => !attribute.directive && attribute.key.name === "lang",
  );
  if (!lang) return "css";
  if (lang.directive) return undefined;
  const name = lang.value?.value ?? "css";
  if (name === SCSS) return SCSS;
  return PLAIN_CSS.has(name) ? "css" : undefined;
}

/**
 * Reads each `<style>` block from the file text between its tags, so a
 * `v-bind()`, which the parser splits out of the block's text, and a CRLF
 * line end, which it turns into LF, keep every offset of the file.
 *
 * @param {TemplateServices} services
 * @param {string} source The text of the file.
 * @returns {StyleBlock[]} The `<style>` blocks written in plain CSS or SCSS.
 */
export function styleBlocksOf(services, source) {
  return (services.getDocumentFragment?.()?.children ?? []).flatMap((block) => {
    const language = styleLanguage(block);
    if (!language) return [];
    const start = block.startTag.range[1];
    const end = block.endTag?.range[0] ?? block.range[1];
    const text = source.slice(start, end);
    return [{ block, text, start, scss: language === SCSS }];
  });
}
