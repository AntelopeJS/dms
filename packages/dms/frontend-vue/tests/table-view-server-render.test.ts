import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  renderTableViewOnServer,
  tableViewRuntime,
} from "./helpers/table-view-runtime";

beforeEach(async () => {
  await tableViewRuntime(async () => ({
    results: [{ _id: "1", name: "Ada" }],
    total: 1,
    offset: 0,
    limit: 10,
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it("renders a table view on a server, which has no DOM classes (fails when the table reads HTMLTableElement while rendering)", async () => {
  const html = await renderTableViewOnServer({});

  expect(html).toContain('data-dms-atom="gridTable"');
});

it("renders a table view whose cells are inputs at rest on a server (fails when the cell editor reads document while rendering)", async () => {
  const html = await renderTableViewOnServer({
    inlineEdit: { inputs: "always" },
    rowActions: { edit: true },
    formComponents: {
      edit: {
        componentName: "Form",
        options: {
          componentId: "orders-edit",
          pageId: "sales",
          fields: [
            {
              id: "name",
              type: "string",
              component: { componentName: "dms-input-text", options: {} },
            },
          ],
        },
      },
    },
  });

  expect(html).toContain('data-inline-edit-cell="name"');
});

it("opens the rows a table view opens on arrival in the server's HTML (fails when the server renders them closed and the browser pushes the page down to open them)", async () => {
  await tableViewRuntime(async () => ({
    results: [
      { _id: "1", name: "Ada" },
      { _id: "2", name: "Grace" },
    ],
    total: 2,
    offset: 0,
    limit: 10,
  }));
  const html = await renderTableViewOnServer({
    expandable: { fields: [{ key: "name" }], defaultExpanded: "first" },
  });

  expect(
    [...html.matchAll(/data-expanded="(\w+)"/g)].map(([, open]) => open),
  ).toEqual(["true", "false"]);
});
