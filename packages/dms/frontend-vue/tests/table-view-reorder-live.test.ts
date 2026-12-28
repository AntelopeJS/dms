// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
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

const tasks = (...ids: string[]) =>
  ids.map((id, index) => ({
    _id: id,
    name: `Task ${id}`,
    position: index + 1,
  }));

const edited: Array<string | undefined> = [];
let stored = tasks();
let heldLists: Array<() => void> | undefined;
let unmount: (() => void) | undefined;

beforeEach(async () => {
  edited.length = 0;
  stored = tasks("a", "b", "c");
  heldLists = undefined;
  await tableViewRuntime(
    async (url: string, options?: { query?: { id?: string } }) => {
      const id = options?.query?.id;
      if (url.endsWith("/edit")) edited.push(id);
      if (url.endsWith("/get")) return stored.find((row) => row._id === id);
      if (!url.endsWith("/list")) return {};
      const answer = {
        results: stored.map((row) => ({ ...row })),
        total: stored.length,
        offset: 0,
        limit: 10,
      };
      await new Promise<void>((resolve) => {
        if (heldLists) heldLists.push(resolve);
        else resolve();
      });
      return answer;
    },
  );
  vi.stubGlobal("CONTENT_LANGUAGE_HEADER", CONTENT_LANGUAGE_HEADER);
  await startTableRealtime();
});

afterEach(async () => {
  unmount?.();
  unmount = undefined;
  await stopTableRealtime();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function mountTasks() {
  const { app, container } = await mountTableView({
    reorder: { field: "position" },
    rowActions: { edit: true },
  });
  unmount = () => app.unmount();
  document.body.append(container);
  await settleTable();
  const row = (id: string) =>
    defined(container.querySelector<HTMLElement>(`tr[data-row-id="${id}"]`));
  return {
    pickUp: (id: string) =>
      defined(row(id).querySelector("button[draggable]")).dispatchEvent(
        new Event("dragstart", { bubbles: true }),
      ),
    dropOn: async (id: string) => {
      row(id).dispatchEvent(new Event("drop", { bubbles: true }));
      await settleTable();
    },
    order: () =>
      [...container.querySelectorAll("tr[data-row-id]")].map((element) =>
        element.getAttribute("data-row-id"),
      ),
  };
}

const publish = (type: string, ids: string[]) =>
  publishTableEvent("tableview:row:/api/orders", false, {
    type,
    payload: { ids },
    ts: 1,
  });

it("saves the row picked up when a colleague's row arrives above it during the drag (fails when the row now at its place moves)", async () => {
  const { pickUp, dropOn, order } = await mountTasks();

  pickUp("c");
  stored = tasks("new", "a", "b", "c");
  await publish("created", ["new"]);
  await vi.waitFor(() => expect(order()).toEqual(["new", "a", "b", "c"]));
  await dropOn("a");

  expect(order()).toEqual(["new", "c", "a", "b"]);
  expect(edited).toEqual(["c"]);
});

it("keeps a second drag made while the table follows a first one that renumbered several rows (fails when an update of several rows reads the list again)", async () => {
  const { pickUp, dropOn, order } = await mountTasks();

  pickUp("c");
  await dropOn("a");
  stored = tasks("c", "a", "b");
  heldLists = [];
  await publish("updated", ["c", "a", "b"]);
  pickUp("b");
  await dropOn("c");
  heldLists.forEach((answer) => answer());
  await settleTable();
  await settleTable();

  expect(order()).toEqual(["b", "c", "a"]);
});
