// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
  type App,
  type Ref,
} from "vue";
import ComponentsQuickJump from "../layers/dms-ui/app/entries/components/block-preview/design-system/components/ComponentsQuickJump";
import {
  OUTLINE_FOLD_STORAGE_KEY,
  useOutlineFold,
} from "../layers/dms-ui/app/entries/composables/block-preview/useOutlineFold";
import { useQuickJumpKey } from "../layers/dms-ui/app/entries/composables/block-preview/useQuickJumpKey";
import {
  chipCounts,
  jumpResults,
  OTHER_GROUP,
  type OutlineComposition,
  type OutlineGroup,
  outlineGroups,
} from "../layers/dms-ui/app/entries/utils/componentsOutline";
import { UButton, UIcon, UInput } from "./helpers/mockup-runtime";

const row = (
  label: string,
  used: number,
  isInvalid = false,
): OutlineComposition => ({
  id: `composition:${label}`,
  label,
  used,
  isInvalid,
});

const COMPOSITIONS = [
  row("kpi-revenue-tile", 6),
  row("kpi-margin-tile", 0),
  row("order-status-strip", 5),
  row("order-refund-callout", 1),
  row("other-tips", 2),
  row("other-notes", 2),
  row("legacy-hero", 0, true),
  row("promo-strip", 1),
];

const grouped = (groups: readonly OutlineGroup[]) =>
  groups.map(({ key, items }) => [key, items.map((item) => item.label)]);

let app: App | undefined;
let mounted: HTMLElement | undefined;

async function mount(render: () => ReturnType<typeof h>): Promise<HTMLElement> {
  const root = document.createElement("div");
  mounted = root;
  document.body.append(root);
  app = createApp({ render });
  app.component("UButton", UButton);
  app.component("UIcon", UIcon);
  app.component("UInput", UInput);
  app.mount(root);
  await nextTick();
  return root;
}

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  mounted?.remove();
  vi.unstubAllGlobals();
});

describe("the outline's compositions", () => {
  it("are grouped by the first word of their name, sorted by name inside each group, those alone with theirs under a catch-all that no prefix can name, and counted per chip (fails when the groups or the chips drift from the names and uses)", () => {
    expect(
      grouped(outlineGroups(COMPOSITIONS, { text: "", chip: "all" })),
    ).toEqual([
      ["kpi", ["kpi-margin-tile", "kpi-revenue-tile"]],
      ["order", ["order-refund-callout", "order-status-strip"]],
      ["other", ["other-notes", "other-tips"]],
      [OTHER_GROUP, ["legacy-hero", "promo-strip"]],
    ]);
    expect(OTHER_GROUP).not.toMatch(/^[a-z0-9]+$/);
    expect(chipCounts(COMPOSITIONS, "")).toEqual({
      all: 8,
      used: 6,
      unused: 1,
      invalid: 1,
    });
    expect(chipCounts(COMPOSITIONS, "kpi").all).toBe(2);
  });

  it("keep the group each composition has in the whole list when the search or a chip hides rows, and drop the groups left empty (fails when a filter regroups a composition under the catch-all)", () => {
    expect(
      grouped(outlineGroups(COMPOSITIONS, { text: "STRIP", chip: "all" })),
    ).toEqual([
      ["order", ["order-status-strip"]],
      [OTHER_GROUP, ["promo-strip"]],
    ]);
    expect(
      grouped(outlineGroups(COMPOSITIONS, { text: "", chip: "unused" })),
    ).toEqual([["kpi", ["kpi-margin-tile"]]]);
  });

  it("offer the quick jump the names that start with the text first, then those that hold it (fails when a match deep in a name outranks one that starts with it)", () => {
    const items = [
      { id: "a", label: "kpi-orders-tile" },
      { id: "b", label: "order-status-strip" },
      { id: "c", label: "other" },
    ];
    expect(jumpResults(items, "order").map(({ id }) => id)).toEqual(["b", "a"]);
  });
});

describe("the outline's fold", () => {
  it("is kept in this browser for every mockup, and reads as open when the storage cannot be read (fails when a reload or another mockup opens it again)", async () => {
    localStorage.removeItem(OUTLINE_FOLD_STORAGE_KEY);
    let fold: Ref<boolean> | undefined;
    await mount(() =>
      h(
        defineComponent({
          setup() {
            fold = useOutlineFold();
            return () => h("div");
          },
        }),
      ),
    );
    expect(fold?.value).toBe(false);
    if (fold) fold.value = true;
    await nextTick();
    expect(localStorage.getItem(OUTLINE_FOLD_STORAGE_KEY)).toBe("true");
    app?.unmount();

    const again = ref<boolean>();
    await mount(() =>
      h(
        defineComponent({
          setup() {
            const isFolded = useOutlineFold();
            return () => {
              again.value = isFolded.value;
              return h("div");
            };
          },
        }),
      ),
    );
    await nextTick();
    expect(again.value).toBe(true);
    app?.unmount();

    const refused = vi
      .spyOn(Storage.prototype, "getItem")
      .mockImplementation(() => {
        throw new Error("storage refused");
      });
    let blocked: Ref<boolean> | undefined;
    await mount(() =>
      h(
        defineComponent({
          setup() {
            blocked = useOutlineFold();
            return () => h("div");
          },
        }),
      ),
    );
    expect(blocked?.value).toBe(false);
    refused.mockRestore();
    localStorage.removeItem(OUTLINE_FOLD_STORAGE_KEY);
  });
});

const ITEMS = [
  { id: "buttons", label: "Button", kind: "atom" },
  {
    id: "composition:kpi-orders-tile",
    label: "kpi-orders-tile",
    kind: "composition",
  },
  {
    id: "composition:kpi-revenue-tile",
    label: "kpi-revenue-tile",
    kind: "composition",
  },
];

describe("the quick jump", () => {
  it("selects the row the arrows land on with Enter and closes, and closes on Escape with nothing selected (fails when Enter selects another row or Escape selects)", async () => {
    const open = ref(true);
    const select = vi.fn();
    const host = await mount(() =>
      h(ComponentsQuickJump, {
        items: ITEMS,
        open: open.value,
        "onUpdate:open": (next: boolean) => (open.value = next),
        onSelect: select,
      }),
    );
    const field = host.querySelector<HTMLInputElement>(
      "[data-dms-quick-jump-input]",
    );
    if (!field) throw new Error("no field");
    field.value = "kpi";
    field.dispatchEvent(new Event("input"));
    await nextTick();
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown" }));
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    await nextTick();

    expect(select).toHaveBeenCalledWith("composition:kpi-revenue-tile");
    expect(open.value).toBe(false);

    open.value = true;
    await nextTick();
    const again = host.querySelector<HTMLInputElement>(
      "[data-dms-quick-jump-input]",
    );
    again?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await nextTick();
    expect(open.value).toBe(false);
    expect(select).toHaveBeenCalledTimes(1);
  });

  it("opens on Cmd or Ctrl and K while the Components mode shows, and takes the key from the dashboard's palette (fails when the key reaches the page or works in another mode)", async () => {
    const isActive = ref(true);
    const open = vi.fn();
    await mount(() =>
      h(
        defineComponent({
          setup() {
            useQuickJumpKey(isActive, open);
            return () => h("div");
          },
        }),
      ),
    );
    const press = (init: KeyboardEventInit) => {
      const event = new KeyboardEvent("keydown", {
        key: "k",
        cancelable: true,
        ...init,
      });
      window.dispatchEvent(event);
      return event;
    };

    expect(press({ metaKey: true }).defaultPrevented).toBe(true);
    press({ ctrlKey: true });
    press({ metaKey: true, altKey: true });
    press({});
    expect(open).toHaveBeenCalledTimes(2);

    isActive.value = false;
    expect(press({ metaKey: true }).defaultPrevented).toBe(false);
    expect(open).toHaveBeenCalledTimes(2);
  });
});

describe("the quick jump's focus", () => {
  it("gives the focus back to the element that had it when Escape or Tab closes it, points its field at the active row, and leaves the focus to the canvas after Enter (fails when closing drops the focus on the page)", async () => {
    const open = ref(false);
    const select = vi.fn();
    const host = await mount(() =>
      h("div", [
        h("button", { "data-before": "" }, "before"),
        h(ComponentsQuickJump, {
          items: ITEMS,
          open: open.value,
          "onUpdate:open": (next: boolean) => (open.value = next),
          onSelect: select,
        }),
      ]),
    );
    const before = host.querySelector<HTMLElement>("[data-before]");
    const field = () =>
      host.querySelector<HTMLInputElement>("[data-dms-quick-jump-input]");

    for (const key of ["Escape", "Tab"]) {
      before?.focus();
      open.value = true;
      await nextTick();
      await nextTick();
      expect(document.activeElement).toBe(field());
      field()?.dispatchEvent(new KeyboardEvent("keydown", { key }));
      await nextTick();
      expect(open.value).toBe(false);
      expect(document.activeElement).toBe(before);
    }

    before?.focus();
    open.value = true;
    await nextTick();
    await nextTick();
    const input = field();
    if (!input) throw new Error("no field");
    input.value = "kpi";
    input.dispatchEvent(new Event("input"));
    await nextTick();
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown" }));
    await nextTick();
    const active = input.getAttribute("aria-activedescendant");
    expect(
      active &&
        host
          .querySelector(`[id="${active}"]`)
          ?.getAttribute("data-dms-quick-jump-item"),
    ).toBe("composition:kpi-revenue-tile");
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    await nextTick();
    expect(select).toHaveBeenCalledWith("composition:kpi-revenue-tile");
    expect(document.activeElement).not.toBe(before);
  });
});
