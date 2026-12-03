import type { Component } from "vue";
import type { MockupMode } from "../../utils/mockupModes";
import ComponentsMode from "./design-system/components/ComponentsMode.vue";
import MockupDesignMode from "./design-system/MockupDesignMode.vue";
import MockupPagesMode from "./MockupPagesMode.vue";

/** The view the workbench draws under its top bar for each mode. Each takes the workbench as its one prop. */
export const MOCKUP_MODE_VIEWS: Record<MockupMode, Component> = {
  pages: MockupPagesMode,
  components: ComponentsMode,
  design: MockupDesignMode,
};
