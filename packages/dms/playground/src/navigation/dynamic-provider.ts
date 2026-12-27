import {
  type DynamicMenuItem,
  type MenuItemStatus,
  RegisterDynamicMenuProvider,
} from "@antelopejs/interface-dms/page";
import {
  DYNAMIC_NAVIGATION_DETAIL_SLUG,
  DYNAMIC_NAVIGATION_PROJECT_SLUG,
  dynamicNavigationCategory,
} from "./category";
import { ownEntry } from "../own-entry";

/** The projects the validation function of the project page knows. */
export const DEMO_PROJECT_IDS = ["invoicer", "resto-lucca", "sleepy-api"];
const DEMO_BADGES = { invoicer: "3" } satisfies Record<string, string>;
const STATUS_CYCLE: MenuItemStatus[] = [
  "success",
  "warning",
  "neutral",
  "error",
];
const UNKNOWN_PROJECT_ID = "archived-project";
const EXTRA_ENTRIES_ORDER = 50;
const OVERVIEW_PERMISSION_ID = `${dynamicNavigationCategory.fullId}.overview`;

/** How far each workspace rotated its statuses. */
const statusOffsets = new Map<string, number>();

const statusOf = (tenantId: string, index: number): MenuItemStatus => {
  const offset = statusOffsets.get(tenantId) ?? 0;
  const status = STATUS_CYCLE[(index + offset) % STATUS_CYCLE.length];
  return status ?? "neutral";
};

export function rotateDemoProjectStatuses(tenantId: string): MenuItemStatus[] {
  const offset = statusOffsets.get(tenantId) ?? 0;
  statusOffsets.set(tenantId, (offset + 1) % STATUS_CYCLE.length);
  return DEMO_PROJECT_IDS.map((_id, index) => statusOf(tenantId, index));
}

function buildDemoProjects(tenantId: string): DynamicMenuItem[] {
  return DEMO_PROJECT_IDS.map((id, index) => ({
    id,
    displayName: id,
    fullSlug: DYNAMIC_NAVIGATION_PROJECT_SLUG,
    query: { project: id },
    icon: "i-ph-cube",
    order: index,
    status: statusOf(tenantId, index),
    badge: ownEntry(DEMO_BADGES, id),
  }));
}

/** One entry per remaining `DynamicMenuItem` option. */
function buildOptionEntries(): DynamicMenuItem[] {
  return [
    {
      id: "lucca-detail",
      displayName: "resto-lucca (path)",
      description: "Fills the :projectId segment of the page slug",
      fullSlug: DYNAMIC_NAVIGATION_DETAIL_SLUG,
      params: { projectId: "resto-lucca" },
      icon: "i-ph-path",
      order: EXTRA_ENTRIES_ORDER,
    },
    {
      id: "launch",
      displayName: "Launch checklist",
      description: "An accent entry computed per request",
      fullSlug: DYNAMIC_NAVIGATION_PROJECT_SLUG,
      query: { project: "sleepy-api" },
      icon: "i-ph-rocket-launch",
      variant: "accent",
      order: EXTRA_ENTRIES_ORDER + 1,
      permissionId: OVERVIEW_PERMISSION_ID,
    },
    {
      id: UNKNOWN_PROJECT_ID,
      displayName: "Unknown project",
      description: "Fails the page validation and is redirected",
      fullSlug: DYNAMIC_NAVIGATION_PROJECT_SLUG,
      query: { project: UNKNOWN_PROJECT_ID },
      icon: "i-ph-question",
      order: EXTRA_ENTRIES_ORDER + 2,
    },
  ];
}

RegisterDynamicMenuProvider(
  dynamicNavigationCategory.fullId,
  (_user, tenantId) => [
    ...buildDemoProjects(tenantId),
    ...buildOptionEntries(),
  ],
);
