import {
  compileDesign,
  dmsDefaultDesign,
  SKETCH_ALIASES,
} from "@antelopejs/dms-design";
import type { DmsDesignPublic } from "#dms-layout/app/build/types/dms-design";

const dms = dmsDefaultDesign();

const vocabulary: DmsDesignPublic = {
  variables: compileDesign(dms.sources, dms).publicVariables.map(
    ({ name }) => name,
  ),
  aliases: Object.fromEntries(SKETCH_ALIASES),
};

export default vocabulary;
