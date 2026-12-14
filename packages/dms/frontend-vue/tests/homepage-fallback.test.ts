import { describe, expect, it } from "vitest";
import {
  firstAccessiblePagePath,
  homepageFallback,
} from "../layers/dms-layout/app/composables/page/useFirstAccessiblePage";
import type { SiteLayoutTree } from "../layers/dms-core/app/types/page";
import en from "../layers/dms-layout/app/entries/i18n/locales/layout-en-GB.json";
import fr from "../layers/dms-layout/app/entries/i18n/locales/layout-fr-FR.json";

interface NodeSpec {
  slug?: string;
  hasAccess?: boolean;
  hidden?: boolean;
  isModuleRoot?: boolean;
  children?: Record<string, NodeSpec>;
}

function node(id: string, spec: NodeSpec): SiteLayoutTree {
  const children = Object.fromEntries(
    Object.entries(spec.children ?? {}).map(([childId, child]) => [
      childId,
      node(childId, child),
    ]),
  );
  return {
    id,
    fullId: id,
    displayName: id,
    fullSlug: spec.slug ?? "",
    layoutUrl: spec.slug ? `${spec.slug}/pagelayout` : undefined,
    hasAccess: spec.hasAccess,
    hidden: spec.hidden,
    isModuleRoot: spec.isModuleRoot,
    children,
    childrenOrders: Object.keys(children),
  };
}

const tree = (children: Record<string, NodeSpec>): SiteLayoutTree =>
  node("root", { children });

const BUILT_IN = {
  modules: {
    slug: "/modules",
    children: { store: { slug: "/modules/store" } },
  },
  settings: { slug: "/settings" },
} satisfies Record<string, NodeSpec>;

describe("homepageFallback", () => {
  it("is an empty project when only the built-in settings and modules exist (fails on a resolver that targets settings, which every signed-in person can open)", () => {
    expect(homepageFallback(tree(BUILT_IN))).toEqual({ kind: "empty-project" });
    expect(firstAccessiblePagePath(tree(BUILT_IN))).toBe("/settings");
  });

  it("is an empty project without a tree (fails on a resolver that throws before the layout loads)", () => {
    expect(homepageFallback(undefined)).toEqual({ kind: "empty-project" });
  });

  it("is no access when every project page is denied (fails on an empty project screen for a person who has pages they cannot open)", () => {
    const answer = homepageFallback(
      tree({
        ...BUILT_IN,
        reports: { slug: "/reports", hasAccess: false },
      }),
    );
    expect(answer).toEqual({ kind: "no-access" });
  });

  it("redirects to the first accessible page in tree order, skipping a denied one before it", () => {
    const answer = homepageFallback(
      tree({
        first: { slug: "/first", hasAccess: false },
        second: { slug: "/second" },
        third: { slug: "/third" },
      }),
    );
    expect(answer).toEqual({ kind: "redirect", path: "/second" });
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
    );
    expect(answer).toEqual({ kind: "redirect", path: "/library/guide" });
  });

  it("never targets a hidden page or a page with a route parameter (fails on a resolver that counts them as pages)", () => {
    const answer = homepageFallback(
      tree({
        secret: { slug: "/secret", hidden: true },
        detail: { slug: "/orders/:id" },
      }),
    );
    expect(answer).toEqual({ kind: "empty-project" });
  });

  it("never targets a module root's pages, at any level (fails on a resolver that walks into module roots)", () => {
    const answer = homepageFallback(
      tree({
        marketing: {
          isModuleRoot: true,
          slug: "/marketing",
          children: { funnel: { slug: "/marketing/funnel" } },
        },
      }),
    );
    expect(answer).toEqual({ kind: "empty-project" });
  });

  it("skips the settings and modules ids only at the top level (fails on a resolver that drops a project page whose id is settings)", () => {
    const answer = homepageFallback(
      tree({
        ...BUILT_IN,
        app: { children: { settings: { slug: "/app/settings" } } },
      }),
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
    expect(filledKeys(en.page.homepage)).toHaveLength(8);
  });

  it("title the three screens in French as decided (fails on a reworded or swapped title)", () => {
    expect(fr.page.homepage.owner_empty.title).toBe(
      "Votre back office est vide",
    );
    expect(fr.page.homepage.empty.title).toBe("Rien à afficher pour l’instant");
    expect(fr.page.homepage.no_access.title).toBe(
      "Aucune page ne vous est accessible",
    );
  });
});
