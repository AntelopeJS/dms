// @vitest-environment jsdom
import { createApp, h, ref, type App } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import CanvasToolbar from "../layers/dms-ui/app/components/flow-canvas/CanvasToolbar.vue";
import type { CanvasToolName } from "../layers/dms-ui/app/components/flow-canvas/useCanvasTool";
import { defined } from "./helpers/defined";
import { MOCKUP_UI_STUBS } from "./helpers/mockup-ui-stubs";
import { flush, stubMockupRuntime } from "./helpers/mockup-runtime";

interface Props {
  zoom?: number;
  tool?: CanvasToolName | undefined;
  /** Space held: the owner's `useCanvasTool` turns the Hand on for that time. */
  isSpaceHeld?: boolean;
  canUndo?: boolean;
  canRedo?: boolean;
  fitLabel?: string;
  withSlot?: boolean;
}

/** The history an owner gives, its props left out when it has none. */
const historyOf = ({ canUndo, canRedo }: Props) => ({
  ...(canUndo !== undefined && { canUndo }),
  ...(canRedo !== undefined && { canRedo }),
});

let app: App | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function mountToolbar(props: Props = {}) {
  stubMockupRuntime();
  const camera = {
    zoom: ref(props.zoom ?? 0.8234),
    step: vi.fn<(direction: 1 | -1) => void>(),
    fit: vi.fn<() => void>(),
    reset: vi.fn<() => void>(),
  };
  const tool = ref<CanvasToolName | undefined>(
    "tool" in props ? props.tool : "pointer",
  );
  const undo = vi.fn<() => void>();
  const redo = vi.fn<() => void>();
  app = createApp({
    render: () =>
      h(
        CanvasToolbar,
        {
          camera,
          tool: tool.value,
          "onUpdate:tool": (next: CanvasToolName | undefined) => {
            tool.value = next;
          },
          isHand: tool.value === "hand" || (props.isSpaceHeld ?? false),
          ...historyOf(props),
          fitLabel: props.fitLabel,
          onUndo: undo,
          onRedo: redo,
        },
        props.withSlot
          ? { default: () => h("button", { "data-slot-control": "" }) }
          : undefined,
      ),
  });
  for (const [name, component] of Object.entries(MOCKUP_UI_STUBS)) {
    app.component(name, component);
  }
  const host = document.createElement("div");
  document.body.append(host);
  app.mount(host);
  await flush();
  const find = (selector: string) =>
    defined(host.querySelector<HTMLElement>(selector));
  return { host, find, camera, tool, undo, redo };
}

const ORDER = [
  "[data-dms-canvas-tool-pointer]",
  "[data-dms-canvas-tool-hand]",
  "[data-dms-canvas-undo]",
  "[data-dms-canvas-redo]",
  "[data-slot-control]",
  "[data-dms-canvas-zoom-out]",
  "[data-dms-canvas-zoom-level]",
  "[data-dms-canvas-zoom-in]",
  "[data-dms-canvas-fit]",
];

describe("the shared canvas toolbar", () => {
  it("draws Select and Hand, undo and redo, the view's controls, the zoom and fit in that order, and is marked as chrome (fails when a group moves, the slot lands elsewhere, or a wheel over it would reach the canvas)", async () => {
    const { host, find } = await mountToolbar({
      canUndo: false,
      canRedo: false,
      withSlot: true,
    });

    const all = [...host.querySelectorAll("*")];
    const positions = ORDER.map((selector) => all.indexOf(find(selector)));
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(new Set(positions).size).toBe(ORDER.length);
    const root = find("[data-dms-canvas-toolbar]");
    expect(root.hasAttribute("data-dms-canvas-chrome")).toBe(true);
    expect(root.getAttribute("role")).toBe("toolbar");
  });

  it("shows undo and redo only when the owner gives it a history, and draws no empty slot divider (fails when a canvas without history gets dead buttons)", async () => {
    const { host } = await mountToolbar();

    expect(host.querySelector("[data-dms-canvas-undo]")).toBeNull();
    expect(host.querySelector("[data-dms-canvas-redo]")).toBeNull();
    expect(host.querySelectorAll('[role="separator"]')).toHaveLength(2);
  });

  it("disables undo and redo until they have something to do, and asks the owner on a click (fails when the buttons are wired to the camera or stay on)", async () => {
    const { find, undo, redo } = await mountToolbar({
      canUndo: true,
      canRedo: false,
    });

    find("[data-dms-canvas-undo]").click();
    find("[data-dms-canvas-redo]").click();

    expect(find("[data-dms-canvas-undo]").hasAttribute("disabled")).toBe(false);
    expect(find("[data-dms-canvas-redo]").hasAttribute("disabled")).toBe(true);
    expect(undo).toHaveBeenCalledOnce();
    expect(redo).not.toHaveBeenCalled();
  });

  it("reads the zoom in whole percent, steps by the buttons, resets on the level and fits on the last button (fails when the level is read once, or a button drives another action)", async () => {
    const { find, camera } = await mountToolbar({ zoom: 0.8234 });

    expect(find("[data-dms-canvas-zoom-level]").textContent?.trim()).toBe(
      "82%",
    );
    camera.zoom.value = 1.5;
    await flush();
    expect(find("[data-dms-canvas-zoom-level]").textContent?.trim()).toBe(
      "150%",
    );
    find("[data-dms-canvas-zoom-out]").click();
    find("[data-dms-canvas-zoom-in]").click();
    find("[data-dms-canvas-zoom-level]").click();
    find("[data-dms-canvas-fit]").click();

    expect(camera.step.mock.calls).toEqual([[-1], [1]]);
    expect(camera.reset).toHaveBeenCalledOnce();
    expect(camera.fit).toHaveBeenCalledOnce();
  });

  it("chooses the tool through its model, and shows the Hand as chosen while Space is held (fails when a click changes nothing or Space does not light the Hand)", async () => {
    const { find, tool } = await mountToolbar();
    expect(
      find("[data-dms-canvas-tool-pointer]").getAttribute("aria-pressed"),
    ).toBe("true");

    find("[data-dms-canvas-tool-hand]").click();
    await flush();

    expect(tool.value).toBe("hand");
    expect(
      find("[data-dms-canvas-tool-hand]").getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      find("[data-dms-canvas-tool-pointer]").getAttribute("aria-pressed"),
    ).toBe("false");
  });

  it("lights the Hand while Space is held over Select, and neither tool while the view's own tool is armed (fails when Select stays lit under Space or under Comment)", async () => {
    const held = await mountToolbar({ isSpaceHeld: true });
    expect(
      held.find("[data-dms-canvas-tool-hand]").getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      held.find("[data-dms-canvas-tool-pointer]").getAttribute("aria-pressed"),
    ).toBe("false");
    app?.unmount();

    const armed = await mountToolbar({ tool: undefined });
    expect(
      armed.find("[data-dms-canvas-tool-hand]").getAttribute("aria-pressed"),
    ).toBe("false");
    expect(
      armed.find("[data-dms-canvas-tool-pointer]").getAttribute("aria-pressed"),
    ).toBe("false");
  });

  it("carries the shortcut keys of CANVAS_KEYS in its tooltips, and names the fit button as the view says (fails when a tooltip has no keys or the fit label is ignored)", async () => {
    const { host, find } = await mountToolbar({
      canUndo: true,
      canRedo: true,
      fitLabel: "Fit every page",
    });
    const kbds = (selector: string): string[] => {
      const raw = find(selector)
        .closest("[data-tooltip-kbds]")
        ?.getAttribute("data-tooltip-kbds");
      const parsed: unknown = JSON.parse(raw ?? "[]");
      return Array.isArray(parsed) ? parsed.map(String) : [];
    };

    expect(kbds("[data-dms-canvas-tool-pointer]")).toEqual(["V"]);
    expect(kbds("[data-dms-canvas-tool-hand]")).toEqual(["H"]);
    expect(kbds("[data-dms-canvas-undo]")).toEqual(["Ctrl", "Z"]);
    expect(kbds("[data-dms-canvas-redo]")).toEqual(["Ctrl", "Shift", "Z"]);
    expect(kbds("[data-dms-canvas-fit]")).toEqual(["Shift", "1"]);
    expect(kbds("[data-dms-canvas-zoom-level]")).toEqual(["Shift", "0"]);
    expect(find("[data-dms-canvas-fit]").getAttribute("aria-label")).toBe(
      "Fit every page",
    );
    expect(
      host
        .querySelector("[data-dms-canvas-zoom-out]")
        ?.getAttribute("aria-label"),
    ).toBe("dms.flow_canvas.zoom_out");
  });
});
