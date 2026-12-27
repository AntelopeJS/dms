declare module "virtual:dms-design" {
  import type { DmsDesign } from "#dms-layout/app/build/types/dms-design";

  const design: DmsDesign;
  export default design;
}

declare module "virtual:dms-design/settings" {
  import type { DmsDesignSettings } from "#dms-layout/app/build/types/dms-design";

  const settings: DmsDesignSettings;
  export default settings;
}

declare module "virtual:dms-design/resolved" {
  import type { DmsDesignResolved } from "#dms-layout/app/build/types/dms-design";

  const resolved: DmsDesignResolved;
  export default resolved;
}

declare module "virtual:dms-design/public" {
  import type { DmsDesignPublic } from "#dms-layout/app/build/types/dms-design";

  const vocabulary: DmsDesignPublic;
  export default vocabulary;
}

declare module "vite/types/customEvent.d.ts" {
  import type {
    DmsDesignChange,
    DmsDesignSystemChange,
  } from "#dms-layout/app/build/types/dms-design";

  interface CustomEventMap {
    "dms:design-changed": DmsDesignChange;
    "dms:design-system-changed": DmsDesignSystemChange;
  }
}
