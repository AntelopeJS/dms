// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computed, createApp, defineComponent, h, ref, type App } from "vue";
import GridTable from "../layers/dms-ui/app/components/grid-table/GridTable.vue";
import BlockSaveReviewList from "../layers/dms-ui/app/entries/components/block-save/BlockSaveReviewList";
import type {
  BlockSaveLine,
  SaveEdit,
} from "../layers/dms-ui/app/entries/composables/block-save/saveCore";
import { cell, type Cell } from "./helpers/block-save-harness";
import { words } from "./helpers/block-save-wiring";
import { defined } from "./helpers/defined";

type CellEdit = SaveEdit<Cell, number>;

const ButtonStub = defineComponent({
  props: { label: String, size: String, color: String, variant: String },
  setup: (props) => () =>
    h("button", {
      "data-label": props.label,
      "data-size": props.size,
      "data-color": props.color,
      "data-variant": props.variant,
    }),
});
const IconStub = defineComponent({
  props: { name: String },
  setup: (props) => () => h("i", { "data-icon": props.name }),
});

let app: App | undefined;
let host: HTMLDivElement;

const staged = (id: string, value: number, previous: number): CellEdit => ({
  key: id,
  change: cell(id, value, previous),
  status: "staged",
});

function mountList(
  initial: CellEdit[],
  describe: (edit: CellEdit) => BlockSaveLine = describeCell,
) {
  const edits = ref(initial);
  const save = {
    edits: computed(() => edits.value),
    retry: vi.fn(async () => true),
    overwrite: vi.fn(async () => true),
    discard: vi.fn(),
  };
  app = createApp({
    render: () => h(BlockSaveReviewList<Cell, number>, { save, describe }),
  });
  app.component("DmsGridTable", GridTable);
  app.component("UButton", ButtonStub);
  app.component("UIcon", IconStub);
  app.mount(host);
  return { save, edits };
}

const describeCell = (edit: CellEdit) => ({
  title: `Cell ${edit.key}`,
  detail: `Row ${edit.key}`,
  before: String(edit.change.previous),
  after: String(edit.change.value),
});

const rowOf = (key: string) =>
  defined(host.querySelector<HTMLElement>(`[data-block-save-line="${key}"]`));
const buttonsIn = (row: HTMLElement) =>
  [...row.querySelectorAll<HTMLElement>("button")].map(
    (button) => button.dataset.label,
  );

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({ t: words, locale: { value: "en-GB" } }));
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host.remove();
  vi.unstubAllGlobals();
});

describe("the review list of changes to write", () => {
  it("draws one row per change not being written, with its title, its detail and the headers (fails when a change being written is listed)", async () => {
    const saving: CellEdit = {
      key: "c",
      change: cell("c", 1, 0),
      status: "saving",
      forced: false,
    };
    mountList([staged("a", 5, 1), staged("b", 6, 2), saving]);
    expect(
      [...host.querySelectorAll<HTMLElement>("[data-block-save-line]")].map(
        (row) => row.dataset.blockSaveLine,
      ),
    ).toEqual(["a", "b"]);
    expect(rowOf("a").textContent).toContain("Cell a");
    expect(rowOf("a").textContent).toContain("Row a");
    expect(host.querySelector("thead")?.textContent).toContain(
      "dms.block_save.review.change",
    );
    expect(host.querySelector("thead")?.textContent).toContain(
      "dms.block_save.review.values",
    );
  });

  it("strikes the old value through, then an arrow, then the new one, and leaves out a side that is empty (fails when the arrow shows with one side only, or the old value is not struck through)", async () => {
    mountList(
      [staged("a", 5, 1), staged("b", 6, 2), staged("c", 7, 3)],
      (edit) => ({
        title: edit.key,
        before: edit.key === "b" ? undefined : String(edit.change.previous),
        after: edit.key === "c" ? undefined : String(edit.change.value),
      }),
    );
    const both = rowOf("a");
    expect(both.querySelector(".line-through")?.textContent?.trim()).toBe("1");
    expect(both.querySelector("[data-icon='i-ph-arrow-right']")).not.toBeNull();
    expect(both.textContent).toContain("5");
    const onlyAfter = rowOf("b");
    expect(onlyAfter.querySelector(".line-through")).toBeNull();
    expect(onlyAfter.querySelector("[data-icon]")).toBeNull();
    expect(onlyAfter.textContent).toContain("6");
    const onlyBefore = rowOf("c");
    expect(onlyBefore.querySelector(".line-through")?.textContent?.trim()).toBe(
      "3",
    );
    expect(onlyBefore.querySelector("[data-icon]")).toBeNull();
  });
});

describe("the review list of refused and conflicting changes", () => {
  it("shows a refused change's message with Retry only when it can succeed, and the standard words when it has none (fails when Retry shows for a refusal that cannot succeed)", async () => {
    mountList([
      {
        key: "a",
        change: cell("a", 5, 1),
        status: "refused",
        message: "Too many",
        retryable: true,
      },
      {
        key: "b",
        change: cell("b", 6, 2),
        status: "refused",
        message: "",
        retryable: false,
      },
    ]);
    expect(rowOf("a").textContent).toContain("Too many");
    expect(buttonsIn(rowOf("a"))).toEqual(["dms.block_save.retry"]);
    expect(rowOf("b").textContent).toContain("dms.block_save.status_refused");
    expect(buttonsIn(rowOf("b"))).toEqual([]);
  });

  it("shows a conflict with Overwrite and Discard, and the standard words when the route gave none (fails when a conflict offers Retry or lacks one of the two)", async () => {
    mountList([
      {
        key: "a",
        change: cell("a", 5, 1),
        status: "conflict",
        current: 3,
        forced: false,
      },
    ]);
    expect(rowOf("a").textContent).toContain("dms.block_save.status_conflict");
    expect(buttonsIn(rowOf("a"))).toEqual([
      "dms.block_save.overwrite",
      "dms.block_save.discard",
    ]);
  });

  it("draws every button small and calls the core with the change's key (fails when a button is not xs or acts on another change)", async () => {
    const { save } = mountList([
      {
        key: "a",
        change: cell("a", 5, 1),
        status: "refused",
        message: "No",
        retryable: true,
      },
      {
        key: "b",
        change: cell("b", 6, 2),
        status: "conflict",
        message: "Moved",
        current: 3,
        forced: false,
      },
    ]);
    const buttons = [...host.querySelectorAll<HTMLElement>("button")];
    expect(buttons.map((button) => button.dataset.size)).toEqual([
      "xs",
      "xs",
      "xs",
    ]);
    const click = (row: string, label: string) =>
      defined(
        [...rowOf(row).querySelectorAll<HTMLElement>("button")].find(
          (button) => button.dataset.label === label,
        ),
      ).click();
    click("a", "dms.block_save.retry");
    click("b", "dms.block_save.overwrite");
    click("b", "dms.block_save.discard");
    expect(save.retry).toHaveBeenCalledWith("a");
    expect(save.overwrite).toHaveBeenCalledWith("b");
    expect(save.discard).toHaveBeenCalledWith("b");
    expect(rowOf("b").textContent).toContain("Moved");
  });

  it("follows the edits as they change (fails when the list is read once)", async () => {
    const { edits } = mountList([staged("a", 5, 1)]);
    edits.value = [staged("a", 5, 1), staged("b", 6, 2)];
    await Promise.resolve();
    await Promise.resolve();
    expect(host.querySelectorAll("[data-block-save-line]")).toHaveLength(2);
  });
});
