import { defineAsyncComponent, type Component } from "vue";
import type { MockupMode } from "../../utils/mockupModes";
import MockupPagesMode from "./MockupPagesMode.vue";

/**
 * The view the workbench draws under its top bar for each mode. Each takes the workbench as its one prop. Pages is the
 * mode the server renders; the others load when first opened.
 */
export const MOCKUP_MODE_VIEWS: Record<MockupMode, Component> = {
  pages: MockupPagesMode,
  flows: defineAsyncComponent(() => import("./flows/MockupFlowsMode.vue")),
  questions: defineAsyncComponent(
    () => import("./questions/MockupQuestionsMode.vue"),
  ),
  design: defineAsyncComponent(
    () => import("./design-system/MockupDesignMode.vue"),
  ),
  build: defineAsyncComponent(() => import("./build-page/MockupBuildMode.vue")),
};
