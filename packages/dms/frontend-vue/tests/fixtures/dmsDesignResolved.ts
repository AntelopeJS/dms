import { compileDesign, dmsDefaultDesign } from "@antelopejs/dms-design";

const dms = dmsDefaultDesign();

/** `virtual:dms-design/resolved` for a project without `design/`: the DMS default. */
export default compileDesign(dms.sources, dms).resolved;
