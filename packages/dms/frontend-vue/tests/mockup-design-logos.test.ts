// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DesignDocument } from "../layers/dms-ui/app/entries/utils/designSystem";
import { fakeDesign } from "./helpers/mockup-design-backend";
import {
  flush,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { UColorPicker } from "./helpers/mockup-ui-stand-ins";

let runtime: MockupRuntime;
let viewer: MountedViewer;

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);
const findAll = (selector: string) => [
  ...viewer.host.querySelectorAll<HTMLElement>(selector),
];
const keysOf = (scope: string) =>
  findAll(`${scope} [data-dms-design-logo-tile]`).map((tile) =>
    tile.getAttribute("data-dms-design-logo-tile"),
  );

const INSPECTOR = "[data-dms-design-logo]";
const BOARD = '[data-dms-design-group="logos"]';

const EMPTY: DesignDocument = {
  theme: {},
  tokens: { base: {}, light: {}, dark: {} },
};

/** A design whose full logo has a light file only, as the dashboard serves it below. */
const FULL_ONLY: DesignDocument = {
  ...EMPTY,
  theme: { brand: { logo: { default: { light: "brand/full-light.svg" } } } },
};

/** What the dashboard's app config serves for {@link FULL_ONLY}: the folded sidebar falls back to the full logo. */
const SERVED = {
  logo: {
    alt: "Helio",
    default: { light: "/brand/full-light.svg", dark: "/brand/full-light.svg" },
    collapsed: {
      light: "/brand/full-light.svg",
      dark: "/brand/full-light.svg",
    },
  },
};

async function settle(): Promise<void> {
  for (let round = 0; round < 5; round += 1) await flush();
}

async function openDesign(document: DesignDocument, branding = {}) {
  runtime = stubMockupRuntime({ design: fakeDesign(document) });
  vi.stubGlobal("useDmsAppConfig", () => ({ branding }));
  viewer = await mountViewer({ UColorPicker });
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  await settle();
  find(
    '[data-dms-mockup-mode-switch] [aria-label="dms.mockup.mode_design"]',
  )?.click();
  await settle();
}

function fileInput(selector: string): HTMLInputElement {
  const input = find(selector);
  if (!(input instanceof HTMLInputElement)) throw new Error(`no ${selector}`);
  return input;
}

async function pick(selector: string, file: File): Promise<void> {
  const input = fileInput(selector);
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await settle();
}

const picture = (name: string, type: string) =>
  new File([new Uint8Array([1, 2, 3])], name, { type });

const dropOf = (scope: string, key: string) =>
  `${scope} [data-dms-design-logo-drop="${key}"]`;

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("the logos of the Design system mode", () => {
  it("edits every logo slot in the inspector: the full and the folded logo in light and dark, then the e-mail one in light only (fails when a slot has no tile)", async () => {
    await openDesign(EMPTY);

    expect(keysOf(INSPECTOR)).toEqual([
      "default.light",
      "default.dark",
      "collapsed.light",
      "collapsed.dark",
      "email.light",
    ]);
    expect(find(INSPECTOR)?.textContent).not.toContain("logo_hint");
  });

  it("shows the four sidebar logos on the board above the colours, each on its own scheme's background whatever the canvas's, and no thumbnail in its header (fails when a dark tile takes the canvas's scheme)", async () => {
    await openDesign(EMPTY);

    expect(
      findAll("[data-dms-design-board] [data-dms-design-group]").map((group) =>
        group.getAttribute("data-dms-design-group"),
      ),
    ).toEqual([
      "brand",
      "logos",
      "colours",
      "shape",
      "typography",
      "components",
    ]);
    expect(keysOf(BOARD)).toEqual([
      "default.light",
      "default.dark",
      "collapsed.light",
      "collapsed.dark",
    ]);
    expect(
      findAll(`${BOARD} [data-dms-design-logo-drop]`).map((zone) =>
        zone.classList.contains("dark"),
      ),
    ).toEqual([false, true, false, true]);
    expect(find("[data-dms-design-board]")?.classList.contains("dark")).toBe(
      false,
    );
    expect(find("[data-dms-design-board-logo]")).toBeNull();
  });

  it("draws the full logo, dimmed, in the tiles that follow it, and says what they follow (fails when a following tile is empty or says light for the full logo)", async () => {
    await openDesign(FULL_ONLY, SERVED);

    const folded = `${BOARD} [data-dms-design-logo-tile="collapsed.light"]`;
    const image = find(`${folded} img`);
    expect(image?.getAttribute("src")).toBe("/brand/full-light.svg");
    expect(image?.classList.contains("opacity-60")).toBe(true);
    expect(
      find(`${folded} [data-dms-design-logo-follows]`)?.textContent,
    ).toContain("logo_follows_full");

    const dark = `${BOARD} [data-dms-design-logo-tile="default.dark"]`;
    expect(
      find(`${dark} [data-dms-design-logo-follows]`)?.textContent,
    ).toContain("logo_follows_light");
    const own = find(
      `${BOARD} [data-dms-design-logo-tile="default.light"] img`,
    );
    expect(own?.classList.contains("opacity-60")).toBe(false);
    expect(
      find(
        `${BOARD} [data-dms-design-logo-tile="default.light"]`,
      )?.querySelector("[data-dms-design-logo-follows]"),
    ).toBeNull();
  });

  it("shows the empty upload state in every board tile of a project with no logo (fails when a tile draws the DMS logo)", async () => {
    await openDesign(EMPTY);

    expect(findAll(`${BOARD} img`)).toHaveLength(0);
    expect(findAll(`${BOARD} [data-dms-design-logo-drop]`)).toHaveLength(4);
  });
});

describe("a logo picked in the Design system mode", () => {
  it("writes the file picked in a tile to the slot and scheme of that tile (fails when every upload goes to the full slot)", async () => {
    await openDesign(FULL_ONLY, SERVED);

    await pick(
      `${dropOf(INSPECTOR, "collapsed.light")} input`,
      picture("icon.png", "image/png"),
    );

    const uploads = runtime.design.writes.at(-1)?.uploads;
    expect(uploads).toEqual([
      expect.objectContaining({
        slot: "collapsed",
        mode: "light",
        contentType: "image/png",
      }),
    ]);
  });

  it("writes through the same path from the board as from the panel (fails when a board tile only opens a picker)", async () => {
    await openDesign(FULL_ONLY, SERVED);

    await pick(
      `${dropOf(BOARD, "default.dark")} input`,
      picture("full-dark.svg", "image/svg+xml"),
    );

    expect(runtime.design.writes.at(-1)?.uploads).toEqual([
      expect.objectContaining({ slot: "default", mode: "dark" }),
    ]);
    expect(runtime.design.document.theme.brand).toMatchObject({
      logo: { default: { light: "brand/full-light.svg" } },
    });
  });

  it("leaves the dark tile of a slot with no light logo disabled, and sends no dark-only write the builder refuses (fails when the panel offers a write the builder refuses)", async () => {
    await openDesign(FULL_ONLY, SERVED);

    for (const scope of [INSPECTOR, BOARD]) {
      expect(
        fileInput(`${dropOf(scope, "collapsed.dark")} input`).disabled,
      ).toBe(true);
      expect(fileInput(`${dropOf(scope, "default.dark")} input`).disabled).toBe(
        false,
      );
    }
    expect(
      runtime.design.writes.filter((write) => write.uploads?.length),
    ).toEqual([]);
  });

  it("takes a PNG or a JPEG for the e-mail logo and any image for the others (fails when the e-mail tile offers SVG, which mail clients drop)", async () => {
    await openDesign(EMPTY);

    const accept = (key: string) =>
      find(`${dropOf(INSPECTOR, key)} input`)?.getAttribute("accept");
    expect(accept("email.light")).toBe("image/png,image/jpeg");
    expect(accept("default.light")).toContain("image/svg+xml");
  });

  it("offers to remove the logo of a tile that has a file of its own, and only that one (fails when a following tile offers to remove another slot's logo)", async () => {
    vi.stubGlobal("fetch", async () => ({
      blob: async () =>
        new Blob([new Uint8Array([1])], { type: "image/svg+xml" }),
    }));
    await openDesign(FULL_ONLY, SERVED);

    const removable = findAll(`${INSPECTOR} [data-dms-design-logo-remove]`).map(
      (button) => button.getAttribute("data-dms-design-logo-remove"),
    );
    expect(removable).toEqual(["default.light"]);

    find(`${INSPECTOR} [data-dms-design-logo-remove="default.light"]`)?.click();
    await settle();

    expect(runtime.design.writes.at(-1)?.theme).toEqual({
      brand: { logo: { default: null } },
    });
  });
});
