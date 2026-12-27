import { createBindings } from "./bindings.mjs";
import { CssSourceCode, isDeclarationNode } from "./css-language.mjs";
import { isString } from "./exemptions.mjs";
import { NOWHERE, isSidebarElement, placeOf } from "./nav-place.mjs";
import {
  activeColourMessage,
  declaredVariableMessage,
  declaredVariables,
  isNavigationFile,
  isProtectedVariable,
  isSidebarFile,
  sidebarBackgroundMessage,
} from "./nav-style.mjs";
import { blankComments } from "./declarations.mjs";
import { styleBlocksOf } from "./style-blocks.mjs";
import { elementStyleWrites, keyName } from "./style-expressions.mjs";
import { classTokens } from "./undo-listener.mjs";
import { writtenText } from "./written-text.mjs";

/**
 * @typedef {import("eslint").Rule.RuleContext} RuleContext
 * @typedef {import("eslint").Rule.RuleListener} RuleListener
 * @typedef {import("./nav-place.mjs").Place} Place
 * @typedef {import("./template-types.mjs").Spanned} Spanned
 * @typedef {import("./template-types.mjs").TemplateAttribute} TemplateAttribute
 * @typedef {import("./template-types.mjs").TemplateDirective} TemplateDirective
 * @typedef {import("./template-types.mjs").TemplateElement} TemplateElement
 * @typedef {import("./template-types.mjs").TemplateServices} TemplateServices
 * @typedef {(node: Spanned, start: number | undefined, length: number, message: string) => void} Report
 */

const TOKEN = /\S+/g;
const CLASS_ATTRIBUTE = /(?:^|-)class$|Class$/;
const SCOPE_SELECTOR = /(?:^|,)\s*\.dms-sidebar\s*(?:,|$)/;
const SCOPE_STYLESHEET =
  /(?:^|[\\/])layers[\\/]dms-layout[\\/]app[\\/]assets[\\/]css[\\/]main\.css$/;

/**
 * @param {string} text A stylesheet's text.
 * @param {number} offset
 * @returns {string} The selector of the rule that holds `offset`.
 */
function enclosingSelector(text, offset) {
  const before = text.slice(0, offset).replace(/\/\*[\s\S]*?\*\//g, "");
  let depth = 0;
  for (let index = before.length - 1; index >= 0; index--) {
    if (before[index] === "}") depth++;
    else if (before[index] === "{" && depth-- === 0) {
      const head = before.slice(0, index);
      const cut = Math.max(
        head.lastIndexOf("{"),
        head.lastIndexOf("}"),
        head.lastIndexOf(";"),
      );
      return head.slice(cut + 1).trim();
    }
  }
  return "";
}

/**
 * @param {RuleContext} context
 * @returns {Report} The reporter of the rule, which says each place once.
 */
function createReport(context) {
  const { sourceCode } = context;
  /** @type {Set<string>} */
  const reported = new Set();
  return (node, start, length, message) => {
    const loc =
      start === undefined
        ? node.loc
        : {
            start: sourceCode.getLocFromIndex(start),
            end: sourceCode.getLocFromIndex(start + length),
          };
    if (!loc) return;
    const key = `${loc.start.line}:${loc.start.column}:${message}`;
    if (reported.has(key)) return;
    reported.add(key);
    context.report({ loc, messageId: "debt", data: { message } });
  };
}

/**
 * @param {RuleContext} context
 * @returns {RuleListener} The visitor that reports each protected variable a stylesheet declares outside the rule of the `dms-sidebar` scope.
 */
function stylesheetListener(context) {
  const report = createReport(context);
  const { text } = context.sourceCode;
  const ownsScope = SCOPE_STYLESHEET.test(context.filename);
  return {
    Declaration(/** @type {unknown} */ node) {
      if (!isDeclarationNode(node) || !isProtectedVariable(node.property))
        return;
      if (ownsScope && SCOPE_SELECTOR.test(enclosingSelector(text, node.start)))
        return;
      report(node, undefined, 0, declaredVariableMessage(node.property));
    },
  };
}

/**
 * @param {Report} report
 * @param {import("eslint").SourceCode} sourceCode
 * @returns {(node: Spanned, text: string, place: Place) => void} The reader of a string: a class list, a style or a stylesheet's text.
 */
function stringReader(report, sourceCode) {
  return (node, value, place) => {
    const { text, start: base } = writtenText(sourceCode, node, value);
    const at = (/** @type {number} */ index) =>
      base === undefined ? undefined : base + index;
    for (const { index, name } of declaredVariables(text))
      report(node, at(index), name.length, declaredVariableMessage(name));
    if (!place.variants && !place.branch && !place.root) return;
    for (const match of text.matchAll(TOKEN)) {
      const [token] = match;
      const message = place.root
        ? sidebarBackgroundMessage(token)
        : activeColourMessage(token, place.branch);
      if (message) report(node, at(match.index), token.length, message);
    }
  };
}

/**
 * @param {Report} report
 * @returns {RuleListener} The visitors that report each protected variable a script declares: a key of a style object, `style.setProperty` and `style.<name> =`.
 */
function declarationListener(report) {
  return {
    Property(node) {
      const name = node.computed ? undefined : keyName(node.key);
      if (name !== undefined && isProtectedVariable(name))
        report(node.key, undefined, 0, declaredVariableMessage(name));
    },
    AssignmentExpression(node) {
      for (const { property } of elementStyleWrites(node))
        if (property !== undefined && isProtectedVariable(property))
          report(node, undefined, 0, declaredVariableMessage(property));
    },
    CallExpression(node) {
      for (const { property } of elementStyleWrites(node))
        if (property !== undefined && isProtectedVariable(property))
          report(node, undefined, 0, declaredVariableMessage(property));
    },
  };
}

/**
 * @param {RuleContext} context
 * @param {TemplateServices} services
 * @param {RuleListener} script
 * @param {Report} report
 * @param {(node: Spanned, text: string, place: Place) => void} read
 * @returns {RuleListener} The visitors of a `.vue` file: its template and its `<style>` blocks, with the script's.
 */
function templateListener(context, services, script, report, read) {
  const { sourceCode } = context;
  const bindings = createBindings(sourceCode.ast);
  const inFile = { ...NOWHERE, variants: isNavigationFile(context.filename) };
  return services.defineTemplateBodyVisitor(
    {
      ...script,
      /** @param {TemplateElement} node */
      VElement(node) {
        if (!isSidebarElement(node)) return;
        const { tokens } = classTokens(
          sourceCode,
          node.startTag.attributes,
          bindings,
        );
        for (const { text, start, anchor } of tokens) {
          const message = sidebarBackgroundMessage(text);
          if (message) report(anchor, start, text.length, message);
        }
      },
      /** @param {TemplateAttribute | TemplateDirective} node */
      VAttribute(node) {
        if (node.directive || !node.value?.value) return;
        if (CLASS_ATTRIBUTE.test(node.key.rawName))
          read(node.value, node.value.value, inFile);
        else if (node.key.name === "style")
          read(node.value, node.value.value, NOWHERE);
      },
    },
    {
      ...script,
      Program() {
        for (const { block, text, start, scss } of styleBlocksOf(
          services,
          sourceCode.text,
        ))
          for (const { index, name } of declaredVariables(
            blankComments(text, scss),
          ))
            report(
              block,
              start + index,
              name.length,
              declaredVariableMessage(name),
            );
      },
    },
  );
}

/**
 * @param {RuleContext} context
 * @param {TemplateServices | undefined} services
 * @returns {RuleListener} The visitors that report each style of the sidebar or of the active menu item that does not come from the nav and sidebar variables, and each such variable a component declares.
 */
export function navStyleListener(context, services) {
  if (context.sourceCode instanceof CssSourceCode)
    return stylesheetListener(context);
  const report = createReport(context);
  const read = stringReader(report, context.sourceCode);
  const file = {
    navigation: isNavigationFile(context.filename),
    sidebar: isSidebarFile(context.filename),
  };
  /** @type {RuleListener} */
  const script = {
    ...declarationListener(report),
    Literal(node) {
      if (isString(node.value)) read(node, node.value, placeOf(node, file));
    },
    TemplateElement(node) {
      read(node, node.value.cooked ?? node.value.raw, placeOf(node, file));
    },
  };
  return services
    ? templateListener(context, services, script, report, read)
    : script;
}
