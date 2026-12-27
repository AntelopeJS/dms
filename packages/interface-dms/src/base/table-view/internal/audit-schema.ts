import { z } from "zod";

/**
 * The builder's schema of a table view's `audit` option.
 *
 * @internal
 */
export const TableViewAuditSchema = z
  .object({
    fields: z
      .union([z.array(z.string()), z.enum(["all", "none"])])
      .optional()
      .describe(
        "Fields whose values are recorded before and after a change: a list, `all` or `none` (the default).",
      ),
    outsideWrites: z
      .boolean()
      .optional()
      .describe(
        "Also records the values when something other than this table changes the rows. Off by default.",
      ),
  })
  .optional()
  .describe(
    "What the audit trail records of a change. Left out, it records the names of the changed fields and no values.",
  );
