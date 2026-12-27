// @vitest-environment jsdom
import { computed, ref, shallowRef } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildFavoritePage,
  isFavoritePathValid,
} from "../layers/dms-layout/app/utils/favorites";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import { browserRuntime, engine } from "./helpers/api-data-runtime";
import { useFavoritePages } from "../layers/dms-layout/app/composables/favorites/useFavoritePages";

const translate = (text: string) =>
  text.startsWith("$") ? `t(${text.slice(1)})` : text;

const SETTINGS_PAGE = {
  id: "settings",
  displayName: "$page.settings.title",
  icon: "i-ph-gear",
};
const PROJECT_PAGE = {
  id: "project",
  displayName: "$cloud.project.title",
  icon: "i-ph-cube",
  validation: { requiredQueryParams: ["project"] },
};

const ROUTES = new Map([
  ["/settings", SETTINGS_PAGE],
  ["/projects/project", PROJECT_PAGE],
]);
const resolveRoute = (path: string) => {
  const metadata = ROUTES.get(path);
  return metadata ? { metadata } : null;
};

describe("buildFavoritePage", () => {
  it("keeps a plain page on its path and its translatable display name", () => {
    expect(
      buildFavoritePage({
        path: "/settings",
        metadata: SETTINGS_PAGE,
        query: { tab: "general" },
        translate,
      }),
    ).toEqual({
      id: "settings",
      path: "/settings",
      title: "$page.settings.title",
      icon: "i-ph-gear",
    });
  });

  it("keeps the query a page requires and names it after the page and its values", () => {
    expect(
      buildFavoritePage({
        path: "/projects/project",
        metadata: PROJECT_PAGE,
        query: { project: "p 1", service: "s1" },
        translate,
      }),
    ).toEqual({
      id: "/projects/project?project=p+1",
      path: "/projects/project?project=p+1",
      title: "t(cloud.project.title) · p 1",
      icon: "i-ph-cube",
    });
  });

  it("joins every required query value in the title", () => {
    expect(
      buildFavoritePage({
        path: "/projects/project/service",
        metadata: {
          ...PROJECT_PAGE,
          validation: { requiredQueryParams: ["project", "service"] },
        },
        query: { project: "p1", service: "s1" },
        translate,
      })?.title,
    ).toBe("t(cloud.project.title) · p1 · s1");
  });

  it("gives no favorite when a required query value is missing", () => {
    expect(
      buildFavoritePage({
        path: "/projects/project",
        metadata: PROJECT_PAGE,
        query: {},
        translate,
      }),
    ).toBe(null);
  });
});

describe("isFavoritePathValid", () => {
  it("accepts favorites of plain pages, with or without a query", () => {
    expect(isFavoritePathValid("/settings", resolveRoute)).toBe(true);
    expect(isFavoritePathValid("/settings?tab=x", resolveRoute)).toBe(true);
  });

  it("accepts a favorite carrying the query its page requires", () => {
    expect(
      isFavoritePathValid("/projects/project?project=p+1", resolveRoute),
    ).toBe(true);
  });

  it("drops favorites that match no page or lack a required query value", () => {
    expect(isFavoritePathValid("/unknown", resolveRoute)).toBe(false);
    expect(isFavoritePathValid("/projects/project", resolveRoute)).toBe(false);
  });
});

describe("the favorites a cookie holds", () => {
  const favoritesOf = (stored: JsonValue) => {
    vi.stubGlobal("computed", computed);
    vi.stubGlobal("useDmsCookie", () => shallowRef(stored));
    vi.stubGlobal("useDmsState", <T>(_key: string, initial: () => T) =>
      ref(initial()),
    );
    return useFavoritePages().sortedFavorites.value;
  };

  afterEach(() => vi.unstubAllGlobals());

  it("are the pages of this site only, whatever their pathname (fails when a stored path is linked as it is)", () => {
    const kept = { id: "a", path: "/projects/project?project=p+1", title: "A" };
    const paths = [
      "javascript:/settings",
      "https://other-site.invalid/settings",
      "//other-site.invalid/settings",
      "/\t/other-site.invalid/settings",
      "/\\other-site.invalid/settings",
      "settings",
    ];
    const others = paths.map((path) => ({ id: path, path, title: "B" }));
    expect(favoritesOf([...others, kept])).toEqual([kept]);
  });

  it("leave out what is no favorite, which would break the menu", () => {
    const kept = { id: "a", path: "/a", title: "A", icon: "i-ph-gear" };
    const malformed = [null, "/a", { path: "/b" }, { ...kept, title: 3 }];
    expect(favoritesOf([...malformed, kept])).toEqual([kept]);
    expect(favoritesOf({ 0: kept })).toEqual([]);
    expect(favoritesOf(null)).toEqual([]);
  });

  it("outlive the browser session", () => {
    vi.stubGlobal("computed", computed);
    vi.stubGlobal("useDmsCookie", engine.useDmsCookie);
    vi.stubGlobal("useDmsState", engine.useDmsState);
    browserRuntime();
    const write = vi.spyOn(document, "cookie", "set");
    useFavoritePages().toggleFavorite({ id: "a", path: "/a", title: "A" });
    expect(write).toHaveBeenCalledWith(
      expect.stringMatching(/^dms-favorite-pages=.*; max-age=[1-9]\d*/),
    );
  });
});
