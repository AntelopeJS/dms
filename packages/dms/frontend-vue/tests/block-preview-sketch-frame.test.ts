// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  SKETCH_CSP,
  SKETCH_LINK_RELAY,
} from "../layers/dms-ui/app/entries/utils/sketch";
import {
  frame,
  mountSketch,
  PAGE_LINK_SKETCH,
  settle,
  useSketchHost,
} from "./helpers/sketch-frame-host";

useSketchHost();

describe("sketch frame", () => {
  it("resolves an #anchor inside the frame's own document, not against the dashboard's URL", async () => {
    mountSketch({ html: '<a href="#top">Top</a>', height: 120 });
    await settle();
    const drawn = new DOMParser().parseFromString(
      frame()?.getAttribute("srcdoc") ?? "",
      "text/html",
    );
    expect(drawn.querySelector("a")?.href).toBe("about:srcdoc#top");
  });

  it("is sandboxed with nothing granted and carries the CSP before the sketch", async () => {
    mountSketch({
      html: "<script>alert(1)</script><p>Body</p>",
      css: "p{color:red}",
      height: 200,
    });
    await settle();
    expect(frame()?.getAttribute("sandbox")).toBe("");
    const srcdoc = frame()?.getAttribute("srcdoc") ?? "";
    const csp = srcdoc.indexOf(`content="${SKETCH_CSP}"`);
    expect(csp).toBeGreaterThan(-1);
    expect(csp).toBeLessThan(srcdoc.indexOf("p{color:red}"));
    expect(csp).toBeLessThan(srcdoc.indexOf("<p>Body</p>"));
    expect(frame()?.style.height).toBe("200px");
  });

  it("lets a sketch linking to a page of the mockup run its link relay, and nothing more, its link drawn absolute on the row on screen (fails when the link stays relative to about:srcdoc, the frame may navigate the window, or the sandbox grants more)", async () => {
    mountSketch(PAGE_LINK_SKETCH, { id: 'o"2&x' });
    await settle();
    expect(frame()?.getAttribute("sandbox")).toBe("allow-scripts");
    const drawn = new DOMParser().parseFromString(
      frame()?.getAttribute("srcdoc") ?? "",
      "text/html",
    );
    const link = drawn.querySelector("a");
    expect(link?.href).toBe(
      `${window.location.origin}/mockup?name=demo&page=order-edit&record=o%222%26x`,
    );
    expect(link?.target).toBe("_top");
    expect(
      [...drawn.querySelectorAll("a, script")].map(
        (element) => element.tagName,
      ),
    ).toEqual(["SCRIPT", "A"]);
    expect(drawn.querySelector("script")?.textContent).toBe(SKETCH_LINK_RELAY);
  });

  it("leaves a link's row empty when the page shows none, so the page draws its sample row", async () => {
    mountSketch({
      html: '<a href="/mockup?name=demo&amp;page=order&amp;record={{params.id}}" target="_top">Open</a>',
      height: 120,
    });
    await settle();
    const drawn = new DOMParser().parseFromString(
      frame()?.getAttribute("srcdoc") ?? "",
      "text/html",
    );
    expect(drawn.querySelector("a")?.getAttribute("href")).toBe(
      `${window.location.origin}/mockup?name=demo&page=order&record=`,
    );
  });

  it("follows the dashboard's theme switch", async () => {
    mountSketch({ html: "<p>x</p>", height: 320 });
    await settle();
    expect(frame()?.getAttribute("srcdoc")).toContain("--sketch-scheme:light;");
    document.documentElement.className = "dark";
    await settle();
    expect(frame()?.getAttribute("srcdoc")).toContain("--sketch-scheme:dark;");
  });
});
