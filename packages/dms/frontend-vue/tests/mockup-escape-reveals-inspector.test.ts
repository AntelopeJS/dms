// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { createApp, ref } from "vue";
import { useMockupViewerShortcuts } from "../layers/dms-ui/app/build/composables/block-preview/useMockupViewerShortcuts";

describe("Escape from a selected item", () => {
  it("steps back to its block and reopens an Inspector the user closed (fails when Escape leaves the Inspector closed)", () => {
    const reveal = vi.fn();
    const itemSelection = ref<string | undefined>("item-0");
    const selection = ref<string | undefined>("/pages/0/tree/0");
    const shortcuts = createApp({
      setup() {
        // SAFETY: the composable reads only the fields given here on an Escape.
        return useMockupViewerShortcuts({
          editing: {
            itemSelection,
            selection,
            cancelPlacing: () => false,
          },
          pins: { cancel: () => false },
          panels: { reveal },
          history: { backToCurrent: () => undefined },
          overview: {},
          isOverview: ref(false),
          isDatabase: ref(false),
          isReadOnly: ref(false),
          isPreviewing: ref(false),
        } as never);
      },
      render: () => null,
    });
    const host = document.createElement("div");
    let run: ((event: KeyboardEvent) => boolean) | undefined;
    shortcuts.mixin({
      created(this: { $?: { setupState?: { run?: typeof run } } }) {
        run = this.$?.setupState?.run;
      },
    });
    shortcuts.mount(host);

    run?.(new KeyboardEvent("keydown", { key: "Escape" }));

    expect(itemSelection.value).toBeUndefined();
    expect(selection.value).toBe("/pages/0/tree/0");
    expect(reveal).toHaveBeenCalledWith("right");
    shortcuts.unmount();
  });
});
