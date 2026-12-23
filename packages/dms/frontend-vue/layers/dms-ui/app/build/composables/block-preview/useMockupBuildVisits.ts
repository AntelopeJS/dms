import { computed, shallowRef, watch, type Ref } from "vue";
import type {
  BuildPlanChange,
  BuildPlanComment,
} from "../../utils/mockupBuildPlan";
import type { MockupMode } from "../../utils/mockupModes";
import type { MockupDatabase } from "./useMockupDatabase";

/** Where a click on the build page led: a page of the mockup, for one of its changes or not, or the database. */
export interface BuildVisit {
  place: string;
  change?: BuildPlanChange;
}

/** What the visits read of the workbench and move in it. */
export interface BuildVisitWorkbench {
  mode: Readonly<Ref<MockupMode>>;
  isOverview: Readonly<Ref<boolean>>;
  viewedPage: Readonly<Ref<{ id: string } | undefined>>;
  database: Pick<MockupDatabase, "isOpen" | "table" | "toggle" | "close">;
  openPage: (id: string) => void;
  /** Closes the page on screen, back to the diagram. */
  closePage: () => void;
  pins: { openId: Ref<string | undefined> };
  /** Opens the page of a block, selects the block and scrolls to it. */
  focusSpec: (pointer: string) => void;
}

const DATABASE_PLACE = "database";

function pagePlace(id: string): string {
  return `page:${id}`;
}

/**
 * The ways out of the build page into the Studio: a page, a block of it or a
 * comment on it, and a data model in the database. `visit` is the place one
 * of them led to while it is on screen, which offers the way back; it is
 * forgotten once the user goes elsewhere.
 */
export function useMockupBuildVisits(workbench: BuildVisitWorkbench) {
  const { mode, isOverview, viewedPage, database, pins } = workbench;
  const asked = shallowRef<BuildVisit>();
  const place = computed(() => {
    if (mode.value !== "pages") return undefined;
    if (database.isOpen.value) return DATABASE_PLACE;
    const page = isOverview.value ? undefined : viewedPage.value;
    return page && pagePlace(page.id);
  });
  const visit = computed(() =>
    asked.value?.place === place.value ? asked.value : undefined,
  );
  watch(visit, (now, before) => {
    if (before && !now) asked.value = undefined;
  });

  function openPage(id: string): void {
    asked.value = { place: pagePlace(id) };
    database.close();
    workbench.openPage(id);
  }

  return {
    visit,
    openPage,
    /** Opens the page `id` at `change`, its block selected; a change of the page itself, or a block the mockup no longer holds, opens the page alone. */
    openChange: (id: string, change: BuildPlanChange): void => {
      if ("detail" in change || change.pointer === undefined) openPage(id);
      else workbench.focusSpec(change.pointer);
      asked.value = { place: pagePlace(id), change };
    },
    openComment: ({ id, page }: BuildPlanComment): void => {
      if (!page) return;
      openPage(page.id);
      pins.openId.value = id;
    },
    openModel: (name: string): void => {
      asked.value = { place: DATABASE_PLACE };
      workbench.closePage();
      database.table.value = name;
      if (!database.isOpen.value) database.toggle();
    },
  };
}
