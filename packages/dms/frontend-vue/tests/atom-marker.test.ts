// @vitest-environment jsdom
import { computed, createSSRApp, defineComponent, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import CardPanel from "../layers/dms-ui/app/components/card/CardPanel.vue";
import StatusPill from "../layers/dms-ui/app/components/status-pill/StatusPill.vue";
import {
  atomAt,
  atomMarker,
  atomMarks,
} from "../layers/dms-ui/app/entries/utils/atoms";

const IconStub = defineComponent({
  props: { name: { type: String, default: undefined } },
  setup: (props) => () => h("i", { "data-icon": props.name }),
});

const page = () =>
  h(CardPanel, { variant: "elevated" }, () => [
    h("p", { id: "body" }, [h("strong", { id: "deep" }, "Total")]),
    h(StatusPill, { tone: "success", label: "Paid", variant: "outline" }),
    h(
      "div",
      { id: "table", ...atomMarker({ table: "default", card: "default" }) },
      [h("span", { id: "cell" }, "Row")],
    ),
    h("span", { id: "foreign", "data-dms-atom": "kpi" }, [
      h("b", { id: "in-foreign" }, "1"),
    ]),
  ]);

function app() {
  return createSSRApp({ render: page })
    .component("UIcon", IconStub)
    .component("UBadge", IconStub);
}

let unmount: (() => void) | undefined;

async function hydratedPage() {
  const html = await renderToString(app());
  const host = document.createElement("div");
  host.innerHTML = html;
  document.body.append(host);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const hydrated = app();
  hydrated.mount(host);
  const warnings = [...warn.mock.calls, ...error.mock.calls].map(String);
  warn.mockRestore();
  error.mockRestore();
  unmount = () => {
    hydrated.unmount();
    host.remove();
  };
  return { html, host, warnings };
}

function at(host: HTMLElement, selector: string) {
  const element = host.querySelector(selector);
  if (!element) throw new Error(`Nothing matches ${selector}`);
  return atomAt(element);
}

beforeAll(() => {
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("useDmsAppConfig", () => ({}));
});

afterEach(() => {
  unmount?.();
  unmount = undefined;
});

describe("an atom's marker", () => {
  it("is in the server's markup and the hydrated page alike (fails when a marker is set only on the client)", async () => {
    const { html, host, warnings } = await hydratedPage();

    expect(warnings).toEqual([]);
    expect(host.innerHTML).toBe(html);
    expect(html).toContain(
      'data-dms-atom="card" data-dms-atom-variant="elevated"',
    );
    expect(html).toContain(
      'data-dms-atom="badge" data-dms-atom-variant="outline"',
    );
  });

  it("names the innermost atom around any element by closest() (fails when the reader stops at the element itself)", async () => {
    const { host } = await hydratedPage();
    const pillLabel = host.querySelector("[data-dms-atom~=badge] span");
    if (!pillLabel) throw new Error("The pill has no label");

    expect(atomAt(pillLabel)?.marks).toEqual([
      { atom: "badge", variant: "outline" },
    ]);
    expect(at(host, "#deep")).toEqual({
      root: host.querySelector("[data-dms-atom~=card]"),
      marks: [{ atom: "card", variant: "elevated" }],
    });
  });

  it("names every atom one element is the root of, innermost first (fails when a table's frame is read as a table only)", async () => {
    const { host } = await hydratedPage();

    expect(at(host, "#cell")?.marks).toEqual([
      { atom: "table", variant: "default" },
      { atom: "card", variant: "default" },
    ]);
    expect(
      host.querySelector("#table")?.hasAttribute("data-dms-atom-variant"),
    ).toBe(false);
  });

  it("names no atom for a name the DMS does not have (fails when the reader trusts any marker)", async () => {
    const { host } = await hydratedPage();

    expect(at(host, "#in-foreign")).toBeUndefined();
    expect(atomMarks(document.createElement("div"))).toEqual([]);
  });
});
