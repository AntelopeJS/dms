// @vitest-environment jsdom
/**
 * A footer figure with an explicit `format` writes the sum of a price column
 * in the main unit of its currency: the `summary` route adds up the stored
 * minor units, and `style: "currency"` on 1234 would otherwise write 1,234.
 * A major column and a column that is no price are written as they are.
 *
 * @packageDocumentation
 */
import { computed, createSSRApp, defineComponent, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { TableViewFooterSummaryConfig } from "../layers/dms-ui/app/composables/table-view/types";
import { tableViewColumn } from "./fixtures/tableViewColumn";

const engine = await import("#dms/frontend-module");
const SUM = 1234;

beforeAll(() => {
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("useDmsAsyncData", engine.useDmsAsyncData);
  vi.stubGlobal("useDmsState", engine.useDmsState);
  vi.stubGlobal("useI18n", () => ({ locale: { value: "en-US" } }));
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (text: string) => text,
  }));
  vi.stubGlobal("useDataTypes", () => ({ getDataType: () => undefined }));
  vi.stubGlobal("useAuthFetch", () => ({
    $authFetch: () => Promise.resolve({ sum: SUM }),
  }));
});

afterAll(() => vi.unstubAllGlobals());

async function footerSum(
  typeId: string,
  options: Record<string, string> | undefined,
  format: TableViewFooterSummaryConfig["format"],
): Promise<string> {
  const { useApiData } =
    await import("../layers/dms-core/app/composables/auth/useApiData");
  vi.stubGlobal("useApiData", useApiData);
  const { useTableFooter } =
    await import("../layers/dms-ui/app/entries/composables/table-view/useTableFooter");
  const column = tableViewColumn(
    "total",
    {
      type: {
        id: typeId,
        compareModes: [],
        filterComponents: {},
        inputComponent: options === undefined ? {} : { options },
      },
    },
    typeId,
  );
  const Footer = defineComponent({
    setup() {
      const { footer } = useTableFooter({
        footer: {
          summary: [
            { id: "sum", op: "sum", field: "total", label: "Sum", format },
          ],
        },
        columns: [column],
        location: "/api/orders",
        query: computed(() => ({})),
        dataKey: `footer-${typeId}`,
      });
      return () => h("p", footer.value?.summaries?.[0]?.value ?? "-");
    },
  });
  const runtime = engine.createDmsFrontendRuntime(undefined, {}, true);
  const app = createSSRApp(Footer);
  engine.provideDmsFrontendRuntime(app, runtime);
  return renderToString(app);
}

const EUROS = { style: "currency", currency: "EUR" } as const;

describe("a footer sum with an explicit format", () => {
  it("writes a minor price column in the main unit of its currency", async () => {
    expect(await footerSum("price", { unit: "minor" }, EUROS)).toBe(
      "<p>€12.34</p>",
    );
    expect(await footerSum("price", undefined, EUROS)).toBe("<p>€12.34</p>");
  });

  it("follows the decimals of the column's currency", async () => {
    expect(
      await footerSum(
        "price",
        { unit: "minor", currency: "JPY" },
        {
          style: "currency",
          currency: "JPY",
        },
      ),
    ).toBe("<p>¥1,234</p>");
  });

  it("writes a major price column as it is", async () => {
    expect(await footerSum("price", { unit: "major" }, EUROS)).toBe(
      "<p>€1,234.00</p>",
    );
  });

  it("leaves the sum of a column that is no price as it is", async () => {
    expect(await footerSum("number", undefined, EUROS)).toBe(
      "<p>€1,234.00</p>",
    );
  });
});
