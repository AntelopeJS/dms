import { describe, expect, it } from "vitest";
import {
  convertSiteLayoutTreeToTreeItems,
  convertSiteLayoutTreeToTreeItemsForModule,
} from "../layers/dms-ui/app/entries/types/tree";
import { defined } from "./helpers/defined";

type TreeNode = NonNullable<
  Parameters<typeof convertSiteLayoutTreeToTreeItems>[0]
>;

interface NodeFixture {
  id: string;
  fullId: string;
  hasAccess?: boolean;
  layoutUrl?: string;
  children?: NodeFixture[];
}

function node({ children = [], ...fixture }: NodeFixture): TreeNode {
  return {
    displayName: fixture.id,
    fullSlug: `/${fixture.fullId.replaceAll(".", "/")}`,
    ...fixture,
    children: Object.fromEntries(
      children.map((child) => [child.id, node(child)]),
    ),
    childrenOrders: children.map((child) => child.id),
  };
}

const page = (
  fullId: string,
  hasAccess = true,
  children: NodeFixture[] = [],
) => ({
  id: defined(fullId.split(".").pop()),
  fullId,
  hasAccess,
  layoutUrl: `/${fullId}/pagelayout`,
  children,
});

function tree(members: NodeFixture, extra: NodeFixture[] = []): TreeNode {
  return node({
    id: "",
    fullId: "",
    children: [
      {
        id: "workspace",
        fullId: "workspace",
        hasAccess: true,
        children: [members, page("workspace.roles"), ...extra],
      },
    ],
  });
}

function sidebarIds(root: TreeNode): string[] {
  const ids = (
    items: ReturnType<typeof convertSiteLayoutTreeToTreeItems>[number],
  ) =>
    items.flatMap((item): string[] => [
      String(item.fullId),
      ...ids(item.children ?? []),
    ]);
  return ids(convertSiteLayoutTreeToTreeItems(root).flat());
}

describe("the sidebar", () => {
  it("lists the reachable pages nested under a page left out of it", () => {
    const root = tree(
      page("workspace.members", false, [page("workspace.members.invites")]),
    );
    expect(sidebarIds(root)).toEqual([
      "workspace",
      "workspace.members.invites",
      "workspace.roles",
    ]);
  });

  it("still drops a group left out of it, with what it holds", () => {
    const root = tree(page("workspace.members"), [
      {
        id: "billing",
        fullId: "workspace.billing",
        hasAccess: false,
        children: [page("workspace.billing.invoices")],
      },
    ]);
    expect(sidebarIds(root)).not.toContain("workspace.billing.invoices");
  });

  it("lists the reachable pages of a first-level page left out of it, in its place (fails when the whole branch is dropped, so no link leads to them)", () => {
    const root = node({
      id: "",
      fullId: "",
      children: [
        page("members", false, [page("members.invites")]),
        page("orders"),
      ],
    });
    expect(sidebarIds(root)).toEqual(["members.invites", "orders"]);
  });

  it("lists them in a module's sidebar too (fails when only the dashboard's own sidebar does)", () => {
    const root = node(
      page("crm", true, [
        page("crm.members", false, [page("crm.members.invites")]),
        page("crm.orders"),
      ]),
    );
    const items = convertSiteLayoutTreeToTreeItemsForModule(root).flat();
    expect(
      items
        .filter((item) => item.type !== "label")
        .map((item) => String(item.fullId)),
    ).toEqual(["crm.members.invites", "crm.orders"]);
  });
});
