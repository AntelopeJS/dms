import { vi } from "vitest";
import {
  type App,
  type Component,
  type FunctionalComponent,
  h,
  nextTick,
} from "vue";
import Form from "@nuxt/ui/components/Form.vue";
import FormField from "@nuxt/ui/components/FormField.vue";
import Input from "@nuxt/ui/components/Input.vue";
import SaveBar from "../../layers/dms-ui/app/components/save-bar/SaveBar.vue";
import type { FormProps } from "../../layers/dms-ui/app/composables/form/types/props";
import type { FormData } from "../../layers/dms-ui/app/composables/form/types/value";
import type { DmsFrontendRuntime } from "#dms/frontend-module";
import { engine, type ApiAnswer } from "./api-data-runtime";
import { defined } from "./defined";
import { host, mountForm, t } from "./form-runtime";

/** A request the form sent. */
interface FormCall {
  url: string;
  method: string;
  body?: FormData;
}

/** What the server answers a request of the form. */
type FormServer = (call: FormCall) => ApiAnswer | Promise<ApiAnswer>;

/** Stands in for Nuxt UI's alert: its title, and its actions as buttons. */
const AlertWithActions: FunctionalComponent<{
  title?: string;
  actions?: { label: string; onClick: () => void }[];
}> = (props, { slots }) =>
  h("section", [
    props.title,
    slots.description?.(),
    props.actions?.map((action) =>
      h("button", { type: "button", onClick: action.onClick }, action.label),
    ),
  ]);
AlertWithActions.props = ["title", "actions"];

/** Lets the requests answer, the form validate and the page draw. */
export async function settle(turns = 8): Promise<void> {
  for (let turn = 0; turn < turns; turn++) {
    await new Promise((resolve) => setTimeout(resolve));
    await nextTick();
  }
}

/**
 * Mounts a Form block in Nuxt UI's own form, with the save bar of the DMS,
 * over a fake server. A form opened again on the same `runtime` finds the
 * record its last opening read. Every input is a text input, but the ones
 * `inputs` holds by component name.
 */
export async function openForm(
  props: Partial<FormProps>,
  server: FormServer,
  runtime?: DmsFrontendRuntime,
  inputs: ReadonlyMap<string, Component> = new Map(),
) {
  const calls: FormCall[] = [];
  await engine.setupFrontendModules([]);
  const usedRuntime = runtime ?? engine.createDmsFrontendRuntime();
  vi.stubGlobal("useDmsAsyncData", engine.useDmsAsyncData);
  vi.stubGlobal("useAuthFetch", () => ({
    $authFetch: async (url: string, options: Partial<FormCall> = {}) => {
      const call = { url, method: options.method ?? "GET", body: options.body };
      calls.push(call);
      return server(call);
    },
  }));
  vi.stubGlobal("useEventedAction", () => ({
    execute: <Result>(action: () => Promise<Result>) => action(),
  }));
  vi.stubGlobal(
    "resolveDmsComponent",
    (name: string) => inputs.get(name) ?? Input,
  );
  await mountForm(props, undefined, (app: App) => {
    engine.provideDmsFrontendRuntime(app, usedRuntime);
    app.component("UForm", Form);
    app.component("UFormField", FormField);
    app.component("DmsSaveBar", SaveBar);
    app.component("UAlert", AlertWithActions);
  });
  await settle();
  return {
    calls,
    /** The bodies of the saves, in order. */
    saves: () =>
      calls.flatMap((call) => (call.url === "/api/save" ? [call.body] : [])),
  };
}

export const textField = (id: string) => ({
  id,
  label: id,
  type: "string",
  component: { componentName: "Text" },
});

export const inputOf = (id: string): HTMLInputElement =>
  defined(host.querySelector<HTMLInputElement>(`[data-field="${id}"] input`));

export async function typeIn(id: string, value: string): Promise<void> {
  const input = inputOf(id);
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await nextTick();
}

export async function submitForm(): Promise<void> {
  defined(host.querySelector("form")).dispatchEvent(
    new Event("submit", { cancelable: true }),
  );
  await settle();
}

export const showsUnsaved = (): boolean =>
  !!host.textContent?.includes(t("dms.save_bar.unsaved"));
