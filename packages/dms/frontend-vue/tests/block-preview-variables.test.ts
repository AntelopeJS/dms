// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, shallowRef, type App } from "vue";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import { applySystemLogo } from "../layers/dms-ui/app/entries/composables/block-preview/previewVariables";
import { useBlockPreviewEmbed } from "../layers/dms-ui/app/entries/composables/block-preview/useBlockPreviewEmbed";
import {
  MAX_PREVIEW_VARIABLE_LENGTH,
  MAX_PREVIEW_VARIABLES,
  parsePreviewMessage,
  PREVIEW_CHANNEL,
  type PreviewInboundMessage,
  type PreviewVariables,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import { mountOverviewViewer, overviewDriver } from "./helpers/mockup-overview";
import {
  flush,
  mountViewer,
  mockupState,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { previewVariablesOf } from "./helpers/mockup-workbench";

const VARIABLES: PreviewVariables = {
  light: {
    "--ui-primary": "oklch(0.62 0.19 259.81)",
    "--ui-bg": "#ffffff",
    "--dms-accent-fill": "var(--ui-color-primary-400)",
    "--ui-font-sans":
      "'Geist', ui-sans-serif, system-ui, sans-serif, \"Apple Color Emoji\"",
    "--ui-radius": "calc(0.5rem / 1.5)",
    "--dms-halo": "color-mix(in oklab, var(--ui-primary) 20%, transparent)",
  },
  dark: { "--ui-primary": "#60a5fa", "--ui-bg": "#0b0b0f" },
};

const message = (variables: JsonValue) => ({
  channel: PREVIEW_CHANNEL,
  type: "variables",
  variables,
});

const accepts = (variables: JsonValue) =>
  parsePreviewMessage(message(variables)) !== undefined;

describe("the variables message", () => {
  it("accepts custom properties by scheme with the values a compiled design system gives (fails when it refuses colour functions, font stacks or calc)", () => {
    expect(parsePreviewMessage(message(VARIABLES))).toEqual(message(VARIABLES));
    expect(accepts({})).toBe(true);
  });

  it.each([
    ["a property that is not custom", { light: { color: "red" } }],
    ["a name that ends the rule", { light: { "--a}b": "red" } }],
    [
      "a semicolon that starts a declaration",
      { light: { "--a": "red; x: y" } },
    ],
    ["a brace that ends the rule", { light: { "--a": "red } * { x: y" } }],
    ["markup", { light: { "--a": "</style><script>" } }],
    ["a comment", { light: { "--a": "red /* x" } }],
    ["!important", { light: { "--a": "red !important" } }],
    ["a backslash escape", { light: { "--a": "\\7d" } }],
    ["a line break", { light: { "--a": "red\nx" } }],
    ["a resource load", { light: { "--a": "url(https://example.test/x)" } }],
    ["an image-set load", { light: { "--a": 'image-set("x.png" 1x)' } }],
    ["an open string", { light: { "--a": '"Geist, sans-serif' } }],
    ["an open bracket", { light: { "--a": "calc(1px + 2px" } }],
    ["a bracket closed out of order", { light: { "--a": "a(]" } }],
    ["a scheme the preview has not", { sepia: { "--a": "red" } }],
    ["a value that is not a string", { light: { "--a": 4 } }],
    [
      "a value past the length bound",
      { light: { "--a": "a".repeat(MAX_PREVIEW_VARIABLE_LENGTH + 1) } },
    ],
    [
      "more variables than the bound",
      {
        light: Object.fromEntries(
          Array.from({ length: MAX_PREVIEW_VARIABLES + 1 }, (_, index) => [
            `--v${index}`,
            "red",
          ]),
        ),
      },
    ],
  ])(
    "refuses %s (fails when the schema lets it through)",
    (_case, variables) => {
      expect(accepts(variables)).toBe(false);
    },
  );
});

const parentWindow = { postMessage: vi.fn<(message: JsonValue) => void>() };
let app: App | undefined;

class FakeResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

function mountPreview(): void {
  const host = document.createElement("div");
  document.body.append(host);
  app = createApp(
    defineComponent({
      setup() {
        const root = shallowRef<HTMLElement | null>(null);
        useBlockPreviewEmbed({
          root,
          initialState: { tree: { type: "KpiCard" } },
          setLocale: () => undefined,
        });
        return () => h("div", { ref: root });
      },
    }),
  );
  app.mount(host);
}

function postFromParent(data: JsonValue): void {
  window.dispatchEvent(
    new MessageEvent("message", { data, source: window.parent }),
  );
}

/** Each rule of the preview's variables, its selector then each declaration. */
function appliedRules(): Record<string, Record<string, string>> {
  const element = document.head.querySelector<HTMLStyleElement>(
    "style[data-dms-preview-variables]",
  );
  const rules = [...(element?.sheet?.cssRules ?? [])].filter(
    (rule) => rule instanceof CSSStyleRule,
  );
  return Object.fromEntries(
    rules.map((rule) => [
      rule.selectorText,
      Object.fromEntries(
        [...rule.style].map((name) => [
          name,
          rule.style.getPropertyValue(name).trim(),
        ]),
      ),
    ]),
  );
}

describe("the preview applying the variables", () => {
  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    Object.defineProperty(window, "parent", {
      value: parentWindow,
      configurable: true,
    });
  });

  afterEach(() => {
    app?.unmount();
    app = undefined;
    document.head.innerHTML = "";
    document.body.innerHTML = "";
    document.documentElement.removeAttribute("data-dms-preview-variables");
    vi.unstubAllGlobals();
  });

  it("sets light on the root and dark on every dark element, as the compiled design system does, so a dark part of a light page reads the dark values (fails when both schemes land on one selector)", () => {
    mountPreview();
    postFromParent(message(VARIABLES));

    expect(appliedRules()).toEqual({
      ":root": VARIABLES.light,
      ".dark": VARIABLES.dark,
    });
  });

  it("replaces the last set, and an empty set gives the stylesheet's values back (fails when sets pile up)", () => {
    mountPreview();
    postFromParent(message(VARIABLES));
    postFromParent(message({ light: { "--ui-bg": "#fafafa" } }));
    expect(appliedRules()).toEqual({ ":root": { "--ui-bg": "#fafafa" } });

    postFromParent(message({}));
    expect(appliedRules()).toEqual({});
  });

  it("keeps the set it holds when a message is refused (fails when a refused value reaches the document)", () => {
    mountPreview();
    postFromParent(message(VARIABLES));
    postFromParent(
      message({ light: { "--ui-bg": "red;} body{display:none" } }),
    );

    expect(appliedRules()[":root"]?.["--ui-bg"]).toBe("#ffffff");
  });

  it("marks the root once a set is applied, which a sketch watches to copy the variables again (fails when nothing on the root changes)", async () => {
    mountPreview();
    const changes: string[] = [];
    const observer = new MutationObserver((records) =>
      changes.push(...records.flatMap((record) => record.attributeName ?? [])),
    );
    observer.observe(document.documentElement, { attributes: true });
    postFromParent(message(VARIABLES));
    await Promise.resolve();
    observer.disconnect();

    expect(changes).toContain("data-dms-preview-variables");
  });

  it("ignores a variables message from another window (fails when any window sets the preview's variables)", () => {
    mountPreview();
    window.dispatchEvent(
      new MessageEvent("message", { data: message(VARIABLES), source: window }),
    );

    expect(appliedRules()).toEqual({});
  });
});

const ofType = (posted: PreviewInboundMessage[], type: string) =>
  posted.filter((sent) => sent.type === type);

describe("the editor posting the variables", () => {
  let viewer: MountedViewer;

  afterEach(() => {
    viewer.unmount();
    vi.unstubAllGlobals();
  });

  it("hands the page view's preview the variables before the page, and a change alone without drawing the page again (fails when a change redraws or never reaches the frame)", async () => {
    stubMockupRuntime({ query: { name: "demo", page: "p1" } });
    viewer = await mountViewer();
    await viewer.publish("state", mockupState());
    previewVariablesOf(viewer).value = VARIABLES;
    await viewer.say({ type: "ready" });

    const first = viewer.posted.findIndex((sent) => sent.type === "variables");
    const render = viewer.posted.findIndex((sent) => sent.type === "render");
    expect(first).toBeGreaterThanOrEqual(0);
    expect(first).toBeLessThan(render);

    viewer.posted.length = 0;
    previewVariablesOf(viewer).value = { light: { "--ui-bg": "#000" } };
    await flush();
    expect(ofType(viewer.posted, "variables")).toEqual([
      message({ light: { "--ui-bg": "#000" } }),
    ]);
    expect(ofType(viewer.posted, "render")).toEqual([]);
  });

  it("hands each live frame of the Overview a change of the variables without drawing its page again (fails when the Overview frames keep the old values)", async () => {
    ({ viewer } = await mountOverviewViewer(2, [], { name: "demo" }));
    const { measure, bootLive, spyOn } = overviewDriver(() => viewer);
    await measure();
    await bootLive();
    const posted = spyOn("p1");

    previewVariablesOf(viewer).value = VARIABLES;
    await flush();

    expect(ofType(posted, "variables")).toEqual([message(VARIABLES)]);
    expect(ofType(posted, "render")).toEqual([]);
  });
});

const FACES = "/@dms-design/systems/summer/faces.css?v=0123456789abcdef";
const SYSTEM_LOGO =
  "/@dms-design/systems/summer/brand/default-light-12ab34cd.svg";
const SYSTEM_LOGO_DARK =
  "/@dms-design/systems/summer/brand/default-dark-56ef78ab.svg";
const SYSTEM_ICON =
  "/@dms-design/systems/summer/brand/collapsed-light-90cd12ef.svg";
const SYSTEM_LOGOS = {
  default: { light: SYSTEM_LOGO, dark: SYSTEM_LOGO_DARK },
  collapsed: { light: SYSTEM_ICON, dark: SYSTEM_ICON },
};

describe("the assets of a design system in the variables message", () => {
  afterEach(() => {
    app?.unmount();
    app = undefined;
    document.head.innerHTML = "";
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
  });

  it("accepts the stylesheet and the full and folded logos a design system is served at (fails when a system's assets are refused)", () => {
    expect(accepts({ assets: { faces: FACES, logo: SYSTEM_LOGOS } })).toBe(
      true,
    );
    expect(
      accepts({ assets: { logo: { default: SYSTEM_LOGOS.default } } }),
    ).toBe(true);
  });

  it.each([
    ["another origin", { faces: "https://example.test/faces.css" }],
    ["a script URL", { faces: "javascript:alert(1)" }],
    ["a path that climbs", { faces: "/@dms-design/systems/summer/../x.css" }],
    [
      "a folder that is none of the systems'",
      { faces: "/@dms-design/other/summer/faces.css" },
    ],
    [
      "a font for a logo",
      {
        logo: {
          default: {
            light: "/@dms-design/systems/summer/fonts/a.woff2",
            dark: SYSTEM_LOGO_DARK,
          },
        },
      },
    ],
    [
      "a logo of another site",
      {
        logo: {
          collapsed: { light: "https://example.test/a.svg", dark: SYSTEM_ICON },
        },
      },
    ],
    [
      "the flat shape of one logo per scheme",
      { logo: { light: SYSTEM_LOGO, dark: SYSTEM_LOGO_DARK } },
    ],
    [
      "a slot the sidebar has none of",
      { logo: { favicon: SYSTEM_LOGOS.default } },
    ],
    ["a logo with no dark file", { logo: { default: { light: SYSTEM_LOGO } } }],
    [
      "a logo with another scheme",
      { logo: { default: { ...SYSTEM_LOGOS.default, sepia: SYSTEM_LOGO } } },
    ],
    ["another key", { script: "/x.js" }],
  ])(
    "refuses %s (fails when anything but a served system asset passes)",
    (_, assets) => {
      expect(accepts({ assets })).toBe(false);
    },
  );

  it("accepts the logos of a version of the design system as image data URLs (fails when a version previewed with logos is refused, which leaves the pages on the written logos)", () => {
    expect(
      accepts({
        assets: {
          logo: {
            default: {
              light: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
              dark: "data:image/png;base64,iVBORw0KGgo=",
            },
          },
        },
      }),
    ).toBe(true);
  });

  it.each([
    ["a page", "data:text/html;base64,PHNjcmlwdD48L3NjcmlwdD4="],
    ["an unencoded svg", "data:image/svg+xml,<svg onload=alert(1)></svg>"],
    [
      "a script behind the image type",
      'data:image/svg+xml;base64,AAAA"onload="',
    ],
    ["a script type", "data:application/javascript;base64,AAAA"],
  ])(
    "refuses %s as a logo, and any data URL for the fonts (fails when a data URL that is not an image's own bytes reaches the preview)",
    (_, url) => {
      const dark = SYSTEM_LOGO_DARK;
      expect(
        accepts({ assets: { logo: { default: { light: url, dark } } } }),
      ).toBe(false);
      expect(accepts({ assets: { faces: url } })).toBe(false);
    },
  );

  it("loads the system's fonts into the preview, and drops them with a set that has none (fails when a system's fonts never reach the frame or stay after it)", () => {
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    Object.defineProperty(window, "parent", {
      value: parentWindow,
      configurable: true,
    });
    mountPreview();
    postFromParent(message({ assets: { faces: FACES } }));
    expect(
      document.head
        .querySelector("link[data-dms-system-faces]")
        ?.getAttribute("href"),
    ).toBe(FACES);

    postFromParent(message({}));
    expect(
      document.head.querySelector("link[data-dms-system-faces]"),
    ).toBeNull();
  });
});

describe("a design system's logos in a preview", () => {
  const own = { light: "/brand/own.svg", dark: "/brand/own-dark.svg" };
  const ownIcon = { light: "/brand/icon.svg", dark: "/brand/icon-dark.svg" };
  const ownLogo = () => ({ default: { ...own }, collapsed: { ...ownIcon } });

  it("draws the system's full and folded logos in place of the project's, and the project's again without them (fails when the folded sidebar keeps the project's logo, or the project's is lost)", () => {
    const logo = ownLogo();

    applySystemLogo(logo, SYSTEM_LOGOS);
    expect(logo.default).toEqual(SYSTEM_LOGOS.default);
    expect(logo.collapsed).toEqual(SYSTEM_LOGOS.collapsed);

    applySystemLogo(logo, undefined);
    expect(logo.default).toEqual(own);
    expect(logo.collapsed).toEqual(ownIcon);
  });

  it("swaps a slot the system draws and leaves the other as the project has it (fails when a system with a full logo only clears the folded one)", () => {
    const logo = ownLogo();

    applySystemLogo(logo, { default: SYSTEM_LOGOS.default });

    expect(logo.default).toEqual(SYSTEM_LOGOS.default);
    expect(logo.collapsed).toEqual(ownIcon);
  });

  it("gives back the logo the app's config holds when the system's logos stop, not the first one it saw: a replacement deletes the old file (fails when the project's old logo comes back after the config changed)", () => {
    const logo = ownLogo();
    applySystemLogo(logo, SYSTEM_LOGOS);

    const replaced = { light: "/brand/new.svg", dark: "/brand/new-dark.svg" };
    logo.default = { ...replaced };
    applySystemLogo(logo, undefined);

    expect(logo.default).toEqual(replaced);
    expect(logo.collapsed).toEqual(ownIcon);
  });

  it("keeps a logo the config changed while no system's logo stands (fails when the first logo seen overwrites a newer one)", () => {
    const logo = ownLogo();
    applySystemLogo(logo, undefined);

    const replaced = { light: "/brand/new.svg", dark: "/brand/new-dark.svg" };
    logo.default = { ...replaced };
    applySystemLogo(logo, undefined);

    expect(logo.default).toEqual(replaced);
  });
});
