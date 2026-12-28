// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  mountFlowCanvas,
  type MountedFlowCanvas,
} from "./helpers/canvas-input-engines";
import { defined } from "./helpers/defined";
import { flush } from "./helpers/mockup-runtime";

const VIEW = { width: 800, height: 600 };
const NODE = { width: 100, height: 40 };

let canvas: MountedFlowCanvas;

beforeEach(async () => {
  canvas = await mountFlowCanvas();
  const store = canvas.store();
  Object.assign(store.dimensions, VIEW);
  for (const node of store.nodes) {
    node.dimensions = { ...NODE };
    node.handleBounds = { source: null, target: null };
  }
  await flush();
});

afterEach(() => {
  canvas.harness.unmount();
});

const minimap = () =>
  defined(canvas.host.querySelector<SVGElement>(".vue-flow__minimap svg"));
const rectangle = (id: string) =>
  defined(minimap().querySelector<SVGElement>(`rect[id="${id}"]`));
const placeOf = (id: string) =>
  ["x", "y", "width", "height"].map((name) =>
    Number(rectangle(id).getAttribute(name)),
  );
const cover = () => canvas.host.querySelector("[data-dms-canvas-dragged]");

function mouse(type: string, movement = { x: 0, y: 0 }, button = 0) {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button,
    clientX: movement.x,
    clientY: movement.y,
  });
  Object.defineProperties(event, {
    view: { value: window },
    movementX: { value: movement.x },
    movementY: { value: movement.y },
  });
  return event;
}

describe("the minimap of a flow canvas", () => {
  it("is named in the user's language (fails on the library's English name)", () => {
    expect(minimap().querySelector("title")?.textContent).toBe(
      "dms.flow_canvas.minimap",
    );
  });

  it("draws each node where it is, and follows the one that moves, comes or hides (fails when the drawing is kept from before)", async () => {
    expect(placeOf("users")).toEqual([40, 40, 100, 40]);
    expect(placeOf("orders")).toEqual([400, 200, 100, 40]);

    canvas.store().updateNode("users", { position: { x: 70, y: 90 } });
    await flush();
    expect(placeOf("users")).toEqual([70, 90, 100, 40]);
    expect(placeOf("orders")).toEqual([400, 200, 100, 40]);

    canvas.store().updateNode("orders", { hidden: true });
    await flush();
    expect(minimap().querySelectorAll("rect")).toHaveLength(1);
  });

  it("carries the view with a drag, as far on the graph as the pointer went on the minimap (fails when the drag pans by canvas pixels, or on after the release)", async () => {
    const worldPerPixel = Math.max(
      VIEW.width / Number(minimap().getAttribute("width")),
      VIEW.height / Number(minimap().getAttribute("height")),
    );

    rectangle("users").dispatchEvent(mouse("mousedown"));
    window.dispatchEvent(mouse("mousemove", { x: 10, y: -4 }));
    window.dispatchEvent(mouse("mouseup"));
    window.dispatchEvent(mouse("mousemove", { x: 50, y: 50 }));
    await flush();

    expect(canvas.harness.camera().x).toBeCloseTo(-10 * worldPerPixel);
    expect(canvas.harness.camera().y).toBeCloseTo(4 * worldPerPixel);
  });

  it("tells of a click on a node, and not of the one that ends a drag (fails when the node's events are dropped or a drag clicks)", () => {
    const clicked = vi.fn<(id: string) => void>();
    canvas.store().onMiniMapNodeClick(({ node }) => clicked(node.id));

    rectangle("orders").dispatchEvent(mouse("mousedown"));
    window.dispatchEvent(mouse("mousemove"));
    window.dispatchEvent(mouse("mouseup"));
    rectangle("orders").dispatchEvent(mouse("click"));
    expect(clicked.mock.calls).toEqual([["orders"]]);

    rectangle("orders").dispatchEvent(mouse("mousedown"));
    window.dispatchEvent(mouse("mousemove", { x: 10, y: 0 }));
    window.dispatchEvent(mouse("mouseup"));
    rectangle("orders").dispatchEvent(mouse("click"));
    expect(clicked).toHaveBeenCalledOnce();
  });
});

describe("the cover over a flow canvas while a drag moves it", () => {
  it.each([
    ["the canvas", ".vue-flow__viewport", 1],
    ["a node", '.vue-flow__node[data-id="users"]', 0],
  ])(
    "is there while the pointer moves %s, gone at the release, and never for a press alone (fails when it takes the press or stays over the graph)",
    async (_moved, selector, button) => {
      const pressed = defined(canvas.host.querySelector<HTMLElement>(selector));
      pressed.dispatchEvent(mouse("mousedown", { x: 0, y: 0 }, button));
      await flush();
      expect(cover()).toBeNull();

      window.dispatchEvent(mouse("mousemove", { x: 20, y: 20 }));
      window.dispatchEvent(mouse("mousemove", { x: 40, y: 40 }));
      await flush();
      expect(cover()).not.toBeNull();

      window.dispatchEvent(mouse("mouseup", { x: 0, y: 0 }, button));
      await flush();
      expect(cover()).toBeNull();
    },
  );
});
