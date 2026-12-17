// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { defined } from "./helpers/defined";
import { fakeDesign } from "./helpers/mockup-design-backend";
import {
  flush,
  mockupPage,
  mockupState,
  mountViewer,
  rendered,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { flushLoaded } from "./helpers/mockup-viewer-parts";
import { captureKey } from "../layers/dms-ui/app/entries/utils/mockupCaptures";
import type { MockupPageState } from "../layers/dms-ui/app/entries/utils/mockup";

type Mode = "light" | "dark";

const OTHER: Record<Mode, Mode> = { light: "dark", dark: "light" };

let viewer: MountedViewer;

const find = (selector: string) =>
  viewer.host.querySelector<HTMLButtonElement>(selector);
const themeOf = () => rendered(viewer.posted).at(-1)?.theme;

/**
 * The viewer of a mockup whose design system supports `modes`, its open page
 * naming `pageTheme` as its own theme, if any, in a dashboard whose own color
 * mode is `chrome`, which the canvas starts in.
 */
async function mountWith(
  modes: readonly Mode[],
  pageTheme?: Mode,
  chrome: Mode = "light",
): Promise<void> {
  const design = fakeDesign();
  design.colorModes = modes;
  stubMockupRuntime({ design });
  document.documentElement.classList.toggle("dark", chrome === "dark");
  await flush();
  viewer = await mountViewer();
  const page = {
    ...mockupPage(),
    options: { locale: "fr", ...(pageTheme && { theme: pageTheme }) },
  };
  await viewer.publish("state", mockupState({ pages: [page] }));
  await viewer.say({ type: "ready" });
  await flushLoaded();
  await flush();
}

async function pressShiftD(): Promise<void> {
  window.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "D",
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    }),
  );
  await flush();
}

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
  document.documentElement.classList.remove("dark");
});

describe("a mockup whose design system supports one mode", () => {
  it.each<Mode>(["dark", "light"])(
    "draws the page in the %s mode, over its own theme and over a canvas picked in the other mode (fails when the page's theme or the canvas pick wins over the design system)",
    async (only) => {
      await mountWith([only], OTHER[only], OTHER[only]);

      expect(themeOf()).toBe(only);
    },
  );

  it.each<Mode>(["dark", "light"])(
    "draws a page that names no theme in the %s mode, though the dashboard and so the canvas started in the other (fails when the canvas keeps its own pick)",
    async (only) => {
      await mountWith([only], undefined, OTHER[only]);

      expect(themeOf()).toBe(only);
      expect(
        find("[data-dms-canvas-scheme]")?.getAttribute(
          "data-dms-canvas-scheme",
        ),
      ).toBe(only);
    },
  );

  it.each<Mode>(["dark", "light"])(
    "disables the canvas scheme tool, pressed on the %s mode, and says why (fails when the tool stays usable or gives no reason)",
    async (only) => {
      await mountWith([only], undefined, OTHER[only]);

      const tool = defined(find("[data-dms-canvas-scheme]"));
      expect(tool.disabled).toBe(true);
      expect(tool.getAttribute("aria-pressed")).toBe(String(only === "dark"));
      expect(tool.closest("[data-tooltip]")?.getAttribute("data-tooltip")).toBe(
        `dms.mockup.canvas_fixed_${only}`,
      );
    },
  );

  it.each<Mode>(["dark", "light"])(
    "disables the chip's light and dark control and gives the %s-only reason beside it (fails when the chip's control still moves the canvas or says nothing)",
    async (only) => {
      await mountWith([only], undefined, OTHER[only]);

      defined(find("[data-dms-design-chip]")).click();
      await flush();

      const panel = defined(
        document.body.querySelector("[data-dms-design-chip-panel]"),
      );
      expect(
        panel.querySelector("[aria-disabled]")?.getAttribute("aria-disabled"),
      ).toBe("true");
      expect(
        panel.querySelector("[data-dms-design-scheme-reason]")?.textContent,
      ).toContain(`dms.mockup.canvas_fixed_${only}`);
    },
  );

  it("leaves the canvas where it is on Shift+D, and the page drawn in the only mode (fails when the shortcut still moves the canvas)", async () => {
    await mountWith(["dark"], "light", "light");

    await pressShiftD();

    expect(themeOf()).toBe("dark");
    expect(
      find("[data-dms-canvas-scheme]")?.getAttribute("data-dms-canvas-scheme"),
    ).toBe("dark");
  });
});

describe("a mockup whose design system supports both modes", () => {
  it("keeps the page's own theme over the canvas pick, and the canvas tool free with no reason (fails when the design system fixes a mode it does not)", async () => {
    await mountWith(["light", "dark"], "light");
    const tool = defined(find("[data-dms-canvas-scheme]"));

    await pressShiftD();

    expect(themeOf()).toBe("light");
    expect(tool.disabled).toBe(false);
    expect(
      tool.closest("[data-tooltip]")?.getAttribute("data-tooltip"),
    ).not.toContain("canvas_fixed");
    expect(tool.getAttribute("aria-pressed")).toBe("true");
  });

  it("leaves the chip's light and dark control enabled, with no reason (fails when the control is disabled without a fixed mode)", async () => {
    await mountWith(["light", "dark"]);

    defined(find("[data-dms-design-chip]")).click();
    await flush();

    const panel = defined(
      document.body.querySelector("[data-dms-design-chip-panel]"),
    );
    expect(panel.querySelector("[aria-disabled]")).toBeNull();
    expect(panel.querySelector("[data-dms-design-scheme-reason]")).toBeNull();
  });

  it("follows the canvas pick for a page that names no theme (fails when a both-mode system pins the canvas)", async () => {
    await mountWith(["light", "dark"]);
    expect(themeOf()).toBe("light");

    await pressShiftD();

    expect(themeOf()).toBe("dark");
  });
});

describe("the capture of a page of a mockup whose design system supports one mode", () => {
  const page = (theme?: Mode): MockupPageState => ({
    ...mockupPage(),
    options: { locale: "fr", ...(theme && { theme }) },
  });
  const drawn = (fixedScheme?: Mode) => ({
    fingerprint: "design-1",
    variables: {},
    fixedScheme,
  });

  it("keeps one key whatever the canvas pick and the page's own theme, which all draw the same image (fails when the key follows the pick or the page theme the design system overrides)", () => {
    const themes: Array<Mode | undefined> = [undefined, "light", "dark"];
    const keys = new Set(
      (["light", "dark"] as const).flatMap((scheme) =>
        themes.map((theme) =>
          captureKey(page(theme), "en", drawn("dark"), scheme),
        ),
      ),
    );

    expect(keys.size).toBe(1);
  });

  it("gives another key to the canvas pick of a design system that supports both modes (fails when the key ignores the scheme)", () => {
    expect(captureKey(page(), "en", drawn(), "light")).not.toBe(
      captureKey(page(), "en", drawn(), "dark"),
    );
  });
});
