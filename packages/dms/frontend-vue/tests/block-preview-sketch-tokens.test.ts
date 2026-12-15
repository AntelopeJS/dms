// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import vocabulary from "./fixtures/dms-design-public";
import {
  buildSketchDocument,
  onDesignApplied,
  sketchTokensCss,
} from "../layers/dms-ui/app/entries/utils/sketch";

describe("sketch tokens", () => {
  const dashboard = new Map([
    ["--ui-primary", "#123456"],
    ["--font-sans", '"Brand</style><script>alert(1)</script>", sans-serif'],
    ["--ui-bg", "red;}body{color:red"],
    ["--ui-color-primary-500", "#654321"],
    ["--dms-sidebar-brand-height", "3rem"],
  ]);
  const read = (variable: string) => dashboard.get(variable) ?? "";

  it("gives the frame each public variable at the dashboard's value, and each --sketch-* alias pointing at it; a frame that keeps the fixed --sketch-* table or copies internal variables fails it", () => {
    const css = sketchTokensCss("dark", read, vocabulary);
    expect(css).toContain("--ui-primary:#123456;");
    expect(css).toContain("--sketch-accent:var(--ui-primary);");
    expect(css).toContain("--sketch-scheme:dark;");
    expect(css).not.toContain("--ui-color-primary-500");
    expect(css).not.toContain("--dms-sidebar-brand-height");
  });

  it("leaves out an unset or unsafe value and escapes < in a font name, so no value ends the style element; a frame that writes the value as read fails it", () => {
    const css = sketchTokensCss("light", read, vocabulary);
    expect(css).not.toMatch(/--ui-bg:/);
    expect(css).not.toMatch(/--ui-text:/);
    const drawn = new DOMParser().parseFromString(
      buildSketchDocument({ html: "<p>x</p>", height: 120 }, css),
      "text/html",
    );
    expect(drawn.querySelectorAll("script")).toHaveLength(0);
    expect(drawn.head.querySelectorAll("style")).toHaveLength(2);
    expect(drawn.head.querySelector("style")?.textContent).toContain(
      '--font-sans:"Brand\\3c /style>\\3c script>alert(1)\\3c /script>", sans-serif;',
    );
  });

  it("draws the frame transparent with no margin or padding, so a sketch's card sits on the page with no band of canvas colour; a base that paints --ui-bg-muted or pads the body fails it", () => {
    const base = new DOMParser()
      .parseFromString(
        buildSketchDocument({ html: "<p>x</p>", height: 120 }, ""),
        "text/html",
      )
      .head.querySelector("style")?.textContent;
    expect(base).toMatch(/html\{[^}]*background:transparent/);
    expect(base).toMatch(/body\{margin:0;padding:0;/);
    expect(base).not.toContain("--ui-bg-muted");
  });

  it("draws a value the sketch marks data-fixture with the sample marker; a base without the marker fails it", () => {
    const drawn = new DOMParser().parseFromString(
      buildSketchDocument(
        { html: "<b data-fixture>1,687</b>", height: 120 },
        "",
      ),
      "text/html",
    );
    expect(drawn.head.querySelector("style")?.textContent).toMatch(
      /\[data-fixture\]\{text-decoration:underline dotted var\(--ui-warning\)/,
    );
    expect(drawn.body.querySelector("b")?.hasAttribute("data-fixture")).toBe(
      true,
    );
  });
});

describe("design updates", () => {
  function fakeUpdates() {
    const listeners = new Map<string, Set<() => void>>();
    return {
      on: (event: string, listener: () => void) => {
        listeners.set(event, (listeners.get(event) ?? new Set()).add(listener));
      },
      emit: (event: string) => {
        for (const listener of listeners.get(event) ?? []) listener();
      },
    };
  }

  it("redraws at the update Vite applies after each dms:design-changed; a redraw at the event itself, before the stylesheet arrives, or at every update fails it", () => {
    const updates = fakeUpdates();
    const redraw = vi.fn();
    onDesignApplied(updates, redraw);
    updates.emit("vite:afterUpdate");
    expect(redraw).not.toHaveBeenCalled();
    updates.emit("dms:design-changed");
    expect(redraw).not.toHaveBeenCalled();
    updates.emit("vite:afterUpdate");
    updates.emit("vite:afterUpdate");
    expect(redraw).toHaveBeenCalledTimes(1);
    updates.emit("dms:design-changed");
    updates.emit("vite:afterUpdate");
    expect(redraw).toHaveBeenCalledTimes(2);
  });
});
