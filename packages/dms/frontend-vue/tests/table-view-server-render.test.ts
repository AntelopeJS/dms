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
