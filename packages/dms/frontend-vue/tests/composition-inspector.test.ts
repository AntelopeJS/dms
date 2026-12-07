// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp, h, nextTick, type App } from "vue";
import { z } from "zod";
import en from "../layers/dms-ui/app/entries/i18n/locales/ui-en-GB.json";
import CompositionInspector from "../layers/dms-ui/app/entries/components/block-preview/design-system/components/CompositionInspector";
import type { ProjectComposition } from "../layers/dms-ui/app/entries/utils/projectCompositions";
import { UButton, UIcon } from "./helpers/mockup-runtime";

const K = "dms.mockup.design_system";
const messagesSchema = z.object({
  dms: z.object({
    mockup: z.object({ design_system: z.record(z.string(), z.unknown()) }),
  }),
});
const ENGLISH = messagesSchema.parse(en).dms.mockup.design_system;

/** The English text of `key`, its plural form picked as vue-i18n does for two or three forms. */
function english(
  key: string,
  values: Record<string, string | number> = {},
  count?: number,
): string {
  const message = z.string().parse(ENGLISH[key.replace(`${K}.`, "")]);
  const forms = message.split(" | ");
  const at =
    count === undefined
      ? 0
      : forms.length === 2
        ? count === 1
          ? 0
          : 1
        : Math.min(count, forms.length - 1);
  return (forms[at] ?? message).replace(/\{(\w+)\}/g, (_, name: string) =>
    String(Object.hasOwn(values, name) ? values[name] : (count ?? "")),
  );
}

const BANNER: ProjectComposition = {
  name: "loyalty-banner",
  props: {},
  atoms: ["DmsCardPanel"],
  tree: { component: "DmsCardPanel" },
  usedIn: [{ mockup: "crm", places: 1 }],
};

let app: App | undefined;
let root: HTMLElement | undefined;

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({
    t: english,
    locale: { value: "en-GB" },
  }));
  vi.stubGlobal("useAuthFetch", () => ({
    $authFetch: () => Promise.resolve({ versions: [] }),
  }));
});

afterEach(() => {
  app?.unmount();
  root?.remove();
  vi.unstubAllGlobals();
});

it("names each other mockup with its count on one line, under one summary of every place (fails when a row says its count twice, as 'Used in 1 place' beside 'In the crm mockup')", async () => {
  root = document.createElement("div");
  document.body.append(root);
  app = createApp({
    render: () =>
      h(CompositionInspector, {
        composition: BANNER,
        places: [],
        elsewhere: [{ mockup: "crm", places: 1 }],
      }),
  });
  app.component("UButton", UButton);
  app.component("UIcon", UIcon);
  app.mount(root);
  await nextTick();

  const rows = [
    ...root.querySelectorAll("[data-dms-composition-inspector-elsewhere] p"),
  ].map((row) => row.textContent?.replace(/\s+/g, " ").trim());
  expect(rows).toEqual(["In the crm mockup · 1 place"]);
  expect(root.textContent?.match(/Used in 1 place/g)).toHaveLength(1);
});
