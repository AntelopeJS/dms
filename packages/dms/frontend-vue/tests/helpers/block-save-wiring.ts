import "./vue-globals";
import { createApp, defineComponent, h, type App, type Component } from "vue";
import type { NamedValue } from "vue-i18n";
import { vi } from "vitest";
import type { ConfirmOptions } from "../../layers/dms-ui/app/composables/confirm/types";
import {
  useBlockSave,
  type UseBlockSave,
  type UseBlockSaveOptions,
} from "../../layers/dms-ui/app/entries/composables/block-save/useBlockSave";
import { resetUnsavedChanges } from "../../layers/dms-ui/app/entries/composables/unsaved-changes/registry";
import {
  mergeCells,
  server,
  type Cell,
  type Reply,
} from "./block-save-harness";
import { defined } from "./defined";

export interface ToastAction {
  label: string;
  icon?: string;
  color?: string;
  variant?: string;
  onClick: () => void;
}

export interface ToastInput {
  title?: string;
  description?: string;
  color?: string;
  icon?: string;
  duration?: number;
  actions?: ToastAction[];
}

export const words = (key: string, named?: NamedValue) =>
  named === undefined || Object.keys(named).length === 0
    ? key
    : `${key} ${JSON.stringify(named)}`;

/** `useBlockSave` mounted in a component, with the toasts, the dialogs and the leave guard it reaches recorded. */
export function wiring() {
  const toasts: ToastInput[] = [];
  const removed: (string | number)[] = [];
  const dialogs: ConfirmOptions[] = [];
  const decision = { confirm: true };
  let app: App | undefined;

  function install() {
    vi.stubEnv("SSR", false);
    vi.stubGlobal("useI18n", () => ({ t: words, locale: { value: "en-GB" } }));
    vi.stubGlobal("useToast", () => ({
      add: (toast: ToastInput) => {
        toasts.push(toast);
        return { id: toasts.length };
      },
      remove: (id: string | number) => {
        removed.push(id);
      },
    }));
    vi.stubGlobal("useOverlay", () => ({
      create: (
        _component: Component,
        { props }: { props: ConfirmOptions },
      ) => ({
        open: async () => {
          dialogs.push(props);
          return decision.confirm;
        },
      }),
    }));
    vi.stubGlobal("useDmsRoute", () => ({ path: "/page", query: {} }));
    vi.stubGlobal("useDmsRouter", () => ({ push: vi.fn() }));
  }

  function uninstall() {
    app?.unmount();
    app = undefined;
    resetUnsavedChanges();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    toasts.length = 0;
    removed.length = 0;
    dialogs.length = 0;
    decision.confirm = true;
  }

  function mount(
    overrides: Partial<UseBlockSaveOptions<Cell, number, Reply>> = {},
  ) {
    const route = server();
    let block: UseBlockSave<Cell, number> | undefined;
    app = createApp(
      defineComponent({
        setup() {
          block = useBlockSave<Cell, number, Reply>({
            keyOf: (change) => change.id,
            merge: mergeCells,
            mode: () => "immediate",
            send: route.send,
            describeError: (error) =>
              error instanceof Error ? error.message : "request failed",
            describe: (edit) => ({
              title: `Cell ${edit.key}`,
              before: String(edit.change.previous),
              after: String(edit.change.value),
            }),
            inverse: (written) =>
              written.map((change) => ({
                ...change,
                value: change.previous,
                previous: change.value,
              })),
            ...overrides,
          });
          return () => h("div");
        },
      }),
    );
    app.mount(document.createElement("div"));
    return { block: defined(block), route };
  }

  return { toasts, removed, dialogs, decision, install, uninstall, mount };
}

/** A toast as the user sees it: its words, tone, duration and the labels of its actions. */
export const shownToast = (toast: ToastInput | undefined) => ({
  title: defined(toast).title,
  color: toast?.color,
  duration: toast?.duration,
  actions: (toast?.actions ?? []).map((action) => action.label),
});

export const actionOf = (toast: ToastInput | undefined, label: string) =>
  defined(toast?.actions?.find((action) => action.label === label));
