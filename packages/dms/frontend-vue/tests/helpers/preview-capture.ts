import { vi } from "vitest";
import { defined } from "./defined";

interface DrawnSvg {
  svg: string;
  width: number;
  height: number;
}

export const drawn: DrawnSvg[] = [];

/** Stands in for the browser's drawing, which jsdom cannot do: it keeps the SVG the capture handed it. */
export async function keepSvg(svg: string, width: number, height: number) {
  drawn.push({ svg, width, height });
  return new Blob([svg], { type: "image/webp" });
}

export const fetched: string[] = [];

export function stubFetch(): void {
  fetched.length = 0;
  vi.stubGlobal("fetch", async (url: string) => {
    fetched.push(url);
    return {
      ok: true,
      blob: async () =>
        new Blob([url], {
          type: url.includes(".png") ? "image/png" : "font/woff2",
        }),
    };
  });
}

/** Gives jsdom what a browser has and a capture reads. */
export function stubBrowser(): void {
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: {
      ready: Promise.resolve(),
      status: "loaded",
      [Symbol.iterator]: () => [][Symbol.iterator](),
    },
  });
  Object.defineProperty(document, "adoptedStyleSheets", {
    configurable: true,
    value: [],
  });
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(
    "data:image/png;base64,CANVAS",
  );
}

/** A frame of `markup`, 1440 by 800 as its page is drawn in the Overview. */
export function frameWith(markup: string): HTMLElement {
  document.body.innerHTML = `<div data-dms-preview-frame>${markup}</div>`;
  const frame = defined(
    document.querySelector<HTMLElement>("[data-dms-preview-frame]"),
  );
  vi.spyOn(frame, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, 1440, 800),
  );
  return frame;
}
