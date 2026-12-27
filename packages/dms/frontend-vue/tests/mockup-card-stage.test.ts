import { expect, it } from "vitest";
import type { MockupSummary } from "../layers/dms-ui/app/entries/utils/mockup";
import type { MockupRelatedPage } from "../layers/dms-ui/app/entries/utils/mockupBuilt";
import {
  badgeOf,
  isMockupName,
  stageOf,
  pageRowsOf,
} from "../layers/dms-ui/app/entries/utils/mockupCard";

const UPDATED = "2026-11-13T10:00:00.000Z";

/** A page of the mockup related to a built page, `kind` of it, whose built page `changed` or not. */
function related(
  id: string,
  changed: boolean,
  kind: "copy" | "extension" = "copy",
): MockupRelatedPage {
  return {
    id,
    title: id,
    built: {
      kind,
      ref: `/${id}`,
      builtChanged: changed,
      editedLocally: false,
      localBlocks: [],
    },
  };
}

function builtInto(
  pages: number,
  built: Array<{ changed: boolean; kind?: "copy" | "extension" }>,
): MockupSummary {
  return {
    name: "desk",
    pages,
    openComments: 0,
    updatedAt: UPDATED,
    captures: {},
    status: "built",
    builtAt: UPDATED,
    builtPages: built.map((_page, index) => ({
      path: `/page-${index}`,
      title: `Page ${index}`,
    })),
    relatedPages: built.map(({ changed, kind }, index) =>
      related(`page-${index}`, changed, kind),
    ),
  };
}

it("reads the stage from the built pages against the spec's pages, and a changed page outranks the count (fails on counting a changed page as progress, badging Built a build that skipped pages, or badging partial a spec with more built pages than pages)", () => {
  const unchanged = { changed: false };

  expect(stageOf({ ...builtInto(2, []), status: "draft" })).toEqual({
    kind: "draft",
  });
  expect(stageOf(builtInto(5, [unchanged, unchanged]))).toEqual({
    kind: "partial",
    built: 2,
    total: 5,
  });
  expect(stageOf(builtInto(2, [unchanged, unchanged]))).toEqual({
    kind: "built",
  });
  expect(stageOf(builtInto(1, [unchanged, unchanged]))).toEqual({
    kind: "built",
  });
  expect(stageOf(builtInto(5, [unchanged, { changed: true }]))).toEqual({
    kind: "out-of-sync",
  });
});

it("reads a mockup out of sync once the built page an extension of it extends changed, as once a copied one did (fails when the badge ignores extensions)", () => {
  expect(
    stageOf(
      builtInto(2, [{ changed: false }, { changed: true, kind: "extension" }]),
    ),
  ).toEqual({ kind: "out-of-sync" });
});

it("joins a built page whose route has a parameter to the page related to it, and links it nowhere (fails when it is listed twice, or its link leads to /orders/:id)", () => {
  const mockup = builtInto(1, [{ changed: false }]);
  const [related] = mockup.relatedPages;
  if (!related) throw new Error("no related page");
  const order = {
    ...related,
    built: { ...related.built, ref: "/orders/:id" },
  };

  expect(
    pageRowsOf({
      ...mockup,
      status: "built",
      builtAt: UPDATED,
      builtPages: [{ path: "/orders/:id", title: "Order" }],
      relatedPages: [order],
    }),
  ).toEqual([
    { key: "/orders/:id", title: "Order", path: undefined, related: order },
  ]);
});

it("gives each stage its own colour and the progress its counts (fails on a progress badge with no counts for its text, or two stages coloured alike)", () => {
  const badges = [
    badgeOf({ kind: "draft" }),
    badgeOf({ kind: "partial", built: 2, total: 5 }),
    badgeOf({ kind: "built" }),
    badgeOf({ kind: "out-of-sync" }),
  ];

  expect(new Set(badges.map(({ color }) => color)).size).toBe(4);
  expect(badges[1]?.params).toEqual({ built: 2, total: 5 });
});

it("accepts the names the API accepts and refuses the rest (fails on a rename reaching a path, an uppercase name, a name the mockup API answers on its own routes, or `new`, the Studio's page that creates a mockup)", () => {
  expect(["desk", "bike-rental-2", "0-start"].every(isMockupName)).toBe(true);
  expect(
    [
      "",
      "Desk",
      "a b",
      "../x",
      "-dash",
      "schema",
      "example",
      "new",
      "a".repeat(65),
    ].some(isMockupName),
  ).toBe(false);
});
