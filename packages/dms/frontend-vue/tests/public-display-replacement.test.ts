// @vitest-environment jsdom
import {
  createSSRApp,
  h,
  isVNode,
  type FunctionalComponent,
  type VNode,
} from "vue";
import { renderToString } from "vue/server-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registerDmsComponent } from "#dms/frontend-module";
import type { DataType } from "../layers/dms-core/app/composables/data-types/useDataType";
import {
  registerDisplayOnlyTypes,
  registerFileType,
  registerImageType,
} from "../layers/dms-ui/app/entries/composables/data-types/defaultMediaTypes";
import { registerMetricCellTypes } from "../layers/dms-ui/app/entries/composables/data-types/metricCells";
import { defined } from "./helpers/defined";

const REPLACED = [
  "DmsDisplayImage",
  "DmsDisplayFile",
  "DmsDisplayRichText",
  "DmsDisplayPassword",
  "DmsDisplayColor",
  "DmsImagePreview",
  "DmsFilePreview",
  "DmsSparklineChart",
];
for (const name of REPLACED) {
  const Replacement: FunctionalComponent = () =>
    h("i", { "data-replaced": name });
  registerDmsComponent(name, Replacement);
}

const types = new Map<string, DataType>();
const collect = (dataType: DataType) => types.set(dataType.id, dataType);
registerImageType(collect);
registerFileType(collect);
registerDisplayOnlyTypes(collect);
registerMetricCellTypes(collect);

async function replacedIn(node: () => VNode): Promise<string | null> {
  const host = document.createElement("div");
  host.innerHTML = await renderToString(createSSRApp({ render: node }));
  return (
    host.querySelector("[data-replaced]")?.getAttribute("data-replaced") ?? null
  );
}

function cell(
  id: string,
  value: string | { key: string }[] | undefined,
  options = {},
  row = {},
): VNode {
  const format = defined(types.get(id)?.formatter?.default);
  const drawn = format(value, "en", options, row);
  if (!isVNode(drawn)) throw new Error(`The ${id} cell draws no component.`);
  return drawn;
}

describe("a project's component registered under a display's name", () => {
  beforeEach(() => {
    vi.stubGlobal("h", h);
    vi.stubGlobal("useDmsApp", () => ({ $i18n: { t: String } }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ["image", "DmsDisplayImage"],
    ["file", "DmsDisplayFile"],
    ["rich_text", "DmsDisplayRichText"],
    ["password", "DmsDisplayPassword"],
    ["color", "DmsDisplayColor"],
  ])(
    "draws the %s data type's display (fails when the display is imported from its file)",
    async (id, name) => {
      const display = defined(types.get(id)?.displayComponent);
      expect(await replacedIn(() => h(display))).toBe(name);
    },
  );

  it("draws an image and a file cell (fails when the previews are imported from their files)", async () => {
    expect(await replacedIn(() => cell("image", [{ key: "a.png" }]))).toBe(
      "DmsImagePreview",
    );
    expect(await replacedIn(() => cell("file", "a.pdf"))).toBe(
      "DmsFilePreview",
    );
  });

  it("draws a sparkline cell (fails when the chart is imported from its file)", async () => {
    const sparkline = cell(
      "sparkline",
      undefined,
      { field: "trend" },
      {
        trend: [1, 3, 2],
      },
    );
    expect(await replacedIn(() => sparkline)).toBe("DmsSparklineChart");
  });
});
