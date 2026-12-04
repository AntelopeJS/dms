import type { DmsDesign } from "../../layers/dms-layout/app/build/types/dms-design";

const PRODUCTION: DmsDesign = {
  uiColors: {},
  inputRoles: {},
  brand: {},
  preview: false,
};

/** `virtual:dms-design` in the tests: the DMS default roles, no brand, a production build until {@link renderAsPreview}. */
const design = { ...PRODUCTION };

/**
 * Makes `virtual:dms-design` describe a development preview, as a watching
 * build compiles it, until the function it returns restores the production
 * build.
 */
export function renderAsPreview(): () => void {
  design.preview = true;
  return () => {
    design.preview = PRODUCTION.preview;
  };
}

export default design;
