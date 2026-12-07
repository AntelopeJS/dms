// @vitest-environment jsdom
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SKETCH_CSP,
  SKETCH_LINK_RELAY,
} from "../layers/dms-ui/app/entries/utils/sketch";
import { previewSketchesFramed } from "../layers/dms-ui/app/entries/composables/block-preview/previewNavigation";
import {
  frame,
  host,
  mountSketch,
  PAGE_LINK_SKETCH,
  settle,
  useSketchHost,
} from "./helpers/sketch-frame-host";

useSketchHost();

describe("sketch links and framing", () => {
  afterEach(() => {
    previewSketchesFramed.value = true;
    Object.defineProperty(window, "parent", {
      value: window,
      configurable: true,
    });
  });

  it("admits no script in the frame but the link relay, by its hash (fails when the relay changes and the CSP still names its old hash, or the CSP admits another script)", () => {
    const hash = createHash("sha256")
      .update(SKETCH_LINK_RELAY)
      .digest("base64");
    const scriptSources = /script-src ([^;]*)/.exec(SKETCH_CSP)?.[1];
    expect(scriptSources).toBe(`'sha256-${hash}'`);
  });

  it("relays a click on a page link to the window holding the frame, in place of following it, and nothing else (fails when the relay lets the link navigate, posts another message, or relays a click off a page link)", async () => {
    const holder = document.createElement("iframe");
    document.body.append(holder);
    const sketch = holder.contentDocument;
    if (!sketch) throw new Error("jsdom drew no frame document");
    sketch.body.innerHTML =
      '<a href="https://dms.test/mockup?name=demo&amp;page=orders" target="_top"><b>Orders</b></a><p>Text</p>';
    const posted: unknown[] = [];
    const receive = (event: MessageEvent) => posted.push(event.data);
    window.addEventListener("message", receive);
    const relay = sketch.createElement("script");
    relay.textContent = SKETCH_LINK_RELAY;
    sketch.body.append(relay);
    const click = (target: Element | null) => {
      const event = new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
      });
      target?.dispatchEvent(event);
      return event.defaultPrevented;
    };

    expect(click(sketch.querySelector("p"))).toBe(false);
    expect(click(sketch.querySelector("b"))).toBe(true);
    await settle();
    window.removeEventListener("message", receive);
    holder.remove();
    expect(posted).toEqual([
      {
        type: "dms-sketch-link",
        href: "https://dms.test/mockup?name=demo&page=orders",
      },
    ]);
  });

  it("opens the linked page in the mockup when the frame's relay reports a click, on the row the link names, and ignores the same message from another window (fails when a sketch link reloads the window, or any window can open a page)", async () => {
    const parent = { postMessage: vi.fn() };
    Object.defineProperty(window, "parent", {
      value: parent,
      configurable: true,
    });
    mountSketch(PAGE_LINK_SKETCH, { id: "o-2" });
    await settle();
    const data = {
      type: "dms-sketch-link",
      href: `${window.location.origin}/mockup?name=demo&page=order-edit&record=o-2`,
    };

    window.dispatchEvent(new MessageEvent("message", { data, source: window }));
    expect(parent.postMessage).not.toHaveBeenCalled();

    window.dispatchEvent(
      new MessageEvent("message", {
        data,
        source: frame()?.contentWindow ?? null,
      }),
    );
    expect(parent.postMessage).toHaveBeenCalledWith(
      {
        channel: "dms-preview",
        type: "navigate",
        id: "order-edit",
        record: "o-2",
      },
      window.location.origin,
    );
  });

  it("draws a sketch bare while the page is previewed: no hatched frame and no New component label (fails when Preview still shows the editing frame)", async () => {
    previewSketchesFramed.value = false;
    mountSketch({ html: "<p>x</p>", height: 320, caption: "Hero idea" });
    await settle();
    const figure = host().querySelector("[data-dms-preview-sketch]");
    expect(figure?.className).not.toContain("outline-dashed");
    expect(host().querySelector("[data-dms-preview-sketch-label]")).toBeNull();
    expect(frame()).not.toBeNull();
  });
});
