// @vitest-environment jsdom
import {
  computed,
  createSSRApp,
  h,
  inject,
  provide,
  ref,
  useAttrs,
  type Component,
  type FunctionalComponent,
} from "vue";
import { renderToString } from "vue/server-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registerDmsComponent } from "#dms/frontend-module";
import GridBlock from "../layers/dms-ui/app/components/grid/GridBlock.vue";
import { GRID_DECLARED_COLUMNS } from "../layers/dms-ui/app/components/grid/constants";
import StatusPill from "../layers/dms-ui/app/components/status-pill/StatusPill.vue";
import AutoLink from "../layers/dms-ui/app/components/link/AutoLink.vue";
import ListRow from "../layers/dms-ui/app/components/list-row/ListRow.vue";
import TopListRow from "../layers/dms-ui/app/components/top-list/internal/TopListRow.vue";
import EmptyState from "../layers/dms-ui/app/components/empty-state/EmptyState.vue";
import DisplayValue from "../layers/dms-ui/app/components/form/components/DisplayValue.vue";
import ExpandedRowDetail from "../layers/dms-ui/app/entries/components/table-view/ExpandedRowDetail";
import { buttonLinkProps } from "../layers/dms-ui/app/entries/utils/link";
import { cssLength } from "../layers/dms-ui/app/entries/utils/renderSafety";
import type { ComponentInfo } from "../layers/dms-core/app/types/page";

const XSS = '<img src="x" onerror="window.__pwn = 1"><b id="injected">pwn</b>';
const SECOND_DECLARATION_LOADING_URL =
  "0;background:url(https://example.invalid/leak)";
const SCRIPT_URLS = [
  "javascript:window.__pwn=1",
  " JaVaScRiPt:window.__pwn=1",
  "java\tscript:window.__pwn=1",
  "data:text/html,<script>window.__pwn=1</script>",
];

const Card: FunctionalComponent<{ title?: string }> = (props, { attrs }) =>
  h("article", { ...attrs, class: "card" }, props.title);
Card.props = ["title"];
registerDmsComponent("OptionSinksCard", Card);

const UAlert: FunctionalComponent<{ title?: string }> = (props, { attrs }) =>
  h("div", { ...attrs, role: "alert" }, props.title);
UAlert.props = ["title"];

const UButton: FunctionalComponent = (_, { attrs }) => {
  const { to, label, ...rest } = attrs;
  return to
    ? h("a", { ...rest, href: to }, String(label ?? ""))
    : h("button", rest, String(label ?? ""));
};

const DmsLink: FunctionalComponent<{ to?: string }> = (
  props,
  { attrs, slots },
) => h("a", { ...attrs, href: props.to, "data-router": "" }, slots.default?.());
DmsLink.props = ["to"];

const ULink: FunctionalComponent<{ to?: string }> = (props, { attrs, slots }) =>
  h("a", { ...attrs, href: props.to }, slots.default?.());
ULink.props = ["to"];

const Inert: FunctionalComponent = () => null;

const GRID_ID = "grid";
const STYLESHEET_GRID_COLUMNS = 3;

function serverMarkup(
  component: Component,
  props: Parameters<typeof createSSRApp>[1] = {},
): Promise<string> {
  const app = createSSRApp(() => h(component, props));
  app.provide(GRID_DECLARED_COLUMNS, {
    componentId: GRID_ID,
    columns: computed(() => STYLESHEET_GRID_COLUMNS),
  });
  app.component("UAlert", UAlert);
  app.component("UButton", UButton);
  app.component("DmsLink", DmsLink);
  app.component("ULink", ULink);
  app.component("UIcon", Inert);
  app.component("USkeleton", Inert);
  return renderToString(app);
}

async function serverRenderedHost(
  component: Component,
  props: Parameters<typeof createSSRApp>[1] = {},
): Promise<HTMLElement> {
  const host = document.createElement("div");
  host.innerHTML = await serverMarkup(component, props);
  return host;
}

const issueOf = (host: HTMLElement) =>
  host.querySelector("[data-dms-preview-issue]")?.textContent;

const executable = (host: HTMLElement) =>
  host.querySelector("script, [onclick], img[onerror], #injected");

const styles = (host: HTMLElement) => [
  ...Array.from(host.querySelectorAll("[style]"), (node) =>
    node.getAttribute("style"),
  ),
  ...Array.from(host.querySelectorAll("style"), (node) => node.textContent),
];

const OTHER_SITE_LINKS = [
  "https://other-site.invalid/report",
  "//other-site.invalid/report",
  "/\\other-site.invalid/report",
  "\\\\other-site.invalid/report",
];

const topListRow = (to: string) =>
  serverRenderedHost(TopListRow, {
    item: { title: "Orders", value: 3, to },
    showRank: false,
    rankLabel: "",
    rankClass: "",
    hasAnyIcon: false,
    showSparkline: false,
    sparklineAccent: "",
    showDelta: false,
    formattedValue: "3",
  });

const linkSchemes = (host: HTMLElement) =>
  Array.from(
    host.querySelectorAll("[href]"),
    (node) =>
      new URL(node.getAttribute("href") ?? "", "https://dms.test/").protocol,
  );

beforeEach(() => {
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("inject", inject);
  vi.stubGlobal("provide", provide);
  vi.stubGlobal("useAttrs", useAttrs);
  vi.stubGlobal("useI18n", () => ({
    t: (key: string) => key,
    locale: ref("en-GB"),
  }));
  vi.stubGlobal("useTranslation", () => ({ processI18n: String }));
  vi.stubGlobal("useDataTypes", () => ({ getDataType: () => undefined }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a component page data names inside a block", () => {
  const detailBand = (component: ComponentInfo) =>
    serverRenderedHost(ExpandedRowDetail, {
      config: { component },
      rowProps: { row: {} },
    });

  it("draws a registered component with its options (fails when every named component is refused)", async () => {
    const host = await detailBand({
      componentName: "OptionSinksCard",
      options: { title: "Orders" },
    });
    expect(host.querySelector(".card")?.textContent).toBe("Orders");
    expect(issueOf(host)).toBeUndefined();
  });

  it("draws an issue for a name no component has, never an element of that tag (fails when the name falls back to a tag)", async () => {
    for (const component of [
      {
        componentName: "script",
        options: { src: "https://example.invalid/x.js" },
      },
      {
        componentName: "img",
        options: { src: "x", onerror: "window.__pwn = 1" },
      },
    ]) {
      const host = await detailBand(component);
      expect(executable(host)).toBeNull();
      expect(issueOf(host)).toBe("dms.block_preview.unknown_component");
    }
  });

  it("draws an issue for an option that would write into the component's element (fails when nested options are bound unchecked)", async () => {
    const host = await detailBand({
      componentName: "OptionSinksCard",
      options: { innerHTML: XSS },
    });
    expect(executable(host)).toBeNull();
    expect(issueOf(host)).toBe("dms.block_preview.unsafe_option");
  });
});

describe("a submit URL or a prototype key page data hands a nested component", () => {
  const SUBMIT_URL_KEYS = ["action", "formaction", "formAction", "ACTION"];
  const ownPrototypeKey = () =>
    Object.fromEntries([["__proto__", { innerHTML: XSS }]]);

  it("draws an issue in place of a component given a submit URL or its own prototype key, in any case (fails when nested options skip the render rule)", async () => {
    for (const options of [
      ...SUBMIT_URL_KEYS.map((key) => ({ [key]: SCRIPT_URLS[0] })),
      ownPrototypeKey(),
    ]) {
      const host = await serverRenderedHost(ExpandedRowDetail, {
        config: { component: { componentName: "OptionSinksCard", options } },
        rowProps: { row: {} },
      });
      expect(host.querySelector(".card")).toBeNull();
      expect(executable(host)).toBeNull();
      expect(issueOf(host)).toBe("dms.block_preview.unsafe_option");
    }
  });

  it("refuses a value or an action given a submit URL, in any case (fails when a bound value or button skips the render rule)", async () => {
    for (const key of SUBMIT_URL_KEYS) {
      const value = await serverRenderedHost(DisplayValue, {
        modelValue: "Paid",
        type: "string",
        [key]: SCRIPT_URLS[0],
      });
      const emptyState = await serverRenderedHost(EmptyState, {
        title: "No orders",
        actions: [{ label: "Send", type: "submit", [key]: SCRIPT_URLS[0] }],
      });
      expect(issueOf(value)).toBe("dms.block_preview.unsafe_option");
      expect(emptyState.querySelector("button, a")).toBeNull();
      expect(emptyState.querySelector("[action], [formaction]")).toBeNull();
    }
  });
});

describe("an option bound onto a part of a component", () => {
  const UNSAFE_PARTS = [
    { avatar: { src: "x", onerror: "window.__pwn = 1" } },
    { avatar: { src: "/x.js", as: { img: "script" } } },
    { avatar: { chip: { innerHTML: XSS } } },
    { kbds: [{ value: "K", onmouseover: "window.__pwn = 1" }] },
  ];
  const AVATAR = { src: "/ada.png", alt: "Ada", as: { root: "span" } };
  const emptyStateWith = (action: ComponentInfo["options"]) =>
    serverRenderedHost(EmptyState, {
      title: "No orders",
      actions: [{ label: "Send", ...action }],
    });

  it("leaves out a button with an unsafe part, and keeps one with an avatar (fails when only the button's own keys are read)", async () => {
    for (const part of UNSAFE_PARTS)
      expect((await emptyStateWith(part)).querySelector("button")).toBeNull();
    const kept = await emptyStateWith({ avatar: AVATAR });
    expect(kept.querySelector("button")?.textContent).toBe("Send");
  });

  it("leaves out a button whose link is written in another case, which its check does not read", async () => {
    for (const key of ["HREF", "Href", "TO"]) {
      const host = await emptyStateWith({ as: "a", [key]: SCRIPT_URLS[0] });
      expect(host.querySelector("button, a")).toBeNull();
    }
  });

  it("draws an issue in place of a component given an unsafe part, in an item of a list too", async () => {
    const drawn = (options: ComponentInfo["options"]) =>
      serverRenderedHost(ExpandedRowDetail, {
        config: { component: { componentName: "OptionSinksCard", options } },
        rowProps: { row: {} },
      });
    for (const part of UNSAFE_PARTS)
      for (const options of [part, { items: [{ label: "A", ...part }] }]) {
        const host = await drawn(options);
        expect(host.querySelector(".card")).toBeNull();
        expect(issueOf(host)).toBe("dms.block_preview.unsafe_option");
      }
    const kept = await drawn({ items: [{ avatar: AVATAR, style: "bold" }] });
    expect(kept.querySelector(".card")).not.toBeNull();
  });
});

describe("a CSS length page data hands a block", () => {
  it("keeps a grid's lengths when they are lengths (fails when every value is replaced by the default)", async () => {
    const markup = await serverMarkup(GridBlock, {
      componentId: GRID_ID,
      gap: "2rem",
      minColumnWidth: "300px",
    });
    expect(markup).toContain("gap:2rem;");
    expect(markup).toContain(
      "@container dms-grid-grid (width < calc(3 * 300px + 2 * 2rem))",
    );
  });

  it("writes no markup of its own into the grid's stylesheet (fails when the gap reaches the style element as text)", async () => {
    const markup = await serverMarkup(GridBlock, {
      componentId: GRID_ID,
      gap: `1px} </style>${XSS}<style> {`,
      minColumnWidth: `1px</style>${XSS}<style>`,
    });
    expect(markup).not.toContain('<b id="injected">');
    expect(markup).not.toMatch(/<img[^>]*onerror/);
  });

  it("writes no second declaration into the grid's style (fails when the gap is copied into style)", async () => {
    const markup = await serverMarkup(GridBlock, {
      componentId: GRID_ID,
      gap: SECOND_DECLARATION_LOADING_URL,
      minColumnWidth: SECOND_DECLARATION_LOADING_URL,
    });
    expect(markup).not.toContain("url(");
    expect(markup).toContain("gap:1rem;");
  });
});

describe("a CSS length written as a math function", () => {
  it("keeps calc, min, max and clamp over lengths, percentages and numbers, nested (fails when a math function is refused)", () => {
    const lengths = [
      "calc(100vh - 2rem)",
      "calc(100dvh - 8rem)",
      "calc((100% - 2 * 1rem) / 3)",
      "min(50vw, 30rem)",
      "max(1rem, min(2rem, 3vw))",
      "clamp(12rem, 50%, 40rem)",
      "CALC(100% + 1PX)",
    ];
    expect(lengths.map(cssLength)).toEqual(lengths);
  });

  it("refuses a math function holding anything but lengths, numbers and arithmetic (fails when a function's content is not read)", () => {
    const refused = [
      `calc(1px);${SECOND_DECLARATION_LOADING_URL}`,
      "calc(url(https://example.invalid/leak))",
      "calc(1px + var(--gap))",
      "calc(expression(alert(1)))",
      "calc(1px \\3b background:red)",
      "calc(1px)}",
      "calc(1px)</style>",
      "calc(1px /**/ + 2px)",
      "calc(1px+2px)",
      "calc(1px, 2px)",
      "clamp(1px, 2px)",
      "calc(1px * 2px)",
      "calc(1px / 1px * 2px * 2px)",
      "calc(0 + 1px)",
      "calc(2)",
      "calc((1px)",
      "calc(1px))",
      "calc()",
      "translate(1px)",
      "(1px)",
    ];
    expect(refused.map(cssLength)).toEqual(refused.map(() => undefined));
  });

  it("refuses a math function past 256 characters, however deep it nests, without throwing (fails when its length is not bounded)", () => {
    const nested = `${"calc(".repeat(5000)}1px${")".repeat(5000)}`;
    expect(cssLength(nested)).toBeUndefined();
    expect(cssLength(`calc(${"1px + ".repeat(50)}1px)`)).toBeUndefined();
  });
});

describe("a colour name page data hands a block", () => {
  it("draws a custom colour by its variable (fails when a colour name is refused)", async () => {
    const host = await serverRenderedHost(StatusPill, {
      tone: "violet",
      label: "Draft",
    });
    expect(styles(host).join(" ")).toContain("var(--ui-violet)");
  });

  it("writes no second declaration from a colour name (fails when the name is copied into var())", async () => {
    const host = await serverRenderedHost(StatusPill, {
      tone: "x);background:url(https://example.invalid/leak);--y:(",
      label: "Draft",
    });
    expect(styles(host).join(" ")).not.toContain("url(");
  });
});

describe("a link target page data hands a block", () => {
  it("keeps paths, anchors and web, mail and phone addresses (fails when the rule refuses a link a page may open)", async () => {
    for (const to of [
      "/orders?tab=open",
      "#totals",
      "https://example.com/docs",
      "mailto:team@example.com",
      "tel:+3220000000",
    ]) {
      const host = await serverRenderedHost(AutoLink, { to });
      expect(host.querySelector("a")?.getAttribute("href")).toBe(to);
    }
  });

  it("opens no script or document scheme, however it is written (fails when a link's href is copied unchecked)", async () => {
    for (const to of SCRIPT_URLS) {
      const autoLink = await serverRenderedHost(AutoLink, { to });
      const listRow = await serverRenderedHost(ListRow, { to, title: "Order" });
      expect(linkSchemes(autoLink)).toEqual([]);
      expect(linkSchemes(listRow)).toEqual([]);
      expect(buttonLinkProps(to)).toEqual({});
    }
  });

  it("opens a link to another site, however it is written, outside the router in a new tab (fails when a protocol-relative or backslash link is read as a route)", async () => {
    for (const to of OTHER_SITE_LINKS) {
      for (const host of [
        await serverRenderedHost(AutoLink, { to }),
        await serverRenderedHost(ListRow, { to, title: "Order" }),
        await topListRow(to),
      ]) {
        const link = host.querySelector("a");
        expect(link?.getAttribute("href")).toBe(to);
        expect(link?.hasAttribute("data-router")).toBe(false);
        expect(link?.getAttribute("target")).toBe("_blank");
        expect(link?.getAttribute("rel")).toContain("noopener");
      }
    }
  });

  it("keeps a link on this site in the router (fails when every option link leaves the router)", async () => {
    for (const host of [
      await serverRenderedHost(ListRow, { to: "/orders/1", title: "Order" }),
      await topListRow("/orders/1"),
    ]) {
      expect(host.querySelector("a")?.hasAttribute("data-router")).toBe(true);
    }
  });
});

describe("options a block binds onto the components it draws", () => {
  it("binds a button page data hands an empty state (fails when every button is left out)", async () => {
    const host = await serverRenderedHost(EmptyState, {
      title: "No orders",
      actions: [{ label: "Create", to: "/orders/new" }],
    });
    expect(host.querySelector("a")?.getAttribute("href")).toBe("/orders/new");
  });

  it("leaves out a button whose options would run a script, and refuses its script link (fails when the actions are bound unchecked)", async () => {
    const host = await serverRenderedHost(EmptyState, {
      title: "No orders",
      actions: [
        { label: "Run", onclick: "window.__pwn = 1" },
        { label: "Open", to: "javascript:window.__pwn=1" },
      ],
    });
    expect(executable(host)).toBeNull();
    expect(linkSchemes(host)).toEqual([]);
  });

  it("draws a value with a data type's own options, those named on- included (fails when the status type's options are refused)", async () => {
    const host = await serverRenderedHost(DisplayValue, {
      modelValue: "Paid",
      type: "status",
      onlineLabel: "$common.status.online",
      onlineColor: "primary",
    });
    expect(host.textContent).toContain("Paid");
    expect(issueOf(host)).toBeUndefined();
  });

  it("still refuses a handler attribute beside the status type's options, in any case (fails when the exemption reaches past those two names)", async () => {
    for (const handler of [
      "onclick",
      "ONCLICK",
      "onmouseover",
      "onlineLabelx",
    ]) {
      const host = await serverRenderedHost(DisplayValue, {
        modelValue: "Paid",
        type: "status",
        onlineLabel: "$common.status.online",
        [handler]: "window.__pwn = 1",
      });
      expect(issueOf(host)).toBe("dms.block_preview.unsafe_option");
      expect(executable(host)).toBeNull();
    }
  });

  it("draws a value beside a listener-form key, which writes no attribute (fails when listeners and handler attributes are told apart no more)", async () => {
    const host = await serverRenderedHost(DisplayValue, {
      modelValue: "Paid",
      type: "string",
      onClick: "window.__pwn = 1",
    });
    expect(issueOf(host)).toBeUndefined();
    expect(executable(host)).toBeNull();
    expect(host.textContent).toContain("Paid");
  });

  it("refuses a value whose options would write into its element (fails when the options fall through to the element)", async () => {
    const host = await serverRenderedHost(DisplayValue, {
      modelValue: "Paid",
      type: "string",
      innerHTML: XSS,
    });
    expect(executable(host)).toBeNull();
    expect(issueOf(host)).toBe("dms.block_preview.unsafe_option");
  });
});
