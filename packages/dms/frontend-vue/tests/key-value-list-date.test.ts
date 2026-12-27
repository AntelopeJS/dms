import { createSSRApp, h, ref } from "vue";
import { renderToString } from "vue/server-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import KeyValueList from "../layers/dms-ui/app/components/key-value-list/KeyValueList.vue";
import { setRegionalPreferencesSource } from "../layers/dms-core/app/utils/regional";

const renderDate = (value: string) =>
  renderToString(
    createSSRApp({
      render: () =>
        h(KeyValueList, { items: [{ label: "Renews", value, type: "date" }] }),
    }),
  );

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({ locale: ref("en-US"), t: String }));
});

afterEach(() => {
  setRegionalPreferencesSource(() => ({}));
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it.each(["America/New_York", "UTC", "Pacific/Auckland"])(
  "writes a date with no time as its own day for a browser in %s",
  async (zone) => {
    vi.stubEnv("TZ", zone);
    expect(await renderDate("2027-01-01")).toContain("Jan 1, 2027");
  },
);

it("writes a date with no time as its own day in the profile's time zone", async () => {
  setRegionalPreferencesSource(() => ({ timeZone: "America/New_York" }));
  expect(await renderDate("2027-01-01")).toContain("Jan 1, 2027");
});

it("writes a date with a time as its day in the reader's time zone", async () => {
  vi.stubEnv("TZ", "America/New_York");
  expect(await renderDate("2027-01-01T03:00:00Z")).toContain("Dec 31, 2026");
});
