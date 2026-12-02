import { compileDesign, dmsDefaultDesign } from "@antelopejs/dms-design";
import type { DmsDesignResolved } from "../../layers/dms-layout/app/build/types/dms-design";

const dms = dmsDefaultDesign();

/**
 * Stands for `virtual:dms-design/resolved` for a project without `design/`:
 * the values the compiler resolves from the DMS design system alone.
 */
export default compileDesign(dms.sources, dms)
  .resolved satisfies DmsDesignResolved;
