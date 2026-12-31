import { CustomComponent } from "@antelopejs/interface-dms/base/custom";
import type { Permission } from "@antelopejs/interface-dms/permissions";
import {
  PageController,
  pagesCategory,
  RegisterPage,
} from "@antelopejs/interface-dms/page";
import { MOCKUP_LAYOUT } from "../../pages/public/preview";
import { STUDIO_PERMISSION_ID } from "./routes";

const TEXTS = "$dms.mockup.staging";

/**
 * "See and comment the mockups": both pages of the staging Studio take it in
 * place of a permission of their own, so a role grants them together, and the
 * staging routes check it.
 */
const STUDIO_PERMISSION: Partial<Permission> = {
  id: STUDIO_PERMISSION_ID,
  title: `${TEXTS}.permission_title`,
  description: `${TEXTS}.permission_description`,
  icon: "i-lucide-message-square-text",
};

/**
 * Registers the staging Studio's pages: `/studio`, the mockups published for
 * the staging, and `/studio/<name>`, one of them to read and comment on. No
 * page creates a mockup. Hidden from the menu, opened from the header's
 * Studio button, and reached by every member whose role holds
 * {@link STUDIO_PERMISSION_ID}, the platform owner included.
 */
export function registerStagingPages(): void {
  class MockupStagingListPage extends PageController(
    "mockups",
    {
      displayName: "Mockups · Studio",
      description: `${TEXTS}.list_description`,
      urlSlug: "studio",
      icon: "i-lucide-layout-template",
      hidden: true,
      noComponentPermissions: true,
      category: pagesCategory,
      permission: STUDIO_PERMISSION,
    },
    { ...MOCKUP_LAYOUT, options: { place: "list" } },
  ) {
    static content = CustomComponent("DmsMockupStagingList");
  }

  class MockupStagingPage extends PageController(
    "mockup",
    {
      displayName: "Studio",
      urlSlug: "studio/:name",
      hidden: true,
      noComponentPermissions: true,
      category: pagesCategory,
      permission: STUDIO_PERMISSION,
    },
    MOCKUP_LAYOUT,
  ) {
    static content = CustomComponent("DmsMockupStagingViewer");
  }

  RegisterPage()(MockupStagingListPage);
  RegisterPage()(MockupStagingPage);
}
