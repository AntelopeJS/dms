import { GetBlockType } from "@antelopejs/interface-dms/base/block-types";
import type { ControllerBlock } from "./controller-blocks";
import { readOnlyForm, withFieldInputs } from "./form-fields";
import { fixtureKeyOf, readingFirstRow, rewriteObject } from "./fixtures";
import { modeWarnings } from "./resource-form-mode";
import { userText } from "./warning-text";
import {
  componentOptionsOf,
  previewOptionsOf,
  validateBlockOptions,
} from "./validate";

const FORM_TYPE = "Form";

export const RESOURCE_FORM_TYPE = "ResourceForm";

/** The `ResourceForm` mode that shows a row read-only. */
const VIEW_MODE = "view";

/** The `ResourceForm` option a mockup reads itself, which a `Form` lacks. */
const RESOURCE_FORM_OWN_KEYS: ReadonlySet<string> = new Set(["mode"]);

/**
 * A serialized form reading one fixture record and saving nowhere: the
 * preview draws it as a `Form`, so it is checked as one. In `view` mode every
 * field is disabled, as the real `ResourceForm` shows a row read-only.
 */
export const resourceForm: ControllerBlock = {
  options() {
    const form = GetBlockType(FORM_TYPE);
    return form ? previewOptionsOf(form) : {};
  },
  compile(node, pointer, scope) {
    const optionsAt = `${pointer}/options`;
    const written = node.options ?? {};
    if (fixtureKeyOf(written.fetchUrl) === undefined) {
      scope.issues.push({
        path: `${optionsAt}/fetchUrl`,
        message: 'a mockup form reads its record from "fixture:<key>"',
        ...userText("Form reads no fixture", "Set fetchUrl to a fixture key"),
      });
    }
    if (Object.hasOwn(written, "submitUrl")) {
      scope.issues.push({
        path: `${optionsAt}/submitUrl`,
        message: "a mockup form saves nowhere: leave submitUrl out",
        ...userText("The form saves nowhere", "Remove submitUrl"),
      });
    }
    const options = readingFirstRow(
      written.fetchUrl,
      rewriteObject(written, optionsAt, scope),
      scope,
    );
    const form = GetBlockType(FORM_TYPE);
    if (!form) return { ...node, options };
    validateBlockOptions(form, node, options, optionsAt, {
      issues: scope.issues,
      warnings: scope.warnings,
      blockType: RESOURCE_FORM_TYPE,
      skip: RESOURCE_FORM_OWN_KEYS,
    });
    scope.warnings.push(...modeWarnings(written, optionsAt));
    const filled = withFieldInputs(form, options, optionsAt, scope.issues);
    const drawn = written.mode === VIEW_MODE ? readOnlyForm(filled) : filled;
    return { ...node, options: componentOptionsOf(form, drawn) };
  },
};
