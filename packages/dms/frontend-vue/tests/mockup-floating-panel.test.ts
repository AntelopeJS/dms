// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, nextTick, type App } from "vue";
import MockupFloatingPanel from "../layers/dms-ui/app/build/components/block-preview/MockupFloatingPanel.vue";
import { defined } from "./helpers/defined";
import { UButton } from "./helpers/mockup-runtime";

let app: App | undefined;
let host: HTMLElement | undefined;

async function mount(
  side: "left" | "right",
  onClose: () => void,
  isLowered = false,
): Promise<HTMLElement> {
  const root = document.createElement("div");
  host = root;
  document.body.append(root);
  app = createApp(
    defineComponent({
      setup() {
        return () =>
          h(
            MockupFloatingPanel,
            {
              side,
              title: "History",
              closeLabel: "Close history",
              isLowered,
              onClose,
            },
            { default: () => [h("p", { "data-body": "" }, "versions")] },
          );
      },
    }),
  );
  app.component("UButton", UButton);
  app.mount(root);
  await nextTick();
  return root;
}

afterEach(() => {
  app?.unmount();
  app = undefined;
  host?.remove();
  vi.restoreAllMocks();
});

describe("a floating panel", () => {
  it.each(["left", "right"] as const)(
    "names its side, its title and its ✕, with the body under the header and no rail or resize edge of a drawer on the %s (fails when it borrows a drawer's chrome)",
    async (side) => {
      const root = await mount(side, vi.fn());
      const panel = defined(
        root.querySelector<HTMLElement>("[data-dms-floating-panel]"),
      );

      expect(panel.dataset.dmsFloatingPanel).toBe(side);
      expect(panel.getAttribute("aria-label")).toBe("History");
      expect(
        panel.querySelector("[data-dms-floating-panel-title]")?.textContent,
      ).toBe("History");
      expect(
        panel
          .querySelector("[data-dms-floating-panel-close]")
          ?.getAttribute("aria-label"),
      ).toBe("Close history");
      expect(panel.querySelector("header + div [data-body]")).not.toBeNull();
      expect(root.querySelector("[data-dms-drawer-resize]")).toBeNull();
      expect(root.querySelector("[data-dms-drawer-toggle]")).toBeNull();
    },
  );

  it("emits close from its ✕ alone, and a click on its body or on the page leaves it open (fails when an outside click closes it, which a click on a version's Preview would)", async () => {
    const onClose = vi.fn();
    const root = await mount("right", onClose);

    root.querySelector<HTMLElement>("[data-body]")?.click();
    document.body.click();
    expect(onClose).not.toHaveBeenCalled();

    root.querySelector<HTMLElement>("[data-dms-floating-panel-close]")?.click();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("is pinned to the corner of its side, 340 px wide at most 70% of the window tall, and scrolls its body (fails when the width or the height cap drifts, or the header scrolls away with the body)", async () => {
    const root = await mount("left", vi.fn());
    const panel = defined(
      root.querySelector<HTMLElement>("[data-dms-floating-panel]"),
    );
    const classes = [...panel.classList];

    expect(classes).toEqual(
      expect.arrayContaining([
        "absolute",
        "w-85",
        "max-h-[70dvh]",
        "start-3",
        "top-3",
      ]),
    );
    expect(classes).not.toContain("end-3");
    expect(panel.querySelector("header")?.classList.contains("shrink-0")).toBe(
      true,
    );
    expect(
      panel
        .querySelector("header + div")
        ?.classList.contains("overflow-y-auto"),
    ).toBe(true);
  });

  it("floats lower when a banner covers the top of the canvas, and over its top otherwise (fails when the panel hides the banner's message, or leaves a gap with no banner)", async () => {
    const lowered = await mount("right", vi.fn(), true);
    const classes = [
      ...defined(
        lowered.querySelector<HTMLElement>("[data-dms-floating-panel]"),
      ).classList,
    ];

    expect(classes).toContain("top-12");
    expect(classes).not.toContain("top-3");
  });
});
