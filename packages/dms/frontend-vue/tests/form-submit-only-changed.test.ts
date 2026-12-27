import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computed, effectScope, ref, watch, type EffectScope } from "vue";
import { HttpMethod } from "../layers/dms-core/app/types/http";
import { isString } from "../layers/dms-core/app/utils/type-check";
import { formSubmitEvent } from "./helpers/form-submit-event";
import {
  collectSubmitData,
  createFieldValueComparer,
  useForm,
} from "../layers/dms-ui/app/composables/form/useForm";
import type { DataType } from "../layers/dms-core/app/composables/data-types/useDataType";
import { registerFieldTypes } from "../layers/dms-ui/app/entries/composables/data-types/registerFieldTypes";
import { sameRelationValue } from "../layers/dms-ui/app/entries/composables/data-types/relationValue";
import { defined } from "./helpers/defined";

const authFetch = vi.fn();
const dataTypes = new Map<string, DataType>([
  ["relation", { id: "relation", isSameValue: sameRelationValue }],
]);
registerFieldTypes((dataType) => dataTypes.set(dataType.id, dataType));
const getDataType = (type: string) => dataTypes.get(type);
let scope: EffectScope;

const field = (id: string, type = "string") => ({ id, type });
const FIELDS = ["status", "notes", "owner"].map((id) => ({
  id,
  label: id,
  component: { componentName: "DmsInputText" },
}));
/** The row as it was loaded, before a colleague changed its status. */
const LOADED_ROW = { status: "open", notes: "First call", owner: "ana" };

function setupForm(
  submitUrlMethod?: HttpMethod,
  fields: Parameters<typeof useForm>[0]["fields"] = FIELDS,
) {
  return defined(
    scope.run(() =>
      useForm({
        componentId: "form-1",
        pageId: "page-1",
        fields,
        fetchUrl: "/api/rows/get?id=row-1",
        submitUrl: "/api/rows/edit?id=row-1",
        submitUrlMethod,
      }),
    ),
  );
}

/** Edits only the notes of the loaded row, then saves. */
async function editNotes(form: ReturnType<typeof setupForm>) {
  form.initialValues.value = { ...LOADED_ROW };
  const edited = { ...LOADED_ROW, notes: "Second call" };
  Object.assign(form.state.value, edited);
  await form.onSubmit(formSubmitEvent(edited));
}

/** What the save sent: the record is read back after it. */
function sentBody() {
  const call = authFetch.mock.calls.findLast(
    ([url]) => url === "/api/rows/edit?id=row-1",
  );
  const body: unknown = call?.[1]?.body;
  return body;
}

beforeEach(() => {
  scope = effectScope();
  authFetch.mockResolvedValue({ success: true });
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("watch", watch);
  vi.stubGlobal("HttpMethod", HttpMethod);
  vi.stubGlobal("isString", isString);
  vi.stubGlobal("Color", { error: "error", success: "success", info: "info" });
  vi.stubGlobal("CONTENT_LANGUAGE_HEADER", "Content-Language");
  vi.stubGlobal("useToast", () => ({ add: vi.fn() }));
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: authFetch }));
  vi.stubGlobal("useDataTypes", () => ({ getDataType }));
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (key: string) => key,
    processApiMessage: (message: string) => message,
  }));
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("useDmsRoute", () => ({ query: {}, params: {} }));
  vi.stubGlobal("useComponentEvent", () => ({ sendComponentEvent: vi.fn() }));
  vi.stubGlobal("useEventedAction", () => ({
    execute: <Result>(action: () => Promise<Result>) => action(),
  }));
  vi.stubGlobal(
    "useWatch",
    (
      ...[_actions, _id, initial]: Parameters<
        typeof import("../layers/dms-core/app/composables/watch/useWatch").useWatch
      >
    ) => ({
      isLoading: ref(false),
      state: ref({ ...initial }),
    }),
  );
  vi.stubGlobal("navigateDms", vi.fn());
});

afterEach(() => {
  scope.stop();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("collectSubmitData with onlyChanged", () => {
  const fields = [field("status"), field("notes"), field("tags")];
  const initialValues = { status: "open", notes: "First", tags: ["a"] };

  it("leaves out the fields still holding the value they loaded", () => {
    expect(
      collectSubmitData(
        { status: "open", notes: "Second", tags: ["a"] },
        fields,
        { initialValues, onlyChanged: true },
      ),
    ).toEqual({ notes: "Second" });
  });

  it("still sends a cleared field as its empty value", () => {
    expect(
      collectSubmitData(
        { status: "open", notes: "First", tags: undefined },
        fields,
        { initialValues, onlyChanged: true },
      ),
    ).toEqual({ tags: [] });
  });

  it("leaves out a relation still referencing the rows it loaded", () => {
    const assignees = {
      id: "assignees",
      type: "relation",
      component: { componentName: "DmsInputRelation", options: {} },
    };
    expect(
      collectSubmitData(
        { assignees: "u-1", notes: "Second" },
        [assignees, field("notes")],
        {
          initialValues: {
            assignees: { _id: "u-1", name: "Ann" },
            notes: "First",
          },
          onlyChanged: true,
          isSameValue: createFieldValueComparer(getDataType),
        },
      ),
    ).toEqual({ notes: "Second" });
  });

  it("sends a relation pointing at another row", () => {
    const assignees = { id: "assignees", type: "relation" };
    expect(
      collectSubmitData({ assignees: "u-2" }, [assignees], {
        initialValues: { assignees: { _id: "u-1", name: "Ann" } },
        onlyChanged: true,
        isSameValue: createFieldValueComparer(getDataType),
      }),
    ).toEqual({ assignees: "u-2" });
  });

  it.each([
    ["added off", { debug: true }, { debug: true, trace: false }],
    ["added with no text", { region: "eu" }, { region: "eu", zone: "" }],
    ["with no text removed", { region: "eu", zone: "" }, { region: "eu" }],
    ["turned off", { debug: true }, { debug: false }],
  ])(
    "sends a list of pairs with one %s (fails when an empty or off pair counts as none)",
    (_label, loaded, flags) => {
      expect(
        collectSubmitData({ flags }, [field("flags", "key_value")], {
          initialValues: { flags: loaded },
          onlyChanged: true,
          isSameValue: createFieldValueComparer(getDataType),
        }),
      ).toEqual({ flags });
    },
  );

  it.each([
    ["the same pairs in another order", { a: "1", b: "" }, { b: "", a: "1" }],
    ["no list and one of no pair", null, {}],
    ["pairs of equal lists", { a: ["1"] }, { a: ["1"] }],
  ])(
    "leaves out a list of pairs that did not change: %s (fails when a form opens with a change nobody made)",
    (_label, loaded, flags) => {
      expect(
        collectSubmitData({ flags }, [field("flags", "key_value")], {
          initialValues: { flags: loaded },
          onlyChanged: true,
          isSameValue: createFieldValueComparer(getDataType),
        }),
      ).toEqual({});
    },
  );

  it("keeps the submit defaults", () => {
    expect(
      collectSubmitData({ status: "open" }, [field("status")], {
        initialValues,
        submitDefaults: { tenant: "t-1" },
        onlyChanged: true,
      }),
    ).toEqual({ tenant: "t-1" });
  });
});

describe("DMS form submitting a loaded record", () => {
  it("sends only what the user changed when it updates the record", async () => {
    await editNotes(setupForm());
    expect(sentBody()).toEqual({ notes: "Second call" });
  });

  it("leaves out a relation the user did not touch", async () => {
    const assignees = {
      id: "assignees",
      label: "Assignees",
      type: "relation",
      component: {
        componentName: "DmsInputRelation",
        options: { keyMapping: { value: "_id" } },
      },
    };
    const form = setupForm(undefined, [...FIELDS, assignees]);
    form.initialValues.value = {
      ...LOADED_ROW,
      assignees: { _id: "u-1", name: "Ann" },
    };
    const edited = { ...LOADED_ROW, notes: "Second call", assignees: "u-1" };
    Object.assign(form.state.value, edited);
    await form.onSubmit(formSubmitEvent(edited));
    expect(sentBody()).toEqual({ notes: "Second call" });
  });

  it("sends every value when it creates a row from the loaded one", async () => {
    await editNotes(setupForm(HttpMethod.post));
    expect(sentBody()).toEqual({ ...LOADED_ROW, notes: "Second call" });
  });
});
