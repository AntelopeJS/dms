import { computed, createSSRApp, h, ref, useAttrs } from "vue";
import { renderToString } from "vue/server-renderer";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { isObject } from "../layers/dms-core/app/utils/type-check";
import { changedFormKeys } from "../layers/dms-ui/app/entries/composables/unsaved-changes/formValue";
import type {
  DataType,
  DataTypeFormatter,
} from "../layers/dms-core/app/composables/data-types/useDataType";
import DisplayValue from "../layers/dms-ui/app/components/form/components/DisplayValue.vue";
import { childOf } from "../layers/dms-ui/app/entries/composables/data-types/cellHelpers";

describe("changedFormKeys reads own keys only", () => {
  it("finds a field named like an Object.prototype member unchanged while both sides hold nothing for it", () => {
    expect(changedFormKeys({ constructor: "" }, {}, ["constructor"])).toEqual(
      [],
    );
  });

  it("finds that field changed once a side holds a value for it", () => {
    expect(
      changedFormKeys({ constructor: "typed" }, {}, ["constructor"]),
    ).toEqual(["constructor"]);
  });
});

describe("a value drawn as a child of a cell", () => {
  it("keeps nodes, text, numbers and flags and writes any other value as text", () => {
    const node = h("span");
    expect(childOf(node)).toBe(node);
    expect(childOf("a")).toBe("a");
    expect(childOf(3)).toBe(3);
    expect(childOf(null)).toBeNull();
    expect(childOf({ a: 1 })).toBe("[object Object]");
    expect(childOf(["a", { a: 1 }])).toEqual(["a", "[object Object]"]);
  });
});

const registered = new Map<string, DataType["formatter"]>();

function formatterOf(
  id: string,
): NonNullable<DataType["formatter"]>["default"] {
  const formatter = registered.get(id)?.default;
  if (!formatter) throw new Error(`No formatter registered for ${id}`);
  return formatter;
}

beforeAll(async () => {
  vi.stubGlobal("h", h);
  vi.stubGlobal("isObject", isObject);
  for (const name of [
    "formatNumber",
    "formatPrice",
    "formatPercentage",
    "formatDate",
    "getBooleanLabel",
  ]) {
    vi.stubGlobal(name, () => "");
  }
  vi.stubGlobal("useDmsApp", () => ({
    $i18n: { t: (key: string) => key, locale: { value: "en" } },
  }));
  vi.stubGlobal("useI18n", () => ({
    t: (key: string) => key,
    locale: ref("en"),
  }));
  vi.stubGlobal("useDataTypes", () => ({
    registerDataType: (dataType: DataType) =>
      registered.set(dataType.id, dataType.formatter),
    getDataType: (id: string) => ({ id, formatter: registered.get(id) }),
  }));
  const { registerDefaultDataTypes } =
    await import("../layers/dms-ui/app/entries/composables/data-types/registerDefaults");
  registerDefaultDataTypes();
});

describe("a date cell given a value that is no date", () => {
  it("writes it as it is, where a date or a timestamp is read as one", () => {
    expect(formatterOf("relative_date")(true, "en", {}, {})).toBe("true");
  });
});

describe("an identity cell given a malformed avatar", () => {
  const avatarOf = (field: { key: string | number }) => {
    const cell = formatterOf("identity")(
      "Ada",
      "en",
      { avatarField: "avatar" },
      { avatar: field },
    );
    return isObject(cell) && isObject(cell.props)
      ? cell.props.avatar
      : undefined;
  };

  it("draws no avatar for a file key that is no text", () => {
    expect(avatarOf({ key: 5 })).toBeUndefined();
  });

  it("keeps the file of a text key", () => {
    expect(avatarOf({ key: "avatars/ada.png" })).toEqual({
      key: "avatars/ada.png",
    });
  });
});

describe("a record value that is marked as a node of Vue", () => {
  const FORGED: unknown = JSON.parse(
    '{"__v_isVNode":true,"type":"img","props":{"src":"x","onerror":"window.__pwn = 1"},"shapeFlag":1}',
  );
  const TEXT = "[object Object]";

  async function drawn(
    id: string,
    value: Parameters<DataTypeFormatter>[0],
  ): Promise<string> {
    const { useColumnValueRenderer } =
      await import("../layers/dms-ui/app/entries/composables/data-types/useColumnValueRenderer");
    const { renderColumnValue } = useColumnValueRenderer();
    const type = {
      id,
      compareModes: [],
      filterComponents: {},
      inputComponent: {},
    };
    const node = renderColumnValue({ accessorKey: "value", type }, { value });
    return renderToString(createSSRApp({ render: () => h("div", [node]) }));
  }

  it("is written as text in a cell of any type, alone or in a list (fails when the mark alone makes a value a node)", async () => {
    for (const type of ["unknown_type", "string", "select", "uuid"])
      for (const value of [FORGED, [FORGED], ["a", { nested: FORGED }]]) {
        const html = await drawn(type, value);
        expect(html).not.toContain("<img");
        expect(html).toContain("[object ");
      }
  });

  it("is written as text in a read-only field", async () => {
    vi.stubGlobal("computed", computed);
    vi.stubGlobal("useAttrs", useAttrs);
    const app = createSSRApp({
      render: () => h(DisplayValue, { modelValue: FORGED, type: "string" }),
    });
    const html = await renderToString(app);
    expect(html).not.toContain("<img");
    expect(html).toContain(TEXT);
  });

  it("leaves a plain object to the formatter of its type", async () => {
    const value = { city: "Liège", postalCode: "4000" };
    expect(await drawn("address", value)).toContain("4000 Liège");
  });
});
