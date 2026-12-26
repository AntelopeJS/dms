// @vitest-environment jsdom
/**
 * What a table view does on arrival because its address asks for it. An
 * address opens forms and drawers, and asks the user before it runs an action
 * that acts by itself; a press on this dashboard that visits the same address
 * runs it at once.
 *
 * @packageDocumentation
 */
import { reactive, type Component } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  mountTableView,
  settleTable,
  tableViewRuntime,
} from "./helpers/table-view-runtime";
import { dispatchQuickActionTarget } from "../layers/dms-ui/app/entries/utils/dispatchQuickActionTarget";
import type { ActionTarget } from "../layers/dms-ui/app/composables/table-view/types/action-target";
import type { ConfirmOptions } from "../layers/dms-ui/app/composables/confirm/types";

interface Overlay {
  title?: string;
  confirmLabel?: string;
  componentOptions?: { submitDefaults?: object; submitUrl?: string };
}

type MountConfig = NonNullable<Parameters<typeof mountTableView>[0]>;

const ROW = { _id: "r1", name: "First" };
const LINK_DIALOG = "dms.link_action.title";
const ARCHIVE_ALL: ActionTarget = {
  type: "api",
  url: "/api/orders/archive-all",
  successMessage: "Archived",
};

const apps: Array<{ unmount: () => void }> = [];
const requests: string[] = [];
const overlays: Overlay[] = [];
let isConfirming = false;

async function arrive(query: Record<string, string>, config: MountConfig) {
  vi.stubGlobal("useDmsRoute", () => reactive({ path: "/orders", query }));
  vi.stubGlobal("useDmsRouter", () => ({ replace: async () => {} }));
  const { app } = await mountTableView({ isSoleTableView: true, ...config });
  apps.push(app);
  for (let turn = 0; turn < 4; turn += 1) await settleTable();
}

const pressed = (button: string) => ({
  quickAction: "button",
  quickActionComponent: "orders",
  quickActionButton: button,
});

const acting = () =>
  requests.filter((url) => !/\/(?:list|get|count)\b/.test(url));

beforeEach(async () => {
  localStorage.clear();
  requests.length = 0;
  overlays.length = 0;
  isConfirming = false;
  await tableViewRuntime(async (url: string) => {
    requests.push(url);
    return { results: [ROW], total: 1, offset: 0, limit: 10 };
  });
  vi.stubGlobal("findPageRoute", () => undefined);
  vi.stubGlobal(
    "navigateDms",
    vi.fn(async () => {}),
  );
  vi.stubGlobal("useOverlay", () => ({
    create: (
      _component: Component,
      { props }: { props: Overlay & Pick<ConfirmOptions, "onConfirm"> },
    ) => ({
      open: async () => {
        overlays.push(props);
        if (isConfirming) await props.onConfirm?.({});
        return isConfirming;
      },
      close: () => {},
    }),
  }));
});

afterEach(() => {
  apps.splice(0).forEach((app) => app.unmount());
  vi.unstubAllGlobals();
});

describe("a table button the address names", () => {
  const customButtons = [
    { id: "archive", label: "Archive all", target: ARCHIVE_ALL },
  ];

  it("asks before it sends the button's request, and sends it once confirmed", async () => {
    await arrive(pressed("archive"), { customButtons });
    expect(overlays).toMatchObject([
      { title: LINK_DIALOG, confirmLabel: "Archive all" },
    ]);
    expect(acting()).toEqual([]);

    isConfirming = true;
    await arrive(pressed("archive"), { customButtons });
    expect(acting()).toEqual(["/api/orders/archive-all"]);
  });

  it("runs at once after the quick action the user pressed, that time only", async () => {
    dispatchQuickActionTarget({
      type: "button",
      to: "/orders",
      component: "orders",
      button: "archive",
    });
    await arrive(pressed("archive"), { customButtons });
    expect(overlays).toEqual([]);
    expect(acting()).toEqual(["/api/orders/archive-all"]);

    await arrive(pressed("archive"), { customButtons });
    expect(overlays).toMatchObject([{ title: LINK_DIALOG }]);
    expect(acting()).toHaveLength(1);
  });

  it("asks before it runs another quick action, whose own button would then need no question", async () => {
    await arrive(pressed("chain"), {
      customButtons: [
        {
          id: "chain",
          label: "Chain",
          target: { type: "quickAction", id: "archive" },
        },
      ],
    });
    expect(overlays).toMatchObject([{ title: LINK_DIALOG }]);
  });

  it("opens what only opens, and asks the button's own question", async () => {
    await arrive(pressed("invite"), {
      customButtons: [
        {
          id: "invite",
          label: "Invite",
          target: { type: "modal", component: { componentName: "Invite" } },
        },
      ],
    });
    await arrive(pressed("archive"), {
      customButtons: [
        { ...customButtons[0], confirm: { title: "Archive everything?" } },
      ],
    });
    expect(overlays.map((overlay) => overlay.title)).toEqual([
      "Invite",
      "Archive everything?",
    ]);
  });
});

describe("a row the address names", () => {
  it("asks before the row's default action sends its request", async () => {
    await arrive(
      { record: "r1" },
      {
        rowActions: {
          custom: [
            {
              id: "close",
              label: "Close",
              isDefault: true,
              target: {
                type: "api",
                url: "/api/orders/close",
                successMessage: "Closed",
              },
            },
          ],
        },
      },
    );
    expect(overlays).toMatchObject([
      { title: LINK_DIALOG, confirmLabel: "Close" },
    ]);
    expect(acting()).toEqual([]);
  });

  it("opens its edit form without the filters of the address, which only a new row takes", async () => {
    const form = {
      componentName: "DmsFormBlock",
      options: { componentId: "form", pageId: "orders", submitUrl: "/x" },
    };
    const config: MountConfig = {
      rowActions: { edit: true, add: true },
      formComponents: { edit: form, new: form },
      queryParamFilters: { status: { field: "status" } },
    };
    await arrive({ record: "r1", status: "paid" }, config);
    await arrive(
      { quickAction: "add", quickActionComponent: "orders", status: "paid" },
      config,
    );
    const options = overlays.map((overlay) => overlay.componentOptions);
    expect(options).toHaveLength(2);
    expect(options[0]).toMatchObject({ submitUrl: "/x" });
    expect(options[0]).not.toHaveProperty("submitDefaults");
    expect(options[1]?.submitDefaults).toEqual({ status: "paid" });
  });
});
