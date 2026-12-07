import { z } from "zod";
import { ui } from "../../block-registry";

/**
 * The `inlineEdit` option of a table view, as the block catalog describes it.
 *
 * @internal
 */
export const inlineEditSchema = ui(
  z
    .union([
      z.boolean(),
      z.object({
        inputs: ui(z.enum(["hover", "always"]).optional(), {
          label: "Inputs",
          widget: "segmented",
        }),
      }),
    ])
    .optional()
    .describe(
      "Edit a row's simple values in the grid, each saved at once. `{ inputs }` sets whether the inputs show at rest.",
    ),
  { label: "Edit in the grid", group: "features", widget: "switch" },
);
