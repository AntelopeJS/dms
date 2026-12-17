import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";
import type { AtomUsage } from "../layers/dms-ui/app/entries/utils/mockupAtomUsage";
import {
  designRungs,
  effectiveSetting,
  scopeOf,
  tunerTarget,
  usagesAt,
  widerSource,
  type TunerTarget,
} from "../layers/dms-ui/app/entries/utils/designTuner";
import en from "../layers/dms-ui/app/entries/i18n/locales/ui-en-GB.json";
import fr from "../layers/dms-ui/app/entries/i18n/locales/ui-fr-FR.json";

const SOLID_PRIMARY: TunerTarget = {
  atom: "button",
  variant: "primary-default",
  role: "primary",
  fill: "solid",
};

const usage = (variant: string, page = "orders"): AtomUsage => ({
  kind: "mockup",
  atom: "button",
  variant,
  page,
  pageTitle: page,
  block: "b",
});

describe("the Tuner's reach", () => {
  it("writes a variant, its role's family and the whole atom under three scopes (fails when a narrow change lands on a wider scope)", () => {
    expect(scopeOf(SOLID_PRIMARY, "variant")).toBe("primary-solid");
    expect(scopeOf(SOLID_PRIMARY, "role")).toBe("primary");
    expect(scopeOf(SOLID_PRIMARY, "atom")).toBe("*");
  });

  it("counts a button that names no fill under the atom's default fill (fails when `default` is read as a fill of its own)", () => {
    const usages = [
      usage("primary-default"),
      usage("primary-solid"),
      usage("primary-soft"),
      usage("neutral-ghost"),
    ];

    expect(usagesAt(usages, SOLID_PRIMARY, "variant", "solid")).toHaveLength(2);
    expect(usagesAt(usages, SOLID_PRIMARY, "role", "solid")).toHaveLength(3);
    expect(usagesAt(usages, SOLID_PRIMARY, "atom", "solid")).toHaveLength(4);
    expect(usagesAt(usages, SOLID_PRIMARY, "variant", "soft")).toHaveLength(1);
  });

  it("draws the most specific scope's value (fails when the whole atom's value hides a variant's own)", () => {
    const components = {
      button: { "*": { radius: "md" }, "primary-solid": { radius: "full" } },
    };

    expect(effectiveSetting(components, SOLID_PRIMARY, "radius")).toEqual({
      value: "full",
      scope: "primary-solid",
    });
    expect(
      effectiveSetting(
        components,
        { ...SOLID_PRIMARY, fill: "soft" },
        "radius",
      ),
    ).toEqual({ value: "md", scope: "*" });
  });
});

describe("where an inherited value is set", () => {
  const components = {
    button: { "*": { radius: "md" }, primary: { text: "sm" } },
  };

  it("names the wider reach a value comes from, seen from a narrower one (fails when an inherited value looks unset)", () => {
    expect(widerSource(components, SOLID_PRIMARY, "radius", "variant")).toBe(
      "atom",
    );
    expect(widerSource(components, SOLID_PRIMARY, "radius", "role")).toBe(
      "atom",
    );
    expect(widerSource(components, SOLID_PRIMARY, "text", "variant")).toBe(
      "role",
    );
  });

  it("names none for a value set at the reach it is seen from, or nowhere (fails when a value set here is called inherited)", () => {
    expect(
      widerSource(components, SOLID_PRIMARY, "radius", "atom"),
    ).toBeUndefined();
    expect(
      widerSource(components, SOLID_PRIMARY, "text", "role"),
    ).toBeUndefined();
    expect(
      widerSource(components, SOLID_PRIMARY, "padX", "variant"),
    ).toBeUndefined();
  });

  it("names none for a value set only on a narrower reach (fails when a variant's own value is said to come from its family)", () => {
    const own = { button: { "primary-solid": { radius: "full" } } };

    expect(widerSource(own, SOLID_PRIMARY, "radius", "role")).toBeUndefined();
    expect(widerSource(own, SOLID_PRIMARY, "radius", "atom")).toBeUndefined();
  });
});

const i18n = createI18n({
  legacy: false,
  locale: "en",
  messages: { en, fr },
});

describe("the Tuner's scope label", () => {
  it.each([
    ["en", "All primary buttons", "All success badges"],
    ["fr", "Tous les boutons primaires", "Tous les badges de succès"],
  ] as const)(
    "names a role's family as all of the role's atoms in %s (fails when it reads `Buttons · primary` or leaves the French role uninflected)",
    (locale, buttons, badges) => {
      i18n.global.locale.value = locale;
      const t = (key: string, values?: Record<string, string>): string =>
        i18n.global.t(key, values ?? {});
      const te = (key: string): boolean => i18n.global.te(key);
      const role = (target: TunerTarget): string | undefined =>
        designRungs({
          target,
          usages: [],
          settings: {},
          t,
          te,
        }).find((rung) => rung.id === "role")?.label;

      expect(role(SOLID_PRIMARY)).toBe(buttons);
      expect(
        role({
          atom: "badge",
          variant: "success-solid",
          role: "success",
          fill: "solid",
        }),
      ).toBe(badges);
    },
  );
});

describe("the Tuner on the sidebar, the nav and the chart", () => {
  it.each(["sidebar", "nav", "chart"] as const)(
    "offers the whole %s as its only reach, with no role or fill (fails when the atom gets the role and fill rungs of a button)",
    (atom) => {
      const target = tunerTarget(atom, "default", {});
      i18n.global.locale.value = "en";
      const rungs = designRungs({
        target,
        usages: [],
        settings: {},
        t: (key, values) => i18n.global.t(key, values ?? {}),
        te: (key) => i18n.global.te(key),
      });

      expect(target).toMatchObject({ role: null, fill: null });
      expect(rungs.map((rung) => rung.id)).toEqual(["atom"]);
      expect(rungs[0]?.label).not.toContain("tuner.");
    },
  );
});
