// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  frame,
  mountSketch,
  PAGE_LINK,
  settle,
  useSketchHost,
} from "./helpers/sketch-frame-host";

useSketchHost();

describe("sketch frame navigation", () => {
  it("keeps a page link opening through the relay beside anchors, SVG references and data images, as a checked sketch holds them (fails when the frame may navigate the dashboard or loses the relay)", async () => {
    mountSketch({
      html: `${PAGE_LINK}<a href="#totals">Totals</a><svg><a href="#top"><use href="#icon"/></a><image href="data:image/png;base64,AA=="/></svg>`,
      height: 120,
    });
    await settle();
    expect(frame()?.getAttribute("sandbox")).toBe("allow-scripts");
  });

  it.each([
    [
      "a link to another site opened in the dashboard",
      '<a href="https://example.invalid/" target="_top">Out</a>',
    ],
    [
      "a link to another site in another window",
      '<a href="https://example.invalid/" target="dashboard">Out</a>',
    ],
    [
      "a link to another site opened in the frame",
      '<a href="https://example.invalid/">Out</a>',
    ],
    [
      "a page of the mockup on another site",
      '<a href="https://example.invalid/mockup?name=demo&amp;page=x" target="_top">Out</a>',
    ],
    [
      "an area of an image map",
      '<map name="m"><area href="https://example.invalid/" target="_top"></map>',
    ],
    [
      "an SVG link",
      '<svg><a xlink:href="https://example.invalid/" target="_top"><text>Out</text></a></svg>',
    ],
    [
      "an SVG animation of a link",
      '<svg><a href="#top"><set attributeName="href" to="https://example.invalid/"/><text>Out</text></a></svg>',
    ],
    [
      "a base target",
      '<base target="_top"><a href="https://example.invalid/">Out</a>',
    ],
    [
      "a refresh",
      '<meta http-equiv="refresh" content="0;url=https://example.invalid/">',
    ],
    [
      "a frame of its own",
      `<iframe srcdoc="<a href='https://example.invalid/' target='_top'>Out</a>"></iframe>`,
    ],
    [
      "a declarative shadow root",
      '<div><template shadowrootmode="open"><a href="https://example.invalid/" target="_top">Out</a></template></div>',
    ],
  ])(
    "grants a sketch holding %s beside a page link no navigation of the dashboard at all (fails when one page link opens the frame to every way out)",
    async (_, markup) => {
      mountSketch({ html: `${PAGE_LINK}${markup}`, height: 120 });
      await settle();
      expect(frame()?.getAttribute("sandbox")).not.toContain("navigation");
    },
  );

  it("grants no navigation to a sketch whose style sheet ends its style element to write a way out (fails when only the sketch's body is read)", async () => {
    mountSketch({
      html: `${PAGE_LINK}<a href="https://example.invalid/">Out</a>`,
      css: "</style><base target=_top><style>",
      height: 120,
    });
    await settle();
    expect(frame()?.getAttribute("sandbox")).not.toContain("navigation");
  });
});
