// @vitest-environment jsdom
import { createApp, defineComponent, h, nextTick, ref, type App } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import AuditEventDrawer from "../layers/dms-layout/app/entries/components/pages/settings/audit/AuditEventDrawer";
import { setRegionalPreferencesSource } from "../layers/dms-core/app/utils/regional";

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
  setRegionalPreferencesSource(() => ({}));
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

type Recorded = string | boolean | Record<string, string>;

/** One changed field of an audit log row, as the drawer reads it. */
interface DrawerChange {
  field: string;
  before?: Recorded;
  after?: Recorded;
  kind?: "localized" | "date" | "day" | "secret";
}

/** The fields of an audit log row the drawer reads. */
interface DrawerRow {
  action?: string;
  at?: string;
  tableTitle?: string;
  recordId?: string;
  recordUrl?: string;
  changes: DrawerChange[];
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

/** Each line of each change: its field, then language, before and after as shown. */
function linesOf(host: HTMLElement): (string | undefined)[][] {
  const text = (item: Element, part: string) =>
    item.querySelector(`[data-audit-${part}]`)?.textContent?.trim();
  return [...host.querySelectorAll("[data-audit-change]")].flatMap((item) => {
    const field = text(item, "field");
    const lines = [...item.querySelectorAll("[data-audit-line]")];
    return lines.length === 0
      ? [[field]]
      : lines.map((line) => [
          field,
          text(line, "language"),
          text(line, "before"),
          text(line, "after"),
        ]);
  });
}

it("shows a localized field in the reader's language, not as JSON", async () => {
  const host = await mount({
    action: "update",
    changes: [
      {
        field: "name",
        kind: "localized",
        before: { en: "Task 4", fr: "Tâche 4" },
        after: { en: "Task 4 renamed", fr: "Tâche 4" },
      },
      { field: "email", before: "a@example.test", after: "b@example.test" },
    ],
  });

  expect(linesOf(host)).toEqual([
    ["name", undefined, "Task 4", "Task 4 renamed"],
    ["email", undefined, "a@example.test", "b@example.test"],
  ]);
});

it("shows each language of a localized field when several changed", async () => {
  const host = await mount({
    action: "update",
    changes: [
      {
        field: "name",
        kind: "localized",
        before: { en: "Draft", fr: "Brouillon" },
        after: { en: "Final", fr: "Définitif" },
      },
    ],
  });

  expect(linesOf(host)).toEqual([
    ["name", "en", "Draft", "Final"],
    ["name", "fr", "Brouillon", "Définitif"],
  ]);
});

it("titles a delete's values as the values at deletion, each shown once, dates written as dates", async () => {
  const host = await mount({
    action: "delete",
    changes: [
      { field: "name", kind: "localized", before: { fr: "Tâche", en: "Task" } },
      { field: "due_date", kind: "date", before: "2026-12-08T22:27:42.317Z" },
    ],
  });

  expect(host.querySelector("[data-audit-heading]")?.textContent?.trim()).toBe(
    "page.settings.audit_log.details.deleted_values",
  );
  const [name, dueDate] = linesOf(host);
  expect(name).toEqual(["name", undefined, "Task", undefined]);
  expect(dueDate?.[2]).not.toContain("T22:27");
  expect(dueDate?.[2]).toContain("2026");
  expect(dueDate?.[3]).toBeUndefined();
});

it("shows a day with no time as the day picked west of UTC, and a moment in the reader's zone (fails when both read in one zone)", async () => {
  setRegionalPreferencesSource(() => ({ timeZone: "America/New_York" }));
  const midnight = "2026-12-08T00:00:00.000Z";
  const host = await mount({
    action: "update",
    changes: [
      { field: "due_on", kind: "day", before: midnight, after: midnight },
      { field: "sent_at", kind: "date", before: midnight, after: midnight },
    ],
  });

  const [dueOn, sentAt] = linesOf(host);
  expect(dueOn?.slice(2)).toEqual(["08 December 2026", "08 December 2026"]);
  expect(sentAt?.slice(2)).toEqual(["07 December 2026", "07 December 2026"]);
});

it("writes the time in the reader's zone and clock, as the table does", async () => {
  setRegionalPreferencesSource(() => ({
    timeZone: "Asia/Tokyo",
    timeFormat: "h12",
  }));
  const host = await mount({ at: "2026-10-06T20:30:00.000Z", changes: [] });
  expect(host.textContent).toMatch(/7 Oct 2026, 0?5:30:00.am/);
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

it("says the values were not recorded only when the event holds none", async () => {
  const notRecorded = await mount({ changes: [{ field: "status" }] });
  expect(notRecorded.textContent).toContain(
    "page.settings.audit_log.details.values_not_recorded",
  );
  app?.unmount();

  const archived = await mount({
    action: "archive",
    changes: [{ field: "isArchived", before: false, after: true }],
  });
  expect(linesOf(archived)).toEqual([
    ["isArchived", undefined, "false", "true"],
  ]);
  expect(archived.textContent).not.toContain("values_not_recorded");
  app?.unmount();

  const secret = await mount({
    changes: [{ field: "apiKey", kind: "secret" }],
  });
  expect(secret.querySelector("[data-audit-secret]")).not.toBeNull();
  expect(secret.textContent).not.toContain("values_not_recorded");
});
