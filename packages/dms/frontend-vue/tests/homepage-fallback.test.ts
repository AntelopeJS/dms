import { describe, expect, it } from "vitest";
import { homepageFallback } from "../layers/dms-layout/app/composables/page/useFirstAccessiblePage";
import en from "../layers/dms-layout/app/entries/i18n/locales/layout-en-GB.json";
import fr from "../layers/dms-layout/app/entries/i18n/locales/layout-fr-FR.json";
import {
  buildSiteLayoutTree as tree,
  type SiteLayoutNodeSpec as NodeSpec,
} from "./helpers/site-layout-tree";

const BUILT_IN = {
  modules: {
    slug: "/modules",
    children: { store: { slug: "/modules/store" } },
  },
  settings: { slug: "/settings" },
} satisfies Record<string, NodeSpec>;

const OWNER_BUILDING = { ownerInDevelopment: true };
const VISITOR = { ownerInDevelopment: false };

describe("homepageFallback", () => {
  it("shows the owner in development an empty project when only the built-in settings and modules exist (fails on a settings redirect that hides the empty back office)", () => {
    expect(homepageFallback(tree(BUILT_IN), OWNER_BUILDING)).toEqual({
      kind: "empty-project",
    });
  });

  it("sends a member denied every project page to settings (fails on the no-access screen while settings is open to them)", () => {
    const answer = homepageFallback(
      tree({
        ...BUILT_IN,
        reports: { slug: "/reports", hasAccess: false },
      }),
      VISITOR,
    );
    expect(answer).toEqual({ kind: "redirect", path: "/settings" });
  });

  it("is an empty project for the owner in development and no access for anyone else without a tree (fails on a resolver that throws before the layout loads)", () => {
    expect(homepageFallback(undefined, OWNER_BUILDING)).toEqual({
      kind: "empty-project",
    });
    expect(homepageFallback(undefined, VISITOR)).toEqual({
      kind: "no-access",
    });
  });

  it("redirects to the first accessible page in tree order, skipping a denied one before it", () => {
    const answer = homepageFallback(
      tree({
        first: { slug: "/first", hasAccess: false },
        second: { slug: "/second" },
        third: { slug: "/third" },
      }),
      OWNER_BUILDING,
    );
    expect(answer).toEqual({ kind: "redirect", path: "/second" });
  });

  it("prefers a project page to settings (fails on a resolver that walks settings first)", () => {
    const answer = homepageFallback(
      tree({ ...BUILT_IN, reports: { slug: "/reports" } }),
      VISITOR,
    );
    expect(answer).toEqual({ kind: "redirect", path: "/reports" });
  });

  it("descends into a denied category to reach an accessible page (fails on a resolver that stops at the denied category)", () => {
    const answer = homepageFallback(
      tree({
        library: {
          slug: "/library",
          hasAccess: false,
          children: { guide: { slug: "/library/guide" } },
        },
      }),
      VISITOR,
    );
    expect(answer).toEqual({ kind: "redirect", path: "/library/guide" });
  });

  it("never counts a hidden page or a page with a route parameter as a project page (fails on a resolver that counts them as pages)", () => {
    const answer = homepageFallback(
      tree({
        secret: { slug: "/secret", hidden: true },
        detail: { slug: "/orders/:id" },
      }),
      OWNER_BUILDING,
    );
    expect(answer).toEqual({ kind: "empty-project" });
  });

  it("never targets a module's pages, at any level (fails on a resolver that walks into module roots or the modules section)", () => {
    const answer = homepageFallback(
      tree({
        modules: {
          slug: "/modules",
          children: {
            api: {
              isModuleRoot: true,
              slug: "/modules/api",
              children: { overview: { slug: "/modules/api/overview" } },
            },
          },
        },
        marketing: {
          isModuleRoot: true,
          slug: "/marketing",
          children: { funnel: { slug: "/marketing/funnel" } },
        },
      }),
      OWNER_BUILDING,
    );
    expect(answer).toEqual({ kind: "empty-project" });
  });

  it("skips the settings and modules ids only at the top level (fails on a resolver that drops a project page whose id is settings)", () => {
    const answer = homepageFallback(
      tree({
        ...BUILT_IN,
        app: { children: { settings: { slug: "/app/settings" } } },
      }),
      VISITOR,
    );
    expect(answer).toEqual({ kind: "redirect", path: "/app/settings" });
  });
});

describe("the homepage strings", () => {
  const filledKeys = (
    strings: typeof en.page.homepage | typeof fr.page.homepage,
  ): string[] =>
    Object.entries(strings).flatMap(([screen, texts]) =>
      Object.entries(texts)
        .filter(([, text]) => text.trim() !== "")
        .map(([key]) => `${screen}.${key}`),
    );

  it("exist in both locales (fails on a key added to one locale only, or left blank)", () => {
    expect(filledKeys(fr.page.homepage)).toEqual(filledKeys(en.page.homepage));
    expect(filledKeys(en.page.homepage)).toHaveLength(6);
  });
});
