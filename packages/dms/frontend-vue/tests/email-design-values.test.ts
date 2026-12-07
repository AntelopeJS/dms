import {
  type CompiledDesign,
  compileDesign,
  type DesignSource,
  dmsDefaultDesign,
  parseDesign,
  generatePalette,
  parseCssColor,
} from "@antelopejs/dms-design";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type Component, createSSRApp, defineComponent, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { createI18n } from "vue-i18n";
import {
  emailStyles,
  emailStylesOf,
} from "../layers/dms-layout/app/emails/components/index";
import en from "../layers/dms-layout/app/entries/i18n/locales/layout-en-GB.json";
import { defined } from "./helpers/defined";

interface EmailModule {
  default: Component;
}

const emails = import.meta.glob<EmailModule>(
  "../layers/dms-layout/app/emails/*.vue",
  { eager: true },
);

const ELEMENTS = {
  EHtml: "html",
  EHead: "head",
  EBody: "body",
  EContainer: "div",
  ESection: "section",
  EHeading: "h1",
  EText: "p",
  EButton: "a",
  EImg: "img",
  EHr: "hr",
  EPreview: "span",
};

const EMAIL_PROPS = {
  userName: "Ada",
  newEmail: "ada@new.test",
  email: "ada@new.test",
  signupLink: "https://admin.example.com/auth/signup?token=t",
  resetCode: "482913",
  code: "482913",
  expiresIn: "24 hours",
  expiresInHours: 24,
  expiresInDays: 7,
  partial: true,
  failedSources: ["media"],
};

const HEX = /#[\da-f]{6}\b/giu;

function srgbToken(hex: string) {
  return {
    $type: "color",
    $value: {
      colorSpace: "srgb",
      components: [1, 3, 5].map(
        (index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255,
      ),
    },
  };
}

/** A complete role palette, as the compiler requires, around the brand's terracotta. */
const TERRACOTTA = Object.fromEntries(
  Object.entries(generatePalette(defined(parseCssColor("#e07a4f"))).steps).map(
    ([step, $value]) => [step, { $type: "color", $value }],
  ),
);

const BRANDED_FILES = new Map([
  [
    "theme.json",
    JSON.stringify({
      resolver: "design.resolver.json",
      roles: { primary: "terracotta" },
    }),
  ],
  [
    "design.resolver.json",
    JSON.stringify({
      version: "2025.10",
      sets: { base: { sources: [{ $ref: "base.tokens.json" }] } },
      resolutionOrder: [{ $ref: "#/sets/base" }],
    }),
  ],
  [
    "base.tokens.json",
    JSON.stringify({
      color: {
        terracotta: {
          ...TERRACOTTA,
          400: srgbToken("#e07a4f"),
          950: srgbToken("#2a1006"),
        },
      },
      ui: { "text-toned": srgbToken("#5c3a2e") },
    }),
  ],
]);

const branded = defined(parseDesign((file) => BRANDED_FILES.get(file)));

const dms = dmsDefaultDesign();

function resolvedOf(
  ...project: readonly DesignSource[]
): CompiledDesign["resolved"] {
  return compileDesign([...dms.sources, ...project], dms).resolved;
}

function element(tag: string) {
  return defineComponent({
    inheritAttrs: false,
    setup:
      (_, { attrs, slots }) =>
      () =>
        h(tag, { style: attrs.style }, slots.default?.()),
  });
}

async function renderEmail(component: Component): Promise<string> {
  vi.stubGlobal("useDmsAppConfig", () => ({}));
  vi.stubGlobal("useDmsRuntimeConfig", () => ({ public: {} }));
  const app = createSSRApp(component, EMAIL_PROPS);
  app.use(createI18n({ legacy: false, locale: "en", messages: { en } }));
  Object.entries(ELEMENTS).forEach(([name, tag]) =>
    app.component(name, element(tag)),
  );
  return renderToString(app);
}

const templates = Object.entries(emails).map(
  ([path, module]) =>
    [
      defined(path.split("/").pop()).replace(".vue", ""),
      module.default,
    ] as const,
);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("e-mail colors", () => {
  it("follow a changed token: the project's primary fills the button, with its ink, and its text token colors the text; styles with written colors fail it", () => {
    const byDefault = resolvedOf();
    const project = emailStylesOf(resolvedOf(branded));
    expect(project.button).toMatchObject({
      backgroundColor: "#e07a4f",
      color: "#150803",
    });
    expect(project.text.color).toBe("#5c3a2e");
    expect(emailStylesOf(byDefault).button.backgroundColor).toBe(
      byDefault.light["--dms-accent-fill"],
    );
    expect(byDefault.light["--dms-accent-fill"]).not.toBe("#e07a4f");
  });

  it("are the project's: emailStyles reads virtual:dms-design/resolved; styles that keep values of their own fail it", () => {
    expect(emailStyles).toEqual(emailStylesOf(resolvedOf()));
  });

  it.each(templates)(
    "%s writes no color the design system does not resolve; a template or style with a written hex fails it",
    async (_name, component) => {
      const values = new Set(Object.values(resolvedOf().light));
      const colors = (await renderEmail(component)).match(HEX) ?? [];
      expect(colors.length).toBeGreaterThan(0);
      expect(
        colors.filter((color) => !values.has(color.toLowerCase())),
      ).toEqual([]);
    },
  );
});
