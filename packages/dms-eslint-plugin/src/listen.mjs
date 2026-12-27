import { createBindings } from "./bindings.mjs";
import { CLASS_NAME, classPositions } from "./class-positions.mjs";
import { controlDebt } from "./controls.mjs";
import {
  CssSourceCode,
  isApplyNode,
  isDeclarationNode,
} from "./css-language.mjs";
import { scaleOfProperty } from "./properties.mjs";
import { navStyleListener } from "./nav-style-listener.mjs";
import { createReader } from "./reader.mjs";
import { elementStyleWrites, keyName } from "./style-expressions.mjs";
import { undoListener } from "./undo-listener.mjs";

/**
 * @typedef {import("./debt.mjs").DesignRule} DesignRule
 * @typedef {import("eslint").Rule.RuleContext} RuleContext
 * @typedef {import("eslint").Rule.RuleListener} RuleListener
 * @typedef {import("./template-types.mjs").TemplateAttribute} TemplateAttribute
 * @typedef {import("./template-types.mjs").TemplateDirective} TemplateDirective
 * @typedef {import("./template-types.mjs").TemplateElement} TemplateElement
 * @typedef {import("./template-types.mjs").TemplateServices} TemplateServices
 * @typedef {import("./template-types.mjs").TemplateBlock} TemplateBlock
 */

const HTML_NAMESPACE = "http://www.w3.org/1999/xhtml";
const PLAIN_CSS = new Set(["css", "postcss"]);
const SCSS = "scss";

/**
 * @param {unknown} value
 * @returns {value is string} Whether `value` is a string.
 */
function isString(value) {
  return typeof value === "string";
}

/**
 * @param {unknown} services
 * @returns {services is TemplateServices} Whether the parser that read the file is `vue-eslint-parser`.
 */
function hasTemplateVisitor(services) {
  return (
    typeof services === "object" &&
    services !== null &&
    "defineTemplateBodyVisitor" in services &&
    typeof services.defineTemplateBodyVisitor === "function"
  );
}

/**
 * @param {TemplateAttribute | TemplateDirective} attribute
 * @param {string} name
 * @returns {attribute is TemplateAttribute} Whether `attribute` is the static attribute `name`; a bound one is not.
 */
function isStaticAttribute(attribute, name) {
  return !attribute.directive && attribute.key.name === name;
}

/**
 * @param {TemplateAttribute | TemplateDirective} attribute
 * @returns {attribute is TemplateAttribute} Whether `attribute` is the static `type` attribute.
 */
function isTypeAttribute(attribute) {
  return isStaticAttribute(attribute, "type");
}

/**
 * @param {TemplateAttribute | TemplateDirective} attribute
 * @returns {attribute is TemplateAttribute} Whether `attribute` is the static `data-dms-atom` attribute that marks the control of an atom.
 */
function isAtomMarker(attribute) {
  return isStaticAttribute(attribute, "data-dms-atom");
}

/**
 * @param {TemplateDirective} directive
 * @returns {boolean} Whether `directive` is `:style` or `v-bind:style`.
 */
function isStyleBinding(directive) {
  const { name, argument } = directive.key;
  return (
    name.name === "bind" &&
    argument?.type === "VIdentifier" &&
    argument.name === "style"
  );
}

/**
 * @param {TemplateAttribute} attribute
 * @returns {boolean} Whether `attribute` sits on an HTML or SVG element, whose colour attribute is CSS, and not on a component, whose `color` is a prop.
 */
function isNativeElement(attribute) {
  const element = attribute.parent?.parent;
  return (
    element !== undefined &&
    element.rawName === element.name &&
    !element.name.includes("-")
  );
}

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
 * @param {ReturnType<typeof createReader>} reader
 * @param {string} source The text of the file.
 * @returns {() => void} The visitor that reads each `<style>` block of the file.
 */
function styleBlocks(services, reader, source) {
  return () => {
    for (const block of services.getDocumentFragment?.()?.children ?? []) {
      const language = styleLanguage(block);
      if (!language) continue;
      const start = block.startTag.range[1];
      const end = block.endTag?.range[0] ?? block.range[1];
      reader.styleText(
        block,
        source.slice(start, end),
        start,
        language === SCSS,
      );
    }
  };
}

/**
 * @param {TemplateAttribute | TemplateDirective} attribute
 * @param {import("./bindings.mjs").Bindings} bindings
 * @returns {string[]} The elements a `<component>`'s static `is` or bound `:is` names, read through the script's own constants.
 */
function namedElements(attribute, bindings) {
  if (!attribute.directive)
    return attribute.key.name === "is" && attribute.value
      ? [attribute.value.value]
      : [];
  const { name, argument } = attribute.key;
  if (
    name.name !== "bind" ||
    argument?.type !== "VIdentifier" ||
    argument.name !== "is"
  )
    return [];
  return bindings.resolve(attribute.value).leaves.map(({ value }) => value);
}

/**
 * @param {TemplateElement} node
 * @param {import("./bindings.mjs").Bindings} bindings
 * @returns {Set<string>} The HTML elements `node` renders: itself, or for `<component>` each element its `is` names.
 */
function renderedElements(node, bindings) {
  if (node.name === "component")
    return new Set(
      node.startTag.attributes.flatMap((attribute) =>
        namedElements(attribute, bindings),
      ),
    );
  return new Set(node.rawName === node.name ? [node.rawName] : []);
}

/**
 * @param {RuleContext} context
 * @param {TemplateServices | undefined} services
 * @returns {RuleListener} The visitors that report each raw control of a template.
 */
function controlListener(context, services) {
  if (!services) return {};
  const bindings = createBindings(context.sourceCode.ast);
  return services.defineTemplateBodyVisitor(
    {
      /** @param {TemplateElement} node */
      VElement(node) {
        if (node.namespace !== HTML_NAMESPACE) return;
        const { attributes, loc } = node.startTag;
        const type = attributes.find(isTypeAttribute)?.value?.value;
        const marker = attributes.find(isAtomMarker)?.value?.value;
        for (const element of renderedElements(node, bindings)) {
          const found = controlDebt(element, type, marker);
          if (found && loc)
            context.report({
              loc,
              messageId: "debt",
              data: { message: found.message },
            });
        }
      },
    },
    {},
  );
}

/**
 * @param {RuleContext} context
 * @param {DesignRule} rule
 * @returns {RuleListener} The visitors that report `rule` in a `.vue` template and script or in a script file.
 */
export function listen(context, rule) {
  /** @type {unknown} */
  const services = context.sourceCode.parserServices;
  const template = hasTemplateVisitor(services) ? services : undefined;
  if (rule === "no-raw-control") return controlListener(context, template);
  if (rule === "no-undo-class") return undoListener(context, template);
  if (rule === "no-raw-nav-style") return navStyleListener(context, template);
  const { sourceCode } = context;
  if (sourceCode instanceof CssSourceCode) {
    const reader = createReader(context, rule);
    const { ast } = sourceCode;
    return {
      Declaration(/** @type {unknown} */ node) {
        if (isDeclarationNode(node)) reader.cssDeclaration(node, ast);
      },
      Apply(/** @type {unknown} */ node) {
        if (isApplyNode(node)) reader.cssApply(node, ast);
      },
    };
  }
  const positions = classPositions(sourceCode);
  const reader = createReader(context, rule, positions);
  /** @type {RuleListener} */
  const script = {
    Literal(node) {
      if (!isString(node.value)) return;
      if (positions.has(node)) reader.classes(node, node.value);
      else reader.variables(node, node.value);
      reader.colour(node, node.value);
    },
    TemplateElement(node) {
      const text = node.value.cooked ?? node.value.raw;
      if (positions.has(node)) reader.classes(node, text, !node.tail);
      else reader.variables(node, text, !node.tail);
      reader.colour(node, text);
    },
    Property(node) {
      if (!node.computed && keyName(node.key) === "style")
        reader.styleExpression(node.value);
    },
    AssignmentExpression(node) {
      for (const { property, value } of elementStyleWrites(node))
        reader.styleExpression(value, property);
    },
    CallExpression(node) {
      for (const { property, value } of elementStyleWrites(node))
        reader.styleExpression(value, property);
    },
  };
  if (!template) return script;
  return template.defineTemplateBodyVisitor(
    {
      ...script,
      /** @param {TemplateAttribute | TemplateDirective} node */
      VAttribute(node) {
        if (node.directive) {
          if (isStyleBinding(node)) reader.styleBinding(node.value);
          return;
        }
        const { value } = node;
        if (!value?.value) return;
        const name = node.key.name;
        if (CLASS_NAME.test(node.key.rawName))
          reader.classes(value, value.value);
        else if (name === "style") reader.declarations(value, value.value);
        else if (scaleOfProperty(name) !== "colour") return;
        else if (isNativeElement(node))
          reader.declared(value, value.value, name);
        else reader.literalColour(value, value.value);
      },
    },
    {
      ...script,
      Program: styleBlocks(template, reader, context.sourceCode.text),
    },
  );
}
