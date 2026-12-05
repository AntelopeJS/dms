import { compileDesign, dmsDefaultDesign } from "@antelopejs/dms-design";

const dms = dmsDefaultDesign();

export default compileDesign(dms.sources, dms).resolved;
