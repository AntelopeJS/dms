// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { computed, createApp, h } from "vue";
import type { DmsPayload } from "#dms/frontend-module";
import type { DataType } from "../layers/dms-core/app/composables/data-types/useDataType";
import { isObject } from "../layers/dms-core/app/utils/type-check";
import { FormFunctions } from "../layers/dms-ui/app/composables/form/types/functions";
import { TableViewFunctions } from "../layers/dms-ui/app/composables/table-view/types/functions";
import {
  formatPhone,
  moveToCountry,
  readTypedPhone,
  toE164,
} from "../layers/dms-ui/app/entries/utils/phoneNumber";
import { engine } from "./helpers/api-data-runtime";

describe("phone numbers", () => {
  it("reads every common spelling of a number in its country as E.164", () => {
    for (const typed of [
      "0494669443",
      "0494 66 94 43",
      "+32494 66 94 43",
      "0032 494 66 94 43",
      "+32 (0)494 66.94.43",
    ]) {
      expect(toE164(typed, "BE"), typed).toBe("+32494669443");
    }
  });

  it("reads a prefixed number in the country its prefix names", () => {
    expect(toE164("+33 1 23 45 67 89", "BE")).toBe("+33123456789");
    expect(toE164("0033123456789")).toBe("+33123456789");
  });

  it("reads no number from a national number without a country, a short one or words", () => {
    expect(toE164("0494669443")).toBeUndefined();
    expect(toE164("+32 494", "BE")).toBeUndefined();
    expect(toE164("call 0494669443", "BE")).toBeUndefined();
  });

  it("formats a stored E.164 value internationally and leaves anything else as stored", () => {
    expect(formatPhone("+32494669443")).toBe("+32 494 66 94 43");
    expect(formatPhone("0494669443")).toBe("0494669443");
    expect(formatPhone("+32 494 66 94 43")).toBe("+32 494 66 94 43");
  });

  it("detects the country a typed prefix names", () => {
    expect(readTypedPhone("+33 1 23", "BE").country).toBe("FR");
    expect(readTypedPhone("0032 494 66", undefined)).toMatchObject({
      text: "+32 494 66",
      country: "BE",
    });
  });

  it("moves an international number to another calling code, and leaves a national one", () => {
    expect(moveToCountry("+32 494 66 94 43", "BE", "FR")).toBe(
      "+33 4 94 66 94 43",
    );
    expect(moveToCountry("0494 66 94 43", "BE", "FR")).toBe("0494 66 94 43");
  });

  it.each([
    ["+32", "+33"],
    ["+32 4", "+33 4"],
    ["0032 4", "+33 4"],
    ["+3", "+33"],
  ])(
    "moves %s, still being typed, to another calling code (fails when it stays, so the field snaps back to the old country)",
    (typed, moved) => {
      expect(moveToCountry(typed, "BE", "FR")).toBe(moved);
    },
  );
});

async function bootPhoneCell(side: "server" | "browser", payload?: DmsPayload) {
  vi.resetModules();
  vi.stubEnv("SSR", side === "server");
  const formatters = new Map<string, DataType["formatter"]>();
  vi.stubGlobal("h", h);
  vi.stubGlobal("isObject", isObject);
  vi.stubGlobal("defineDmsPlugin", <T>(setup: T) => setup);
  vi.stubGlobal("useDefinedFunctions", () => ({ registerFunction: () => {} }));
  vi.stubGlobal("useSiteLayout", () => ({ findMatchingRoute: () => null }));
  vi.stubGlobal("TableViewFunctions", TableViewFunctions);
  vi.stubGlobal("FormFunctions", FormFunctions);
  vi.stubGlobal("useDmsState", engine.useDmsState);
  vi.stubGlobal("useDataTypes", () => ({
    registerDataType: (dataType: DataType) =>
      formatters.set(dataType.id, dataType.formatter),
  }));
  for (const name of [
    "formatNumber",
    "formatPrice",
    "formatPercentage",
    "formatTimeSpan",
    "formatDate",
  ]) {
    vi.stubGlobal(name, () => "");
  }
  const { default: register } =
    await import("../layers/dms-ui/app/plugins/register");
  const { preloadPageLayoutComponents } =
    await import("../layers/dms-layout/app/composables/page/usePageComponentPreload");
  const runtime = engine.createDmsFrontendRuntime(
    undefined,
    {},
    side === "server",
  );
  if (payload) engine.restoreDmsPayload(runtime, payload);
  const app = createApp({});
  engine.provideDmsFrontendRuntime(app, runtime);
  await app.runWithContext(() => register(engine.useDmsApp()));
  return {
    preloadPageLayoutComponents,
    draw: (value: string) =>
      app.runWithContext(() =>
        formatters.get("phone")?.default(value, "en-GB"),
      ),
    handedOver: () => structuredClone(engine.serializeDmsPayload(runtime)),
  };
}

const pageWith = (block: ComponentInfo): PageLayout => ({
  components: { block },
  layout: {},
});
const tableWith = (options: ComponentInfo["options"]) =>
  pageWith({ componentName: "DmsTableView", options });
const contactForm = {
  componentName: "DmsForm",
  options: { fields: [{ fields: [{ id: "contact", type: "phone" }] }] },
};

describe("phone cell", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("draws a stored E.164 value internationally on the server, and any other value as stored", async () => {
    const { draw } = await bootPhoneCell("server");
    expect(draw("+32494669443")).toBe("+32 494 66 94 43");
    expect(draw("0494669443")).toBe("0494669443");
  });

  it("draws the server's text from the first render of the page it hydrates", async () => {
    const server = await bootPhoneCell("server");
    const text = server.draw("+32494669443");
    const browser = await bootPhoneCell("browser", server.handedOver());
    expect(browser.draw("+32494669443")).toBe(text);
  });

  it.each([
    [
      "column",
      tableWith({ columns: [{ id: "contact", type: { id: "phone" } }] }),
    ],
    ["field", pageWith(contactForm)],
  ])(
    "is ready once the code of a page with a phone %s is in",
    async (_kind, layout) => {
      const { draw, preloadPageLayoutComponents } =
        await bootPhoneCell("browser");
      await preloadPageLayoutComponents(layout);
      expect(draw("+32494669443")).toBe("+32 494 66 94 43");
    },
  );

  it("is left out of a page whose closed form alone has a phone, and draws nothing until it is in, then the number", async () => {
    const { draw, preloadPageLayoutComponents } =
      await bootPhoneCell("browser");
    await preloadPageLayoutComponents(
      tableWith({
        columns: [{ id: "phone", type: { id: "string" } }],
        formComponents: { new: contactForm },
      }),
    );
    const drawn = computed(() => draw("+32494669443"));
    expect(drawn.value).toBeNull();
    await vi.waitFor(() => expect(drawn.value).toBe("+32 494 66 94 43"));
  });
});
