import { createBindings } from "./bindings.mjs";
import { undoCaseOf, whyUndoes } from "./undo-classes.mjs";

/**
 * @typedef {import("eslint").Rule.RuleContext} RuleContext
 * @typedef {import("eslint").Rule.RuleListener} RuleListener
 * @typedef {import("./bindings.mjs").Bindings} Bindings
 * @typedef {import("./undo-classes.mjs").UndoCase} UndoCase
 * @typedef {import("./undo-classes.mjs").ClassToken} ClassToken
 * @typedef {import("./template-types.mjs").Spanned} Spanned
 * @typedef {import("./template-types.mjs").TemplateAttribute} TemplateAttribute
 * @typedef {import("./template-types.mjs").TemplateDirective} TemplateDirective
 * @typedef {import("./template-types.mjs").TemplateElement} TemplateElement
 * @typedef {import("./template-types.mjs").TemplateServices} TemplateServices
 * @typedef {ClassToken & { start: number | undefined, anchor: Spanned }} Token
 */

const TOKEN = /\S+/g;

/**
 * @param {TemplateAttribute | TemplateDirective} attribute
 * @returns {string | undefined} The name a static attribute or a `:name` binding sets, or undefined for a dynamic argument.
 */
function attributeName(attribute) {
  if (!attribute.directive) return attribute.key.name;
  const { name, argument } = attribute.key;
  if (name.name !== "bind" || argument?.type !== "VIdentifier")
    return undefined;
  return argument.name;
}

/**
 * @param {TemplateAttribute | TemplateDirective} attribute
 * @returns {boolean} Whether `attribute` binds an object, `v-bind="props"`, or a name that is an expression, `:[name]`: the element sets props the rule cannot read.
 */
function setsUnknownProps(attribute) {
  if (!attribute.directive || attribute.key.name.name !== "bind") return false;
  return attributeName(attribute) === undefined;
}

/**
 * @param {readonly (TemplateAttribute | TemplateDirective)[]} attributes
 * @param {string} name
 * @returns {(TemplateAttribute | TemplateDirective)[]} The attributes that set `name`.
 */
function settingsOf(attributes, name) {
  return attributes.filter((attribute) => attributeName(attribute) === name);
}

/**
 * @param {readonly (TemplateAttribute | TemplateDirective)[]} attributes
 * @param {UndoCase} undoCase
 * @param {Bindings} bindings
 * @returns {string[] | undefined} Every value the prop of `undoCase` can take, with those of its `active-` form, which replaces it on an active component, or undefined when one cannot be read.
 */
function propValues(attributes, undoCase, bindings) {
  const own = settingsOf(attributes, undoCase.prop);
  /** @type {string[]} */
  const values = own.length === 0 ? [undoCase.default] : [];
  for (const setting of [
    ...own,
    ...settingsOf(attributes, `active-${undoCase.prop}`),
    ...settingsOf(attributes, `active${undoCase.prop}`),
  ]) {
    if (setting.directive) {
      const { leaves, complete } = bindings.resolve(setting.value);
      if (!complete) return undefined;
      values.push(...leaves.map(({ value }) => value));
    } else if (setting.value) values.push(setting.value.value);
    else return undefined;
  }
  return values;
}

/**
 * @param {import("eslint").SourceCode} sourceCode
 * @param {Spanned} node
 * @param {string} text
 * @returns {number | undefined} The offset in the file of `text`, when `node` writes it as is.
 */
function offsetOf(sourceCode, node, text) {
  const [from, to] = node.range ?? [0, 0];
  const offset = sourceCode.text.slice(from, to).indexOf(text);
  return offset < 0 ? undefined : from + offset;
}

/**
 * @param {import("eslint").SourceCode} sourceCode
 * @param {readonly (TemplateAttribute | TemplateDirective)[]} attributes
 * @param {Bindings} bindings
 * @returns {{ tokens: Token[], complete: boolean }} The class tokens of the static `class` and every `:class`, and whether every one was read.
 */
export function classTokens(sourceCode, attributes, bindings) {
  /** @type {Token[]} */
  const tokens = [];
  let complete = true;
  /**
   * @param {string} text
   * @param {number | undefined} base The offset of `text` in the file.
   * @param {boolean} certain
   * @param {Spanned} anchor Where a token with no offset is reported.
   */
  const add = (text, base, certain, anchor) => {
    for (const match of text.matchAll(TOKEN))
      tokens.push({
        text: match[0],
        certain,
        start: base === undefined ? undefined : base + match.index,
        anchor,
      });
  };
  for (const attribute of settingsOf(attributes, "class")) {
    if (!attribute.directive) {
      const { value } = attribute;
      if (value)
        add(value.value, offsetOf(sourceCode, value, value.value), true, value);
      continue;
    }
    const resolved = bindings.resolve(attribute.value, true);
    complete &&= resolved.complete;
    for (const { value, node, certain, bound } of resolved.leaves)
      add(
        value,
        bound ? undefined : offsetOf(sourceCode, node, value),
        certain,
        attribute.value ?? attribute,
      );
  }
  return { tokens, complete };
}

/**
 * @param {RuleContext} context
 * @param {TemplateServices | undefined} services
 * @returns {RuleListener} The visitors that report each class that undoes what its component's variant never forces.
 */
export function undoListener(context, services) {
  if (!services) return {};
  const { sourceCode } = context;
  const bindings = createBindings(sourceCode.ast);
  return services.defineTemplateBodyVisitor(
    {
      /** @param {TemplateElement} node */
      VElement(node) {
        const undoCase = undoCaseOf(node.rawName);
        if (!undoCase) return;
        const { attributes } = node.startTag;
        if (attributes.some(setsUnknownProps)) return;
        const values = propValues(attributes, undoCase, bindings);
        if (!values?.every((value) => undoCase.inert.includes(value))) return;
        const variants = undoCase.inert.filter((value) =>
          values.includes(value),
        );
        const props = new Set(
          attributes.map(attributeName).filter((name) => name !== undefined),
        );
        const list = classTokens(sourceCode, attributes, bindings);
        /** @type {Set<string>} */
        const reported = new Set();
        for (const token of list.tokens)
          for (const undoClass of undoCase.undoes) {
            const why = whyUndoes(undoClass, token.text, list, props);
            if (why === undefined) continue;
            const loc =
              token.start === undefined
                ? token.anchor.loc
                : {
                    start: sourceCode.getLocFromIndex(token.start),
                    end: sourceCode.getLocFromIndex(
                      token.start + token.text.length,
                    ),
                  };
            const message = `'${token.text}' does nothing on ${undoCase.article} ${variants.join(" or ")} ${undoCase.component}: ${why}. Remove it.`;
            const key = `${token.start ?? ""}:${loc?.start.line}:${loc?.start.column}:${message}`;
            if (!loc || reported.has(key)) continue;
            reported.add(key);
            context.report({ loc, messageId: "debt", data: { message } });
          }
      },
    },
    {},
  );
}
