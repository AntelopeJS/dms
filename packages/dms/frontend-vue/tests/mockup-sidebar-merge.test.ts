import type { NavigationMenuItem } from "@nuxt/ui";
import { describe, expect, it } from "vitest";
import { mockupMenu } from "../layers/dms-layout/app/entries/components/layout/mockupMenu";
import type {
  PreviewNavigation,
  PreviewNavigationSection,
} from "../layers/dms-ui/app/entries/utils/blockPreview";

const DEFAULT_SECTION = "PAGES";

function menuOf(
  sections: PreviewNavigationSection[],
  editable = false,
): NavigationMenuItem[][] {
  const navigation: PreviewNavigation = {
    sections,
    ...(editable && { editable: true }),
  };
  return mockupMenu(navigation, {
    defaultSection: DEFAULT_SECTION,
    emptySection: "No page yet",
    select: () => {},
  }).groups;
}

describe("the mockup's sidebar, the spec's own menu", () => {
  it("draws an empty mockup as an empty menu (fails when a mockup of an existing app starts with the app's pages)", () => {
    expect(menuOf([{ items: [] }])).toEqual([]);
  });
});
