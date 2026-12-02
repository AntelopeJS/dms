import { compileDesign, dmsDefaultDesign } from "@antelopejs/dms-design";
import type { DmsDesignResolved } from "../../layers/dms-layout/app/build/types/dms-design";

const dms = dmsDefaultDesign();

export default compileDesign(dms.sources, dms)
  .resolved satisfies DmsDesignResolved;
