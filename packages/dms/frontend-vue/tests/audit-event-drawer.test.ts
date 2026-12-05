// @vitest-environment jsdom
import { createApp, defineComponent, h, nextTick, ref, type App } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import AuditEventDrawer from "../layers/dms-layout/app/entries/components/pages/settings/audit/AuditEventDrawer";

let app: App | undefined;

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({
    t: (key: string) => key,
    locale: ref("en-GB"),
  }));
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (text: string) => text.replace(/^\$/, "translated:"),
  }));
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  vi.unstubAllGlobals();
});

const ULink = defineComponent({
  props: { to: { type: String, required: true } },
  setup(props, { slots, attrs }) {
    return () => h("a", { ...attrs, href: props.to }, slots.default?.());
  },
});

/** The fields of an audit log row the drawer reads. */
interface DrawerRow {
  action?: string;
  tableTitle?: string;
  recordId?: string;
  recordUrl?: string;
  hasValues?: boolean;
  changes: { field: string; before?: { en: string }; after?: { en: string } }[];
}

async function mount(rowData: DrawerRow): Promise<HTMLElement> {
  const host = document.createElement("div");
  app = createApp(AuditEventDrawer, { rowData });
  app.component("ULink", ULink);
  app.component("UBadge", { props: { label: String }, template: "<span />" });
  app.component("UIcon", { template: "<i />" });
  app.mount(host);
  await nextTick();
  return host;
}

it("shows each changed field's value before and after the write", async () => {
  const host = await mount({
    action: "update",
    tableTitle: "$menu.contacts",
    recordId: "c1",
    hasValues: true,
    changes: [
      { field: "name", before: { en: "Ada" }, after: { en: "Ada L." } },
      { field: "email" },
    ],
  });

  const text = (item: Element, part: string) =>
    item.querySelector(`[data-audit-${part}]`)?.textContent?.trim();
  const changes = [...host.querySelectorAll("[data-audit-change]")].map(
    (item) => [text(item, "field"), text(item, "before"), text(item, "after")],
  );
  expect(changes).toEqual([
    ["name", '{"en":"Ada"}', '{"en":"Ada L."}'],
    ["email", undefined, undefined],
  ]);
  expect(host.textContent).toContain("translated:menu.contacts");
});

it("links to the record only when the page that wrote it is known", async () => {
  const linked = await mount({ recordUrl: "/contacts?record=c1", changes: [] });
  expect(
    linked.querySelector("[data-audit-record-link]")?.getAttribute("href"),
  ).toBe("/contacts?record=c1");
  app?.unmount();

  const unlinked = await mount({ recordUrl: "", changes: [] });
  expect(unlinked.querySelector("[data-audit-record-link]")).toBeNull();
});

it("says the values were not recorded when the table view keeps none", async () => {
  const host = await mount({
    hasValues: false,
    changes: [{ field: "status" }],
  });

  expect(host.textContent).toContain(
    "page.settings.audit_log.details.values_not_recorded",
  );
});
