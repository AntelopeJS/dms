import { z } from "zod";
import { ui } from "../../block-registry";

/** @internal The schema of the table view's `audit` option. */
export const auditSchema = ui(
  z
    .object({
      fields: z
        .union([z.array(z.string()), z.enum(["all", "none"])])
        .optional(),
    })
    .optional(),
  { label: "Audit trail", group: "advanced" },
);
