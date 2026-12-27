// @vitest-environment jsdom
import { ref } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import KpiCard from "../layers/dms-ui/app/components/kpi/KpiCard.vue";
import { extraRuntime, mountExtra } from "./helpers/chart-extra-runtime";
import { defined } from "./helpers/defined";

let fail = false;
let app: ReturnType<typeof mountExtra>["app"] | undefined;
const fetch = vi.fn(async () => {
  if (fail) throw new Error("500");
  return { value: 12 };
});

function render() {
  const mounted = mountExtra(KpiCard, {
    componentId: "kpi",
    pageId: "page",
    title: "Installed",
    variant: "stat",
    fetchUrl: "/installed",
  });
  app = mounted.app;
  return mounted.root;
}

beforeEach(async () => {
  fail = false;
  fetch.mockClear();
  await extraRuntime(fetch);
  vi.stubGlobal("useI18n", () => ({ locale: ref("en-GB"), t: String }));
});

afterEach(() => {
  app?.unmount();
  vi.unstubAllGlobals();
});

it("shows a failed load of a stat card as an error with a retry, not as a dash", async () => {
  fail = true;
  const root = render();
  await vi.waitFor(() =>
    expect(root.textContent).toContain("dms.table.load_error_title"),
  );
  expect(root.textContent).toContain("Installed");
  expect(root.textContent).not.toContain("—");
  fail = false;
  defined(root.querySelector("button")).click();
  await vi.waitFor(() => expect(root.textContent).toContain("12"));
  expect(root.textContent).not.toContain("dms.table.load_error_title");
  expect(fetch).toHaveBeenCalledTimes(2);
});
