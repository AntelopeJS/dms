import type { ComponentBuilder } from "../../../component";
import { declareTableView } from "../../../page/internal/table-view-caption";
import type { TableViewOptionsSerialized } from "../options";

/** The name the roles editor lists a table view under while it has no caption. */
const UNTITLED_TABLE_VIEW_NAME = "TableView";

/**
 * Let `builder` take its page's title as its caption, and as the name the
 * roles editor lists it under, when it is the only table view of the page and
 * declares no caption. A declared caption, `""` included, is never replaced.
 *
 * @internal
 */
export function declareDefaultCaption(
  builder: ComponentBuilder<TableViewOptionsSerialized>,
  declaredCaption: string | undefined,
): void {
  if (declaredCaption !== undefined) {
    declareTableView(builder);
    return;
  }
  declareTableView(builder, (title) => {
    builder.mergeOptions({ caption: title });
    builder.meta({ name: title || UNTITLED_TABLE_VIEW_NAME });
  });
}
