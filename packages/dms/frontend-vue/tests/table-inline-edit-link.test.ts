// @vitest-environment jsdom
import { expect, it } from "vitest";
import { h } from "vue";
import { useDataTypes as realDataTypes } from "../layers/dms-core/app/composables/data-types/useDataType";
import { tableViewColumn } from "./fixtures/tableViewColumn";
import { defined } from "./helpers/defined";
import {
  display,
  editForm,
  field,
  inputOf,
  mount,
  press,
  useInlineEditTable,
} from "./helpers/inline-edit-table";
import { settleTable } from "./helpers/table-view-runtime";

const LINK_TYPE = "inline-edit-link";

useInlineEditTable();

async function mountLinkColumn() {
  realDataTypes().registerDataType({
    id: LINK_TYPE,
    formatter: {
      default: (value) => h("a", { href: "#product" }, String(value)),
    },
  });
  return mount({
    columns: [tableViewColumn("name", { enableSorting: false }, LINK_TYPE)],
    formComponents: { edit: editForm([field("name", "dms-input-text")]) },
  });
}

it("lets Enter follow a link focused inside an editable cell (fails when the cell takes the keys of its content)", async () => {
  const host = await mountLinkColumn();
  const link = defined(display(host, "p1", "name").querySelector("a"));
  const enter = new KeyboardEvent("keydown", {
    key: "Enter",
    bubbles: true,
    cancelable: true,
  });
  link.dispatchEvent(enter);
  await settleTable();

  expect(enter.defaultPrevented).toBe(false);
  expect(display(host, "p1", "name").contains(link)).toBe(true);
});

it("opens the editor on Enter in the cell itself (fails when the cell ignores Enter)", async () => {
  const host = await mountLinkColumn();
  await press(display(host, "p1", "name"), "Enter");
  expect(inputOf(host, "p1", "name").value).toBe("Product p1");
});
