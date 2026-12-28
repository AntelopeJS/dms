import { afterEach, describe, expect, it, vi } from "vitest";
import { dispatchQuickActionTarget } from "../layers/dms-layout/app/composables/page/useQuickActions";
import { findServedQuickAction } from "../layers/dms-ui/app/entries/utils/dispatchQuickActionTarget";
import {
  QUICK_ACTION_ADD,
  QUICK_ACTION_BUTTON,
  QUICK_ACTION_BUTTON_KEY,
  QUICK_ACTION_COMPONENT_KEY,
  QUICK_ACTION_QUERY_KEY,
} from "../layers/dms-ui/app/types/quick-actions";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("dispatchQuickActionTarget", () => {
  it("routes open-form actions to the target table", () => {
    const navigateDms = vi.fn();
    vi.stubGlobal("navigateDms", navigateDms);

    dispatchQuickActionTarget({
      type: "openForm",
      to: "/members",
      component: "members-table",
    });

    expect(navigateDms).toHaveBeenCalledWith({
      path: "/members",
      query: {
        [QUICK_ACTION_QUERY_KEY]: QUICK_ACTION_ADD,
        [QUICK_ACTION_COMPONENT_KEY]: "members-table",
      },
    });
  });

  it("routes button actions to the target table with the button to press", () => {
    const navigateDms = vi.fn();
    vi.stubGlobal("navigateDms", navigateDms);

    dispatchQuickActionTarget({
      type: "button",
      to: "/settings/workspace/members",
      component: "table",
      button: "invite",
    });

    expect(navigateDms).toHaveBeenCalledWith({
      path: "/settings/workspace/members",
      query: {
        [QUICK_ACTION_QUERY_KEY]: QUICK_ACTION_BUTTON,
        [QUICK_ACTION_COMPONENT_KEY]: "table",
        [QUICK_ACTION_BUTTON_KEY]: "invite",
      },
    });
  });
});

describe("findServedQuickAction", () => {
  const action = (category: string, id: string): QuickActionInfo => ({
    id,
    category: { id: category, displayName: category },
    displayName: id,
    icon: "i-ph-plus",
    target: { type: "navigate", to: `/${category}/${id}` },
  });
  const served = {
    "sales:create": action("sales", "create"),
    "crm:create": action("crm", "create"),
    "crm:import": action("crm", "import"),
  };

  it("finds an action by its full key, or by a bare id one category uses (fails when a bare id two categories share runs the first one served)", () => {
    expect(findServedQuickAction(served, "crm:create")).toBe(
      served["crm:create"],
    );
    expect(findServedQuickAction(served, "import")).toBe(served["crm:import"]);
    expect(findServedQuickAction(served, "create")).toBeUndefined();
  });
});
