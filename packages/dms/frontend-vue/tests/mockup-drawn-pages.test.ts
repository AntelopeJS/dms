import { expect, it } from "vitest";
import type { MockupState } from "../layers/dms-ui/app/entries/utils/mockup";
import { drawnPagesOf } from "../layers/dms-ui/app/entries/utils/mockupDrawnPages";
import { mockupPage } from "./helpers/mockup-runtime";

const registered = (id: string) => ({
  id,
  title: id,
  api: `/dms/pages/${id.replaceAll(".", "/")}`,
  components: [],
});

function drawnBeside(target: string): string[] {
  const state: MockupState = {
    name: "demo",
    revision: 1,
    issues: [],
    settings: {
      menu: {
        id: "settings",
        fullId: "settings",
        fullSlug: "/settings",
        displayName: "Settings",
        children: {},
        childrenOrders: [],
      },
      pages: [registered("settings"), registered("settings.members")],
    },
    pages: [
      mockupPage({
        id: "extra",
        place: { kind: "extension", target, menu: "settings" },
      }),
    ],
  };
  return drawnPagesOf(state, (text) => text).map(({ id }) => id);
}

it.each([
  ["settings", ["extra", "settings.members"]],
  ["settings.members", ["extra", "~settings"]],
])(
  "does not draw the page %s beside the one that extends it (fails when the Settings home, whose id the viewer changes, is drawn twice)",
  (target, ids) => {
    expect(drawnBeside(target)).toEqual(ids);
  },
);
