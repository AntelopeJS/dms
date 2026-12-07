import {
  compositionNameSchema,
  compositionPropsSchema,
  compositionTreeSchema,
  expandComposition,
  undeclaredProps,
} from "@antelopejs/interface-dms/base/composition";
import { z } from "zod";
import {
  type CompositionDefinitions,
  issueText,
} from "../utils/named-compositions";
import { type JsonObject, jsonPointer, type MockupIssue } from "./model";
import { userText } from "./warning-text";

/** The block type a composition is written as. */
export const COMPOSITION_TYPE = "Composition";

/** What a Composition block that uses a named composition gives: its name and its props. */
export interface CompositionUse {
  uses: string;
  props?: z.infer<typeof compositionPropsSchema>;
}

const useSchema = z.object({
  uses: compositionNameSchema,
  props: compositionPropsSchema.optional(),
});

/** The named composition the options of a Composition block use, or undefined when they hold a tree. */
export function compositionUseOf(
  options: JsonObject | undefined,
): CompositionUse | undefined {
  return useSchema.safeParse(options).data;
}

/** How a Composition that uses a named composition is drawn, and what is wrong with it. */
export interface DrawnUse {
  options: JsonObject;
  issues: MockupIssue[];
}

/**
 * The options a Composition that uses a named composition is drawn with:
 * the tree its definition draws with the instance's props, or the name alone
 * when it cannot be drawn, and the issues found, each at a pointer under
 * `pointer`, the options' own.
 */
export function drawnUse(
  { uses, props }: CompositionUse,
  pointer: string,
  definitions: CompositionDefinitions,
): DrawnUse {
  const file = `design/components/${uses}.json`;
  const read = definitions.get(uses);
  if (!read?.ok) {
    return {
      options: { uses },
      issues: [
        {
          path: `${pointer}/uses`,
          message: read
            ? `${file} is no named composition: ${read.reason}`
            : `no named composition "${uses}": ${file} is missing`,
          ...userText(
            read
              ? `"${uses}" is no composition`
              : `Composition "${uses}" is missing`,
            read ? "Fix its file under design/components" : "Create its file",
          ),
        },
      ],
    };
  }
  const declared = Object.keys(read.definition.props ?? {});
  const known = declared.length
    ? `its props are ${declared.join(", ")}`
    : "it takes no prop";
  const issues: MockupIssue[] = undeclaredProps(read.definition, props).map(
    (prop) => ({
      path: `${pointer}${jsonPointer(["props", prop])}`,
      message: `"${uses}" takes no prop "${prop}": ${known}`,
      ...userText(`"${uses}" takes no prop "${prop}"`, "Remove it"),
    }),
  );
  const tree = expandComposition(read.definition, props);
  const drawn = compositionTreeSchema.safeParse(tree);
  issues.push(
    ...(drawn.error?.issues ?? []).map((issue) => ({
      path: `${pointer}/props`,
      message: `"${uses}" draws tree.${issueText(issue)} with these props`,
      ...userText(
        `"${uses}" draws an invalid tree`,
        "Change its props or its file",
      ),
    })),
  );
  return { options: { tree }, issues };
}
