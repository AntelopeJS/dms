// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, h, nextTick, shallowRef, type App } from "vue";
import { z } from "zod";
import en from "../layers/dms-ui/app/entries/i18n/locales/ui-en-GB.json";
import CompositionInspector from "../layers/dms-ui/app/entries/components/block-preview/design-system/components/CompositionInspector";
import { setRegionalPreferencesSource } from "../layers/dms-core/app/utils/regional";
import type { ProjectComposition } from "../layers/dms-ui/app/entries/utils/projectCompositions";
import { UButton, UIcon } from "./helpers/mockup-runtime";

const K = "dms.mockup.design_system";
const messagesSchema = z.object({
  dms: z.object({
    mockup: z.object({ design_system: z.record(z.string(), z.unknown()) }),
  }),
});
const ENGLISH = messagesSchema.parse(en).dms.mockup.design_system;
const HISTORY_FAILED = en.dms.mockup.history_failed;

/** The English text of `key`, its plural form picked as vue-i18n does for two or three forms. */
function english(
  key: string,
  values: Record<string, string | number> = {},
  count?: number,
): string {
  if (key === "dms.mockup.history_failed") return HISTORY_FAILED;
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

const presentError = vi.fn();
let app: App | undefined;
let root: HTMLElement | undefined;

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({
    t: english,
    locale: shallowRef("en-GB"),
  }));
  vi.stubGlobal("useAuthFetch", () => ({
    $authFetch: () => Promise.resolve({ versions: [] }),
  }));
  presentError.mockReset();
  vi.stubGlobal("useApiErrorPresenter", () => ({ presentError }));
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

type HistoryFetch = (
  url: string,
  init?: { method?: string },
) => Promise<{ versions: object[] }>;

const composition = (name: string): ProjectComposition => ({ ...BANNER, name });
const versionsOf = (name: string, seqs: number[]) => ({
  versions: seqs.map((seq) => ({
    seq,
    at: "2026-12-01T10:00:00.000Z",
    by: "you",
    summary: `${name} v${seq}`,
  })),
});
const isHistoryOf = (url: string, name: string) =>
  url.endsWith(`/${name}/history`);

async function settle(): Promise<void> {
  for (let round = 0; round < 8; round += 1) await Promise.resolve();
  await nextTick();
}

/** Mounts the inspector on `shown`, its history answered by `fetch`. */
async function open(
  fetch: HistoryFetch,
  shown = shallowRef(composition("alpha")),
): Promise<typeof shown> {
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: fetch }));
  vi.stubGlobal("useI18n", () => ({
    t: english,
    te: () => false,
    locale: shallowRef("en-GB"),
  }));
  root = document.createElement("div");
  document.body.append(root);
  app = createApp({
    render: () =>
      h(CompositionInspector, {
        composition: shown.value,
        places: [],
        elsewhere: [],
      }),
  });
  app.component("UButton", UButton);
  app.component("UIcon", UIcon);
  app.mount(root);
  await settle();
  return shown;
}

const rows = () =>
  [
    ...(root?.querySelectorAll("[data-dms-composition-inspector-version]") ??
      []),
  ].map((row) => row.querySelector("span span")?.textContent?.trim());

const pickRestore = async () => {
  root
    ?.querySelector<HTMLElement>("[data-dms-composition-inspector-restore]")
    ?.click();
  await settle();
};

describe("the history of the composition inspected", () => {
  it("keeps the list of the composition shown when the one left answers late (fails when any answer replaces the list)", async () => {
    let answerAlpha: (value: { versions: object[] }) => void = () => undefined;
    const shown = await open((url) =>
      isHistoryOf(url, "alpha")
        ? new Promise((resolve) => {
            answerAlpha = resolve;
          })
        : Promise.resolve(versionsOf("beta", [2, 1])),
    );

    shown.value = composition("beta");
    await settle();
    answerAlpha(versionsOf("alpha", [3, 2, 1]));
    await settle();

    expect(rows()).toEqual(["beta v2", "beta v1"]);
  });

  it("offers no version of the composition left while the next one's list is read (fails when the old rows stay, whose Restore then restores the composition shown)", async () => {
    const posts: string[] = [];
    const shown = await open((url, init) => {
      if (init?.method === "POST") posts.push(url);
      return isHistoryOf(url, "alpha")
        ? Promise.resolve(versionsOf("alpha", [3, 2, 1]))
        : new Promise(() => undefined);
    });
    expect(rows()).toHaveLength(3);

    shown.value = composition("beta");
    await settle();
    await pickRestore();

    expect(posts).toEqual([]);
    expect(rows()).toEqual([]);
  });

  it("is read again when the composition is (fails when only a new name reads it, so a version kept since never shows)", async () => {
    let seqs = [1];
    const shown = await open(() => Promise.resolve(versionsOf("alpha", seqs)));
    expect(rows()).toEqual(["alpha v1"]);

    seqs = [2, 1];
    shown.value = composition("alpha");
    await settle();

    expect(rows()).toEqual(["alpha v2", "alpha v1"]);
  });

  it("dates each version in the time zone and the clock of the user's profile (fails when it keeps the browser's)", async () => {
    setRegionalPreferencesSource(() => ({
      timeZone: "Asia/Tokyo",
      timeFormat: "h12",
    }));
    await open(() => Promise.resolve(versionsOf("alpha", [1])));
    setRegionalPreferencesSource(() => ({}));

    expect(
      root?.querySelector("[data-dms-composition-inspector-version]")
        ?.textContent,
    ).toMatch(/0?7:00\s?pm/i);
  });
});

describe("a request of the history that fails", () => {
  const failure = (status: number) =>
    Object.assign(new Error(String(status)), { status });

  it("tells the person a version was not restored, and offers it again (fails when the failure is dropped, so the click seems to have worked)", async () => {
    const refused = failure(500);
    await open((_, init) =>
      init?.method === "POST"
        ? Promise.reject(refused)
        : Promise.resolve(versionsOf("alpha", [2, 1])),
    );

    await pickRestore();

    expect(presentError).toHaveBeenCalledExactlyOnceWith(refused, {
      fallbackKey: "dms.mockup.save_failed",
    });
    expect(
      root?.querySelector("[data-dms-composition-inspector-restore][disabled]"),
    ).toBeNull();
  });

  it("says the history could not be loaded, and keeps the text for no version for a composition that has none (fails when a failed read says no version was kept yet)", async () => {
    let status = 502;
    const shown = await open(() => Promise.reject(failure(status)));
    expect(root?.textContent).toContain("The history could not be loaded.");
    expect(root?.textContent).not.toContain("No version kept yet");

    status = 404;
    shown.value = composition("beta");
    await settle();

    expect(root?.textContent).not.toContain("The history could not be loaded.");
    expect(root?.textContent).toContain("No version kept yet");
  });
});
