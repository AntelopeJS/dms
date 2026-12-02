import {
  compileDesign,
  dmsDefaultDesign,
  SKETCH_ALIASES,
} from "@antelopejs/dms-design";
import type { SketchVocabulary } from "../../layers/dms-ui/app/entries/utils/sketch";

const dms = dmsDefaultDesign();

const vocabulary: SketchVocabulary = {
  variables: compileDesign(dms.sources, dms).publicVariables.map(
    ({ name }) => name,
  ),
  aliases: Object.fromEntries(SKETCH_ALIASES),
};

export default vocabulary;
