// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";
import type { PreviewSketch } from "../layers/dms-ui/app/entries/utils/blockPreview";
import {
  frame,
  host,
  mountSketch,
  mountSketchRef,
  settle,
  useSketchHost,
} from "./helpers/sketch-frame-host";

useSketchHost();

type Observed = { notify: () => void; targets: Element[] };
let observers: Observed[] = [];
let content = 0;

function stubResizeObserver(): void {
  observers = [];
  content = 0;
  vi.stubGlobal(
    "ResizeObserver",
    class implements ResizeObserver {
      private readonly observed: Observed;
      constructor(callback: ResizeObserverCallback) {
        this.observed = { notify: () => callback([], this), targets: [] };
        observers.push(this.observed);
      }
      observe(target: Element): void {
        this.observed.targets.push(target);
      }
      unobserve(target: Element): void {
        this.observed.targets = this.observed.targets.filter(
          (observed) => observed !== target,
        );
      }
      disconnect(): void {
        this.observed.targets = [];
      }
    },
  );
}

const twin = () =>
  host().querySelector<HTMLIFrameElement>(
    "iframe[data-dms-preview-sketch-measure]",
  );

async function load(height: number): Promise<void> {
  content = height;
  const root = twin()?.contentDocument?.documentElement;
  if (!root) throw new Error("no twin document");
  root.getBoundingClientRect = () => new DOMRect(0, 0, 400, content);
  twin()?.dispatchEvent(new Event("load"));
  await nextTick();
}

async function relayout(height: number): Promise<void> {
  content = height;
  for (const observed of observers) {
    if (observed.targets.length > 0) observed.notify();
  }
  await nextTick();
}

describe("sketch frame height", () => {
  beforeEach(stubResizeObserver);

  it("draws the sketch's height until its markup is measured, then the markup's height (fails when the frame keeps the spec's height, leaving an empty band under a short state)", async () => {
    mountSketch({ html: "<p>Short</p>", height: 170 });
    await settle();
    expect(frame()?.style.height).toBe("170px");
    await load(89.4);
    expect(frame()?.style.height).toBe("90px");
  });

  it("grows past the spec's height for a taller state, up to the sketch bound (fails when the spec's height clips the markup or nothing caps it)", async () => {
    mountSketch({ html: "<p>Tall</p>", height: 170 });
    await settle();
    await load(1200);
    expect(frame()?.style.height).toBe("1200px");
    await relayout(5000);
    expect(frame()?.style.height).toBe("3000px");
  });

  it("follows the markup when a new width reflows it (fails when the frame is measured once)", async () => {
    mountSketch({ html: "<p>Wraps</p>", height: 170 });
    await settle();
    await load(90);
    await relayout(140);
    expect(frame()?.style.height).toBe("140px");
  });

  it("keeps its height while a new state loads, then takes the new state's (fails when a state switch drops back to the spec's height or keeps the old state's)", async () => {
    const sketch = ref<PreviewSketch>({ html: "<p>Default</p>", height: 170 });
    mountSketchRef(sketch);
    await settle();
    await load(90);
    sketch.value = { html: "<p>Offline</p><p>Retry</p>", height: 170 };
    await settle();
    expect(twin()?.getAttribute("srcdoc")).toContain("Offline");
    expect(frame()?.style.height).toBe("90px");
    await load(160);
    expect(frame()?.style.height).toBe("160px");
    expect(observers.filter((o) => o.targets.length > 0)).toHaveLength(1);
  });

  it("ignores a document not laid out yet (fails when an empty document collapses the frame)", async () => {
    mountSketch({ html: "<p>x</p>", height: 170 });
    await settle();
    await load(0);
    expect(frame()?.style.height).toBe("170px");
  });

  it("measures on a twin whose viewport never follows the measure, so markup sized on the viewport cannot grow it in a loop (fails when the drawn frame is measured)", async () => {
    mountSketch({
      html: '<a href="/mockup?name=demo&amp;page=p" target="_top">P</a>',
      css: "body{min-height:calc(100vh + 10px)}",
      height: 200,
    });
    await settle();
    await load(210);
    await relayout(210);
    expect(frame()?.style.height).toBe("210px");
    expect(twin()?.style.height).toBe("200px");
    expect(twin()?.getAttribute("srcdoc")).toBe(
      frame()?.getAttribute("srcdoc"),
    );
  });

  it("keeps the drawn frame's sandbox and grants the twin only its document, never scripts, navigation or focus (fails when either frame grants more)", async () => {
    mountSketch({
      html: '<a href="/mockup?name=demo&amp;page=p" target="_top">P</a>',
      height: 200,
    });
    await settle();
    expect(frame()?.getAttribute("sandbox")).toBe("allow-scripts");
    expect(twin()?.getAttribute("sandbox")).toBe("allow-same-origin");
    expect(twin()?.hasAttribute("inert")).toBe(true);
    expect(twin()?.tabIndex).toBe(-1);
    expect(twin()?.parentElement?.getAttribute("aria-hidden")).toBe("true");
  });
});
