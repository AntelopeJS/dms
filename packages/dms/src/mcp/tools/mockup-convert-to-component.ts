import { rm } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import {
  type ConvertRefusal,
  convertSection,
  defaultMockupsDir,
  isJsonObject,
  projectRootOf,
  readSpecText,
  type SpecWriteResult,
  specValueAt,
  withSpecLock,
} from "../../mockup";
import { type JsonObject, JsonObjectSchema } from "../json";
import { defineTool, jsonResult, textResult } from "../tool";
import {
  mockupArgument,
  refusedByLocks,
  reportWrite,
  summaryArgument,
  withMockup,
  writeGroupArgument,
} from "./mockup-support";

/**
 * A node's place in a spec: a page's top-level node, or a child under one, at
 * any depth, each index as RFC 6901 writes it, with no leading zero.
 */
const NODE_POINTER =
  /^\/pages\/(?:0|[1-9]\d*)\/tree\/(?:0|[1-9]\d*)(?:\/children\/(?:0|[1-9]\d*))*$/;

function refusalText(refusal: ConvertRefusal, path: string, name: string) {
  switch (refusal.refused) {
    case "invalid":
      return `${path} cannot become a reusable component: ${refusal.reason}`;
    case "not_custom_section":
      return `${path} is no custom section: only a sketch, or a Composition drawing its own tree, converts into a reusable component.`;
    case "component_exists":
      return `a reusable component already has the name "${name}" (design/components/${name}.json): give another name, or place that one with { "type": "Composition", "options": { "uses": "${name}" } }.`;
    case "components_link_out":
      return "design/components leads out of the design directory through a link, so nothing was written.";
  }
}

function parseSpecObject(text: string): JsonObject | undefined {
  try {
    return JsonObjectSchema.parse(JSON.parse(text));
  } catch {
    return undefined;
  }
}

/** `spec` with the node at `pointer`, a node pointer, replaced by `node`. */
function replacedAt(
  spec: JsonObject,
  pointer: string,
  node: JsonObject,
): JsonObject {
  const next = structuredClone(spec);
  const cut = pointer.lastIndexOf("/");
  const siblings = specValueAt(next, pointer.slice(0, cut));
  if (Array.isArray(siblings)) siblings[Number(pointer.slice(cut + 1))] = node;
  return next;
}

/** `mockup_convert_to_component`: makes a custom section of a mockup a reusable component. */
export const mockupConvertToComponentTool = defineTool({
  name: "mockup_convert_to_component",
  title: "Convert a custom section to a reusable component",
  description:
    'Makes the custom section at `path` of mockups/<mockup>/spec.json a reusable component named `name`, as the /mockup editor\'s "Convert to reusable component" does. A Composition drawing its own tree gives its tree to a new design/components/<name>.json, and the node becomes { "type": "Composition", "options": { "uses": "<name>" } }, so every block that uses the name follows an edit of it: place it on another page with that same node, with `props` the definition declares. A sketch stays as drawn and is linked to the component with a fingerprint of what it draws; compose design/components/<name>.json from the registry after it, and mockup_apply_to_page writes it as the Composition using it. An edit of the sketch afterwards is a warning until it is converted again under the same name. Refused, with nothing written: a node that is neither, a name another component has (lowercase words joined by "-", such as loyalty-banner), and a definition outside the atoms\' contract. The spec is written as mockup_patch_spec writes it, under the viewers\' locks. Answers { ok, errors, warnings, component, file?, node }, file being the definition written; on ok: false nothing is written.',
  effect: "builder",
  designContext: true,
  input: z.object({
    mockup: mockupArgument,
    path: z
      .string()
      .regex(
        NODE_POINTER,
        "the JSON pointer of a node, such as /pages/0/tree/2",
      )
      .describe(
        "The JSON pointer of the section's node in the spec, such as /pages/0/tree/2 or /pages/1/tree/0/children/3.",
      ),
    name: z
      .string()
      .describe(
        'The reusable component\'s name, its file name in design/components/: lowercase words joined by "-", such as loyalty-banner.',
      ),
    summary: summaryArgument,
    writeGroup: writeGroupArgument,
  }),
  run: ({ mockup, path, name, summary, writeGroup }) =>
    withMockup(mockup, async (mockupName) => {
      const directory = defaultMockupsDir();
      const projectRoot = projectRootOf(directory);
      return withSpecLock(directory, mockupName, async (write) => {
        const text = await readSpecText(directory, mockupName);
        const current = text === undefined ? undefined : parseSpecObject(text);
        if (!current) {
          return textResult(
            `Mockup "${mockupName}" has no spec.json holding a JSON object.`,
            true,
          );
        }
        const node = specValueAt(current, path);
        if (!isJsonObject(node)) {
          return textResult(`${path} names no node of the spec.`, true);
        }
        const outcome = await convertSection(projectRoot, {
          component: name,
          node,
        });
        if (!outcome.ok) {
          return textResult(refusalText(outcome, path, name), true);
        }
        const next = replacedAt(current, path, outcome.node);
        let written: SpecWriteResult | undefined;
        try {
          const refused = refusedByLocks(mockupName, current, next);
          if (refused) return refused;
          written = await write(next, {
            by: "ai",
            summary,
            group: writeGroup,
          });
        } finally {
          if (!written?.ok && outcome.file) {
            await rm(join(projectRoot, outcome.file), { force: true });
          }
        }
        if (!written.ok) return reportWrite(written);
        return jsonResult({
          ok: true,
          errors: [],
          warnings: written.warnings.map(({ path: at, message }) => ({
            path: at,
            message,
          })),
          component: name,
          ...(outcome.file && { file: outcome.file }),
          node: outcome.node,
        });
      });
    }),
});
