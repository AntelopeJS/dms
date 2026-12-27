import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computed, effectScope, ref, watch, type EffectScope } from "vue";
import { HttpMethod } from "../layers/dms-core/app/types/http";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import { isString } from "../layers/dms-core/app/utils/type-check";
import { formSubmitEvent } from "./helpers/form-submit-event";
import { useForm } from "../layers/dms-ui/app/composables/form/useForm";
import { defined } from "./helpers/defined";

/**
 * A save the server normalizes (a VAT number stripped of its spaces, the
 * empty rows of a list dropped): the form shows what the server stored, not
 * what was typed, and stays saved. A route answering the record (a table
 * view's edit route) is read without a second request; a route answering
 * anything else has the form read `fetchUrl` again.
 */
const GET_URL = "/api/settings/get";
const EDIT_URL = "/api/settings/edit";
const FIELDS = ["vatNumber", "headers"].map((id) => ({
  id,
  label: id,
  component: { componentName: "DmsInputText" },
}));
const LOADED = { vatNumber: "BE0698968934", headers: [] };
const TYPED = {
  vatNumber: "BE 0698 968 934",
  headers: [
    { name: "X-Token", value: "abc" },
    { name: "", value: "" },
  ],
};
const STORED = {
  vatNumber: "BE0698968934",
  headers: [{ name: "X-Token", value: "abc" }],
};

const authFetch = vi.fn();
let scope: EffectScope;
type EditAnswer =
  | ({ [Field in keyof typeof STORED]?: JsonValue } & {
      _id?: string;
      success?: boolean;
    })
  | string[]
  | undefined;
let answer: () => EditAnswer;

function setupForm(
  props: Partial<Parameters<typeof useForm>[0]> = {},
  onSaved: () => void = () => undefined,
) {
  return defined(
    scope.run(() =>
      useForm(
        {
          componentId: "form-1",
          pageId: "page-1",
          fields: FIELDS,
          fetchUrl: GET_URL,
          submitUrl: EDIT_URL,
          ...props,
        },
        { onSaved },
      ),
    ),
  );
}

async function saveTyped(form: ReturnType<typeof setupForm>) {
  form.initialValues.value = structuredClone(LOADED);
  Object.assign(form.state.value, structuredClone(TYPED));
  await form.onSubmit(formSubmitEvent(structuredClone(TYPED)));
}

const reads = () => authFetch.mock.calls.filter(([url]) => url === GET_URL);

beforeEach(() => {
  scope = effectScope();
  answer = () => structuredClone(STORED);
  authFetch.mockImplementation(async (url: string) =>
    url === EDIT_URL ? answer() : structuredClone(LOADED),
  );
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("watch", watch);
  vi.stubGlobal("HttpMethod", HttpMethod);
  vi.stubGlobal("isString", isString);
  vi.stubGlobal("Color", { error: "error", success: "success", info: "info" });
  vi.stubGlobal("CONTENT_LANGUAGE_HEADER", "Content-Language");
  vi.stubGlobal("useToast", () => ({ add: vi.fn() }));
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: authFetch }));
  vi.stubGlobal("useDataTypes", () => ({ getDataType: () => undefined }));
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

describe("DMS form after a save", () => {
  it("shows the values the route stored, and stays saved", async () => {
    const onSaved = vi.fn();
    const form = setupForm({}, onSaved);

    await saveTyped(form);

    expect(reads()).toHaveLength(0);
    expect(form.state.value).toMatchObject(STORED);
    expect(form.initialValues.value).toMatchObject(STORED);
    expect(form.submitSucceeded.value).toBe(true);

    expect(onSaved).toHaveBeenCalledTimes(2);
  });

  it("takes only the form's fields from the answer", async () => {
    answer = () => ({ ...structuredClone(STORED), _id: "s-1", success: true });
    const form = setupForm();

    await saveTyped(form);

    expect(form.state.value).not.toHaveProperty("_id");
    expect(form.state.value).not.toHaveProperty("success");
    expect(form.state.value.vatNumber).toBe(STORED.vatNumber);
  });

  it("keeps an answered value whose rows hold more than text", async () => {
    const headers = [{ name: "X-Token", rows: 2 }];
    answer = () => ({ vatNumber: "as stored", headers });
    const form = setupForm();

    await saveTyped(form);

    expect(form.state.value.vatNumber).toBe("as stored");
    expect(form.state.value.headers).toEqual(headers);
    expect(form.initialValues.value.headers).toEqual(headers);
  });

  it("reads the record again when the route answers no record", async () => {
    for (const body of [{ success: true }, undefined, ["s-1"]]) {
      authFetch.mockClear();
      answer = () => body;
      authFetch.mockImplementation(async (url: string) =>
        url === EDIT_URL ? answer() : structuredClone(STORED),
      );
      const onSaved = vi.fn();
      const form = setupForm({}, onSaved);

      await saveTyped(form);

      expect(reads(), JSON.stringify(body)).toHaveLength(1);
      expect(form.state.value).toMatchObject(STORED);
      expect(form.initialValues.value).toMatchObject(STORED);
      expect(form.submitSucceeded.value).toBe(true);
      expect(onSaved).toHaveBeenCalledTimes(2);
    }
  });

  it("keeps the values sent when that second read fails", async () => {
    answer = () => ({ success: true });
    authFetch.mockImplementation(async (url: string) => {
      if (url === EDIT_URL) return answer();
      throw new Error("offline");
    });
    const form = setupForm();

    await saveTyped(form);

    expect(form.state.value).toMatchObject(TYPED);
    expect(form.submitSucceeded.value).toBe(true);
  });

  it("applies nothing for a new row, an action or a redirect", async () => {
    answer = () => ({ vatNumber: "as stored" });
    const cases: Parameters<typeof setupForm>[0][] = [
      { submitUrlMethod: HttpMethod.post, kind: "create" },
      { kind: "action" },
      { redirectOnSuccess: "/settings" },
      { fetchUrl: undefined },
    ];
    for (const props of cases) {
      const form = setupForm(props);
      await saveTyped(form);
      expect(form.state.value.vatNumber, JSON.stringify(props)).not.toBe(
        "as stored",
      );
    }
  });

  it("opens the page its redirect names, and stays when the answer would turn that page into another site (fails when the filled redirect is not checked, or when a redirect the answer gives whole is refused)", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const cases = [
      { redirect: "/{{response.vatNumber}}", value: "sites", opens: "/sites" },
      { redirect: "/{{response.vatNumber}}", value: "/evil.example" },
      {
        redirect: "{{response.vatNumber}}",
        value: "https://pay.example/1",
        opens: "https://pay.example/1",
      },
    ];
    for (const { redirect, value, opens } of cases) {
      const navigate = vi.fn();
      vi.stubGlobal("navigateDms", navigate);
      answer = () => ({ vatNumber: value });
      await saveTyped(setupForm({ redirectOnSuccess: redirect }));
      expect(navigate.mock.calls, `${redirect} ${value}`).toEqual(
        opens ? [[opens]] : [],
      );
    }
  });
});
