import { createTV } from "tailwind-variants";
import { DMS_TW_MERGE_CONFIG } from "./twMergeConfig";

/**
 * `tv()` of the DMS: tailwind-variants with {@link DMS_TW_MERGE_CONFIG}, so
 * the classes of a design system merge as the DMS draws them. Import it in
 * place of `tv` from `tailwind-variants`, whose default config files
 * `border-thin` as a border color and keeps `rounded-md` beside
 * `rounded-pill`.
 */
export const tv = createTV({ twMergeConfig: DMS_TW_MERGE_CONFIG });
