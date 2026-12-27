// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import "sortablejs";
import {
  mountTableView,
  settleTable,
  tableViewRuntime,
} from "./helpers/table-view-runtime";
import {
  publishTableEvent,
  startTableRealtime,
  stopTableRealtime,
} from "./helpers/table-runtime";
import { defined } from "./helpers/defined";
import { CONTENT_LANGUAGE_HEADER } from "../layers/dms-core/app/composables/auth/useAuthFetch";

let unmount: (() => void) | undefined;

afterEach(async () => {
  unmount?.();
  unmount = undefined;
  await stopTableRealtime();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("saves the row picked up when a colleague's row arrives above it during the drag (fails when the row now at its place moves)", async () => {
  let stored = ["a", "b", "c"].map((id, index) => ({
    _id: id,
    name: `Task ${id}`,
    position: index + 1,
  }));
  const edited: Array<string | undefined> = [];
  await tableViewRuntime(
    async (url: string, options?: { query?: { id?: string } }) => {
      if (url.endsWith("/edit")) edited.push(options?.query?.id);
      if (!url.endsWith("/list")) return {};
      return {
        results: stored.map((row) => ({ ...row })),
        total: stored.length,
        offset: 0,
        limit: 10,
      };
    },
  );
  vi.stubGlobal("CONTENT_LANGUAGE_HEADER", CONTENT_LANGUAGE_HEADER);
  await startTableRealtime();
  const { app, container } = await mountTableView({
    reorder: { field: "position" },
    rowActions: { edit: true },
  });
  unmount = () => app.unmount();
  document.body.append(container);
  await settleTable();
  const row = (id: string) =>
    defined(container.querySelector<HTMLElement>(`tr[data-row-id="${id}"]`));
  const order = () =>
    [...container.querySelectorAll("tr[data-row-id]")].map((element) =>
      element.getAttribute("data-row-id"),
    );

  defined(row("c").querySelector("button[draggable]")).dispatchEvent(
    new Event("dragstart", { bubbles: true }),
  );
  stored = [{ _id: "new", name: "New", position: 0 }, ...stored];
  await publishTableEvent("tableview:row:/api/orders", false, {
    type: "created",
    payload: { ids: ["new"] },
    ts: 1,
  });
  await vi.waitFor(() => expect(order()).toEqual(["new", "a", "b", "c"]));
  row("a").dispatchEvent(new Event("drop", { bubbles: true }));
  await settleTable();

  expect(order()).toEqual(["new", "c", "a", "b"]);
  expect(edited).toEqual(["c"]);
});
