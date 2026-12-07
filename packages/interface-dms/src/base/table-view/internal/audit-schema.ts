import { z } from "zod";

/**
 * The builder's schema of a table view's `audit` option.
 *
 * @internal
 */
export const TableViewAuditSchema = z
  .object({
    fields: z.union([z.array(z.string()), z.enum(["all", "none"])]).optional(),
    outsideWrites: z.boolean().optional(),
  })
  .optional();
