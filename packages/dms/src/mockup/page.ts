import { CustomComponent } from "@antelopejs/interface-dms/base/custom";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import {
  MAX_TABLE_PAGE_SIZE,
  TableView,
} from "@antelopejs/interface-dms/base/table-view";
import {
  PageController,
  pagesCategory,
  RegisterPage,
} from "@antelopejs/interface-dms/page";
import { MOCKUP_LAYOUT } from "../pages/public/preview";
import { MOCKUP_API } from "./fixtures";

const { DateType, NumberType, StringType } = DefaultDataTypes;

/**
 * `/studio/<name>`: the viewer of `mockups/<name>/spec.json`, drawing each page
 * with `/dms-preview` and redrawing it on every save. Hidden and owner-only,
 * like the `/api/mockup` routes it reads; `?page=` and `?width=` pick what it
 * shows.
 */
export class MockupPage extends PageController(
  "mockup",
  {
    displayName: "Studio",
    urlSlug: "studio/:name",
    hidden: true,
    ownerOnly: true,
    category: pagesCategory,

    live: {},
  },
  MOCKUP_LAYOUT,
) {
  static content = CustomComponent("DmsMockupViewer");
}

export const MOCKUP_CARDS_DISPLAY_ID = "dms:mockup-cards";
const TEXTS = "$dms.mockup";
const MOCKUPS_ICON = "i-lucide-layout-template";

/** The Studio's layout of its `place`: the list or the New mockup page; the viewer takes none. */
function studioLayout(place: "list" | "new") {
  return { ...MOCKUP_LAYOUT, options: { place } };
}

/**
 * `/studio`: every mockup of the project as a card, from `GET /api/mockup`.
 * Hidden from the menu, opened from a header button only the platform owner
 * sees, and out of every role's reach but the owner's.
 */
export class MockupsPage extends PageController(
  "mockups",
  {
    displayName: "Mockups · Studio",
    description: `${TEXTS}.mockups_description`,
    urlSlug: "studio",
    icon: MOCKUPS_ICON,
    hidden: true,
    ownerOnly: true,
    noComponentPermissions: true,
    category: pagesCategory,
  },
  studioLayout("list"),
) {
  static table = TableView.fromSource({
    caption: `${TEXTS}.studio.mockups`,
    fetchUrl: MOCKUP_API,
    rowIdKey: "name",
    labelKey: "name",
    columns: {
      name: { name: `${TEXTS}.column_name`, type: new StringType() },
      title: { name: `${TEXTS}.column_title`, type: new StringType() },
      pages: {
        name: `${TEXTS}.column_pages`,
        type: new NumberType(),
        sortable: true,
      },
      openComments: {
        name: `${TEXTS}.column_open_comments`,
        type: new NumberType(),
        sortable: true,
      },
      source: { name: `${TEXTS}.column_source`, type: new StringType() },
      status: { name: `${TEXTS}.column_status`, type: new StringType() },
      updatedAt: {
        name: `${TEXTS}.column_updated`,
        type: new DateType(),
        sortable: true,
      },
    },
    defaultSort: { field: "updatedAt", desc: true },
    pageSize: MAX_TABLE_PAGE_SIZE,
    displays: [
      {
        id: MOCKUP_CARDS_DISPLAY_ID,
        component: CustomComponent("DmsMockupCards"),
      },
    ],
    defaultDisplay: MOCKUP_CARDS_DISPLAY_ID,
    emptyStates: {
      firstRun: {
        title: `${TEXTS}.empty_title`,
        description: `${TEXTS}.empty_description`,
        icon: MOCKUPS_ICON,
      },
    },
  });
}

/**
 * `/studio/new`: the page that creates a mockup from a description, a title,
 * files and images, and a database. Hidden and owner-only like the pages
 * around it, and a child of `/studio` for its breadcrumb; `?title=` and
 * `?description=` prefill its fields.
 */
export class MockupNewPage extends PageController(
  "mockups-new",
  {
    displayName: "New mockup · Studio",
    description: `${TEXTS}.new_page_hint`,
    urlSlug: "studio/new",
    icon: MOCKUPS_ICON,
    hidden: true,
    ownerOnly: true,
    category: pagesCategory,
    parent: MockupsPage,
  },
  studioLayout("new"),
) {
  static content = CustomComponent("DmsMockupNew");
}

/**
 * Registers `/studio/<name>`, `/studio` and `/studio/new`. Only called in
 * development, which is why the pages carry no decorator: importing this file
 * registers nothing.
 */
export function registerMockupPage(): void {
  RegisterPage()(MockupPage);
  RegisterPage()(MockupsPage);
  RegisterPage()(MockupNewPage);
}
