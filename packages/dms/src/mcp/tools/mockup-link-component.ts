import { z } from "zod";
import {
  BUILT_BY_OPTION,
  COMPOSITION_TYPE,
  customComponentNameSchema,
  defaultMockupsDir,
  isJsonObject,
  readSpecSource,
  specValueAt,
  withSpecLock,
} from "../../mockup";
import type { JsonObject } from "../json";
import { defineTool, textResult } from "../tool";
import {
  mockupArgument,
  nodePathArgument,
  refusedByLocks,
  replacedAt,
  reportWrite,
  summaryArgument,
  withMockup,
  writeGroupArgument,
} from "./mockup-support";

/** `node`'s options linked to `component`, or with no link when it is null. */
function linkedOptions(node: JsonObject, component: string | null) {
  const options = Object.entries(
    isJsonObject(node.options) ? node.options : {},
  ).filter(([key]) => key !== BUILT_BY_OPTION);
  if (component !== null) options.push([BUILT_BY_OPTION, { component }]);
  return Object.fromEntries(options);
}

/** `mockup_link_component`: links a mockup Composition to the custom component that builds it on the real page. */
export const mockupLinkComponentTool = defineTool({
  name: "mockup_link_component",
  title: "Link a Composition to the custom component that builds it",
  description:
    "Links the Composition at `path` of mockups/<mockup>/spec.json to the custom component that builds it on the real page, writing its options.builtBy: { component }. Use it once you have written a Code-mode component for a section a Composition cannot build, such as one that loads data: page_verify then pairs the page block drawing that component with the Composition instead of reporting it missing, reports the link broken when the page no longer draws it, and mockup_apply_to_page keeps the live block. `component` is the name the frontend layer registers it under, as CustomComponent(name) places it (PascalCase or kebab-case); null removes the link. The Composition keeps its tree or uses and draws the same in the mockup. Refused, with nothing written: a node that is no Composition and a name no component could have. The spec is written as mockup_patch_spec writes it, under the viewers' locks. Answers { ok, errors, warnings }.",
  effect: "builder",
  input: z.object({
    mockup: mockupArgument,
    path: nodePathArgument.describe(
      "The JSON pointer of the Composition in the spec, such as /pages/0/tree/2 or /pages/1/tree/0/children/3.",
    ),
    component: customComponentNameSchema
      .nullable()
      .describe(
        "The custom component's registered name, such as LoyaltyBanner; null to remove the link.",
      ),
    summary: summaryArgument,
    writeGroup: writeGroupArgument,
  }),
  run: ({ mockup, path, component, summary, writeGroup }) =>
    withMockup(mockup, (name) => {
      const directory = defaultMockupsDir();
      return withSpecLock(directory, name, async (write) => {
        const current = (await readSpecSource(directory, name))?.spec;
        const node = current && specValueAt(current, path);
        if (!current || !isJsonObject(node)) {
          return textResult(`${path} names no node of the spec.`, true);
        }
        if (node.type !== COMPOSITION_TYPE) {
          return textResult(
            `${path} is no Composition: only a Composition is linked to the custom component that builds it. A block the builder writes needs no link.`,
            true,
          );
        }
        const next = replacedAt(current, path, {
          ...node,
          options: linkedOptions(node, component),
        });
        return (
          refusedByLocks(name, current, next) ??
          reportWrite(
            await write(next, { by: "ai", summary, group: writeGroup }),
          )
        );
      });
    }),
});
