import { isAvatar, isCodeContent } from "./exemptions.mjs";

/**
 * @typedef {import("./debt.mjs").DesignRule} DesignRule
 * @typedef {import("./debt.mjs").Debt} Debt
 * @typedef {import("eslint").Rule.RuleContext} RuleContext
 * @typedef {import("eslint").Rule.RuleFixer} RuleFixer
 * @typedef {import("./template-types.mjs").Spanned} Spanned
 * @typedef {{ found: Debt, start: number | undefined, length: number }} Finding
 * @typedef {(node: Spanned, start: number | undefined, length: number, message: string) => void} Report
 */

/**
 * @param {DesignRule} rule
 * @param {boolean} email Whether the file renders an e-mail.
 * @param {string} filename
 * @param {Spanned} node
 * @returns {boolean} Whether `rule` reads nothing at `node`: a mail client reads no variable, no pill class, no themed shadow and no backdrop blur, a full radius is an avatar's, and code content has the mono font of its element.
 */
function isExempt(rule, email, filename, node) {
  if (rule === "no-full-radius") return email || isAvatar(filename, node);
  if (rule === "no-mono-outside-code") return email || isCodeContent(node);
  return (
    (rule === "no-raw-border-width" ||
      rule === "no-fixed-surface-shadow" ||
      rule === "no-fixed-card-frame" ||
      rule === "no-raw-effect") &&
    email
  );
}

/**
 * @param {number | undefined} start
 * @param {number} length
 * @param {string | undefined} text
 * @returns {((fixer: RuleFixer) => import("eslint").Rule.Fix) | undefined} The fix that writes `text` over the `length` characters at `start`, when both are known.
 */
function writing(start, length, text) {
  if (start === undefined || text === undefined) return undefined;
  return (fixer) => fixer.replaceTextRange([start, start + length], text);
}

/**
 * @param {RuleContext} context
 * @returns {Report} The reporter of a debt rule without fixes, which says each place once.
 */
export function createReport(context) {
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
 * @param {DesignRule} rule
 * @param {boolean} email Whether the file renders an e-mail.
 * @returns {(node: Spanned, finding: Finding) => void} The function that reports a finding of `rule` at its place in the file, or on `node`, with the fix and the suggestion its debt carries.
 */
export function createReporter(context, rule, email) {
  const { sourceCode } = context;
  return (node, { found, start, length }) => {
    if (found.rule !== rule || !node.loc) return;
    if (isExempt(rule, email, context.filename, node)) return;
    const loc =
      start === undefined
        ? node.loc
        : {
            start: sourceCode.getLocFromIndex(start),
            end: sourceCode.getLocFromIndex(start + length),
          };
    const fix = writing(start, length, found.replacement);
    const suggestion = writing(start, length, found.suggestion);
    context.report({
      loc,
      messageId: "debt",
      data: { message: found.message },
      ...(fix && { fix }),
      ...(suggestion && {
        suggest: [
          {
            messageId: "alternative",
            data: { replacement: found.suggestion ?? "" },
            fix: suggestion,
          },
        ],
      }),
    });
  };
}
