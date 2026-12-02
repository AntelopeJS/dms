/**
 * Describe the modules the DMS Vite plugin (`build/dms-design.ts`) generates
 * from the DMS default design system and the project's `design/`, not files
 * of this layer.
 */
declare module "virtual:dms-design" {
  import type { DmsDesign } from "#dms-layout/app/build/types/dms-design";

  const design: DmsDesign;
  export default design;
}

declare module "virtual:dms-design/resolved" {
  import type { DmsDesignResolved } from "#dms-layout/app/build/types/dms-design";

  const resolved: DmsDesignResolved;
  export default resolved;
}

declare module "vite/types/customEvent.d.ts" {
  import type { DmsDesignChange } from "#dms-layout/app/build/types/dms-design";

  interface CustomEventMap {
    "dms:design-changed": DmsDesignChange;
  }
}
