// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { clearMockupCaptures } from "../layers/dms-ui/app/entries/utils/mockupCaptures";
import {
  type CustomerFileWindow,
  type CustomerStudio,
  mountCustomerStudio,
  openCustomerFile,
} from "./helpers/customer-file";
import { defined } from "./helpers/defined";
import { overviewPages } from "./helpers/mockup-overview";
import { flush } from "./helpers/mockup-runtime";

const PHONE_CANVAS = { width: 390, height: 500 };

let studio: CustomerStudio;
let file: CustomerFileWindow;

afterEach(() => {
  studio.viewer.unmount();
  document.body.replaceChildren();
  clearMockupCaptures("demo");
  localStorage.clear();
  vi.unstubAllGlobals();
});

it("fits a step's longest text inside the canvas on a phone's first view (fails when the fit leaves out the texts above the frames, and the header hides their first lines)", async () => {
  studio = await mountCustomerStudio({
    state: {
      pages: overviewPages(1),
      flows: [
        {
          id: "long",
          role: "Seller",
          chapter: "Selling",
          title: "Long step",
          description: "",
          steps: [{ page: "p1", text: "word ".repeat(60) }],
        },
      ],
    },
  });
  file = await openCustomerFile(
    defined(await studio.exportTo("studio@example.com")),
    "phone",
  );
  const measures: ((entries: unknown[]) => void)[] = [];
  Object.defineProperty(file.window.window, "ResizeObserver", {
    value: class {
      constructor(measure: (entries: unknown[]) => void) {
        measures.push(measure);
      }
      observe(): void {}
      disconnect(): void {}
    },
  });

  await file.press("All pages");
  await file.press("Flows");
  for (const measure of measures) measure([{ contentRect: PHONE_CANVAS }]);
  await flush();

  const world = defined(file.find(".cf-world")).getAttribute("style") ?? "";
  const [, y, zoom] = /, (-?[\d.]+)px\) scale\(([\d.]+)\)/.exec(world) ?? [];
  const nineLinesAtFourTimes = 9 * 24 * 4;
  expect(Number(y)).toBeGreaterThanOrEqual(nineLinesAtFourTimes * Number(zoom));
});

it("keeps every step of a fitted flow in view when the canvas resizes, as the comments opening beside it does (fails when a resize after a fit goes back to the first steps at the opening zoom)", async () => {
  studio = await mountCustomerStudio({
    state: {
      pages: overviewPages(8),
      flows: [
        {
          id: "long",
          role: "Seller",
          chapter: "Selling",
          title: "Eight steps",
          description: "",
          steps: overviewPages(8).map(({ id }) => ({ page: id, text: id })),
        },
      ],
    },
  });
  file = await openCustomerFile(
    defined(await studio.exportTo("studio@example.com")),
  );
  const measures: ((entries: unknown[]) => void)[] = [];
  Object.defineProperty(file.window.window, "ResizeObserver", {
    value: class {
      constructor(measure: (entries: unknown[]) => void) {
        measures.push(measure);
      }
      observe(): void {}
      disconnect(): void {}
    },
  });
  const resize = async (width: number) => {
    for (const measure of measures) {
      measure([{ contentRect: { width, height: 800 } }]);
    }
    await flush();
  };
  const zoom = () =>
    Number(
      /scale\(([\d.]+)\)/.exec(
        defined(file.find(".cf-world")).getAttribute("style") ?? "",
      )?.[1],
    );

  await file.press("All pages");
  await file.press("Flows");
  await resize(1200);
  const opening = zoom();
  await file.press("Fit to the screen");
  await resize(900);

  expect(opening).toBe(0.2);
  expect(zoom()).toBeLessThan(opening);
});
