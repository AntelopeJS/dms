import { describe, expect, it } from "vitest";
import { homepageFallback } from "../layers/dms-layout/app/composables/page/useFirstAccessiblePage";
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

const OWNER_BUILDING = { ownerInDevelopment: true };
const VISITOR = { ownerInDevelopment: false };

describe("homepageFallback", () => {
  it("shows the owner in development an empty project when only the built-in settings and modules exist (fails on a settings redirect that hides the empty back office)", () => {
    expect(homepageFallback(tree(BUILT_IN), OWNER_BUILDING)).toEqual({
      kind: "empty-project",
    });
  });

  it("sends anyone else to the first page they can open, settings included, when the project has no page of its own (fails on an empty screen for a member who can open settings)", () => {
    expect(homepageFallback(tree(BUILT_IN), VISITOR)).toEqual({
      kind: "redirect",
      path: "/settings",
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

  it("is no access when no page at all is open to the person (fails on a redirect to a denied page)", () => {
    const answer = homepageFallback(
      tree({
        ...BUILT_IN,
        settings: { slug: "/settings", hasAccess: false },
        reports: { slug: "/reports", hasAccess: false },
      }),
      VISITOR,
    );
    expect(answer).toEqual({ kind: "no-access" });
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

  it("title the two screens in French as decided (fails on a reworded or swapped title)", () => {
    expect(fr.page.homepage.owner_empty.title).toBe(
      "Votre back office est vide",
    );
    expect(fr.page.homepage.no_access.title).toBe(
      "Aucune page ne vous est accessible",
    );
  });
});
