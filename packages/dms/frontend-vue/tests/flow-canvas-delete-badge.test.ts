// @vitest-environment jsdom
import { createApp, h, nextTick, type App } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import FlowCanvas from "../layers/dms-ui/app/components/flow-canvas/FlowCanvas.vue";
import { defined } from "./helpers/defined";

let app: App | undefined;

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
});

async function mountCanvas(
  props: Partial<InstanceType<typeof FlowCanvas>["$props"]>,
) {
  const deleted: string[][] = [];
  app = createApp({
    render: () =>
      h(FlowCanvas, {
        deletableNodes: true,
        grid: false,
        controls: false,
        fitViewOnInit: false,
        nodes: [
          {
            id: "users",
            position: { x: 10, y: 20 },
            data: { label: "Users" },
            selected: true,
          },
        ],
        ...props,
        onDeleteNodes: (ids: string[]) => deleted.push(ids),
      }),
  });
  app.config.globalProperties.$t = (key: string) => key;
  const container = document.createElement("div");
  document.body.append(container);
  app.mount(container);
  await nextTick();
  return { root: defined(container.firstElementChild), deleted };
}

afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const BADGE = ".dms-flow-canvas__delete-button";

describe("flow canvas delete badge", () => {
  it("draws a delete badge on a selected node by default", async () => {
    const { root, deleted } = await mountCanvas({});
    const badge = root.querySelector<HTMLButtonElement>(BADGE);
    expect(badge).not.toBeNull();
    defined(badge).click();
    expect(deleted).toEqual([["users"]]);
  });

  it("hides the badge on request and keeps keyboard deletion", async () => {
    const { root, deleted } = await mountCanvas({ deleteBadge: false });
    expect(root.querySelector(BADGE)).toBeNull();
    root.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete" }));
    expect(deleted).toEqual([["users"]]);
  });

  it("takes the focus and deletes from the keyboard in a dialog that holds the canvas (fails when the dialog keeps the canvas's keys)", async () => {
    const { root, deleted } = await mountCanvas({});
    defined(root.parentElement).setAttribute("role", "dialog");
    defined(root.querySelector(".vue-flow__pane")).dispatchEvent(
      new MouseEvent("pointerdown", { bubbles: true }),
    );
    expect(document.activeElement).toBe(root);
    root.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete" }));
    expect(deleted).toEqual([["users"]]);
  });
});

it("keeps the selected nodes on Backspace while deletion is off (fails when Vue Flow's own delete key removes them from the view)", async () => {
  const { root, deleted } = await mountCanvas({ deletableNodes: false });
  expect(root.querySelector(".vue-flow__node.selected")).not.toBeNull();
  for (const type of ["keydown", "keyup"]) {
    root.dispatchEvent(
      new KeyboardEvent(type, {
        key: "Backspace",
        code: "Backspace",
        bubbles: true,
      }),
    );
    await nextTick();
  }
  expect(root.querySelector(".vue-flow__node")).not.toBeNull();
  expect(deleted).toEqual([]);
});
