import { defineAsyncComponent, type Component } from "vue";
import type { MockupMode } from "../../utils/mockupModes";
import MockupPagesMode from "./MockupPagesMode.vue";

/**
 * The view the workbench draws under its top bar for each mode. Each takes the workbench as its one prop. Pages is the
 * mode the server renders; the others load when first opened.
 */
export const MOCKUP_MODE_VIEWS: Record<MockupMode, Component> = {
  pages: MockupPagesMode,
  components: defineAsyncComponent(
    () => import("./design-system/components/ComponentsMode.vue"),
  ),
  design: defineAsyncComponent(
    () => import("./design-system/MockupDesignMode.vue"),
  ),
};
