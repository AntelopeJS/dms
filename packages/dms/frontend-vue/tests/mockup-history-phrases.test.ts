// @vitest-environment jsdom
import { createApp } from "vue";
import { createI18n } from "vue-i18n";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../layers/dms-ui/app/entries/i18n/locales/ui-en-GB.json";
import fr from "../layers/dms-ui/app/entries/i18n/locales/ui-fr-FR.json";
import MockupHistoryPanel from "../layers/dms-ui/app/entries/components/block-preview/MockupHistoryPanel";
import {
  type MockupVersionListEntry,
  parseVersionList,
  type SummaryPhrase,
} from "../layers/dms-ui/app/entries/utils/mockupVersions";
import CompositionInspector from "../layers/dms-ui/app/entries/components/block-preview/design-system/components/CompositionInspector";
import { UButton, UIcon } from "./helpers/mockup-runtime";

const AT = new Date(2026, 11, 4, 9, 0).toISOString();

function entry(
  seq: number,
  summary: string,
  phrases?: SummaryPhrase[],
): MockupVersionListEntry {
  return {
    seq,
    at: AT,
    by: "you",
    summary,
    ...(phrases && { phrases }),
    comments: 0,
  };
}

const RADIUS: SummaryPhrase = {
  kind: "radius",
  values: { from: 8, to: 12 },
};

function i18nIn(locale: "en-GB" | "fr-FR") {
  return createI18n({
    legacy: false,
    locale,
    messages: { "en-GB": en, "fr-FR": fr },
  }).global;
}

let host: HTMLElement;
let unmount = (): void => undefined;

function summaries(
  locale: "en-GB" | "fr-FR",
  versions: readonly MockupVersionListEntry[],
): string[] {
  vi.stubGlobal("useI18n", () => i18nIn(locale));
  const app = createApp(MockupHistoryPanel, {
    versions,
    isLoading: false,
    hasFailed: false,
  });
  app.component("UButton", UButton);
  app.component("UIcon", UIcon);
  app.mount(host);
  unmount = () => app.unmount();
  return [...host.querySelectorAll("[data-dms-mockup-version-summary]")].map(
    (each) => each.textContent?.trim() ?? "",
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 4, 12, 0));
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  unmount();
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the summary of a version in the history panel", () => {
  it("says a radius change in French and in English from the same phrase (fails when the panel shows the stored English text)", () => {
    const versions = [
      entry(1, "Design system mode: Set the corner radius to 12 px", [RADIUS]),
    ];

    expect(summaries("fr-FR", versions)).toEqual(["Rayon des coins 8 → 12 px"]);
    unmount();
    host.replaceChildren();
    expect(summaries("en-GB", versions)).toEqual(["Corner radius 8 → 12 px"]);
  });

  it("words page changes in French, with the names past the third counted (fails when the plural forms of the names are not picked by the count)", () => {
    const versions = [
      entry(3, "Added A, B, C and 2 more", [
        { kind: "pages_added", values: { names: "A, B, C", count: 2 } },
      ]),
      entry(2, "Added A · Changed B", [
        { kind: "pages_added", values: { names: "A", count: 0 } },
        { kind: "pages_changed", values: { names: "B", count: 1 } },
      ]),
      entry(1, "Created with 1 page", [
        { kind: "created", values: { count: 1 } },
      ]),
    ];

    expect(summaries("fr-FR", versions)).toEqual([
      "Ajout de A, B, C et 2 autres",
      "Ajout de A · Modification de B et 1 autre",
      "Créée avec 1 page",
    ]);
    unmount();
    host.replaceChildren();
    expect(summaries("en-GB", versions)).toEqual([
      "Added A, B, C and 2 more",
      "Added A · Changed B and 1 more",
      "Created with 1 page",
    ]);
  });

  it("keeps the stored English text of a version without phrases (fails when an old version loses its text)", () => {
    expect(summaries("fr-FR", [entry(1, "Changed mockup settings")])).toEqual([
      "Changed mockup settings",
    ]);
  });

  it("keeps the stored text when one phrase is of a kind the viewer has no words for, a newer backend's, or misses a value (fails when the known phrases of a version show beside an unknown one, or a gap prints)", () => {
    const versions = [
      entry(3, "Stored three", [RADIUS, { kind: "from_the_future" }]),
      entry(2, "Stored two", [{ kind: "radius", values: { from: 8 } }]),
      entry(1, "Stored one", [{ kind: "constructor" }]),
    ];

    expect(summaries("fr-FR", versions)).toEqual([
      "Stored three",
      "Stored two",
      "Stored one",
    ]);
  });

  it("joins phrases with a dot and words the role, font and mode a phrase names (fails when an identifier prints raw next to its translated label)", () => {
    const versions = [
      entry(2, "Undo", [
        { kind: "undo" },
        { kind: "role", values: { role: "secondary", palette: "teal" } },
      ]),
      entry(1, "Logo", [{ kind: "logo", values: { mode: "dark" } }]),
    ];

    expect(summaries("fr-FR", versions)).toEqual([
      "Annulation · Rôle Secondaire : palette teal",
      "Logo Sombre défini",
    ]);
  });

  it("words the start a version began from by its label, for a preset, the DMS default and an import (fails when the history prints the raw id, hyphens included)", () => {
    const started = (start: string) =>
      entry(1, "Start", [{ kind: "start", values: { start } }]);

    expect(
      summaries("en-GB", [
        started("preset-terminal"),
        started("dms-default"),
        started("import-tokens-studio"),
      ]),
    ).toEqual([
      "Started from Terminal",
      "Started from DMS default",
      "Started from Tokens Studio",
    ]);
  });
});

describe("the words of every phrase kind", () => {
  const LOCALES = [
    ["en-GB", en],
    ["fr-FR", fr],
  ] as const;
  const KINDS = Object.entries(en.dms.mockup.history_phrase);

  it("has the same kinds in both languages", () => {
    expect(Object.keys(fr.dms.mockup.history_phrase)).toEqual(
      KINDS.map(([kind]) => kind),
    );
  });

  it.each(LOCALES)(
    "names in %s exactly the values its phrase carries, so no kind prints a gap or falls back to the English text (fails when a string names a value the renderer does not hand it, or the renderer asks for one the string never uses)",
    (locale, messages) => {
      const phrased = KINDS.map(([kind]) => {
        const message = Object.entries(messages.dms.mockup.history_phrase).find(
          ([key]) => key === kind,
        )?.[1];
        const names = [...(message?.matchAll(/\{(\w+)\}/g) ?? [])].map(
          ([, name]) => name ?? "",
        );
        const values = Object.fromEntries(
          names.map((name) => [name, name === "count" ? 2 : `<${name}>`]),
        );
        return { kind, values };
      });
      const texts = summaries(
        locale,
        phrased.map(({ kind, values }, index) =>
          entry(index + 1, "fallback", [{ kind, values }]),
        ),
      );

      expect(texts).toHaveLength(phrased.length);
      phrased.forEach(({ kind, values }, index) => {
        const text = texts[index] ?? "";
        expect(text, kind).not.toBe("fallback");
        expect(text, kind).not.toContain("{");
        for (const [name, value] of Object.entries(values)) {
          expect(text, `${kind}.${name}`).toContain(String(value));
        }
      });
    },
  );
});

describe("the phrases a list answer carries", () => {
  it("keeps the phrases of a mockup's versions and refuses a malformed one (fails when the parser drops them, or takes a value that is not text or a number)", () => {
    const listed = parseVersionList({
      versions: [{ ...entry(1, "Created"), phrases: [RADIUS] }],
    });
    const malformed = parseVersionList({
      versions: [
        {
          ...entry(1, "Created"),
          phrases: [{ kind: "radius", values: { to: {} } }],
        },
      ],
    });

    expect(listed?.[0]?.phrases).toEqual([RADIUS]);
    expect(malformed).toBeUndefined();
  });
});

describe("the summary of a version in the composition history", () => {
  const BANNER = {
    name: "banner",
    props: {},
    atoms: ["DmsCardPanel"],
    tree: { component: "DmsCardPanel" },
    usedIn: [],
  };
  const stored = {
    versions: [
      {
        seq: 3,
        at: AT,
        by: "disk",
        summary: "Changed banner",
        phrases: [{ kind: "composition_changed", values: { name: "banner" } }],
      },
      {
        seq: 2,
        at: AT,
        by: "disk",
        summary: "Created banner",
        phrases: [{ kind: "composition_created", values: { name: "banner" } }],
      },
      { seq: 1, at: AT, by: "disk", summary: "Created old" },
    ],
  };

  async function inspectorSummaries(
    locale: "en-GB" | "fr-FR",
  ): Promise<string[]> {
    vi.stubGlobal("useI18n", () => i18nIn(locale));
    vi.stubGlobal("useAuthFetch", () => ({
      $authFetch: () => Promise.resolve(stored),
    }));
    const app = createApp(CompositionInspector, {
      composition: BANNER,
      places: [],
      elsewhere: [],
    });
    app.component("UButton", UButton);
    app.component("UIcon", UIcon);
    app.mount(host);
    unmount = () => app.unmount();
    await vi.waitFor(() =>
      expect(
        host.querySelectorAll("[data-dms-composition-inspector-version]"),
      ).toHaveLength(3),
    );
    return [
      ...host.querySelectorAll("[data-dms-composition-inspector-version]"),
    ].map((row) => row.querySelector("span span")?.textContent?.trim() ?? "");
  }

  it("says a created and a changed composition in French and in English, and keeps an older entry's text (fails when the inspector shows the stored English text)", async () => {
    expect(await inspectorSummaries("fr-FR")).toEqual([
      "banner modifiée",
      "banner créée",
      "Created old",
    ]);
    unmount();
    host.replaceChildren();
    expect(await inspectorSummaries("en-GB")).toEqual([
      "Changed banner",
      "Created banner",
      "Created old",
    ]);
  });
});
