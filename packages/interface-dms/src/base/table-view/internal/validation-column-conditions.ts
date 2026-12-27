import { z } from "zod";
import { fieldTestsOf } from "../../internal/field-condition";
import { FieldConditionSchema } from "../../internal/field-condition-schema";
import type { TableViewMeta } from "../meta";
import { assertKnownColumns } from "./known-columns";

/** @internal */
export function validateColumnConditions(
  controllerName: string,
  meta: Pick<TableViewMeta, "columns">,
): void {
  for (const [key, column] of Object.entries(meta.columns)) {
    for (const option of ["visibleWhen", "disabledWhen"] as const) {
      const condition = column[option];
      if (!condition) continue;
      const issue = FieldConditionSchema.safeParse(condition).error?.issues[0];
      if (issue) {
        const path = z.core.toDotPath([option, ...issue.path]);
        throw new Error(
          `TableView ${path} of column "${key}" on ${controllerName} ${issue.message}`,
        );
      }
      for (const { path, test } of fieldTestsOf(condition, option)) {
        const where = `${path} of column "${key}"`;
        assertKnownColumns(controllerName, meta, where, [test.field]);
        if (test.field === key) {
          throw new Error(
            `TableView ${where} on ${controllerName} must name another column`,
          );
        }
      }
    }
  }
}
