// @vitest-environment jsdom
/**
 * The playground's own table display (`TaskCardsDisplay`): what it draws
 * while the list is read, and opening a card from the keyboard.
 *
 * @packageDocumentation
 */
import "./helpers/table-runtime";
import { computed, createApp, h, ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UButton } from "./helpers/mockup-ui-stubs";
import { defined } from "./helpers/defined";

const ROW = { _id: "task-1", name: "Site survey" };
const EMPTY_STATE = "output";
const SKELETON = ':scope > div > [aria-hidden="true"]';
const edit = vi.fn();
let unmount: (() => void) | undefined;

beforeEach(() => {
  edit.mockClear();
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("h", h);
  vi.stubGlobal("useI18n", () => ({ locale: ref("en-GB"), t: String }));
  vi.stubGlobal("useTranslation", () => ({ processI18n: String }));
  vi.stubGlobal("useDataTypes", () => ({ getDataType: () => undefined }));
});

afterEach(() => {
  unmount?.();
  vi.unstubAllGlobals();
});

interface DisplayState {
  items?: (typeof ROW)[];
  loading?: boolean;
  firstPageLoading?: boolean;
  canEdit?: boolean;
}

async function mountCards({
  items = [],
  loading = false,
  firstPageLoading = false,
  canEdit = true,
}: DisplayState): Promise<HTMLElement> {
  const { default: TaskCardsDisplay } =
    await import("../../playground/frontend-vue/app/components/TaskCardsDisplay.vue");
  const context = {
    items,
    columns: [],
    loading,
    firstPageLoading,
    pagination: { pageSize: 10 },
    labelKey: "name",
    rowIdKey: "_id",
    selection: { isSelected: () => false, toggle: () => {} },
    actions: {
      canAdd: true,
      canEdit,
      canDelete: true,
      add: () => {},
      edit,
      delete: () => {},
      customFor: () => [],
      custom: () => {},
    },
  };
  const host = document.createElement("div");
  const app = createApp({
    render: () => h(TaskCardsDisplay, { context }),
  });
  app.config.globalProperties.$t = String;
  app.component("UButton", UButton);
  app.component("UCheckbox", () => null);
  app.component("USkeleton", () => null);
  app.component("DmsEmptyState", () => h("output"));
  app.mount(host);
  unmount = () => app.unmount();
  return host;
}

describe("TaskCardsDisplay", () => {
  it("keeps the empty state while an empty list is read again (fails when any read draws the skeleton)", async () => {
    const reread = await mountCards({ loading: true });
    expect(reread.querySelector(EMPTY_STATE)).not.toBeNull();
    expect(reread.querySelector(SKELETON)).toBeNull();
    unmount?.();

    const first = await mountCards({ loading: true, firstPageLoading: true });
    expect(first.querySelector(EMPTY_STATE)).toBeNull();
    expect(first.querySelector(SKELETON)).not.toBeNull();
  });

  it("opens the focused card with Enter, and not from a button inside it (fails when a card only takes clicks, or takes every Enter)", async () => {
    const host = await mountCards({ items: [ROW] });
    const card = defined(host.querySelector("article"));
    const enter = () =>
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true });
    expect(card.tabIndex).toBe(0);

    defined(card.querySelector("button")).dispatchEvent(enter());
    expect(edit).not.toHaveBeenCalled();

    card.dispatchEvent(enter());
    expect(edit).toHaveBeenCalledExactlyOnceWith(ROW);
  });

  it("is no tab stop for a reader who cannot edit (fails when every card is focusable)", async () => {
    const host = await mountCards({ items: [ROW], canEdit: false });
    expect(defined(host.querySelector("article")).tabIndex).toBe(-1);
  });
});
